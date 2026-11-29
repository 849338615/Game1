/**
 * Game clock helpers (pure). Time is game minutes since 23:00 (23:00 = 0, 00:00 = 60, 05:30 = 390).
 * Negative minutes are before 23:00 (the prologue starts at −10 = 22:50); the floor is MIN_MINUTE.
 */
import { HOURS, HOUR_MINUTE, type HourId } from '../content/schema'

/** the earliest game minute (21:00); the prologue uses −10 = 22:50 */
export const MIN_MINUTE = -120

const p2 = (n: number) => String(n).padStart(2, '0')

/** wall-clock "HH:MM" for a game minute (negative minutes are before 23:00) */
export function formatClock(minute: number): string {
  const m = Number.isFinite(minute) ? Math.floor(minute) : 0
  const total = (((23 * 60 + m) % 1440) + 1440) % 1440
  return `${p2(Math.floor(total / 60))}:${p2(total % 60)}`
}

/** wall-clock "HH:MM:SS" for a game minute plus seconds */
export function formatClockSeconds(minute: number, seconds = 0): string {
  const s = Math.max(0, Math.floor(seconds)) % 60
  return `${formatClock(minute)}:${p2(s)}`
}

/**
 * CCTV timestamp. With a base date ("2019-01-18", the evening the night starts) the stamp is dated and rolls over
 * to the next day after midnight; without one it is "HH:MM:SS".
 */
export function cctvStamp(minute: number, seconds = 0, baseDate?: string): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(baseDate?.trim() ?? '')
  if (!m) return formatClockSeconds(minute, seconds)
  const ms = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, 23, 0, 0) + (Math.floor(Number.isFinite(minute) ? minute : 0) * 60 + (Math.max(0, Math.floor(seconds)) % 60)) * 1000
  const d = new Date(ms)
  if (!Number.isFinite(ms)) return formatClockSeconds(minute, seconds)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`
}

/** the chapter a minute falls in (the last chapter whose start minute is ≤ minute) */
export function chapterForMinute(minute: number): HourId {
  let h: HourId = HOURS[0]
  for (const id of HOURS) if (HOUR_MINUTE[id] <= minute) h = id
  return h
}

/** start minute of the chapter after `hour`, or Infinity after the last one */
export function nextChapterMinute(hour: HourId): number {
  const i = HOURS.indexOf(hour)
  const next = HOURS[i + 1]
  return next ? HOUR_MINUTE[next] : Number.POSITIVE_INFINITY
}

/**
 * Beats-mode advance for a move: add `add` minutes but stay below the next chapter's minute
 * (the chapter itself is always story-driven). Never goes backwards.
 */
export function beatAdvance(minute: number, hour: HourId, add: number): number {
  const cap = nextChapterMinute(hour) - 1
  if (minute >= cap) return minute
  return Math.min(cap, minute + Math.max(0, add))
}

/** chapters strictly after `from` up to and including the one `minute` falls in, in order */
export function chaptersCrossed(from: HourId, minute: number): HourId[] {
  const i = HOURS.indexOf(from)
  const out: HourId[] = []
  for (let k = i + 1; k < HOURS.length; k++) {
    const h = HOURS[k]!
    if (HOUR_MINUTE[h] <= minute) out.push(h)
  }
  return out
}
