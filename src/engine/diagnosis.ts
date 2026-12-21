/** Why an answer was wrong, from the MIDI note that was played. */

import { diatonicIndex, naturalMidi } from '../notation/pitch.ts'
import type { NewAttempt } from '../storage/types.ts'
import { noteItem, parseItemId, shiftPitch, type Item } from './items.ts'

export type ErrorType = 'octave' | 'accidental' | 'clef' | 'neighbor' | 'other'

/** Staff positions between the same line in treble and in bass clef (E4 and G2). */
const CLEF_OFFSET = 12

const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

/** Classify the first press of an attempt; null when it was right. */
export function classifyError(attempt: NewAttempt): ErrorType | null {
  if (attempt.correct) return null
  const target = parseItemId(attempt.itemId)
  const played = attempt.playedNotes[0]
  const diff = played - target.midi

  if (diff !== 0 && diff % 12 === 0) return 'octave'
  const natural = naturalMidi(target.pitch)
  const ignoredSign = target.accidental !== 'natural' && played === natural
  const addedSign = target.accidental === 'natural' && Math.abs(diff) === 1 && BLACK_KEYS.has(played % 12)
  const oppositeSign = target.accidental !== 'natural' && played === natural - (target.midi - natural)
  if (ignoredSign || addedSign || oppositeSign) return 'accidental'
  if (played === naturalMidi(otherClefPitch(target))) return 'clef'
  if ([-1, 1].some((step) => played === naturalMidi(shiftPitch(target.pitch, step)))) return 'neighbor'
  return 'other'
}

/** What this staff position would be if read in the other clef. */
function otherClefPitch(item: Item): string {
  return shiftPitch(item.pitch, item.clef === 'treble' ? -CLEF_OFFSET : CLEF_OFFSET)
}

/**
 * The items worth drilling against a given confusion, best first. The caller keeps only those
 * that are already unlocked.
 */
export function contrastItems(target: Item, error: ErrorType): Item[] {
  const { clef, pitch } = target
  switch (error) {
    case 'neighbor':
      return [noteItem(clef, shiftPitch(pitch, -1)), noteItem(clef, shiftPitch(pitch, 1))]
    case 'octave':
      return [noteItem(clef, shiftPitch(pitch, -7)), noteItem(clef, shiftPitch(pitch, 7))]
    case 'clef': {
      const other = clef === 'treble' ? 'bass' : 'treble'
      const samePosition = diatonicIndex(pitch) + (clef === 'treble' ? -CLEF_OFFSET : CLEF_OFFSET)
      return [noteItem(other, shiftPitch(pitch, samePosition - diatonicIndex(pitch)))]
    }
    case 'accidental':
      return target.accidental === 'natural' ? [] : [noteItem(clef, pitch)]
    default:
      return []
  }
}
