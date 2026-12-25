import { Capacitor } from '@capacitor/core'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { nativeMidi } from '../midi/native.ts'
import { LatencyTracker, MidiManager } from '../midi/index.ts'
import type { LatencyStats, MidiManagerState, MidiNoteEvent } from '../midi/index.ts'

/** One manager for the whole app. */
export const midiManager = new MidiManager(Capacitor.isNativePlatform() ? nativeMidi : undefined)

export function useMidiState(): MidiManagerState {
  return useSyncExternalStore(midiManager.subscribe, midiManager.getState, midiManager.getState)
}

export interface LoggedEvent extends MidiNoteEvent {
  /** Monotonic id for React keys. */
  seq: number
  /** receivedAt - timestamp, in ms. */
  latency: number
}

const LOG_SIZE = 14
const NO_NOTES: ReadonlySet<number> = new Set()

export interface MidiMonitor {
  /** MIDI numbers currently held down. */
  activeNotes: ReadonlySet<number>
  log: readonly LoggedEvent[]
  latency: LatencyStats
  resetLatency: () => void
}

/** Live view of what is being played: held notes, event log and latency stats. */
export function useMidiMonitor(): MidiMonitor {
  const { devices } = useMidiState()
  const tracker = useMemo(() => new LatencyTracker(200), [])
  const seq = useRef(0)

  const [activeNotes, setActiveNotes] = useState<ReadonlySet<number>>(() => new Set())
  const [log, setLog] = useState<readonly LoggedEvent[]>([])
  const [latency, setLatency] = useState<LatencyStats>(() => tracker.stats())

  useEffect(() => {
    return midiManager.onNote((event) => {
      const sample = event.receivedAt - event.timestamp
      tracker.add(sample)
      setLatency(tracker.stats())

      setActiveNotes((prev) => {
        const next = new Set(prev)
        if (event.type === 'noteOn') next.add(event.midiNote)
        else next.delete(event.midiNote)
        return next
      })

      seq.current += 1
      const logged: LoggedEvent = { ...event, seq: seq.current, latency: sample }
      setLog((prev) => [logged, ...prev].slice(0, LOG_SIZE))
    })
  }, [tracker])

  const resetLatency = useCallback(() => {
    tracker.reset()
    setLatency(tracker.stats())
  }, [tracker])

  // If every input goes away, a held note can never be released: show none.
  const anyConnected = devices.some((d) => d.connected)

  return { activeNotes: anyConnected ? activeNotes : NO_NOTES, log, latency, resetLatency }
}
