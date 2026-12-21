# storage/

Dexie / IndexedDB history plus pure statistics queries.

Recording an attempt (for the future lesson screen):

```ts
await attemptRepository.saveSession({ id: sessionId, startedAt: Date.now(), level: '1' })
await attemptRepository.addAttempt({
  sessionId, exerciseId, itemId: itemIdFor('treble', 'G4'),
  pitch: 'G4', accidental: 'natural', targetMidi: 67, clef: 'treble', hand: 'right',
  shownAt: toEpochMs(paint.paintedAt),     // not the raw performance.now() value
  firstPressAt: toEpochMs(event.timestamp),
  playedNotes: [67], correct: true, tries: 1,
})
```

- `correct` means right on the first press.
- Reading time only counts right answers under 10 s; accuracy counts every attempt.
- "Mastered" (`DEFAULT_STATS_CONFIG`): at least 5 of the last 10 attempts, 90% right, median under 2 s.
  The adaptive engine's strength model can replace this rule later.
