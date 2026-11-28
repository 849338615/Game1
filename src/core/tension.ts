/**
 * Effective tension (pure): the story-driven base (state.tension) plus a contribution from lingering in one place.
 * Staying in a location slowly winds the dread up: nothing for the first DWELL_GRACE seconds, then a linear rise to
 * DWELL_MAX over DWELL_RAMP seconds. Leaving resets it.
 */
export const DWELL_GRACE = 25
export const DWELL_RAMP = 120
export const DWELL_MAX = 0.2

export function dwellTension(secondsInLocation: number): number {
  if (!(secondsInLocation > DWELL_GRACE)) return 0
  return Math.min(DWELL_MAX, ((secondsInLocation - DWELL_GRACE) / DWELL_RAMP) * DWELL_MAX)
}

export function effectiveTension(base: number, secondsInLocation: number): number {
  const b = Number.isFinite(base) ? base : 0
  return Math.min(1, Math.max(0, b + dwellTension(secondsInLocation)))
}
