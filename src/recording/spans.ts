import type { TakeEvent } from './take.ts'

export interface Span {
  midi: number
  start: number
  /** Null while the key is still held. */
  end: number | null
}

/** How long each key was held. The pedal is ignored: tiles show what the fingers do. */
export function keySpans(events: readonly TakeEvent[]): Span[] {
  const spans: Span[] = []
  const held = new Map<number, Span>()
  for (const e of events) {
    if (e.type === 'pedal') continue
    const previous = held.get(e.midi)
    if (previous) previous.end = e.t
    held.delete(e.midi)
    if (e.type === 'on') {
      const span: Span = { midi: e.midi, start: e.t, end: null }
      spans.push(span)
      held.set(e.midi, span)
    }
  }
  return spans
}
