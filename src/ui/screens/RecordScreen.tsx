import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { midiManager, useMidiMonitor, useMidiState } from '../../state/midi.ts'
import { useRecorder } from '../../state/recorder.ts'
import { FallingTiles } from '../components/FallingTiles.tsx'
import { Keyboard } from '../components/Keyboard.tsx'

function clock(seconds: number): string {
  const s = Math.floor(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const HIDE_OFFSET_KEY = 'solfa.hideTileOffset'

function useHideOffset(): [boolean, (hide: boolean) => void] {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_OFFSET_KEY) === '1'
    } catch {
      return false
    }
  })
  const change = (hide: boolean) => {
    setHidden(hide)
    try {
      localStorage.setItem(HIDE_OFFSET_KEY, hide ? '1' : '0')
    } catch {
      // Not saved; it still applies until the screen is closed.
    }
  }
  return [hidden, change]
}

function usePedal(): boolean {
  const [down, setDown] = useState(() => midiManager.isSustainDown())
  useEffect(() => midiManager.onPedal((e) => setDown(e.down)), [])
  return down
}

export function RecordScreen() {
  const { status, devices } = useMidiState()
  const { activeNotes } = useMidiMonitor()
  const pedal = usePedal()
  const r = useRecorder()
  const [hideOffset, setHideOffset] = useHideOffset()
  const [playedKeys, setPlayedKeys] = useState<ReadonlySet<number>>(new Set())
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const connected = status === 'ready' && devices.some((d) => d.connected)

  useEffect(() => {
    void midiManager.init()
  }, [])

  return (
    <div className="flex flex-col gap-6 text-center">
      <h1>Record</h1>

      {!connected && (
        <p className="text-pencil" role="status">
          No MIDI keyboard detected. Plug it in, or check the <Link to="/settings" className="underline">keyboard settings</Link>.
        </p>
      )}

      <div>
        {r.recording ? (
          <button type="button" className="btn btn-primary" onClick={() => void r.stop()}>
            Stop · {clock(r.elapsed)}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!connected || !r.ready} onClick={r.record}>
            {r.ready ? 'Record' : 'Loading piano…'}
          </button>
        )}
        <div className="mt-3 flex flex-wrap justify-center gap-6 text-base">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={r.monitor} onChange={(e) => r.setMonitor(e.target.checked)} />
            Hear the piano while playing
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={hideOffset} onChange={(e) => setHideOffset(e.target.checked)} />
            Hide timing offset
          </label>
          <span className={pedal ? 'text-good' : 'text-muted'}>Sustain pedal: {pedal ? 'down' : 'up'}</span>
        </div>
        {!r.soundOn && <p className="mt-2 text-muted italic">Click anywhere to turn the sound on.</p>}
      </div>

      {(r.recording || r.playingId !== null) && <FallingTiles getFrame={r.getFrame} onKeys={setPlayedKeys} />}
      {!hideOffset && r.playingId !== null && (
        <label className="flex items-center justify-center gap-2 text-sm text-muted">
          Tiles later
          <input
            type="range"
            min={-500}
            max={500}
            step={10}
            value={r.tileOffset}
            onChange={(e) => r.changeTileOffset(Number(e.target.value))}
          />
          earlier ({r.tileOffset} ms)
        </label>
      )}

      <Keyboard active={r.playingId !== null ? playedKeys : activeNotes} />

      <section className="border-t border-rule pt-3 text-left">
        <h2 className="mb-2">Recordings</h2>
        {r.takes.length === 0 ? (
          <p className="italic text-muted">Nothing recorded yet.</p>
        ) : (
          <ul>
            {r.takes.map((take) => (
              <li key={take.id} className="flex flex-wrap items-center gap-2 border-b border-rule py-2">
                <span className="mr-auto">
                  {new Date(take.createdAt).toLocaleString()} · {clock(take.duration)}
                </span>
                {r.playingId === take.id ? (
                  <button type="button" className="btn" onClick={r.stopPlayback}>
                    Stop
                  </button>
                ) : (
                  <button type="button" className="btn" disabled={!r.ready || r.recording} onClick={() => void r.play(take)}>
                    Play
                  </button>
                )}
                <button type="button" className="btn" disabled={!r.ready || r.downloading !== null} onClick={() => void r.download(take)}>
                  Download WAV
                </button>
                {confirmId === take.id ? (
                  <>
                    <button type="button" className="btn text-pencil" onClick={() => void r.remove(take.id)}>
                      Confirm delete
                    </button>
                    <button type="button" className="btn" autoFocus onClick={() => setConfirmId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn" onClick={() => setConfirmId(take.id)}>
                    Delete
                  </button>
                )}
                {r.downloading?.id === take.id && (
                  <label className="flex w-full items-center gap-2 text-sm text-muted">
                    Preparing WAV
                    <progress className="flex-1" max={1} value={r.downloading.done ?? undefined} />
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {r.error && (
        <p role="alert" className="text-pencil">
          {r.error}
        </p>
      )}

      <p className="text-sm text-muted">Piano: Salamander Grand by Alexander Holm, CC BY 3.0.</p>
    </div>
  )
}
