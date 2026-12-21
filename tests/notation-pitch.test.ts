import { describe, expect, it } from 'vitest'
import {
  durationTicks,
  keySignatureAccidentalCount,
  keySignatureAlterations,
  ledgerLineCount,
  parsePitch,
  parseTone,
  staffStep,
} from '../src/notation/pitch.ts'

describe('parsePitch / parseTone', () => {
  it('parses letter and octave only', () => {
    expect(parsePitch('G4')).toEqual({ letter: 'G', octave: 4 })
    expect(parsePitch('C-1')).toEqual({ letter: 'C', octave: -1 })
  })

  it('rejects accidentals and garbage in a bare pitch', () => {
    expect(() => parsePitch('F#4')).toThrow()
    expect(() => parsePitch('H4')).toThrow()
    expect(() => parsePitch('G')).toThrow()
  })

  it('splits a spelled note into pitch and written accidental', () => {
    expect(parseTone('G4')).toEqual({ pitch: 'G4' })
    expect(parseTone('F#4')).toEqual({ pitch: 'F4', accidental: 'sharp' })
    expect(parseTone('Bb3')).toEqual({ pitch: 'B3', accidental: 'flat' })
    expect(parseTone('Bbb3')).toEqual({ pitch: 'B3', accidental: 'double-flat' })
    expect(parseTone('Fx4')).toEqual({ pitch: 'F4', accidental: 'double-sharp' })
    expect(parseTone('E♮5')).toEqual({ pitch: 'E5', accidental: 'natural' })
    expect(parseTone('En5')).toEqual({ pitch: 'E5', accidental: 'natural' })
  })

  it('throws on an invalid spelled note', () => {
    expect(() => parseTone('X4')).toThrow()
    expect(() => parseTone('F#')).toThrow()
  })
})

describe('staffStep', () => {
  it('puts the bottom and top lines of the treble staff at 0 and 8', () => {
    expect(staffStep('E4', 'treble')).toBe(0)
    expect(staffStep('G4', 'treble')).toBe(2)
    expect(staffStep('F5', 'treble')).toBe(8)
  })

  it('puts the bottom and top lines of the bass staff at 0 and 8', () => {
    expect(staffStep('G2', 'bass')).toBe(0)
    expect(staffStep('F3', 'bass')).toBe(6)
    expect(staffStep('A3', 'bass')).toBe(8)
  })

  it('places middle C one ledger line below treble and above bass', () => {
    expect(staffStep('C4', 'treble')).toBe(-2)
    expect(staffStep('C4', 'bass')).toBe(10)
  })
})

describe('ledgerLineCount', () => {
  it('is 0 inside the staff and next to it', () => {
    for (const step of [-1, 0, 4, 8, 9]) expect(ledgerLineCount(step)).toBe(0)
  })

  it('counts ledger lines above (positive)', () => {
    expect(ledgerLineCount(10)).toBe(1) // A5 treble
    expect(ledgerLineCount(11)).toBe(1) // B5: space above the first ledger line
    expect(ledgerLineCount(12)).toBe(2) // C6
    expect(ledgerLineCount(16)).toBe(4) // G6
  })

  it('counts ledger lines below (negative)', () => {
    expect(ledgerLineCount(-2)).toBe(-1) // C4 treble
    expect(ledgerLineCount(-3)).toBe(-1) // B3
    expect(ledgerLineCount(-4)).toBe(-2) // A3
  })

  it('agrees with real notes', () => {
    expect(ledgerLineCount(staffStep('C4', 'treble'))).toBe(-1)
    expect(ledgerLineCount(staffStep('C6', 'treble'))).toBe(2)
    expect(ledgerLineCount(staffStep('E2', 'bass'))).toBe(-1)
    expect(ledgerLineCount(staffStep('A1', 'bass'))).toBe(-3)
  })
})

describe('key signatures', () => {
  it('lists sharps in order of fifths', () => {
    expect(keySignatureAlterations('C')).toEqual({})
    expect(keySignatureAlterations('G')).toEqual({ F: 1 })
    expect(keySignatureAlterations('D')).toEqual({ F: 1, C: 1 })
    expect(Object.keys(keySignatureAlterations('C#'))).toHaveLength(7)
  })

  it('lists flats in order of fourths', () => {
    expect(keySignatureAlterations('F')).toEqual({ B: -1 })
    expect(keySignatureAlterations('Eb')).toEqual({ B: -1, E: -1, A: -1 })
    expect(Object.keys(keySignatureAlterations('Cb'))).toHaveLength(7)
  })

  it('gives a minor key the signature of its relative major', () => {
    expect(keySignatureAlterations('Am')).toEqual({})
    expect(keySignatureAlterations('Em')).toEqual(keySignatureAlterations('G'))
    expect(keySignatureAlterations('Dm')).toEqual(keySignatureAlterations('F'))
    expect(keySignatureAccidentalCount('Gm')).toBe(-2)
  })
})

describe('durationTicks', () => {
  it('uses 1/64 of a whole note', () => {
    expect(durationTicks('w')).toBe(64)
    expect(durationTicks('q')).toBe(16)
    expect(durationTicks('16')).toBe(4)
  })

  it('applies dots', () => {
    expect(durationTicks('h', 1)).toBe(48)
    expect(durationTicks('q', 2)).toBe(28)
    expect(durationTicks('16', 1)).toBe(6)
  })
})
