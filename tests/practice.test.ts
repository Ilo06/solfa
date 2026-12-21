import { describe, expect, it } from 'vitest'
import { notePool, pickNote, press, startTrial, toAttempt } from '../src/engine/practice.ts'
import { seededRandom } from '../src/storage/sample.ts'

const G4 = { clef: 'treble', pitch: 'G4', midi: 67 } as const

describe('pickNote', () => {
  it('stays in the chosen clef', () => {
    expect(notePool('bass').every((n) => n.clef === 'bass')).toBe(true)
    expect(notePool('both')).toHaveLength(notePool('treble').length + notePool('bass').length)
  })

  it('never repeats the previous note', () => {
    const random = seededRandom(1)
    let previous = pickNote('treble', null, random)
    for (let i = 0; i < 500; i++) {
      const next = pickNote('treble', previous, random)
      expect(next.pitch).not.toBe(previous.pitch)
      previous = next
    }
  })
})

describe('trial', () => {
  it('records a right first answer', () => {
    const { trial, result } = press(startTrial(G4, 1000), 67, 2200)
    expect(result).toBe('right')
    expect(toAttempt(trial, 's', 'e')).toMatchObject({
      itemId: 'note:treble:G4:natural',
      shownAt: 1000,
      firstPressAt: 2200,
      correct: true,
      tries: 1,
    })
  })

  it('keeps the time of the first press after a mistake', () => {
    const wrong = press(startTrial(G4, 1000), 69, 1800)
    expect(wrong.result).toBe('wrong')
    const right = press(wrong.trial, 67, 3000)
    expect(toAttempt(right.trial, 's', 'e')).toMatchObject({
      firstPressAt: 1800,
      playedNotes: [69, 67],
      correct: false,
      tries: 2,
    })
  })

  it('ignores a key pressed before the note was on screen', () => {
    expect(press(startTrial(G4, 1000), 67, 999).result).toBe('ignored')
  })

  it('refuses to record an unfinished trial', () => {
    expect(() => toAttempt(startTrial(G4, 1000), 's', 'e')).toThrow()
  })
})
