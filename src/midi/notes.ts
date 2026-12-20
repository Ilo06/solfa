/**
 * Pure note-number <-> note-name helpers.
 * Convention: MIDI 60 = C4 (middle C), MIDI 21 = A0, MIDI 108 = C8.
 */

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const BLACK_PITCH_CLASSES: ReadonlySet<number> = new Set([1, 3, 6, 8, 10])

/** Semitones above C for each natural letter. */
const LETTER_SEMITONES: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

export const MIDI_MIN = 0
export const MIDI_MAX = 127

export type AccidentalPreference = 'sharp' | 'flat'

export interface NoteInfo {
  midi: number
  /** 0 (C) to 11 (B). */
  pitchClass: number
  /** Scientific pitch notation octave: C4 is middle C. */
  octave: number
  /** Natural letter only, e.g. "C" for both C4 and C#4. */
  letter: string
  isBlack: boolean
  /** Sharp spelling for black keys, natural name otherwise (e.g. "C#4", "E4"). */
  sharpName: string
  /** Flat spelling for black keys, natural name otherwise (e.g. "Db4", "E4"). */
  flatName: string
}

function assertMidi(midi: number): void {
  if (!Number.isInteger(midi) || midi < MIDI_MIN || midi > MIDI_MAX) {
    throw new RangeError(`MIDI note must be an integer between ${MIDI_MIN} and ${MIDI_MAX}, got ${midi}`)
  }
}

export function isBlackKey(midi: number): boolean {
  assertMidi(midi)
  return BLACK_PITCH_CLASSES.has(midi % 12)
}

export function midiToOctave(midi: number): number {
  assertMidi(midi)
  return Math.floor(midi / 12) - 1
}

/**
 * Name of a MIDI note, e.g. midiToNoteName(61) === "C#4",
 * midiToNoteName(61, 'flat') === "Db4".
 * Natural notes are identical in both spellings.
 */
export function midiToNoteName(midi: number, preference: AccidentalPreference = 'sharp'): string {
  assertMidi(midi)
  const names = preference === 'sharp' ? SHARP_NAMES : FLAT_NAMES
  return `${names[midi % 12]}${midiToOctave(midi)}`
}

/** Full description of a note, including both enharmonic spellings. */
export function describeNote(midi: number): NoteInfo {
  assertMidi(midi)
  const pitchClass = midi % 12
  const octave = midiToOctave(midi)
  return {
    midi,
    pitchClass,
    octave,
    letter: SHARP_NAMES[pitchClass][0],
    isBlack: BLACK_PITCH_CLASSES.has(pitchClass),
    sharpName: `${SHARP_NAMES[pitchClass]}${octave}`,
    flatName: `${FLAT_NAMES[pitchClass]}${octave}`,
  }
}

/**
 * The other spelling of a black key (C#4 <-> Db4 pair), or null for natural notes.
 * Returned as { sharp, flat } so callers can show "C#4 / Db4".
 */
export function enharmonicPair(midi: number): { sharp: string; flat: string } | null {
  const info = describeNote(midi)
  return info.isBlack ? { sharp: info.sharpName, flat: info.flatName } : null
}

const NOTE_NAME_PATTERN = /^([A-Ga-g])(##|bb|x|[#b♯♭])?(-?\d+)$/

function accidentalToSemitones(token: string | undefined): number {
  switch (token) {
    case undefined:
      return 0
    case '#':
    case '♯':
      return 1
    case '##':
    case 'x':
      return 2
    case 'b':
    case '♭':
      return -1
    case 'bb':
      return -2
    default:
      return 0
  }
}

/**
 * Parse a scientific pitch name to a MIDI number.
 * Accepts sharps, flats and double accidentals, both ASCII and unicode:
 * "C4" -> 60, "C#4" -> 61, "Db4" -> 61, "B#3" -> 60, "Cb4" -> 59, "A0" -> 21.
 * Throws on an invalid name or on a pitch outside the 0-127 MIDI range.
 */
export function noteNameToMidi(name: string): number {
  const match = NOTE_NAME_PATTERN.exec(name.trim())
  if (!match) {
    throw new Error(`Invalid note name: "${name}"`)
  }
  const [, letter, accidental, octaveText] = match
  const midi =
    (Number(octaveText) + 1) * 12 + LETTER_SEMITONES[letter.toUpperCase()] + accidentalToSemitones(accidental)
  assertMidi(midi)
  return midi
}

/** Replace ASCII accidentals with ♯ / ♭ for display: "C#4" -> "C♯4". */
export function prettyNoteName(name: string): string {
  return name.replace(/^([A-G])(##|bb|[#b])/, (_, letter: string, accidental: string) => {
    const symbol = accidental.replaceAll('#', '♯').replaceAll('b', '♭')
    return `${letter}${symbol}`
  })
}
