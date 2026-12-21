/**
 * Paint timestamps.
 *
 * "The note is on screen" is not the moment the SVG is inserted: the browser only paints on the next
 * frame, and the music font may not be loaded yet. So we wait for the font, then for a
 * requestAnimationFrame callback (the frame that will contain the new SVG), then for the first task
 * queued from inside that frame, which runs right after the frame was committed. That last instant is
 * `paintedAt`; the rAF argument is kept as `frameStart`.
 *
 * All times are on the performance.now() clock, the same clock as Web MIDI event timestamps.
 */

import type { FrameScheduler, NotePaintTimestamp } from './types.ts'

const MUSIC_FONT = '30px Bravura'

/** Resolves once the music font is usable. Never rejects; resolves immediately outside a browser. */
export function notationFontsReady(): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined
  if (!fonts) return Promise.resolve()
  return fonts.load(MUSIC_FONT).then(
    () => undefined,
    () => undefined,
  )
}

/** Run a callback in a task queued from the current frame (after it is committed). Returns a canceller. */
function queueAfterFrame(callback: () => void): () => void {
  if (typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel()
    let cancelled = false
    channel.port1.onmessage = () => {
      channel.port1.close()
      if (!cancelled) callback()
    }
    channel.port2.postMessage(null)
    return () => {
      cancelled = true
      channel.port1.close()
    }
  }
  const handle = setTimeout(callback, 0)
  return () => clearTimeout(handle)
}

/** Default scheduler: real rAF, MessageChannel and performance.now(). */
export const browserScheduler: FrameScheduler = {
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  afterFrame: queueAfterFrame,
  fontsReady: notationFontsReady,
}

export class PaintCancelledError extends Error {
  constructor() {
    super('The exercise was destroyed before it was painted')
    this.name = 'PaintCancelledError'
  }
}

/**
 * Tracks when the events of ONE render reach the screen. Create it right after the SVG is in the DOM.
 * Every event of a render shares the same paint instant today (the whole SVG is drawn at once), but
 * timestamps are kept per index so callers never depend on that.
 */
export class PaintTracker {
  private readonly timestamps = new Map<number, NotePaintTimestamp>()
  private readonly renderedAt: number
  private readonly deferred: { promise: Promise<readonly NotePaintTimestamp[]>; resolve: (v: readonly NotePaintTimestamp[]) => void; reject: (e: unknown) => void }
  private frameHandle: number | null = null
  private cancelAfterFrame: (() => void) | null = null
  private finished = false
  private cancelled = false

  private readonly indices: readonly number[]
  private readonly scheduler: FrameScheduler
  private readonly onPainted: ((timestamps: readonly NotePaintTimestamp[]) => void) | undefined

  constructor(
    indices: readonly number[],
    scheduler: FrameScheduler,
    onPainted?: (timestamps: readonly NotePaintTimestamp[]) => void,
  ) {
    this.indices = indices
    this.scheduler = scheduler
    this.onPainted = onPainted
    this.renderedAt = scheduler.now()

    let resolve!: (value: readonly NotePaintTimestamp[]) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<readonly NotePaintTimestamp[]>((res, rej) => {
      resolve = res
      reject = rej
    })
    // A caller that never awaits whenPainted() must not trigger an unhandled rejection on destroy().
    promise.catch(() => undefined)
    this.deferred = { promise, resolve, reject }

    void scheduler.fontsReady().then(() => this.waitForFrame())
  }

  whenPainted(): Promise<readonly NotePaintTimestamp[]> {
    return this.deferred.promise
  }

  get(index: number): NotePaintTimestamp | undefined {
    return this.timestamps.get(index)
  }

  /** Stop waiting. Pending whenPainted() promises reject with PaintCancelledError. */
  cancel(): void {
    if (this.finished || this.cancelled) return
    this.cancelled = true
    if (this.frameHandle !== null) this.scheduler.cancelFrame(this.frameHandle)
    this.cancelAfterFrame?.()
    this.deferred.reject(new PaintCancelledError())
  }

  private waitForFrame(): void {
    if (this.cancelled) return
    this.frameHandle = this.scheduler.requestFrame((frameStart) => {
      this.frameHandle = null
      this.cancelAfterFrame = this.scheduler.afterFrame(() => {
        this.cancelAfterFrame = null
        this.finish(frameStart)
      })
    })
  }

  private finish(frameStart: number): void {
    if (this.cancelled) return
    const paintedAt = this.scheduler.now()
    for (const index of this.indices) {
      this.timestamps.set(index, { index, renderedAt: this.renderedAt, frameStart, paintedAt })
    }
    this.finished = true
    const all = this.indices.map((index) => this.timestamps.get(index) as NotePaintTimestamp)
    this.deferred.resolve(all)
    this.onPainted?.(all)
  }
}
