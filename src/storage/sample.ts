/**
 * Deterministic fake practice history: used by the tests and by the Stats screen preview.
 * It is never written to the real database.
 */

import { naturalMidi } from '../notation/pitch.ts'
import type { Clef } from '../notation/types.ts'
import { itemIdFor, type Attempt, type Session } from './types.ts'

/** Small seeded PRNG (mulberry32), returns values in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** [pitch, difficulty]: 1 = anchor note, larger = slower to read. */
const NOTES: Record<Clef, [string, number][]> = {
  treble: [['C4', 1], ['D4', 1.4], ['E4', 1.3], ['F4', 1.5], ['G4', 1], ['A4', 1.45], ['B4', 1.55], ['C5', 1.25], ['D5', 1.7], ['E5', 1.8], ['F5', 1.6], ['G5', 2], ['A5', 2.5]],
  bass: [['E2', 2.4], ['F2', 1.9], ['G2', 1.6], ['A2', 1.9], ['B2', 2.05], ['C3', 1.5], ['D3', 1.85], ['E3', 1.7], ['F3', 1.05], ['G3', 1.6], ['A3', 1.75], ['B3', 1.6], ['C4', 1.2]],
}

export interface SampleOptions {
  seed?: number
  weeks?: number
  sessionsPerWeek?: number
  attemptsPerSession?: number
  /** End of the history, epoch ms. */
  now: number
}

export function sampleHistory({ seed = 7, weeks = 10, sessionsPerWeek = 4, attemptsPerSession = 40, now }: SampleOptions): {
  sessions: Session[]
  attempts: Attempt[]
} {
  const random = seededRandom(seed)
  const sessions: Session[] = []
  const attempts: Attempt[] = []
  const total = weeks * sessionsPerWeek
  const spacing = (7 * 86_400_000) / sessionsPerWeek

  for (let s = 0; s < total; s++) {
    const id = `sample-${s + 1}`
    const startedAt = Math.round(now - (total - s) * spacing)
    const progress = s / Math.max(1, total - 1)
    let time = startedAt

    for (let i = 0; i < attemptsPerSession; i++) {
      const clef: Clef = random() < 0.6 ? 'treble' : 'bass'
      const [pitch, difficulty] = NOTES[clef][Math.floor(random() * NOTES[clef].length)]
      const targetMidi = naturalMidi(pitch)
      const speedUp = 1 - 0.55 * progress
      const reading = Math.round(450 + 1300 * difficulty * speedUp * (0.7 + 0.6 * random()))
      const correct = random() > 0.14 * difficulty * (1 - 0.7 * progress)
      const wrongNote = targetMidi + (random() < 0.5 ? -2 : 2)
      time += 2000 + reading

      attempts.push({
        id: attempts.length + 1,
        sessionId: id,
        exerciseId: `${id}:${i + 1}`,
        itemId: itemIdFor(clef, pitch),
        pitch,
        accidental: 'natural',
        targetMidi,
        clef,
        hand: clef === 'treble' ? 'right' : 'left',
        shownAt: time,
        firstPressAt: time + reading,
        playedNotes: correct ? [targetMidi] : [wrongNote, targetMidi],
        correct,
        tries: correct ? 1 : 2,
      })
    }
    sessions.push({ id, startedAt, endedAt: time + 3000, level: 'sample' })
  }
  return { sessions, attempts }
}
