// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { chord, note, renderExercise, rest } from '../src/notation/index.ts'
import type { Exercise, RenderedExercise } from '../src/notation/index.ts'
import { BRIGHT_THEME } from '../src/notation/theme.ts'
import { FakeScheduler } from './helpers/fake-scheduler.ts'
import { installCanvasStub } from './helpers/canvas-stub.ts'

beforeAll(installCanvasStub)

let container: HTMLDivElement
let scheduler: FakeScheduler

beforeEach(() => {
  document.body.replaceChildren()
  container = document.createElement('div')
  document.body.appendChild(container)
  scheduler = new FakeScheduler()
})

const fourFour = { beats: 4, beatValue: 4 } as const

function draw(exercise: Exercise, width = 720): RenderedExercise {
  return renderExercise(exercise, { container, width, scheduler })
}

const treble: Exercise = {
  id: 'treble',
  clef: 'treble',
  keySignature: 'G',
  timeSignature: fourFour,
  measures: [
    { events: [note('G4', 'q'), note('C6', 'q'), note('F#4', 'q'), rest('q')] },
    { events: [chord(['C4', 'E4', 'G4'], 'w')] },
  ],
}

const grand: Exercise = {
  id: 'grand',
  clef: 'grand',
  keySignature: 'C',
  timeSignature: fourFour,
  measures: [
    {
      events: [
        note('C4', 'h', { hand: 'right' }),
        note('E4', 'h', { hand: 'right' }),
        note('C3', 'w', { hand: 'left' }),
      ],
    },
    { events: [note('G4', 'w', { hand: 'right' })] }, // left hand silent
  ],
}

const groups = (selector: string) => Array.from(container.querySelectorAll<SVGElement>(selector))
const ledgerLines = (group: Element) =>
  Array.from(group.children).filter((el) => el.tagName.toLowerCase() === 'path' && el.hasAttribute('stroke'))

describe('renderExercise: structure', () => {
  it('draws one SVG with a note group per event, rests included', () => {
    const r = draw(treble)
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(groups('.vf-stavenote')).toHaveLength(5)
    expect(r.events).toHaveLength(4)
    expect(r.events.map((e) => e.kind)).toEqual(['note', 'note', 'note', 'chord'])
  })

  it('draws a clef and key signature on the first measure and the time signature once', () => {
    draw(treble)
    expect(groups('.vf-clef')).toHaveLength(1)
    expect(groups('.vf-keysignature')).toHaveLength(1)
    expect(groups('.vf-timesignature')).toHaveLength(1)
  })

  it('draws two staves per measure on a grand staff, and a silent hand as a rest', () => {
    const r = draw(grand)
    expect(groups('.vf-stave')).toHaveLength(4)
    expect(groups('.vf-clef')).toHaveLength(2)
    expect(r.events.map((e) => e.hand)).toEqual(['right', 'left', 'right', 'right'])
    // 3 notes in measure 1 + 1 note and 1 whole-measure rest in measure 2.
    expect(groups('.vf-stavenote')).toHaveLength(5)
  })

  it('draws ledger lines for notes outside the staff, and none inside', () => {
    draw(treble)
    const notes = groups('.vf-stavenote')
    expect(ledgerLines(notes[0])).toHaveLength(0) // G4
    expect(ledgerLines(notes[1])).toHaveLength(2) // C6
    expect(ledgerLines(notes[2])).toHaveLength(0) // F#4
  })

  it('draws the accidental glyph only for written accidentals', () => {
    draw(treble)
    const glyphCount = (group: Element) => group.querySelectorAll('.vf-notehead text').length
    const notes = groups('.vf-stavenote')
    expect(glyphCount(notes[0])).toBe(1) // G4: head only
    expect(glyphCount(notes[2])).toBe(2) // F#4: head + sharp
  })

  it('beams adjacent eighth notes', () => {
    draw({
      ...treble,
      measures: [{ events: [note('C5', '8'), note('D5', '8'), note('E5', '8'), note('F5', '8'), note('G4', 'h')] }],
    })
    expect(container.querySelectorAll('.vf-beam').length).toBeGreaterThan(0)
  })

  it('draws augmentation dots', () => {
    draw({ ...treble, measures: [{ events: [note('C5', 'h', { dots: 1 }), note('D5', 'q')] }] })
    // The dot is a glyph drawn next to the head, inside the notehead group: head + dot.
    expect(groups('.vf-stavenote')[0].querySelectorAll('.vf-notehead text')).toHaveLength(2)
  })

  it('wraps measures onto several lines when the width is small, and keeps a single line when it is wide', () => {
    const many: Exercise = {
      ...treble,
      measures: Array.from({ length: 6 }, () => ({ events: [note('C5', 'w')] })),
    }
    draw(many, 300)
    const narrowHeight = Number(container.querySelector('svg')?.getAttribute('height'))
    draw(many, 1600)
    const wideHeight = Number(container.querySelector('svg')?.getAttribute('height'))
    expect(narrowHeight).toBeGreaterThan(wideHeight * 1.5)
  })

  it('grows taller to fit ledger-line notes and applies the scale', () => {
    draw({ ...treble, measures: [{ events: [note('C5', 'w')] }] })
    const plain = Number(container.querySelector('svg')?.getAttribute('height'))
    draw({ ...treble, measures: [{ events: [note('G6', 'w')] }] })
    const tall = Number(container.querySelector('svg')?.getAttribute('height'))
    expect(tall).toBeGreaterThan(plain)

    renderExercise(treble, { container, width: 500, scale: 2, scheduler })
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('width')).toBe('1000')
    expect(svg?.getAttribute('viewBox')?.startsWith('0 0 500 ')).toBe(true)
  })

  it('replaces the previous drawing in the same container', () => {
    draw(treble)
    draw(grand)
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(groups('.vf-clef')).toHaveLength(2)
  })

  it('refuses an invalid exercise before drawing anything', () => {
    expect(() => draw({ ...treble, measures: [{ events: [note('C4', 'q')] }] })).toThrow(/Invalid exercise/)
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('highlightNote', () => {
  const noteGroup = (index: number) => groups('.vf-stavenote')[index]
  const halo = (index: number) => container.querySelector<SVGRectElement>(`rect[data-index="${index}"]`)!

  it('creates one hidden halo per playable event', () => {
    const r = draw(treble)
    expect(container.querySelectorAll('rect[data-index]')).toHaveLength(r.events.length)
    for (const e of r.events) expect(halo(e.index).getAttribute('opacity')).toBe('0')
  })

  it('shows a green halo and green ink for a correct note', () => {
    const r = draw(treble)
    r.highlightNote(0, 'correct')
    expect(halo(0).getAttribute('opacity')).toBe('1')
    expect(halo(0).getAttribute('fill')).toBe(BRIGHT_THEME.haloCorrect)
    expect(noteGroup(0).style.fill).toBe(hex(BRIGHT_THEME.correct))
  })

  it('shows red for a wrong note and blue for the current one', () => {
    const r = draw(treble)
    r.highlightNote(1, 'wrong')
    r.highlightNote(2, 'current')
    expect(halo(1).getAttribute('fill')).toBe(BRIGHT_THEME.haloWrong)
    expect(halo(2).getAttribute('fill')).toBe(BRIGHT_THEME.haloCurrent)
  })

  it('also recolours ledger lines, and restores them on none', () => {
    const r = draw(treble)
    const lines = () => ledgerLines(groups('.vf-stavenote')[1]) as SVGElement[]
    r.highlightNote(1, 'wrong')
    expect(lines().every((l) => l.style.stroke === hex(BRIGHT_THEME.wrong))).toBe(true)
    r.highlightNote(1, 'none')
    expect(lines().every((l) => l.style.stroke === '')).toBe(true)
    expect(halo(1).getAttribute('opacity')).toBe('0')
    expect(groups('.vf-stavenote')[1].style.fill).toBe('')
  })

  it('changes state in place without touching the other notes', () => {
    const r = draw(treble)
    r.highlightNote(0, 'wrong')
    r.highlightNote(0, 'correct')
    r.highlightNote(1, 'current')
    expect(halo(0).getAttribute('fill')).toBe(BRIGHT_THEME.haloCorrect)
    expect(halo(2).getAttribute('opacity')).toBe('0')
    expect(container.querySelectorAll('svg')).toHaveLength(1)
  })

  it('clearHighlights resets everything', () => {
    const r = draw(treble)
    r.highlightNote(0, 'correct')
    r.highlightNote(3, 'wrong')
    r.clearHighlights()
    for (const e of r.events) expect(halo(e.index).getAttribute('opacity')).toBe('0')
  })

  it('throws RangeError for an unknown index', () => {
    const r = draw(treble)
    expect(() => r.highlightNote(4, 'correct')).toThrow(RangeError)
    expect(() => r.highlightNote(-1, 'correct')).toThrow(RangeError)
  })

  it('colours a single chord tone, lowest first', () => {
    const r = draw(treble)
    const chordIndex = 3
    r.highlightNote(chordIndex, 'wrong', { toneIndex: 0 })
    const heads = Array.from(groups('.vf-stavenote')[4].querySelectorAll<SVGElement>('.vf-notehead'))
    const byPitch = heads.sort((a, b) => y(b) - y(a)) // lowest pitch (largest y) first
    expect(byPitch[0].style.fill).toBe(hex(BRIGHT_THEME.wrong))
    expect(byPitch[1].style.fill).toBe('')
    expect(byPitch[2].style.fill).toBe('')
    expect(() => r.highlightNote(chordIndex, 'wrong', { toneIndex: 3 })).toThrow(RangeError)
    r.highlightNote(chordIndex, 'none', { toneIndex: 0 })
    expect(halo(chordIndex).getAttribute('opacity')).toBe('0')
  })

  it('does nothing after destroy', () => {
    const r = draw(treble)
    r.destroy()
    expect(() => r.highlightNote(0, 'correct')).not.toThrow()
  })
})

describe('paint timestamps', () => {
  it('are undefined until the frame has been painted, then shared by all events', async () => {
    const r = draw(treble)
    expect(r.getPaintTimestamp(0)).toBeUndefined()
    await Promise.resolve()
    scheduler.runFrame(6, 2)
    const all = await r.whenPainted()
    expect(all.map((s) => s.index)).toEqual([0, 1, 2, 3])
    expect(r.getPaintTimestamp(2)?.paintedAt).toBe(all[2].paintedAt)
    expect(all[0].renderedAt).toBeLessThan(all[0].frameStart)
    expect(all[0].frameStart).toBeLessThan(all[0].paintedAt)
  })

  it('waits for the music font before measuring', async () => {
    scheduler = new FakeScheduler({ fontsReady: false })
    const r = draw(treble)
    await Promise.resolve()
    expect(scheduler.pendingFrames).toBe(0)
    await scheduler.loadFonts()
    scheduler.runFrame()
    await expect(r.whenPainted()).resolves.toHaveLength(4)
  })

  it('calls onPainted', async () => {
    const seen: number[] = []
    renderExercise(treble, { container, width: 600, scheduler, onPainted: (stamps) => seen.push(stamps.length) })
    await Promise.resolve()
    scheduler.runFrame()
    await Promise.resolve()
    expect(seen).toEqual([4])
  })

  it('destroy cancels the measurement and removes the SVG', async () => {
    const r = draw(treble)
    await Promise.resolve()
    r.destroy()
    r.destroy()
    scheduler.runFrame()
    await expect(r.whenPainted()).rejects.toThrow(/destroyed/)
    expect(r.getPaintTimestamp(0)).toBeUndefined()
    expect(container.querySelector('svg')).toBeNull()
  })
})

function y(head: Element): number {
  return Number(head.querySelector('text')?.getAttribute('y'))
}

/** jsdom normalises inline colours to rgb(); convert a #rrggbb to that form. */
function hex(color: string): string {
  const n = Number.parseInt(color.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
