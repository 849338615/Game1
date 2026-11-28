/**
 * GameState construction and normalisation (pure).
 */
import { HOURS, HOUR_MINUTE, type Game, type HourId, type Primitive } from '../content/schema'
import type { GameState } from './contracts'

export const STATE_VERSION = 1

const MARKS = new Set(['真', '假', '?'])

/** a fresh night. With keepPersistent, game.persistentFlags carry over from `prev` and the loop counter increments. */
export function freshState(game: Game, prev?: GameState, keepPersistent = false): GameState {
  const startHour: HourId = HOURS.includes(game?.start?.hour) ? game.start.hour : HOURS[0]
  const flags: Record<string, Primitive> = { ...(game?.start?.flags ?? {}) }
  if (keepPersistent && prev) {
    for (const f of game?.persistentFlags ?? []) {
      if (Object.prototype.hasOwnProperty.call(prev.flags, f)) flags[f] = prev.flags[f]!
    }
  }
  return {
    version: STATE_VERSION,
    view: game?.start?.view ?? '',
    hour: startHour,
    minute: HOUR_MINUTE[startHour],
    clockMode: 'beats',
    clockRate: 1,
    flags,
    visited: [],
    seen: [],
    fired: [],
    chat: [],
    notes: [],
    marks: {},
    tension: 0,
    loop: keepPersistent && prev ? (prev.loop | 0) + 1 : 0,
    endingsSeen: prev ? [...prev.endingsSeen] : [],
    flashlight: false,
  }
}

function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const x of v) if (typeof x === 'string' && !seen.has(x)) { seen.add(x); out.push(x) }
  return out
}

function finite(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d
}

/**
 * Coerce anything (an old save, hand-edited JSON) into a valid GameState, field by field, falling back to the
 * fresh-state value for whatever is missing or malformed. `hasView` lets the caller reject views that no longer
 * exist in the content (the start view is used instead).
 */
export function normalizeState(raw: unknown, game: Game, hasView?: (id: string) => boolean): GameState {
  const base = freshState(game)
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, unknown>
  const flags: Record<string, Primitive> = {}
  if (r.flags && typeof r.flags === 'object' && !Array.isArray(r.flags)) {
    for (const [k, v] of Object.entries(r.flags as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) flags[k] = v
    }
  }
  const marks: GameState['marks'] = {}
  if (r.marks && typeof r.marks === 'object' && !Array.isArray(r.marks)) {
    for (const [k, v] of Object.entries(r.marks as Record<string, unknown>)) if (typeof v === 'string' && MARKS.has(v)) marks[k] = v as '真' | '假' | '?'
  }
  const view = typeof r.view === 'string' && r.view && (!hasView || hasView(r.view)) ? r.view : base.view
  const returnView = typeof r.returnView === 'string' && (!hasView || hasView(r.returnView)) ? r.returnView : undefined
  const hour: HourId = typeof r.hour === 'string' && (HOURS as readonly string[]).includes(r.hour) ? (r.hour as HourId) : base.hour
  const s: GameState = {
    version: STATE_VERSION,
    view,
    hour,
    minute: Math.max(0, Math.round(finite(r.minute, HOUR_MINUTE[hour]))),
    clockMode: r.clockMode === 'realtime' ? 'realtime' : 'beats',
    clockRate: Math.max(0.01, finite(r.clockRate, 1)),
    flags,
    visited: strArray(r.visited),
    seen: strArray(r.seen),
    fired: strArray(r.fired),
    chat: strArray(r.chat),
    notes: strArray(r.notes),
    marks,
    tension: Math.min(1, Math.max(0, finite(r.tension, 0))),
    loop: Math.max(0, Math.floor(finite(r.loop, 0))),
    endingsSeen: strArray(r.endingsSeen),
    flashlight: r.flashlight === true,
  }
  if (returnView) s.returnView = returnView
  return s
}

export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}
