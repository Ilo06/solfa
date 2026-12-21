import { DEFAULT_LEVELS } from '../../engine/curriculum.ts'
import type { LevelState } from '../../state/level.ts'

export function LevelPanel({ level, onGoTo }: { level: LevelState; onGoTo: (index: number) => void }) {
  const { levelIndex, highestIndex } = level.progress
  const hasNext = levelIndex < DEFAULT_LEVELS.length - 1
  const canUnlock = hasNext && levelIndex === highestIndex && level.unlock.ready

  return (
    <section className="mx-auto max-w-md text-left" aria-label="Level">
      <h2 className="text-center">
        Level {levelIndex + 1} of {DEFAULT_LEVELS.length}: {DEFAULT_LEVELS[levelIndex].title}
      </h2>

      {hasNext && levelIndex === highestIndex && (
        <ul className="mt-3 text-muted">
          {level.unlock.conditions.map((c) => (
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
