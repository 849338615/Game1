/**
 * Voice line routing (pure): where a line sits, how wet it is, how occluded, and which filter chain it goes
 * through, from its `at` / `fx` / `reverb` / `occlusion` / `to` / `move` fields (schema §2.6).
 *
 *   fx        position                        send (reverb) default      occlusion default   filters
 *   pa        PA chain from the speakers      — (the PA chain's IR)      0                   PA chain
 *   whisper   close behind (or `at`, ≤ 0.6 m)  0.08                        0                   whisper (+ wobble)
 *   phone     unpositioned                    0                           0                   phone band
 *   muffled   `at` or unpositioned            0.7 positioned / 0.3        0.8                 —
 *   glass     `at` or unpositioned            0.6 positioned / 0.3        0.62                180 Hz HP + 2.4 kHz +3 dB
 *   curtain   `at` or unpositioned            1 positioned / 0.3          0.3                 — (occlusion only)
 *   speaker   `at` (default az 0, 0.7 m)      0.15                        0                   phone band, panned
 *   none      `at` → positional, 'inner' → in-head, else centre: 1 / 0 / 0.3
 * `reverb` and `occlusion` on the line override the defaults. `to` + `move` glide a positioned line.
 */
import type { Placement, VoiceLine } from '../content/schema'
import { clamp01, polarOf, type Polar } from './math'

export type VoiceFx = 'none' | 'pa' | 'whisper' | 'phone' | 'muffled' | 'glass' | 'curtain' | 'speaker'
export type VoiceFilters = 'whisper' | 'phone' | 'glass' | null

/** occlusion a material fx applies when the line sets none */
export const FX_OCCLUSION: Readonly<Partial<Record<VoiceFx, number>>> = { muffled: 0.8, glass: 0.62, curtain: 0.3 }

export interface VoiceRouting {
  fx: VoiceFx
  pa: boolean
  polar: Polar | null
  /** glide target (positioned lines with `to` and `move` > 0) */
  to: Polar | null
  move: number
  sendLevel: number
  occlusion: number
  gainMul: number
  filters: VoiceFilters
  wobble?: { depth: number; rate: number }
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function voiceRouting(line: VoiceLine): VoiceRouting {
  const fx: VoiceFx = (line.fx as VoiceFx | undefined) ?? (line.at === 'pa' ? 'pa' : 'none')
  const at: Placement | undefined = typeof line.at === 'object' && line.at ? line.at : undefined
  const send = (d: number) => (num(line.reverb) ? clamp01(line.reverb) : d)
  const occ = (d: number) => (num(line.occlusion) ? clamp01(line.occlusion) : d)
  const r: VoiceRouting = { fx, pa: false, polar: null, to: null, move: 0, sendLevel: 0.3, occlusion: occ(0), gainMul: 1, filters: null }
  if (line.at === 'pa' || fx === 'pa') {
    r.pa = true
    r.sendLevel = 0
  } else if (fx === 'whisper') {
    const base = at ? polarOf(at) : { az: 155, el: 5, dist: 0.35 }
    r.polar = { az: base.az, el: base.el, dist: Math.min(base.dist, 0.6) }
    r.wobble = { depth: 22, rate: 0.11 }
    r.filters = 'whisper'
    r.sendLevel = send(0.08)
  } else if (fx === 'phone') {
    r.filters = 'phone'
    r.sendLevel = send(0)
  } else if (fx === 'muffled') {
    r.polar = at ? polarOf(at) : null
    r.occlusion = occ(FX_OCCLUSION.muffled!)
    r.gainMul = 1.7
    r.sendLevel = send(r.polar ? 0.7 : 0.3)
  } else if (fx === 'glass') {
    r.polar = at ? polarOf(at) : null
    r.occlusion = occ(FX_OCCLUSION.glass!)
    r.gainMul = 1.45
    r.filters = 'glass'
    r.sendLevel = send(r.polar ? 0.6 : 0.3)
  } else if (fx === 'curtain') {
    r.polar = at ? polarOf(at) : null
    r.occlusion = occ(FX_OCCLUSION.curtain!)
    r.gainMul = 1.15
    r.sendLevel = send(r.polar ? 1 : 0.3)
  } else if (fx === 'speaker') {
    r.polar = polarOf(at ?? { az: 0, dist: 0.7 }, 0.7)
    r.filters = 'phone'
    r.sendLevel = send(0.15)
  } else if (at) {
    r.polar = polarOf(at)
    r.sendLevel = send(1)
  } else if (line.at === 'inner') {
    r.sendLevel = send(0)
  } else {
    r.sendLevel = send(0.3)
  }
  if (r.polar && line.to && num(line.move) && line.move > 0) {
    r.to = polarOf(line.to, r.polar.dist)
    r.move = line.move
  }
  return r
}
