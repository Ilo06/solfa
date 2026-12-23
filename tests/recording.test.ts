import { describe, expect, it } from 'vitest'
import { nearestSample } from '../src/audio/piano.ts'
import { encodeWav } from '../src/audio/wav.ts'
import { MidiManager } from '../src/midi/manager.ts'
import { parseSustainMessage } from '../src/midi/parse.ts'
import { finishTake, toVoices, type TakeEvent } from '../src/recording/take.ts'

const on = (t: number, midi: number): TakeEvent => ({ type: 'on', t, midi, velocity: 80 })
const off = (t: number, midi: number): TakeEvent => ({ type: 'off', t, midi })
const pedal = (t: number, down: boolean): TakeEvent => ({ type: 'pedal', t, down })
const ends = (events: TakeEvent[]) => toVoices({ events, duration: 10 }).map((v) => v.end)

describe('sustain', () => {
  it('damps at key release without the pedal', () => {
    expect(ends([on(0, 60), off(1, 60)])).toEqual([1])
  })

  it('holds released notes until the pedal comes up', () => {
    expect(ends([pedal(0, true), on(1, 60), off(2, 60), pedal(5, false)])).toEqual([5])
  })

  it('catches a key still held when the pedal goes down', () => {
    expect(ends([on(0, 60), pedal(1, true), off(2, 60), pedal(3, false)])).toEqual([3])
  })

  it('keeps a key sounding when the pedal comes up under it', () => {
    expect(ends([pedal(0, true), on(1, 60), pedal(2, false), off(4, 60)])).toEqual([4])
  })

  it('replaces the sound on a repeated strike', () => {
    expect(ends([pedal(0, true), on(1, 60), off(2, 60), on(3, 60), off(4, 60), pedal(6, false)])).toEqual([3, 6])
  })

  it('lets the undamped top strings ring', () => {
    expect(ends([on(0, 96), off(1, 96)])).toEqual([null])
  })

  it('damps what is still sounding at the end of the take', () => {
    expect(ends([pedal(0, true), on(1, 60), off(2, 60), on(3, 64)])).toEqual([10, 10])
  })

  it('reads control change 64 only', () => {
    expect(parseSustainMessage([0xb0, 64, 127])).toBe(true)
    expect(parseSustainMessage([0xb0, 64, 0])).toBe(false)
    expect(parseSustainMessage([0xb0, 1, 127])).toBeNull()
    expect(parseSustainMessage([0x90, 64, 127])).toBeNull()
  })

  it('reports the pedal from the manager', async () => {
    const input = { id: 'a', name: 'K', manufacturer: '', state: 'connected', onmidimessage: null as null | ((e: unknown) => void) }
    const access = { inputs: new Map([['a', input]]), onstatechange: null }
    const manager = new MidiManager({ requestMIDIAccess: async () => access as unknown as MIDIAccess })
    await manager.init()
    const seen: boolean[] = []
    manager.onPedal((e) => seen.push(e.down))
    for (const value of [127, 100, 0]) input.onmidimessage!({ data: [0xb0, 64, value], timeStamp: 1 })
    expect(seen).toEqual([true, false])
  })
})

describe('take', () => {
  it('cuts the silence before the first note', () => {
    const take = finishTake([on(3, 60), off(4, 60)], 5, 0)!
    expect(take.duration).toBeCloseTo(2.2)
    expect(take.events[0].t).toBeCloseTo(0.2)
  })

  it('is not saved without a note', () => {
    expect(finishTake([pedal(1, true)], 5, 0)).toBeNull()
  })
})

describe('audio', () => {
  it('has a sample within a semitone of every key', () => {
    for (let midi = 21; midi <= 108; midi++) expect(Math.abs(nearestSample(midi) - midi)).toBeLessThanOrEqual(1)
  })

  it('writes a normalised WAV', () => {
    const view = new DataView(encodeWav([new Float32Array([0, 2]), new Float32Array([-1, 0])], 44100))
    expect(view.byteLength).toBe(52)
    expect(view.getInt16(48, true)).toBe(Math.round(0.9 * 32767))
  })
})
