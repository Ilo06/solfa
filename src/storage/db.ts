import { Dexie, type EntityTable } from 'dexie'
import type { Attempt, Session, Setting } from './types.ts'

export type SolfaDb = Dexie & {
  attempts: EntityTable<Attempt, 'id'>
  sessions: EntityTable<Session, 'id'>
  settings: EntityTable<Setting, 'key'>
}

export function createDb(name = 'solfa'): SolfaDb {
  const db = new Dexie(name) as SolfaDb
  // Only indexed fields are listed; every other field is stored as well.
  db.version(1).stores({
    attempts: '++id, itemId, shownAt, sessionId',
    sessions: 'id, startedAt',
  })
  db.version(2).stores({ settings: 'key' })
  return db
}
