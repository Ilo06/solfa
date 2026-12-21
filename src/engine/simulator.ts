/**
 * A fake learner, to check that the scheduling behaves sensibly before trusting it.
 * The model is deliberately crude: practice makes a note surer and faster, time erodes it.
 * It shows that the rules react as intended, not how fast a real person learns.
 */

import { seededRandom } from '../storage/sample.ts'
import type { Attempt } from '../storage/types.ts'
import { DAY_MS, DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { DEFAULT_LEVELS, unlockStatus, type Level } from './curriculum.ts'
import { parseItemId, shiftPitch } from './items.ts'
import { naturalMidi } from '../notation/pitch.ts'
import { createSession, currentExercise, recordAnswer, type Part } from './session.ts'

export interface LearnerProfile {
  /** Knowledge (0..1) gained by each answer, as a share of what is left to learn. */
  learningRate: number
  /** Days after which unpractised knowledge is halved, for a note seen once. */
  memoryDays: number
  /** Reading time of a fully known note, and of an unknown one. */
  fastMs: number
  slowMs: number
  /** Chance of being right on an unknown and on a fully known note. */
  floorAccuracy: number
  ceilingAccuracy: number
  /** Multiplier of the learning rate per item id (< 1 = a troublesome note). */
  difficulty?: Record<string, number>
}

export const AVERAGE_LEARNER: LearnerProfile = {
  learningRate: 0.12,
  memoryDays: 5,
  fastMs: 900,
  slowMs: 4500,
  floorAccuracy: 0.3,
  ceilingAccuracy: 0.98,
}

export interface SimulatedDay {
  day: number
  levelId: string
  exercises: number
  accuracy: number
  parts: Partial<Record<Part, number>>
  items: Record<string, number>
  suggestStop: boolean
}

export interface SimulationOptions {
  days: number
  seed?: number
  profile?: LearnerProfile
  levels?: readonly Level[]
  config?: EngineConfig
}

/** One session a day; a level is confirmed as soon as its conditions are met. */
export function simulate({
  days,
  seed = 1,
  profile = AVERAGE_LEARNER,
  levels = DEFAULT_LEVELS,
  config = DEFAULT_ENGINE_CONFIG,
}: SimulationOptions): { days: SimulatedDay[]; attempts: Attempt[]; levelIndex: number } {
  const random = seededRandom(seed)
  const memory = new Map<string, { knowledge: number; seen: number; at: number }>()
  const attempts: Attempt[] = []
  const summaries: SimulatedDay[] = []
  let levelIndex = 0

  for (let day = 0; day < days; day++) {
    let now = day * DAY_MS
    let session = createSession({ attempts, now, levels, levelIndex, config, random })
    const parts: SimulatedDay['parts'] = {}
    const items: SimulatedDay['items'] = {}

    for (let exercise = currentExercise(session); exercise; exercise = currentExercise(session)) {
      const item = parseItemId(exercise.itemId)
      const m = memory.get(item.id) ?? { knowledge: 0, seen: 0, at: now }
      // Each past answer also makes the memory last longer.
      const kept = m.knowledge * 0.5 ** ((now - m.at) / (profile.memoryDays * DAY_MS * (1 + m.seen / 10)))

      const correct = random() < profile.floorAccuracy + (profile.ceilingAccuracy - profile.floorAccuracy) * kept
      const time = Math.round((profile.slowMs - (profile.slowMs - profile.fastMs) * kept) * (0.8 + 0.4 * random()))
      const wrong = naturalMidi(shiftPitch(item.pitch, random() < 0.5 ? -1 : 1))
      const attempt: Attempt = {
        id: attempts.length + 1,
        sessionId: `day-${day}`,
        exerciseId: `day-${day}:${session.position + 1}`,
        itemId: item.id,
        pitch: item.pitch,
        accidental: item.accidental,
        targetMidi: item.midi,
        clef: item.clef,
        hand: item.hand,
        shownAt: now,
        firstPressAt: now + time,
        playedNotes: correct ? [item.midi] : [wrong, item.midi],
        correct,
        tries: correct ? 1 : 2,
      }
      attempts.push(attempt)

      const rate = profile.learningRate * (profile.difficulty?.[item.id] ?? 1)
      memory.set(item.id, { knowledge: kept + (1 - kept) * rate, seen: m.seen + 1, at: now })
      parts[exercise.part] = (parts[exercise.part] ?? 0) + 1
      items[item.id] = (items[item.id] ?? 0) + 1
      session = recordAnswer(session, attempt)
      now += time + 1500
    }

    const today = attempts.slice(attempts.length - session.answers.length)
    summaries.push({
      day,
      levelId: levels[levelIndex].id,
      exercises: today.length,
      accuracy: today.filter((a) => a.correct).length / today.length,
      parts,
      items,
      suggestStop: session.suggestStop,
    })
    if (levelIndex < levels.length - 1 && unlockStatus(levels[levelIndex], attempts, now, config).ready) levelIndex++
  }
  return { days: summaries, attempts, levelIndex }
}
