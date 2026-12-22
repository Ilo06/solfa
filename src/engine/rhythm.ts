/**
 * The rhythm track: patterns as data, where their onsets fall, and how a performance compares.
 * Pure TypeScript; the clock and the metronome sound live outside.
 */

import { durationTicks } from '../notation/pitch.ts'
import { note, rest } from '../notation/exercise.ts'
import type { Exercise, ExerciseEvent, NoteDuration, TimeSignature } from '../notation/types.ts'
import type { NewRhythmAttempt, RhythmAttempt } from '../storage/types.ts'

export interface RhythmConfig {
  /** An onset is "in time" within this distance of the beat. */
  toleranceMs: number
  /** A mean error beyond this is called rushing or dragging. */
  tendencyMs: number
  sessionLength: number
  unlockAttempts: number
  unlockCleanShare: number
  unlockMeanAbsMs: number
}

export const DEFAULT_RHYTHM_CONFIG: Readonly<RhythmConfig> = {
  toleranceMs: 120,
  tendencyMs: 30,
  sessionLength: 50,
  unlockAttempts: 16,
  unlockCleanShare: 0.8,
  unlockMeanAbsMs: 80,
}

export interface RhythmPattern {
  id: string
  time: TimeSignature
  /** Two measures. "q" = note, "qr" = rest, "d" after the value = dotted. */
  measures: readonly [string, string]
}

export interface RhythmLevel {
  id: string
  title: string
  /** false: every note is the same key. true: pitches from the right-hand position. */
  pitched: boolean
  patterns: readonly RhythmPattern[]
}

const C44 = { beats: 4, beatValue: 4 } as const
const C34 = { beats: 3, beatValue: 4 } as const
const C68 = { beats: 6, beatValue: 8 } as const

function patterns(prefix: string, time: TimeSignature, list: [string, string][]): RhythmPattern[] {
  return list.map((measures, i) => ({ id: `${prefix}-${i + 1}`, time, measures }))
}

const QUARTERS = patterns('quarters', C44, [['q q q q', 'q q q q'], ['q q h', 'q q h'], ['h q q', 'w']])
const RESTS = patterns('rests', C44, [['q qr q qr', 'q q q qr'], ['qr q q q', 'h hr'], ['q q qr q', 'qr q h']])
const EIGHTHS = patterns('eighths', C44, [['8 8 q q q', 'q q h'], ['q 8 8 q 8 8', 'h q q'], ['8 8 8 8 q qr', 'q 8 8 h']])
const THREE_FOUR = patterns('three', C34, [['q q q', 'h q'], ['h q', 'hd'], ['8 8 q q', 'q qr q']])
const SIX_EIGHT = patterns('six', C68, [['8 8 8 8 8 8', 'qd qd'], ['q 8 q 8', 'qd qd'], ['qd 8 8 8', 'q 8 qd']])

export const RHYTHM_LEVELS: readonly RhythmLevel[] = [
  { id: 'quarters', title: 'Quarters and halves in 4/4', pitched: false, patterns: QUARTERS },
  { id: 'rests', title: 'Rests', pitched: false, patterns: RESTS },
  { id: 'eighths', title: 'Eighths', pitched: false, patterns: EIGHTHS },
  { id: 'three-four', title: '3/4', pitched: false, patterns: THREE_FOUR },
  { id: 'six-eight', title: '6/8', pitched: false, patterns: SIX_EIGHT },
  { id: 'pitched-44', title: '4/4 with pitches', pitched: true, patterns: [...QUARTERS, ...RESTS, ...EIGHTHS] },
  { id: 'pitched-all', title: '3/4 and 6/8 with pitches', pitched: true, patterns: [...THREE_FOUR, ...SIX_EIGHT] },
]

/** Compound time counts dotted quarters: 6/8 has two beats. */
export function beatsIn(time: TimeSignature): { count: number; ticks: number } {
  return time.beatValue === 8 && time.beats % 3 === 0 ? { count: time.beats / 3, ticks: 24 } : { count: time.beats, ticks: 64 / time.beatValue }
}

function parseToken(token: string): { duration: NoteDuration; dots: 0 | 1; isRest: boolean } {
  const m = /^(w|h|q|8|16)(d?)(r?)$/.exec(token)
  if (!m) throw new Error(`Unknown rhythm token "${token}"`)
  return { duration: m[1] as NoteDuration, dots: m[2] ? 1 : 0, isRest: m[3] === 'r' }
}

export function rhythmExercise(pattern: RhythmPattern, pitched: boolean, random: () => number = Math.random): Exercise {
  const scale = ['C4', 'D4', 'E4', 'F4', 'G4']
  let position = pitched ? 0 : 4
  const measures = pattern.measures.map((text) => ({
    events: text.split(' ').map((token): ExerciseEvent => {
      const { duration, dots, isRest } = parseToken(token)
      if (isRest) return rest(duration, { dots })
      const pitch = scale[position]
      if (pitched) {
        const moves = [-1, 0, 1].filter((m) => position + m >= 0 && position + m < scale.length)
        position += moves[Math.floor(random() * moves.length)]
      }
      return note(pitch, duration, { dots })
    }),
  }))
  return { id: pattern.id, clef: 'treble', keySignature: 'C', timeSignature: pattern.time, measures }
}

/** Times of each note, in ms from the first downbeat, at `tempo` beats per minute. */
export function onsetTimes(pattern: RhythmPattern, tempo: number): number[] {
  const msPerTick = 60_000 / tempo / beatsIn(pattern.time).ticks
  const measureLength = (pattern.time.beats * 64) / pattern.time.beatValue
  return pattern.measures.flatMap((text, m) => {
    let cursor = m * measureLength
    return text.split(' ').flatMap((token) => {
      const { duration, dots, isRest } = parseToken(token)
      const at = cursor * msPerTick
      cursor += durationTicks(duration, dots)
      return isRest ? [] : [at]
    })
  })
}

export interface RhythmPress {
  at: number
  midi: number
}

export interface RhythmResult {
  /** Signed error per onset (negative = early), null when nothing was played for it. */
  errors: (number | null)[]
  pitchOk: boolean[]
  extra: number
  missed: number
  wrongPitch: number
  meanErrorMs: number | null
  meanAbsErrorMs: number | null
  tendency: 'rushing' | 'dragging' | 'steady' | null
  clean: boolean
}

/**
 * Pairs each onset with the closest unused press, closest pairs first. A press further than half the
 * gap to the neighbouring onset (at most 300 ms) belongs to no onset and counts as extra.
 * `onsets` and `presses` share one clock. `pitches` is given for pitched patterns only.
 */
export function evaluateRhythm(
  onsets: readonly number[],
  presses: readonly RhythmPress[],
  pitches: readonly number[] | null = null,
  config: RhythmConfig = DEFAULT_RHYTHM_CONFIG,
): RhythmResult {
  const reach = onsets.map((t, i) =>
    Math.min(300, (i > 0 ? (t - onsets[i - 1]) / 2 : 300), (i < onsets.length - 1 ? (onsets[i + 1] - t) / 2 : 300)),
  )
  const pairs = onsets
    .flatMap((t, onset) => presses.map((p, press) => ({ onset, press, error: p.at - t })))
    .filter((c) => Math.abs(c.error) <= reach[c.onset])
    .sort((a, b) => Math.abs(a.error) - Math.abs(b.error))

  const errors: (number | null)[] = onsets.map(() => null)
  const pitchOk = onsets.map(() => false)
  const used = new Set<number>()
  for (const { onset, press, error } of pairs) {
    if (errors[onset] !== null || used.has(press)) continue
    used.add(press)
    errors[onset] = error
    pitchOk[onset] = pitches === null || presses[press].midi === pitches[onset]
  }

  const matched = errors.filter((e): e is number => e !== null)
  const mean = (list: number[]) => (list.length === 0 ? null : list.reduce((a, b) => a + b, 0) / list.length)
  const meanErrorMs = mean(matched)
  const missed = errors.length - matched.length
  const wrongPitch = errors.filter((e, i) => e !== null && !pitchOk[i]).length
  const extra = presses.length - used.size
  return {
    errors,
    pitchOk,
    extra,
    missed,
    wrongPitch,
    meanErrorMs,
    meanAbsErrorMs: mean(matched.map(Math.abs)),
    tendency:
      meanErrorMs === null ? null : meanErrorMs < -config.tendencyMs ? 'rushing' : meanErrorMs > config.tendencyMs ? 'dragging' : 'steady',
    clean: missed === 0 && extra === 0 && wrongPitch === 0 && matched.every((e) => Math.abs(e) <= config.toleranceMs),
  }
}

export function toRhythmAttempt(result: RhythmResult, meta: { sessionId: string; patternId: string; at: number; tempo: number }): NewRhythmAttempt {
  const { clean, missed, extra, wrongPitch, meanErrorMs, meanAbsErrorMs } = result
  return { ...meta, clean, missed, extra, wrongPitch, meanErrorMs, meanAbsErrorMs }
}

/** Pitched and unpitched plays of the same pattern are recorded apart. */
export function patternKey(level: RhythmLevel, pattern: RhythmPattern): string {
  return `rhythm:${level.pitched ? 'pitched' : 'tap'}:${pattern.id}`
}

/** A random pattern of the level, the ones you miss or have not played coming up more often. */
export function pickPattern(
  level: RhythmLevel,
  history: readonly RhythmAttempt[],
  previousId: string | null,
  random: () => number = Math.random,
): RhythmPattern {
  const choices = level.patterns.filter((p) => p.id !== previousId || level.patterns.length === 1)
  const weights = choices.map((p) => {
    const recent = history.filter((a) => a.patternId === patternKey(level, p)).slice(-5)
    return recent.length === 0 ? 2 : 0.3 + (2 * recent.filter((a) => !a.clean).length) / recent.length
  })
  let r = random() * weights.reduce((a, b) => a + b, 0)
  return choices.find((_, i) => (r -= weights[i]) < 0) ?? choices[choices.length - 1]
}

export interface RhythmStatus {
  ready: boolean
  conditions: { name: string; met: boolean; explanation: string }[]
}

export function rhythmStatus(level: RhythmLevel, history: readonly RhythmAttempt[], config: RhythmConfig = DEFAULT_RHYTHM_CONFIG): RhythmStatus {
  const ids = new Set(level.patterns.map((p) => patternKey(level, p)))
  const mine = history.filter((a) => ids.has(a.patternId))
  const recent = mine.slice(-config.unlockAttempts)
  const enough = recent.length >= config.unlockAttempts
  const share = recent.length === 0 ? 0 : recent.filter((a) => a.clean).length / recent.length
  const timed = recent.flatMap((a) => (a.meanAbsErrorMs === null ? [] : [a.meanAbsErrorMs]))
  const abs = timed.length === 0 ? null : timed.reduce((a, b) => a + b, 0) / timed.length
  const covered = level.patterns.filter((p) => mine.some((a) => a.clean && a.patternId === patternKey(level, p))).length
  const conditions = [
    { name: 'patterns', met: covered === level.patterns.length, explanation: `Every pattern played cleanly once: ${covered} of ${level.patterns.length}` },
    {
      name: 'clean',
      met: enough && share >= config.unlockCleanShare,
      explanation: enough
        ? `${Math.round(config.unlockCleanShare * 100)}% clean over the last ${config.unlockAttempts}, you are at ${Math.floor(share * 100)}%`
        : `${config.unlockAttempts} patterns needed, you have ${recent.length}`,
    },
    {
      name: 'timing',
      met: abs !== null && abs <= config.unlockMeanAbsMs,
      explanation: `Within ${config.unlockMeanAbsMs} ms of the beat on average${abs === null ? '' : `, you are at ${Math.round(abs)} ms`}`,
    },
  ]
  return { ready: conditions.every((c) => c.met), conditions }
}
