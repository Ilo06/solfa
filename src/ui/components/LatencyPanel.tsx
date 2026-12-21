import type { LatencyStats } from '../../midi/index.ts'

interface LatencyPanelProps {
  stats: LatencyStats
  onReset: () => void
}

function ms(value: number | null): string {
  return value === null ? '–' : `${value.toFixed(2)} ms`
}

function verdict(stats: LatencyStats): string | null {
  if (stats.count < 10 || stats.mean === null || stats.max === null) return null
  if (stats.max < 5) return 'Excellent: the browser receives MIDI messages almost instantly.'
  if (stats.max < 20) return 'Good: well below what you can perceive when reading.'
  return 'High: the handler is delayed. Close heavy tabs or try another USB port.'
}

export function LatencyPanel({ stats, onReset }: LatencyPanelProps) {
  const rows: [string, string][] = [
    ['Last', ms(stats.last)],
    ['Mean', ms(stats.mean)],
    ['Min', ms(stats.min)],
    ['Max', ms(stats.max)],
    ['Jitter (σ)', ms(stats.jitter)],
    ['Samples', String(stats.count)],
  ]
  const note = verdict(stats)

  return (
    <section className="border-t border-rule pt-3">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl">Latency check</h2>
        <button
          type="button"
          onClick={onReset}
          className="btn text-base"
        >
          Reset
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-base">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-base text-muted">
        Play some notes. Each sample is the delay between the MIDI message timestamp and the moment the app
        handled it. Screen paint time is not included; it is measured later in the notation module.
      </p>
      {note && <p className="mt-2 text-base text-cover">{note}</p>}
    </section>
  )
}
