import { toVoices, type NewTake } from '../recording/take.ts'
import { playNote, type PianoVoice, type Samples } from './piano.ts'
import { encodeWav } from './wav.ts'

const SAMPLE_RATE = 44100
/** Room for the last notes to die away. */
const TAIL = 3

export function scheduleTake(
  context: BaseAudioContext,
  output: AudioNode,
  samples: Samples,
  take: NewTake,
  from: number,
): PianoVoice[] {
  return toVoices(take).map((v) => {
    const voice = playNote(context, output, samples, v.midi, v.velocity, from + v.start)
    if (v.end !== null) voice.release(from + v.end)
    return voice
  })
}

/** Render a take to a WAV file, faster than real time. */
export async function renderWav(take: NewTake, samples: Samples, onProgress?: (done: number) => void): Promise<Blob> {
  const context = new OfflineAudioContext(2, Math.ceil((take.duration + TAIL) * SAMPLE_RATE), SAMPLE_RATE)
  // Headroom: encodeWav normalises afterwards.
  const master = context.createGain()
  master.gain.value = 0.2
  master.connect(context.destination)
  scheduleTake(context, master, samples, take, 0)
  // Pause at regular points to report progress. Firefox cannot, so no progress is reported there.
  if (onProgress && 'suspend' in context) {
    for (let step = 1; step < 20; step++) {
      void context.suspend(((take.duration + TAIL) * step) / 20).then(() => {
        onProgress(step / 20)
        void context.resume()
      })
    }
  }
  const audio = await context.startRendering()
  return new Blob([encodeWav([audio.getChannelData(0), audio.getChannelData(1)], SAMPLE_RATE)], { type: 'audio/wav' })
}
