import { describe, expect, it } from 'vitest'
import { DAY_MS, DEFAULT_ENGINE_CONFIG } from '../src/engine/config.ts'
import { DEFAULT_LEVELS, unlockStatus } from '../src/engine/curriculum.ts'
import { createSession, currentExercise, recordAnswer, type SessionState } from '../src/engine/session.ts'
import { seededRandom } from '../src/storage/sample.ts'
import type { Attempt } from '../src/storage/types.ts'
import { attempt, C4, F3, G4 } from './helpers/attempts.ts'

const [anchors, neighbors] = DEFAULT_LEVELS
const NOW = 2 * DAY_MS
const history = (id: string, n: number, options = {}) => Array.from({ length: n }, (_, i) => attempt(id, DAY_MS + i * 2000 + id.length, options))
const known = [...history(C4, 20), ...history(G4, 20), ...history(F3, 20)]
const session = (attempts: Attempt[], levelIndex = 0) => createSession({ attempts, now: NOW, levelIndex, random: seededRandom(3) })
const count = (s: SessionState, key: 'part' | 'itemId', value: string) => s.queue.filter((e) => e[key] === value).length

/** Answer the current exercise. */
function answer(s: SessionState, options = {}): SessionState {
  return recordAnswer(s, attempt(currentExercise(s)!.itemId, NOW + s.position * 3000, options))
}

describe('session generator', () => {
  it('starts a beginner on the anchor notes only', () => {
    const s = session([])
    expect(s.queue).toHaveLength(DEFAULT_ENGINE_CONFIG.session.length)
    expect(new Set(s.queue.map((e) => e.itemId))).toEqual(new Set(anchors.itemIds))
  })

  it('mixes warm-up, review, new and stretch in the configured shares', () => {
    const s = session(known, 1)
    expect(['warmup', 'weak', 'new', 'stretch'].map((p) => count(s, 'part', p))).toEqual([15, 50, 25, 10])
    expect(s.queue.slice(0, 15).every((e) => e.part === 'warmup')).toBe(true)
    expect(new Set(s.queue.filter((e) => e.part === 'new').map((e) => e.itemId)).size).toBe(3)
    const stretch = s.queue.filter((e) => e.part === 'stretch')
    expect(DEFAULT_LEVELS[2].itemIds).toContain(stretch[0].itemId)
  })

  it('shows a weak note more often than strong ones, and says why', () => {
    const s = session([...history(C4, 20), ...history(G4, 20), ...history(F3, 20, { correct: false })])
    const weak = s.queue.filter((e) => e.part === 'weak')
    expect(weak.filter((e) => e.itemId === F3).length).toBeGreaterThan(weak.length * 0.6)
    expect(weak.find((e) => e.itemId === F3)!.reason).toMatch(/missed last time/)
  })

  it('does not ask the same note twice in a row when there is a choice', () => {
    const { queue } = session(known, 1)
    expect(queue.some((e, i) => i > 0 && e.itemId === queue[i - 1].itemId)).toBe(false)
  })
})

describe('in-session adaptation', () => {
  it('brings a missed note back a few exercises later', () => {
    const before = session(known, 1)
    const missed = currentExercise(before)!.itemId
    const after = answer(before, { correct: false })
    const upcoming = after.queue.slice(after.position, after.position + 5)
    expect(upcoming.some((e) => e.itemId === missed && e.part === 'repeat')).toBe(true)
    expect(after.queue).toHaveLength(before.queue.length)
  })

  it('drops new and stretch notes when you are struggling', () => {
    let s = session(known, 1)
    for (let i = 0; i < 3; i++) s = answer(s, { correct: false })
    const upcoming = s.queue.slice(s.position)
    expect(upcoming.some((e) => e.part === 'new' || e.part === 'stretch')).toBe(false)
    expect(upcoming.some((e) => e.part === 'easy')).toBe(true)
  })

  it('brings harder material forward after a fast streak', () => {
    let s = session(known, 1)
    for (let i = 0; i < 8; i++) s = answer(s, { ms: 800 })
    expect(['new', 'stretch']).toContain(currentExercise(s)!.part)
  })

  it('suggests stopping when accuracy and speed both fall', () => {
    let s = session(known, 1)
    while (s.position < 40) s = answer(s)
    expect(s.suggestStop).toBe(false)
    while (currentExercise(s) && !s.suggestStop) s = answer(s, { correct: s.position % 2 === 0, ms: 2500 })
    expect(s.suggestStop).toBe(true)
  })

  it('ends at the planned length even when answers keep being wrong', () => {
    let s = session(known, 1)
    while (currentExercise(s)) s = answer(s, { correct: s.position % 2 === 0 })
    expect(s.answers).toHaveLength(DEFAULT_ENGINE_CONFIG.session.length)
  })

  it('rejects an answer for another exercise', () => {
    const s = session(known)
    const other = anchors.itemIds.find((id) => id !== currentExercise(s)!.itemId)!
    expect(() => recordAnswer(s, attempt(other, NOW))).toThrow()
  })
})

describe('unlock rules', () => {
  const met = (attempts: Attempt[]) => Object.fromEntries(unlockStatus(anchors, attempts, NOW).conditions.map((c) => [c.name, c.met]))

  it('opens the next level when mastery, accuracy and speed are all there', () => {
    expect(unlockStatus(anchors, known, NOW).ready).toBe(true)
    expect(unlockStatus(neighbors, known, NOW).ready).toBe(false)
  })

  it('explains what is missing', () => {
    expect(met(known.slice(0, 20))).toEqual({ mastery: false, accuracy: false, speed: true })
    expect(met([...history(C4, 20, { ms: 4000 }), ...history(G4, 20, { ms: 4000 }), ...history(F3, 20, { ms: 4000 })])).toMatchObject({ speed: false })
    expect(unlockStatus(anchors, [], NOW).conditions[0].explanation).toBe('80% of the notes mastered, you are at 0%')
  })
})
