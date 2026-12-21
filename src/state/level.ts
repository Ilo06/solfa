import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_LEVELS, unlockStatus, type UnlockStatus } from '../engine/curriculum.ts'
import type { Progress } from '../storage/index.ts'
import { attemptRepository } from './stats.ts'

export interface LevelState {
  progress: Progress
  unlock: UnlockStatus
}

/**
 * The current level and how far it is from unlocking the next one.
 * Reloads each time `idle` becomes true, after `whenSaved` settles.
 */
export function useLevel(idle: boolean, whenSaved: () => Promise<unknown>) {
  const [state, setState] = useState<LevelState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<LevelState> => {
    await whenSaved()
    const [stored, attempts] = await Promise.all([attemptRepository.progress(), attemptRepository.attempts()])
    const last = DEFAULT_LEVELS.length - 1
    const progress = {
      levelIndex: Math.min(stored.levelIndex, last),
      highestIndex: Math.min(stored.highestIndex, last),
    }
    return { progress, unlock: unlockStatus(DEFAULT_LEVELS[progress.levelIndex], attempts, Date.now()) }
  }, [whenSaved])

  useEffect(() => {
    if (!idle) return
    let active = true
    load().then(
      (next) => active && setState(next),
      (failure: unknown) => active && setError(failure instanceof Error ? failure.message : String(failure)),
    )
    return () => {
      active = false
    }
  }, [idle, load])

  const goTo = useCallback(
    async (levelIndex: number) => {
      if (!state) return
      try {
        await attemptRepository.saveProgress({ levelIndex, highestIndex: Math.max(state.progress.highestIndex, levelIndex) })
        setState(await load())
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure))
      }
    },
    [state, load],
  )

  return { level: state, error, goTo }
}
