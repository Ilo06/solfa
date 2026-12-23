import { enharmonicPair, midiToNoteName } from './notes.ts'
import type { MidiNoteEvent } from './types.ts'

const NOTE_OFF = 0x80
const NOTE_ON = 0x90

export interface MessageSource {
  timestamp: number
  receivedAt: number
  deviceId: string
  deviceName: string
}

/**
 * Turn a raw MIDI message into a typed note event.
 * Returns null for anything that is not a note message (control change, pitch bend,
 * clock, sustain pedal...) or for a malformed one.
 * A note-on with velocity 0 is a note-off by MIDI convention.
 */
export function parseMidiMessage(
  data: ArrayLike<number> | null | undefined,
  source: MessageSource,
): MidiNoteEvent | null {
  if (!data || data.length < 3) return null

  const status = data[0]
  const kind = status & 0xf0
  const midiNote = data[1]
  const velocity = data[2]

  if (kind !== NOTE_ON && kind !== NOTE_OFF) return null
  if (!Number.isInteger(midiNote) || midiNote < 0 || midiNote > 127) return null

  const type = kind === NOTE_ON && velocity > 0 ? 'noteOn' : 'noteOff'
  const pair = enharmonicPair(midiNote)

  return {
    type,
    midiNote,
    velocity: type === 'noteOn' ? velocity : 0,
    name: midiToNoteName(midiNote, 'sharp'),
    enharmonicName: pair ? midiToNoteName(midiNote, 'flat') : null,
    timestamp: source.timestamp,
    receivedAt: source.receivedAt,
    channel: (status & 0x0f) + 1,
    deviceId: source.deviceId,
    deviceName: source.deviceName,
  }
}

const CONTROL_CHANGE = 0xb0
const SUSTAIN_CONTROLLER = 64

/** The sustain pedal position, or null for any other message. Values from 64 up mean "down". */
export function parseSustainMessage(data: ArrayLike<number> | null | undefined): boolean | null {
  if (!data || data.length < 3) return null
  if ((data[0] & 0xf0) !== CONTROL_CHANGE || data[1] !== SUSTAIN_CONTROLLER) return null
  return data[2] >= 64
}
