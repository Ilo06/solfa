import { registerPlugin } from '@capacitor/core'
import { nearestSample, type PianoVoice } from './piano.ts'

const Piano = registerPlugin<{
  load(): Promise<void>
  play(o: { voice: number; sample: number; rate: number; volume: number }): Promise<void>
  stop(o: { voice: number; fade: boolean }): Promise<void>
}>('Piano')

let next = 0

export const loadNativePiano = () => Piano.load()

export function playNativeNote(midi: number, velocity: number): PianoVoice {
  const voice = ++next
  const sample = nearestSample(midi)
  const strength = velocity / 127
  void Piano.play({
    voice,
    sample,
    rate: 2 ** ((midi - sample) / 12),
    volume: 0.35 * (0.15 + 0.85 * strength ** 1.6),
  })
  return {
    release: () => void Piano.stop({ voice, fade: true }),
    stop: () => void Piano.stop({ voice, fade: false }),
  }
}
