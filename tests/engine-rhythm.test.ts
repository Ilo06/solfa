import { describe, expect, it } from 'vitest'
import { evaluateRhythm, onsetTimes, rhythmExercise, rhythmStatus, patternKey, RHYTHM_LEVELS } from '../src/engine/rhythm.ts'
import { validateExercise } from '../src/notation/exercise.ts'
import type { RhythmAttempt } from '../src/storage/types.ts'

const press = (times: number[], midi = 60) => times.map((at) => ({ at, midi }))
const onsets = [0, 1000, 2000, 3000]

describe('patterns', () => {
  it('fill their measures exactly', () => {
    for (const level of RHYTHM_LEVELS) {
      for (const pattern of level.patterns) {
        expect(validateExercise(rhythmExercise(pattern, level.pitched))).toEqual([])
      }
    }
  })

  it('places onsets in time, skipping rests', () => {
    const rests = RHYTHM_LEVELS[1].patterns[0]
    expect(onsetTimes(rests, 60)).toEqual([0, 2000, 4000, 5000, 6000])
  })

  it('counts 6/8 in dotted quarters', () => {
    const six = RHYTHM_LEVELS[4].patterns[0]
    expect(onsetTimes(six, 60).at(-1)).toBeCloseTo(3000)
  })
})

describe('timing', () => {
  it('is clean within the tolerance', () => {
    expect(evaluateRhythm(onsets, press([20, 980, 2040, 3000]))).toMatchObject({ clean: true, tendency: 'steady', meanAbsErrorMs: 20 })
  })

  it('tells rushing from dragging', () => {
    expect(evaluateRhythm(onsets, press([-60, 940, 1940, 2940])).tendency).toBe('rushing')
    expect(evaluateRhythm(onsets, press([70, 1070, 2070, 3070])).tendency).toBe('dragging')
  })

  it('counts missed, extra and wrong notes', () => {
    expect(evaluateRhythm(onsets, press([0, 1000, 1500, 3000]))).toMatchObject({ missed: 1, extra: 1, clean: false })
    expect(evaluateRhythm([0], press([0], 62), [60])).toMatchObject({ wrongPitch: 1, clean: false })
    expect(evaluateRhythm(onsets, [])).toMatchObject({ missed: 4, meanErrorMs: null, tendency: null })
  })

  it('unlocks once every pattern was played cleanly and accurately', () => {
    const level = RHYTHM_LEVELS[0]
    const history: RhythmAttempt[] = Array.from({ length: 16 }, (_, i) => ({
      id: i, sessionId: 's', patternId: patternKey(level, level.patterns[i % level.patterns.length]), at: i, tempo: 70,
      clean: true, missed: 0, extra: 0, wrongPitch: 0, meanErrorMs: 0, meanAbsErrorMs: 40,
    }))
    expect(rhythmStatus(level, history).ready).toBe(true)
    expect(rhythmStatus(level, history.slice(0, 5)).ready).toBe(false)
  })
})
