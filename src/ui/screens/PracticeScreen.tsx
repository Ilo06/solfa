import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { ClefChoice } from '../../engine/practice.ts'
import { midiToNoteName, prettyNoteName } from '../../midi/index.ts'
import { note, renderExercise, type RenderedExercise } from '../../notation/index.ts'
import { useLevel } from '../../state/level.ts'
import { useMidiState } from '../../state/midi.ts'
import { usePractice, type Feedback, type Question } from '../../state/practice.ts'
import { LevelPanel } from '../components/LevelPanel.tsx'
import { noteLabel, seconds } from '../format.ts'

const CHOICES: [ClefChoice, string][] = [
  ['treble', 'Treble'],
  ['bass', 'Bass'],
  ['both', 'Both'],
]

function NoteOnStaff({ question, feedback, onShown }: { question: Question; feedback: Feedback; onShown: (at: number) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const rendered = useRef<RenderedExercise | null>(null)

  useEffect(() => {
    const { clef, pitch, accidental = 'natural' } = question.target
    const sign = { sharp: '#', flat: 'b', natural: '' }[accidental]
    const handle = renderExercise(
      {
        id: `practice:${question.number}`,
        clef,
        keySignature: 'C',
        timeSignature: { beats: 4, beatValue: 4 },
        measures: [{ events: [note(`${pitch[0]}${sign}${pitch.slice(1)}`, 'w')] }],
      },
      {
        container: host.current!,
        width: 240,
        scale: 1.6,
        hideTimeSignature: true,
        onPainted: (stamps) => onShown(stamps[0].paintedAt),
      },
    )
    rendered.current = handle
    return () => handle.destroy()
  }, [question, onShown])

  useEffect(() => {
    rendered.current?.highlightNote(0, feedback.kind === 'right' ? 'correct' : feedback.kind)
  }, [feedback])

  return <div ref={host} className="mx-auto w-fit max-w-full [&_svg]:!h-auto [&_svg]:max-w-full" />
}

export function PracticeScreen() {
  const { status: midiStatus, devices } = useMidiState()
  const { status, question, feedback, score, suggestStop, error, start, stop, shown, whenSaved } = usePractice()
  const { level, error: levelError, goTo } = useLevel(status === 'idle', whenSaved)
  const [choice, setChoice] = useState<ClefChoice>('treble')
  const connected = midiStatus === 'ready' && devices.some((d) => d.connected)

  return (
    <div className="text-center">
      <h1>Practice</h1>

      {!connected && (
        <p className="mt-4 text-pencil" role="status">
          No MIDI keyboard detected. Plug it in, or check the <Link to="/debug" className="underline">Keyboard page</Link>.
        </p>
      )}

      {question === null ? (
        <div className="mt-6">
          {score.notes > 0 && (
            <p className="mb-6 text-xl">
              Session saved: {score.notes} {score.notes === 1 ? 'note' : 'notes'}, {score.firstTry} right first time.{' '}
              <Link to="/stats" className="underline">
                See statistics
              </Link>
            </p>
          )}

          {level && <LevelPanel level={level} onGoTo={(index) => void goTo(index)} />}

          <button
            type="button"
            className="btn mt-6 px-8 py-1 text-xl"
            disabled={!connected || !level || status !== 'idle'}
            onClick={() => level && void start({ mode: 'guided', levelIndex: level.progress.levelIndex })}
          >
            {status === 'preparing' ? 'Preparing…' : 'Start session'}
          </button>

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
                disabled={!connected || status !== 'idle'}
                onClick={() => void start({ mode: 'free', choice })}
              >
                Start drill
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6">
          <p className="min-h-6 text-muted italic">
            {question.total !== null && `${question.number} of ${question.total} · ${question.reason}`}
          </p>
          <NoteOnStaff key="staff" question={question} feedback={feedback} onShown={shown} />
          <p className="min-h-8 text-xl" aria-live="polite">
            {feedback.kind === 'wrong' && `You played ${prettyNoteName(midiToNoteName(feedback.played))}. Try again.`}
            {feedback.kind === 'right' && `${noteLabel(question.target.pitch, question.target.accidental)}, ${seconds(feedback.readingMs)}`}
          </p>
          <p className="mt-4 text-muted">
            {score.notes} {score.notes === 1 ? 'note' : 'notes'}, {score.firstTry} right first time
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
    </div>
  )
}
