import { describe, expect, it } from 'vitest'
import { notePool, pickNote } from '../src/engine/practice.ts'
import { seededRandom } from '../src/storage/sample.ts'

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

