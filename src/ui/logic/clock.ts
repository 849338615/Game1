/** Game time helpers. Game minutes count from 23:00 (0 = 23:00, 60 = 00:00, 390 = 05:30). */

const pad = (n: number) => String(n).padStart(2, '0')

/** game minute → "HH:MM" on a 24-hour clock (wraps past midnight; tolerates junk input) */
export function formatClock(minute: number): string {
  const m = Number.isFinite(minute) ? Math.floor(minute) : 0
  const total = (((23 * 60 + m) % 1440) + 1440) % 1440
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** "HH:MM" → minutes since midnight, or null when it isn't a clock string */
export function parseClock(s: string | undefined | null): number | null {
  if (typeof s !== 'string') return null
  const m = /^\s*(\d{1,2})[:：](\d{2})\s*$/.exec(s)
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h > 23 || mm > 59) return null
  return h * 60 + mm
}

export function clampInt(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback
  return Math.max(lo, Math.min(hi, n))
}
