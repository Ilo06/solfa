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
    <section className="rounded-md border border-zinc-800 bg-zinc-900 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-medium text-zinc-300">Latency check</h2>
        <button
          type="button"
          onClick={onReset}
          className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
        >
          Reset
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-500">{label}</dt>
            <dd className="text-right font-mono text-zinc-200">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-zinc-500">
        Play some notes. Each sample is the delay between the MIDI message timestamp and the moment the app
        handled it. Screen paint time is not included; it is measured later in the notation module.
      </p>
      {note && <p className="mt-2 text-xs text-emerald-400">{note}</p>}
    </section>
  )
}
