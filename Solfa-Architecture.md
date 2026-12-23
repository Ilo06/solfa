# Solfa — Stack & Architecture

Desktop web app to learn reading piano sheet music. Personal learning tool: sober, professional, adaptive. No dynamics learning for now.

---

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript | Strict typing for the engine and the data model |
| UI framework | React 18+ | Already known; fine for an interactive client-side app |
| Build tool | Vite | Plain client-side app, no server/client split to fight (Next.js brings nothing here: no SEO, no SSR need) |
| Styling | Tailwind CSS (or CSS modules) | Fast, consistent, minimal design |
| State (UI) | Zustand | Small, simple; React state is enough for local screens |
| MIDI input | Web MIDI API (Chrome/Edge) | Exact note-on/off messages with high-resolution timestamps |
| Notation | VexFlow | Standard library for staves, accidentals, key/time signatures, chords |
| Sound | Tone.js (or raw Web Audio) | Metronome, optional target-note playback |
| Local storage | IndexedDB via Dexie | Structured queries on attempts, fully offline |
| Tests | Vitest | The engine is pure TS, so it is easy to unit-test |
| Packaging (later) | Tauri | Wraps the same web code as a small native desktop app |
| Later import | MusicXML (OpenSheetMusicDisplay or own parser) | Practice real pieces |

---

## 2. Do we need a database?

**Server database: no.** Solfa is a single-user, local tool. Everything (attempts, sessions, progress) can live in the browser.

**Local database: yes, but only IndexedDB.** Every attempt is stored (target note, played note, timestamps, correctness). The stats screen and the adaptive engine are built from queries on this history.

| Need | Answer |
|---|---|
| Backend / API server | No |
| Server database (Postgres etc.) | No |
| Local persistent storage | Yes: IndexedDB (Dexie) |
| Accounts / auth | No |
| Sync across devices | Not in v1. Add later with a small backend + Postgres, or export/import JSON |
| Backup | JSON export/import of the IndexedDB data (build this early) |

**When a backend would become necessary:** syncing between devices, multiple users, or cloud backup. Until then it only adds cost and complexity.

**If wrapped with Tauri later:** you can keep IndexedDB (it works in the webview) or move to SQLite for easier queries and file-based backups. Keep the `storage/` module behind an interface so this swap is cheap.

> Browser storage can be cleared by the user or the browser. Because the history is your whole progress, add JSON export early and remind yourself to back it up.

---

## 3. Architecture overview

```
┌──────────────────────────────────────────────────────────────┐
│                         React UI (ui/)                       │
│   Lesson screen · Stats screen · Settings · Device setup     │
└───────┬───────────────┬───────────────┬──────────────┬───────┘
        │               │               │              │
        ▼               ▼               ▼              ▼
┌──────────────┐ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│    midi/     │ │  notation/  │ │   engine/   │ │  storage/   │
│ Web MIDI in  │ │  VexFlow    │ │ pure TS     │ │ Dexie /     │
│ note events  │ │  rendering  │ │ scheduling, │ │ IndexedDB   │
│ + timestamps │ │  + paint    │ │ stats,      │ │ attempts,   │
│              │ │  timestamps │ │ curriculum  │ │ sessions    │
└──────────────┘ └─────────────┘ └─────────────┘ └─────────────┘
                                        ▲
                                        │ no browser/React dependency
                                        │ (unit-testable with a simulator)
```

Rules:

- `engine/` is **pure TypeScript**: no React, no DOM, no MIDI, no IndexedDB. It receives data and returns decisions.
- `midi/`, `notation/`, `storage/` are thin adapters around browser APIs and libraries.
- React components only glue the modules together. No business logic in components.

---

## 4. Modules

### `midi/`
- Request Web MIDI access, list/select input devices, handle connect/disconnect.
- Emit typed events: `{ type: 'noteOn' | 'noteOff', midiNote, name, timestamp }`.
- Use the MIDI message timestamp, not the time your handler runs.
- Handle "Web MIDI unavailable" and "permission denied".
- Velocity is ignored by exercises (dynamics are out of scope); the Record screen uses it for sound only.

### `notation/`
- Wrapper around VexFlow: `renderExercise(exercise, options)`, `highlightNote(index, state)`.
- Supports treble, bass, grand staff, accidentals, ledger lines, key and time signatures, chords.
- Records the moment each note is actually painted (`requestAnimationFrame`), so response time = first key press − painted time.

### `engine/` (pure TypeScript)
- **Item model:** an "item" is the smallest thing you learn (note + clef + accidental; later chord, rhythm pattern, arpeggio).
- **Strength model:** per item, from accuracy, response time relative to your own baseline, and recency.
- **Scheduler:** spaced repetition. Weak items return soon, strong ones fade out.
- **Session generator:** warm-up of known items → mostly weak-item review → a few new items → one stretch item.
- **Curriculum:** levels as data with unlock conditions (e.g. 90% accuracy and median time under a threshold).
- **Validators:** single note, chord (all notes within a time window, order irrelevant), arpeggio (right order).
- **Simulator:** plays fake attempts to test that scheduling behaves sensibly.

### `storage/`
- Dexie schema and queries behind an interface (`AttemptRepository`).
- Queries: median response time per note over time, accuracy per note, staff heatmap data, mastered items, weekly progress.
- Export/import JSON backup.

### `ui/`
- Lesson screen, stats screen, settings, MIDI device setup. Minimal and professional styling.

---

## 5. Data model

```ts
type Clef = 'treble' | 'bass';
type Hand = 'left' | 'right' | 'both';

interface Item {
  id: string;               // e.g. "note:treble:G4:natural"
  kind: 'note' | 'chord' | 'arpeggio' | 'rhythm';
  clef: Clef;
  pitch?: string;           // "G4"
  accidental?: 'sharp' | 'flat' | 'natural' | null;
  hand: Hand;
}

interface Attempt {
  id: number;
  sessionId: string;
  itemId: string;
  shownAt: number;          // painted-on-screen timestamp
  firstPressAt: number;     // first MIDI note-on after shownAt
  playedNotes: number[];    // MIDI numbers
  correct: boolean;
  tries: number;            // presses before the right one
  timeSignature?: string;   // "4/4", "3/4"...
  timingErrorMs?: number;   // rhythm: early (-) / late (+) vs the beat
}

interface Session {
  id: string;
  startedAt: number;
  endedAt?: number;
  level: string;
}

interface ItemStrength {    // derived, can be cached
  itemId: string;
  strength: number;         // 0..1
  nextDueAt: number;
  medianResponseMs: number;
  accuracy: number;
}
```

IndexedDB tables: `attempts`, `sessions`, `itemStrength` (cache), `settings`.
Index `attempts` by `itemId` and `shownAt`.

---

## 6. Data flow for one exercise

1. `engine` picks the next item(s) and builds an exercise.
2. `notation` renders it and reports the paint timestamp (`shownAt`).
3. `midi` emits a note-on with its timestamp.
4. `engine` validates the played notes against the target.
5. The UI highlights the note (correct / wrong).
6. An `Attempt` is saved through `storage`.
7. `engine` updates `ItemStrength` and schedules the next item.
8. The stats screen reads aggregates from `storage`.

---

## 7. Two input measurements (important for the stats)

- **Reading time:** `firstPressAt − shownAt` (how fast you find the note).
- **First-try accuracy:** correct on the first press or not.

Fast but wrong = reading problem. Slow but right = retrieval problem. Keep both, per note, per clef, per staff position.

---

## 8. Folder structure

```
solfa/
├─ src/
│  ├─ midi/
│  ├─ notation/
│  ├─ engine/
│  │  ├─ items.ts
│  │  ├─ strength.ts
│  │  ├─ scheduler.ts
│  │  ├─ session.ts
│  │  ├─ curriculum.ts
│  │  ├─ validators.ts
│  │  └─ simulator.ts
│  ├─ storage/
│  │  ├─ db.ts
│  │  ├─ repositories.ts
│  │  └─ backup.ts
│  ├─ ui/
│  │  ├─ screens/
│  │  └─ components/
│  ├─ state/
│  └─ main.tsx
├─ tests/
├─ index.html
├─ vite.config.ts
└─ package.json
```

---

## 9. How the learning adapts to your performance

Yes, adaptation is the core of the engine. It works at three levels: per item (what to show), per session (how hard today is), and per level (when new material unlocks). All of it is computed in `engine/` from the attempt history stored in IndexedDB.

### 9.1 Signals collected per attempt

| Signal | How it is measured | What it tells us |
|---|---|---|
| First-try accuracy | Correct on the first press or not | Do you know the note |
| Reading time | `firstPressAt − shownAt` | How automatic the reading is |
| Tries | Number of presses before the right one | How lost you were |
| Error type | Distance between the played note and the target (see 9.5) | Why you were wrong |
| Timing error (rhythm) | ms early/late vs the beat | Rushing or dragging |
| Recency | Time since the item was last seen | Forgetting |

### 9.2 Item strength (what you know, and how well)

Each item (note + clef + accidental, later chord, arpeggio, rhythm pattern) gets a strength between 0 and 1, recomputed after each attempt, from the last N attempts (e.g. 10) with more weight on recent ones:

```
accuracy  = weighted share of first-try correct answers
baseline  = your own median reading time on items you already master
speed     = clamp(baseline / medianRecentTime(item), 0, 1)
raw       = accuracy * (0.6 + 0.4 * speed)
strength  = raw * decay(timeSinceLastSeen)     // forgetting curve
```

Key idea: **speed is judged against your own baseline, not a fixed number**. As you get faster overall, the bar rises with you. A correct but slow answer counts as partial knowledge, not as mastery.

### 9.3 Scheduling (when an item comes back)

Spaced repetition on each item, Leitner/SM-2 style:

- Correct and fast: the interval multiplies (e.g. ×2.0 to ×2.5).
- Correct but slow: the interval grows slightly (×1.2).
- Wrong: the interval resets to a short one (same session, then +1 day), and the item is marked weak.
- Items whose strength stays above the mastery threshold for several reviews are "retired" to occasional maintenance checks.

Each item has a `nextDueAt`. The session generator picks items by urgency: overdue and weak first.

### 9.4 Session composition and in-session adaptation

A 10 to 15 minute session is built as:

| Part | Share | Content |
|---|---|---|
| Warm-up | ~15% | Easy, known items, to start fast and calm |
| Weak review | ~50% | Items that are due or have low strength |
| New material | ~25% | Items from the next unlock step |
| Stretch | ~10% | One slightly harder item (e.g. a ledger line, a new accidental) |

The mix changes during the session:

- **Struggling** (e.g. 3 errors in the last 5 attempts): drop the stretch/new items, insert easy ones, and repeat the problem item a few exercises later.
- **Cruising** (e.g. 8 fast correct answers in a row): bring a new or harder item forward, or reduce repetition.
- **Fatigue:** if accuracy and speed drop sharply late in a session, suggest stopping instead of grinding.

### 9.5 Diagnosing error types (targeted practice)

Because the played MIDI note is known, errors can be classified, and the engine can pick drills that attack the cause:

| Error pattern | Likely cause | Targeted response |
|---|---|---|
| Off by one step (neighbor note) | Counting lines/spaces imprecisely | More anchor-based and neighbor exercises around that note |
| Off by an octave | Clef or ledger-line confusion | Octave-focused drills, clef comparison |
| Right letter, missing or extra black key | Accidental ignored or misapplied | Accidental trap exercises (the "lasts the whole measure" rule) |
| Right pitch in the wrong clef context | Clef confusion | Alternating treble/bass |
| Fast but wrong | Guessing / reading shortcut | Slow it down, require accuracy before speed |
| Slow but right | Retrieval problem | More repetitions at short intervals |
| Rhythm consistently early/late | Rushing or dragging | Metronome drills on a single repeated note |

### 9.6 Unlocking new material

Levels are data with unlock conditions based on the items of the current level, for example:

- at least 80% of the level's items have strength above 0.75, and
- overall first-try accuracy of at least 90% over the last 50 attempts, and
- median reading time under your personal target.

Until then, new items only appear as the small "new material" share of each session. The engine can also ask you to confirm a level change (and let you replay an earlier level at any time).

### 9.7 Cold start and noise

- With fewer than N attempts (e.g. 5) on an item, treat its strength as uncertain and keep showing it more often.
- Ignore outliers in reading time (a phone call, a pause longer than ~10 s): record the attempt as "interrupted", exclude it from speed stats.
- Do not punish one slip: a single wrong answer lowers strength but does not erase a long good history.

### 9.8 Transparency

The stats screen shows why the engine chose what it did: "G4 treble: reviewed because 3 of the last 5 answers were slow", "Level 3 unlocks at 80% mastery, you are at 62%". All thresholds and weights live in one configuration object so they can be tuned.

### 9.9 Default parameters (all configurable)

| Parameter | Default |
|---|---|
| Attempt window per item | last 10 |
| Mastery strength threshold | 0.75 |
| Interval multiplier (fast / slow correct) | ×2.2 / ×1.2 |
| Reset interval after an error | same session, then 1 day |
| Session mix (warm-up / weak / new / stretch) | 15 / 50 / 25 / 10 % |
| Struggle trigger | 3 errors in last 5 |
| Cruise trigger | 8 fast correct in a row |
| Interrupted-attempt cutoff | 10 s |
| Minimum attempts before trusting a strength | 5 |

These are starting guesses. The simulator in `engine/` should be used to check they behave sensibly before trusting them, and then they should be adjusted with real use.

---

## 10. Build order (6 stages) and prompts

Each stage depends only on the stages before it. Paste the shared context block at the top of every prompt so it works in a fresh conversation. When pasting a prompt, also add the current state of your code (file tree or the relevant files) so the model builds on what exists.

### Shared context (paste before each prompt)

```
Project: Solfa, a desktop web app to learn reading piano sheet music. I'm a beginner at reading scores, so it's a personal learning tool: sober and professional (not Duolingo-style, no cartoonish gamification).
Stack: Vite + React + TypeScript, Web MIDI API (Chrome), VexFlow for notation, Web Audio/Tone.js for sound, IndexedDB via Dexie for local storage. No backend. Possibly wrapped with Tauri later.
Input: a MIDI keyboard with no velocity sensitivity. No dynamics learning.
Architecture: midi/ (input), notation/ (VexFlow wrapper), engine/ (pure TypeScript logic, no React or browser dependencies, unit-testable), storage/ (IndexedDB), and React components as glue.
```

### 1. Project setup and MIDI input

```
Set up the Solfa project (Vite + React + TS, folder structure as described). Build the midi/ module: request Web MIDI access, list and select input devices, handle connect/disconnect, and emit typed note-on/note-off events with the MIDI note number, the note name (with enharmonic handling), and the high-resolution event timestamp. Build a simple debug screen that shows the notes I play in real time, a keyboard visualization, and a latency check. Handle the cases where Web MIDI is unavailable or permission is denied. Include tests for the note-number-to-name conversion.
```

### 2. Notation rendering and exercise model

```
Build the notation/ module with VexFlow. Define the data model for an exercise: clef, key signature, time signature, measures, notes (pitch, accidental, duration, hand), and chords. Render a single staff (treble or bass) and a grand staff, with accidentals, ledger lines, time signatures, and highlighting of the current note (correct = subtle green, wrong = subtle red). Provide a clean API: renderExercise(exercise, options) and highlightNote(index, state). The design should be minimal and professional. Record the timestamp at which each note is actually painted on screen (requestAnimationFrame) so response times can be measured accurately later.
```

### 3. Storage and statistics

```
Build the storage/ module with Dexie. Define the schema for attempts (exercise id, target note/pitch, clef, accidental, hand, shown-at timestamp, first-press timestamp, played note, correct or not, number of tries, session id) and for sessions. Add queries: median response time per note over time, accuracy per note, a heatmap dataset of the staff (average response time per position), the list of "mastered" notes, and weekly progress. Then build a Stats screen: heatmap on a staff, a median-response-time curve over weeks, slowest notes, and a short session summary. Include tests with seeded fake data.
```

### 4. Adaptive engine

```
Build the engine/ module as pure TypeScript. Each "item" (note + clef + accidental, later chord or rhythm pattern) has a strength computed from my attempt history (accuracy, response time relative to my own baseline, recency). Implement spaced-repetition scheduling: weak items return sooner, strong items fade out. Implement a session generator that mixes mostly weak-item review, a few new items, and one slightly harder stretch item, plus a warm-up of known items. Add rules for when new material unlocks (e.g. 90% accuracy and median under a threshold). Make all parameters configurable. Write a simulator that plays fake attempts and unit tests that verify the scheduling behaves sensibly.
```

Note: for this stage, also give the model section 9 of this document (How the learning adapts to your performance). It contains the detailed design: strength formula, scheduling, in-session adaptation, error-type diagnosis, unlock rules, and default parameters.

### 5. Curriculum: notes, accidentals, rhythm, two hands

```
On top of the engine, build the curriculum as data (a list of levels with unlock conditions): (a) a 5-note hand position, anchor notes first (middle C, treble G, bass F), then neighbors; (b) the full staff and ledger lines, including an interval-reading mode (step, skip, third, fifth); (c) sharps, flats, and naturals, with the "accidental lasts the whole measure" rule and trap exercises, then key signatures through the circle of fifths; (d) rhythm as a separate track: quarter/half/eighth/rests, time signatures 4/4, 3/4, 6/8, metronome with a visual beat counter, timing error in ms (rushing vs dragging), first on a single repeated note, then combined with pitch; (e) hands separately with their own stats, then both hands together with very simple material, a read-ahead mode that shows the next measure early, and optional fingering hints. Build the lesson flow and session screens, with short sessions of 10 to 15 minutes.
```

### 6. Chords, arpeggios, and real music

```
Extend the exercise model and the engine to polyphony: recognize chords by their shape on the staff (stacked thirds), then triads in root position, inversions, and seventh chords. Validate chords played on the MIDI keyboard (all notes within a time window, order irrelevant) and arpeggios (notes in sequence, in the right order). Add chord and arpeggio items to the adaptive engine and the curriculum, with their own stats. Then add MusicXML import (OpenSheetMusicDisplay or a custom parser) so I can practice short real pieces from public-domain sources using the same note-by-note feedback and stats. Finish with polish: settings, data export/import (JSON backup of IndexedDB), and an optional Tauri packaging guide.
```

### Notes on using the prompts

- Stage 4 can be started right after stage 3.
- Stage 5 can be done in pieces (letters a to e) as separate prompts if it gets too big.

---

## 11. Risks and decisions to keep in mind

| Risk | Mitigation |
|---|---|
| Web MIDI is not supported in Safari (and limited in Firefox) | Use Chrome/Edge; Tauri later makes this less of a concern |
| Timing noise from rendering | Use MIDI event timestamps + paint timestamps, not handler time |
| Data loss if browser storage is cleared | JSON export/import early; optional SQLite with Tauri |
| Polyphony (chords, both hands) | Rely on MIDI input, not microphone pitch detection |
| Engine becoming tangled with the UI | Keep `engine/` pure TS with tests and a simulator |
| Overbuilding | No backend, no auth, no sync until there is a real need |

**Microphone input** is optional and should be a fallback only (single notes, acoustic piano). It cannot reliably handle chords or two hands, which is why MIDI is the primary input.
