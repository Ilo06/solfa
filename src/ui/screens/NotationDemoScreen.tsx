import { useEffect, useRef, useState } from 'react'
import { chord, note, renderExercise, rest } from '../../notation/index.ts'
import type { Exercise, HighlightState, NotePaintTimestamp, RenderedExercise } from '../../notation/index.ts'

const common = { keySignature: 'G', timeSignature: { beats: 4, beatValue: 4 } } as const

const EXERCISES: Record<string, Exercise> = {
  'Treble, ledger lines': {
    id: 'demo:treble',
    clef: 'treble',
    ...common,
    measures: [
      { events: [note('G4', 'q'), note('A4', 'q'), note('C6', 'q'), note('C4', 'q')] },
      { events: [note('F4', 'q'), note('F#4', 'q'), note('F4', 'q'), note('E♮4', 'q')] },
    ],
  },
  'Bass, flats': {
    id: 'demo:bass',
    clef: 'bass',
    keySignature: 'Eb',
    timeSignature: { beats: 3, beatValue: 4 },
    measures: [
      { events: [note('E2', 'q'), note('C4', 'q'), note('A1', 'q')] },
      { events: [note('Bb2', 'h', { dots: 1 })] },
    ],
  },
  'Grand staff, chord': {
    id: 'demo:grand',
    clef: 'grand',
    keySignature: 'D',
    timeSignature: { beats: 4, beatValue: 4 },
    measures: [
      {
        events: [
          chord(['C4', 'E4', 'G4'], 'h', { hand: 'right' }),
          note('A4', 'q', { hand: 'right' }),
          note('B4', '8', { hand: 'right' }),
          note('C#5', '8', { hand: 'right' }),
          note('C3', 'w', { hand: 'left' }),
        ],
      },
      { events: [note('D4', 'q', { hand: 'right' }), rest('q', { hand: 'right' }), note('F#4', 'h', { hand: 'right' })] },
    ],
  },
}

const STATES: HighlightState[] = ['current', 'correct', 'wrong', 'none']

/** Bright card to eyeball the notation/ module. Not used by the app itself. */
export function NotationDemoScreen() {
  const host = useRef<HTMLDivElement>(null)
  const rendered = useRef<RenderedExercise | null>(null)
  const [name, setName] = useState(Object.keys(EXERCISES)[0])
  const [index, setIndex] = useState(0)
  const [stamps, setStamps] = useState<readonly NotePaintTimestamp[]>([])

  useEffect(() => {
    if (!host.current) return
    setStamps([])
    const handle = renderExercise(EXERCISES[name], { container: host.current, onPainted: setStamps })
    rendered.current = handle
    setIndex(0)
    return () => handle.destroy()
  }, [name])

  const first = stamps[0]

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-2">
        {Object.keys(EXERCISES).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setName(key)}
            className={`rounded border px-3 py-1 text-sm ${key === name ? 'border-zinc-300 bg-zinc-100 text-zinc-900' : 'border-zinc-700 text-zinc-300'}`}
          >
            {key}
          </button>
        ))}
      </div>

      <div ref={host} className="overflow-x-auto rounded-lg bg-white p-4 shadow" />

      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-300">
        <label>
          Note index{' '}
          <input
            type="number"
            min={0}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
            className="w-16 rounded border border-zinc-700 bg-zinc-900 px-2 py-1"
          />
        </label>
        {STATES.map((state) => (
          <button
            key={state}
            type="button"
            onClick={() => rendered.current?.highlightNote(index, state)}
            className="rounded border border-zinc-700 px-3 py-1 hover:bg-zinc-800"
          >
            {state}
          </button>
        ))}
        <button type="button" onClick={() => rendered.current?.clearHighlights()} className="rounded border border-zinc-700 px-3 py-1 hover:bg-zinc-800">
          clear all
        </button>
      </div>

      <p className="font-mono text-xs text-zinc-500">
        {first
          ? `render→frame ${(first.frameStart - first.renderedAt).toFixed(1)} ms · frame→paint ${(first.paintedAt - first.frameStart).toFixed(1)} ms · shownAt ${first.paintedAt.toFixed(1)}`
          : 'waiting for first paint…'}
      </p>
    </main>
  )
}
