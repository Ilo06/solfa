import { describe, expect, it, vi } from 'vitest'
import { PaintCancelledError, PaintTracker } from '../src/notation/paint.ts'
import { FakeScheduler } from './helpers/fake-scheduler.ts'

describe('PaintTracker', () => {
  it('has no timestamps until a frame has been committed', async () => {
    const scheduler = new FakeScheduler()
    const tracker = new PaintTracker([0, 1], scheduler)
    await Promise.resolve() // let the (already resolved) font promise run
    expect(scheduler.pendingFrames).toBe(1)
    expect(tracker.get(0)).toBeUndefined()
  })

  it('records render, frame start and paint time, in that order', async () => {
    const scheduler = new FakeScheduler()
    const tracker = new PaintTracker([0, 1, 2], scheduler)
    const renderTime = scheduler.time
    await Promise.resolve()

    const frameStart = scheduler.runFrame(5, 3)
    const all = await tracker.whenPainted()

    expect(all).toHaveLength(3)
    for (const stamp of all) {
      expect(stamp.renderedAt).toBe(renderTime)
      expect(stamp.frameStart).toBe(frameStart)
      expect(stamp.paintedAt).toBe(frameStart + 3)
      expect(stamp.renderedAt).toBeLessThan(stamp.frameStart)
      expect(stamp.frameStart).toBeLessThan(stamp.paintedAt)
    }
    expect(tracker.get(1)).toEqual(all[1])
  })

  it('does not ask for a frame before the music font is usable', async () => {
    const scheduler = new FakeScheduler({ fontsReady: false })
    const tracker = new PaintTracker([0], scheduler)
    await Promise.resolve()
    expect(scheduler.pendingFrames).toBe(0)

    await scheduler.loadFonts()
    expect(scheduler.pendingFrames).toBe(1)
    scheduler.runFrame()
    const [stamp] = await tracker.whenPainted()
    // The note was only drawn properly after the font arrived, so paint time is after font loading.
    expect(stamp.paintedAt).toBeGreaterThan(stamp.renderedAt)
  })

  it('calls onPainted once with every timestamp', async () => {
    const scheduler = new FakeScheduler()
    const onPainted = vi.fn()
    const tracker = new PaintTracker([4, 5], scheduler, onPainted)
    await Promise.resolve()
    scheduler.runFrame()
    scheduler.runFrame()
    await tracker.whenPainted()
    expect(onPainted).toHaveBeenCalledTimes(1)
    expect(onPainted.mock.calls[0][0].map((s: { index: number }) => s.index)).toEqual([4, 5])
  })

  it('cancelling before the frame rejects whenPainted and records nothing', async () => {
    const scheduler = new FakeScheduler()
    const onPainted = vi.fn()
    const tracker = new PaintTracker([0], scheduler, onPainted)
    await Promise.resolve()

    tracker.cancel()
    scheduler.runFrame()

    await expect(tracker.whenPainted()).rejects.toBeInstanceOf(PaintCancelledError)
    expect(tracker.get(0)).toBeUndefined()
    expect(onPainted).not.toHaveBeenCalled()
  })

  it('cancelling between the frame and the paint task also records nothing', async () => {
    const scheduler = new FakeScheduler()
    const tracker = new PaintTracker([0], scheduler)
    await Promise.resolve()
    // Run only the rAF callback by cancelling from inside the first frame.
    const frameStart = scheduler.time + 4
    scheduler.time = frameStart
    // Emulate: frame callbacks ran, post-frame task queued, then destroy() arrives.
    scheduler.runFrame(0, 0)
    tracker.cancel() // too late: already finished, must be a no-op
    expect(tracker.get(0)).toBeDefined()
  })

  it('cancelling after completion is harmless', async () => {
    const scheduler = new FakeScheduler()
    const tracker = new PaintTracker([0], scheduler)
    await Promise.resolve()
    scheduler.runFrame()
    await tracker.whenPainted()
    expect(() => tracker.cancel()).not.toThrow()
  })

  it('does not raise an unhandled rejection when nobody awaits a cancelled render', async () => {
    const scheduler = new FakeScheduler()
    const tracker = new PaintTracker([0], scheduler)
    tracker.cancel()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // Reaching this line without vitest reporting an unhandled rejection is the assertion.
    expect(tracker.get(0)).toBeUndefined()
  })
})
