import { useState } from 'react'
import { diatonicIndex, ledgerLineCount, staffStep } from '../../notation/pitch.ts'
import type { Clef } from '../../notation/types.ts'
import type { HeatmapCell } from '../../storage/index.ts'
import { noteLabel, percent, seconds } from '../format.ts'

/** Red-pencil ramp, one hue, light (fast) to dark (slow). */
const RAMP = ['#f6ddd0', '#eab39c', '#d9846a', '#bc533c', '#8c2c1b', '#57150b']

/** Positions always shown, even before they have been practised. */
const RANGE: Record<Clef, [string, string]> = { treble: ['C4', 'A5'], bass: ['E2', 'C4'] }
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const SPACE = 12
const STEP_X = 46
const LEFT = 62

function pitchAt(index: number): string {
  return `${LETTERS[index % 7]}${Math.floor(index / 7)}`
}

interface StaffProps {
  clef: Clef
  cells: readonly HeatmapCell[]
  color: (ms: number) => string
  onPick: (text: string) => void
}

function Staff({ clef, cells, color, onPick }: StaffProps) {
  const indices = cells.map((c) => diatonicIndex(c.pitch))
  const low = Math.min(diatonicIndex(RANGE[clef][0]), ...indices)
  const high = Math.max(diatonicIndex(RANGE[clef][1]), ...indices)
  const pitches = Array.from({ length: high - low + 1 }, (_, i) => pitchAt(low + i))
  const steps = pitches.map((p) => staffStep(p, clef))
  const topStep = Math.max(11, ...steps)
  const bottomStep = Math.min(-3, ...steps)
  const y = (step: number) => ((topStep - step) * SPACE) / 2 + 14
  const nameY = y(bottomStep) + 24
  const width = LEFT + pitches.length * STEP_X

  return (
    <svg viewBox={`0 0 ${width} ${nameY + 24}`} width={width} className="max-w-none" role="group" aria-label={`Reading time per note, ${clef} clef`}>
      {[0, 2, 4, 6, 8].map((step) => (
        <line key={step} x1={0} x2={width} y1={y(step)} y2={y(step)} stroke="#8b8d94" />
      ))}
      <line x1={0.5} x2={0.5} y1={y(8)} y2={y(0)} stroke="#8b8d94" />
      <text x={8} y={y(clef === 'treble' ? 2 : 6)} fontFamily="Bravura" fontSize={4 * SPACE} fill="#191b21" aria-hidden>
        {clef === 'treble' ? '\uE050' : '\uE062'}
      </text>
      {pitches.map((pitch, i) => {
        const x = LEFT + i * STEP_X + STEP_X / 2
        const step = steps[i]
        const cell = cells.find((c) => c.pitch === pitch)
        const ledgers = ledgerLineCount(step)
        const description = cell
          ? `${noteLabel(pitch)}: ${cell.meanMs === null ? 'no timed answer yet' : `${seconds(cell.meanMs)} on average`}, ${percent(cell.accuracy)} right first time, ${cell.attempts} attempts`
          : `${noteLabel(pitch)}: not practised yet`
        const show = () => onPick(`${clef === 'treble' ? 'Treble' : 'Bass'} ${description}`)
        return (
          <g key={pitch} tabIndex={0} role="img" aria-label={description} onMouseEnter={show} onFocus={show}>
            <rect x={x - STEP_X / 2} y={0} width={STEP_X} height={nameY + 8} fill="transparent" />
            {Array.from({ length: Math.abs(ledgers) }, (_, k) => {
              const line = ledgers > 0 ? 10 + 2 * k : -2 - 2 * k
              return <line key={line} x1={x - 13} x2={x + 13} y1={y(line)} y2={y(line)} stroke="#8b8d94" />
            })}
            <ellipse
              cx={x}
              cy={y(step)}
              rx={8}
              ry={5.8}
              transform={`rotate(-20 ${x} ${y(step)})`}
              fill={cell?.meanMs != null ? color(cell.meanMs) : '#fdfcf8'}
              stroke={cell?.meanMs != null ? '#191b21' : '#8b8d94'}
              strokeWidth={1}
              strokeDasharray={cell ? undefined : '2 2'}
            />
            <text x={x} y={nameY} textAnchor="middle" fontSize={15} fill="#191b21">
              {noteLabel(pitch)}
            </text>
            <text x={x} y={nameY + 17} textAnchor="middle" fontSize={13} fill="#5d616c">
              {cell?.meanMs != null ? (cell.meanMs / 1000).toFixed(1) : '–'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function StaffHeatmap({ cells }: { cells: readonly HeatmapCell[] }) {
  const [picked, setPicked] = useState('Point at a note to see its details.')
  const times = cells.flatMap((c) => (c.meanMs === null ? [] : [c.meanMs]))
  const min = Math.min(...times)
  const max = Math.max(...times)
  const color = (ms: number) =>
    RAMP[max === min ? 0 : Math.min(RAMP.length - 1, Math.floor(((ms - min) / (max - min)) * RAMP.length))]

  return (
    <div>
      {(['treble', 'bass'] as const).map((clef) => (
        <div key={clef} className="overflow-x-auto py-2">
          <Staff clef={clef} cells={cells.filter((c) => c.clef === clef)} color={color} onPick={setPicked} />
        </div>
      ))}
      {times.length > 0 && (
        <p className="mt-2 flex items-center gap-2 text-base text-muted">
          <span>{seconds(min)}</span>
          {RAMP.map((c) => (
            <span key={c} className="h-3 w-7" style={{ background: c }} />
          ))}
          <span>{seconds(max)}, the darker the slower</span>
        </p>
      )}
      <p className="mt-1 italic" aria-live="polite">
        {picked}
      </p>
    </div>
  )
}
