# Solfa

A desktop web app for learning to read piano sheet music with a MIDI keyboard.
A note appears on the staff, you play it, and Solfa records how fast and how accurately you read it.

It is a personal learning tool: single user, no account, no server. Everything stays in your browser.

## Requirements

- Node.js (a recent LTS; developed with Node 22)
- Chrome or Edge (Solfa uses the Web MIDI API)
- A MIDI keyboard (velocity sensitivity is not needed)

## Getting started

```bash
npm install
npm run dev
```

Open the URL printed by Vite, plug in your keyboard and allow MIDI access when the browser asks.
MIDI only works on `localhost` or over HTTPS.

## Screens

| Screen | Path | What it does |
|---|---|---|
| Practice | `/` | One random note at a time (treble, bass or both). Wait for the right key, then the next note. |
| Statistics | `/stats` | Reading time on the staff, weekly curve, slowest and mastered notes, last session. |
| Notation | `/notation` | Demo of the staff rendering and highlighting. |
| Keyboard | `/debug` | Choose a MIDI input, see the notes you play, check latency. |

Practice currently uses natural notes only: C4 to A5 in treble, E2 to C4 in bass.
You must play the exact octave. Statistics has a **Show sample data** button to preview it before you have any history.

## How answers are measured

- **Right first time:** the first key pressed was the correct one.
- **Reading time:** from the moment the note is painted to your key press. Only right first answers under 10 s count.
- **Mastered:** at least 5 recent attempts, 90% right over the last 10, and a median time under 2 s.

## Your data

Attempts and sessions are stored in IndexedDB, in the browser you practise with.
Clearing the site's data erases your history, and there is no backup or export yet.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type check and production build |
| `npm run preview` | Serve the production build |
| `npm test` | Run the tests (Vitest) |
| `npm run test:watch` | Tests in watch mode |
| `npm run lint` | ESLint |

## Project structure

```
src/
├─ midi/       Web MIDI input, note names, latency
├─ notation/   VexFlow rendering, highlighting, paint timestamps
├─ engine/     Pure TypeScript practice logic
├─ storage/    Dexie / IndexedDB and statistics queries
├─ state/      React hooks connecting the modules
└─ ui/         Screens and components
tests/
```

Stack: React, TypeScript, Vite, Tailwind CSS, VexFlow, Dexie.
The design and roadmap are described in [`Solfa-Architecture.md`](Solfa-Architecture.md).

## Roadmap

- [x] MIDI input
- [x] Notation rendering
- [x] Storage and statistics
- [ ] Adaptive engine (spaced repetition)
- [ ] Curriculum: accidentals, rhythm, two hands
- [ ] Chords, arpeggios, MusicXML import, data export/import