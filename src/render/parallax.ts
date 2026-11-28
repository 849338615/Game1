/**
 * Parallax motion (pure): a slow Lissajous drift (the "living photograph" baseline) plus smoothed
 * gyro/touch input, clamped to a unit disc and scaled to MAX_OFFSET of the frame. A gain ramps the whole
 * thing down during clip playback so video hand-offs line up with the still.
 */
import { clamp, smoothK } from './math'

/** maximum displacement at the extremes of the depth range, fraction of frame width */
export const MAX_OFFSET = 0.015
/** overscan zoom so displaced edges never show */
export const OVERSCAN_ZOOM = 1 + MAX_OFFSET * 2.6

export class ParallaxMotion {
  private inX = 0
  private inY = 0
  private tx = 0
  private ty = 0
  private gain = 1
  private gainTarget = 1
  private gainTau = 0.25
  x = 0
  y = 0

  setInput(x: number, y: number): void {
    this.tx = clamp(Number.isFinite(x) ? x : 0, -1, 1)
    this.ty = clamp(Number.isFinite(y) ? y : 0, -1, 1)
  }

  /** ramp overall parallax (0 during clips, 1 at rest) */
  setGain(g: number, tauSec = 0.25): void {
    this.gainTarget = clamp(g, 0, 1)
    this.gainTau = tauSec
  }

  /** advance; t = seconds since start, dt = seconds since last update */
  update(t: number, dt: number): void {
    const k = smoothK(dt, 0.22)
    this.inX += (this.tx - this.inX) * k
    this.inY += (this.ty - this.inY) * k
    this.gain += (this.gainTarget - this.gain) * smoothK(dt, this.gainTau)
    const dx = 0.62 * Math.sin((2 * Math.PI * t) / 17.3) + 0.18 * Math.sin((2 * Math.PI * t) / 6.1 + 0.7)
    const dy = 0.45 * Math.sin((2 * Math.PI * t) / 23.7 + 1.3) + 0.12 * Math.sin((2 * Math.PI * t) / 8.3 + 2.1)
    let vx = dx * 0.55 + this.inX
    let vy = dy * 0.55 + this.inY
    const len = Math.hypot(vx, vy)
    if (len > 1) { vx /= len; vy /= len }
    this.x = vx * MAX_OFFSET * this.gain
    // vertical travel reads stronger on screen; keep it smaller (frame-height units)
    this.y = vy * MAX_OFFSET * 0.7 * this.gain
  }
}
