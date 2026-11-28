/**
 * Persistence: the autosave slot, the meta store (endings seen across nights) and settings.
 *
 * - Save:     localStorage 'dorm7.save.v1' = { version, savedAt, state, extra }
 * - Meta:     localStorage 'dorm7.meta'    = { endingsSeen }
 * - Settings: localStorage 'dorm7.settings' (merged over DEFAULT_SETTINGS and sanitised)
 *
 * Storage can be missing or throw (private mode, quota, blocked site data): every access is wrapped and the game
 * keeps running without persistence.
 */
import type { Game } from '../content/schema'
import { DEFAULT_SETTINGS, type GameState, type Settings } from './contracts'
import { STATE_VERSION, normalizeState } from './state'

export const SAVE_KEY = 'dorm7.save.v1'
export const META_KEY = 'dorm7.meta'
export const SETTINGS_KEY = 'dorm7.settings'
export const SAVE_VERSION = 1

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** in-memory store (tests, or when localStorage is unavailable) */
export function memoryStore(init: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(init))
  return {
    getItem: k => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: k => { m.delete(k) },
  }
}

/** window.localStorage if it works, else an in-memory store */
export function defaultStore(): KeyValueStore {
  try {
    const ls = globalThis.localStorage
    if (ls) {
      const probe = '__dorm7_probe__'
      ls.setItem(probe, '1')
      ls.removeItem(probe)
      return ls
    }
  } catch { /* blocked */ }
  return memoryStore()
}

function readJson(store: KeyValueStore, key: string): unknown {
  try {
    const s = store.getItem(key)
    return s ? (JSON.parse(s) as unknown) : null
  } catch {
    return null
  }
}

function writeJson(store: KeyValueStore, key: string, value: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify(value))
    return true
  } catch (e) {
    console.warn(`[save] could not write ${key}`, e)
    return false
  }
}

// ---------------------------------------------------------------- save slot

export interface SaveExtra {
  /** delivered chat message id → display time (messages without a fixed time keep the clock they arrived at) */
  chatTimes?: Record<string, string>
  /** close-up return stack (deepest last) */
  returnStack?: string[]
}

export interface SaveFile {
  version: number
  savedAt: number
  state: GameState
  extra: SaveExtra
}

/**
 * Migration hook: upgrade an older save envelope to the current version. Each step takes the raw object of version
 * N and returns version N+1. Unknown future versions are rejected (null) rather than misread.
 */
export const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // 1 → 2 goes here when the format changes, e.g.:
  // 1: raw => ({ ...raw, version: 2, state: { ...(raw.state as object), newField: 0 } }),
}

export function migrateSave(raw: unknown, game: Game, hasView?: (id: string) => boolean): SaveFile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  let r = raw as Record<string, unknown>
  let v = typeof r.version === 'number' ? r.version : 0
  if (v === 0 && r.state === undefined && 'view' in r) {
    // a bare GameState (pre-envelope)
    r = { version: 1, savedAt: 0, state: r, extra: {} }
    v = 1
  }
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v]
    if (!step) return null
    r = step(r)
    v = typeof r.version === 'number' ? r.version : v + 1
  }
  if (v !== SAVE_VERSION || !r.state || typeof r.state !== 'object') return null
  const state = normalizeState(r.state, game, hasView)
  state.version = STATE_VERSION
  const ex = (r.extra && typeof r.extra === 'object' ? r.extra : {}) as Record<string, unknown>
  const extra: SaveExtra = {}
  if (ex.chatTimes && typeof ex.chatTimes === 'object') {
    extra.chatTimes = {}
    for (const [k, t] of Object.entries(ex.chatTimes as Record<string, unknown>)) if (typeof t === 'string') extra.chatTimes[k] = t
  }
  if (Array.isArray(ex.returnStack)) extra.returnStack = ex.returnStack.filter((x): x is string => typeof x === 'string' && (!hasView || hasView(x)))
  return { version: SAVE_VERSION, savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0, state, extra }
}

export class SaveStore {
  constructor(private store: KeyValueStore, private game: Game, private hasView?: (id: string) => boolean) {}

  has(): boolean {
    return this.load() !== null
  }

  load(): SaveFile | null {
    return migrateSave(readJson(this.store, SAVE_KEY), this.game, this.hasView)
  }

  save(state: GameState, extra: SaveExtra = {}): boolean {
    const file: SaveFile = { version: SAVE_VERSION, savedAt: Date.now(), state, extra }
    return writeJson(this.store, SAVE_KEY, file)
  }

  clear(): void {
    try { this.store.removeItem(SAVE_KEY) } catch { /* ignore */ }
  }

  // meta (survives clear())
  endingsSeen(): string[] {
    const m = readJson(this.store, META_KEY) as { endingsSeen?: unknown } | null
    return Array.isArray(m?.endingsSeen) ? m!.endingsSeen.filter((x): x is string => typeof x === 'string') : []
  }

  recordEnding(id: string): string[] {
    const list = this.endingsSeen()
    if (!list.includes(id)) list.push(id)
    writeJson(this.store, META_KEY, { endingsSeen: list })
    return list
  }
}

// ---------------------------------------------------------------- settings

const QUALITIES = new Set(['auto', 'high', 'medium', 'low'])

export function sanitizeSettings(raw: unknown): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return s
  const r = raw as Record<string, unknown>
  for (const k of ['master', 'amb', 'sfx', 'voice', 'music'] as const) {
    const v = r[k]
    if (typeof v === 'number' && Number.isFinite(v)) s[k] = Math.min(1, Math.max(0, v))
  }
  for (const k of ['subtitles', 'jumpScares', 'hints', 'motion'] as const) {
    if (typeof r[k] === 'boolean') s[k] = r[k] as boolean
  }
  if (typeof r.quality === 'string' && QUALITIES.has(r.quality)) s.quality = r.quality as Settings['quality']
  return s
}

export function loadSettings(store: KeyValueStore): Settings {
  return sanitizeSettings(readJson(store, SETTINGS_KEY))
}

export function saveSettings(store: KeyValueStore, s: Settings): void {
  writeJson(store, SETTINGS_KEY, sanitizeSettings(s))
}
