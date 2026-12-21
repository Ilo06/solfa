import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, DexieAttemptRepository, sampleHistory, type NewAttempt } from '../src/storage/index.ts'

const { sessions, attempts } = sampleHistory({ now: Date.UTC(2026, 11, 1), weeks: 2 })
const unsaved: NewAttempt[] = attempts.map((a) => {
  const copy: NewAttempt & { id?: number } = { ...a }
  delete copy.id
  return copy
})

let repo: DexieAttemptRepository
let run = 0

beforeEach(() => {
  repo = new DexieAttemptRepository(createDb(`test-${run++}`))
})

describe('DexieAttemptRepository', () => {
  it('returns attempts oldest first with generated ids', async () => {
    await repo.addAttempts([...unsaved].reverse())
    const stored = await repo.attempts()
    expect(stored).toHaveLength(attempts.length)
    expect(stored.map((a) => a.shownAt)).toEqual(attempts.map((a) => a.shownAt))
    expect(new Set(stored.map((a) => a.id)).size).toBe(stored.length)
  })

  it('filters by item and by session', async () => {
    await repo.addAttempts(unsaved)
    const { itemId, sessionId } = unsaved[0]
    expect(await repo.attemptsForItem(itemId)).toHaveLength(unsaved.filter((a) => a.itemId === itemId).length)
    expect(await repo.attemptsForSession(sessionId)).toHaveLength(40)
  })

  it('adds one attempt and updates a session in place', async () => {
    expect(await repo.addAttempt(unsaved[0])).toBeGreaterThan(0)
    await repo.saveSession({ ...sessions[0], endedAt: undefined })
    await repo.saveSession(sessions[0])
    expect(await repo.sessions()).toEqual([sessions[0]])
  })
})

describe('progress', () => {
  it('starts at the first level and keeps what is saved', async () => {
    const repo = new DexieAttemptRepository(createDb('test-progress'))
    expect(await repo.progress()).toEqual({ levelIndex: 0, highestIndex: 0 })
    await repo.saveProgress({ levelIndex: 1, highestIndex: 2 })
    expect(await repo.progress()).toEqual({ levelIndex: 1, highestIndex: 2 })
  })
})
