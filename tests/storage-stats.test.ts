import { describe, expect, it } from 'vitest'
import {
  itemIdFor,
  lastSessionSummary,
  masteredNotes,
  median,
  sampleHistory,
  slowestNotes,
  staffHeatmap,
  statsPerNote,
  toEpochMs,
  weeklyProgress,
  weekStart,
  type Attempt,
} from '../src/storage/index.ts'

const MONDAY = new Date(2026, 8, 7, 18, 0).getTime()
const DAY = 86_400_000

let nextId = 1
function attempt(pitch: string, ms: number, over: Partial<Attempt> = {}): Attempt {
  const shownAt = over.shownAt ?? MONDAY + nextId * 1000
  return {
    id: nextId++,
    sessionId: 's1',
    exerciseId: 'e',
    itemId: itemIdFor(over.clef ?? 'treble', pitch),
    pitch,
    accidental: 'natural',
    targetMidi: 67,
    clef: 'treble',
    hand: 'right',
    playedNotes: [67],
    correct: true,
    tries: 1,
    ...over,
    shownAt,
    firstPressAt: shownAt + ms,
  }
}

describe('median', () => {
  it('handles empty, odd and even lists', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
  })
})

describe('statsPerNote', () => {
  it('times only right, uninterrupted answers but counts every attempt for accuracy', () => {
    const [g4] = statsPerNote([
      attempt('G4', 1000),
      attempt('G4', 2000),
      attempt('G4', 100, { correct: false, tries: 2 }),
      attempt('G4', 60_000),
    ])
    expect(g4).toMatchObject({ attempts: 4, accuracy: 0.75, medianMs: 1500 })
  })
})

describe('slowestNotes', () => {
  it('ranks by median and ignores notes with too few timed answers', () => {
    const list = slowestNotes([
      ...[900, 900, 900].map((ms) => attempt('G4', ms)),
      ...[3000, 3000, 3000].map((ms) => attempt('A5', ms)),
      attempt('B4', 9000),
    ])
    expect(list.map((n) => n.pitch)).toEqual(['A5', 'G4'])
  })
})

describe('staffHeatmap', () => {
  it('averages per staff position, keeping clefs apart', () => {
    const cells = staffHeatmap([
      attempt('C4', 1000),
      attempt('C4', 2000, { accidental: 'sharp', itemId: itemIdFor('treble', 'C4', 'sharp') }),
      attempt('C4', 4000, { clef: 'bass' }),
    ])
    expect(cells).toHaveLength(2)
    expect(cells.find((c) => c.clef === 'treble')).toMatchObject({ attempts: 2, meanMs: 1500 })
    expect(cells.find((c) => c.clef === 'bass')?.meanMs).toBe(4000)
  })
})

describe('masteredNotes', () => {
  it('needs enough recent accurate and fast answers', () => {
    const early = [0, 1, 2].map(() => attempt('G4', 5000, { correct: false }))
    const good = Array.from({ length: 10 }, () => attempt('G4', 1200))
    const few = [attempt('A4', 800), attempt('A4', 800)]
    const slow = Array.from({ length: 6 }, () => attempt('B4', 3500))
    expect(masteredNotes([...early, ...good, ...few, ...slow]).map((n) => n.pitch)).toEqual(['G4'])
  })
})

describe('weeks', () => {
  it('starts on Monday, including for a Sunday', () => {
    const monday = new Date(2026, 8, 7).getTime()
    expect(weekStart(MONDAY)).toBe(monday)
    expect(weekStart(MONDAY + 6 * DAY)).toBe(monday)
  })

  it('keeps empty weeks and can follow a single note', () => {
    const data = [
      attempt('G4', 3000, { shownAt: MONDAY }),
      attempt('A4', 5000, { shownAt: MONDAY + 1000 }),
      attempt('G4', 1000, { shownAt: MONDAY + 14 * DAY, sessionId: 's2' }),
    ]
    expect(weeklyProgress(data).map((w) => w.medianMs)).toEqual([4000, null, 1000])
    expect(weeklyProgress(data, itemIdFor('treble', 'G4')).map((w) => w.medianMs)).toEqual([3000, null, 1000])
    expect(weeklyProgress([])).toEqual([])
  })
})

describe('lastSessionSummary', () => {
  it('compares the last session with the one before', () => {
    const sessions = [
      { id: 'a', startedAt: MONDAY, level: '1' },
      { id: 'b', startedAt: MONDAY + DAY, endedAt: MONDAY + DAY + 600_000, level: '1' },
      { id: 'empty', startedAt: MONDAY + 2 * DAY, level: '1' },
    ]
    const summary = lastSessionSummary(sessions, [
      attempt('G4', 2000, { sessionId: 'a' }),
      attempt('G4', 1500, { sessionId: 'b' }),
    ])
    expect(summary).toMatchObject({ sessionId: 'b', durationMs: 600_000, attempts: 1, medianChangeMs: -500 })
    expect(lastSessionSummary([], [])).toBeNull()
  })
})

describe('seeded sample history', () => {
  const now = MONDAY + 100 * DAY

  it('is reproducible and depends on the seed', () => {
    expect(sampleHistory({ now, seed: 1 })).toEqual(sampleHistory({ now, seed: 1 }))
    expect(sampleHistory({ now, seed: 1 })).not.toEqual(sampleHistory({ now, seed: 2 }))
  })

  it('shows progress over the weeks', () => {
    const { attempts, sessions } = sampleHistory({ now })
    expect(attempts).toHaveLength(1600)
    expect(sessions).toHaveLength(40)
    const weeks = weeklyProgress(attempts).filter((w) => w.attempts >= 40)
    expect(weeks.at(-1)!.medianMs!).toBeLessThan(weeks[0].medianMs! * 0.7)
  })
})

describe('toEpochMs', () => {
  it('adds the time origin', () => {
    expect(toEpochMs(250, 1000)).toBe(1250)
  })
})
