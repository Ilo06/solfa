import { useEffect, useRef } from 'react'
import { sliceExercise, type Drill } from '../../engine/drills.ts'
import { flattenExercise, renderExercise, type RenderedExercise } from '../../notation/index.ts'

interface Props {
  drill: Drill
  /** Step being waited for; `steps.length` once finished. */
  step: number
  wrong: boolean
  /** Also show the measure after the one being played. */
  readAhead: boolean
  onShown: (paintedAt: number) => void
}

export function DrillStaff({ drill, step, wrong, readAhead, onShown }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const rendered = useRef<RenderedExercise | null>(null)
  const measure = drill.steps[Math.min(step, drill.steps.length - 1)].measure
  // Traps need the whole line: the sign that decides the answer may be in the earlier measure.
  const wholeLine = drill.itemId.startsWith('trap:')
  const from = wholeLine ? 0 : measure
  const count = wholeLine ? drill.exercise.measures.length : readAhead ? 2 : 1

  useEffect(() => {
    const exercise = sliceExercise(drill.exercise, from, count)
    const notes = exercise.measures.reduce((n, m) => n + m.events.length, 0)
    const single = notes === 1
    const handle = renderExercise(exercise, {
      container: host.current!,
      width: single ? 240 : exercise.measures.length > 1 ? 560 : 360,
      scale: single ? 2.2 : 1.8,
      hideTimeSignature: true,
      continues: from + count < drill.exercise.measures.length,
      onPainted: (stamps) => onShown(stamps[0].paintedAt),
    })
    rendered.current = handle
    return () => handle.destroy()
  }, [drill, from, count, onShown])

  useEffect(() => {
    const staff = rendered.current
    if (!staff) return
    const offset = flattenExercise(drill.exercise).filter((e) => e.measure < from).length
    staff.clearHighlights()
    drill.steps.forEach((s, i) => {
      const state = i < step ? 'correct' : i > step ? 'none' : wrong ? 'wrong' : drill.steps.length > 1 ? 'current' : 'none'
      for (const tone of s.tones) {
        const index = tone.eventIndex - offset
        if (index >= 0 && index < staff.events.length) staff.highlightNote(index, state)
      }
    })
  }, [drill, step, wrong, from, count])

  return <div ref={host} className="mx-auto w-fit max-w-full [&_svg]:!h-auto [&_svg]:max-w-full" />
}
