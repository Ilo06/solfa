/**
 * Persisted data model. Plain data only.
 *
 * Time base: `shownAt` and `firstPressAt` are **epoch milliseconds**. The paint and MIDI timestamps
 * are on the performance.now() clock, which restarts at every page load; convert them with
 * `toEpochMs` before saving, otherwise weekly statistics are meaningless.
 */

import type { Clef, NoteHand } from '../notation/types.ts'

export type Accidental = 'sharp' | 'flat' | 'natural'

export interface NewAttempt {
  sessionId: string
  /** Exercise the note belonged to. */
  exerciseId: string
  /** What is being learned, e.g. "note:treble:F4:sharp". Build it with `itemIdFor`. */
  itemId: string
  /** Letter + octave of the written target, e.g. "F4": its position on the staff. */
  pitch: string
  accidental: Accidental
  /** Sounding MIDI number of the target. */
  targetMidi: number
  clef: Clef
  hand: NoteHand
  shownAt: number
  firstPressAt: number
  /** MIDI numbers in the order pressed; the first one is the first answer. */
  playedNotes: number[]
  /** Right on the first press. */
  correct: boolean
  /** Presses needed to reach the right note (1 when correct). */
  tries: number
}

export interface Attempt extends NewAttempt {
  id: number
}

export interface Session {
  id: string
  startedAt: number
  endedAt?: number
  level: string
}

export interface Setting {
  key: string
  value: unknown
}

/** Where you are in the curriculum. */
export interface Progress {
  /** Level being practised. */
  levelIndex: number
  /** Furthest level you have opened; you can return to any level up to it. */
  highestIndex: number
}

/** Progress of each curriculum track, by track id. */
export type TrackProgress = Partial<Record<string, Progress>>

/** One rhythm exercise. Kept apart from note attempts: its measure is timing, not reading time. */
export interface NewRhythmAttempt {
  sessionId: string
  patternId: string
  at: number
  tempo: number
  /** Every onset played in time (and at the right pitch), with no extra press. */
  clean: boolean
  missed: number
  extra: number
  wrongPitch: number
  /** Signed mean error of matched onsets: negative = early. Null when nothing matched. */
  meanErrorMs: number | null
  meanAbsErrorMs: number | null
}

export interface RhythmAttempt extends NewRhythmAttempt {
  id: number
}

export function itemIdFor(clef: Clef, pitch: string, accidental: Accidental = 'natural'): string {
  return `note:${clef}:${pitch}:${accidental}`
}

/** Convert a performance.now() timestamp (paint, MIDI) to epoch milliseconds. */
export function toEpochMs(performanceTime: number, timeOrigin: number = performance.timeOrigin): number {
  return timeOrigin + performanceTime
}
