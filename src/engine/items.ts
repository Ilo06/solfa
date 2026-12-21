/** An item is the smallest thing you learn. Only single notes so far; chords and rhythms come later. */

import { ACCIDENTAL_SEMITONES, diatonicIndex, naturalMidi } from '../notation/pitch.ts'
import type { Clef, NoteHand } from '../notation/types.ts'
import { itemIdFor, type Accidental } from '../storage/types.ts'

export interface Item {
  /** e.g. "note:treble:G4:natural": the same id as `Attempt.itemId`. */
  id: string
  kind: 'note'
  clef: Clef
  pitch: string
  accidental: Accidental
  hand: NoteHand
  /** Sounding MIDI number. */
  midi: number
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

export function noteItem(clef: Clef, pitch: string, accidental: Accidental = 'natural'): Item {
  return {
    id: itemIdFor(clef, pitch, accidental),
    kind: 'note',
    clef,
    pitch,
    accidental,
    hand: clef === 'treble' ? 'right' : 'left',
    midi: naturalMidi(pitch) + ACCIDENTAL_SEMITONES[accidental],
  }
}

export function parseItemId(id: string): Item {
  const [kind, clef, pitch, accidental] = id.split(':')
  if (
    kind !== 'note' ||
    (clef !== 'treble' && clef !== 'bass') ||
    (accidental !== 'sharp' && accidental !== 'flat' && accidental !== 'natural')
  ) {
    throw new Error(`Unknown item id "${id}"`)
  }
  return noteItem(clef, pitch, accidental)
}

/** Letter + octave for a diatonic index (C0 = 0). */
export function pitchAt(index: number): string {
  return `${LETTERS[((index % 7) + 7) % 7]}${Math.floor(index / 7)}`
}

export function shiftPitch(pitch: string, steps: number): string {
  return pitchAt(diatonicIndex(pitch) + steps)
}
