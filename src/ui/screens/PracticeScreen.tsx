import { useState } from 'react'
import { Link } from 'react-router'
import type { ClefChoice } from '../../engine/practice.ts'
import { TRACKS, trackById, type TrackId } from '../../engine/tracks.ts'
import { midiToNoteName, prettyNoteName } from '../../midi/index.ts'
import { useMidiState } from '../../state/midi.ts'
import { usePractice } from '../../state/practice.ts'
import { useProgress, type AnyTrack } from '../../state/progress.ts'
import { DrillStaff } from '../components/DrillStaff.tsx'
import { LevelPanel } from '../components/LevelPanel.tsx'
import { RhythmPractice } from '../components/RhythmPractice.tsx'
import { seconds } from '../format.ts'

const CHOICES: [ClefChoice, string][] = [
  ['treble', 'Treble'],
  ['bass', 'Bass'],
  ['both', 'Both'],
]

const TABS: [AnyTrack, string][] = [...TRACKS.map((t): [AnyTrack, string] => [t.id, t.title]), ['rhythm', 'Rhythm']]

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function ReadingPractice({ track, connected }: { track: TrackId; connected: boolean }) {
  const { status, question, step, feedback, score, suggestStop, error, start, stop, shown, whenSaved } = usePractice()
  const { level, error: levelError, goTo } = useProgress(track, status === 'idle', whenSaved)
  const [choice, setChoice] = useState<ClefChoice>('treble')
  const [fingering, setFingering] = useState(false)
  const [readAhead, setReadAhead] = useState(true)
  const busy = status !== 'idle'
  const info = trackById(track)

  return (
    <>
      {question === null ? (
        <div className="mt-6">
          {score.notes > 0 && (
            <p className="mb-6 text-xl">
              Session saved: {score.notes} {score.notes === 1 ? 'exercise' : 'exercises'}, {score.firstTry} right first time.{' '}
              <Link to="/stats" className="underline">
                See statistics
              </Link>
            </p>
          )}

          <p className="mb-4 text-muted">{info.description}</p>
          {level && <LevelPanel level={level} onGoTo={(index) => void goTo(index)} />}

          {(track === 'notes' || track === 'hands') && (
            <div className="mt-5 flex justify-center gap-6">
              <Toggle label="Fingering hints" checked={fingering} onChange={setFingering} />
              {track === 'hands' && <Toggle label="Show next measure" checked={readAhead} onChange={setReadAhead} />}
            </div>
          )}

          <button
            type="button"
            className="btn mt-6 px-8 py-1 text-xl"
            disabled={!connected || !level || busy}
            onClick={() => {
              if (!level) return
              void start({ mode: 'guided', track, levelIndex: level.progress.levelIndex, fingering })
            }}
          >
            {status === 'preparing' ? 'Preparing…' : 'Start session'}
          </button>

          {track === 'notes' && (
            <div className="mt-10 border-t border-rule pt-5">
              <h2>Free drill</h2>
              <p className="mb-3 text-muted">Random notes, for as long as you like.</p>
              <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Clef">
                {CHOICES.map(([value, label]) => (
                  <button key={value} type="button" className="btn" aria-pressed={choice === value} onClick={() => setChoice(value)}>
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn ml-4"
                  disabled={!connected || busy}
                  onClick={() => void start({ mode: 'free', choice, fingering })}
                >
                  Start drill
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6">
          <p className="min-h-6 text-muted italic">
            {question.total !== null && `${question.number} of ${question.total} · ${question.reason}`}
          </p>
          <p>{question.drill.prompt}</p>
          <DrillStaff
            key={question.number}
            drill={question.drill}
            step={step}
            wrong={feedback.kind === 'wrong'}
            readAhead={readAhead && track === 'hands'}
            onShown={shown}
          />
          <p className="min-h-8 text-xl" aria-live="polite">
            {feedback.kind === 'wrong' && `You played ${prettyNoteName(midiToNoteName(feedback.played))}. Try again.`}
            {feedback.kind === 'right' && seconds(feedback.readingMs)}
          </p>
          <p className="mt-4 text-muted">
            {score.notes} done, {score.firstTry} right first time
          </p>
          {suggestStop && (
            <p className="mt-3 text-pencil" role="status">
              Your accuracy and speed are dropping. This is a good moment to stop.
            </p>
          )}
          <button type="button" className="btn mt-3" onClick={stop}>
            Stop
          </button>
        </div>
      )}

      {[error, levelError].map(
        (text) =>
          text && (
            <p key={text} role="alert" className="mt-4 text-pencil">
              {text}
            </p>
          ),
      )}
    </>
  )
}

export function PracticeScreen() {
  const { status: midiStatus, devices } = useMidiState()
  const [track, setTrack] = useState<AnyTrack>('notes')
  const connected = midiStatus === 'ready' && devices.some((d) => d.connected)

  return (
    <div className="text-center">
      <h1>Practice</h1>

      {!connected && (
        <p className="mt-4 text-pencil" role="status">
          No MIDI keyboard detected. Plug it in, or check the <Link to="/debug" className="underline">Keyboard page</Link>.
        </p>
      )}

      <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Track">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" className="btn" aria-pressed={track === value} onClick={() => setTrack(value)}>
            {label}
          </button>
        ))}
      </div>

      {/* Changing track ends the running session: each panel has its own state. */}
      {track === 'rhythm' ? (
        <RhythmPractice connected={connected} />
      ) : (
        <ReadingPractice key={track} track={track} connected={connected} />
      )}
    </div>
  )
}
