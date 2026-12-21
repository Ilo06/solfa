import { useState } from 'react'
import type { WeekStats } from '../../storage/index.ts'
import { percent, seconds, shortDate } from '../format.ts'

const W = 760
const H = 240
const PAD = { left: 44, right: 52, top: 16, bottom: 28 }
const INK = '#33445f'

/** Median reading time per week. A week without practice breaks the line. */
export function ResponseTimeChart({ weeks }: { weeks: readonly WeekStats[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const values = weeks.flatMap((w) => (w.medianMs === null ? [] : [w.medianMs]))
  if (values.length === 0) return <p className="italic text-muted">No timed answer for this note yet.</p>

  const top = Math.max(1, Math.ceil(Math.max(...values) / 1000))
  const tickStep = Math.max(1, Math.ceil(top / 4))
  const max = Math.ceil(top / tickStep) * tickStep
  const slot = (W - PAD.left - PAD.right) / weeks.length
  const x = (i: number) => PAD.left + slot * (i + 0.5)
  const y = (ms: number) => PAD.top + (1 - ms / 1000 / max) * (H - PAD.top - PAD.bottom)

  let path = ''
  let pen = 'M'
  weeks.forEach((w, i) => {
    if (w.medianMs === null) pen = 'M'
    else {
      path += `${pen}${x(i)},${y(w.medianMs)}`
      pen = 'L'
    }
  })
  const lastIndex = weeks.findLastIndex((w) => w.medianMs !== null)
  const active = hover === null ? null : weeks[hover]
  const labelEvery = Math.ceil(weeks.length / 8)

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label="Median reading time per week">
        {Array.from({ length: max / tickStep + 1 }, (_, i) => i * tickStep).map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick * 1000)} y2={y(tick * 1000)} stroke="#d8d5cb" />
            <text x={PAD.left - 8} y={y(tick * 1000) + 5} textAnchor="end" fontSize={14} fill="#5d616c">
              {tick} s
            </text>
          </g>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="#8b8d94" />}
        <path d={path} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        {weeks.map((w, i) => (
          <g key={w.weekStart}>
            {w.medianMs !== null && <circle cx={x(i)} cy={y(w.medianMs)} r={4} fill={INK} stroke="#fdfcf8" strokeWidth={2} />}
            {(weeks.length - 1 - i) % labelEvery === 0 && (
              <text x={x(i)} y={H - 8} textAnchor="middle" fontSize={14} fill="#5d616c">
                {shortDate(w.weekStart)}
              </text>
            )}
            <rect
              x={x(i) - slot / 2}
              y={0}
              width={slot}
              height={H}
              fill="transparent"
              tabIndex={0}
              aria-label={`Week of ${shortDate(w.weekStart)}: ${seconds(w.medianMs)}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            />
          </g>
        ))}
        <text x={x(lastIndex) + 9} y={y(weeks[lastIndex].medianMs!) + 5} fontSize={16} fill="#191b21">
          {seconds(weeks[lastIndex].medianMs)}
        </text>
      </svg>
      <p className="min-h-7 italic" aria-live="polite">
        {active
          ? `Week of ${shortDate(active.weekStart)}: ${seconds(active.medianMs)}, ${percent(active.accuracy)} right first time, ${active.attempts} notes`
          : ''}
      </p>
    </div>
  )
}
