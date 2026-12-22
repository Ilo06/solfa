import { useCallback, useEffect, useRef, useState } from 'react'
import { flattenExercise } from '../notation/exercise.ts'
import type { Exercise } from '../notation/types.ts'
import {
  beatsIn,
  DEFAULT_RHYTHM_CONFIG,
  evaluateRhythm,
  onsetTimes,
  patternKey,
  pickPattern,
  rhythmExercise,
  RHYTHM_LEVELS,
  toRhythmAttempt,
  type RhythmPress,
  type RhythmResult,
} from '../engine/rhythm.ts'
import { playClicks, unlockAudio, type Clicks } from './metronome.ts'
import { midiManager } from './midi.ts'
import { attemptRepository } from './stats.ts'

const LOOK_MS = 2000
const RESULT_MS = 3500

export interface RhythmQuestion {
  number: number
  exercise: Exercise
  pitched: boolean
}

export type RhythmPhase =
  | { kind: 'look' }
  | { kind: 'beat'; countIn: boolean; beat: number }
  | { kind: 'result'; result: RhythmResult }

interface Active {
  id: string
  startedAt: number
  levelIndex: number
  tempo: number
  offsetMs: number
  previous: string | null
  number: number
}

export function useRhythm() {
  const [question, setQuestion] = useState<RhythmQuestion | null>(null)
  const [phase, setPhase] = useState<RhythmPhase>({ kind: 'look' })
  const [score, setScore] = useState({ played: 0, clean: 0 })
  const [error, setError] = useState<string | null>(null)

  const session = useRef<Active | null>(null)
  const presses = useRef<RhythmPress[] | null>(null)
  const clicks = useRef<Clicks | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const frame = useRef<number | undefined>(undefined)
  const saved = useRef<Promise<unknown>>(Promise.resolve())
  const token = useRef(0)
  /** The latest `next`, for the timers and `start`. */
  const nextRef = useRef<() => Promise<void>>(async () => {})

  const halt = useCallback(() => {
    token.current++
    window.clearTimeout(timer.current)
    if (frame.current !== undefined) cancelAnimationFrame(frame.current)
    clicks.current?.cancel()
    presses.current = null
    session.current = null
  }, [])

  const stop = useCallback(() => {
    halt()
    setQuestion(null)
  }, [halt])

  const next = useCallback(async () => {
    const run = token.current
    const active = session.current
    if (!active) return
    if (active.number >= DEFAULT_RHYTHM_CONFIG.sessionLength || Date.now() - active.startedAt >= 15 * 60_000) return stop()

    const level = RHYTHM_LEVELS[active.levelIndex]
    await saved.current
    const history = await attemptRepository.rhythmAttempts()
    if (run !== token.current) return
    const pattern = pickPattern(level, history, active.previous)
    const exercise = rhythmExercise(pattern, level.pitched)
    active.previous = pattern.id
    active.number++
    setPhase({ kind: 'look' })
    setQuestion({ number: active.number, exercise, pitched: level.pitched })

    timer.current = window.setTimeout(() => {
      const beats = beatsIn(pattern.time)
      const beatMs = 60_000 / active.tempo
      // One measure of count-in, then the two measures of the pattern.
      const total = beats.count * 3
      clicks.current = playClicks(total, beatMs, beats.count)
      const clickStart = clicks.current.startsAt
      const downbeat = clickStart + beats.count * beatMs
      presses.current = []

      const tick = () => {
        const beat = Math.floor((performance.now() - clickStart) / beatMs)
        if (beat >= 0 && beat < total) {
          setPhase((p) => {
            const countIn = beat < beats.count
            const inMeasure = beat % beats.count
            return p.kind === 'beat' && p.beat === inMeasure && p.countIn === countIn ? p : { kind: 'beat', countIn, beat: inMeasure }
          })
        }
        frame.current = requestAnimationFrame(tick)
      }
      tick()

      timer.current = window.setTimeout(
        () => {
          cancelAnimationFrame(frame.current!)
          const onsets = onsetTimes(pattern, active.tempo).map((t) => downbeat + t + active.offsetMs)
          const pitches = level.pitched ? flattenExercise(exercise).map((e) => e.midi[0]) : null
          // Presses long before the first note are warming the fingers up, not part of the answer.
          const played = (presses.current ?? []).filter((p) => p.at >= onsets[0] - Math.min(400, beatMs / 2))
          presses.current = null
          const result = evaluateRhythm(onsets, played, pitches)
          setPhase({ kind: 'result', result })
          setScore((s) => ({ played: s.played + 1, clean: s.clean + (result.clean ? 1 : 0) }))
          const attempt = toRhythmAttempt(result, {
            sessionId: active.id,
            patternId: patternKey(level, pattern),
            at: Date.now(),
            tempo: active.tempo,
          })
          saved.current = saved.current
            .then(() => attemptRepository.addRhythmAttempt(attempt))
            .catch((failure: unknown) => setError(`The last pattern was not saved: ${String(failure)}`))
          timer.current = window.setTimeout(() => void nextRef.current(), RESULT_MS)
        },
        downbeat + beats.count * 2 * beatMs + 200 - performance.now(),
      )
    }, LOOK_MS)
  }, [stop])

  useEffect(() => {
    nextRef.current = next
  }, [next])

  const start = useCallback(
    async (levelIndex: number, tempo: number, offsetMs: number) => {
      halt()
      setError(null)
      setScore({ played: 0, clean: 0 })
      try {
        await unlockAudio()
        session.current = { id: crypto.randomUUID(), startedAt: Date.now(), levelIndex, tempo, offsetMs, previous: null, number: 0 }
        await nextRef.current()
      } catch (failure) {
        setError(`The session could not start: ${failure instanceof Error ? failure.message : String(failure)}`)
      }
    },
    [halt],
  )

  useEffect(() => {
    void midiManager.init()
    const unsubscribe = midiManager.onNote((event) => {
      if (event.type === 'noteOn') presses.current?.push({ at: event.timestamp, midi: event.midiNote })
    })
    return () => {
      unsubscribe()
      halt()
    }
  }, [halt])

  const whenSaved = useCallback(() => saved.current, [])

  return { question, phase, score, error, start, stop, whenSaved }
}
