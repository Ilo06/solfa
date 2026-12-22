import { useCallback, useEffect, useRef, useState } from 'react'
import { buildDrill, type Drill } from '../engine/drills.ts'
import { pickNote, type ClefChoice, type TargetNote } from '../engine/practice.ts'
import { createSession, currentExercise, recordAnswer, type SessionState } from '../engine/session.ts'
import { noteItem } from '../engine/items.ts'
import { trackById, type TrackId } from '../engine/tracks.ts'
import { pressRun, runToAttempt, startRun, type Run } from '../engine/validators.ts'
import { toEpochMs } from '../storage/index.ts'
import { midiManager } from './midi.ts'
import { attemptRepository } from './stats.ts'

/** Pause on the green notes before the next exercise. */
const NEXT_DELAY_MS = 600

/** A guided session follows the engine; a free drill picks random notes. */
export type Plan =
  | { mode: 'guided'; track: TrackId; levelIndex: number; fingering: boolean }
  | { mode: 'free'; choice: ClefChoice; fingering: boolean }

export interface Question {
  /** Changes for every new exercise, even if the item repeats later. */
  number: number
  drill: Drill
  /** Why the engine chose it; null in a free drill. */
  reason: string | null
  /** Planned length of the session; null in a free drill. */
  total: number | null
}

export type Feedback = { kind: 'none' } | { kind: 'wrong'; played: number } | { kind: 'right'; readingMs: number }

export type Status = 'idle' | 'preparing' | 'playing'

interface Active {
  id: string
  startedAt: number
  plan: Plan
  engine: SessionState | null
  previous: TargetNote | null
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function usePractice() {
  const [status, setStatus] = useState<Status>('idle')
  const [question, setQuestion] = useState<Question | null>(null)
  const [step, setStep] = useState(0)
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'none' })
  const [score, setScore] = useState({ notes: 0, firstTry: 0 })
  const [suggestStop, setSuggestStop] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const session = useRef<Active | null>(null)
  const exerciseRun = useRef<Run | null>(null)
  const current = useRef<Question | null>(null)
  const timer = useRef<number | undefined>(undefined)
  /** Settles once every answer given so far is stored. */
  const saved = useRef<Promise<unknown>>(Promise.resolve())
  /** Changes on every start and stop, so a slow start cannot revive a stopped session. */
  const run = useRef(0)

  const stop = useCallback(() => {
    run.current++
    window.clearTimeout(timer.current)
    session.current = null
    exerciseRun.current = null
    current.current = null
    setStatus('idle')
    setQuestion(null)
    setFeedback({ kind: 'none' })
  }, [])

  const ask = useCallback(
    (previous: Question | null) => {
      const active = session.current
      if (!active) return
      const { fingering } = active.plan
      let next: Pick<Question, 'drill' | 'reason' | 'total'>
      if (active.engine) {
        const exercise = currentExercise(active.engine)
        const outOfTime = Date.now() - active.startedAt >= active.engine.config.session.maxDurationMs
        if (!exercise || outOfTime) return stop()
        next = { drill: buildDrill(exercise.itemId, { fingering }), reason: exercise.reason, total: active.engine.queue.length }
      } else {
        const choice = active.plan.mode === 'free' ? active.plan.choice : 'both'
        const target = pickNote(choice, active.previous)
        active.previous = target
        next = { drill: buildDrill(noteItem(target.clef, target.pitch).id, { fingering }), reason: null, total: null }
      }
      exerciseRun.current = null // no answer is accepted until the notes are painted
      current.current = { number: (previous?.number ?? 0) + 1, ...next }
      setStep(0)
      setFeedback({ kind: 'none' })
      setQuestion(current.current)
    },
    [stop],
  )

  /** Call with the paint timestamp (performance.now() clock). Only the first paint of an exercise counts. */
  const shown = useCallback((paintedAt: number) => {
    if (current.current && !exerciseRun.current) {
      exerciseRun.current = startRun(current.current.drill, toEpochMs(paintedAt))
    }
  }, [])

  const start = useCallback(
    async (plan: Plan) => {
      stop()
      const token = run.current
      setStatus('preparing')
      setScore({ notes: 0, firstTry: 0 })
      setSuggestStop(false)
      setError(null)
      try {
        let engine: SessionState | null = null
        if (plan.mode === 'guided') {
          await saved.current
          const { levels, config } = trackById(plan.track)
          const ids = new Set(levels.flatMap((l) => l.itemIds))
          const attempts = (await attemptRepository.attempts()).filter((a) => ids.has(a.itemId))
          engine = createSession({ attempts, now: Date.now(), levels, config, levelIndex: plan.levelIndex })
        }
        if (token !== run.current) return
        session.current = { id: crypto.randomUUID(), startedAt: Date.now(), plan, engine, previous: null }
        setStatus('playing')
        ask(null)
      } catch (failure) {
        if (token !== run.current) return
        setStatus('idle')
        setError(`The session could not start: ${message(failure)}`)
      }
    },
    [ask, stop],
  )

  useEffect(() => {
    void midiManager.init()
    const unsubscribe = midiManager.onNote((event) => {
      const active = session.current
      const asked = current.current
      if (event.type !== 'noteOn' || !active || !asked || !exerciseRun.current) return

      const answer = pressRun(exerciseRun.current, event.midiNote, toEpochMs(event.timestamp))
      if (answer.result === 'ignored') return
      exerciseRun.current = answer.run
      if (answer.result === 'wrong') return setFeedback({ kind: 'wrong', played: event.midiNote })
      if (answer.result === 'partial') return
      setStep(answer.run.step)
      if (answer.result === 'step') return setFeedback({ kind: 'none' })

      const attempt = runToAttempt(answer.run, active.id, `${active.id}:${asked.number}`)
      exerciseRun.current = null
      current.current = null
      if (active.engine) {
        active.engine = recordAnswer(active.engine, attempt)
        setSuggestStop(active.engine.suggestStop)
      }
      setFeedback({ kind: 'right', readingMs: attempt.firstPressAt - attempt.shownAt })
      setScore((s) => ({ notes: s.notes + 1, firstTry: s.firstTry + (attempt.correct ? 1 : 0) }))
      // The session is rewritten after each exercise, so closing the tab loses nothing.
      const level =
        active.plan.mode === 'guided' ? `${active.plan.track}:${trackById(active.plan.track).levels[active.plan.levelIndex].id}` : 'free'
      saved.current = saved.current
        .then(() => attemptRepository.saveSession({ id: active.id, startedAt: active.startedAt, endedAt: Date.now(), level }))
        .then(() => attemptRepository.addAttempt(attempt))
        .catch((failure: unknown) => setError(`The last answer was not saved: ${message(failure)}`))
      timer.current = window.setTimeout(() => ask(asked), NEXT_DELAY_MS)
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer.current)
    }
  }, [ask])

  /** Resolves when the answers are stored: wait for it before reading the history. */
  const whenSaved = useCallback(() => saved.current, [])

  return { status, question, step, feedback, score, suggestStop, error, start, stop, shown, whenSaved }
}
