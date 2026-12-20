export type MidiStatus =
  /** init() not called yet. */
  | 'idle'
  /** Waiting for the browser permission prompt. */
  | 'requesting'
  | 'ready'
  /** Web MIDI is not available (Safari, Firefox without add-on, insecure context...). */
  | 'unsupported'
  /** The user (or a policy) refused MIDI access. */
  | 'denied'
  /** Any other failure while requesting access. */
  | 'error'

export type MidiNoteEventType = 'noteOn' | 'noteOff'

/**
 * A note event coming from a MIDI input.
 * Velocity is deliberately not exposed: dynamics are out of scope for Solfa.
 */
export interface MidiNoteEvent {
  type: MidiNoteEventType
  /** MIDI note number, 0-127 (60 = C4). */
  midiNote: number
  /** Sharp spelling, e.g. "C#4" (naturals are the same in both spellings). */
  name: string
  /** Flat spelling for black keys ("Db4"), null for natural notes. */
  enharmonicName: string | null
  /**
   * High-resolution timestamp of the MIDI message (ms, same clock as performance.now()).
   * This is the time the message reached the browser, not the time our handler ran.
   */
  timestamp: number
  /** performance.now() when our handler ran. receivedAt - timestamp is the handler latency. */
  receivedAt: number
  /** MIDI channel 1-16. */
  channel: number
  deviceId: string
  deviceName: string
}

export interface MidiInputDevice {
  id: string
  name: string
  manufacturer: string
  /** Physical connection state reported by the browser. */
  connected: boolean
}

export interface MidiManagerState {
  status: MidiStatus
  /** Human-readable explanation when status is 'unsupported', 'denied' or 'error'. */
  message: string | null
  devices: readonly MidiInputDevice[]
  /** null means "listen to every input". */
  selectedDeviceId: string | null
}
