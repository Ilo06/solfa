import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'

// Android's WebView has no Web MIDI: this mimics the part of it that MidiManager uses.
type Device = { id: string; name: string; manufacturer: string }
type Devices = { devices: Device[] }
type Message = { id: string; data: number[]; time: number }

const UsbMidi = registerPlugin<{
  start(): Promise<Devices>
  addListener(event: 'devices', cb: (e: Devices) => void): Promise<PluginListenerHandle>
  addListener(event: 'message', cb: (e: Message) => void): Promise<PluginListenerHandle>
}>('UsbMidi')

const inputs = new Map<string, MIDIInput>()
const access = { inputs, onstatechange: null as (() => void) | null }
let started: Promise<void> | null = null

function update({ devices }: Devices) {
  for (const id of inputs.keys()) if (!devices.some((d) => d.id === id)) inputs.delete(id)
  for (const d of devices) {
    if (!inputs.has(d.id)) inputs.set(d.id, { ...d, state: 'connected', onmidimessage: null } as unknown as MIDIInput)
  }
  access.onstatechange?.()
}

async function start() {
  await UsbMidi.addListener('devices', update)
  await UsbMidi.addListener('message', ({ id, data, time }) => {
    const input = inputs.get(id)
    const timeStamp = Math.min(time - performance.timeOrigin, performance.now())
    input?.onmidimessage?.call(input, { data: new Uint8Array(data), timeStamp } as unknown as MIDIMessageEvent)
  })
  update(await UsbMidi.start())
}

export const nativeMidi = {
  async requestMIDIAccess(): Promise<MIDIAccess> {
    await (started ??= start())
    return access as unknown as MIDIAccess
  },
}
