import { FIRST_UNDAMPED_MIDI, SustainTracker } from './sustain.ts'

/** `t` is in seconds from the start of the take. */
export type TakeEvent =
  | { type: 'on'; t: number; midi: number; velocity: number }
  | { type: 'off'; t: number; midi: number }
  | { type: 'pedal'; t: number; down: boolean }

/** A recording is the performance itself; the audio is rendered from it on demand. */
export interface NewTake {
  createdAt: number
  duration: number
  events: TakeEvent[]
}

export interface Take extends NewTake {
  id: number
}

export interface Voice {
  midi: number
  velocity: number
  start: number
  /** When the damper falls, or null if the string rings out by itself. */
  end: number | null
}

export const MAX_TAKE_SECONDS = 600
const LEAD_IN = 0.2

/** Cut the silence before the first note. Null when no note was played. */
export function finishTake(events: readonly TakeEvent[], duration: number, createdAt: number): NewTake | null {
  const first = events.find((e) => e.type === 'on')
  if (!first) return null
  const cut = Math.max(0, first.t - LEAD_IN)
  return {
    createdAt,
    duration: duration - cut,
    events: events.map((e) => ({ ...e, t: Math.max(0, e.t - cut) })),
  }
}

/** Turn key and pedal events into the sounds to play. */
export function toVoices({ events, duration }: Pick<NewTake, 'events' | 'duration'>): Voice[] {
  const tracker = new SustainTracker<Voice>()
  const voices: Voice[] = []
  const damp = (released: Voice[], t: number) => released.forEach((v) => (v.end = t))

  for (const event of [...events].sort((a, b) => a.t - b.t)) {
    if (event.type === 'on') {
      const voice: Voice = { midi: event.midi, velocity: event.velocity, start: event.t, end: null }
      voices.push(voice)
      damp(tracker.noteOn(event.midi, voice), event.t)
    } else if (event.type === 'off') damp(tracker.noteOff(event.midi), event.t)
    else damp(tracker.pedal(event.down), event.t)
  }
  damp(tracker.releaseAll().filter((v) => v.midi < FIRST_UNDAMPED_MIDI), duration)
  return voices
}
