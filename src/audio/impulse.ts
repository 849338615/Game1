/**
 * Procedural impulse responses (pure: returns Float32Array channels, so it runs in Node tests too).
 *
 * Model: a diffuse tail of exponentially decaying noise, split into three bands (< ~300 Hz, mid, > ~3 kHz)
 * that each decay with their own RT60 (frequency-dependent absorption), after a pre-delay and a short
 * build-up, plus discrete early reflections, and per-space extras (corridor flutter echo, rooftop slapback).
 * Two independent noise channels (mixed by `width`) give a decorrelated stereo tail.
 *
 * The engine generates IRs at the AudioContext's sample rate (ConvolverNode requires a matching rate;
 * iPads run at 48 kHz) and caches them per space.
 */
import type { SpaceId } from '../content/schema'
import { mulberry32, type Rng } from './scheduler'

export interface SpaceParams {
  /** mid-band reverberation time (s) to -60 dB */
  rt60: number
  /** RT60 multipliers for the low (< ~300 Hz) and high (> ~3 kHz) bands */
  lowMul: number
  highMul: number
  /** initial amplitude of the low / high bands relative to mid (tone colour of the space) */
  lowGain: number
  highGain: number
  /** seconds before the first reflection */
  preDelay: number
  /** diffuse tail build-up time constant (s) */
  buildUp: number
  early: { count: number; spread: number; gain: number }
  /** flutter echo between parallel hard walls (period = 2 * wall distance / 343) */
  flutter?: { period: number; length: number; gain: number }
  /** a single late echo from a distant surface */
  slapback?: { delay: number; gain: number }
  /** reverb return level for this space (the convolver itself is power-normalised) */
  wet: number
  /** stereo decorrelation 0 (mono tail) .. 1 (independent channels) */
  width: number
}

/** per-space acoustic table. `dry` has no reverb at all. */
export const SPACES: Record<SpaceId, SpaceParams | null> = {
  // small dorm room: bunks, curtains, quilts -> short and dark
  room: { rt60: 0.45, lowMul: 1.15, highMul: 0.5, lowGain: 1.1, highGain: 0.55, preDelay: 0.004, buildUp: 0.006, early: { count: 8, spread: 0.022, gain: 0.5 }, wet: 0.24, width: 0.8 },
  // long tiled corridor: long tail and a flutter echo between the side walls (~2.3 m)
  corridor: { rt60: 1.6, lowMul: 1.15, highMul: 0.7, lowGain: 1, highGain: 0.85, preDelay: 0.012, buildUp: 0.02, early: { count: 12, spread: 0.045, gain: 0.6 }, flutter: { period: 0.0135, length: 0.42, gain: 0.32 }, wet: 0.42, width: 0.9 },
  // 水房: hard tile and water, bright and long
  washroom: { rt60: 2.2, lowMul: 0.95, highMul: 0.88, lowGain: 0.9, highGain: 1.15, preDelay: 0.01, buildUp: 0.015, early: { count: 14, spread: 0.035, gain: 0.75 }, wet: 0.5, width: 0.9 },
  // toilet block: tiled stalls
  toilet: { rt60: 1.3, lowMul: 1, highMul: 0.75, lowGain: 1, highGain: 0.95, preDelay: 0.006, buildUp: 0.01, early: { count: 10, spread: 0.025, gain: 0.65 }, wet: 0.38, width: 0.85 },
  // concrete stairwell: the longest tail, slightly dark
  stairwell: { rt60: 2.8, lowMul: 1.2, highMul: 0.62, lowGain: 1.05, highGain: 0.8, preDelay: 0.02, buildUp: 0.03, early: { count: 16, spread: 0.06, gain: 0.6 }, wet: 0.5, width: 0.95 },
  // 宿管 office: small, furnished
  office: { rt60: 0.5, lowMul: 1.1, highMul: 0.6, lowGain: 1.05, highGain: 0.65, preDelay: 0.005, buildUp: 0.007, early: { count: 8, spread: 0.02, gain: 0.45 }, wet: 0.2, width: 0.8 },
  // balcony: mostly open air
  balcony: { rt60: 0.3, lowMul: 0.9, highMul: 0.6, lowGain: 0.9, highGain: 0.7, preDelay: 0.003, buildUp: 0.004, early: { count: 3, spread: 0.015, gain: 0.3 }, wet: 0.11, width: 1 },
  // laundry area: concrete, machines
  laundry: { rt60: 0.9, lowMul: 1.05, highMul: 0.75, lowGain: 1, highGain: 0.85, preDelay: 0.008, buildUp: 0.012, early: { count: 10, spread: 0.03, gain: 0.55 }, wet: 0.3, width: 0.85 },
  // basement storage: low ceiling, boomy and dark
  basement: { rt60: 1.8, lowMul: 1.35, highMul: 0.5, lowGain: 1.4, highGain: 0.5, preDelay: 0.015, buildUp: 0.025, early: { count: 12, spread: 0.05, gain: 0.55 }, wet: 0.42, width: 0.9 },
  // rooftop: open, with a faint slapback from the next building
  rooftop: { rt60: 0.25, lowMul: 0.9, highMul: 0.6, lowGain: 0.9, highGain: 0.7, preDelay: 0.002, buildUp: 0.003, early: { count: 2, spread: 0.01, gain: 0.2 }, slapback: { delay: 0.13, gain: 0.22 }, wet: 0.12, width: 1 },
  // outside: nearly dry
  outside: { rt60: 0.2, lowMul: 0.9, highMul: 0.5, lowGain: 0.9, highGain: 0.6, preDelay: 0.002, buildUp: 0.003, early: { count: 1, spread: 0.01, gain: 0.15 }, wet: 0.06, width: 1 },
  dry: null,
}

export function spaceParams(space: SpaceId | string | null | undefined): SpaceParams | null {
  if (!space) return null
  return (SPACES as Record<string, SpaceParams | null>)[space] ?? null
}

const LN1000 = Math.log(1000) // 60 dB
const MAX_SECONDS = 4.5

/** number of samples the IR for these parameters will have */
export function irLength(p: SpaceParams, sampleRate: number): number {
  const longest = p.rt60 * Math.max(1, p.lowMul, p.highMul)
  const extra = Math.max(p.slapback ? p.slapback.delay + 0.05 : 0, p.flutter ? p.flutter.length : 0)
  const sec = Math.min(MAX_SECONDS, p.preDelay + Math.max(longest, extra) + 0.03)
  return Math.max(16, Math.ceil(sec * sampleRate))
}

// ----------------------------------------------------------------------------- filters (pure)

function onePoleCoef(fc: number, sr: number): number {
  return Math.exp((-2 * Math.PI * Math.min(fc, sr * 0.45)) / sr)
}

/** 12 dB/oct lowpass made of two cascaded one-pole filters */
export function lowpass2(x: Float32Array, fc: number, sr: number): Float32Array {
  const a = onePoleCoef(fc, sr)
  const b = 1 - a
  const y = new Float32Array(x.length)
  let s1 = 0
  let s2 = 0
  for (let i = 0; i < x.length; i++) {
    s1 = b * x[i]! + a * s1
    s2 = b * s1 + a * s2
    y[i] = s2
  }
  return y
}

/** split into low / mid / high bands whose sum is exactly the input */
export function splitBands(x: Float32Array, sr: number, lowHz = 300, highHz = 3000): { low: Float32Array; mid: Float32Array; high: Float32Array } {
  const low = lowpass2(x, lowHz, sr)
  const lpHigh = lowpass2(x, highHz, sr)
  const mid = new Float32Array(x.length)
  const high = new Float32Array(x.length)
  for (let i = 0; i < x.length; i++) {
    mid[i] = lpHigh[i]! - low[i]!
    high[i] = x[i]! - lpHigh[i]!
  }
  return { low, mid, high }
}

/** add a short smoothed spike (avoids single-sample clicks) */
function addSpike(ch: Float32Array, at: number, amp: number, kernel: readonly number[]): void {
  const half = (kernel.length - 1) >> 1
  for (let k = 0; k < kernel.length; k++) {
    const i = at + k - half
    if (i >= 0 && i < ch.length) ch[i] = ch[i]! + amp * kernel[k]!
  }
}

const SPIKE3 = [0.25, 0.5, 0.25]
const SPIKE5 = [0.1, 0.22, 0.36, 0.22, 0.1]

function noise(n: number, rnd: Rng): Float32Array {
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = (rnd() + rnd() + rnd() - 1.5) * 1.15 // ~gaussian-ish, unit-ish variance
  return x
}

function seedOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** generate a stereo impulse response for a space. Deterministic for a given seed. */
export function generateImpulse(p: SpaceParams, sampleRate: number, seed: number | string = 1): Float32Array[] {
  const sr = sampleRate
  const n = irLength(p, sr)
  const baseSeed = typeof seed === 'string' ? seedOf(seed) : seed >>> 0
  const pre = Math.round(p.preDelay * sr)
  const rtLow = Math.max(0.01, p.rt60 * p.lowMul)
  const rtMid = Math.max(0.01, p.rt60)
  const rtHigh = Math.max(0.01, p.rt60 * p.highMul)
  const kLow = LN1000 / (rtLow * sr)
  const kMid = LN1000 / (rtMid * sr)
  const kHigh = LN1000 / (rtHigh * sr)
  const kBuild = 1 / Math.max(1, p.buildUp * sr)

  const raw: Float32Array[] = []
  for (let c = 0; c < 2; c++) {
    const rnd = mulberry32(baseSeed * 31 + c * 7919 + 17)
    const x = noise(n, rnd)
    const { low, mid, high } = splitBands(x, sr)
    const out = new Float32Array(n)
    for (let i = pre; i < n; i++) {
      const t = i - pre
      const build = 1 - Math.exp(-t * kBuild)
      out[i] = build * (
        p.lowGain * low[i]! * Math.exp(-t * kLow) +
        mid[i]! * Math.exp(-t * kMid) +
        p.highGain * high[i]! * Math.exp(-t * kHigh))
    }
    // early reflections (different per channel)
    const er = mulberry32(baseSeed * 131 + c * 104729 + 3)
    for (let r = 0; r < p.early.count; r++) {
      const dt = Math.pow(er(), 1.3) * p.early.spread
      const idx = pre + Math.round(dt * sr)
      const amp = p.early.gain * Math.exp(-LN1000 * dt / rtMid) * (0.55 + 0.45 * er()) * (er() < 0.5 ? -1 : 1)
      addSpike(out, idx, amp * 2.2, SPIKE3)
    }
    // flutter echo: lateral, so alternate emphasis between the ears
    if (p.flutter && p.flutter.period > 0) {
      const fr = mulberry32(baseSeed * 977 + c)
      const per = p.flutter.period
      const count = Math.floor(p.flutter.length / per)
      for (let k = 1; k <= count; k++) {
        const tt = p.preDelay + k * per
        const idx = Math.round(tt * sr)
        const side = (k + c) % 2 === 0 ? 1 : 0.55
        const amp = p.flutter.gain * Math.exp(-3 * (k * per) / p.flutter.length) * side * (0.85 + 0.3 * fr())
        addSpike(out, idx, amp * 2, SPIKE5)
      }
    }
    // slapback: a soft, slightly smeared copy of the onset
    if (p.slapback && p.slapback.gain > 0) {
      const sr2 = mulberry32(baseSeed * 523 + c * 11)
      const at = Math.round((p.slapback.delay + c * 0.0015) * sr)
      const len = Math.round(0.012 * sr)
      const burst = new Float32Array(len)
      for (let i = 0; i < len; i++) burst[i] = (sr2() * 2 - 1) * Math.exp(-i / (len / 4))
      const soft = lowpass2(burst, 2500, sr)
      for (let i = 0; i < len && at + i < n; i++) out[at + i] = out[at + i]! + soft[i]! * p.slapback.gain * 3
    }
    raw.push(out)
  }

  // stereo width
  const w = Math.min(1, Math.max(0, p.width))
  const L = raw[0]!
  const R = raw[1]!
  if (w < 1) for (let i = 0; i < n; i++) R[i] = w * R[i]! + (1 - w) * L[i]!

  // fade out the very end (no truncation click) and peak-normalise
  const fade = Math.max(8, Math.round(n * 0.08))
  let peak = 0
  for (const ch of raw) {
    for (let i = 0; i < fade; i++) {
      const idx = n - fade + i
      ch[idx] = ch[idx]! * 0.5 * (1 + Math.cos((Math.PI * i) / fade))
    }
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(ch[i]!))
  }
  if (peak > 0) {
    const g = 0.95 / peak
    for (const ch of raw) for (let i = 0; i < n; i++) ch[i] = ch[i]! * g
  }
  return raw
}

/** short, bright, metallic IR for the PA horn speakers (cabinet resonances + a tiny tin room) */
export function generatePaImpulse(sampleRate: number, seed = 7): Float32Array[] {
  const sr = sampleRate
  const n = Math.round(0.32 * sr)
  const out: Float32Array[] = []
  const modes = [
    { f: 930, d: 0.05, a: 0.5 },
    { f: 1870, d: 0.065, a: 0.42 },
    { f: 2650, d: 0.04, a: 0.35 },
    { f: 3420, d: 0.03, a: 0.25 },
    { f: 1240, d: 0.08, a: 0.2 },
  ]
  for (let c = 0; c < 2; c++) {
    const rnd = mulberry32(seed * 13 + c * 101)
    const x = noise(n, rnd)
    const { mid, high } = splitBands(x, sr, 400, 3500)
    const ch = new Float32Array(n)
    const k = LN1000 / (0.24 * sr)
    for (let i = 0; i < n; i++) {
      const env = Math.exp(-i * k) * (1 - Math.exp(-i / (0.001 * sr)))
      ch[i] = env * (mid[i]! * 0.8 + high[i]! * 0.35)
    }
    for (const m of modes) {
      const ph = rnd() * Math.PI * 2
      const fd = m.f * (1 + (c ? 0.004 : -0.004))
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ch[i] = ch[i]! + m.a * Math.exp(-t / m.d) * Math.sin(2 * Math.PI * fd * t + ph) * 0.35
      }
    }
    addSpike(ch, 0, 1.6, SPIKE3)
    addSpike(ch, Math.round((0.009 + c * 0.0013) * sr), 0.7, SPIKE3)
    addSpike(ch, Math.round((0.017 + c * 0.0021) * sr), 0.45, SPIKE3)
    const fade = Math.round(n * 0.2)
    for (let i = 0; i < fade; i++) ch[n - fade + i] = ch[n - fade + i]! * 0.5 * (1 + Math.cos((Math.PI * i) / fade))
    out.push(ch)
  }
  let peak = 0
  for (const ch of out) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(ch[i]!))
  if (peak > 0) for (const ch of out) for (let i = 0; i < n; i++) ch[i] = (ch[i]! / peak) * 0.95
  return out
}

/**
 * Estimate RT60 from an impulse response by Schroeder backward integration (T20 extrapolated to 60 dB).
 * Returns NaN if the response never decays 25 dB.
 */
export function estimateRt60(h: Float32Array, sampleRate: number, fromDb = -5, toDb = -25): number {
  const n = h.length
  const edc = new Float64Array(n)
  let acc = 0
  for (let i = n - 1; i >= 0; i--) {
    acc += h[i]! * h[i]!
    edc[i] = acc
  }
  const total = edc[0]!
  if (!(total > 0)) return NaN
  let i1 = -1
  let i2 = -1
  for (let i = 0; i < n; i++) {
    const db = 10 * Math.log10(edc[i]! / total)
    if (i1 < 0 && db <= fromDb) i1 = i
    if (db <= toDb) { i2 = i; break }
  }
  if (i1 < 0 || i2 < 0 || i2 <= i1) return NaN
  return ((i2 - i1) / sampleRate) * (60 / (fromDb - toDb))
}
