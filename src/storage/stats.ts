/**
 * Statistics queries, as pure functions over attempts (no database, no React).
 *
 * Two measurements, kept apart:
 *  - accuracy: share of attempts that were right on the first press;
 *  - reading time: firstPressAt - shownAt, only for right answers that were not interrupted
 *    (the time of a wrong press says nothing about how fast the note was found).
 */

import { diatonicIndex } from '../notation/pitch.ts'
import type { Clef } from '../notation/types.ts'
import type { Accidental, Attempt, Session } from './types.ts'

export interface StatsConfig {
  /** Longer answers are interruptions (phone call, pause): ignored for speed. */
  interruptedAfterMs: number
  /** Number of recent attempts per item used to decide mastery. */
  masteryWindow: number
  masteryMinAttempts: number
  masteryAccuracy: number
  masteryMedianMs: number
}

export const DEFAULT_STATS_CONFIG: Readonly<StatsConfig> = {
  interruptedAfterMs: 10_000,
  masteryWindow: 10,
  masteryMinAttempts: 5,
  masteryAccuracy: 0.9,
  masteryMedianMs: 2000,
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length
}

/** Reading times that may be used for speed statistics. */
export function readingTimes(attempts: readonly Attempt[], config: StatsConfig = DEFAULT_STATS_CONFIG): number[] {
  const times: number[] = []
  for (const a of attempts) {
    const time = a.firstPressAt - a.shownAt
    if (a.correct && time >= 0 && time <= config.interruptedAfterMs) times.push(time)
  }
  return times
}

function accuracyOf(attempts: readonly Attempt[]): number {
  return attempts.length === 0 ? 0 : attempts.filter((a) => a.correct).length / attempts.length
}

function groupBy<K>(attempts: readonly Attempt[], key: (a: Attempt) => K): Map<K, Attempt[]> {
  const groups = new Map<K, Attempt[]>()
  for (const attempt of attempts) {
    const k = key(attempt)
    const group = groups.get(k)
    if (group) group.push(attempt)
    else groups.set(k, [attempt])
  }
  return groups
}

export interface NoteStats {
  itemId: string
  clef: Clef
  pitch: string
  accidental: Accidental
  attempts: number
  accuracy: number
  medianMs: number | null
}

/** One row per item (note + clef + accidental), lowest note first, treble before bass. */
export function statsPerNote(attempts: readonly Attempt[], config: StatsConfig = DEFAULT_STATS_CONFIG): NoteStats[] {
  return [...groupBy(attempts, (a) => a.itemId).values()]
    .map((group) => ({
      itemId: group[0].itemId,
      clef: group[0].clef,
      pitch: group[0].pitch,
      accidental: group[0].accidental,
      attempts: group.length,
      accuracy: accuracyOf(group),
      medianMs: median(readingTimes(group, config)),
    }))
    .sort((a, b) => b.clef.localeCompare(a.clef) || diatonicIndex(a.pitch) - diatonicIndex(b.pitch) || a.itemId.localeCompare(b.itemId))
}

/** Slowest notes first. Notes with too few timed answers are left out. */
export function slowestNotes(
  attempts: readonly Attempt[],
  limit = 5,
  minTimed = 3,
  config: StatsConfig = DEFAULT_STATS_CONFIG,
): NoteStats[] {
  const timed = new Map<string, number>()
  for (const a of attempts) {
    if (readingTimes([a], config).length > 0) timed.set(a.itemId, (timed.get(a.itemId) ?? 0) + 1)
  }
  return statsPerNote(attempts, config)
    .filter((n) => (timed.get(n.itemId) ?? 0) >= minTimed)
    .sort((a, b) => b.medianMs! - a.medianMs!)
    .slice(0, limit)
}

export interface HeatmapCell {
  clef: Clef
  /** Staff position (letter + octave); sharps and flats share their natural's position. */
  pitch: string
  attempts: number
  accuracy: number
  /** Average reading time, null when there is no timed answer yet. */
  meanMs: number | null
}

export function staffHeatmap(attempts: readonly Attempt[], config: StatsConfig = DEFAULT_STATS_CONFIG): HeatmapCell[] {
  return [...groupBy(attempts, (a) => `${a.clef}:${a.pitch}`).values()]
    .map((group) => ({
      clef: group[0].clef,
      pitch: group[0].pitch,
      attempts: group.length,
      accuracy: accuracyOf(group),
      meanMs: mean(readingTimes(group, config)),
    }))
    .sort((a, b) => diatonicIndex(a.pitch) - diatonicIndex(b.pitch))
}

/** Notes that are currently mastered, judged on their most recent attempts. */
export function masteredNotes(attempts: readonly Attempt[], config: StatsConfig = DEFAULT_STATS_CONFIG): NoteStats[] {
  const recent = [...groupBy(attempts, (a) => a.itemId).values()].flatMap((group) =>
    [...group].sort((a, b) => a.shownAt - b.shownAt).slice(-config.masteryWindow),
  )
  return statsPerNote(recent, config).filter(
    (n) =>
      n.attempts >= config.masteryMinAttempts &&
      n.accuracy >= config.masteryAccuracy &&
      n.medianMs !== null &&
      n.medianMs <= config.masteryMedianMs,
  )
}

// --- weeks -------------------------------------------------------------------------------------

/** Local midnight of the Monday that starts the week of `time`. */
export function weekStart(time: number): number {
  const date = new Date(time)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7)).getTime()
}

function nextWeek(start: number): number {
  const date = new Date(start)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7).getTime()
}

export interface WeekStats {
  weekStart: number
  attempts: number
  sessions: number
  /** null for a week without practice. */
  accuracy: number | null
  medianMs: number | null
}

/**
 * Weekly progress, oldest first, including empty weeks between the first and last practised one.
 * Pass `itemId` to follow a single note (median reading time per note over time).
 */
export function weeklyProgress(
  attempts: readonly Attempt[],
  itemId?: string,
  config: StatsConfig = DEFAULT_STATS_CONFIG,
): WeekStats[] {
  const byWeek = groupBy(attempts, (a) => weekStart(a.shownAt))
  if (byWeek.size === 0) return []
  const starts = [...byWeek.keys()].sort((a, b) => a - b)
  const weeks: WeekStats[] = []
  for (let start = starts[0]; start <= starts[starts.length - 1]; start = nextWeek(start)) {
    const all = byWeek.get(start) ?? []
    const group = itemId === undefined ? all : all.filter((a) => a.itemId === itemId)
    weeks.push({
      weekStart: start,
      attempts: group.length,
      sessions: new Set(group.map((a) => a.sessionId)).size,
      accuracy: group.length === 0 ? null : accuracyOf(group),
      medianMs: median(readingTimes(group, config)),
    })
  }
  return weeks
}

// --- sessions ----------------------------------------------------------------------------------

export interface SessionSummary {
  sessionId: string
  startedAt: number
  durationMs: number
  attempts: number
  accuracy: number
  medianMs: number | null
  /** Median of this session minus the previous one (negative = faster). */
  medianChangeMs: number | null
  slowest: NoteStats | null
}

/** Summary of the most recent session that has at least one attempt. */
export function lastSessionSummary(
  sessions: readonly Session[],
  attempts: readonly Attempt[],
  config: StatsConfig = DEFAULT_STATS_CONFIG,
): SessionSummary | null {
  const bySession = groupBy(attempts, (a) => a.sessionId)
  const played = sessions.filter((s) => bySession.has(s.id)).sort((a, b) => a.startedAt - b.startedAt)
  const session = played.at(-1)
  if (!session) return null

  const group = bySession.get(session.id)!
  const previous = played.at(-2)
  const medianMs = median(readingTimes(group, config))
  const previousMs = previous ? median(readingTimes(bySession.get(previous.id)!, config)) : null
  const lastPress = Math.max(...group.map((a) => a.firstPressAt))

  return {
    sessionId: session.id,
    startedAt: session.startedAt,
    durationMs: (session.endedAt ?? lastPress) - session.startedAt,
    attempts: group.length,
    accuracy: accuracyOf(group),
    medianMs,
    medianChangeMs: medianMs === null || previousMs === null ? null : medianMs - previousMs,
    slowest: slowestNotes(group, 1, 1, config)[0] ?? null,
  }
}
