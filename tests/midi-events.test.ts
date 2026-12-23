import { describe, expect, it } from 'vitest'
import { LatencyTracker } from '../src/midi/latency.ts'
import { MidiManager } from '../src/midi/manager.ts'
import { parseMidiMessage } from '../src/midi/parse.ts'

const source = { timestamp: 1234.5, receivedAt: 1236, deviceId: 'dev1', deviceName: 'Test Keyboard' }

describe('parseMidiMessage', () => {
  it('parses a note-on', () => {
    expect(parseMidiMessage([0x90, 60, 100], source)).toEqual({
      type: 'noteOn',
      midiNote: 60,
      velocity: 100,
      name: 'C4',
      enharmonicName: null,
      timestamp: 1234.5,
      receivedAt: 1236,
      channel: 1,
      deviceId: 'dev1',
      deviceName: 'Test Keyboard',
    })
  })

  it('parses a note-off', () => {
    const event = parseMidiMessage([0x80, 61, 64], source)
    expect(event?.type).toBe('noteOff')
    expect(event?.name).toBe('C#4')
    expect(event?.enharmonicName).toBe('Db4')
  })

  it('treats note-on with velocity 0 as note-off', () => {
    expect(parseMidiMessage([0x90, 60, 0], source)?.type).toBe('noteOff')
  })

  it('reads the channel from the status byte', () => {
    expect(parseMidiMessage([0x95, 60, 90], source)?.channel).toBe(6)
    expect(parseMidiMessage([0x9f, 60, 90], source)?.channel).toBe(16)
  })

  it('ignores non-note messages', () => {
    expect(parseMidiMessage([0xb0, 64, 127], source)).toBeNull() // sustain pedal
    expect(parseMidiMessage([0xe0, 0, 64], source)).toBeNull() // pitch bend
    expect(parseMidiMessage([0xf8], source)).toBeNull() // clock
  })

  it('ignores malformed input', () => {
    expect(parseMidiMessage(null, source)).toBeNull()
    expect(parseMidiMessage([0x90, 60], source)).toBeNull()
    expect(parseMidiMessage([0x90, 200, 90], source)).toBeNull()
  })
})

describe('LatencyTracker', () => {
  it('returns empty stats with no samples', () => {
    expect(new LatencyTracker().stats()).toEqual({
      count: 0,
      last: null,
      min: null,
      max: null,
      mean: null,
      jitter: null,
    })
  })

  it('computes min, max, mean, last and jitter', () => {
    const tracker = new LatencyTracker()
    ;[1, 2, 3].forEach((s) => tracker.add(s))
    const stats = tracker.stats()
    expect(stats.count).toBe(3)
    expect(stats.last).toBe(3)
    expect(stats.min).toBe(1)
    expect(stats.max).toBe(3)
    expect(stats.mean).toBe(2)
    expect(stats.jitter).toBeCloseTo(Math.sqrt(2 / 3))
  })

  it('keeps only the most recent window', () => {
    const tracker = new LatencyTracker(3)
    ;[10, 1, 2, 3].forEach((s) => tracker.add(s))
    expect(tracker.stats().max).toBe(3)
    expect(tracker.stats().count).toBe(3)
  })

  it('resets', () => {
    const tracker = new LatencyTracker()
    tracker.add(5)
    tracker.reset()
    expect(tracker.stats().count).toBe(0)
  })
})

describe('MidiManager error handling', () => {
  it('reports unsupported when Web MIDI is missing', async () => {
    const manager = new MidiManager({})
    await manager.init()
    expect(manager.getState().status).toBe('unsupported')
    expect(manager.getState().message).toMatch(/Chrome or Edge/)
  })

  it('reports unsupported when there is no navigator at all', async () => {
    const manager = new MidiManager(undefined)
    await manager.init()
    expect(manager.getState().status).toBe('unsupported')
  })

  it('reports denied when permission is refused', async () => {
    const manager = new MidiManager({
      requestMIDIAccess: () => Promise.reject(new DOMException('blocked', 'SecurityError')),
    })
    await manager.init()
    expect(manager.getState().status).toBe('denied')
  })

  it('reports a generic error for other failures', async () => {
    const manager = new MidiManager({
      requestMIDIAccess: () => Promise.reject(new Error('boom')),
    })
    await manager.init()
    expect(manager.getState().status).toBe('error')
    expect(manager.getState().message).toMatch(/boom/)
  })

  it('lists devices, forwards notes and respects device selection', async () => {
    type Handler = ((e: { data: Uint8Array; timeStamp: number }) => void) | null
    const makeInput = (id: string) => ({ id, name: id, manufacturer: 'Acme', state: 'connected', onmidimessage: null as Handler })
    const a = makeInput('a')
    const b = makeInput('b')
    const access = {
      inputs: new Map([
        ['a', a],
        ['b', b],
      ]),
      onstatechange: null,
    }
    const manager = new MidiManager({
      requestMIDIAccess: () => Promise.resolve(access as unknown as MIDIAccess),
    })

    const received: string[] = []
    manager.onNote((e) => received.push(`${e.deviceId}:${e.name}`))

    await manager.init()
    expect(manager.getState().status).toBe('ready')
    expect(manager.getState().devices.map((d) => d.id)).toEqual(['a', 'b'])

    a.onmidimessage?.({ data: new Uint8Array([0x90, 60, 90]), timeStamp: 1 })
    b.onmidimessage?.({ data: new Uint8Array([0x90, 62, 90]), timeStamp: 2 })
    expect(received).toEqual(['a:C4', 'b:D4'])

    manager.selectDevice('b')
    a.onmidimessage?.({ data: new Uint8Array([0x90, 64, 90]), timeStamp: 3 })
    b.onmidimessage?.({ data: new Uint8Array([0x90, 65, 90]), timeStamp: 4 })
    expect(received).toEqual(['a:C4', 'b:D4', 'b:F4'])
  })
})
