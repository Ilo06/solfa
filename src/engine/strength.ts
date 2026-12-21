/**
 * What you know, and how well. Everything is recomputed from the attempt history, so there is
 * no state to keep in sync: the `itemStrength` table of the architecture would only be a cache.
 */

import type { NewAttempt } from '../storage/types.ts'
import { median } from '../storage/stats.ts'
import { DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { replaySchedule, type Schedule } from './scheduler.ts'

export interface ItemStrength extends Schedule {
  itemId: string
  /** 0..1, including forgetting. */
  strength: number
  /** Weighted first-try accuracy over the window. */
  accuracy: number
  medianResponseMs: number | null
  attempts: number
  /** Too few attempts to trust the strength. */
  uncertain: boolean
  mastered: boolean
  lastSeenAt: number
}

export function readingTime(a: NewAttempt): number {
  return a.firstPressAt - a.shownAt
}

export function isInterrupted(a: NewAttempt, config: EngineConfig = DEFAULT_ENGINE_CONFIG): boolean {
  const time = readingTime(a)
  return time < 0 || time > config.strength.interruptedAfterMs
}

/** Reading times of right first answers that were not interrupted. */
export function timedReadings(attempts: readonly NewAttempt[], config: EngineConfig = DEFAULT_ENGINE_CONFIG): number[] {
  return attempts.filter((a) => a.correct && !isInterrupted(a, config)).map(readingTime)
}

export function groupByItem(attempts: readonly NewAttempt[]): Map<string, NewAttempt[]> {
  const groups = new Map<string, NewAttempt[]>()
  for (const a of [...attempts].sort((x, y) => x.shownAt - y.shownAt)) {
    const group = groups.get(a.itemId)
    if (group) group.push(a)
    else groups.set(a.itemId, [a])
  }
  return groups
}

/**
 * Your own reference speed: median reading time on the items you get right. It deliberately uses
 * accuracy, not strength, because strength itself depends on the baseline.
 */
export function baselineMs(attempts: readonly NewAttempt[], config: EngineConfig = DEFAULT_ENGINE_CONFIG): number {
  const { window, minAttempts, baselineAccuracy, defaultBaselineMs } = config.strength
  const reliable = [...groupByItem(attempts).values()]
    .map((group) => group.slice(-window))
    .filter((recent) => recent.length >= minAttempts && recent.filter((a) => a.correct).length / recent.length >= baselineAccuracy)
    .flat()
  return median(timedReadings(reliable, config)) ?? median(timedReadings(attempts, config)) ?? defaultBaselineMs
}

/** `history`: every attempt on one item, oldest first, not empty. */
export function itemStrength(
  history: readonly NewAttempt[],
  baseline: number,
  now: number,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): ItemStrength {
  const c = config.strength
  const recent = history.slice(-c.window)
  let right = 0
  let total = 0
  recent.forEach((a, i) => {
    const weight = c.recencyWeight ** (recent.length - 1 - i)
    total += weight
    if (a.correct) right += weight
  })
  const accuracy = right / total
  const medianResponseMs = median(timedReadings(recent, config))
  const speed = medianResponseMs === null ? 0 : Math.min(1, baseline / Math.max(1, medianResponseMs))
  const raw = accuracy * (1 - c.speedWeight + c.speedWeight * speed)

  const schedule = replaySchedule(history, baseline, config)
  const lastSeenAt = history[history.length - 1].shownAt
  const halfLife = Math.max(c.minHalfLifeMs, schedule.intervalMs * c.halfLifeIntervals)
  const strength = raw * 0.5 ** (Math.max(0, now - lastSeenAt) / halfLife)
  const uncertain = history.length < c.minAttempts

  return {
    ...schedule,
    itemId: history[0].itemId,
    strength,
    accuracy,
    medianResponseMs,
    attempts: history.length,
    uncertain,
    mastered: !uncertain && strength >= c.masteryThreshold,
    lastSeenAt,
  }
}

export function itemStrengths(
  attempts: readonly NewAttempt[],
  now: number,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): Map<string, ItemStrength> {
  const baseline = baselineMs(attempts, config)
  return new Map([...groupByItem(attempts)].map(([id, history]) => [id, itemStrength(history, baseline, now, config)]))
}
