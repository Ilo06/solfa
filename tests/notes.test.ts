import { describe, expect, it } from 'vitest'
import {
  describeNote,
  enharmonicPair,
  isBlackKey,
  midiToNoteName,
  midiToOctave,
  noteNameToMidi,
  prettyNoteName,
} from '../src/midi/notes.ts'

describe('midiToNoteName', () => {
  it('maps middle C to C4', () => {
    expect(midiToNoteName(60)).toBe('C4')
  })

  it('maps the piano range edges', () => {
    expect(midiToNoteName(21)).toBe('A0')
    expect(midiToNoteName(108)).toBe('C8')
  })

  it('maps the MIDI range edges', () => {
    expect(midiToNoteName(0)).toBe('C-1')
    expect(midiToNoteName(127)).toBe('G9')
  })

  it('uses sharps by default and flats on request', () => {
    expect(midiToNoteName(61)).toBe('C#4')
    expect(midiToNoteName(61, 'flat')).toBe('Db4')
    expect(midiToNoteName(70, 'sharp')).toBe('A#4')
    expect(midiToNoteName(70, 'flat')).toBe('Bb4')
  })

  it('gives the same name for natural notes in both spellings', () => {
    for (const midi of [60, 62, 64, 65, 67, 69, 71]) {
      expect(midiToNoteName(midi, 'sharp')).toBe(midiToNoteName(midi, 'flat'))
    }
  })

  it('changes octave at C, not at A', () => {
    expect(midiToNoteName(59)).toBe('B3')
    expect(midiToNoteName(72)).toBe('C5')
  })

  it('rejects invalid MIDI numbers', () => {
    expect(() => midiToNoteName(-1)).toThrow(RangeError)
    expect(() => midiToNoteName(128)).toThrow(RangeError)
    expect(() => midiToNoteName(60.5)).toThrow(RangeError)
    expect(() => midiToNoteName(Number.NaN)).toThrow(RangeError)
  })
})

describe('midiToOctave / isBlackKey', () => {
  it('computes scientific octaves', () => {
    expect(midiToOctave(60)).toBe(4)
    expect(midiToOctave(21)).toBe(0)
    expect(midiToOctave(0)).toBe(-1)
  })

  it('identifies black keys', () => {
    const blackPitchClasses = [1, 3, 6, 8, 10]
    for (let midi = 60; midi < 72; midi++) {
      expect(isBlackKey(midi)).toBe(blackPitchClasses.includes(midi - 60))
    }
  })
})

describe('describeNote and enharmonics', () => {
  it('describes a natural note', () => {
    expect(describeNote(64)).toEqual({
      midi: 64,
      pitchClass: 4,
      octave: 4,
      letter: 'E',
      isBlack: false,
      sharpName: 'E4',
      flatName: 'E4',
    })
  })

  it('describes a black key with both spellings', () => {
    const info = describeNote(63)
    expect(info.isBlack).toBe(true)
    expect(info.sharpName).toBe('D#4')
    expect(info.flatName).toBe('Eb4')
  })

  it('returns enharmonic pairs only for black keys', () => {
    expect(enharmonicPair(61)).toEqual({ sharp: 'C#4', flat: 'Db4' })
    expect(enharmonicPair(60)).toBeNull()
  })
})

describe('noteNameToMidi', () => {
  it('parses naturals', () => {
    expect(noteNameToMidi('C4')).toBe(60)
    expect(noteNameToMidi('A0')).toBe(21)
    expect(noteNameToMidi('C8')).toBe(108)
    expect(noteNameToMidi('c4')).toBe(60)
  })

  it('parses enharmonic spellings to the same number', () => {
    expect(noteNameToMidi('C#4')).toBe(61)
    expect(noteNameToMidi('Db4')).toBe(61)
    expect(noteNameToMidi('C♯4')).toBe(61)
    expect(noteNameToMidi('D♭4')).toBe(61)
  })

  it('handles accidentals that cross an octave boundary', () => {
    expect(noteNameToMidi('B#3')).toBe(60)
    expect(noteNameToMidi('Cb4')).toBe(59)
  })

  it('handles double accidentals', () => {
    expect(noteNameToMidi('Cx4')).toBe(62)
    expect(noteNameToMidi('C##4')).toBe(62)
    expect(noteNameToMidi('Dbb4')).toBe(60)
  })

  it('handles negative octaves', () => {
    expect(noteNameToMidi('C-1')).toBe(0)
  })

  it('round-trips every MIDI note in both spellings', () => {
    for (let midi = 0; midi <= 127; midi++) {
      expect(noteNameToMidi(midiToNoteName(midi, 'sharp'))).toBe(midi)
      expect(noteNameToMidi(midiToNoteName(midi, 'flat'))).toBe(midi)
    }
  })

  it('rejects invalid names', () => {
    expect(() => noteNameToMidi('H4')).toThrow()
    expect(() => noteNameToMidi('C')).toThrow()
    expect(() => noteNameToMidi('')).toThrow()
    expect(() => noteNameToMidi('C#')).toThrow()
  })

  it('rejects pitches outside the MIDI range', () => {
    expect(() => noteNameToMidi('C-2')).toThrow(RangeError)
    expect(() => noteNameToMidi('G#9')).toThrow(RangeError)
  })
})

describe('prettyNoteName', () => {
  it('uses musical symbols for accidentals', () => {
    expect(prettyNoteName('C#4')).toBe('C♯4')
    expect(prettyNoteName('Db4')).toBe('D♭4')
    expect(prettyNoteName('Bb3')).toBe('B♭3')
  })

  it('leaves naturals untouched', () => {
    expect(prettyNoteName('B4')).toBe('B4')
    expect(prettyNoteName('C4')).toBe('C4')
  })
})
