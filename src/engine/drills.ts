/**
 * Turns an item id into something to read and play. An item is what gets a strength and a schedule;
 * a drill is one concrete occurrence of it (random for intervals, traps and phrases).
 *
 * Expected pitches come from `flattenExercise`, so key signatures and the "lasts the whole measure"
 * rule are resolved by the same code that draws them.
 */

import { flattenExercise, note } from '../notation/exercise.ts'
import { diatonicIndex, keySignatureAlterations } from '../notation/pitch.ts'
import type {
  Clef,
  Exercise,
  ExerciseClef,
  ExerciseEvent,
  KeySignature,
  Measure,
  NoteHand,
} from '../notation/types.ts'
import type { Accidental } from '../storage/types.ts'
import { parseItemId, pitchAt, shiftPitch } from './items.ts'

export interface StepTone {
  midi: number
  /** Index of the event in `flattenExercise(drill.exercise)`. */
  eventIndex: number
  pitch: string
  clef: Clef
  hand: NoteHand
  accidental: Accidental
}

/** What must be pressed at one moment: one note, or several together. */
export interface Step {
  measure: number
  tones: StepTone[]
}

export interface Drill {
  itemId: string
  prompt: string
  exercise: Exercise
  steps: Step[]
  /** The step whose time and first-try accuracy are recorded for the item. */
  measured: number | 'all'
}

export const INTERVAL_SIZES = { step: 1, third: 2, fifth: 4 } as const
export type IntervalName = keyof typeof INTERVAL_SIZES

export const TRAPS = ['carry', 'barline', 'cancel', 'octave'] as const
export type Trap = (typeof TRAPS)[number]

const FOUR_FOUR = { beats: 4, beatValue: 4 } as const

/** Five-finger positions: right hand thumb on C4, left hand little finger on C3. */
export const POSITION: Record<NoteHand, readonly string[]> = {
  right: ['C4', 'D4', 'E4', 'F4', 'G4'],
  left: ['C3', 'D3', 'E3', 'F3', 'G3'],
}

export function fingerFor(hand: NoteHand, pitch: string): number | undefined {
  const i = POSITION[hand].indexOf(pitch)
  if (i < 0) return undefined
  return hand === 'right' ? i + 1 : 5 - i
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]
const SIGN: Record<Accidental, string> = { sharp: '#', flat: 'b', natural: '' }
const spell = (pitch: string, accidental: Accidental) => `${pitch[0]}${SIGN[accidental]}${pitch.slice(1)}`

function build(
  itemId: string,
  prompt: string,
  clef: ExerciseClef,
  measures: Measure[],
  measured: 'first' | 'last' | 'all',
  keySignature: KeySignature = 'C',
): Drill {
  const exercise: Exercise = { id: itemId, clef, keySignature, timeSignature: FOUR_FOUR, measures }
  const groups = new Map<string, Step>()
  for (const event of flattenExercise(exercise)) {
    const key = `${event.measure}:${event.startTicks}`
    const step = groups.get(key) ?? { measure: event.measure, tones: [] }
    for (const tone of event.tones) {
      step.tones.push({
        midi: tone.midi,
        eventIndex: event.index,
        pitch: tone.pitch,
        clef: event.clef,
        hand: event.hand,
        accidental: tone.accidental === 'sharp' || tone.accidental === 'flat' ? tone.accidental : 'natural',
      })
    }
    groups.set(key, step)
  }
  const steps = [...groups.values()]
  return { itemId, prompt, exercise, steps, measured: measured === 'all' ? 'all' : measured === 'first' ? 0 : steps.length - 1 }
}

export interface DrillOptions {
  random?: () => number
  fingering?: boolean
}

export function buildDrill(itemId: string, { random = Math.random, fingering = false }: DrillOptions = {}): Drill {
  const [kind, a, b, c] = itemId.split(':')

  if (kind === 'note') {
    const item = parseItemId(itemId)
    const finger = fingering ? fingerFor(item.hand, item.pitch) : undefined
    return build(itemId, 'Play this note.', item.clef, [{ events: [note(spell(item.pitch, item.accidental), 'w', { finger })] }], 'first')
  }

  if (kind === 'interval') {
    // interval:<clef>:<name>. The first note is the reference; reading the distance is what is timed.
    const clef = a as Clef
    const size = INTERVAL_SIZES[b as IntervalName]
    const [low, high] = clef === 'treble' ? ['C4', 'A5'] : ['E2', 'C4']
    const up = random() < 0.5
    const span = diatonicIndex(high) - diatonicIndex(low) - size
    const bottom = diatonicIndex(low) + Math.floor(random() * (span + 1))
    const [from, to] = up ? [bottom, bottom + size] : [bottom + size, bottom]
    const events = [note(pitchAt(from), 'h'), note(pitchAt(to), 'h')]
    return build(itemId, 'Play both. Read the second as a distance from the first.', clef, [{ events }], 'last')
  }

  if (kind === 'key') {
    // key:<signature>:<clef>:<pitch>
    const clef = b as Clef
    return build(itemId, `Key of ${a}. Mind the key signature.`, clef, [{ events: [note(c, 'w')] }], 'first', a as KeySignature)
  }

  if (kind === 'trap') return trapDrill(itemId, a as Trap, b as Clef, random)

  if (kind === 'hands') return handsDrill(itemId, a as 'right' | 'left' | 'both', b, random, fingering)

  throw new Error(`Unknown item id "${itemId}"`)
}

/** Each trap ends on the note that the rule decides. */
function trapDrill(itemId: string, trap: Trap, clef: Clef, random: () => number): Drill {
  const flat = random() < 0.5
  const letter = pick(flat ? ['B', 'E', 'A'] : ['F', 'C', 'G'], random)
  const octave = clef === 'treble' ? 4 : 3
  const pitch = `${letter}${octave}`
  const altered = note(`${letter}${flat ? 'b' : '#'}${octave}`, 'h')
  const other = shiftPitch(pitch, pitch === 'C4' || pitch === 'C3' ? 1 : -1)
  const measures: Measure[] =
    trap === 'carry'
      ? [{ events: [{ ...altered, duration: 'q' }, note(other, 'q'), note(pitch, 'h')] }]
      : trap === 'barline'
        ? [{ events: [altered, note(other, 'h')] }, { events: [note(pitch, 'w')] }]
        : trap === 'cancel'
          ? [{ events: [altered, note(`${letter}♮${octave}`, 'h')] }]
          : [{ events: [altered, note(`${letter}${octave + 1}`, 'h')] }]
  return build(itemId, 'Play every note. An accidental lasts until the bar line.', clef, measures, 'last')
}

export const PHRASE_MEASURES = 4

/** A walk inside the five-finger position: steps only, or steps and skips. */
function walk(hand: NoteHand, count: number, jump: number, random: () => number): string[] {
  const position = POSITION[hand]
  let i = hand === 'right' ? 0 : 4
  return Array.from({ length: count }, () => {
    const current = position[i]
    const moves = [-jump, -1, 1, jump].filter((m) => i + m >= 0 && i + m < position.length)
    i += pick(moves, random)
    return current
  })
}

function handsDrill(itemId: string, hand: 'right' | 'left' | 'both', variant: string, random: () => number, fingering: boolean): Drill {
  const tone = (h: NoteHand, pitch: string, duration: 'w' | 'h' | 'q'): ExerciseEvent =>
    note(pitch, duration, { hand: h, finger: fingering ? fingerFor(h, pitch) : undefined })
  const measures: Measure[] = []

  if (hand !== 'both') {
    const pitches = walk(hand, 4 * PHRASE_MEASURES, variant === 'skips' ? 2 : 1, random)
    for (let m = 0; m < PHRASE_MEASURES; m++) {
      measures.push({ events: pitches.slice(4 * m, 4 * m + 4).map((p) => tone(hand, p, 'q')) })
    }
    const clef = hand === 'right' ? 'treble' : 'bass'
    return build(itemId, `${hand === 'right' ? 'Right' : 'Left'} hand alone.`, clef, measures, 'all')
  }

  if (variant === 'held') {
    // One hand holds a whole note while the other moves; the moving hand alternates.
    for (let m = 0; m < PHRASE_MEASURES; m++) {
      const moving: NoteHand = m % 2 === 0 ? 'right' : 'left'
      const holding: NoteHand = moving === 'right' ? 'left' : 'right'
      measures.push({
        events: [
          tone(holding, pick([POSITION[holding][0], POSITION[holding][4]], random), 'w'),
          ...walk(moving, 4, 1, random).map((p) => tone(moving, p, 'q')),
        ],
      })
    }
  } else {
    const right = walk('right', 2 * PHRASE_MEASURES, 1, random)
    const left = walk('left', 2 * PHRASE_MEASURES, 1, random)
    for (let m = 0; m < PHRASE_MEASURES; m++) {
      measures.push({
        events: [0, 1].flatMap((k) => [tone('right', right[2 * m + k], 'h'), tone('left', left[2 * m + k], 'h')]),
      })
    }
  }
  return build(itemId, 'Both hands. Notes that line up are pressed together.', 'grand', measures, 'all')
}

/** A slice of measures of a drill, for showing one or two at a time. */
export function sliceExercise(exercise: Exercise, from: number, count: number): Exercise {
  return { ...exercise, measures: exercise.measures.slice(from, from + count) }
}

/** Letters a key signature changes, in signature order. */
export function alteredLetters(key: KeySignature): string[] {
  return Object.keys(keySignatureAlterations(key))
}
