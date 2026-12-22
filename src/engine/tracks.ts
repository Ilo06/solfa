/** The curriculum as data: independent tracks, each a ladder of levels. Rhythm levels live in rhythm.ts. */

import type { Clef, KeySignature } from '../notation/types.ts'
import type { Accidental } from '../storage/types.ts'
import { DEFAULT_ENGINE_CONFIG, type EngineConfig } from './config.ts'
import { DEFAULT_LEVELS, type Level } from './curriculum.ts'
import { alteredLetters, TRAPS } from './drills.ts'
import { noteItem } from './items.ts'

export type TrackId = 'notes' | 'intervals' | 'accidentals' | 'hands'

export interface Track {
  id: TrackId
  title: string
  description: string
  levels: readonly Level[]
  config: EngineConfig
}

/** Longer exercises: fewer per session, and more time allowed for each. */
function tuned(length: number, attempts: number, medianMs: number): EngineConfig {
  return {
    ...DEFAULT_ENGINE_CONFIG,
    session: { ...DEFAULT_ENGINE_CONFIG.session, length, fatigue: { ...DEFAULT_ENGINE_CONFIG.session.fatigue, minAnswered: Math.round(length / 2) } },
    unlock: { ...DEFAULT_ENGINE_CONFIG.unlock, attempts, medianMs },
  }
}

const CLEFS: Clef[] = ['treble', 'bass']

const INTERVAL_LEVELS: readonly Level[] = [
  { id: 'steps', title: 'Steps', itemIds: CLEFS.map((c) => `interval:${c}:step`) },
  { id: 'thirds', title: 'Skips (thirds)', itemIds: CLEFS.map((c) => `interval:${c}:third`) },
  { id: 'fifths', title: 'Fifths', itemIds: CLEFS.map((c) => `interval:${c}:fifth`) },
]

function altered(id: string, title: string, accidental: Accidental, letters: string[]): Level {
  return {
    id,
    title,
    itemIds: letters.flatMap((l) => [noteItem('treble', `${l}4`, accidental).id, noteItem('bass', `${l}3`, accidental).id]),
  }
}

/** Keys in circle-of-fifths order, alternating sharps and flats by number of signs. */
export const KEY_ORDER: readonly KeySignature[] = ['G', 'F', 'D', 'Bb', 'A', 'Eb', 'E', 'Ab', 'B', 'Db', 'F#', 'Gb', 'C#', 'Cb']

/** The newest sign of the key in both clefs, an older one, and one natural note to tell apart. */
function keyLevel(key: KeySignature): Level {
  const letters = alteredLetters(key)
  const newest = letters.at(-1)!
  const natural = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].find((l) => !letters.includes(l))
  const items = [`key:${key}:treble:${newest}4`, `key:${key}:bass:${newest}3`, `key:${key}:treble:${newest}5`]
  if (letters.length > 1) items.push(`key:${key}:treble:${letters[0]}4`)
  if (natural) items.push(`key:${key}:treble:${natural}4`)
  return { id: `key-${key}`, title: `Key of ${key} major`, itemIds: items }
}

const ACCIDENTAL_LEVELS: readonly Level[] = [
  altered('sharps', 'Sharps', 'sharp', ['F', 'C', 'G']),
  altered('flats', 'Flats', 'flat', ['B', 'E', 'A']),
  {
    id: 'traps',
    title: 'Naturals and the whole-measure rule',
    itemIds: TRAPS.flatMap((t) => CLEFS.map((c) => `trap:${t}:${c}`)),
  },
  ...KEY_ORDER.map(keyLevel),
]

const HAND_LEVELS: readonly Level[] = [
  { id: 'right', title: 'Right hand alone', itemIds: ['hands:right:steps', 'hands:right:skips'] },
  { id: 'left', title: 'Left hand alone', itemIds: ['hands:left:steps', 'hands:left:skips'] },
  { id: 'together', title: 'Both hands', itemIds: ['hands:both:held', 'hands:both:pairs'] },
]

export const TRACKS: readonly Track[] = [
  { id: 'notes', title: 'Notes', description: 'Anchors, five-finger positions, full staff and ledger lines.', levels: DEFAULT_LEVELS, config: tuned(100, 50, 3000) },
  { id: 'intervals', title: 'Intervals', description: 'Read the distance from one note to the next.', levels: INTERVAL_LEVELS, config: tuned(60, 30, 3000) },
  { id: 'accidentals', title: 'Accidentals and keys', description: 'Sharps, flats, naturals, then key signatures.', levels: ACCIDENTAL_LEVELS, config: tuned(80, 40, 3500) },
  { id: 'hands', title: 'Hands', description: 'Short phrases, one hand then both.', levels: HAND_LEVELS, config: tuned(30, 20, 2500) },
]

export function trackById(id: TrackId): Track {
  return TRACKS.find((t) => t.id === id)!
}
