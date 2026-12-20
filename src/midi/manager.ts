import { parseMidiMessage } from './parse.ts'
import type { MidiInputDevice, MidiManagerState, MidiNoteEvent } from './types.ts'

type MidiRequester = { requestMIDIAccess?: Navigator['requestMIDIAccess'] }
type NoteListener = (event: MidiNoteEvent) => void

const INITIAL_STATE: MidiManagerState = {
  status: 'idle',
  message: null,
  devices: [],
  selectedDeviceId: null,
}

function toDevice(input: MIDIInput): MidiInputDevice {
  return {
    id: input.id,
    name: input.name ?? 'Unknown device',
    manufacturer: input.manufacturer ?? '',
    connected: input.state === 'connected',
  }
}

function isPermissionError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'NotAllowedError')
}

/**
 * Thin adapter around the Web MIDI API.
 *
 * - init(): requests access (handles "unavailable" and "permission denied").
 * - state: status, input devices, selected device. Compatible with useSyncExternalStore.
 * - onNote(): typed note-on / note-off events carrying the message timestamp.
 *
 * No React in here; the UI only subscribes.
 */
export class MidiManager {
  private readonly requester: MidiRequester | undefined
  private access: MIDIAccess | null = null
  private state: MidiManagerState = INITIAL_STATE
  private readonly stateListeners = new Set<() => void>()
  private readonly noteListeners = new Set<NoteListener>()

  constructor(requester: MidiRequester | undefined = typeof navigator === 'undefined' ? undefined : navigator) {
    this.requester = requester
  }

  /** Stable reference between changes, as useSyncExternalStore requires. */
  getState = (): MidiManagerState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }

  onNote(listener: NoteListener): () => void {
    this.noteListeners.add(listener)
    return () => {
      this.noteListeners.delete(listener)
    }
  }

  /** Request MIDI access. Safe to call again (e.g. a "Retry" button after a denial). */
  async init(): Promise<void> {
    if (this.state.status === 'requesting' || this.state.status === 'ready') return

    if (!this.requester || typeof this.requester.requestMIDIAccess !== 'function') {
      this.setState({
        status: 'unsupported',
        message:
          'Web MIDI is not available in this browser. Use Chrome or Edge on a secure (https or localhost) page.',
      })
      return
    }

    this.setState({ status: 'requesting', message: null })

    try {
      const access = await this.requester.requestMIDIAccess({ sysex: false })
      this.access = access
      access.onstatechange = () => this.refreshDevices()
      this.setState({ status: 'ready', message: null })
      this.refreshDevices()
    } catch (error) {
      if (isPermissionError(error)) {
        this.setState({
          status: 'denied',
          message:
            'MIDI access was denied. Allow MIDI devices for this site in the browser address bar, then retry.',
        })
      } else {
        const detail = error instanceof Error ? error.message : String(error)
        this.setState({ status: 'error', message: `Could not start MIDI: ${detail}` })
      }
    }
  }

  /** Listen to one input, or to every input when id is null. */
  selectDevice(id: string | null): void {
    if (id === this.state.selectedDeviceId) return
    this.setState({ selectedDeviceId: id })
  }

  dispose(): void {
    if (this.access) {
      this.access.onstatechange = null
      this.access.inputs.forEach((input) => {
        input.onmidimessage = null
      })
      this.access = null
    }
    this.noteListeners.clear()
    this.setState({ ...INITIAL_STATE })
  }

  private refreshDevices(): void {
    if (!this.access) return
    const devices: MidiInputDevice[] = []

    this.access.inputs.forEach((input) => {
      devices.push(toDevice(input))
      // (Re)bind on every refresh: hot-plugged inputs appear in the live map.
      input.onmidimessage = (event) => this.handleMessage(input, event)
    })

    this.setState({ devices })
  }

  private handleMessage(input: MIDIInput, event: MIDIMessageEvent): void {
    const receivedAt = performance.now()
    const { selectedDeviceId } = this.state
    if (selectedDeviceId !== null && selectedDeviceId !== input.id) return

    const note = parseMidiMessage(event.data, {
      timestamp: event.timeStamp,
      receivedAt,
      deviceId: input.id,
      deviceName: input.name ?? 'Unknown device',
    })
    if (!note) return

    for (const listener of this.noteListeners) listener(note)
  }

  private setState(patch: Partial<MidiManagerState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.stateListeners) listener()
  }
}
