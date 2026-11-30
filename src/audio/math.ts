/**
 * Pure audio maths (no Web Audio here, so it is unit-testable in Node).
 *
 * Coordinate conventions (see src/content/schema.ts): azimuth in degrees clockwise from the location's
 * north (0 = front, 90 = right), elevation in degrees (+ up), distance in metres. The Web Audio listener
 * stays fixed at the origin facing -Z with +Y up and +X to the right; turning is done by rotating every
 * source by -yaw instead of rotating the listener.
 */
import type { Occlusion, Placement, Primitive } from '../content/schema'

export const DEG = Math.PI / 180

export interface Vec3 { x: number; y: number; z: number }
export interface Polar { az: number; el: number; dist: number }

export const DEFAULT_DIST = 2

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0
}

/** wrap an angle in degrees to (-180, 180] */
export function wrapDeg(a: number): number {
  if (!Number.isFinite(a)) return 0
  let r = a % 360
  if (r <= -180) r += 360
  else if (r > 180) r -= 360
  return r
}

/** shortest-path interpolation between two angles in degrees (result not wrapped) */
export function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapDeg(b - a) * t
}

/** azimuth of a location-space direction as seen by a listener facing `yaw`, in (-180, 180] */
export function relativeAzimuth(az: number, yaw: number): number {
  return wrapDeg(az - yaw)
}

/** fill in placement defaults (el 0, dist 2 m, dist clamped to >= 0.1 m) */
export function polarOf(p: Placement | undefined, defaultDist = DEFAULT_DIST): Polar {
  if (!p) return { az: 0, el: 0, dist: defaultDist }
  const az = Number.isFinite(p.az) ? p.az : 0
  const el = Number.isFinite(p.el ?? 0) ? clamp(p.el ?? 0, -90, 90) : 0
  const d = p.dist ?? defaultDist
  return { az, el, dist: Number.isFinite(d) ? Math.max(0.1, d) : defaultDist }
}

/** Cartesian position of a location-space placement for a listener facing `yaw` (listener at origin facing -Z). */
export function polarToCartesian(az: number, el: number, dist: number, yaw = 0): Vec3 {
  const rel = (az - yaw) * DEG
  const e = el * DEG
  const h = Math.cos(e) * dist
  return { x: Math.sin(rel) * h, y: Math.sin(e) * dist, z: -Math.cos(rel) * h }
}

/** inverse distance model gain, as the PannerNode computes it */
export function inverseDistanceGain(d: number, ref = 1, rolloff = 1): number {
  const dd = Math.max(d, ref)
  return ref / (ref + rolloff * (dd - ref))
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

export function gainToDb(g: number): number {
  return g <= 0 ? -Infinity : 20 * Math.log10(g)
}

/** occlusion endpoints: 0 = open air, 1 = behind a wall */
export const OCCLUSION_OPEN_HZ = 20000
export const OCCLUSION_WALL_HZ = 350
export const OCCLUSION_WALL_DB = -16

/** lowpass cutoff (log-interpolated) and gain (dB-interpolated) for an occlusion amount 0..1 */
export function occlusionParams(occ: number): { cutoff: number; gainDb: number; gain: number } {
  const o = clamp01(occ)
  const cutoff = OCCLUSION_OPEN_HZ * Math.pow(OCCLUSION_WALL_HZ / OCCLUSION_OPEN_HZ, o)
  const gainDb = OCCLUSION_WALL_DB * o
  return { cutoff, gainDb, gain: dbToGain(gainDb) }
}

/** truthiness of a flag value, matching the condition engine (`!!v`) */
export function flagIsSet(v: Primitive | undefined): boolean {
  return !!v
}

/** numeric occlusion for a placement: a plain number, or flag-linked ({flag, closed, open}) */
export function resolveOcclusion(o: Occlusion | undefined, getFlag: (f: string) => Primitive | undefined): number {
  if (o === undefined) return 0
  if (typeof o === 'number') return clamp01(o)
  if (typeof o === 'object' && o && typeof o.flag === 'string') {
    let v: Primitive | undefined
    try { v = getFlag(o.flag) } catch { v = undefined }
    return clamp01(flagIsSet(v) ? o.open : o.closed)
  }
  return 0
}

/**
 * Gain factor for a layer that is audible only inside a tension range [min, max]: 1 inside, fading
 * linearly to 0 over `soft` tension units outside the range.
 */
export function tensionWindowGain(t: number, range?: [number, number], soft = 0.15): number {
  if (!range) return 1
  let [lo, hi] = range
  if (!Number.isFinite(lo)) lo = 0
  if (!Number.isFinite(hi)) hi = 1
  if (lo > hi) [lo, hi] = [hi, lo]
  const s = Math.max(1e-4, soft)
  if (t < lo) return clamp01(1 - (lo - t) / s)
  if (t > hi) return clamp01(1 - (t - hi) / s)
  return 1
}

/** perceptual taper for 0..1 volume sliders */
export function volumeCurve(v: number): number {
  const c = clamp01(v)
  return c * c
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2
}

export function smoothstep(lo: number, hi: number, v: number): number {
  if (hi === lo) return v >= hi ? 1 : 0
  const t = clamp01((v - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}

/** exponential approach of `current` toward `target` over dt seconds with time constant tau */
export function easeToward(current: number, target: number, dt: number, tau: number): number {
  if (tau <= 0 || dt <= 0) return dt <= 0 ? current : target
  return target + (current - target) * Math.exp(-dt / tau)
}

/** uniform random azimuth in [a, b]; if a > b the range wraps through 360 (e.g. [300, 60]) */
export function randomInAzRange(range: [number, number], rnd: () => number): number {
  const [a, b] = range
  const span = a <= b ? b - a : ((b - a) % 360 + 360) % 360
  return wrapDeg(a + rnd() * span)
}

export function randomInRange(range: [number, number] | undefined, fallback: number, rnd: () => number): number {
  if (!range) return fallback
  const [a, b] = range
  if (!Number.isFinite(a) || !Number.isFinite(b)) return fallback
  return a + rnd() * (b - a)
}

// ----------------------------------------------------------------------------- tension curves

/** heartbeat: beats per minute and loudness for an (eased) tension 0..1 */
export function heartbeatParams(t: number): { bpm: number; gain: number; rate: number } {
  const x = clamp01(t)
  const g = x <= 0.22 ? 0 : Math.pow((x - 0.22) / 0.78, 1.4) * 0.85
  return { bpm: 56 + 52 * x, gain: g, rate: 0.85 + 0.55 * x }
}

/** player's breathing: cycle period (s), loudness and sample playback rate */
export function breathParams(t: number): { period: number; gain: number; rate: number } {
  const x = clamp01(t)
  // quieter and steadier than before: the breath sits under the scene (max 0.34) and is never pitch-shifted
  // audibly (rate 0.97–1.03; the old 0.9–1.25 made the panicked loop sound sped up)
  const g = x <= 0.35 ? 0 : Math.pow((x - 0.35) / 0.65, 1.5) * 0.34
  return { period: 4.6 - 2.4 * x, gain: g, rate: 0.97 + 0.06 * x }
}

/** sub-bass drone loudness */
export function droneGain(t: number): number {
  const x = clamp01(t)
  return x <= 0.12 ? 0 : Math.pow((x - 0.12) / 0.88, 2) * 0.32
}

/** global thinning of the ambience bus as tension rises (layers' own windows come on top) */
export function ambienceThinning(t: number): number {
  const x = clamp01(t)
  return 1 - 0.4 * x * x
}

/** Estimated duration of a voice line with no audio file (Chinese: ~4.5 characters/s + lead-out). */
export function estimateLineDuration(text: string): number {
  const chars = [...text.replace(/\s+/g, '')].length
  return clamp(chars / 4.5 + 0.8, 1.6, 20)
}

// ----------------------------------------------------------------------------- additions (reverb, glides, sync)

/**
 * Reverb send of a sound: PA-routed → 0 (the PA chain has its own space); else an explicit level (sound action
 * `reverb`), else Sound.reverb, else the default: positional 1, sfx / voice beds 0.5, other beds 0.
 */
export function soundSendLevel(o: { pa?: boolean; reverb?: number; soundReverb?: number; positional: boolean; bus: string }): number {
  if (o.pa) return 0
  const pick = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : undefined)
  return pick(o.reverb) ?? pick(o.soundReverb) ?? (o.positional ? 1 : o.bus === 'sfx' || o.bus === 'voice' ? 0.5 : 0)
}

/** a point on a glide from `a` to `b` at t (0..1): azimuth on the shortest arc, elevation and distance linear */
export function glidePolar(a: Polar, b: Polar, t: number): Polar {
  const k = clamp01(t)
  return {
    az: wrapDeg(lerpAngle(a.az, b.az, k)),
    el: a.el + (b.el - a.el) * k,
    dist: a.dist + (b.dist - a.dist) * k,
  }
}

/** the player's breath loop clock: position = ((now − t0) · rate) mod period */
export interface BreathClock { t0: number; rate: number; period: number }

/** offset into a breath-synced loop of `duration` s at audio time `now`: ((now − t0) · rate) mod duration */
export function breathSyncOffset(clock: BreathClock, now: number, duration: number): number {
  if (!(duration > 0) || !Number.isFinite(clock.t0) || !Number.isFinite(clock.rate)) return 0
  const pos = (now - clock.t0) * clock.rate
  return ((pos % duration) + duration) % duration
}

/** weight of the tense breath sample against the normal one: smoothstep(0.5, 0.8, t) */
export function tenseBreathMix(t: number): number {
  // the panicked take only at real peaks; the calm one carries ordinary unease
  return smoothstep(0.65, 0.92, t)
}

/**
 * Habituation: a breath you have heard for a while fades from attention. After 10 s of continuous audible breathing
 * the layer eases down to 40 % by 30 s; `sustain` falls back at 2× speed while the breath is quiet, so the next
 * scare starts fresh.
 */
export function breathHabituation(sustain: number): number {
  return 1 - 0.6 * smoothstep(10, 30, sustain)
}
