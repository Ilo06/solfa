/**
 * The free drill: one random natural note.
 * Pure TypeScript. Guided sessions choose items with `session.ts`; `pickNote` serves the free drill.
 */

import { diatonicIndex, naturalMidi } from '../notation/pitch.ts'
import type { Clef } from '../notation/types.ts'
import type { Accidental } from '../storage/types.ts'

export type ClefChoice = Clef | 'both'

export interface TargetNote {
  clef: Clef
  pitch: string
  midi: number
  /** Natural when absent. */
  accidental?: Accidental
}

const RANGE: Record<Clef, [string, string]> = { treble: ['C4', 'A5'], bass: ['E2', 'C4'] }
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

export function notePool(choice: ClefChoice): TargetNote[] {
  const clefs: Clef[] = choice === 'both' ? ['treble', 'bass'] : [choice]
  return clefs.flatMap((clef) => {
    const low = diatonicIndex(RANGE[clef][0])
    const high = diatonicIndex(RANGE[clef][1])
    return Array.from({ length: high - low + 1 }, (_, i) => {
      const pitch = `${LETTERS[(low + i) % 7]}${Math.floor((low + i) / 7)}`
      return { clef, pitch, midi: naturalMidi(pitch) }
    })
  })
}

/** A random note, never the same one twice in a row. */
export function pickNote(choice: ClefChoice, previous: TargetNote | null, random: () => number = Math.random): TargetNote {
  const pool = notePool(choice).filter((n) => n.clef !== previous?.clef || n.pitch !== previous.pitch)
  return pool[Math.floor(random() * pool.length)]
}
