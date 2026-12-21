import { describe, expect, it } from 'vitest'
import { STAFF_HEIGHT, breakIntoSystems, layoutSystemVertical, staffExtents } from '../src/notation/layout.ts'
import type { PlayableEvent } from '../src/notation/types.ts'

function event(staffIndex: number, steps: number[]): PlayableEvent {
  return {
    index: 0,
    kind: steps.length > 1 ? 'chord' : 'note',
    measure: 0,
    position: 0,
    startTicks: 0,
    durationTicks: 16,
    hand: staffIndex === 0 ? 'right' : 'left',
    clef: staffIndex === 0 ? 'treble' : 'bass',
    staffIndex,
    tones: steps.map((staffStep) => ({ pitch: 'C4', letter: 'C', octave: 4, accidental: null, midi: 60, staffStep })),
    midi: steps.map(() => 60),
  }
}

describe('staffExtents', () => {
  it('keeps 4 spaces around a staff when nothing leaves it', () => {
    expect(staffExtents([event(0, [0, 4, 8])], 1)).toEqual([{ spacesAbove: 4, spacesBelow: 4 }])
  })

  it('grows for high and low ledger-line notes, per staff', () => {
    const extents = staffExtents([event(0, [20]), event(1, [-8])], 2) // 6 ledgers above, 4 below
    expect(extents[0]).toEqual({ spacesAbove: 8, spacesBelow: 4 })
    expect(extents[1]).toEqual({ spacesAbove: 4, spacesBelow: 6 })
  })
})

describe('layoutSystemVertical', () => {
  it('stacks two plain staves 8 spaces apart', () => {
    const extents = staffExtents([], 2)
    const layout = layoutSystemVertical(10, extents)
    expect(layout.staves[0].topLineY).toBe(50)
    expect(layout.staves[1].topLineY - layout.staves[0].topLineY).toBe(STAFF_HEIGHT + 80)
  })

  it('adds the extra room asked for between the staves', () => {
    const extents = [
      { spacesAbove: 4, spacesBelow: 7 },
      { spacesAbove: 6, spacesBelow: 4 },
    ]
    const layout = layoutSystemVertical(0, extents)
    expect(layout.staves[1].topLineY - layout.staves[0].topLineY).toBe(STAFF_HEIGHT + 130)
  })

  it('reports a height that contains both staves and their margins', () => {
    const layout = layoutSystemVertical(0, staffExtents([], 1))
    expect(layout.height).toBe(40 + 40 + 40)
  })
})

describe('breakIntoSystems', () => {
  const base = { lineStartWidth: 60, timeSignatureWidth: 20 }

  it('fits everything on one line when there is room, stretching to the full width', () => {
    const [line, ...rest] = breakIntoSystems([100, 100], { ...base, available: 500 })
    expect(rest).toHaveLength(0)
    expect(line.measures).toEqual([0, 1])
    // 500 available - 60 line start - 20 time signature = 420 left for the two measures.
    expect(line.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(420)
  })

  it('wraps when the next measure does not fit', () => {
    const systems = breakIntoSystems([100, 100, 100, 100], { ...base, available: 330 })
    expect(systems.map((s) => s.measures)).toEqual([[0, 1], [2, 3]])
  })

  it('always puts at least one measure on a line, even a too-wide one', () => {
    const systems = breakIntoSystems([900, 100], { ...base, available: 300 })
    expect(systems.map((s) => s.measures)).toEqual([[0], [1]])
  })

  it('honours measuresPerSystem', () => {
    const systems = breakIntoSystems([50, 50, 50, 50, 50], { ...base, available: 2000, measuresPerSystem: 2 })
    expect(systems.map((s) => s.measures)).toEqual([[0, 1], [2, 3], [4]])
  })

  it('does not stretch a short last line across the page', () => {
    const systems = breakIntoSystems([100, 100, 100, 100, 60], { ...base, available: 400 })
    const last = systems[systems.length - 1]
    // Line 1 holds measures 0-2 (60 + 20 + 3 x 100 = 380). Line 2 needs 60 + 100 + 60 = 220 < 60% of 400.
    expect(last.measures).toEqual([3, 4])
    expect(last.widths).toEqual([100, 60])
  })
})
