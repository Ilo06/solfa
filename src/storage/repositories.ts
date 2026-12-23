import { LEGACY_LEVEL_INDEX } from '../engine/curriculum.ts'
import type { NewTake, Take } from '../recording/take.ts'
import { createDb, type SolfaDb } from './db.ts'
import type { Attempt, NewAttempt, NewRhythmAttempt, Progress, RhythmAttempt, Session, TrackProgress } from './types.ts'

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
  trackProgress(): Promise<TrackProgress>
  saveTrackProgress(track: string, progress: Progress): Promise<void>
}

export interface RhythmRepository {
  addRhythmAttempt(attempt: NewRhythmAttempt): Promise<void>
  /** Oldest first. */
  rhythmAttempts(): Promise<RhythmAttempt[]>
}

export class DexieAttemptRepository implements AttemptRepository, ProgressRepository, RhythmRepository {
  private readonly db: SolfaDb

  constructor(db: SolfaDb = createDb()) {
    this.db = db
  }

  async trackProgress(): Promise<TrackProgress> {
    const stored = await this.db.settings.get('tracks')
    if (stored) return stored.value as TrackProgress
    // Progress saved before there were tracks belongs to the notes ladder.
    const legacy = (await this.db.settings.get('progress'))?.value as Progress | undefined
    if (!legacy) return {}
    const map = (i: number) => LEGACY_LEVEL_INDEX[i] ?? 0
    return { notes: { levelIndex: map(legacy.levelIndex), highestIndex: map(legacy.highestIndex) } }
  }

  async saveTrackProgress(track: string, progress: Progress): Promise<void> {
    await this.db.transaction('rw', this.db.settings, async () => {
      const all = await this.trackProgress()
      await this.db.settings.put({ key: 'tracks', value: { ...all, [track]: progress } })
    })
  }

  async addRhythmAttempt(attempt: NewRhythmAttempt): Promise<void> {
    await this.db.rhythm.add({ ...attempt })
  }

  rhythmAttempts(): Promise<RhythmAttempt[]> {
    return this.db.rhythm.orderBy('at').toArray()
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

export class DexieTakeRepository {
  private readonly db: SolfaDb

  constructor(db: SolfaDb = createDb()) {
    this.db = db
  }

  async addTake(take: NewTake): Promise<void> {
    await this.db.takes.add({ ...take })
  }

  /** Newest first. */
  takes(): Promise<Take[]> {
    return this.db.takes.orderBy('createdAt').reverse().toArray()
  }

  async deleteTake(id: number): Promise<void> {
    await this.db.takes.delete(id)
  }
}
