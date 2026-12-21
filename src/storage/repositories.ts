import { createDb, type SolfaDb } from './db.ts'
import type { Attempt, NewAttempt, Progress, Session } from './types.ts'

/** Storage behind an interface, so IndexedDB can later be swapped for SQLite (Tauri). */
export interface AttemptRepository {
  addAttempt(attempt: NewAttempt): Promise<number>
  addAttempts(attempts: readonly NewAttempt[]): Promise<void>
  /** Insert or update (use it to set `endedAt`). */
  saveSession(session: Session): Promise<void>
  /** All attempts, oldest first. */
  attempts(): Promise<Attempt[]>
  attemptsForItem(itemId: string): Promise<Attempt[]>
  attemptsForSession(sessionId: string): Promise<Attempt[]>
  /** All sessions, oldest first. */
  sessions(): Promise<Session[]>
}

export interface ProgressRepository {
  progress(): Promise<Progress>
  saveProgress(progress: Progress): Promise<void>
}

export class DexieAttemptRepository implements AttemptRepository, ProgressRepository {
  private readonly db: SolfaDb

  constructor(db: SolfaDb = createDb()) {
    this.db = db
  }

  async progress(): Promise<Progress> {
    const stored = await this.db.settings.get('progress')
    return (stored?.value as Progress | undefined) ?? { levelIndex: 0, highestIndex: 0 }
  }

  async saveProgress(progress: Progress): Promise<void> {
    await this.db.settings.put({ key: 'progress', value: progress })
  }

  addAttempt(attempt: NewAttempt): Promise<number> {
    return this.db.attempts.add({ ...attempt }) as Promise<number>
  }

  async addAttempts(attempts: readonly NewAttempt[]): Promise<void> {
    await this.db.attempts.bulkAdd(attempts.map((a) => ({ ...a })))
  }

  async saveSession(session: Session): Promise<void> {
    await this.db.sessions.put(session)
  }

  attempts(): Promise<Attempt[]> {
    return this.db.attempts.orderBy('shownAt').toArray()
  }

  attemptsForItem(itemId: string): Promise<Attempt[]> {
    return this.db.attempts.where('itemId').equals(itemId).sortBy('shownAt')
  }

  attemptsForSession(sessionId: string): Promise<Attempt[]> {
    return this.db.attempts.where('sessionId').equals(sessionId).sortBy('shownAt')
  }

  sessions(): Promise<Session[]> {
    return this.db.sessions.orderBy('startedAt').toArray()
  }
}
