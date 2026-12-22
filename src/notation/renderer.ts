/**
 * VexFlow rendering of an Exercise into an SVG, plus the highlight and paint-timestamp API.
 *
 * Highlighting never redraws: every playable event gets a translucent "halo" rectangle behind it at
 * render time (hidden), and a state change only toggles that halo and the colour of the note's own SVG
 * group. This keeps highlightNote() instant, which matters because it runs right after a key press.
 */

import {
  Accidental,
  Annotation,
  AnnotationVerticalJustify,
  Barline,
  BarlineType,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Voice,
} from 'vexflow/bravura'
import {
  assertValidExercise,
  flattenExercise,
  formatTimeSignature,
  measureTicks,
  splitIntoVoices,
} from './exercise.ts'
import {
  LINE_SPACING,
  breakIntoSystems,
  layoutSystemVertical,
  staffExtents,
} from './layout.ts'
import { browserScheduler, PaintTracker } from './paint.ts'
import { resolveTheme } from './theme.ts'
import type {
  AccidentalSign,
  Clef,
  Exercise,
  ExerciseEvent,
  HighlightOptions,
  HighlightState,
  NotationTheme,
  PlayableEvent,
  RenderedExercise,
  RenderOptions,
} from './types.ts'

const DEFAULT_WIDTH = 720
const MIN_WIDTH = 240
const MARGIN_X = 12
/** Extra room on the left of a grand staff for the brace. */
const BRACE_ROOM = 16
const MARGIN_Y = 8
const SYSTEM_GAP = 14
/** Horizontal room per quarter note when the measure is not crowded. */
const PX_PER_QUARTER = 46
/** Breathing room added to the minimum width VexFlow asks for. */
const NOTE_AREA_PADDING = 28
const SVG_NS = 'http://www.w3.org/2000/svg'

const ACCIDENTAL_CODE: Readonly<Record<AccidentalSign, string>> = {
  sharp: '#',
  flat: 'b',
  natural: 'n',
  'double-sharp': '##',
  'double-flat': 'bb',
}

/** Where VexFlow centres a rest on each clef. */
const REST_KEY: Readonly<Record<Clef, string>> = { treble: 'b/4', bass: 'd/3' }

/** One drawn playable event: what we need to colour it later. */
interface DrawnEvent {
  group: SVGElement
  halo: SVGRectElement
  /** Notehead groups sorted from the lowest tone to the highest. */
  heads: SVGElement[]
  state: HighlightState
  toneStates: HighlightState[] | null
}

function toVexKey(letter: string, octave: number): string {
  return `${letter.toLowerCase()}/${octave}`
}

function durationCode(event: ExerciseEvent): string {
  return `${event.duration}${'d'.repeat(event.dots ?? 0)}${event.kind === 'rest' ? 'r' : ''}`
}

function timeSpec(exercise: Exercise): string {
  const { symbol } = exercise.timeSignature
  if (symbol === 'common') return 'C'
  if (symbol === 'cut') return 'C|'
  return formatTimeSignature(exercise.timeSignature)
}

export function renderExercise(exercise: Exercise, options: RenderOptions): RenderedExercise {
  assertValidExercise(exercise)

  const theme = resolveTheme(options.theme)
  const scheduler = options.scheduler ?? browserScheduler
  const { container } = options
  const scale = options.scale ?? 1
  const width = Math.max(MIN_WIDTH, options.width ?? (container.clientWidth || DEFAULT_WIDTH))

  const events = flattenExercise(exercise)
  const grand = exercise.clef === 'grand'
  const staffCount = grand ? 2 : 1
  const { beats, beatValue } = exercise.timeSignature
  const quarterCount = measureTicks(exercise.timeSignature) / 16
  const eventAt = new Map<string, PlayableEvent>()
  for (const event of events) eventAt.set(`${event.measure}:${event.staffIndex}:${event.position}`, event)

  // ---- 1. Build every note and voice (no positions yet) and measure how wide each measure wants to be.
  interface StaffBuild {
    clef: Clef
    notes: StaveNote[]
    /** Augmentation dots of each note, same order as `notes`. */
    dots: number[]
    voice: Voice
    beams: Beam[]
  }
  interface MeasureBuild {
    staves: StaffBuild[]
    formatter: Formatter
    noteAreaWidth: number
  }

  const beamGroups = Beam.getDefaultBeamGroups(formatTimeSignature(exercise.timeSignature))

  const builds: MeasureBuild[] = exercise.measures.map((measure, measureIndex) => {
    const staves: StaffBuild[] = splitIntoVoices(exercise, measure).map((voiceInfo) => {
      const { clef } = voiceInfo
      const silent = voiceInfo.events.length === 0

      const notes: StaveNote[] = silent
        ? [new StaveNote({ keys: [REST_KEY[clef]], duration: 'wr', clef, alignCenter: true })]
        : voiceInfo.events.map((event, position) => {
            if (event.kind === 'rest') {
              return new StaveNote({ keys: [REST_KEY[clef]], duration: durationCode(event), clef })
            }
            const playable = eventAt.get(`${measureIndex}:${voiceInfo.staffIndex}:${position}`)
            if (!playable) throw new Error(`Internal error: no playable event for measure ${measureIndex + 1}, event ${position + 1}`)
            const staveNote = new StaveNote({
              keys: playable.tones.map((tone) => toVexKey(tone.letter, tone.octave)),
              duration: durationCode(event),
              clef,
              autoStem: true,
            })
            playable.tones.forEach((tone, toneIndex) => {
              if (tone.accidental !== null) {
                staveNote.addModifier(new Accidental(ACCIDENTAL_CODE[tone.accidental]), toneIndex)
              }
            })
            if (event.kind === 'note' && event.finger !== undefined) {
              const hint = new Annotation(String(event.finger))
              const below = exercise.clef === 'grand' ? voiceInfo.hand === 'left' : clef === 'bass'
              hint.setVerticalJustification(below ? AnnotationVerticalJustify.BOTTOM : AnnotationVerticalJustify.TOP)
              staveNote.addModifier(hint, 0)
            }
            return staveNote
          })

      if (!silent) {
        const dotted = notes.filter((_, i) => (voiceInfo.events[i].dots ?? 0) > 0)
        Dot.buildAndAttach(dotted, { all: true })
      }

      const voice = new Voice({ numBeats: beats, beatValue })
      voice.setMode(silent ? Voice.Mode.SOFT : Voice.Mode.STRICT)
      voice.addTickables(notes)

      const beams = silent ? [] : Beam.generateBeams(notes, { groups: beamGroups })
      const dots = silent ? [0] : voiceInfo.events.map((event) => event.dots ?? 0)
      return { clef, notes, dots, voice, beams }
    })

    // Join each staff's voices separately (accidentals must not interact across staves), then let the
    // formatter align both staves on the same time grid.
    const formatter = new Formatter()
    for (const staff of staves) formatter.joinVoices([staff.voice])
    const allVoices = staves.map((staff) => staff.voice)
    const minWidth = formatter.preCalculateMinTotalWidth(allVoices)
    const noteAreaWidth = Math.max(minWidth + NOTE_AREA_PADDING, quarterCount * PX_PER_QUARTER)
    return { staves, formatter, noteAreaWidth }
  })

  // ---- 2. Break measures into lines and stack the staves vertically.
  const probe = (clef: Clef, key: string, time?: string): number => {
    const stave = new Stave(0, 0, 400)
    stave.addClef(clef)
    if (key !== '') stave.addKeySignature(key)
    if (time) stave.addTimeSignature(time)
    return stave.getNoteStartX()
  }
  const probeClef: Clef = grand ? 'treble' : (exercise.clef as Clef)
  const bareStart = new Stave(0, 0, 400).getNoteStartX()
  const withClefAndKey = probe(probeClef, exercise.keySignature)
  const withTime = options.hideTimeSignature ? withClefAndKey : probe(probeClef, exercise.keySignature, timeSpec(exercise))

  const leftMargin = MARGIN_X + (grand ? BRACE_ROOM : 0)
  const available = width - leftMargin - MARGIN_X
  const systems = breakIntoSystems(
    builds.map((build) => build.noteAreaWidth + bareStart),
    {
      available,
      measuresPerSystem: options.measuresPerSystem,
      lineStartWidth: withClefAndKey - bareStart,
      timeSignatureWidth: withTime - withClefAndKey,
    },
  )

  const extents = staffExtents(events, staffCount)
  let cursorY = MARGIN_Y
  const verticals = systems.map((system) => {
    const layout = layoutSystemVertical(cursorY, extents)
    cursorY += layout.height + SYSTEM_GAP
    return { system, layout }
  })
  const height = Math.ceil(cursorY - SYSTEM_GAP + MARGIN_Y)

  // ---- 3. Draw.
  container.replaceChildren()
  // VexFlow's resize() pins the container to the unscaled width, which clips or misaligns a scaled drawing.
  const containerWidth = container.style?.width ?? ''
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG)
  renderer.resize(width, height)
  if (container.style) container.style.width = containerWidth
  const context = renderer.getContext()
  const svg = container.querySelector('svg')
  if (!svg) throw new Error('VexFlow did not create an SVG element')

  const ledgerStyle = { strokeStyle: theme.staff, lineWidth: 1.4 }
  const drawn = new Map<number, DrawnEvent>()
  const haloLayer = document.createElementNS(SVG_NS, 'g')
  haloLayer.setAttribute('class', 'sf-halos')

  const lastMeasure = options.continues ? -1 : exercise.measures.length - 1

  verticals.forEach(({ system, layout }) => {
    let x = leftMargin
    system.measures.forEach((measureIndex, k) => {
      const first = k === 0
      const build = builds[measureIndex]
      const modifiersWidth =
        (first ? withClefAndKey - bareStart : 0) + (measureIndex === 0 ? withTime - withClefAndKey : 0)
      const staveWidth = system.widths[k] + modifiersWidth

      const staves = build.staves.map((staffBuild, staffIndex) => {
        const topLineY = layout.staves[staffIndex].topLineY
        // VexFlow's own box starts 4 spaces above the top line.
        const stave = new Stave(x, topLineY - 4 * LINE_SPACING, staveWidth)
        if (first) {
          stave.addClef(staffBuild.clef)
          stave.addKeySignature(exercise.keySignature)
        }
        if (measureIndex === 0 && !options.hideTimeSignature) stave.addTimeSignature(timeSpec(exercise))
        if (measureIndex === lastMeasure) stave.setEndBarType(BarlineType.END)
        stave.setStyle({ strokeStyle: theme.staff, fillStyle: theme.staff, lineWidth: 1 })
        stave.setDefaultLedgerLineStyle(ledgerStyle)
        for (const modifier of stave.getModifiers()) {
          if (modifier instanceof Barline) modifier.setStyle({ strokeStyle: theme.staff, fillStyle: theme.staff })
        }
        stave.setContext(context).draw()
        return stave
      })

      // Format both staves together so simultaneous notes line up, then draw each voice on its stave.
      const noteWidth = Math.max(40, (staves[0].getNoteEndX() - staves[0].getNoteStartX()) - 18)
      build.formatter.format(
        build.staves.map((s) => s.voice),
        noteWidth,
      )
      build.staves.forEach((staffBuild, staffIndex) => {
        for (const staveNote of staffBuild.notes) staveNote.setLedgerLineStyle(ledgerStyle)
        staffBuild.voice.draw(context, staves[staffIndex])
        for (const beam of staffBuild.beams) beam.setContext(context).draw()
      })

      // Connectors for a grand staff: brace + left line on each line, barline after each measure.
      if (grand) {
        const connectorStyle = { strokeStyle: theme.staff, fillStyle: theme.staff }
        const link = (type: 'brace' | 'singleLeft' | 'singleRight' | 'boldDoubleRight') => {
          const connector = new StaveConnector(staves[0], staves[1]).setType(type)
          connector.setStyle(connectorStyle)
          connector.setContext(context).draw()
        }
        if (first) {
          link('brace')
          link('singleLeft')
        }
        link(measureIndex === lastMeasure ? 'boldDoubleRight' : 'singleRight')
      }

      // Halos for the playable events of this measure.
      build.staves.forEach((staffBuild, staffIndex) => {
        staffBuild.notes.forEach((staveNote, position) => {
          const playable = eventAt.get(`${measureIndex}:${staffIndex}:${position}`)
          if (!playable) return
          const entry = createDrawnEvent(staveNote, playable, staffBuild.dots[position], haloLayer)
          if (entry) drawn.set(playable.index, entry)
        })
      })

      x += staveWidth
    })
  })

  // Ink for everything that does not set its own colour (clefs, signatures, noteheads, stems).
  svg.setAttribute('fill', theme.ink)
  svg.setAttribute('stroke', theme.ink)
  // Staff lines do not take the stave style in VexFlow 5, so set their colour on the group.
  for (const line of Array.from(svg.querySelectorAll('.vf-stave'))) line.setAttribute('stroke', theme.staff)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'Music notation exercise')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width * scale))
  svg.setAttribute('height', String(height * scale))
  svg.style.width = `${width * scale}px`
  svg.style.height = `${height * scale}px`
  svg.style.display = 'block'
  if (theme.background !== 'transparent') svg.style.background = theme.background
  // Halos go first so they sit behind staff lines and notes.
  svg.insertBefore(haloLayer, svg.firstChild)

  // ---- 4. Paint tracking starts now that the SVG is in the DOM.
  const tracker = new PaintTracker(
    events.map((event) => event.index),
    scheduler,
    options.onPainted,
  )
  let destroyed = false

  function paintEvent(entry: DrawnEvent): void {
    const colors = stateColors(theme)
    resetColor(entry.group)
    if (entry.toneStates === null) {
      const color = colors.ink[entry.state]
      if (color !== null) setGroupColor(entry.group, color)
    } else {
      entry.toneStates.forEach((toneState, i) => {
        const color = colors.ink[toneState]
        if (color !== null && entry.heads[i]) setHeadColor(entry.heads[i], color)
      })
    }
    const halo = colors.halo[entry.state]
    entry.halo.setAttribute('opacity', halo === null ? '0' : '1')
    if (halo !== null) entry.halo.setAttribute('fill', halo)
  }

  return {
    exercise,
    events,
    highlightNote(index: number, state: HighlightState, highlightOptions?: HighlightOptions): void {
      const entry = drawn.get(index)
      if (!entry) throw new RangeError(`No playable event with index ${index} (0 to ${events.length - 1})`)
      if (destroyed) return
      const { toneIndex } = highlightOptions ?? {}
      if (toneIndex === undefined) {
        entry.state = state
        entry.toneStates = null
      } else {
        if (toneIndex < 0 || toneIndex >= entry.heads.length) {
          throw new RangeError(`Event ${index} has ${entry.heads.length} tone(s), no tone ${toneIndex}`)
        }
        entry.toneStates ??= entry.heads.map(() => 'none' as HighlightState)
        entry.toneStates[toneIndex] = state
        entry.state = state === 'none' && entry.toneStates.every((s) => s === 'none') ? 'none' : state
        if (entry.state === 'none') entry.toneStates = null
      }
      paintEvent(entry)
    },
    clearHighlights(): void {
      if (destroyed) return
      for (const entry of drawn.values()) {
        entry.state = 'none'
        entry.toneStates = null
        paintEvent(entry)
      }
    },
    getPaintTimestamp: (index) => tracker.get(index),
    whenPainted: () => tracker.whenPainted(),
    destroy(): void {
      if (destroyed) return
      destroyed = true
      tracker.cancel()
      svg.remove()
    },
  }
}

// ---------------------------------------------------------------------------------------------
// SVG helpers
// ---------------------------------------------------------------------------------------------

function stateColors(theme: NotationTheme) {
  return {
    ink: { none: null, current: theme.current, correct: theme.correct, wrong: theme.wrong } as Record<HighlightState, string | null>,
    halo: { none: null, current: theme.haloCurrent, correct: theme.haloCorrect, wrong: theme.haloWrong } as Record<HighlightState, string | null>,
  }
}

function descendants(root: Element): SVGElement[] {
  return Array.from(root.querySelectorAll('*')) as SVGElement[]
}

function resetColor(group: SVGElement): void {
  for (const el of [group, ...descendants(group)]) {
    el.style.removeProperty('fill')
    el.style.removeProperty('stroke')
  }
}

/**
 * Colour a whole note: the group colour is inherited by everything without its own paint attribute
 * (glyphs, stems); elements that carry an explicit stroke or fill (ledger lines) are set one by one.
 */
function setGroupColor(group: SVGElement, color: string): void {
  group.style.fill = color
  group.style.stroke = color
  for (const el of descendants(group)) {
    const stroke = el.getAttribute('stroke')
    if (stroke !== null && stroke !== 'none') el.style.stroke = color
    const fill = el.getAttribute('fill')
    if (fill !== null && fill !== 'none') el.style.fill = color
  }
}

/** Colour a single notehead (and the accidental drawn with it), leaving the stem and the other heads alone. */
function setHeadColor(head: SVGElement, color: string): void {
  head.style.fill = color
}

/** Create the hidden halo for one drawn event and collect the SVG pieces needed to colour it. */
function createDrawnEvent(
  staveNote: StaveNote,
  playable: PlayableEvent,
  dots: number,
  haloLayer: SVGGElement,
): DrawnEvent | null {
  const group = staveNote.getSVGElement()
  if (!group) return null

  const heads = (Array.from(group.querySelectorAll('.vf-notehead')) as SVGElement[]).sort(
    (a, b) => headY(b) - headY(a), // larger y = lower on the page = lower pitch first
  )

  // Horizontal extent: from the leftmost glyph (an accidental sits left of the head) to the head's end,
  // plus room for augmentation dots. Flags and stems are left out on purpose.
  const glyphXs = Array.from(group.querySelectorAll('.vf-notehead text'))
    .map((el) => Number(el.getAttribute('x')))
    .filter((value) => Number.isFinite(value))
  const headBegin = staveNote.getNoteHeadBeginX()
  const headEnd = staveNote.getNoteHeadEndX()
  const left = Math.min(headBegin, ...glyphXs)
  const right = headEnd + (dots > 0 ? 4 + dots * 5 : 0)

  const ys = staveNote.getYs()
  const top = Math.min(...ys) - 1.1 * LINE_SPACING
  const bottom = Math.max(...ys) + 1.1 * LINE_SPACING
  const padX = 7

  const halo = document.createElementNS(SVG_NS, 'rect')
  halo.setAttribute('x', String(left - padX))
  halo.setAttribute('y', String(top))
  halo.setAttribute('width', String(right - left + 2 * padX))
  halo.setAttribute('height', String(bottom - top))
  halo.setAttribute('rx', '7')
  halo.setAttribute('ry', '7')
  halo.setAttribute('stroke', 'none')
  halo.setAttribute('opacity', '0')
  halo.setAttribute('data-index', String(playable.index))
  halo.style.transition = 'opacity 120ms ease-out'
  haloLayer.appendChild(halo)

  return { group, halo, heads, state: 'none', toneStates: null }
}

function headY(head: Element): number {
  const text = head.querySelector('text')
  const y = text ? Number(text.getAttribute('y')) : 0
  return Number.isFinite(y) ? y : 0
}
