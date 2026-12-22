import type { LevelState } from '../../state/progress.ts'

export function LevelPanel({ level, onGoTo }: { level: LevelState; onGoTo: (index: number) => void }) {
  const { levelIndex, highestIndex } = level.progress
  const count = level.titles.length
  const hasNext = levelIndex < count - 1
  const canUnlock = hasNext && levelIndex === highestIndex && level.ready

  return (
    <section className="mx-auto max-w-md text-left" aria-label="Level">
      <h2 className="text-center">
        Level {levelIndex + 1} of {count}: {level.titles[levelIndex]}
      </h2>

      {hasNext && levelIndex === highestIndex && (
        <ul className="mt-3 text-muted">
          {level.conditions.map((c) => (
            <li key={c.name} className="flex gap-2">
              <span className={c.met ? 'text-ink' : ''} aria-label={c.met ? 'Met' : 'Not met yet'}>
                {c.met ? '✓' : '○'}
              </span>
              <span>{c.explanation[0].toUpperCase() + c.explanation.slice(1)}</span>
            </li>
          ))}
        </ul>
      )}

      {canUnlock && (
        <p className="mt-3 text-center">
          You are ready for the next level.{' '}
          <button type="button" className="btn" onClick={() => onGoTo(levelIndex + 1)}>
            Move to level {levelIndex + 2}
          </button>
        </p>
      )}

      {highestIndex > 0 && (
        <div className="mt-3 flex justify-center gap-2">
          <button type="button" className="btn" disabled={levelIndex === 0} onClick={() => onGoTo(levelIndex - 1)}>
            Previous level
          </button>
          <button type="button" className="btn" disabled={levelIndex >= highestIndex} onClick={() => onGoTo(levelIndex + 1)}>
            Next level
          </button>
        </div>
      )}
    </section>
  )
}
