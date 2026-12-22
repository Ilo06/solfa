import { describe, expect, it } from 'vitest'
import { DEFAULT_LEVELS } from '../src/engine/curriculum.ts'
import { AVERAGE_LEARNER, simulate } from '../src/engine/simulator.ts'

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const SEEDS = [1, 2, 3, 4, 5]

describe('simulated learners', () => {
  it('is reproducible', () => {
    expect(simulate({ days: 5 })).toEqual(simulate({ days: 5 }))
  })

  it('improves and reaches the last level', () => {
    for (const seed of SEEDS) {
      const { days, levelIndex } = simulate({ days: 60, seed })
      expect(levelIndex).toBe(DEFAULT_LEVELS.length - 1)
      expect(mean(days.slice(-10).map((d) => d.accuracy))).toBeGreaterThan(0.9)
      expect(days.every((d) => d.exercises === 100)).toBe(true)
    }
  })

  it('keeps a learner who never learns on the first level', () => {
    const { levelIndex } = simulate({ days: 20, profile: { ...AVERAGE_LEARNER, learningRate: 0 } })
    expect(levelIndex).toBe(0)
  })

  it('unlocks faster for a quick learner than for a slow one', () => {
    const firstDayAt = (learningRate: number, level: string) =>
      mean(SEEDS.map((seed) => simulate({ days: 60, seed, profile: { ...AVERAGE_LEARNER, learningRate } }).days.findIndex((d) => d.levelId === level)))
    expect(firstDayAt(0.3, 'staff-treble')).toBeLessThan(firstDayAt(0.05, 'staff-treble'))
  })

  it('spends more exercises on a troublesome note', () => {
    const G4 = 'note:treble:G4:natural'
    const share = (difficulty: Record<string, number>) =>
      mean(
        SEEDS.map((seed) => {
          const { days } = simulate({ days: 6, seed, profile: { ...AVERAGE_LEARNER, difficulty } })
          return mean(days.slice(1).map((d) => (d.items[G4] ?? 0) / d.exercises))
        }),
      )
    expect(share({ [G4]: 0.15 })).toBeGreaterThan(share({}) * 1.15)
  })

  it('rarely reports fatigue for a learner who never tires', () => {
    const flags = SEEDS.flatMap((seed) => simulate({ days: 30, seed }).days.map((d) => d.suggestStop))
    expect(flags.filter(Boolean).length / flags.length).toBeLessThan(0.05)
  })
})
