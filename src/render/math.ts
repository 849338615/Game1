/** Small numeric helpers shared by the renderer (pure, no DOM). */

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

export type Ease = (t: number) => number
export const linear: Ease = t => t
export const easeInOutCubic: Ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeInOutSine: Ease = t => -(Math.cos(Math.PI * t) - 1) / 2
export const easeInCubic: Ease = t => t * t * t
export const easeOutCubic: Ease = t => 1 - Math.pow(1 - t, 3)
export const easeInQuad: Ease = t => t * t
export const easeOutQuad: Ease = t => 1 - (1 - t) * (1 - t)

/** derivative of easeInOutCubic (peak 3 at t = 0.5) */
export const easeInOutCubicVel = (t: number): number => (t < 0.5 ? 12 * t * t : 3 * Math.pow(-2 * t + 2, 2))

/** exponential smoothing factor for a time constant (seconds) over dt (seconds) */
export const smoothK = (dt: number, tau: number): number => (tau <= 0 ? 1 : 1 - Math.exp(-dt / tau))

/** deterministic hash of an integer to 0..1 */
export function hash1(n: number): number {
  let x = (n | 0) * 0x27d4eb2d
  x = (x ^ (x >>> 15)) * 0x85ebca6b
  x = (x ^ (x >>> 13)) * 0xc2b2ae35
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/** smooth 1-D value noise in -1..1 */
export function noise1(t: number, seed = 0): number {
  const i = Math.floor(t)
  const f = t - i
  const u = f * f * (3 - 2 * f)
  const a = hash1(i * 7919 + seed * 104729)
  const b = hash1((i + 1) * 7919 + seed * 104729)
  return (a + (b - a) * u) * 2 - 1
}
