/**
 * Optional audio debug surface. The AudioEngine contract only guarantees debugSources(); the real engine
 * (src/audio) also has debugInfo / debugBuses / debugMute / debugSolo. Everything here is feature-detected and
 * wrapped so a missing or throwing method degrades to "not available" instead of breaking a panel.
 */
import type { AudioEngine } from '../core/contracts'

export interface AudioInfoLite {
  state?: string
  unlocked?: boolean
  yaw?: number
  space?: string | null
  location?: string | null
  sources?: number
  streams?: number
  media?: { busy: number; playing: number; total: number } | null
  buffers?: { bytes: number; count: number; budget: number; pending: number; failed: number } | null
  tension?: { target: number; value: number; heartbeat: string; breath: string; drone: boolean; bpm: number } | null
  pools?: number
  sampleRate?: number
}

interface MaybeDebug {
  debugInfo?: () => unknown
  debugBuses?: () => unknown
  debugMute?: (key: string, muted: boolean) => void
  debugSolo?: (key: string | null) => void
}

export interface AudioDebug {
  readonly canSolo: boolean
  readonly canMute: boolean
  info(): AudioInfoLite | null
  buses(): Record<string, number> | null
  solo(key: string | null): void
  mute(key: string, muted: boolean): void
}

export function audioDebug(audio: AudioEngine | null | undefined): AudioDebug {
  const a = (audio ?? {}) as MaybeDebug
  const info = typeof a.debugInfo === 'function' ? () => a.debugInfo!() : null
  const buses = typeof a.debugBuses === 'function' ? () => a.debugBuses!() : null
  const mute = typeof a.debugMute === 'function' ? (k: string, m: boolean) => a.debugMute!(k, m) : null
  const solo = typeof a.debugSolo === 'function' ? (k: string | null) => a.debugSolo!(k) : null
  let failed = false
  const guard = <T>(f: () => T, fallback: T): T => {
    try { return f() } catch (e) {
      if (!failed) { failed = true; console.warn('[dev] audio debug call failed', e) }
      return fallback
    }
  }
  return {
    canSolo: !!solo,
    canMute: !!mute,
    info: () => (info ? guard(() => {
      const v = info()
      return v && typeof v === 'object' ? (v as AudioInfoLite) : null
    }, null) : null),
    buses: () => (buses ? guard(() => {
      const v = buses()
      if (!v || typeof v !== 'object') return null
      const out: Record<string, number> = {}
      for (const [k, n] of Object.entries(v as Record<string, unknown>)) if (typeof n === 'number' && Number.isFinite(n)) out[k] = n
      return out
    }, null) : null),
    solo: key => { if (solo) guard(() => solo(key), undefined) },
    mute: (key, m) => { if (mute) guard(() => mute(key, m), undefined) },
  }
}

export const BUS_COLORS: Record<string, string> = {
  amb: '#3fd0c9',
  sfx: '#ffa53a',
  voice: '#ff5fb0',
  music: '#a98bff',
  ui: '#9aa3ad',
}

export function busColor(bus: string): string {
  return BUS_COLORS[bus] ?? '#dddddd'
}
