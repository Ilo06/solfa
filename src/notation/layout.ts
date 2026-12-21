/**
 * Pure layout maths: how measures are split into lines (systems) and how much vertical room each
 * staff needs. No VexFlow and no DOM, so it is unit-testable.
 *
 * Units are VexFlow pixels at scale 1. One staff-line spacing is 10 px.
 */

import { ledgerLineCount } from './pitch.ts'
import type { PlayableEvent } from './types.ts'

export const LINE_SPACING = 10
/** Height between the top and bottom line of a staff (4 spaces). */
export const STAFF_HEIGHT = 4 * LINE_SPACING
/** Free spaces above the top line and below the bottom line before any ledger-line extension. */
export const BASE_SPACES_AROUND = 4

/** Extra spaces needed above/below a staff so that ledger-line notes and their stems stay inside. */
export interface StaffExtent {
  spacesAbove: number
  spacesBelow: number
}

export function staffExtents(events: readonly PlayableEvent[], staffCount: number): StaffExtent[] {
  const extents: StaffExtent[] = Array.from({ length: staffCount }, () => ({
    spacesAbove: BASE_SPACES_AROUND,
    spacesBelow: BASE_SPACES_AROUND,
  }))
  for (const event of events) {
    const extent = extents[event.staffIndex]
    for (const tone of event.tones) {
      // Each ledger line is one space past the staff; keep one more space of air for the notehead.
      const ledgers = ledgerLineCount(tone.staffStep)
      if (ledgers > 0) extent.spacesAbove = Math.max(extent.spacesAbove, ledgers + 2)
      if (ledgers < 0) extent.spacesBelow = Math.max(extent.spacesBelow, -ledgers + 2)
    }
  }
  return extents
}

export interface StaffPlacement {
  /** y of the top staff line. */
  topLineY: number
}

export interface SystemVerticalLayout {
  staves: StaffPlacement[]
  /** y of the top of the system, and its total height (including the air above/below the staves). */
  top: number
  height: number
}

/**
 * Stack the staves of one system starting at `top`. Two staves are separated by the free space
 * below the first plus the free space above the second (8 spaces in the plain case), which keeps
 * middle-C ledger lines of both hands from colliding.
 */
export function layoutSystemVertical(top: number, extents: readonly StaffExtent[]): SystemVerticalLayout {
  const staves: StaffPlacement[] = []
  let topLineY = top + extents[0].spacesAbove * LINE_SPACING
  staves.push({ topLineY })
  for (let i = 1; i < extents.length; i++) {
    topLineY += STAFF_HEIGHT + (extents[i - 1].spacesBelow + extents[i].spacesAbove) * LINE_SPACING
    staves.push({ topLineY })
  }
  const last = extents[extents.length - 1]
  const bottom = staves[staves.length - 1].topLineY + STAFF_HEIGHT + last.spacesBelow * LINE_SPACING
  return { staves, top, height: bottom - top }
}

export interface SystemBreak {
  /** Indices of the measures on this line, in order. */
  measures: number[]
  /** Final width of each of these measures after stretching to the line. */
  widths: number[]
}

export interface BreakOptions {
  /** Total width available for a line. */
  available: number
  /** Force this many measures per line instead of filling the width. */
  measuresPerSystem?: number
  /** Extra width taken by the clef + key signature at the start of every line. */
  lineStartWidth: number
  /** Extra width taken by the time signature, on the very first measure only. */
  timeSignatureWidth: number
}

/**
 * Greedy line breaking. `natural[i]` is the width measure i needs to be readable (notes only, without
 * the clef/key/time area). Lines are stretched to the full width, except a short last line, which keeps
 * its natural proportions so a single leftover measure is not blown up across the page.
 */
export function breakIntoSystems(natural: readonly number[], options: BreakOptions): SystemBreak[] {
  const { available, lineStartWidth, timeSignatureWidth, measuresPerSystem } = options
  const lines: number[][] = []
  let current: number[] = []
  let used = lineStartWidth

  natural.forEach((width, i) => {
    const extra = i === 0 ? timeSignatureWidth : 0
    const full = measuresPerSystem !== undefined ? current.length >= measuresPerSystem : false
    const overflow = measuresPerSystem === undefined && current.length > 0 && used + extra + width > available
    if (full || overflow) {
      lines.push(current)
      current = []
      used = lineStartWidth
    }
    current.push(i)
    used += extra + width
  })
  if (current.length > 0) lines.push(current)

  return lines.map((indices, lineNumber) => {
    const isLast = lineNumber === lines.length - 1
    const extras = indices.map((i) => (i === 0 ? timeSignatureWidth : 0))
    const naturalTotal = indices.reduce((sum, i, k) => sum + natural[i] + extras[k], lineStartWidth)
    const shortLastLine = isLast && lines.length > 1 && naturalTotal < available * 0.6
    const target = shortLastLine ? naturalTotal : available
    // Distribute the spare width in proportion to each measure's natural width.
    const noteSpace = indices.reduce((sum, i) => sum + natural[i], 0)
    const spare = Math.max(0, target - naturalTotal)
    const widths = indices.map((i) => natural[i] + (noteSpace > 0 ? (spare * natural[i]) / noteSpace : 0))
    return { measures: indices, widths }
  })
}
