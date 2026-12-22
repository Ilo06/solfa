import { useEffect, useState } from 'react'
import { patternKey, RHYTHM_LEVELS } from '../../engine/rhythm.ts'
import { median, readingTimes, type Attempt, type RhythmAttempt } from '../../storage/index.ts'
import { attemptRepository } from '../../state/stats.ts'
import { itemLabel, percent, seconds } from '../format.ts'

function row(label: string, group: readonly Attempt[]) {
  return (
    <tr key={label}>
      <td>{label}</td>
      <td>{group.length}</td>
      <td>{percent(group.filter((a) => a.correct).length / group.length)}</td>
      <td>{seconds(median(readingTimes(group)))}</td>
    </tr>
  )
}

const HEAD = (first: string) => (
  <thead>
    <tr>
      <th>{first}</th>
      <th>Attempts</th>
      <th>Right first time</th>
      <th>Median time</th>
    </tr>
  </thead>
)

/** Each hand on its own, then every exercise that is not a single note. */
export function ExerciseStats({ attempts }: { attempts: readonly Attempt[] }) {
  // Single notes and one-hand phrases; two-hand material belongs to neither hand.
  const oneHand = attempts.filter((a) => a.itemId.startsWith('note:') || /^hands:(right|left):/.test(a.itemId))
  const hands = (['right', 'left'] as const).map((h) => [h, oneHand.filter((a) => a.hand === h)] as const)
  const others = new Map<string, Attempt[]>()
  for (const a of attempts) {
    if (a.itemId.startsWith('note:')) continue
    const group = others.get(a.itemId)
    if (group) group.push(a)
    else others.set(a.itemId, [a])
  }

  return (
    <section className="mt-10 border-t border-rule pt-6">
      <h2 className="mb-2">Hand by hand</h2>
      <table className="ledger">
        {HEAD('Hand')}
        <tbody>{hands.map(([h, group]) => group.length > 0 && row(h === 'right' ? 'Right' : 'Left', group))}</tbody>
      </table>
      {others.size > 0 && (
        <>
          <h2 className="mt-8 mb-2">Intervals, accidentals, phrases</h2>
          <table className="ledger">
            {HEAD('Exercise')}
            <tbody>{[...others].sort(([a], [b]) => a.localeCompare(b)).map(([id, group]) => row(itemLabel(id), group))}</tbody>
          </table>
        </>
      )}
    </section>
  )
}

export function RhythmStats() {
  const [history, setHistory] = useState<RhythmAttempt[]>([])
  useEffect(() => {
    let active = true
    attemptRepository.rhythmAttempts().then(
      (list) => active && setHistory(list),
      () => undefined, // the screen already reports an unreadable database
    )
    return () => {
      active = false
    }
  }, [])
  if (history.length === 0) return null

  const mean = (values: (number | null)[]) => {
    const list = values.filter((v) => v !== null)
    return list.length === 0 ? null : Math.round(list.reduce((a, b) => a + b, 0) / list.length)
  }

  return (
    <section className="mt-10 border-t border-rule pt-6">
      <h2 className="mb-2">Rhythm</h2>
      <table className="ledger">
        <thead>
          <tr>
            <th>Level</th>
            <th>Patterns</th>
            <th>Clean</th>
            <th>Off the beat</th>
            <th>Drift</th>
          </tr>
        </thead>
        <tbody>
          {RHYTHM_LEVELS.map((level) => {
            const ids = new Set(level.patterns.map((p) => patternKey(level, p)))
            const group = history.filter((a) => ids.has(a.patternId))
            if (group.length === 0) return null
            const abs = mean(group.map((a) => a.meanAbsErrorMs))
            const drift = mean(group.map((a) => a.meanErrorMs))
            return (
              <tr key={level.id}>
                <td>{level.title}</td>
                <td>{group.length}</td>
                <td>{percent(group.filter((a) => a.clean).length / group.length)}</td>
                <td>{abs === null ? '–' : `${abs} ms`}</td>
                <td>{drift === null ? '–' : drift < -30 ? `rushing ${-drift} ms` : drift > 30 ? `dragging ${drift} ms` : 'steady'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
