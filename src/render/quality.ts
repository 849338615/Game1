/**
 * Quality levels and the 'auto' controller (pure). Auto measures frame intervals and steps the backing-store
 * scale down when frames are slow, back up after a long run of good frames, with hysteresis and a back-off
 * that blocks re-raising a level that just proved too slow.
 */
export type QualityMode = 'auto' | 'high' | 'medium' | 'low'
export type QualityLevel = 'high' | 'medium' | 'low'

export const QUALITY_SCALE: Record<QualityLevel, number> = { high: 1, medium: 0.75, low: 0.55 }
const LEVELS: QualityLevel[] = ['high', 'medium', 'low']

export interface QualityOptions {
  /** target frame interval (ms) */
  target?: number
  /** average interval above target × this → step down */
  downRatio?: number
  /** average interval below target × this → may step up */
  upRatio?: number
  /** ms of slow frames before stepping down */
  downAfter?: number
  /** ms of good frames before stepping up */
  upAfter?: number
  /** ms after any change during which nothing changes */
  cooldown?: number
  /** ms a level stays blocked after it was stepped down from */
  blockFor?: number
}

export class QualityController {
  mode: QualityMode = 'auto'
  level: QualityLevel = 'high'
  private avg = 0
  private slowMs = 0
  private goodMs = 0
  private lastChange = -Infinity
  private blockedUntil: Record<QualityLevel, number> = { high: 0, medium: 0, low: 0 }
  private o: Required<QualityOptions>

  constructor(opts: QualityOptions = {}) {
    this.o = {
      target: 1000 / 60, downRatio: 1.28, upRatio: 1.08, downAfter: 1500, upAfter: 8000, cooldown: 3000, blockFor: 60000,
      ...opts,
    }
  }

  get scale(): number { return QUALITY_SCALE[this.level] }

  setMode(mode: QualityMode, now = 0): void {
    this.mode = mode
    if (mode !== 'auto') this.level = mode
    this.slowMs = 0
    this.goodMs = 0
    this.avg = 0
    this.lastChange = now
  }

  /** feed one frame interval; returns true when the level changed */
  sample(dtMs: number, now: number): boolean {
    if (this.mode !== 'auto') return false
    // ignore hiccups from tab switches, GC pauses and the first frame after a resize
    if (!(dtMs > 0) || dtMs > 250) return false
    this.avg = this.avg === 0 ? dtMs : this.avg + (dtMs - this.avg) * 0.08
    if (now - this.lastChange < this.o.cooldown) return false
    const t = this.o.target
    if (this.avg > t * this.o.downRatio) {
      this.slowMs += dtMs
      this.goodMs = 0
    } else if (this.avg < t * this.o.upRatio) {
      this.goodMs += dtMs
      this.slowMs = Math.max(0, this.slowMs - dtMs)
    } else {
      this.slowMs = Math.max(0, this.slowMs - dtMs * 0.5)
      this.goodMs = 0
    }
    const i = LEVELS.indexOf(this.level)
    if (this.slowMs >= this.o.downAfter && i < LEVELS.length - 1) {
      this.blockedUntil[this.level] = now + this.o.blockFor
      return this.change(LEVELS[i + 1]!, now)
    }
    if (this.goodMs >= this.o.upAfter && i > 0) {
      const up = LEVELS[i - 1]!
      if (now >= this.blockedUntil[up]) return this.change(up, now)
      this.goodMs = 0
    }
    return false
  }

  private change(level: QualityLevel, now: number): boolean {
    this.level = level
    this.lastChange = now
    this.slowMs = 0
    this.goodMs = 0
    this.avg = 0
    return true
  }

  label(): string {
    return this.mode === 'auto' ? `auto:${this.level}` : this.level
  }
}
