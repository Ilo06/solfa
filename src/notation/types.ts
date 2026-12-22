/**
 * Data model of the notation/ module.
 *
 * Everything in this file is plain data (no VexFlow, no DOM) so that engine/ can build
 * exercises and read them back without depending on a browser.
 */

/** A single staff clef. Same type as the `Clef` of the architecture's Item model. */
export type Clef = 'treble' | 'bass'

/** What an exercise is drawn on: one staff, or a piano grand staff (treble + bass). */
export type ExerciseClef = Clef | 'grand'

/**
 * Which hand plays an event. On a grand staff the hand decides the staff:
 * right -> treble (top), left -> bass (bottom). On a single staff it is metadata only.
 */
export type NoteHand = 'left' | 'right'

/** Written accidental sign. `null`/absent = no sign drawn (key signature / earlier accidental applies). */
export type AccidentalSign = 'sharp' | 'flat' | 'natural' | 'double-sharp' | 'double-flat'

export type NoteDuration = 'w' | 'h' | 'q' | '8' | '16'

/** Major keys are written "G", "Bb", minor keys "Em", "F#m" (same spelling VexFlow uses, with an "m"). */
export type KeySignature =
  | 'C' | 'G' | 'D' | 'A' | 'E' | 'B' | 'F#' | 'C#'
  | 'F' | 'Bb' | 'Eb' | 'Ab' | 'Db' | 'Gb' | 'Cb'
  | 'Am' | 'Em' | 'Bm' | 'F#m' | 'C#m' | 'G#m' | 'D#m' | 'A#m'
  | 'Dm' | 'Gm' | 'Cm' | 'Fm' | 'Bbm' | 'Ebm' | 'Abm'

export interface TimeSignature {
  beats: number
  beatValue: 2 | 4 | 8 | 16
  /** Draw "C" (common time, 4/4) or cut time (2/2) instead of the numbers. */
  symbol?: 'common' | 'cut'
}

/**
 * Written pitch + optional written accidental.
 * `pitch` is the *letter and octave only* ("G4", scientific notation, C4 = middle C).
 * The accidental is the sign that is drawn; the sounding pitch is resolved from it, the
 * key signature and earlier accidentals of the measure (see `flattenExercise`).
 */
export interface Tone {
  pitch: string
  accidental?: AccidentalSign | null
}

interface EventBase {
  duration: NoteDuration
  /** 0 (default), 1 or 2 augmentation dots. */
  dots?: 0 | 1 | 2
  /** Required on a grand staff; optional on a single staff (defaults to right for treble, left for bass). */
  hand?: NoteHand
}

export interface NoteEvent extends EventBase, Tone {
  kind: 'note'
  /** Fingering hint, 1 (thumb) to 5, drawn above the right hand and below the left. */
  finger?: number
}

/** Several tones sounding together. Order in `notes` does not matter. */
export interface ChordEvent extends EventBase {
  kind: 'chord'
  notes: readonly Tone[]
}

export interface RestEvent extends EventBase {
  kind: 'rest'
}

export type ExerciseEvent = NoteEvent | ChordEvent | RestEvent

/**
 * One measure. Every hand's events must fill the measure exactly.
 * Single staff: one voice, events in time order.
 * Grand staff: the right-hand events go on the treble staff, the left-hand ones on the bass staff,
 * each hand listed in time order.
 */
export interface Measure {
  events: readonly ExerciseEvent[]
}

export interface Exercise {
  /** Stable id, e.g. "note:treble:G4:natural" or a generated id. */
  id: string
  clef: ExerciseClef
  keySignature: KeySignature
  timeSignature: TimeSignature
  measures: readonly Measure[]
}

// ---------------------------------------------------------------------------------------------
// Resolved (flattened) view of an exercise: what engine/ and the highlight API work with.
// ---------------------------------------------------------------------------------------------

export interface ResolvedTone {
  /** Written pitch, e.g. "F4". */
  pitch: string
  letter: string
  octave: number
  /** Written accidental sign (what is drawn), or null. */
  accidental: AccidentalSign | null
  /** Sounding MIDI number after key signature and measure accidentals. */
  midi: number
  /** Diatonic steps above the staff's bottom line (0 = bottom line, 8 = top line). */
  staffStep: number
}

/**
 * A playable event (note or chord) with its index in the exercise.
 * `index` is the number `highlightNote` takes. Rests are not indexed.
 *
 * Ordering: by measure, then by start time, then right hand before left hand
 * (so simultaneous notes of two hands have consecutive indices).
 */
export interface PlayableEvent {
  index: number
  kind: 'note' | 'chord'
  measure: number
  /** Index of the event inside its hand's voice for this measure (rests included). */
  position: number
  /** Start time inside the measure, in 1/64 of a whole note. */
  startTicks: number
  durationTicks: number
  hand: NoteHand
  clef: Clef
  /** 0 = top staff. Always 0 on a single staff. */
  staffIndex: number
  /** Tones sorted from lowest to highest. A note has exactly one. */
  tones: readonly ResolvedTone[]
  /** Sounding MIDI numbers, lowest first. Compare with what the keyboard sent. */
  midi: readonly number[]
}

// ---------------------------------------------------------------------------------------------
// Rendering API
// ---------------------------------------------------------------------------------------------

export type HighlightState = 'none' | 'current' | 'correct' | 'wrong'

export interface HighlightOptions {
  /**
   * Chords only: colour just one tone (0 = lowest) instead of the whole chord.
   * The halo behind the chord is still drawn for the whole chord.
   */
  toneIndex?: number
}

export interface NotationTheme {
  /** Background of the drawing surface. Use 'transparent' to inherit the page's. */
  background: string
  /** Noteheads, stems, clefs, signatures. */
  ink: string
  /** Staff lines, ledger lines, barlines, brace. */
  staff: string
  current: string
  correct: string
  wrong: string
  /** Halo behind a highlighted note, per state (translucent). */
  haloCurrent: string
  haloCorrect: string
  haloWrong: string
}

export interface RenderOptions {
  /** Element the SVG is drawn into. Its previous content is replaced. */
  container: HTMLElement
  /** Logical width in px. Defaults to the container's width, or 720 if it has none yet. */
  width?: number
  /** Zoom factor applied to the whole drawing. Default 1. */
  scale?: number
  /** More measures follow: close the last one with a plain bar line, not the final one. */
  continues?: boolean
  /** Leave out the time signature (single-note reading drills). */
  hideTimeSignature?: boolean
  /** Force a number of measures per line instead of filling the width. */
  measuresPerSystem?: number
  /** Override part of the bright default theme. */
  theme?: Partial<NotationTheme>
  /** Called once, when every note has been painted. Same data as `whenPainted()`. */
  onPainted?: (timestamps: readonly NotePaintTimestamp[]) => void
  /** Timing hooks, replaceable in tests. */
  scheduler?: FrameScheduler
}

/**
 * When a note reached the screen. All values are in ms on the `performance.now()` clock,
 * which is also the clock of Web MIDI event timestamps, so they can be subtracted directly.
 */
export interface NotePaintTimestamp {
  index: number
  /** The SVG was in the DOM (synchronous end of renderExercise). The note was NOT visible yet. */
  renderedAt: number
  /** Start time of the first animation frame after the render (the rAF callback argument). */
  frameStart: number
  /**
   * First task after that frame was committed, i.e. the best estimate of "the pixels are on screen".
   * Use this as `Attempt.shownAt`. Real photons are still up to one display refresh later;
   * that offset is constant, so it cancels out against the user's own baseline.
   */
  paintedAt: number
}

/** Hooks around the browser frame loop. The default implementation uses requestAnimationFrame. */
export interface FrameScheduler {
  now(): number
  requestFrame(callback: (frameStart: number) => void): number
  cancelFrame(handle: number): void
  /** Run `callback` in a task queued from inside a frame, i.e. right after that frame is committed. */
  afterFrame(callback: () => void): () => void
  /** Resolves when the music font is usable (never rejects). */
  fontsReady(): Promise<void>
}

export interface RenderedExercise {
  readonly exercise: Exercise
  /** Playable events in index order. */
  readonly events: readonly PlayableEvent[]
  /** Colour one event. Throws RangeError for an unknown index. State 'none' clears it. */
  highlightNote(index: number, state: HighlightState, options?: HighlightOptions): void
  /** Remove every highlight. */
  clearHighlights(): void
  /** Paint timestamp of one event, or undefined until it has been painted. */
  getPaintTimestamp(index: number): NotePaintTimestamp | undefined
  /** Resolves with the timestamps of all events once painted. Rejects if destroyed first. */
  whenPainted(): Promise<readonly NotePaintTimestamp[]>
  /** Cancel pending paint measurement and remove the SVG. Safe to call twice. */
  destroy(): void
}
