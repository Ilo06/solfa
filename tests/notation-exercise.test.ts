import { describe, expect, it } from 'vitest'
import {
  ExerciseValidationError,
  chord,
  flattenExercise,
  measureTicks,
  note,
  rest,
  validateExercise,
} from '../src/notation/exercise.ts'
import type { Exercise, KeySignature } from '../src/notation/types.ts'

const fourFour = { beats: 4, beatValue: 4 } as const

function exercise(measures: Exercise['measures'], extra: Partial<Exercise> = {}): Exercise {
  return { id: 'x', clef: 'treble', keySignature: 'C', timeSignature: fourFour, measures, ...extra }
}

describe('measureTicks', () => {
  it('derives the measure length from the time signature', () => {
    expect(measureTicks({ beats: 4, beatValue: 4 })).toBe(64)
    expect(measureTicks({ beats: 3, beatValue: 4 })).toBe(48)
    expect(measureTicks({ beats: 6, beatValue: 8 })).toBe(48)
  })
})

describe('validateExercise', () => {
  it('accepts a full measure', () => {
    const ex = exercise([{ events: [note('C4', 'q'), note('D4', 'q'), note('E4', 'h')] }])
    expect(validateExercise(ex)).toEqual([])
  })

  it('reports a short and an overfull measure', () => {
    const ex = exercise([
      { events: [note('C4', 'q'), note('D4', 'q')] },
      { events: [note('C4', 'w'), note('D4', 'q')] },
    ])
    const issues = validateExercise(ex)
    expect(issues.map((i) => i.measure)).toEqual([0, 1])
    expect(issues[0].message).toContain('32/64')
  })

  it('counts dots and rests', () => {
    const ex = exercise([{ events: [note('C4', 'h', { dots: 1 }), rest('q')] }])
    expect(validateExercise(ex)).toEqual([])
  })

  it('requires a hand on every event of a grand staff', () => {
    const ex = exercise([{ events: [note('C4', 'w')] }], { clef: 'grand' })
    expect(validateExercise(ex).some((i) => i.message.includes('hand'))).toBe(true)
  })

  it('checks each hand of a grand staff on its own, and lets a hand stay silent', () => {
    const ok = exercise([{ events: [note('C4', 'w', { hand: 'right' })] }], { clef: 'grand' })
    expect(validateExercise(ok)).toEqual([])

    const bad = exercise([{ events: [note('C4', 'w', { hand: 'right' }), note('C3', 'h', { hand: 'left' })] }], {
      clef: 'grand',
    })
    expect(validateExercise(bad)[0].message).toContain('left hand')
  })

  it('rejects bad pitches, one-note chords and duplicate chord tones', () => {
    const ex = exercise([
      { events: [note('C4', 'q'), { kind: 'note', pitch: 'F#4', duration: 'q' }, chord(['C4'], 'q'), chord(['C4', 'C4'], 'q')] },
    ])
    const messages = validateExercise(ex).map((i) => i.message)
    expect(messages.some((m) => m.includes('F#4'))).toBe(true)
    expect(messages.some((m) => m.includes('at least two'))).toBe(true)
    expect(messages.some((m) => m.includes('twice'))).toBe(true)
  })

  it('rejects an empty exercise and an unknown key', () => {
    expect(validateExercise(exercise([])).length).toBeGreaterThan(0)
    const ex = exercise([{ events: [note('C4', 'w')] }], { keySignature: 'H' as KeySignature })
    expect(validateExercise(ex).some((i) => i.message.includes('key signature'))).toBe(true)
  })

  it('makes flattenExercise throw with all issues', () => {
    expect(() => flattenExercise(exercise([{ events: [note('C4', 'q')] }]))).toThrow(ExerciseValidationError)
  })
})

describe('flattenExercise: indexing', () => {
  it('numbers notes and chords in time order and skips rests', () => {
    const ex = exercise([
      { events: [note('C4', 'q'), rest('q'), chord(['E4', 'G4'], 'h')] },
      { events: [note('D4', 'w')] },
    ])
    const events = flattenExercise(ex)
    expect(events.map((e) => e.index)).toEqual([0, 1, 2])
    expect(events.map((e) => e.kind)).toEqual(['note', 'chord', 'note'])
    expect(events.map((e) => e.measure)).toEqual([0, 0, 1])
    expect(events.map((e) => e.startTicks)).toEqual([0, 32, 0])
    expect(events[1].position).toBe(2) // rest counts as a position
  })

  it('puts the right hand before the left hand at the same time', () => {
    const ex = exercise(
      [
        {
          events: [
            note('C3', 'h', { hand: 'left' }),
            note('C4', 'q', { hand: 'right' }),
            note('D4', 'q', { hand: 'right' }),
            note('G2', 'h', { hand: 'left' }),
            note('E4', 'h', { hand: 'right' }),
          ],
        },
      ],
      { clef: 'grand' },
    )
    const events = flattenExercise(ex)
    expect(events.map((e) => `${e.hand}:${e.tones[0].pitch}:${e.startTicks}`)).toEqual([
      'right:C4:0',
      'left:C3:0',
      'right:D4:16',
      'right:E4:32',
      'left:G2:32',
    ])
    expect(events.map((e) => e.clef)).toEqual(['treble', 'bass', 'treble', 'treble', 'bass'])
    expect(events.map((e) => e.staffIndex)).toEqual([0, 1, 0, 0, 1])
  })

  it('defaults the hand from the clef on a single staff and keeps an explicit one', () => {
    const treble = flattenExercise(exercise([{ events: [note('C4', 'h'), note('D4', 'h', { hand: 'left' })] }]))
    expect(treble.map((e) => e.hand)).toEqual(['right', 'left'])
    const bass = flattenExercise(exercise([{ events: [note('C3', 'w')] }], { clef: 'bass' }))
    expect(bass[0].hand).toBe('left')
  })
})

describe('flattenExercise: sounding pitch', () => {
  const midiOf = (ex: Exercise) => flattenExercise(ex).map((e) => e.midi[0])

  it('uses the key signature when no accidental is written', () => {
    const ex = exercise([{ events: [note('F4', 'q'), note('G4', 'q'), note('F5', 'h')] }], { keySignature: 'G' })
    expect(midiOf(ex)).toEqual([66, 67, 78]) // F#4, G4, F#5
  })

  it('lets a written accidental override the key signature', () => {
    const ex = exercise([{ events: [note('F♮4', 'h'), note('F#4', 'h')] }], { keySignature: 'G' })
    expect(midiOf(ex)).toEqual([65, 66])
  })

  it('keeps an accidental for the rest of the measure, same octave only', () => {
    const ex = exercise([{ events: [note('F#4', 'q'), note('F4', 'q'), note('F5', 'q'), note('F4', 'q')] }])
    expect(midiOf(ex)).toEqual([66, 66, 77, 66]) // F5 is another pitch: natural in C major
  })

  it('forgets accidentals at the barline', () => {
    const ex = exercise([
      { events: [note('F#4', 'w')] },
      { events: [note('F4', 'w')] },
    ])
    expect(midiOf(ex)).toEqual([66, 65])
  })

  it('keeps accidentals separate per staff on a grand staff', () => {
    const ex = exercise(
      [{ events: [note('F#3', 'w', { hand: 'left' }), note('F3', 'w', { hand: 'right' })] }],
      { clef: 'grand' },
    )
    // Same pitch name, different staves: the right-hand F3 is not affected by the left-hand sharp.
    expect(flattenExercise(ex).map((e) => `${e.hand}:${e.midi[0]}`)).toEqual(['right:53', 'left:54'])
  })

  it('handles flats, double accidentals and cautionary naturals', () => {
    const ex = exercise([{ events: [note('Bb3', 'q'), note('Fx4', 'q'), note('Ebb4', 'q'), note('B♮3', 'q')] }], {
      keySignature: 'F',
    })
    expect(midiOf(ex)).toEqual([58, 67, 62, 59])
  })

  it('sorts chord tones from lowest to highest and resolves each one', () => {
    const ex = exercise([{ events: [chord(['G4', 'C4', 'E4'], 'w')] }], { keySignature: 'D' })
    const [event] = flattenExercise(ex)
    expect(event.tones.map((t) => t.pitch)).toEqual(['C4', 'E4', 'G4'])
    expect(event.midi).toEqual([61, 64, 67]) // C#4 from the key signature
    expect(event.tones.map((t) => t.staffStep)).toEqual([-2, 0, 2])
  })
})
