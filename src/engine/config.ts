/** Every threshold and weight of the engine, in one place. Starting guesses: tune with real use. */

export const DAY_MS = 86_400_000

export interface EngineConfig {
  strength: {
    /** Recent attempts per item used for accuracy and speed. */
    window: number
    /** Weight of an attempt relative to the next, more recent one (1 = no recency bias). */
    recencyWeight: number
    /** Share of the strength that depends on speed: raw = accuracy * (1 - w + w * speed). */
    speedWeight: number
    masteryThreshold: number
    /** Below this many attempts the strength is not trusted. */
    minAttempts: number
    /** Shortest forgetting half-life. */
    minHalfLifeMs: number
    /** Half-life as a multiple of the review interval, so spaced items do not look forgotten when due. */
    halfLifeIntervals: number
    /** Longer reading times are interruptions: ignored for speed. */
    interruptedAfterMs: number
    /** Used until there is at least one timed right answer. */
    defaultBaselineMs: number
    /** First-try accuracy an item needs to count towards your baseline. */
    baselineAccuracy: number
  }
  schedule: {
    /** "Fast" means reading time <= baseline * fastRatio. */
    fastRatio: number
    firstIntervalMs: number
    fastMultiplier: number
    slowMultiplier: number
    maxIntervalMs: number
    /** A review only lengthens the interval if this share of it has passed (no growth by cramming). */
    minElapsedShare: number
    /** Fast reviews in a row (while strong) before an item is retired to maintenance. */
    retireAfterReviews: number
    maintenanceIntervalMs: number
  }
  session: {
    /** Exercises in a session: roughly 10 to 15 minutes. */
    length: number
    /** The session also ends after this long, however many exercises are left. */
    maxDurationMs: number
    mix: { warmup: number; weak: number; new: number; stretch: number }
    maxNewItems: number
    /** A wrong item comes back this many exercises later. */
    repeatAfter: number
    struggleWindow: number
    struggleErrors: number
    cruiseStreak: number
    fatigue: {
      /** Exercises answered before fatigue is considered. */
      minAnswered: number
      /** Size of the early and late samples of review answers that are compared. */
      sample: number
      accuracyDrop: number
      slowdownRatio: number
    }
  }
  unlock: {
    /** Share of the level's items that must be mastered. */
    masteredShare: number
    accuracy: number
    /** Attempts on the level used for accuracy and median; all of them are required. */
    attempts: number
    /** Your personal reading-time target. */
    medianMs: number
  }
}

export const DEFAULT_ENGINE_CONFIG: Readonly<EngineConfig> = {
  strength: {
    window: 10,
    recencyWeight: 0.85,
    speedWeight: 0.4,
    masteryThreshold: 0.75,
    minAttempts: 5,
    minHalfLifeMs: 14 * DAY_MS,
    halfLifeIntervals: 6,
    interruptedAfterMs: 10_000,
    defaultBaselineMs: 2000,
    baselineAccuracy: 0.9,
  },
  schedule: {
    fastRatio: 1.25,
    firstIntervalMs: DAY_MS,
    fastMultiplier: 2.2,
    slowMultiplier: 1.2,
    maxIntervalMs: 60 * DAY_MS,
    minElapsedShare: 0.5,
    retireAfterReviews: 4,
    maintenanceIntervalMs: 30 * DAY_MS,
  },
  session: {
    length: 100,
    maxDurationMs: 15 * 60_000,
    mix: { warmup: 0.15, weak: 0.5, new: 0.25, stretch: 0.1 },
    maxNewItems: 3,
    repeatAfter: 3,
    struggleWindow: 5,
    struggleErrors: 3,
    cruiseStreak: 8,
    fatigue: { minAnswered: 50, sample: 15, accuracyDrop: 0.15, slowdownRatio: 1.25 },
  },
  unlock: { masteredShare: 0.8, accuracy: 0.9, attempts: 50, medianMs: 3000 },
}
