export interface LatencyStats {
  count: number
  last: number | null
  min: number | null
  max: number | null
  mean: number | null
  /** Standard deviation of the samples (jitter). */
  jitter: number | null
}

/**
 * Rolling statistics over the last `windowSize` latency samples (in ms).
 * A sample is the delay between the MIDI message timestamp and the moment our
 * handler ran (receivedAt - timestamp). It does not include screen paint time.
 */
export class LatencyTracker {
  private readonly windowSize: number
  private samples: number[] = []

  constructor(windowSize = 200) {
    this.windowSize = windowSize
  }

  add(sample: number): void {
    this.samples.push(sample)
    if (this.samples.length > this.windowSize) this.samples.shift()
  }

  reset(): void {
    this.samples = []
  }

  stats(): LatencyStats {
    const n = this.samples.length
    if (n === 0) {
      return { count: 0, last: null, min: null, max: null, mean: null, jitter: null }
    }
    let sum = 0
    let min = Infinity
    let max = -Infinity
    for (const s of this.samples) {
      sum += s
      if (s < min) min = s
      if (s > max) max = s
    }
    const mean = sum / n
    let variance = 0
    for (const s of this.samples) variance += (s - mean) ** 2
    return {
      count: n,
      last: this.samples[n - 1],
      min,
      max,
      mean,
      jitter: Math.sqrt(variance / n),
    }
  }
}
