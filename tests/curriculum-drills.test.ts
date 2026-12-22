import { describe, expect, it } from 'vitest'
import { buildDrill, fingerFor, INTERVAL_SIZES, type Drill } from '../src/engine/drills.ts'
import { createSession, currentExercise, recordAnswer } from '../src/engine/session.ts'
import { TRACKS } from '../src/engine/tracks.ts'
import { pressRun, runToAttempt, startRun } from '../src/engine/validators.ts'
import { diatonicIndex } from '../src/notation/pitch.ts'
import { seededRandom } from '../src/storage/sample.ts'

/** Play a drill without mistakes, `gap` ms between steps. */
function play(drill: Drill, gap = 500) {
  let run = startRun(drill, 1000)
  drill.steps.forEach((step, i) => {
    step.tones.forEach((t) => (run = pressRun(run, t.midi, 1000 + gap * (i + 1)).run))
  })
  return runToAttempt(run, 's', 'e')
}

const lastMidi = (drill: Drill) => drill.steps.at(-1)!.tones[0].midi

describe('curriculum', () => {
  const ids = TRACKS.flatMap((t) => t.levels.flatMap((l) => l.itemIds))

  it('starts on the anchor notes and covers both staves', () => {
    const notes = TRACKS[0].levels
    expect(notes[0].itemIds).toEqual(['note:treble:C4:natural', 'note:treble:G4:natural', 'note:bass:F3:natural'])
    const all = notes.flatMap((l) => l.itemIds)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(26)
  })

  it('can turn every item into a playable drill, many times over', () => {
    const random = seededRandom(5)
    for (let n = 0; n < 30; n++) {
      for (const id of ids) {
        const drill = buildDrill(id, { random, fingering: true })
        expect(drill.steps.length).toBeGreaterThan(0)
        expect(play(drill)).toMatchObject({ itemId: id, correct: true })
      }
    }
  })

  it('runs a whole session on every track', () => {
    for (const track of TRACKS) {
      const random = seededRandom(2)
      let session = createSession({ attempts: [], now: 0, levels: track.levels, config: track.config, random })
      for (let exercise = currentExercise(session); exercise; exercise = currentExercise(session)) {
        session = recordAnswer(session, play(buildDrill(exercise.itemId, { random })))
      }
      expect(session.answers).toHaveLength(track.config.session.length)
    }
  })
})

describe('drills', () => {
  const random = seededRandom(9)

  it('spans the asked interval', () => {
    for (let n = 0; n < 50; n++) {
      for (const [name, size] of Object.entries(INTERVAL_SIZES)) {
        const [a, b] = buildDrill(`interval:bass:${name}`, { random }).steps.map((s) => diatonicIndex(s.tones[0].pitch))
        expect(Math.abs(a - b)).toBe(size)
      }
    }
  })

  it('keeps an accidental until the bar line, and no further', () => {
    for (let n = 0; n < 20; n++) {
      const carry = buildDrill('trap:carry:treble', { random })
      expect(lastMidi(carry)).toBe(carry.steps[0].tones[0].midi)
      const barline = buildDrill('trap:barline:treble', { random })
      expect(Math.abs(lastMidi(barline) - barline.steps[0].tones[0].midi)).toBe(1)
      const octave = buildDrill('trap:octave:bass', { random })
      expect(Math.abs(lastMidi(octave) - octave.steps[0].tones[0].midi - 12)).toBe(1)
    }
  })

  it('applies the key signature', () => {
    expect(lastMidi(buildDrill('key:G:treble:F4'))).toBe(66)
    expect(lastMidi(buildDrill('key:F:bass:B3'))).toBe(58)
    expect(lastMidi(buildDrill('key:G:treble:C4'))).toBe(60)
  })

  it('numbers the five fingers of each hand', () => {
    expect([fingerFor('right', 'C4'), fingerFor('right', 'G4'), fingerFor('left', 'C3'), fingerFor('left', 'G3')]).toEqual([1, 5, 5, 1])
    expect(fingerFor('right', 'A4')).toBeUndefined()
  })
})

describe('validators', () => {
  const both = buildDrill('hands:both:pairs', { random: seededRandom(1) })
  const [right, left] = both.steps[0].tones

  it('accepts notes that arrive together, in any order', () => {
    let run = startRun(both, 0)
    const first = pressRun(run, left.midi, 500)
    expect(first.result).toBe('partial')
    run = first.run
    const second = pressRun(run, right.midi, 540)
    expect(second.result).toBe('step')
    expect(second.run.missed[0]).toBe(false)
  })

  it('does not accept notes played one after the other as together', () => {
    const first = pressRun(startRun(both, 0), left.midi, 500).run
    const second = pressRun(first, right.midi, 1500)
    expect(second.result).toBe('partial')
    expect(pressRun(second.run, left.midi, 1550).run.missed[0]).toBe(true)
  })

  it('times an interval from the reference note to the answer', () => {
    const drill = buildDrill('interval:treble:third', { random: seededRandom(4) })
    let run = startRun(drill, 1000)
    run = pressRun(run, drill.steps[0].tones[0].midi, 3000).run
    run = pressRun(run, 1, 3400).run
    run = pressRun(run, drill.steps[1].tones[0].midi, 3900).run
    expect(runToAttempt(run, 's', 'e')).toMatchObject({ shownAt: 3000, firstPressAt: 3400, correct: false })
  })
})
