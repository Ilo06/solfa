/** Web Audio clicks, scheduled ahead on the audio clock and reported on the performance.now() clock. */

let context: AudioContext | null = null

export interface Clicks {
  /** performance.now() time at which the first click is heard. */
  startsAt: number
  cancel(): void
}

/** Must be called (directly or earlier) from a user gesture, or the browser keeps audio muted. */
export async function unlockAudio(): Promise<void> {
  context ??= new AudioContext()
  if (context.state !== 'running') await context.resume()
}

export function playClicks(count: number, beatMs: number, beatsPerMeasure: number): Clicks {
  const audio = (context ??= new AudioContext())
  const first = audio.currentTime + 0.1
  const sources = Array.from({ length: count }, (_, i) => {
    const at = first + (i * beatMs) / 1000
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = i % beatsPerMeasure === 0 ? 1500 : 1000
    gain.gain.setValueAtTime(0.25, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.06)
    return osc
  })

  // getOutputTimestamp accounts for the output latency; fall back to an estimate where it is not filled in.
  const stamp = audio.getOutputTimestamp?.()
  const startsAt =
    stamp?.contextTime && stamp.performanceTime
      ? stamp.performanceTime + (first - stamp.contextTime) * 1000
      : performance.now() + (first - audio.currentTime + (audio.outputLatency || 0)) * 1000

  return { startsAt, cancel: () => sources.forEach((s) => s.disconnect()) }
}
