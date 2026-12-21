import { describe, expect, it } from 'vitest'
import { DAY_MS, DEFAULT_ENGINE_CONFIG } from '../src/engine/config.ts'
import { classifyError } from '../src/engine/diagnosis.ts'
import { replaySchedule } from '../src/engine/scheduler.ts'
import { baselineMs, itemStrength } from '../src/engine/strength.ts'
import { attempt, C4, G4 } from './helpers/attempts.ts'

const run = (n: number, options = {}, id = G4) => Array.from({ length: n }, (_, i) => attempt(id, i * 1000, options))
const strength = (history: ReturnType<typeof run>, now = 20_000) => itemStrength(history, 1000, now)

describe('strength', () => {
  it('is near 1 for fast right answers and lower for slow ones', () => {
    expect(strength(run(10)).strength).toBeGreaterThan(0.99)
    expect(strength(run(10, { ms: 4000 })).strength).toBeCloseTo(0.7, 2)
    expect(strength(run(10, { ms: 4000 })).mastered).toBe(false)
  })

  it('survives one slip but not repeated errors', () => {
    const oneSlip = [...run(9), attempt(G4, 9000, { correct: false })]
    expect(strength(oneSlip).strength).toBeGreaterThan(0.75)
    const three = [...run(7), ...[7, 8, 9].map((i) => attempt(G4, i * 1000, { correct: false }))]
    expect(strength(three).strength).toBeLessThan(0.55)
  })

  it('weighs recent answers more', () => {
    const history = (wrongAt: number) => Array.from({ length: 10 }, (_, i) => attempt(G4, i * 1000, { correct: i !== wrongAt }))
    expect(strength(history(0)).accuracy).toBeGreaterThan(strength(history(9)).accuracy)
  })

  it('is not trusted before the minimum number of attempts', () => {
    expect(strength(run(4))).toMatchObject({ uncertain: true, mastered: false })
    expect(strength(run(5))).toMatchObject({ uncertain: false, mastered: true })
  })

  it('fades with time', () => {
    expect(strength(run(10), 90 * DAY_MS).strength).toBeLessThan(0.2)
  })

  it('leaves interrupted answers out of speed', () => {
    const history = [...run(9), attempt(G4, 9000, { ms: 60_000 })]
    expect(strength(history).medianResponseMs).toBe(1000)
  })

  it('takes your baseline from the notes you get right', () => {
    const history = [...run(6, { ms: 1200 }), ...run(6, { ms: 5000, correct: false }, C4)]
    expect(baselineMs(history)).toBe(1200)
    expect(baselineMs([])).toBe(DEFAULT_ENGINE_CONFIG.strength.defaultBaselineMs)
  })
})

describe('schedule', () => {
  const at = (days: number, options = {}) => attempt(G4, days * DAY_MS, options)
  const days = (...history: ReturnType<typeof at>[]) => replaySchedule(history, 1000).intervalMs / DAY_MS

  it('grows by 2.2 when fast and 1.2 when slow', () => {
    expect(days(at(0))).toBe(1)
    expect(days(at(0), at(1))).toBeCloseTo(2.2)
    expect(days(at(0), at(1, { ms: 3000 }))).toBeCloseTo(1.2)
  })

  it('does not grow when the same note is crammed in one session', () => {
    expect(days(...Array.from({ length: 20 }, (_, i) => attempt(G4, i * 5000)))).toBe(1)
  })

  it('resets after an error, then comes back the next day', () => {
    const missed = replaySchedule([at(0), at(1), at(4, { correct: false })], 1000)
    expect(missed).toMatchObject({ intervalMs: 0, weak: true, nextDueAt: 4 * DAY_MS })
    expect(days(at(0), at(1), at(4, { correct: false }), attempt(G4, 4 * DAY_MS + 60_000))).toBe(1)
  })

  it('retires an item after several fast reviews, to maintenance intervals', () => {
    const history = [0, 1, 4, 10, 22].map((d) => at(d))
    const schedule = replaySchedule(history, 1000)
    expect(schedule.retired).toBe(true)
    expect(schedule.intervalMs).toBeGreaterThanOrEqual(DEFAULT_ENGINE_CONFIG.schedule.maintenanceIntervalMs)
  })
})

describe('error diagnosis', () => {
  const kind = (id: string, played: number) => classifyError(attempt(id, 0, { played }))

  it('names the confusion behind a wrong note', () => {
    expect(kind(G4, 69)).toBe('neighbor') // A4
    expect(kind(G4, 55)).toBe('octave') // G3
    expect(kind(G4, 68)).toBe('accidental') // G#4
    expect(kind('note:treble:F4:sharp', 65)).toBe('accidental')
    expect(kind('note:treble:G4:natural', 47)).toBe('clef') // second line read in bass clef: B2
    expect(kind('note:bass:F3:natural', 74)).toBe('clef') // read in treble clef: D5
    expect(kind(G4, 62)).toBe('other')
    expect(kind(G4, 67)).toBeNull()
  })
})
