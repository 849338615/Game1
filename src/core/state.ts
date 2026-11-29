/**
 * GameState construction and normalisation (pure).
 */
import { HOURS, HOUR_MINUTE, type Game, type HourId, type Primitive } from '../content/schema'
import type { GameState } from './contracts'
import { MIN_MINUTE, nextChapterMinute } from './clock'

export const STATE_VERSION = 1

/** timers every night has; they cannot be deleted */
export const BUILTIN_TIMERS = ['chapter', 'night'] as const

const MARKS = new Set(['真', '假', '?'])

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

/** the minute a fresh night starts at: game.start.minute (clamped into the start chapter) or the chapter's start */
export function startMinute(game: Game): number {
  const startHour: HourId = HOURS.includes(game?.start?.hour) ? game.start.hour : HOURS[0]
  const m = game?.start?.minute
  if (typeof m !== 'number' || !Number.isFinite(m)) return HOUR_MINUTE[startHour]
  const lo = startHour === HOURS[0] ? MIN_MINUTE : HOUR_MINUTE[startHour]
  return clamp(Math.round(m), lo, nextChapterMinute(startHour) - 1)
}

function unique(list: readonly string[]): string[] {
  return [...new Set(list.filter(x => typeof x === 'string'))]
}

/**
 * A fresh night. With keepPersistent (the loop ending), game.persistentFlags carry over from `prev`, the loop
 * counter increments, everything seen or kept so far is remembered (state.memory) and game.carryOver keeps the
 * Notes and / or the pencil marks.
 */
export function freshState(game: Game, prev?: GameState, keepPersistent = false): GameState {
  const startHour: HourId = HOURS.includes(game?.start?.hour) ? game.start.hour : HOURS[0]
  const flags: Record<string, Primitive> = { ...(game?.start?.flags ?? {}) }
  const loop = keepPersistent && !!prev
  if (loop) {
    for (const f of game?.persistentFlags ?? []) {
      if (Object.prototype.hasOwnProperty.call(prev.flags, f)) flags[f] = prev.flags[f]!
    }
  }
  const carry = new Set(game?.carryOver ?? [])
  const s: GameState = {
    version: STATE_VERSION,
    view: game?.start?.view ?? '',
    hour: startHour,
    minute: startMinute(game),
    clockMode: 'beats',
    clockRate: 1,
    flags,
    visited: [],
    seen: [],
    fired: [],
    chat: [],
    notes: loop && carry.has('notes') ? [...prev.notes] : [],
    marks: loop && carry.has('marks') ? { ...prev.marks } : {},
    tension: 0,
    loop: loop ? (prev.loop | 0) + 1 : 0,
    endingsSeen: prev ? [...prev.endingsSeen] : [],
    flashlight: false,
    timers: { chapter: 0, night: 0 },
  }
  if (loop) s.memory = unique([...(prev.memory ?? []), ...prev.seen, ...prev.notes])
  return s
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

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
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
  if (isRecord(r.flags)) {
    for (const [k, v] of Object.entries(r.flags)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) flags[k] = v
    }
  }
  const marks: GameState['marks'] = {}
  if (isRecord(r.marks)) {
    for (const [k, v] of Object.entries(r.marks)) if (typeof v === 'string' && MARKS.has(v)) marks[k] = v as '真' | '假' | '?'
  }
  const view = typeof r.view === 'string' && r.view && (!hasView || hasView(r.view)) ? r.view : base.view
  const returnView = typeof r.returnView === 'string' && (!hasView || hasView(r.returnView)) ? r.returnView : undefined
  const hour: HourId = typeof r.hour === 'string' && (HOURS as readonly string[]).includes(r.hour) ? (r.hour as HourId) : base.hour
  const timers: Record<string, number> = {}
  if (isRecord(r.timers)) {
    for (const [k, v] of Object.entries(r.timers)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) timers[k] = v
  }
  for (const t of BUILTIN_TIMERS) if (timers[t] === undefined) timers[t] = 0
  const s: GameState = {
    version: STATE_VERSION,
    view,
    hour,
    minute: Math.max(MIN_MINUTE, Math.round(finite(r.minute, HOUR_MINUTE[hour]))),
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
    timers,
  }
  if (returnView) s.returnView = returnView
  if (typeof r.hold === 'number' && Number.isFinite(r.hold)) s.hold = Math.round(r.hold)
  if (Array.isArray(r.memory)) s.memory = strArray(r.memory)
  if (Array.isArray(r.chatQueue)) s.chatQueue = strArray(r.chatQueue)
  if (isRecord(r.replies)) {
    const replies: Record<string, number> = {}
    for (const [k, v] of Object.entries(r.replies)) if (typeof v === 'number' && Number.isInteger(v) && v >= 0) replies[k] = v
    s.replies = replies
  }
  if (Array.isArray(r.condEdges)) s.condEdges = strArray(r.condEdges)
  if (isRecord(r.compares)) {
    const compares: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(r.compares)) {
      const list = strArray(v)
      if (list.length) compares[k] = list
    }
    s.compares = compares
  }
  return s
}

export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}
