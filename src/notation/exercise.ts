/**
 * Exercise helpers: small builders, validation, and `flattenExercise`, which turns an exercise
 * into the indexed list of playable events used by both the renderer and engine/.
 * Pure TypeScript, no VexFlow, no DOM.
 */

import {
  ACCIDENTAL_SEMITONES,
  durationTicks,
  isDuration,
  isKeySignature,
  keySignatureAlterations,
  naturalMidi,
  parsePitch,
  parseTone,
  staffStep,
} from './pitch.ts'
import type {
  AccidentalSign,
  ChordEvent,
  Clef,
  Exercise,
  ExerciseEvent,
  Measure,
  NoteDuration,
  NoteEvent,
  NoteHand,
  PlayableEvent,
  RestEvent,
  ResolvedTone,
  Tone,
  TimeSignature,
} from './types.ts'

// --- builders ----------------------------------------------------------------------------------

export interface EventExtras {
  finger?: number
  dots?: 0 | 1 | 2
  hand?: NoteHand
}

/**
 * `note('F#4', 'q')` draws a sharp sign; `note('F4', 'q')` draws none (the key signature or an earlier
 * accidental of the measure decides the sounding pitch). Use 'F♮4' or 'Fn4' for an explicit natural sign.
 */
export function note(spelled: string, duration: NoteDuration, extras: EventExtras = {}): NoteEvent {
  return { kind: 'note', ...parseTone(spelled), duration, ...extras }
}

export function chord(spelled: readonly (string | Tone)[], duration: NoteDuration, extras: EventExtras = {}): ChordEvent {
  const notes = spelled.map((tone) => (typeof tone === 'string' ? parseTone(tone) : tone))
  return { kind: 'chord', notes, duration, ...extras }
}

export function rest(duration: NoteDuration, extras: EventExtras = {}): RestEvent {
  return { kind: 'rest', duration, ...extras }
}

export function formatTimeSignature(time: TimeSignature): string {
  return `${time.beats}/${time.beatValue}`
}

/** Length of a full measure in 1/64 of a whole note. */
export function measureTicks(time: TimeSignature): number {
  return (time.beats * 64) / time.beatValue
}

// --- validation --------------------------------------------------------------------------------

export interface ExerciseIssue {
  /** 0-based measure index, or null for an exercise-wide problem. */
  measure: number | null
  message: string
}

export class ExerciseValidationError extends Error {
  readonly issues: readonly ExerciseIssue[]

  constructor(issues: readonly ExerciseIssue[]) {
    super(
      `Invalid exercise:\n${issues
        .map((issue) => `- ${issue.measure === null ? '' : `measure ${issue.measure + 1}: `}${issue.message}`)
        .join('\n')}`,
    )
    this.name = 'ExerciseValidationError'
    this.issues = issues
  }
}

/** Default hand of an event on a single staff. */
function defaultHand(clef: Clef): NoteHand {
  return clef === 'treble' ? 'right' : 'left'
}

function eventTones(event: ExerciseEvent): readonly Tone[] {
  if (event.kind === 'note') return [event]
  if (event.kind === 'chord') return event.notes
  return []
}

/**
 * Which voice an event belongs to. On a grand staff the hand picks the staff; on a single staff
 * everything is one voice (keyed 'right' here, the key is internal) and `hand` is only metadata.
 * Never throws: a missing hand on a grand staff is reported by validateExercise.
 */
function voiceKey(exercise: Exercise, event: ExerciseEvent): NoteHand {
  return exercise.clef === 'grand' ? (event.hand ?? 'right') : 'right'
}

export function validateExercise(exercise: Exercise): ExerciseIssue[] {
  const issues: ExerciseIssue[] = []
  const add = (measure: number | null, message: string) => issues.push({ measure, message })

  if (!isKeySignature(exercise.keySignature)) add(null, `unknown key signature "${String(exercise.keySignature)}"`)

  const { beats, beatValue } = exercise.timeSignature
  if (!Number.isInteger(beats) || beats < 1 || ![2, 4, 8, 16].includes(beatValue)) {
    add(null, `unsupported time signature ${beats}/${beatValue}`)
    return issues
  }
  if (exercise.measures.length === 0) {
    add(null, 'an exercise needs at least one measure')
    return issues
  }

  const fullMeasure = measureTicks(exercise.timeSignature)
  const grand = exercise.clef === 'grand'

  exercise.measures.forEach((measure, m) => {
    const totals: Record<NoteHand, number> = { left: 0, right: 0 }
    const used: Record<NoteHand, boolean> = { left: false, right: false }

    if (measure.events.length === 0 && !grand) add(m, 'a single-staff measure needs at least one event')

    measure.events.forEach((event, e) => {
      const where = `event ${e + 1}`
      if (!isDuration(event.duration)) {
        add(m, `${where}: unknown duration "${String(event.duration)}"`)
        return
      }
      if (grand && event.hand === undefined) {
        add(m, `${where}: "hand" is required on a grand staff (right = treble, left = bass)`)
      }
      const hand = voiceKey(exercise, event)
      used[hand] = true
      totals[hand] += durationTicks(event.duration, event.dots ?? 0)

      if (event.kind === 'chord' && event.notes.length < 2) {
        add(m, `${where}: a chord needs at least two notes`)
      }
      const seen = new Set<string>()
      for (const tone of eventTones(event)) {
        try {
          parsePitch(tone.pitch)
          naturalMidi(tone.pitch)
        } catch (error) {
          add(m, `${where}: ${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        if (seen.has(tone.pitch)) add(m, `${where}: pitch ${tone.pitch} appears twice in the same chord`)
        seen.add(tone.pitch)
      }
    })

    // A silent hand on a grand staff is allowed: the renderer draws a whole-measure rest.
    for (const hand of ['right', 'left'] as const) {
      if (used[hand] && totals[hand] !== fullMeasure) {
        const what = grand ? `${hand} hand` : 'measure'
        add(m, `${what} lasts ${totals[hand]}/64 of a whole note but ${beats}/${beatValue} needs ${fullMeasure}/64`)
      }
    }
  })

  return issues
}

export function assertValidExercise(exercise: Exercise): void {
  const issues = validateExercise(exercise)
  if (issues.length > 0) throw new ExerciseValidationError(issues)
}

// --- flattening --------------------------------------------------------------------------------

/** The events of one staff in one measure, in time order. */
export interface StaffVoice {
  staffIndex: number
  hand: NoteHand
  clef: Clef
  /** Empty only for a silent hand on a grand staff (drawn as a whole-measure rest). */
  events: readonly ExerciseEvent[]
}

/** Split a measure into its staff voices: one on a single staff, right (treble) + left (bass) on a grand staff. */
export function splitIntoVoices(exercise: Exercise, measure: Measure): StaffVoice[] {
  if (exercise.clef !== 'grand') {
    return [{ staffIndex: 0, hand: defaultHand(exercise.clef), clef: exercise.clef, events: measure.events }]
  }
  return [
    { staffIndex: 0, hand: 'right', clef: 'treble', events: measure.events.filter((e) => voiceKey(exercise, e) === 'right') },
    { staffIndex: 1, hand: 'left', clef: 'bass', events: measure.events.filter((e) => voiceKey(exercise, e) === 'left') },
  ]
}

/**
 * Resolve an exercise into indexed playable events.
 * Sounding pitch rules: a written accidental wins and is remembered for the rest of the measure
 * (same letter and octave, same staff); otherwise the remembered one applies; otherwise the key signature.
 * Throws ExerciseValidationError if the exercise is invalid.
 */
export function flattenExercise(exercise: Exercise): PlayableEvent[] {
  assertValidExercise(exercise)

  const keyAlterations = keySignatureAlterations(exercise.keySignature)
  const grand = exercise.clef === 'grand'
  const result: PlayableEvent[] = []

  exercise.measures.forEach((measure, measureIndex) => {
    const inMeasure: Omit<PlayableEvent, 'index'>[] = []

    for (const staff of splitIntoVoices(exercise, measure)) {
      // Accidentals written earlier in the measure stay valid for the same letter+octave on this staff.
      const remembered = new Map<string, number>()
      let cursor = 0

      staff.events.forEach((event, position) => {
        const length = durationTicks(event.duration, event.dots ?? 0)
        if (event.kind !== 'rest') {
          const tones = eventTones(event).map((tone) =>
            resolveTone(tone, staff.clef, keyAlterations, remembered),
          )
          tones.sort((a, b) => a.midi - b.midi || a.staffStep - b.staffStep)
          inMeasure.push({
            kind: event.kind,
            measure: measureIndex,
            position,
            startTicks: cursor,
            durationTicks: length,
            hand: grand ? staff.hand : (event.hand ?? staff.hand),
            clef: staff.clef,
            staffIndex: staff.staffIndex,
            tones,
            midi: tones.map((tone) => tone.midi),
          })
        }
        cursor += length
      })
    }

    // Time order first, then right hand before left hand.
    inMeasure.sort((a, b) => a.startTicks - b.startTicks || a.staffIndex - b.staffIndex)
    for (const entry of inMeasure) result.push({ ...entry, index: result.length })
  })

  return result
}

function resolveTone(
  tone: Tone,
  clef: Clef,
  keyAlterations: Readonly<Record<string, number>>,
  remembered: Map<string, number>,
): ResolvedTone {
  const { letter, octave } = parsePitch(tone.pitch)
  const written: AccidentalSign | null = tone.accidental ?? null

  let alteration: number
  if (written !== null) {
    alteration = ACCIDENTAL_SEMITONES[written]
    remembered.set(tone.pitch, alteration)
  } else {
    alteration = remembered.get(tone.pitch) ?? keyAlterations[letter] ?? 0
  }

  return {
    pitch: tone.pitch,
    letter,
    octave,
    accidental: written,
    midi: naturalMidi(tone.pitch) + alteration,
    staffStep: staffStep(tone.pitch, clef),
  }
}
