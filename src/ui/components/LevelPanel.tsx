import type { ReactNode } from 'react'
import type { LevelState } from '../../state/progress.ts'

export function LevelPanel({ level, onGoTo, children }: { level: LevelState; onGoTo: (index: number) => void; children?: ReactNode }) {
  const { levelIndex, highestIndex } = level.progress
  const count = level.titles.length
  const hasNext = levelIndex < count - 1
  const canUnlock = hasNext && levelIndex === highestIndex && level.ready

  return (
    <section className="mx-auto max-w-md text-left" aria-label="Level">
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="btn" aria-label="Previous level" disabled={levelIndex === 0} onClick={() => onGoTo(levelIndex - 1)}>
          ‹
        </button>
        <h2 className="text-center">
          Level {levelIndex + 1} of {count}: {level.titles[levelIndex]}
        </h2>
        <button type="button" className="btn" aria-label="Next level" disabled={levelIndex >= highestIndex} onClick={() => onGoTo(levelIndex + 1)}>
          ›
        </button>
      </div>
      {children}

      {hasNext && levelIndex === highestIndex && (
        <ul className="mt-6 border-t border-rule pt-3 text-base text-muted" aria-label="To unlock the next level">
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

    </section>
  )
}
