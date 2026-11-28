/**
 * Screen effects (pure, time-based). `start` returns a promise resolved by a timer (never by frames), so a
 * hidden tab or a stalled render loop can't block the story sequencer. `sample(now)` gives the uniforms.
 */
import type { EffectKind } from '../core/contracts'
import { clamp01, hash1, noise1, smoothstep } from './math'

export interface FxUniforms {
  /** additive white 0..1 */
  white: number
  /** multiply-to-black 0..1 (fadeOut / blackout / fadeIn combined) */
  fade: number
  /** screen-uv shake offset */
  shakeX: number
  shakeY: number
  glitch: number
  /** breath fog amount and its 0..1 phase */
  breath: number
  breathT: number
  /** extra vignette from heartbeat */
  heart: number
}

interface Running {
  kind: EffectKind
  t0: number
  dur: number
  strength: number
  from: number
  resolve: () => void
  timer: ReturnType<typeof setTimeout> | null
}

export const DEFAULT_DUR: Record<EffectKind, number> = {
  flash: 320, shake: 650, breath: 2200, blackout: 1400, glitch: 520, heartbeat: 2500, fadeIn: 1000, fadeOut: 1000,
}

export class Effects {
  private running = new Map<EffectKind, Running>()
  /** persistent black level left by fadeOut (until fadeIn / resetFade) */
  private holdFade = 0

  constructor(private now: () => number = () => performance.now()) {}

  start(kind: EffectKind, dur?: number, strength?: number): Promise<void> {
    const prev = this.running.get(kind)
    const t = this.now()
    let from = this.holdFade
    if (prev) {
      // restarting fades continue from where the previous one is
      if (kind === 'fadeIn' || kind === 'fadeOut') from = this.fadeLevel(t)
      this.finish(prev)
    }
    const d = Math.max(16, Number.isFinite(dur) ? (dur as number) : DEFAULT_DUR[kind])
    const s = Number.isFinite(strength) ? Math.max(0, strength as number) : 1
    if (kind === 'fadeIn' || kind === 'fadeOut') {
      // the other direction is superseded
      const other = this.running.get(kind === 'fadeIn' ? 'fadeOut' : 'fadeIn')
      if (other) { from = this.fadeLevel(t); this.finish(other) }
    }
    return new Promise<void>(resolve => {
      const r: Running = { kind, t0: t, dur: d, strength: s, from, resolve, timer: null }
      r.timer = setTimeout(() => this.finish(r), d)
      this.running.set(kind, r)
    })
  }

  /** immediately clear a persistent fadeOut (used by explicit 'black'/'fade' scene changes) */
  resetFade(): void {
    this.holdFade = 0
    const r = this.running.get('fadeOut')
    if (r) this.finish(r)
  }

  get faded(): number { return this.holdFade }

  private finish(r: Running): void {
    if (r.timer) clearTimeout(r.timer)
    r.timer = null
    if (this.running.get(r.kind) === r) this.running.delete(r.kind)
    if (r.kind === 'fadeOut') this.holdFade = 1
    if (r.kind === 'fadeIn') this.holdFade = 0
    r.resolve()
  }

  private fadeLevel(t: number): number {
    const fo = this.running.get('fadeOut')
    if (fo) return fo.from + (1 - fo.from) * smoothstep(0, 1, (t - fo.t0) / fo.dur)
    const fi = this.running.get('fadeIn')
    if (fi) return fi.from * (1 - smoothstep(0, 1, (t - fi.t0) / fi.dur))
    return this.holdFade
  }

  active(): boolean { return this.running.size > 0 || this.holdFade > 0 }

  sample(t: number = this.now()): FxUniforms {
    const u: FxUniforms = { white: 0, fade: this.fadeLevel(t), shakeX: 0, shakeY: 0, glitch: 0, breath: 0, breathT: 0, heart: 0 }
    for (const r of this.running.values()) {
      const p = clamp01((t - r.t0) / r.dur)
      const ms = t - r.t0
      switch (r.kind) {
        case 'flash': {
          const a = p < 0.06 ? p / 0.06 : Math.exp(-(p - 0.06) * 5.5)
          u.white = Math.max(u.white, clamp01(a * r.strength * (1 - smoothstep(0.85, 1, p))))
          break
        }
        case 'shake': {
          const amp = 0.011 * r.strength * Math.pow(1 - p, 1.6)
          u.shakeX += amp * noise1(ms * 0.045, 21)
          u.shakeY += amp * 0.8 * noise1(ms * 0.05, 22)
          break
        }
        case 'breath': {
          u.breath = Math.max(u.breath, r.strength * smoothstep(0, 0.12, p) * (1 - smoothstep(0.55, 1, p)))
          u.breathT = p
          break
        }
        case 'blackout': {
          const out = Math.min(250, r.dur * 0.25)
          const level = ms < r.dur - out ? 1 : 1 - smoothstep(r.dur - out, r.dur, ms)
          u.fade = Math.max(u.fade, clamp01(level * Math.min(1, r.strength)))
          break
        }
        case 'glitch': {
          const burst = hash1(Math.floor(ms / 45)) > 0.35 ? 1 : 0.15
          u.glitch = Math.max(u.glitch, r.strength * burst * (1 - smoothstep(0.8, 1, p)))
          break
        }
        case 'heartbeat': {
          // lub-dub at ~72 bpm
          const period = 830
          const ph = (ms % period) / period
          const beat = Math.exp(-Math.pow((ph - 0.08) / 0.045, 2)) + 0.7 * Math.exp(-Math.pow((ph - 0.3) / 0.05, 2))
          u.heart = Math.max(u.heart, beat * r.strength * (1 - smoothstep(0.85, 1, p)))
          break
        }
        default:
          break
      }
    }
    return u
  }

  /** resolve everything (renderer teardown) */
  clear(): void {
    for (const r of [...this.running.values()]) this.finish(r)
  }
}
