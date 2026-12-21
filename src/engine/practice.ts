/**
 * The smallest practice loop: one random natural note, wait for the right key.
 * Pure TypeScript. Guided sessions choose notes with `session.ts`; `pickNote` serves the free drill.
 */

import { diatonicIndex, naturalMidi } from '../notation/pitch.ts'
import type { Clef } from '../notation/types.ts'
import { itemIdFor, type Accidental, type NewAttempt } from '../storage/types.ts'

export type ClefChoice = Clef | 'both'

export interface TargetNote {
  clef: Clef
  pitch: string
  midi: number
  /** Natural when absent. */
  accidental?: Accidental
}

const RANGE: Record<Clef, [string, string]> = { treble: ['C4', 'A5'], bass: ['E2', 'C4'] }
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

export function notePool(choice: ClefChoice): TargetNote[] {
  const clefs: Clef[] = choice === 'both' ? ['treble', 'bass'] : [choice]
  return clefs.flatMap((clef) => {
    const low = diatonicIndex(RANGE[clef][0])
    const high = diatonicIndex(RANGE[clef][1])
    return Array.from({ length: high - low + 1 }, (_, i) => {
      const pitch = `${LETTERS[(low + i) % 7]}${Math.floor((low + i) / 7)}`
      return { clef, pitch, midi: naturalMidi(pitch) }
    })
  })
}

/** A random note, never the same one twice in a row. */
export function pickNote(choice: ClefChoice, previous: TargetNote | null, random: () => number = Math.random): TargetNote {
  const pool = notePool(choice).filter((n) => n.clef !== previous?.clef || n.pitch !== previous.pitch)
  return pool[Math.floor(random() * pool.length)]
}

/** One note on screen and what has been pressed for it so far. */
export interface Trial {
  target: TargetNote
  /** Epoch ms at which the note was painted. */
  shownAt: number
  firstPressAt: number | null
  playedNotes: number[]
}

export function startTrial(target: TargetNote, shownAt: number): Trial {
  return { target, shownAt, firstPressAt: null, playedNotes: [] }
}

/** Register a key press. Presses older than the note on screen are ignored. */
export function press(trial: Trial, midi: number, time: number): { trial: Trial; result: 'ignored' | 'wrong' | 'right' } {
  if (time < trial.shownAt) return { trial, result: 'ignored' }
  const next: Trial = {
    ...trial,
    firstPressAt: trial.firstPressAt ?? time,
    playedNotes: [...trial.playedNotes, midi],
  }
  return { trial: next, result: midi === trial.target.midi ? 'right' : 'wrong' }
}

/** The record to store once the right note has been found. */
export function toAttempt(trial: Trial, sessionId: string, exerciseId: string): NewAttempt {
  const { target, playedNotes, firstPressAt, shownAt } = trial
  const accidental = target.accidental ?? 'natural'
  if (firstPressAt === null || playedNotes.at(-1) !== target.midi) {
    throw new Error('The trial is not finished')
  }
  return {
    sessionId,
    exerciseId,
    itemId: itemIdFor(target.clef, target.pitch, accidental),
    pitch: target.pitch,
    accidental,
    targetMidi: target.midi,
    clef: target.clef,
    hand: target.clef === 'treble' ? 'right' : 'left',
    shownAt,
    firstPressAt,
    playedNotes,
    correct: playedNotes[0] === target.midi,
    tries: playedNotes.length,
  }
}
