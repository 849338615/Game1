/**
 * Dev presets and runtime-state rows (pure):
 *  - `dev.*` sequences from game.sequences are presets: one button each in the Jump panel; after an hour jump the
 *    sequence `dev.<hour>` (e.g. "dev.03:00") runs automatically when it exists.
 *  - minute input accepts anything from MIN_MINUTE (the prologue runs at negative minutes).
 *  - the flag inspector shows read-only rows for the engine-additions state: hold, timers, chat queue, memory,
 *    replies and the current view's signal.
 */
import type { Action, HourId } from '../content/schema'
import { MIN_MINUTE } from '../core/clock'
import type { GameState, ResolvedView } from '../core/contracts'

export const PRESET_PREFIX = 'dev.'

/** names of the dev preset sequences, in content order */
export function devPresets(sequences: Record<string, Action[]> | undefined | null): string[] {
  if (!sequences || typeof sequences !== 'object') return []
  return Object.keys(sequences).filter(k => k.startsWith(PRESET_PREFIX) && Array.isArray(sequences[k]))
}

/** the preset that runs after jumping to `hour` ("dev.<hour>"), or null */
export function hourPreset(hour: HourId, sequences: Record<string, Action[]> | undefined | null): string | null {
  const k = PRESET_PREFIX + hour
  return sequences && Array.isArray(sequences[k]) ? k : null
}

/** a typed game minute: an integer ≥ MIN_MINUTE, else null */
export function parseMinuteInput(text: string): number | null {
  const s = String(text ?? '').trim().replace(/^−/, '-')
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  const m = Math.round(n)
  return m >= MIN_MINUTE ? m : null
}

export interface StateRow {
  key: string
  value: string
}

const list = (a: readonly string[] | undefined) => (a && a.length ? a.join(', ') : '–')

/** read-only rows: hold, each live timer (s), chatQueue, memory, replies, the view's signal */
export function runtimeRows(state: GameState | null | undefined, view: ResolvedView | null | undefined): StateRow[] {
  const st = state ?? null
  const rows: StateRow[] = []
  rows.push({ key: 'hold', value: typeof st?.hold === 'number' && Number.isFinite(st.hold) ? `min ${st.hold}` : '–' })
  const timers = st?.timers && typeof st.timers === 'object' ? Object.entries(st.timers) : []
  if (!timers.length) rows.push({ key: 'timers', value: '–' })
  for (const [k, v] of timers) rows.push({ key: `timer ${k}`, value: typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)} s` : String(v) })
  rows.push({ key: 'chatQueue', value: list(st?.chatQueue) })
  rows.push({ key: 'memory', value: st?.memory?.length ? `${st.memory.length}: ${list(st.memory)}` : '–' })
  const replies = st?.replies && typeof st.replies === 'object' ? Object.entries(st.replies) : []
  rows.push({ key: 'replies', value: replies.length ? replies.map(([m, i]) => `${m}→${i}`).join(', ') : '–' })
  const sig = view?.signal
  rows.push({ key: 'signal', value: typeof sig === 'number' && Number.isFinite(sig) ? `${sig} bars` : 'unrestricted' })
  return rows
}
