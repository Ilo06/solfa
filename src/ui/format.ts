import { prettyNoteName } from '../midi/notes.ts'
import type { Accidental } from '../storage/index.ts'

const SIGN: Record<Accidental, string> = { sharp: '#', flat: 'b', natural: '' }

export function noteLabel(pitch: string, accidental: Accidental = 'natural'): string {
  return prettyNoteName(`${pitch[0]}${SIGN[accidental]}${pitch.slice(1)}`)
}

export function seconds(ms: number | null): string {
  return ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`
}

export function percent(share: number | null): string {
  return share === null ? '–' : `${Math.round(share * 100)}%`
}

export function shortDate(time: number): string {
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Readable name of an item other than a single note, e.g. "Treble fifths" or "Right hand, steps". */
export function itemLabel(itemId: string): string {
  const [kind, a, b, c] = itemId.split(':')
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
  if (kind === 'interval') return `${cap(a)} ${b === 'step' ? 'steps' : b === 'third' ? 'skips (thirds)' : 'fifths'}`
  if (kind === 'trap') {
    const names: Record<string, string> = {
      carry: 'accidental carried in the measure',
      barline: 'accidental cancelled by the bar line',
      cancel: 'natural sign',
      octave: 'same letter, other octave',
    }
    return `${cap(b)}: ${names[a]}`
  }
  if (kind === 'key') return `Key of ${a}: ${b} ${noteLabel(c)}`
  if (kind === 'hands') return a === 'both' ? `Both hands, ${b === 'held' ? 'one holding' : 'together'}` : `${cap(a)} hand, ${b}`
  return itemId
}
