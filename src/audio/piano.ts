/** Grand piano sampler: one recorded note every three semitones, pitch-shifted to the others. */

const SAMPLE_NOTES = Array.from({ length: 30 }, (_, i) => 21 + 3 * i) // A0 to C8
/** Time constant of the damper, in seconds. */
const DAMPING = 0.09

export type Samples = ReadonlyMap<number, AudioBuffer>

export interface PianoVoice {
  release(at?: number): void
  stop(): void
}

let loading: Promise<Samples> | null = null

export function loadSamples(context: BaseAudioContext): Promise<Samples> {
  loading ??= Promise.all(
    SAMPLE_NOTES.map(async (midi) => {
      const response = await fetch(`${import.meta.env.BASE_URL}piano/${midi}.mp3`)
      if (!response.ok) throw new Error(`Piano sample ${midi} is missing (${response.status}).`)
      return [midi, await context.decodeAudioData(await response.arrayBuffer())] as const
    }),
  ).then((entries) => new Map(entries))
  // A failed load can be retried.
  loading.catch(() => (loading = null))
  return loading
}

export function nearestSample(midi: number): number {
  const index = Math.round((midi - 21) / 3)
  return SAMPLE_NOTES[Math.min(SAMPLE_NOTES.length - 1, Math.max(0, index))]
}

export function playNote(
  context: BaseAudioContext,
  output: AudioNode,
  samples: Samples,
  midi: number,
  velocity: number,
  at: number = context.currentTime,
): PianoVoice {
  const sample = nearestSample(midi)
  const source = context.createBufferSource()
  source.buffer = samples.get(sample)!
  source.playbackRate.value = 2 ** ((midi - sample) / 12)

  // A soft strike is quieter and duller.
  const strength = velocity / 127
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1500 + 16000 * strength ** 2
  const gain = context.createGain()
  gain.gain.value = 0.15 + 0.85 * strength ** 1.6

  source.connect(filter).connect(gain).connect(output)
  source.onended = () => gain.disconnect()
  source.start(at)

  return {
    release(when = context.currentTime) {
      gain.gain.setTargetAtTime(0, when, DAMPING)
      source.stop(when + DAMPING * 8)
    },
    stop() {
      source.stop()
      gain.disconnect()
    },
  }
}
