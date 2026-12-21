import { useEffect } from 'react'
import { describeNote, prettyNoteName } from '../../midi/index.ts'
import { midiManager, useMidiMonitor, useMidiState } from '../../state/midi.ts'
import { Keyboard } from '../components/Keyboard.tsx'
import { LatencyPanel } from '../components/LatencyPanel.tsx'

function StatusBanner() {
  const { status, message } = useMidiState()

  if (status === 'unsupported' || status === 'denied' || status === 'error') {
    return (
      <div role="alert" className="border-l-4 border-pencil py-1 pl-4">
        <p className="font-medium">
          {status === 'unsupported' && 'Web MIDI unavailable'}
          {status === 'denied' && 'MIDI permission denied'}
          {status === 'error' && 'MIDI error'}
        </p>
        <p className="mt-1 text-muted">{message}</p>
        {status !== 'unsupported' && (
          <button
            type="button"
            onClick={() => void midiManager.init()}
            className="btn mt-3"
          >
            Retry
          </button>
        )}
      </div>
    )
  }

  if (status === 'requesting' || status === 'idle') {
    return <p className="text-sm text-muted">Waiting for MIDI permission…</p>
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
      <label htmlFor="device" className="mb-1 block">
        Input device
      </label>
      <select
        id="device"
        disabled={disabled}
        value={selectedDeviceId ?? ''}
        onChange={(e) => midiManager.selectDevice(e.target.value === '' ? null : e.target.value)}
        className="btn w-full bg-paper py-1 disabled:opacity-50"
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
        <p className="mt-2 text-xs text-muted">
          No MIDI device found. Plug in your keyboard; it will show up here automatically.
        </p>
      )}
      {selectedGone && (
        <p className="mt-2 text-xs text-pencil">
          The selected device is disconnected. Reconnect it, or pick another input.
        </p>
      )}
    </div>
  )
}

function HeldNotes({ active }: { active: ReadonlySet<number> }) {
  const notes = [...active].sort((a, b) => a - b).map(describeNote)

  return (
    <section className="border-t border-rule pt-3">
      <h2 className="mb-2 text-xl">Now playing</h2>
      <div className="flex min-h-14 flex-wrap items-center gap-3">
        {notes.length === 0 && <span className="text-sm italic text-muted">Press a key on your keyboard</span>}
        {notes.map((n) => (
          <div key={n.midi} className="rounded-sm border border-cover px-3 py-1 text-center">
            <div className="text-xl text-cover">
              {prettyNoteName(n.sharpName)}
              {n.isBlack && (
                <span className="ml-2 text-base text-muted">
                  / {prettyNoteName(n.flatName)}
                </span>
              )}
            </div>
            <div className="text-sm text-muted">MIDI {n.midi}</div>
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
    <div className="flex flex-col gap-6">
      <header className="text-center">
        <h1>Keyboard</h1>
        <span className="italic text-muted">MIDI status: {status}</span>
      </header>

      <StatusBanner />
      <DeviceSelect />
      <HeldNotes active={activeNotes} />
      <Keyboard active={activeNotes} />

      <div className="grid gap-5 md:grid-cols-[2fr_1fr]">
        <section className="border-t border-rule pt-3">
          <h2 className="mb-3 text-xl">Event log</h2>
          {log.length === 0 ? (
            <p className="text-sm italic text-muted">No events yet.</p>
          ) : (
            <table className="ledger text-base">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Note</th>
                  <th>MIDI</th>
                  <th>Timestamp</th>
                  <th className="text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {log.map((e) => (
                  <tr key={e.seq} className={e.type === 'noteOn' ? '' : 'text-muted'}>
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
    </div>
  )
}
