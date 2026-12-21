import { parseItemId } from '../../src/engine/items.ts'
import type { Attempt } from '../../src/storage/types.ts'

export const G4 = 'note:treble:G4:natural'
export const C4 = 'note:treble:C4:natural'
export const F3 = 'note:bass:F3:natural'

export function attempt(itemId: string, shownAt: number, { ms = 1000, correct = true, played }: { ms?: number; correct?: boolean; played?: number } = {}): Attempt {
  const item = parseItemId(itemId)
  const first = played ?? (correct ? item.midi : item.midi + 2)
  return {
    id: shownAt,
    sessionId: 's',
    exerciseId: `e${shownAt}`,
    itemId,
    pitch: item.pitch,
    accidental: item.accidental,
    targetMidi: item.midi,
    clef: item.clef,
    hand: item.hand,
    shownAt,
    firstPressAt: shownAt + ms,
    playedNotes: first === item.midi ? [item.midi] : [first, item.midi],
    correct: first === item.midi,
    tries: first === item.midi ? 1 : 2,
  }
}
