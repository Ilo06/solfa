import { Dexie, type EntityTable } from 'dexie'
import type { Attempt, RhythmAttempt, Session, Setting } from './types.ts'

export type SolfaDb = Dexie & {
  attempts: EntityTable<Attempt, 'id'>
  sessions: EntityTable<Session, 'id'>
  settings: EntityTable<Setting, 'key'>
  rhythm: EntityTable<RhythmAttempt, 'id'>
}

export function createDb(name = 'solfa'): SolfaDb {
  const db = new Dexie(name) as SolfaDb
  // Only indexed fields are listed; every other field is stored as well.
  db.version(1).stores({
    attempts: '++id, itemId, shownAt, sessionId',
    sessions: 'id, startedAt',
  })
  db.version(2).stores({ settings: 'key' })
  db.version(3).stores({ rhythm: '++id, at, patternId' })
  return db
}
