/**
 * Phone-flashlight beam state (pure): follows its target with a little weight, wobbles like a hand-held
 * light, breathes slightly, flickers (always a faint shimmer; `flicker` 0..1 adds dropouts).
 */
import { clamp, clamp01, hash1, noise1, smoothK } from './math'

export const BEAM_RADIUS = 0.2

export interface Beam {
  on: boolean
  /** frame coords of the drawn centre (with wobble) */
  x: number
  y: number
  /** fraction of frame width */
  radius: number
  /** 0..1 light output (on/off ramp × flicker) */
  intensity: number
}

export class Flashlight {
  on = false
  /** requested centre (frame coords) */
  tx = 0.5
  ty = 0.55
  flicker = 0
  private cx = 0.5
  private cy = 0.55
  private level = 0
  private dropUntil = 0
  private dropDepth = 0
  private nextDropCheck = 0
  private seed = 1

  set(state: { on: boolean; x?: number; y?: number; flicker?: number }): void {
    if (state.on && !this.on) {
      // a short stutter when it clicks on
      this.dropUntil = 0
      this.level = Math.min(this.level, 0.05)
    }
    this.on = !!state.on
    if (Number.isFinite(state.x)) this.tx = clamp(state.x as number, -0.1, 1.1)
    if (Number.isFinite(state.y)) this.ty = clamp(state.y as number, -0.1, 1.1)
    if (Number.isFinite(state.flicker)) this.flicker = clamp01(state.flicker as number)
  }

  moveTo(x: number, y: number): void {
    if (Number.isFinite(x)) this.tx = clamp(x, -0.1, 1.1)
    if (Number.isFinite(y)) this.ty = clamp(y, -0.1, 1.1)
  }

  /** t, dt in seconds */
  update(t: number, dt: number): Beam {
    const k = smoothK(dt, 0.055)
    this.cx += (this.tx - this.cx) * k
    this.cy += (this.ty - this.cy) * k
    const target = this.on ? 1 : 0
    this.level += (target - this.level) * smoothK(dt, this.on ? 0.05 : 0.035)
    if (Math.abs(this.level - target) < 0.002) this.level = target

    // random dropouts: rate grows with `flicker`
    if (t >= this.nextDropCheck) {
      this.nextDropCheck = t + 0.05
      const rate = 0.004 + this.flicker * 0.22
      if (hash1(Math.floor(t * 20) + this.seed * 7777) < rate) {
        this.dropUntil = t + 0.03 + hash1(Math.floor(t * 31)) * (0.05 + this.flicker * 0.12)
        this.dropDepth = 0.25 + hash1(Math.floor(t * 47)) * 0.55 * (0.4 + this.flicker)
      }
    }
    const drop = t < this.dropUntil ? clamp01(this.dropDepth) : 0
    const shimmer = 0.025 * noise1(t * 9, 3) + 0.015 * noise1(t * 23, 5)
    const intensity = clamp01(this.level * (1 - drop) * (1 + shimmer))

    const wob = 0.0035
    const x = this.cx + wob * noise1(t * 0.9, 11) + 0.0015 * noise1(t * 4.1, 12)
    const y = this.cy + wob * 1.2 * noise1(t * 0.8, 13) + 0.0015 * noise1(t * 3.7, 14)
    const radius = BEAM_RADIUS * (1 + 0.018 * noise1(t * 0.6, 17))
    return { on: this.on, x, y, radius, intensity }
  }

  /** beam centre without wobble (for hit tests) */
  get centre(): [number, number] { return [this.cx, this.cy] }
}
