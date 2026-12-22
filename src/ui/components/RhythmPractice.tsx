import { useEffect, useRef, useState } from 'react'
import { beatsIn, DEFAULT_RHYTHM_CONFIG } from '../../engine/rhythm.ts'
import { renderExercise, type RenderedExercise } from '../../notation/index.ts'
import { useProgress } from '../../state/progress.ts'
import { useRhythm, type RhythmPhase, type RhythmQuestion } from '../../state/rhythm.ts'
import { LevelPanel } from './LevelPanel.tsx'

const TEMPO_KEY = 'solfa.tempo'
const OFFSET_KEY = 'solfa.offsetMs'

function stored(key: string, fallback: number): number {
  const value = Number(localStorage.getItem(key) ?? fallback)
  return Number.isFinite(value) ? value : fallback
}

function RhythmStaff({ question, phase }: { question: RhythmQuestion; phase: RhythmPhase }) {
  const host = useRef<HTMLDivElement>(null)
  const rendered = useRef<RenderedExercise | null>(null)

  useEffect(() => {
    const handle = renderExercise(question.exercise, { container: host.current!, width: 640, scale: 1.2 })
    rendered.current = handle
    return () => handle.destroy()
  }, [question])

  useEffect(() => {
    const staff = rendered.current
    if (!staff) return
    staff.clearHighlights()
    if (phase.kind !== 'result') return
    const { errors, pitchOk } = phase.result
    errors.forEach((error, i) => staff.highlightNote(i, error !== null && pitchOk[i] && Math.abs(error) <= DEFAULT_RHYTHM_CONFIG.toleranceMs ? 'correct' : 'wrong'))
  }, [phase, question])

  return <div ref={host} className="mx-auto w-fit max-w-full [&_svg]:!h-auto [&_svg]:max-w-full" />
}

function Verdict({ phase }: { phase: RhythmPhase }) {
  if (phase.kind !== 'result') return null
  const { clean, missed, extra, wrongPitch, meanErrorMs, meanAbsErrorMs, tendency } = phase.result
  const problems = [
    missed > 0 && `${missed} missed`,
    extra > 0 && `${extra} extra`,
    wrongPitch > 0 && `${wrongPitch} wrong pitch`,
  ].filter(Boolean)
  const timing =
    meanAbsErrorMs === null
      ? ''
      : `${Math.round(meanAbsErrorMs)} ms from the beat on average, ${
          tendency === 'steady' ? 'no drift' : `${tendency} by ${Math.abs(Math.round(meanErrorMs!))} ms`
        }`
  return <>{[clean ? 'Clean' : 'Not clean yet', ...problems, timing].filter(Boolean).join(' · ')}</>
}

export function RhythmPractice({ connected }: { connected: boolean }) {
  const { question, phase, score, error, start, stop, whenSaved } = useRhythm()
  const { level, error: levelError, goTo } = useProgress('rhythm', question === null, whenSaved)
  const [tempo, setTempo] = useState(() => stored(TEMPO_KEY, 70))
  const [offset, setOffset] = useState(() => stored(OFFSET_KEY, 0))

  const beatsPerMeasure = question ? beatsIn(question.exercise.timeSignature).count : 0

  return (
    <div className="mt-6">
      {question === null ? (
        <>
          {score.played > 0 && (
            <p className="mb-6 text-xl">
              Session saved: {score.played} patterns, {score.clean} clean.
            </p>
          )}
          {level && <LevelPanel level={level} onGoTo={(i) => void goTo(i)} />}
          <div className="mt-6 flex flex-wrap justify-center gap-5">
            <label>
              Tempo{' '}
              <input
                type="number"
                min={40}
                max={140}
                className="btn w-20"
                value={tempo}
                onChange={(e) => {
                  setTempo(Number(e.target.value))
                  localStorage.setItem(TEMPO_KEY, e.target.value)
                }}
              />
            </label>
            <label title="Raise it if every session reads as dragging, lower it if every session reads as rushing.">
              Timing offset (ms){' '}
              <input
                type="number"
                step={10}
                className="btn w-20"
                value={offset}
                onChange={(e) => {
                  setOffset(Number(e.target.value))
                  localStorage.setItem(OFFSET_KEY, e.target.value)
                }}
              />
            </label>
          </div>
          <button
            type="button"
            className="btn mt-5 px-8 py-1 text-xl"
            disabled={!connected || !level || tempo < 40 || tempo > 140}
            onClick={() => level && void start(level.progress.levelIndex, tempo, offset)}
          >
            Start session
          </button>
        </>
      ) : (
        <div data-session className="flex min-h-[60vh] flex-col items-center justify-center">
          <p className="text-muted italic">
            {question.pitched ? 'Play the written notes in time.' : 'Tap the rhythm on any single key.'} Count-in first.
          </p>
          <div className="w-full">
            <RhythmStaff question={question} phase={phase} />
          </div>
          <div className="mt-2 flex min-h-8 items-center justify-center gap-3" aria-live="off">
            {phase.kind === 'look' && <span className="italic text-muted">Look ahead…</span>}
            {phase.kind === 'beat' &&
              Array.from({ length: beatsPerMeasure }, (_, i) => (
                <span
                  key={i}
                  className={`flex size-8 items-center justify-center rounded-full border ${
                    i === phase.beat ? 'border-cover bg-cover text-paper' : 'border-rule text-muted'
                  }`}
                >
                  {i + 1}
                </span>
              ))}
            {phase.kind === 'beat' && <span className="italic text-muted">{phase.countIn ? 'count-in' : 'play'}</span>}
          </div>
          <p className="min-h-8 text-xl" aria-live="polite">
            <Verdict phase={phase} />
          </p>
          <p className="mt-3 text-muted">
            {score.played} played, {score.clean} clean
          </p>
          <button type="button" className="btn mt-3" onClick={stop}>
            Stop
          </button>
        </div>
      )}
      {[error, levelError].map((text) => text && <p key={text} role="alert" className="mt-4 text-pencil">{text}</p>)}
    </div>
  )
}
