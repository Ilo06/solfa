import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { ClefChoice } from '../../engine/practice.ts'
import { midiToNoteName, prettyNoteName } from '../../midi/index.ts'
import { note, renderExercise, type RenderedExercise } from '../../notation/index.ts'
import { useMidiState } from '../../state/midi.ts'
import { usePractice, type Feedback, type Question } from '../../state/practice.ts'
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
    const { clef, pitch } = question.target
    const handle = renderExercise(
      {
        id: `practice:${question.number}`,
        clef,
        keySignature: 'C',
        timeSignature: { beats: 4, beatValue: 4 },
        measures: [{ events: [note(pitch, 'w')] }],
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
  const { status, devices } = useMidiState()
  const { question, feedback, score, saveError, start, stop, shown } = usePractice()
  const [choice, setChoice] = useState<ClefChoice>('treble')
  const connected = status === 'ready' && devices.some((d) => d.connected)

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
          <p className="mb-3 text-muted">One note at a time. Play it on your keyboard.</p>
          <div className="flex justify-center gap-2" role="group" aria-label="Clef">
            {CHOICES.map(([value, label]) => (
              <button key={value} type="button" className="btn" aria-pressed={choice === value} onClick={() => setChoice(value)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn mt-6 px-8 py-1 text-xl" disabled={!connected} onClick={() => start(choice)}>
            Start
          </button>
        </div>
      ) : (
        <div className="mt-6">
          <NoteOnStaff key="staff" question={question} feedback={feedback} onShown={shown} />
          <p className="min-h-8 text-xl" aria-live="polite">
            {feedback.kind === 'wrong' && `You played ${prettyNoteName(midiToNoteName(feedback.played))}. Try again.`}
            {feedback.kind === 'right' && `${noteLabel(question.target.pitch)}, ${seconds(feedback.readingMs)}`}
          </p>
          <p className="mt-4 text-muted">
            {score.notes} {score.notes === 1 ? 'note' : 'notes'}, {score.firstTry} right first time
          </p>
          <button type="button" className="btn mt-3" onClick={stop}>
            Stop
          </button>
        </div>
      )}

      {saveError && (
        <p role="alert" className="mt-4 text-pencil">
          The last note was not saved: {saveError}
        </p>
      )}
    </div>
  )
}
