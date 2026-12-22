/**
 * Levels as data, and the conditions that unlock the next one. This is a small ladder of natural
 * notes; the full curriculum (stage 5) replaces `DEFAULT_LEVELS` without touching the rules.
 */

import type { Clef } from '../notation/types.ts'
import type { NewAttempt } from '../storage/types.ts'
import { median } from '../storage/stats.ts'
import { DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { noteItem } from './items.ts'
import { itemStrengths, timedReadings } from './strength.ts'

export interface Level {
  id: string
  title: string
  /** Items introduced by this level, in the order they should be learned. */
  itemIds: readonly string[]
}

function level(id: string, title: string, notes: [Clef, string][]): Level {
  return { id, title, itemIds: notes.map(([clef, pitch]) => noteItem(clef, pitch).id) }
}

/** (a) five-finger positions, anchors first, then (b) the full staff and ledger lines. */
export const DEFAULT_LEVELS: readonly Level[] = [
  level('anchors', 'Anchors: middle C, treble G, bass F', [['treble', 'C4'], ['treble', 'G4'], ['bass', 'F3']]),
  level('right-position', 'Right hand, five notes from middle C', [['treble', 'D4'], ['treble', 'E4'], ['treble', 'F4']]),
  level('left-position', 'Left hand, five notes from C3', [['bass', 'C3'], ['bass', 'D3'], ['bass', 'E3'], ['bass', 'G3']]),
  level('neighbors', 'Around the positions', [
    ['treble', 'A4'], ['treble', 'B4'], ['bass', 'A3'], ['bass', 'B3'], ['bass', 'C4'],
  ]),
  level('staff-treble', 'Rest of the treble staff', [['treble', 'C5'], ['treble', 'D5'], ['treble', 'E5'], ['treble', 'F5']]),
  level('staff-bass', 'Rest of the bass staff', [['bass', 'B2'], ['bass', 'A2'], ['bass', 'G2']]),
  level('ledger', 'Ledger lines and edges', [['treble', 'G5'], ['treble', 'A5'], ['bass', 'F2'], ['bass', 'E2']]),
]

/** Level index in the five-level ladder of stage 4, mapped to this one (stored progress). */
export const LEGACY_LEVEL_INDEX: readonly number[] = [0, 1, 3, 5, 6]

export interface UnlockCondition {
  name: 'mastery' | 'accuracy' | 'speed'
  current: number | null
  required: number
  met: boolean
  explanation: string
}

export interface UnlockStatus {
  levelId: string
  ready: boolean
  conditions: UnlockCondition[]
}

const percent = (share: number) => `${Math.floor(share * 100)}%`

export function unlockStatus(
  current: Level,
  attempts: readonly NewAttempt[],
  now: number,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): UnlockStatus {
  const c = config.unlock
  const strengths = itemStrengths(attempts, now, config)
  const mastered = current.itemIds.filter((id) => strengths.get(id)?.mastered).length / current.itemIds.length

  const ids = new Set(current.itemIds)
  const recent = attempts
    .filter((a) => ids.has(a.itemId))
    .sort((a, b) => a.shownAt - b.shownAt)
    .slice(-c.attempts)
  const enough = recent.length >= c.attempts
  const accuracy = recent.length === 0 ? null : recent.filter((a) => a.correct).length / recent.length
  const medianMs = median(timedReadings(recent, config))

  const conditions: UnlockCondition[] = [
    {
      name: 'mastery',
      current: mastered,
      required: c.masteredShare,
      met: mastered >= c.masteredShare,
      explanation: `${percent(c.masteredShare)} of the notes mastered, you are at ${percent(mastered)}`,
    },
    {
      name: 'accuracy',
      current: accuracy,
      required: c.accuracy,
      met: enough && accuracy !== null && accuracy >= c.accuracy,
      explanation: enough
        ? `${percent(c.accuracy)} right first time over the last ${c.attempts}, you are at ${percent(accuracy!)}`
        : `${c.attempts} answers on this level needed, you have ${recent.length}`,
    },
    {
      name: 'speed',
      current: medianMs,
      required: c.medianMs,
      met: medianMs !== null && medianMs <= c.medianMs,
      explanation:
        `median reading time under ${(c.medianMs / 1000).toFixed(1)} s` +
        (medianMs === null ? '' : `, you are at ${(medianMs / 1000).toFixed(1)} s`),
    },
  ]
  return { levelId: current.id, ready: conditions.every((x) => x.met), conditions }
}
