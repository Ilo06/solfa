import { useCallback, useEffect, useState } from 'react'
import { unlockStatus } from '../engine/curriculum.ts'
import { rhythmStatus, RHYTHM_LEVELS } from '../engine/rhythm.ts'
import { TRACKS, type TrackId } from '../engine/tracks.ts'
import type { Progress } from '../storage/index.ts'
import { attemptRepository } from './stats.ts'

export type AnyTrack = TrackId | 'rhythm'

export interface LevelState {
  track: AnyTrack
  titles: string[]
  progress: Progress
  ready: boolean
  conditions: { name: string; met: boolean; explanation: string }[]
}

async function read(track: AnyTrack): Promise<LevelState> {
  const levels = track === 'rhythm' ? RHYTHM_LEVELS : TRACKS.find((t) => t.id === track)!.levels
  const stored = (await attemptRepository.trackProgress())[track] ?? { levelIndex: 0, highestIndex: 0 }
  const last = levels.length - 1
  const progress = { levelIndex: Math.min(stored.levelIndex, last), highestIndex: Math.min(stored.highestIndex, last) }
  let status
  if (track === 'rhythm') {
    status = rhythmStatus(RHYTHM_LEVELS[progress.levelIndex], await attemptRepository.rhythmAttempts())
  } else {
    const { levels: ladder, config } = TRACKS.find((t) => t.id === track)!
    const ids = new Set(ladder.flatMap((l) => l.itemIds))
    const attempts = (await attemptRepository.attempts()).filter((a) => ids.has(a.itemId))
    status = unlockStatus(ladder[progress.levelIndex], attempts, Date.now(), config)
  }
  return { track, titles: levels.map((l) => l.title), progress, ready: status.ready, conditions: status.conditions }
}

/**
 * The current level of a track and how far it is from unlocking the next one.
 * Reloads each time `idle` becomes true, after `whenSaved` settles.
 */
export function useProgress(track: AnyTrack, idle: boolean, whenSaved: () => Promise<unknown>) {
  const [state, setState] = useState<LevelState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure))

  useEffect(() => {
    if (!idle) return
    let active = true
    whenSaved()
      .then(() => read(track))
      .then((next) => active && setState(next), (failure: unknown) => active && fail(failure))
    return () => {
      active = false
    }
  }, [track, idle, whenSaved])

  const goTo = useCallback(
    async (levelIndex: number) => {
      if (!state) return
      try {
        const highestIndex = Math.max(state.progress.highestIndex, levelIndex)
        await attemptRepository.saveTrackProgress(state.track, { levelIndex, highestIndex })
        setState(await read(state.track))
      } catch (failure) {
        fail(failure)
      }
    },
    [state],
  )

  // Never show the level of the previously selected track.
  return { level: state?.track === track ? state : null, error, goTo }
}
