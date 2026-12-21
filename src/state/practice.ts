import { useCallback, useEffect, useRef, useState } from 'react'
import { pickNote, press, startTrial, toAttempt, type ClefChoice, type TargetNote, type Trial } from '../engine/practice.ts'
import { toEpochMs } from '../storage/index.ts'
import { midiManager } from './midi.ts'
import { attemptRepository } from './stats.ts'

/** Pause on the green note before the next one. */
const NEXT_DELAY_MS = 600

export interface Question {
  /** Changes for every new note, even if the pitch repeats later. */
  number: number
  target: TargetNote
}

export type Feedback = { kind: 'none' } | { kind: 'wrong'; played: number } | { kind: 'right'; readingMs: number }

export function usePractice() {
  const [question, setQuestion] = useState<Question | null>(null)
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'none' })
  const [score, setScore] = useState({ notes: 0, firstTry: 0 })
  const [saveError, setSaveError] = useState<string | null>(null)

  const session = useRef<{ id: string; startedAt: number; choice: ClefChoice } | null>(null)
  const trial = useRef<Trial | null>(null)
  const current = useRef<Question | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const ask = useCallback((previous: Question | null) => {
    if (!session.current) return
    trial.current = null // no answer is accepted until the note is painted
    current.current = {
      number: (previous?.number ?? 0) + 1,
      target: pickNote(session.current.choice, previous?.target ?? null),
    }
    setFeedback({ kind: 'none' })
    setQuestion(current.current)
  }, [])

  /** Call with the paint timestamp (performance.now() clock) of the current note. */
  const shown = useCallback((paintedAt: number) => {
    if (current.current) trial.current = startTrial(current.current.target, toEpochMs(paintedAt))
  }, [])

  const stop = useCallback(() => {
    window.clearTimeout(timer.current)
    session.current = null
    trial.current = null
    current.current = null
    setQuestion(null)
    setFeedback({ kind: 'none' })
  }, [])

  const start = useCallback(
    (choice: ClefChoice) => {
      stop()
      session.current = { id: crypto.randomUUID(), startedAt: Date.now(), choice }
      setScore({ notes: 0, firstTry: 0 })
      setSaveError(null)
      ask(null)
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
      setFeedback({ kind: 'right', readingMs: attempt.firstPressAt - attempt.shownAt })
      setScore((s) => ({ notes: s.notes + 1, firstTry: s.firstTry + (attempt.correct ? 1 : 0) }))
      // The session is rewritten after each note, so closing the tab loses nothing.
      attemptRepository
        .saveSession({ id: active.id, startedAt: active.startedAt, endedAt: Date.now(), level: 'free' })
        .then(() => attemptRepository.addAttempt(attempt))
        .catch((error: unknown) => setSaveError(error instanceof Error ? error.message : String(error)))
      timer.current = window.setTimeout(() => ask(asked), NEXT_DELAY_MS)
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer.current)
    }
  }, [ask])

  return { question, feedback, score, saveError, start, stop, shown }
}
