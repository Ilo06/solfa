import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_LEVELS } from '../engine/curriculum.ts'
import { parseItemId } from '../engine/items.ts'
import { pickNote, press, startTrial, toAttempt, type ClefChoice, type TargetNote, type Trial } from '../engine/practice.ts'
import { createSession, currentExercise, recordAnswer, type SessionState } from '../engine/session.ts'
import { toEpochMs } from '../storage/index.ts'
import { midiManager } from './midi.ts'
import { attemptRepository } from './stats.ts'

/** Pause on the green note before the next one. */
const NEXT_DELAY_MS = 600

/** A guided session follows the engine; a free drill picks random notes. */
export type Plan = { mode: 'guided'; levelIndex: number } | { mode: 'free'; choice: ClefChoice }

export interface Question {
  /** Changes for every new note, even if the pitch repeats later. */
  number: number
  target: TargetNote
  /** Why the engine chose this note; null in a free drill. */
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
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function usePractice() {
  const [status, setStatus] = useState<Status>('idle')
  const [question, setQuestion] = useState<Question | null>(null)
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'none' })
  const [score, setScore] = useState({ notes: 0, firstTry: 0 })
  const [suggestStop, setSuggestStop] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const session = useRef<Active | null>(null)
  const trial = useRef<Trial | null>(null)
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
    trial.current = null
    current.current = null
    setStatus('idle')
    setQuestion(null)
    setFeedback({ kind: 'none' })
  }, [])

  const ask = useCallback(
    (previous: Question | null) => {
      const active = session.current
      if (!active) return
      let next: Pick<Question, 'target' | 'reason' | 'total'>
      if (active.engine) {
        const exercise = currentExercise(active.engine)
        if (!exercise) return stop()
        next = { target: parseItemId(exercise.itemId), reason: exercise.reason, total: active.engine.queue.length }
      } else {
        const choice = active.plan.mode === 'free' ? active.plan.choice : 'both'
        next = { target: pickNote(choice, previous?.target ?? null), reason: null, total: null }
      }
      trial.current = null // no answer is accepted until the note is painted
      current.current = { number: (previous?.number ?? 0) + 1, ...next }
      setFeedback({ kind: 'none' })
      setQuestion(current.current)
    },
    [stop],
  )

  /** Call with the paint timestamp (performance.now() clock) of the current note. */
  const shown = useCallback((paintedAt: number) => {
    if (current.current) trial.current = startTrial(current.current.target, toEpochMs(paintedAt))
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
          const attempts = await attemptRepository.attempts()
          engine = createSession({ attempts, now: Date.now(), levelIndex: plan.levelIndex })
        }
        if (token !== run.current) return
        session.current = { id: crypto.randomUUID(), startedAt: Date.now(), plan, engine }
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
      if (event.type !== 'noteOn' || !active || !asked || !trial.current) return

      const answer = press(trial.current, event.midiNote, toEpochMs(event.timestamp))
      if (answer.result === 'ignored') return
      trial.current = answer.trial
      if (answer.result === 'wrong') {
        setFeedback({ kind: 'wrong', played: event.midiNote })
        return
      }

      const attempt = toAttempt(answer.trial, active.id, `${active.id}:${asked.number}`)
      trial.current = null
      if (active.engine) {
        active.engine = recordAnswer(active.engine, attempt)
        setSuggestStop(active.engine.suggestStop)
      }
      setFeedback({ kind: 'right', readingMs: attempt.firstPressAt - attempt.shownAt })
      setScore((s) => ({ notes: s.notes + 1, firstTry: s.firstTry + (attempt.correct ? 1 : 0) }))
      // The session is rewritten after each note, so closing the tab loses nothing.
      const level = active.plan.mode === 'guided' ? DEFAULT_LEVELS[active.plan.levelIndex].id : 'free'
      saved.current = saved.current
        .then(() => attemptRepository.saveSession({ id: active.id, startedAt: active.startedAt, endedAt: Date.now(), level }))
        .then(() => attemptRepository.addAttempt(attempt))
        .catch((failure: unknown) => setError(`The last note was not saved: ${message(failure)}`))
      timer.current = window.setTimeout(() => ask(asked), NEXT_DELAY_MS)
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer.current)
    }
  }, [ask])

  /** Resolves when the answers are stored: wait for it before reading the history. */
  const whenSaved = useCallback(() => saved.current, [])

  return { status, question, feedback, score, suggestStop, error, start, stop, shown, whenSaved }
}
