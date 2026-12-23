# Solfa

A desktop web app for learning to read piano sheet music with a MIDI keyboard.
Music appears on the staff, you play it, and Solfa records how fast and how accurately you read it.
You can also record yourself with a grand piano sound.

It is a personal learning tool: single user, no account, no server. Everything stays in your browser.

## Requirements

- Node.js (a recent LTS; developed with Node 22)
- Chrome or Edge (Solfa uses the Web MIDI API)
- A MIDI keyboard (velocity sensitivity is not needed; a sustain pedal is optional)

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
| Practice | `/` | Guided sessions on five tracks, plus a free note drill. |
| Record | `/record` | Record what you play, listen back and download it as WAV. |
| Statistics | `/stats` | Reading time on the staff, weekly curve, slowest and mastered notes, other tracks, last session. |
| Settings | `/settings` | Choose a MIDI input, see the notes you play, check latency. |
| Notation | `/settings/notation` | Demo of the staff rendering and highlighting. |

Statistics has a **Show sample data** button to preview it before you have any history.

## Practice tracks

| Track | Content |
|---|---|
| Notes | Anchor notes, five-finger positions, full staff and ledger lines. |
| Intervals | Steps, thirds and fifths. |
| Accidentals and keys | Sharps, flats, naturals, then major key signatures. |
| Hands | Short phrases: right hand, left hand, then both. |
| Rhythm | Play or tap a pattern in time after a count-in. Tempo and timing offset are adjustable. |

Each track has its own levels. The next one unlocks when you are accurate and fast enough on the current one.

## Recording

1. Open **Record**, then click anywhere once if the page asks you to turn the sound on.
2. Press **Record**, play, then press **Stop**. A take lasts 10 minutes at most.
3. **Play** it back, **Download WAV**, or **Delete** it.

- The sustain pedal (MIDI control change 64) is captured, so released notes ring until you lift it.
- If your keyboard has its own speakers, untick **Hear the piano while playing** to avoid a doubled sound.
- A take stores the notes and pedal moves, not audio. The WAV is rendered when you download it.
- Leaving the screen while recording stops and saves the take.

## How answers are measured

- **Right first time:** the first key pressed was the correct one.
- **Reading time:** from the moment the note is painted to your key press. Only right first answers count for speed, and very long pauses are ignored.
- **Mastered:** based on at least 5 attempts, combining recent accuracy and speed. It fades if you stop practising.
- **Rhythm:** how far each key press falls from the beat, plus missed, extra and wrong notes.

All thresholds are in [`src/engine/config.ts`](src/engine/config.ts).

## Your data

Attempts, sessions, progress and recordings are stored in IndexedDB, in the browser you practise with.
Clearing the site's data erases them. There is no backup yet; recordings can be saved one by one as WAV.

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
├─ midi/       Web MIDI input, sustain pedal, note names, latency
├─ notation/   VexFlow rendering, highlighting, paint timestamps
├─ engine/     Pure TypeScript practice logic
├─ recording/  Takes and sustain pedal rules
├─ audio/      Grand piano sampler and WAV export
├─ storage/    Dexie / IndexedDB and statistics queries
├─ state/      React hooks connecting the modules
└─ ui/         Screens and components
public/piano/  Piano samples
tests/
```

Stack: React, TypeScript, Vite, Tailwind CSS, VexFlow, Dexie.
The design and roadmap are described in [`Solfa-Architecture.md`](Solfa-Architecture.md).

## Roadmap

- [x] MIDI input
- [x] Notation rendering
- [x] Storage and statistics
- [x] Adaptive engine (spaced repetition)
- [x] Curriculum: accidentals, rhythm, two hands
- [x] Recording with grand piano sound and sustain
- [ ] Chords, arpeggios, MusicXML import, data export/import

## Credits

Piano samples: [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).