# engine/

Pure TypeScript: no React, DOM, MIDI or database. Time (`now`) and randomness are passed in.

```ts
let session = createSession({ attempts: await repository.attempts(), now: Date.now(), levelIndex })
const exercise = currentExercise(session) // { itemId, part, reason }; undefined when over
session = recordAnswer(session, attempt)  // a NewAttempt for that item
session.suggestStop                       // true once fatigue is detected
unlockStatus(DEFAULT_LEVELS[levelIndex], attempts, Date.now()) // { ready, conditions }
```

`parseItemId(exercise.itemId)` gives the clef, pitch and MIDI number to display.
`levelIndex` is yours to store: raise it when `ready` and the user confirms, lower it to replay.

All numbers are in `config.ts`. Strength and schedules are recomputed from the attempts.

## Choices where the design left room
- Baseline: median time on items with high recent accuracy (using strength would be circular).
- Forgetting half-life: at least 14 days, and 6 times the review interval.
- An interval only grows if half of it has passed, so repeats within a session do not inflate it.
- New notes come from the current level; the stretch note previews the next one.
- A session never exceeds its length, even with many mistakes.
- Fatigue compares early and late answers on known notes only.

## Curriculum
- `curriculum.ts` (notes ladder) and `tracks.ts` (all reading tracks): levels as lists of item ids.
- `drills.ts`: item id -> what is drawn and what must be pressed. `validators.ts`: checks the presses.
- `rhythm.ts`: patterns, timing evaluation and unlock rules. Rhythm attempts have their own table.

## Not covered yet
Chords and arpeggios (stage 6), and a specific response to "fast but wrong".

`simulator.ts` (import it directly) plays a crude fake learner. It checks that the rules react as
intended, not how fast a person learns.

The Practice screen uses these through `state/practice.ts` (sessions) and `state/progress.ts` (level and unlocking).
