import { useEffect, useRef } from 'react'
import { isBlackKey } from '../../midi/index.ts'
import { keySpans } from '../../recording/spans.ts'
import type { TakeEvent } from '../../recording/take.ts'

/** `live` tiles rise from the keys as you play; otherwise they fall onto them. */
export interface TileFrame {
  events: readonly TakeEvent[]
  now: number
  live: boolean
}

const SECONDS_SHOWN = 3

/** Left edge and width of a key, as fractions, matching <Keyboard> (A0 to C8). */
function keyBox(midi: number): [number, number] {
  let before = 0
  for (let m = 21; m < midi; m++) if (!isBlackKey(m)) before++
  const white = 1 / 52
  return isBlackKey(midi) ? [(before - 0.31) * white, 0.62 * white] : [before * white, white]
}

interface Props {
  getFrame: () => TileFrame | null
  /** Called when the set of keys reached by a falling tile changes. */
  onKeys: (keys: ReadonlySet<number>) => void
}

export function FallingTiles({ getFrame, onKeys }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const style = getComputedStyle(canvas)
    const white = style.getPropertyValue('--color-cover')
    const black = style.getPropertyValue('--color-ink')
    let last = ''
    let id = 0

    const draw = () => {
      id = requestAnimationFrame(draw)
      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.scale(ratio, ratio)
      const frame = getFrame()
      if (!frame) return

      const { events, now, live } = frame
      const speed = height / SECONDS_SHOWN
      const keys: number[] = []
      for (const { midi, start, end } of keySpans(events)) {
        const stop = end ?? now
        const top = height - (live ? now - start : stop - now) * speed
        const bottom = height - (live ? now - stop : start - now) * speed
        if (!live && start <= now && stop > now) keys.push(midi)
        if (bottom < 0 || top > height) continue
        const [x, w] = keyBox(midi)
        ctx.fillStyle = isBlackKey(midi) ? black : white
        ctx.beginPath()
        ctx.roundRect(x * width + 0.5, top, w * width - 1, Math.max(3, bottom - top - 1), 3)
        ctx.fill()
      }
      if (keys.join() !== last) {
        last = keys.join()
        onKeys(new Set(keys))
      }
    }
    draw()
    return () => {
      cancelAnimationFrame(id)
      onKeys(new Set())
    }
  }, [getFrame, onKeys])

  return <canvas ref={ref} className="-mb-6 h-72 w-full border-x border-transparent" role="img" aria-label="Note tiles" />
}
