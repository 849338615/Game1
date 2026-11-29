/**
 * Condition evaluation (pure). Conditions are JSON data (see Condition in src/content/schema.ts), never eval'd strings.
 *
 * Semantics:
 * - `undefined` → true (no condition), booleans are themselves.
 * - `all` / `any` / `not` combine; an empty `all` is true, an empty `any` is false.
 * - `flag` with no comparator: truthy test. Comparators all have to hold. An unset flag compares as the "zero" of the
 *   comparand's type (false / 0 / ''), so `{flag: x, eq: false}` is true for an unset flag. gt/gte/lt/lte compare
 *   numerically (non-numeric values never satisfy them).
 * - `hour` compares chapters by their order in HOURS (so "04:44" < "05:30" and "23:00" < "00:00").
 * - `minute` compares game minutes since 23:00.
 * - `visited` / `seen` test membership; `setting` reads the player's settings; `loop` reads the loop counter.
 * - `at` is true when the id is the current view or the current location.
 * - `timer` reads a real-time timer in seconds (gte / lt both apply); a timer that is not running is false.
 * - `remembered` tests membership in state.memory (seen or kept on an earlier loop night).
 * - `signal` compares the current phone signal bars (unrestricted = 4).
 * - Anything malformed is false (and reported once through `warn`).
 */
import { HOURS, type Condition, type HourId, type Primitive } from '../content/schema'
import type { Settings } from './contracts'

export interface ConditionContext {
  getFlag(flag: string): Primitive | undefined
  hour: HourId
  minute: number
  visited: readonly string[] | ReadonlySet<string>
  seen: readonly string[] | ReadonlySet<string>
  loop: number
  settings?: Pick<Settings, 'jumpScares' | 'subtitles' | 'hints'>
  warn?: (msg: string) => void
  /** current view id ({ at }) */
  view?: string
  /** current location id ({ at }) */
  location?: string
  /** real-time timers in seconds ({ timer }) */
  timers?: Readonly<Record<string, number>>
  /** ids remembered from earlier loop nights ({ remembered }) */
  memory?: readonly string[] | ReadonlySet<string>
  /** phone signal bars; undefined = unrestricted (4) */
  signal?: number
}

export function hourIndex(h: string | undefined): number {
  return h === undefined ? -1 : (HOURS as readonly string[]).indexOf(h)
}

function has(list: readonly string[] | ReadonlySet<string>, id: string): boolean {
  return Array.isArray(list) ? list.includes(id) : (list as ReadonlySet<string>).has(id)
}

function zeroOf(v: Primitive): Primitive {
  return typeof v === 'boolean' ? false : typeof v === 'number' ? 0 : ''
}

function num(v: Primitive | undefined): number {
  if (v === undefined) return 0
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  const n = Number(v)
  return v.trim() === '' ? NaN : n
}

function isObj(c: unknown): c is Record<string, unknown> {
  return typeof c === 'object' && c !== null && !Array.isArray(c)
}

export function evaluateCondition(c: Condition | undefined, ctx: ConditionContext, depth = 0): boolean {
  if (c === undefined || c === null) return true
  if (typeof c === 'boolean') return c
  if (depth > 64 || !isObj(c)) {
    ctx.warn?.(`bad condition: ${safeJson(c)}`)
    return false
  }
  if ('all' in c) {
    const list = (c as { all: Condition[] }).all
    return Array.isArray(list) && list.every(x => evaluateCondition(x, ctx, depth + 1))
  }
  if ('any' in c) {
    const list = (c as { any: Condition[] }).any
    return Array.isArray(list) && list.some(x => evaluateCondition(x, ctx, depth + 1))
  }
  if ('not' in c) return !evaluateCondition((c as { not: Condition }).not, ctx, depth + 1)
  if ('flag' in c) return evalFlag(c as Extract<Condition, { flag: string }>, ctx)
  if ('hour' in c) {
    const h = (c as { hour: Record<string, HourId | undefined> }).hour
    if (!isObj(h)) return bad(c, ctx)
    const cur = hourIndex(ctx.hour)
    const cmp = (k: string, ok: (a: number, b: number) => boolean) => {
      const v = h[k]
      if (v === undefined) return true
      const i = hourIndex(v)
      if (i < 0) { ctx.warn?.(`unknown hour "${String(v)}" in condition`); return false }
      return ok(cur, i)
    }
    return cmp('eq', (a, b) => a === b) && cmp('gte', (a, b) => a >= b) && cmp('gt', (a, b) => a > b)
      && cmp('lt', (a, b) => a < b) && cmp('lte', (a, b) => a <= b)
  }
  if ('minute' in c) {
    const m = (c as { minute: { gte?: number; lt?: number } }).minute
    if (!isObj(m)) return bad(c, ctx)
    if (m.gte !== undefined && !(ctx.minute >= m.gte)) return false
    if (m.lt !== undefined && !(ctx.minute < m.lt)) return false
    return true
  }
  if ('visited' in c) return has(ctx.visited, String((c as { visited: string }).visited))
  if ('seen' in c) return has(ctx.seen, String((c as { seen: string }).seen))
  if ('setting' in c) {
    const s = c as { setting: 'jumpScares' | 'subtitles' | 'hints'; eq: boolean }
    const v = ctx.settings?.[s.setting]
    return (v ?? defaultSetting(s.setting)) === s.eq
  }
  if ('loop' in c) {
    const l = (c as { loop: { gte?: number; eq?: number } }).loop
    if (!isObj(l)) return bad(c, ctx)
    if (l.gte !== undefined && !(ctx.loop >= l.gte)) return false
    if (l.eq !== undefined && ctx.loop !== l.eq) return false
    return true
  }
  if ('at' in c) {
    const id = (c as { at: string }).at
    if (typeof id !== 'string') return bad(c, ctx)
    return id === ctx.view || id === ctx.location
  }
  if ('timer' in c) {
    const t = c as { timer: string; gte?: number; lt?: number }
    if (typeof t.timer !== 'string') return bad(c, ctx)
    const v = ctx.timers?.[t.timer]
    if (typeof v !== 'number') return false
    if (t.gte !== undefined && !(v >= t.gte)) return false
    if (t.lt !== undefined && !(v < t.lt)) return false
    return true
  }
  if ('remembered' in c) {
    const id = (c as { remembered: string }).remembered
    return !!ctx.memory && has(ctx.memory, String(id))
  }
  if ('signal' in c) {
    const g = (c as { signal: { gte?: number; lt?: number } }).signal
    if (!isObj(g)) return bad(c, ctx)
    const bars = ctx.signal ?? 4
    if (g.gte !== undefined && !(bars >= g.gte)) return false
    if (g.lt !== undefined && !(bars < g.lt)) return false
    return true
  }
  return bad(c, ctx)
}

function defaultSetting(k: 'jumpScares' | 'subtitles' | 'hints'): boolean {
  return k !== 'hints'
}

function bad(c: unknown, ctx: ConditionContext): false {
  ctx.warn?.(`bad condition: ${safeJson(c)}`)
  return false
}

function evalFlag(c: { flag: string; eq?: Primitive; ne?: Primitive; gt?: number; gte?: number; lt?: number; lte?: number }, ctx: ConditionContext): boolean {
  const v = ctx.getFlag(c.flag)
  const hasCmp = c.eq !== undefined || c.ne !== undefined || c.gt !== undefined || c.gte !== undefined || c.lt !== undefined || c.lte !== undefined
  if (!hasCmp) return !!v
  if (c.eq !== undefined && !looseEq(v, c.eq)) return false
  if (c.ne !== undefined && looseEq(v, c.ne)) return false
  const n = num(v)
  if (c.gt !== undefined && !(n > c.gt)) return false
  if (c.gte !== undefined && !(n >= c.gte)) return false
  if (c.lt !== undefined && !(n < c.lt)) return false
  if (c.lte !== undefined && !(n <= c.lte)) return false
  return true
}

function looseEq(v: Primitive | undefined, want: Primitive): boolean {
  const have = v === undefined ? zeroOf(want) : v
  if (typeof have === typeof want) return have === want
  // a number flag compared to a numeric string (or vice versa) from hand-written data
  if (typeof want === 'number' || typeof have === 'number') return num(have) === num(want)
  return false
}

function safeJson(v: unknown): string {
  try { return JSON.stringify(v).slice(0, 200) } catch { return String(v) }
}

/** Collect every flag name a condition reads (used by dev tools and checks). */
export function conditionFlags(c: Condition | undefined, out = new Set<string>()): Set<string> {
  if (!isObj(c)) return out
  if ('all' in c) for (const x of (c as { all: Condition[] }).all ?? []) conditionFlags(x, out)
  else if ('any' in c) for (const x of (c as { any: Condition[] }).any ?? []) conditionFlags(x, out)
  else if ('not' in c) conditionFlags((c as { not: Condition }).not, out)
  else if ('flag' in c) out.add(String((c as { flag: string }).flag))
  return out
}
