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
