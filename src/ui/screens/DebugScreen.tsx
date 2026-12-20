import { useEffect } from 'react'
import { describeNote, prettyNoteName } from '../../midi/index.ts'
import { midiManager, useMidiMonitor, useMidiState } from '../../state/midi.ts'
import { Keyboard } from '../components/Keyboard.tsx'
import { LatencyPanel } from '../components/LatencyPanel.tsx'

function StatusBanner() {
  const { status, message } = useMidiState()

  if (status === 'unsupported' || status === 'denied' || status === 'error') {
    return (
      <div role="alert" className="rounded-md border border-amber-800 bg-amber-950/40 p-4 text-sm text-amber-200">
        <p className="font-medium">
          {status === 'unsupported' && 'Web MIDI unavailable'}
          {status === 'denied' && 'MIDI permission denied'}
          {status === 'error' && 'MIDI error'}
        </p>
        <p className="mt-1 text-amber-300/80">{message}</p>
        {status !== 'unsupported' && (
          <button
            type="button"
            onClick={() => void midiManager.init()}
            className="mt-3 rounded border border-amber-700 px-3 py-1 text-xs text-amber-100 hover:bg-amber-900/40"
          >
            Retry
          </button>
        )}
      </div>
    )
  }

  if (status === 'requesting' || status === 'idle') {
    return <p className="text-sm text-zinc-500">Waiting for MIDI permission…</p>
  }
  return null
}

function DeviceSelect() {
  const { status, devices, selectedDeviceId } = useMidiState()
  const disabled = status !== 'ready'
  const selectedGone =
    selectedDeviceId !== null && !devices.some((d) => d.id === selectedDeviceId && d.connected)

  return (
    <div>
      <label htmlFor="device" className="mb-1 block text-xs uppercase tracking-wide text-zinc-500">
        Input device
      </label>
      <select
        id="device"
        disabled={disabled}
        value={selectedDeviceId ?? ''}
        onChange={(e) => midiManager.selectDevice(e.target.value === '' ? null : e.target.value)}
        className="w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 disabled:opacity-50"
      >
        <option value="">All inputs ({devices.filter((d) => d.connected).length} connected)</option>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
            {d.manufacturer ? ` (${d.manufacturer})` : ''}
            {d.connected ? '' : ' - disconnected'}
          </option>
        ))}
      </select>
      {status === 'ready' && devices.length === 0 && (
        <p className="mt-2 text-xs text-zinc-500">
          No MIDI device found. Plug in your keyboard; it will show up here automatically.
        </p>
      )}
      {selectedGone && (
        <p className="mt-2 text-xs text-amber-400">
          The selected device is disconnected. Reconnect it, or pick another input.
        </p>
      )}
    </div>
  )
}

function HeldNotes({ active }: { active: ReadonlySet<number> }) {
  const notes = [...active].sort((a, b) => a - b).map(describeNote)

  return (
    <section className="rounded-md border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-2 text-sm font-medium text-zinc-300">Now playing</h2>
      <div className="flex min-h-14 flex-wrap items-center gap-3">
        {notes.length === 0 && <span className="text-sm text-zinc-600">Press a key on your keyboard</span>}
        {notes.map((n) => (
          <div key={n.midi} className="rounded border border-emerald-700 bg-emerald-950/50 px-3 py-1 text-center">
            <div className="text-xl font-semibold text-emerald-300">
              {prettyNoteName(n.sharpName)}
              {n.isBlack && (
                <span className="ml-2 text-base font-normal text-emerald-400/70">
                  / {prettyNoteName(n.flatName)}
                </span>
              )}
            </div>
            <div className="font-mono text-xs text-emerald-500/80">MIDI {n.midi}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function DebugScreen() {
  const { status } = useMidiState()
  const { activeNotes, log, latency, resetLatency } = useMidiMonitor()

  useEffect(() => {
    void midiManager.init()
  }, [])

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 p-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold text-zinc-100">Solfa · MIDI debug</h1>
        <span className="font-mono text-xs text-zinc-500">status: {status}</span>
      </header>

      <StatusBanner />
      <DeviceSelect />
      <HeldNotes active={activeNotes} />
      <Keyboard active={activeNotes} />

      <div className="grid gap-5 md:grid-cols-[2fr_1fr]">
        <section className="rounded-md border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">Event log</h2>
          {log.length === 0 ? (
            <p className="text-sm text-zinc-600">No events yet.</p>
          ) : (
            <table className="w-full text-left font-mono text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="pb-1 font-normal">Type</th>
                  <th className="pb-1 font-normal">Note</th>
                  <th className="pb-1 font-normal">MIDI</th>
                  <th className="pb-1 font-normal">Timestamp</th>
                  <th className="pb-1 text-right font-normal">Latency</th>
                </tr>
              </thead>
              <tbody>
                {log.map((e) => (
                  <tr key={e.seq} className={e.type === 'noteOn' ? 'text-emerald-300' : 'text-zinc-500'}>
                    <td className="py-0.5">{e.type === 'noteOn' ? 'on' : 'off'}</td>
                    <td>
                      {prettyNoteName(e.name)}
                      {e.enharmonicName ? ` / ${prettyNoteName(e.enharmonicName)}` : ''}
                    </td>
                    <td>{e.midiNote}</td>
                    <td>{e.timestamp.toFixed(1)}</td>
                    <td className="text-right">{e.latency.toFixed(2)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <LatencyPanel stats={latency} onReset={resetLatency} />
      </div>
    </main>
  )
}
