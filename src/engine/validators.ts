/** Checks key presses against a drill, one step at a time. Times are any single clock, in ms. */

import type { NewAttempt } from '../storage/types.ts'
import type { Drill, StepTone } from './drills.ts'

/** Notes of one step must all arrive within this window to count as "together". */
export const TOGETHER_WINDOW_MS = 250

export interface Run {
  drill: Drill
  shownAt: number
  /** Index of the step being waited for; equals `steps.length` when finished. */
  step: number
  /** Notes of the current step already down, with their press time. */
  held: { midi: number; at: number }[]
  /** Every press, in order. */
  played: number[]
  /** When each finished step was completed. */
  doneAt: number[]
  firstPressAt: (number | null)[]
  missed: boolean[]
}

export type PressResult = 'ignored' | 'wrong' | 'partial' | 'step' | 'done'

export function startRun(drill: Drill, shownAt: number): Run {
  return {
    drill,
    shownAt,
    step: 0,
    held: [],
    played: [],
    doneAt: [],
    firstPressAt: drill.steps.map(() => null),
    missed: drill.steps.map(() => false),
  }
}

export function pressRun(run: Run, midi: number, at: number): { run: Run; result: PressResult } {
  const step = run.drill.steps[run.step]
  if (!step || at < run.shownAt) return { run, result: 'ignored' }

  const i = run.step
  const firstPressAt = run.firstPressAt.map((t, k) => (k === i && t === null ? at : t))
  const next: Run = { ...run, played: [...run.played, midi], firstPressAt }
  const fail = () => ({ run: { ...next, held: [], missed: run.missed.map((m, k) => m || k === i) }, result: 'wrong' as const })

  if (!step.tones.some((t) => t.midi === midi)) return fail()

  const fresh = run.held.filter((h) => at - h.at <= TOGETHER_WINDOW_MS && h.midi !== midi)
  // A note that arrived too long before its partners: not together.
  const late = fresh.length < run.held.filter((h) => h.midi !== midi).length
  const held = [...fresh, { midi, at }]
  if (step.tones.some((t) => !held.some((h) => h.midi === t.midi))) {
    const missed = late ? run.missed.map((m, k) => m || k === i) : run.missed
    return { run: { ...next, held, missed }, result: 'partial' }
  }
  const finished: Run = {
    ...next,
    held: [],
    step: i + 1,
    doneAt: [...run.doneAt, at],
    missed: late ? run.missed.map((m, k) => m || k === i) : run.missed,
  }
  return { run: finished, result: finished.step === run.drill.steps.length ? 'done' : 'step' }
}

/**
 * The record of a finished run. A measured step is timed from the moment it became the one to play
 * (the previous step completed). A whole phrase records its average time per step.
 */
export function runToAttempt(run: Run, sessionId: string, exerciseId: string): NewAttempt {
  const { drill, shownAt, played, doneAt } = run
  if (run.step < drill.steps.length) throw new Error('The drill is not finished')
  const all = drill.measured === 'all'
  const index = drill.measured === 'all' ? drill.steps.length - 1 : drill.measured
  const tone: StepTone = drill.steps[index].tones[0]
  const start = all || index === 0 ? shownAt : doneAt[index - 1]
  const firstPressAt = all
    ? shownAt + Math.round((doneAt[index] - shownAt) / drill.steps.length)
    : run.firstPressAt[index]!
  const correct = all ? !run.missed.some(Boolean) : !run.missed[index]
  return {
    sessionId,
    exerciseId,
    itemId: drill.itemId,
    pitch: tone.pitch,
    accidental: tone.accidental,
    targetMidi: tone.midi,
    clef: tone.clef,
    hand: tone.hand,
    shownAt: start,
    firstPressAt,
    // For a single note the wrong presses feed the error diagnosis.
    playedNotes: drill.steps.length === 1 ? played : correct ? [tone.midi] : played,
    correct,
    tries: correct ? 1 : 2,
  }
}
