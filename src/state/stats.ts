import { useEffect, useState } from 'react'
import { DexieAttemptRepository, sampleHistory } from '../storage/index.ts'
import type { AttemptRepository, ProgressRepository, RhythmRepository, Attempt, Session } from '../storage/index.ts'

/** One repository for the whole app. */
export const attemptRepository: AttemptRepository & ProgressRepository & RhythmRepository = new DexieAttemptRepository()

export interface History {
  attempts: readonly Attempt[]
  sessions: readonly Session[]
}

export type HistoryState = { status: 'loading' } | { status: 'error'; message: string } | ({ status: 'ready' } & History)

/** The stored practice history, or an in-memory sample when `sample` is true. */
export function useHistory(sample: boolean): HistoryState {
  const [stored, setStored] = useState<HistoryState>({ status: 'loading' })
  const [preview] = useState<HistoryState>(() => ({ status: 'ready', ...sampleHistory({ now: Date.now() }) }))

  useEffect(() => {
    let active = true
    Promise.all([attemptRepository.attempts(), attemptRepository.sessions()]).then(
      ([attempts, sessions]) => active && setStored({ status: 'ready', attempts, sessions }),
      (error: unknown) =>
        active && setStored({ status: 'error', message: error instanceof Error ? error.message : String(error) }),
    )
    return () => {
      active = false
    }
  }, [])

  return sample ? preview : stored
}
