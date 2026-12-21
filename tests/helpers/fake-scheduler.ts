import type { FrameScheduler } from '../../src/notation/types.ts'

interface AfterTask {
  callback: () => void
  cancelled: boolean
}

/** Manual clock and frame loop, so paint timing can be tested without a browser. */
export class FakeScheduler implements FrameScheduler {
  time = 1000
  private readonly frames = new Map<number, (frameStart: number) => void>()
  private readonly afterTasks: AfterTask[] = []
  private nextHandle = 1
  private fontsPromise: Promise<void>
  private releaseFonts: () => void = () => undefined

  constructor(options: { fontsReady?: boolean } = {}) {
    if (options.fontsReady === false) {
      this.fontsPromise = new Promise<void>((resolve) => {
        this.releaseFonts = resolve
      })
    } else {
      this.fontsPromise = Promise.resolve()
    }
  }

  now(): number {
    return this.time
  }

  requestFrame(callback: (frameStart: number) => void): number {
    const handle = this.nextHandle++
    this.frames.set(handle, callback)
    return handle
  }

  cancelFrame(handle: number): void {
    this.frames.delete(handle)
  }

  afterFrame(callback: () => void): () => void {
    const task: AfterTask = { callback, cancelled: false }
    this.afterTasks.push(task)
    return () => {
      task.cancelled = true
    }
  }

  fontsReady(): Promise<void> {
    return this.fontsPromise
  }

  /** Make the font "load" and let the code waiting on it continue. */
  async loadFonts(): Promise<void> {
    this.releaseFonts()
    await this.fontsPromise
    await Promise.resolve()
  }

  get pendingFrames(): number {
    return this.frames.size
  }

  /**
   * Simulate one display frame: rAF callbacks run `startDelay` ms from now, the post-frame tasks
   * `paintDelay` ms after that. Returns the frame start time.
   */
  runFrame(startDelay = 4, paintDelay = 3): number {
    this.time += startDelay
    const frameStart = this.time
    const callbacks = [...this.frames.values()]
    this.frames.clear()
    for (const callback of callbacks) callback(frameStart)
    this.time += paintDelay
    const tasks = this.afterTasks.splice(0)
    for (const task of tasks) if (!task.cancelled) task.callback()
    return frameStart
  }
}
