/**
 * Session generator and in-session adaptation.
 *
 *   let session = createSession({ levels, levelIndex, attempts, now })
 *   const exercise = currentExercise(session)   // undefined: the session is over
 *   session = recordAnswer(session, attempt)    // returns a new state
 */

import type { NewAttempt } from '../storage/types.ts'
import { DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { DEFAULT_LEVELS, type Level } from './curriculum.ts'
import { classifyError, contrastItems } from './diagnosis.ts'
import { parseItemId } from './items.ts'
import { median } from '../storage/stats.ts'
import {
  baselineMs,
  isInterrupted,
  itemStrengths,
  readingTime,
  timedReadings,
  type ItemStrength,
} from './strength.ts'

export type Part = 'warmup' | 'weak' | 'new' | 'stretch' | 'easy' | 'repeat' | 'drill'

export interface PlannedExercise {
  itemId: string
  part: Part
  /** Why the engine chose it, for the stats screen. */
  reason: string
}

export interface SessionState {
  config: EngineConfig
  baselineMs: number
  queue: readonly PlannedExercise[]
  /** Index of the current exercise. */
  position: number
  answers: readonly NewAttempt[]
  /** Items from unlocked levels. */
  unlocked: readonly string[]
  /** Known items, strongest first: used when you are struggling. */
  easy: readonly string[]
  /** Items of the next level, not yet seen: used when you are cruising. */
  ahead: readonly string[]
  /** Answer counts at the last struggle / cruise trigger, so one streak triggers once. */
  struggleFrom: number
  cruiseFrom: number
  suggestStop: boolean
}

export interface SessionInput {
  attempts: readonly NewAttempt[]
  now: number
  levels?: readonly Level[]
  /** Level being learned; earlier ones stay in review. Pass a lower one to replay it. */
  levelIndex?: number
  config?: EngineConfig
  random?: () => number
}

function weakReason(s: ItemStrength, baseline: number, now: number, config: EngineConfig): string {
  const recent = `${Math.round(s.accuracy * 100)}% recent accuracy`
  if (s.weak) return `missed last time (${recent})`
  if (s.uncertain) return `still new: ${s.attempts} of ${config.strength.minAttempts} answers`
  if (s.medianResponseMs !== null && s.medianResponseMs > baseline * config.schedule.fastRatio) {
    return `slow: ${(s.medianResponseMs / 1000).toFixed(1)} s against your usual ${(baseline / 1000).toFixed(1)} s`
  }
  if (s.strength < config.strength.masteryThreshold) return `not yet mastered (${recent})`
  return s.nextDueAt <= now ? 'due for review' : 'extra review'
}

/** Larger = more urgent. */
function urgency(s: ItemStrength, now: number): number {
  const overdue = s.nextDueAt <= now ? Math.min(1, (now - s.nextDueAt) / Math.max(s.intervalMs, 1)) + 1 : 0
  return (1 - s.strength) * 2 + overdue + (s.weak ? 1 : 0) + (s.uncertain ? 0.5 : 0)
}

/**
 * `count` picks from `ids`, going round in order. With `weights`, items earlier in the list get
 * proportionally more picks.
 */
function spread(ids: readonly string[], count: number, weights?: readonly number[]): string[] {
  if (ids.length === 0) return []
  const given = ids.map(() => 0)
  return Array.from({ length: count }, () => {
    let best = 0
    for (let i = 1; i < ids.length; i++) {
      if ((given[i] + 1) / (weights?.[i] ?? 1) < (given[best] + 1) / (weights?.[best] ?? 1)) best = i
    }
    given[best]++
    return ids[best]
  })
}

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Reorder so that the same item is not asked twice in a row, where that is possible. */
function separate(list: readonly PlannedExercise[], previous?: string): PlannedExercise[] {
  const rest = [...list]
  const result: PlannedExercise[] = []
  let last = previous
  while (rest.length > 0) {
    const i = Math.max(0, rest.findIndex((e) => e.itemId !== last))
    const [next] = rest.splice(i, 1)
    result.push(next)
    last = next.itemId
  }
  return result
}

export function createSession({
  attempts,
  now,
  levels = DEFAULT_LEVELS,
  levelIndex = 0,
  config = DEFAULT_ENGINE_CONFIG,
  random = Math.random,
}: SessionInput): SessionState {
  const c = config.session
  const strengths = itemStrengths(attempts, now, config)
  const baseline = baselineMs(attempts, config)
  const unlocked = [...new Set(levels.slice(0, levelIndex + 1).flatMap((l) => l.itemIds))]
  const ahead = (levels[levelIndex + 1]?.itemIds ?? []).filter((id) => !strengths.has(id))

  const seen = unlocked.flatMap((id) => strengths.get(id) ?? [])
  const byStrength = [...seen].sort((a, b) => b.strength - a.strength)
  const needsWork = seen
    .filter((s) => s.uncertain || s.weak || s.strength < config.strength.masteryThreshold || s.nextDueAt <= now)
    .sort((a, b) => urgency(b, now) - urgency(a, now))
  const fresh = unlocked.filter((id) => !strengths.has(id)).slice(0, c.maxNewItems)

  const counts = {
    warmup: Math.round(c.length * c.mix.warmup),
    weak: Math.round(c.length * c.mix.weak),
    new: Math.round(c.length * c.mix.new),
    stretch: Math.round(c.length * c.mix.stretch),
  }
  // A part with nothing to offer hands its share to another one.
  if (seen.length === 0) {
    counts.new = c.length
    counts.warmup = counts.weak = counts.stretch = 0
  } else {
    if (fresh.length === 0) counts.weak += counts.new
    if (ahead.length === 0) counts.weak += counts.stretch
    if (fresh.length === 0) counts.new = 0
    if (ahead.length === 0) counts.stretch = 0
  }

  const plan = (itemId: string, part: Part, reason: string): PlannedExercise => ({ itemId, part, reason })

  const easy = byStrength.slice(0, Math.max(3, Math.ceil(byStrength.length / 3))).map((s) => s.itemId)
  const warmup = spread(easy, counts.warmup).map((id) => plan(id, 'warmup', 'one you know well, to start calmly'))

  // With nothing to fix, review what has gone longest without being seen.
  const review = needsWork.length > 0 ? needsWork : [...seen].sort((a, b) => a.lastSeenAt - b.lastSeenAt)
  const weak = spread(
    review.map((s) => s.itemId),
    counts.weak,
    review.map((s) => 0.2 + urgency(s, now)),
  ).map((id) => plan(id, 'weak', weakReason(strengths.get(id)!, baseline, now, config)))

  const introduced = spread(fresh, counts.new).map((id) => plan(id, 'new', 'new at your level'))

  const body = shuffle([...weak, ...introduced], random)
  // One single harder note, repeated, in the last third of the session.
  if (counts.stretch > 0) {
    const size = body.length
    const from = Math.floor(size * (2 / 3))
    for (let i = 0; i < counts.stretch; i++) {
      const at = from + Math.floor(((size - from) * i) / counts.stretch) + i
      body.splice(at, 0, plan(ahead[0], 'stretch', 'a preview of the next level'))
    }
  }

  return {
    config,
    baselineMs: baseline,
    queue: separate([...warmup, ...body]),
    position: 0,
    answers: [],
    unlocked,
    easy,
    ahead,
    struggleFrom: 0,
    cruiseFrom: 0,
    suggestStop: false,
  }
}

export function currentExercise(state: SessionState): PlannedExercise | undefined {
  return state.queue[state.position]
}

/**
 * Compares early and late answers on already known notes only: new and harder notes cluster late in a
 * session, and would look like tiredness. `answers[i]` answers `queue[i]`.
 */
function isFatigued(queue: readonly PlannedExercise[], answers: readonly NewAttempt[], config: EngineConfig): boolean {
  const c = config.session.fatigue
  if (answers.length < c.minAnswered) return false
  const reviews = answers.filter((_, i) => !['warmup', 'new', 'stretch'].includes(queue[i].part))
  if (reviews.length < 2 * c.sample) return false
  const early = reviews.slice(0, c.sample)
  const late = reviews.slice(-c.sample)
  const accuracy = (list: readonly NewAttempt[]) => list.filter((a) => a.correct).length / list.length
  const before = median(timedReadings(early, config))
  const after = median(timedReadings(late, config))
  return (
    accuracy(early) - accuracy(late) >= c.accuracyDrop &&
    before !== null &&
    after !== null &&
    after >= before * c.slowdownRatio
  )
}

export function recordAnswer(state: SessionState, attempt: NewAttempt): SessionState {
  const exercise = currentExercise(state)
  if (!exercise || exercise.itemId !== attempt.itemId) {
    throw new Error(`The answer (${attempt.itemId}) is not for the current exercise`)
  }
  const { config } = state
  const c = config.session
  const answers = [...state.answers, attempt]
  const done = state.queue.slice(0, state.position + 1)
  let rest = state.queue.slice(state.position + 1)
  let { struggleFrom, cruiseFrom } = state
  /** Exercises to force into the upcoming queue, by distance from now. */
  const inserts: { after: number; exercise: PlannedExercise }[] = []

  const isNote = attempt.itemId.startsWith('note:')
  const error = attempt.correct ? null : isNote ? classifyError(attempt) : 'other'
  if (error) {
    inserts.push({
      after: c.repeatAfter,
      exercise: { itemId: attempt.itemId, part: 'repeat', reason: 'you missed it a moment ago' },
    })
    const contrast = isNote
      ? contrastItems(parseItemId(attempt.itemId), error).find((i) => state.unlocked.includes(i.id))
      : undefined
    if (contrast) {
      inserts.push({
        after: 1,
        exercise: { itemId: contrast.id, part: 'drill', reason: `to tell it apart (${error} confusion)` },
      })
    }
  }

  const lately = answers.slice(Math.max(struggleFrom, answers.length - c.struggleWindow))
  if (lately.filter((a) => !a.correct).length >= c.struggleErrors) {
    struggleFrom = cruiseFrom = answers.length
    const easy = state.easy.filter((id) => id !== attempt.itemId)
    let n = 0
    rest = rest.map((e) =>
      (e.part === 'new' || e.part === 'stretch') && easy.length > 0
        ? { itemId: easy[n++ % easy.length], part: 'easy', reason: 'an easier one after several mistakes' }
        : e,
    )
  }

  const fast = (a: NewAttempt) =>
    a.correct && !isInterrupted(a, config) && readingTime(a) <= state.baselineMs * config.schedule.fastRatio
  const streak = answers.slice(Math.max(cruiseFrom, answers.length - c.cruiseStreak))
  if (streak.length >= c.cruiseStreak && streak.every(fast)) {
    cruiseFrom = answers.length
    const harder = rest.findIndex((e) => e.part === 'new' || e.part === 'stretch')
    if (harder > 0) {
      const [next] = rest.splice(harder, 1)
      rest.unshift(next)
    } else if (harder < 0 && state.ahead.length > 0 && rest.length > 0) {
      rest[0] = { itemId: state.ahead[0], part: 'stretch', reason: 'you are on a fast streak' }
    }
  }

  
  const length = rest.length
  // Inserted exercises push planned ones off the end: the session never grows. A note missed on the
  // last exercises stays due, and opens the next session's review.
  for (const { after, exercise } of inserts.sort((a, b) => a.after - b.after)) {
    rest.splice(Math.min(after, rest.length), 0, exercise)
  }
  rest = separate(rest.slice(0, length), attempt.itemId)

  return {
    ...state,
    queue: [...done, ...rest],
    position: state.position + 1,
    answers,
    struggleFrom,
    cruiseFrom,
    suggestStop: state.suggestStop || isFatigued(state.queue, answers, config),
  }
}
