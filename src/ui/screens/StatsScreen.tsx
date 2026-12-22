import { useState } from 'react'
import { Link } from 'react-router'
import { useHistory, type History } from '../../state/stats.ts'
import {
  lastSessionSummary,
  masteredNotes,
  slowestNotes,
  staffHeatmap,
  statsPerNote,
  weeklyProgress,
  type NoteStats,
} from '../../storage/index.ts'
import { ExerciseStats, RhythmStats } from '../components/OtherStats.tsx'
import { ResponseTimeChart } from '../components/ResponseTimeChart.tsx'
import { StaffHeatmap } from '../components/StaffHeatmap.tsx'
import { noteLabel, percent, seconds, shortDate } from '../format.ts'

const noteName = (n: NoteStats) => `${noteLabel(n.pitch, n.accidental)}, ${n.clef}`

function LastSession({ history }: { history: History }) {
  const s = lastSessionSummary(history.sessions, history.attempts)
  if (!s) return null
  const change = s.medianChangeMs
  const figures = [
    [seconds(s.medianMs), 'median reading time'],
    [percent(s.accuracy), 'right first time'],
    [String(s.attempts), s.attempts === 1 ? 'note read' : 'notes read'],
  ]

  return (
    <section className="mt-6 text-center" aria-label="Last session">
      <h2>Last session, {shortDate(s.startedAt)}</h2>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {figures.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-base text-muted">{label}</dt>
            <dd className="text-3xl">{value}</dd>
          </div>
        ))}
      </dl>
      {change !== null && Math.abs(change) >= 50 && (
        <p className="mt-2 text-muted">
          {seconds(Math.abs(change))} {change < 0 ? 'faster' : 'slower'} than the time before
        </p>
      )}
    </section>
  )
}

function Report({ history }: { history: History }) {
  const [itemId, setItemId] = useState('')
  // Staff statistics are about single notes; other exercises have their own tables.
  const attempts = history.attempts.filter((a) => a.itemId.startsWith('note:'))
  const notes = statsPerNote(attempts)
  const slowest = slowestNotes(attempts, 6)
  const mastered = masteredNotes(attempts)
  // The selected note may not exist in the other data set (sample vs. own history).
  const selected = notes.some((n) => n.itemId === itemId) ? itemId : ''
  const weeks = weeklyProgress(attempts, selected || undefined)

  return (
    <>
      <LastSession history={{ sessions: history.sessions, attempts }} />

      <div className="mt-10 grid gap-10 border-t border-rule pt-6 md:grid-cols-2">
        <section>
          <h2 className="mb-2">Work on next</h2>
          {slowest.length === 0 && <p className="italic text-muted">A note appears here after three timed answers.</p>}
          <ol>
            {slowest.map((n) => (
              <li key={n.itemId} className="flex items-end">
                <span>{noteName(n)}</span>
                <span className="leader" />
                <span>{seconds(n.medianMs)}</span>
              </li>
            ))}
          </ol>
          <Link to="/" className="btn btn-primary mt-4 inline-block">
            Practice now
          </Link>
        </section>
        <section>
          <h2 className="mb-2">Mastered notes</h2>
          {mastered.length === 0 ? (
            <p className="italic text-muted">None yet. A note needs at least 90% right and a median under 2 s.</p>
          ) : (
            (['treble', 'bass'] as const).map((clef) => {
              const names = mastered.filter((n) => n.clef === clef).map((n) => noteLabel(n.pitch, n.accidental))
              return (
                names.length > 0 && (
                  <p key={clef}>
                    <span className="italic">{clef === 'treble' ? 'Treble' : 'Bass'}:</span> {names.join(', ')}
                  </p>
                )
              )
            })
          )}
        </section>
      </div>

      <section className="mt-10 border-t border-rule pt-6">
        <h2>Reading time on the staff</h2>
        <p className="mb-2 text-muted">Average seconds before a right first answer, for each line and space.</p>
        <StaffHeatmap cells={staffHeatmap(attempts)} />
      </section>

      <section className="mt-10 border-t border-rule pt-6">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2>Week by week</h2>
          <label>
            Note{' '}
            <select value={selected} onChange={(e) => setItemId(e.target.value)} className="btn bg-paper">
              <option value="">All notes</option>
              {notes.map((n) => (
                <option key={n.itemId} value={n.itemId}>
                  {noteName(n)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ResponseTimeChart weeks={weeks} />
        <details>
          <summary className="text-muted">Weekly figures</summary>
          <table className="ledger mt-2">
            <thead>
              <tr>
                <th>Week of</th>
                <th>Sessions</th>
                <th>Notes</th>
                <th>Right first time</th>
                <th>Median time</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.weekStart}>
                  <td>{shortDate(w.weekStart)}</td>
                  <td>{w.sessions}</td>
                  <td>{w.attempts}</td>
                  <td>{percent(w.accuracy)}</td>
                  <td>{seconds(w.medianMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <ExerciseStats attempts={history.attempts} />

      <details className="mt-10 border-t border-rule pt-4">
        <summary className="text-muted">Every note</summary>
        <table className="ledger mt-2">
          <thead>
            <tr>
              <th>Note</th>
              <th>Attempts</th>
              <th>Right first time</th>
              <th>Median time</th>
            </tr>
          </thead>
          <tbody>
            {notes.map((n) => (
              <tr key={n.itemId}>
                <td>{noteName(n)}</td>
                <td>{n.attempts}</td>
                <td>{percent(n.accuracy)}</td>
                <td>{seconds(n.medianMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

export function StatsScreen() {
  const [sample, setSample] = useState(false)
  const history = useHistory(sample)

  return (
    <div>
      <h1>Statistics</h1>

      {sample && (
        <p className="mt-3 text-center text-pencil">
          Sample data, not your playing. Nothing is saved.{' '}
          <button type="button" className="btn ml-2 text-ink" onClick={() => setSample(false)}>
            Back to my data
          </button>
        </p>
      )}

      {history.status === 'loading' && <p className="mt-6 text-center italic text-muted">Opening your history…</p>}
      {history.status === 'error' && (
        <p role="alert" className="mt-6 text-center text-pencil">
          Your history could not be read: {history.message}. Check that this browser allows local storage, then reload.
        </p>
      )}
      {history.status === 'ready' &&
        (history.attempts.length === 0 ? (
          <div className="mx-auto mt-6 max-w-[56ch] text-center">
            <p>No practice recorded yet. Your notes, times and weekly progress will appear here once you have played.</p>
            <button type="button" className="btn mt-4" onClick={() => setSample(true)}>
              Show sample data
            </button>
          </div>
        ) : (
          <Report history={history} />
        ))}
      {!sample && <RhythmStats />}
    </div>
  )
}
