/** Spaced repetition (Leitner / SM-2 style), replayed from the history of one item. */

import type { NewAttempt } from '../storage/types.ts'
import { DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { isInterrupted, readingTime } from './strength.ts'

export interface Schedule {
  /** 0 right after an error: the item is due at once. */
  intervalMs: number
  nextDueAt: number
  /** Marked by an error, cleared by the next right first answer. */
  weak: boolean
  retired: boolean
  /** Fast spaced reviews in a row. */
  streak: number
}

export const NEW_SCHEDULE: Schedule = { intervalMs: 0, nextDueAt: 0, weak: false, retired: false, streak: 0 }

export function reschedule(
  previous: Schedule,
  attempt: NewAttempt,
  baseline: number,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): Schedule {
  const c = config.schedule
  const at = attempt.shownAt
  if (!attempt.correct) return { intervalMs: 0, nextDueAt: at, weak: true, retired: false, streak: 0 }

  // First right answer of a new item, or the one that repairs an error: come back tomorrow.
  if (previous.intervalMs === 0) {
    return { intervalMs: c.firstIntervalMs, nextDueAt: at + c.firstIntervalMs, weak: false, retired: false, streak: 0 }
  }
  // An interrupted answer says nothing about speed: leave the schedule alone.
  if (isInterrupted(attempt, config)) return previous

  const reviewedAt = previous.nextDueAt - previous.intervalMs
  if (at - reviewedAt < previous.intervalMs * c.minElapsedShare) return previous

  const fast = readingTime(attempt) <= baseline * c.fastRatio
  const streak = fast ? previous.streak + 1 : 0
  const retired = previous.retired ? fast : streak >= c.retireAfterReviews
  let intervalMs = Math.min(c.maxIntervalMs, previous.intervalMs * (fast ? c.fastMultiplier : c.slowMultiplier))
  if (retired) intervalMs = Math.max(intervalMs, c.maintenanceIntervalMs)
  return { intervalMs, nextDueAt: at + intervalMs, weak: false, retired, streak }
}

/** `history`: attempts on one item, oldest first. */
export function replaySchedule(
  history: readonly NewAttempt[],
  baseline: number,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): Schedule {
  return history.reduce<Schedule>((schedule, a) => reschedule(schedule, a, baseline, config), NEW_SCHEDULE)
}
