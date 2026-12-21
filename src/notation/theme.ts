import type { NotationTheme } from './types.ts'

/** Bright, low-contrast-noise default: soft near-black ink, slate staff, muted green / red feedback. */
export const BRIGHT_THEME: Readonly<NotationTheme> = {
  background: 'transparent',
  ink: '#1c2230',
  staff: '#8b95a7',
  current: '#3f5fd0',
  correct: '#2a9462',
  wrong: '#cf4552',
  haloCurrent: 'rgba(63, 95, 208, 0.10)',
  haloCorrect: 'rgba(42, 148, 98, 0.14)',
  haloWrong: 'rgba(207, 69, 82, 0.13)',
}

export function resolveTheme(overrides?: Partial<NotationTheme>): NotationTheme {
  return { ...BRIGHT_THEME, ...overrides }
}
