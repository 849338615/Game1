/**
 * Gyroscope parallax: deviceorientation → smoothed, clamped -1..1 input, relative to how the iPad was held when
 * tracking started, landscape-aware.
 *
 * Mapping (degrees of tilt → screen axes): portrait uses gamma (left/right) and beta (toward/away). Rotated to
 * landscape, the axes swap: at screen angle 90 (home button / USB-C on the right) screen-x follows beta and screen-y
 * follows -gamma; at 270 the signs flip. The baseline is captured on the first reading and re-captured when the
 * screen rotates, and it drifts slowly toward the current pose so a new resting grip recentres over a few seconds.
 */
export interface Tilt { beta: number; gamma: number }

/** degrees of tilt (from the baseline) that map to full parallax */
export const GYRO_RANGE = 12
/** smoothing time constant (s) */
export const GYRO_SMOOTH = 0.12
/** baseline recentre time constant (s) */
export const GYRO_RECENTER = 6

export function normAngle(a: number): number {
  const r = ((a % 360) + 360) % 360
  return r === 0 ? 0 : r
}

/** tilt in screen axes (degrees): x = right, y = down, for a screen orientation angle (0 / 90 / 180 / 270) */
export function screenTilt(t: Tilt, angle: number): [number, number] {
  const a = Math.round(normAngle(angle) / 90) * 90 % 360
  switch (a) {
    case 90: return [t.beta, -t.gamma]
    case 180: return [-t.gamma, -t.beta]
    case 270: return [-t.beta, t.gamma]
    default: return [t.gamma, t.beta]
  }
}

/** shortest signed difference a - b for angles that wrap at ±180 */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % 360
  if (d > 180) d -= 360
  if (d < -180) d += 360
  return d
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))

export class GyroTracker {
  private base: [number, number] | null = null
  private angle = 0
  private raw: [number, number] = [0, 0]
  private out: [number, number] = [0, 0]
  private fresh = false

  /** feed a deviceorientation reading */
  update(t: Tilt, screenAngle: number): void {
    if (!Number.isFinite(t.beta) || !Number.isFinite(t.gamma)) return
    const a = normAngle(screenAngle)
    if (a !== this.angle) { this.angle = a; this.base = null }
    this.raw = screenTilt(t, a)
    if (!this.base) this.base = [...this.raw]
    this.fresh = true
  }

  /** advance smoothing by dt seconds; returns the parallax input (-1..1) */
  step(dt: number): [number, number] {
    if (!this.base || !this.fresh) return this.out
    const d = Math.max(0, Math.min(0.1, dt))
    const k = 1 - Math.exp(-d / GYRO_SMOOTH)
    const kb = 1 - Math.exp(-d / GYRO_RECENTER)
    for (let i = 0; i < 2; i++) {
      this.base[i] = this.base[i]! + angleDiff(this.raw[i]!, this.base[i]!) * kb
      const target = clamp1(angleDiff(this.raw[i]!, this.base[i]!) / GYRO_RANGE)
      this.out[i] = this.out[i]! + (target - this.out[i]!) * k
    }
    return this.out
  }

  reset(): void {
    this.base = null
    this.out = [0, 0]
    this.fresh = false
  }

  get active(): boolean { return this.fresh }
}
