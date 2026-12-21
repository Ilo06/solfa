/**
 * Pure helpers about written pitches, staff positions and key signatures.
 * No VexFlow and no DOM here: everything is unit-testable in node.
 */

import { noteNameToMidi } from '../midi/notes.ts'
import type { AccidentalSign, Clef, KeySignature, NoteDuration, Tone } from './types.ts'

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const

const PITCH_PATTERN = /^([A-G])(-?\d+)$/
const SPELLED_PATTERN = /^([A-G])(##|bb|x|[#b♯♭♮n])?(-?\d+)$/

/** Diatonic index (C0 = 0, D0 = 1, ... C1 = 7) of the bottom staff line of each clef: E4 and G2. */
const BOTTOM_LINE_DIATONIC: Readonly<Record<Clef, number>> = {
  treble: 4 * 7 + 2,
  bass: 2 * 7 + 4,
}

export const ACCIDENTAL_SEMITONES: Readonly<Record<AccidentalSign, number>> = {
  sharp: 1,
  flat: -1,
  natural: 0,
  'double-sharp': 2,
  'double-flat': -2,
}

export interface ParsedPitch {
  letter: string
  octave: number
}

/** Parse a letter + octave pitch such as "G4". Throws on anything else (accidentals go in `accidental`). */
export function parsePitch(pitch: string): ParsedPitch {
  const match = PITCH_PATTERN.exec(pitch)
  if (!match) {
    throw new Error(`Invalid pitch "${pitch}": expected a letter and an octave like "G4" (write accidentals separately)`)
  }
  return { letter: match[1], octave: Number(match[2]) }
}

/**
 * Parse a spelled note such as "F#4", "Bb3", "E♮5" into a Tone.
 * "F4" gives no accidental (the key signature decides); "F♮4"/"Fn4" gives an explicit natural.
 */
export function parseTone(spelled: string): Tone {
  const match = SPELLED_PATTERN.exec(spelled.trim())
  if (!match) {
    throw new Error(`Invalid note "${spelled}": expected something like "G4", "F#4" or "Bb3"`)
  }
  const [, letter, sign, octave] = match
  const pitch = `${letter}${octave}`
  switch (sign) {
    case undefined:
      return { pitch }
    case '#':
    case '♯':
      return { pitch, accidental: 'sharp' }
    case '##':
    case 'x':
      return { pitch, accidental: 'double-sharp' }
    case 'b':
    case '♭':
      return { pitch, accidental: 'flat' }
    case 'bb':
      return { pitch, accidental: 'double-flat' }
    default:
      return { pitch, accidental: 'natural' }
  }
}

/** Diatonic position of a letter+octave pitch: C0 = 0, D0 = 1 ... B0 = 6, C1 = 7. */
export function diatonicIndex(pitch: string): number {
  const { letter, octave } = parsePitch(pitch)
  return octave * 7 + LETTERS.indexOf(letter as (typeof LETTERS)[number])
}

/**
 * Steps above the bottom staff line: 0 = bottom line, 1 = first space, 8 = top line.
 * Negative below the staff, above 8 over it. Treble: E4 = 0. Bass: G2 = 0.
 */
export function staffStep(pitch: string, clef: Clef): number {
  return diatonicIndex(pitch) - BOTTOM_LINE_DIATONIC[clef]
}

/**
 * Number of ledger lines a note needs, positive above the staff, negative below, 0 inside.
 * Treble: A5 (step 10) has 1 above, C4 (step -2) has 1 below.
 */
export function ledgerLineCount(step: number): number {
  if (step >= 10) return Math.floor((step - 8) / 2)
  if (step <= -2) return -Math.floor(-step / 2)
  return 0
}

/** Sharps (positive) or flats (negative) of a key signature. */
const KEY_ACCIDENTAL_COUNT: Readonly<Record<KeySignature, number>> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
  Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
  Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
}

const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'] as const
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'] as const

/** Which letters a key signature alters: G major -> { F: 1 }, Eb major -> { B: -1, E: -1, A: -1 }. */
export function keySignatureAlterations(key: KeySignature): Readonly<Record<string, number>> {
  const count = KEY_ACCIDENTAL_COUNT[key]
  const result: Record<string, number> = {}
  if (count > 0) {
    for (const letter of SHARP_ORDER.slice(0, count)) result[letter] = 1
  } else if (count < 0) {
    for (const letter of FLAT_ORDER.slice(0, -count)) result[letter] = -1
  }
  return result
}

/** Number of sharps (>0) or flats (<0) in the key signature. */
export function keySignatureAccidentalCount(key: KeySignature): number {
  return KEY_ACCIDENTAL_COUNT[key]
}

export function isKeySignature(value: string): value is KeySignature {
  return Object.hasOwn(KEY_ACCIDENTAL_COUNT, value)
}

/** MIDI number of the natural (unaltered) letter+octave pitch. */
export function naturalMidi(pitch: string): number {
  parsePitch(pitch)
  return noteNameToMidi(pitch)
}

// --- durations ---------------------------------------------------------------------------------

/** Length in 1/64 of a whole note, so every supported value (up to double-dotted 16th) is an integer. */
const DURATION_TICKS: Readonly<Record<NoteDuration, number>> = { w: 64, h: 32, q: 16, '8': 8, '16': 4 }

export function durationTicks(duration: NoteDuration, dots: 0 | 1 | 2 = 0): number {
  const base = DURATION_TICKS[duration]
  if (dots === 0) return base
  if (dots === 1) return base + base / 2
  return base + base / 2 + base / 4
}

export function isDuration(value: string): value is NoteDuration {
  return Object.hasOwn(DURATION_TICKS, value)
}
