# notation/

VexFlow wrapper. `engine/` builds an `Exercise`, this module draws it and reports when it reached the screen.

```ts
import { renderExercise, note, chord, rest } from './notation/index.ts'

const handle = renderExercise(exercise, { container, width: 720 })
const [{ paintedAt }] = await handle.whenPainted()   // use as Attempt.shownAt (performance.now() clock)

handle.highlightNote(0, 'correct')                   // 'current' | 'correct' | 'wrong' | 'none'
handle.highlightNote(3, 'wrong', { toneIndex: 0 })   // one tone of a chord (0 = lowest)
handle.clearHighlights()
handle.destroy()                                     // before re-rendering or unmounting
```

- `note('F#4', 'q')` draws a sharp; `note('F4', 'q')` draws no sign (key signature / earlier accidental decides).
- `handle.events[i].midi` is the sounding pitch(es) of event `i`: compare it with the MIDI input.
- Index order: by measure, then time, then right hand before left hand. Rests are not indexed.
- `paintedAt` shares the clock of Web MIDI timestamps: reading time = `firstPressAt - paintedAt`.
- Files: `types.ts` (model), `pitch.ts` + `exercise.ts` + `layout.ts` (pure TS), `renderer.ts` (VexFlow/DOM), `paint.ts` (timestamps), `theme.ts`.
