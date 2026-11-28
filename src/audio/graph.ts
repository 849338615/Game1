/**
 * The fixed part of the Web Audio graph:
 *
 *   bus.input ─► duck ─► (amb: thin) ─► volume ─┐
 *   amb.bedInput ─► bedDuck ─► thin ───────────┤ (beds = non-positional room tone: ducked less by silence())
 *   bus.send ─► sendDuck ─► sendVolume ─► reverbIn (mono) ─► Convolver A/B (crossfaded) ─► reverbOut ─┤
 *   tension (heartbeat/breath/drone) ─► sfx.volume (bypasses silence ducking)                        │
 *                                                                              master ◄──────────────┘
 *   master ─► limiter (gentle DynamicsCompressor) ─► destination
 *
 * plus PannerNode helpers and the PA chain (bandpass ─► soft waveshaper ─► metallic IR ─► every speaker).
 */
import type { Bus, Placement } from '../content/schema'
import { warnOnce } from './log'
import { polarOf, polarToCartesian, volumeCurve, type Polar, type Vec3 } from './math'
import { softClipCurve } from './procedural'

export const BUS_IDS: readonly Bus[] = ['amb', 'sfx', 'voice', 'music', 'ui']

/** small-room distance model */
export const PANNER = { refDistance: 1, rolloffFactor: 0.9, maxDistance: 60 }

/** set an AudioParam smoothly from now (time constant tau seconds); tau 0 = immediate */
export function rampParam(ctx: BaseAudioContext, p: AudioParam, value: number, tau = 0.05): void {
  const now = ctx.currentTime
  try {
    const cur = p.value
    p.cancelScheduledValues(now)
    p.setValueAtTime(cur, now)
    if (tau <= 0) p.setValueAtTime(value, now)
    else p.setTargetAtTime(value, now, tau)
  } catch {
    try { p.value = value } catch { /* ignore */ }
  }
}

/** linear ramp from the current value to `value` over `sec` seconds */
export function linearTo(ctx: BaseAudioContext, p: AudioParam, value: number, sec: number, at?: number): void {
  const t = Math.max(ctx.currentTime, at ?? ctx.currentTime)
  try {
    const cur = p.value
    p.cancelScheduledValues(t)
    p.setValueAtTime(cur, t)
    p.linearRampToValueAtTime(value, t + Math.max(0.005, sec))
  } catch {
    try { p.value = value } catch { /* ignore */ }
  }
}

export function makePanner(ctx: BaseAudioContext, hrtf: boolean): PannerNode {
  const p = ctx.createPanner()
  try { p.panningModel = hrtf ? 'HRTF' : 'equalpower' } catch { /* ignore */ }
  try { p.distanceModel = 'inverse' } catch { /* ignore */ }
  p.refDistance = PANNER.refDistance
  p.rolloffFactor = PANNER.rolloffFactor
  p.maxDistance = PANNER.maxDistance
  p.coneInnerAngle = 360
  p.coneOuterAngle = 360
  return p
}

type LegacyPanner = PannerNode & { setPosition?: (x: number, y: number, z: number) => void }

/** move a panner (AudioParams where available, setPosition() fallback); smooth = short glide for animation */
export function setPannerPosition(ctx: BaseAudioContext, p: PannerNode, v: Vec3, smooth: boolean): void {
  if (p.positionX) {
    const now = ctx.currentTime
    const set = (param: AudioParam, val: number) => {
      if (smooth) {
        param.cancelScheduledValues(now)
        param.setTargetAtTime(val, now, 0.018)
      } else {
        param.cancelScheduledValues(now)
        param.setValueAtTime(val, now)
      }
    }
    set(p.positionX, v.x)
    set(p.positionY, v.y)
    set(p.positionZ, v.z)
  } else {
    (p as LegacyPanner).setPosition?.(v.x, v.y, v.z)
  }
}

type LegacyListener = AudioListener & {
  setOrientation?: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void
  setPosition?: (x: number, y: number, z: number) => void
}

/** pin the listener at the origin facing -Z, +Y up (sources rotate instead) */
export function fixListener(ctx: BaseAudioContext): void {
  const l = ctx.listener as LegacyListener
  try {
    if (l.forwardX) {
      l.positionX.value = 0; l.positionY.value = 0; l.positionZ.value = 0
      l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0
    } else {
      l.setPosition?.(0, 0, 0)
      l.setOrientation?.(0, 0, -1, 0, 1, 0)
    }
  } catch (e) {
    warnOnce('listener', 'could not set listener orientation', e)
  }
}

function makeAnalyser(ctx: BaseAudioContext): AnalyserNode {
  const a = ctx.createAnalyser()
  a.fftSize = 256
  a.smoothingTimeConstant = 0.5
  return a
}

let scratch: Float32Array<ArrayBuffer> | null = null
let scratchBytes: Uint8Array<ArrayBuffer> | null = null
/** RMS level (linear 0..1) of an analyser's current window */
export function analyserRms(a: AnalyserNode): number {
  const n = a.fftSize
  if (typeof a.getFloatTimeDomainData === 'function') {
    if (!scratch || scratch.length !== n) scratch = new Float32Array(n)
    a.getFloatTimeDomainData(scratch)
    let s = 0
    for (let i = 0; i < n; i++) s += scratch[i]! * scratch[i]!
    return Math.sqrt(s / n)
  }
  if (!scratchBytes || scratchBytes.length !== n) scratchBytes = new Uint8Array(n)
  a.getByteTimeDomainData(scratchBytes)
  let s = 0
  for (let i = 0; i < n; i++) { const v = (scratchBytes[i]! - 128) / 128; s += v * v }
  return Math.sqrt(s / n)
}

export class BusStrip {
  readonly input: GainNode
  readonly duck: GainNode
  readonly volume: GainNode
  readonly send: GainNode
  readonly sendDuck: GainNode
  readonly sendVolume: GainNode
  /** amb only: non-positional beds (room tone) */
  readonly bedInput: GainNode | null
  readonly bedDuck: GainNode | null
  /** amb only: global thinning by tension */
  readonly thin: GainNode | null
  private analyser: AnalyserNode | null = null

  constructor(private ctx: BaseAudioContext, readonly id: Bus, master: AudioNode, reverbIn: AudioNode) {
    this.input = ctx.createGain()
    this.duck = ctx.createGain()
    this.volume = ctx.createGain()
    this.send = ctx.createGain()
    this.sendDuck = ctx.createGain()
    this.sendVolume = ctx.createGain()
    if (id === 'amb') {
      this.thin = ctx.createGain()
      this.bedInput = ctx.createGain()
      this.bedDuck = ctx.createGain()
      this.input.connect(this.duck).connect(this.thin)
      this.bedInput.connect(this.bedDuck).connect(this.thin)
      this.thin.connect(this.volume)
    } else {
      this.thin = null
      this.bedInput = null
      this.bedDuck = null
      this.input.connect(this.duck).connect(this.volume)
    }
    this.volume.connect(master)
    this.send.connect(this.sendDuck).connect(this.sendVolume).connect(reverbIn)
  }

  setVolume(v: number): void {
    const g = volumeCurve(v)
    rampParam(this.ctx, this.volume.gain, g, 0.05)
    rampParam(this.ctx, this.sendVolume.gain, g, 0.05)
  }

  /** silence(): duck to `level` (beds to `bedLevel`) with time constant tau */
  setDuck(level: number, bedLevel: number, tau: number): void {
    rampParam(this.ctx, this.duck.gain, level, tau)
    rampParam(this.ctx, this.sendDuck.gain, level, tau)
    if (this.bedDuck) rampParam(this.ctx, this.bedDuck.gain, bedLevel, tau)
  }

  level(): number {
    if (!this.analyser) {
      this.analyser = makeAnalyser(this.ctx)
      this.volume.connect(this.analyser)
      return 0
    }
    return analyserRms(this.analyser)
  }
}

interface ReverbSlot {
  conv: ConvolverNode | null
  gain: GainNode
  space: string | null
}

const REVERB_XFADE = 1.0

export class MixGraph {
  readonly master: GainNode
  readonly limiter: DynamicsCompressorNode
  readonly reverbIn: GainNode
  readonly reverbOut: GainNode
  readonly strips: Record<Bus, BusStrip>
  /** heartbeat / breathing / drone: into the sfx volume, after the silence ducking */
  readonly tension: GainNode
  private slots: [ReverbSlot, ReverbSlot]
  private active = 0
  private busyUntil = 0
  private pending: { space: string | null; ir: AudioBuffer | null; wet: number } | null = null
  private pendingTimer: ReturnType<typeof setTimeout> | null = null
  private masterAnalyser: AnalyserNode | null = null
  currentSpace: string | null = null

  constructor(private ctx: BaseAudioContext) {
    this.master = ctx.createGain()
    this.limiter = ctx.createDynamicsCompressor()
    // gentle limiter: only catches peaks (stacked one-shots, jump scares)
    this.limiter.threshold.value = -6
    this.limiter.knee.value = 6
    this.limiter.ratio.value = 10
    this.limiter.attack.value = 0.004
    this.limiter.release.value = 0.22
    this.master.connect(this.limiter).connect(ctx.destination)

    this.reverbIn = ctx.createGain()
    this.reverbIn.channelCount = 1
    this.reverbIn.channelCountMode = 'explicit'
    this.reverbIn.channelInterpretation = 'speakers'
    this.reverbOut = ctx.createGain()
    this.reverbOut.connect(this.master)
    const mk = (): ReverbSlot => {
      const gain = ctx.createGain()
      gain.gain.value = 0
      gain.connect(this.reverbOut)
      return { conv: null, gain, space: null }
    }
    this.slots = [mk(), mk()]

    const strips = {} as Record<Bus, BusStrip>
    for (const id of BUS_IDS) strips[id] = new BusStrip(ctx, id, this.master, this.reverbIn)
    this.strips = strips
    this.tension = ctx.createGain()
    this.tension.connect(strips.sfx.volume)
  }

  setMaster(v: number): void {
    rampParam(this.ctx, this.master.gain, volumeCurve(v), 0.05)
  }

  masterLevel(): number {
    if (!this.masterAnalyser) {
      this.masterAnalyser = makeAnalyser(this.ctx)
      this.limiter.connect(this.masterAnalyser)
      return 0
    }
    return analyserRms(this.masterAnalyser)
  }

  /**
   * Crossfade the reverb to a new space over ~1 s. `ir` null = dry. Requests arriving during a crossfade
   * are queued (latest wins) so a convolver is never re-targeted while audible.
   */
  setSpace(space: string | null, ir: AudioBuffer | null, wet: number): void {
    const now = this.ctx.currentTime
    if (now < this.busyUntil) {
      this.pending = { space, ir, wet }
      if (!this.pendingTimer) {
        this.pendingTimer = setTimeout(() => {
          this.pendingTimer = null
          const p = this.pending
          this.pending = null
          if (p) this.setSpace(p.space, p.ir, p.wet)
        }, Math.max(20, (this.busyUntil - now) * 1000 + 30))
      }
      return
    }
    this.pending = null
    const cur = this.slots[this.active]!
    const next = this.slots[1 - this.active]!
    this.currentSpace = space
    if (next.conv) { try { next.conv.disconnect() } catch { /* ignore */ } next.conv = null }
    let made: ConvolverNode | null = null
    if (ir && wet > 0) {
      try {
        made = this.ctx.createConvolver()
        made.normalize = true
        made.buffer = ir
        this.reverbIn.connect(made)
        made.connect(next.gain)
      } catch (e) {
        warnOnce('convolver:' + space, `reverb for "${space}" unavailable`, e)
        if (made) try { made.disconnect() } catch { /* ignore */ }
        made = null
      }
    }
    next.conv = made
    next.space = made ? space : null
    linearTo(this.ctx, cur.gain.gain, 0, REVERB_XFADE)
    linearTo(this.ctx, next.gain.gain, made ? wet : 0, REVERB_XFADE)
    this.active = 1 - this.active
    this.busyUntil = now + REVERB_XFADE + 0.05
    // free the old convolver's CPU once it is silent
    const old = cur.conv
    if (old) {
      setTimeout(() => {
        if (cur.conv === old) {
          try { this.reverbIn.disconnect(old) } catch { /* ignore */ }
          try { old.disconnect() } catch { /* ignore */ }
          cur.conv = null
          cur.space = null
        }
      }, REVERB_XFADE * 1000 + 150)
    }
  }

  reverbInfo(): { space: string | null; slots: { space: string | null; gain: number }[] } {
    return { space: this.currentSpace, slots: this.slots.map(s => ({ space: s.space, gain: s.gain.gain.value })) }
  }
}

// ----------------------------------------------------------------------------- PA chain

interface SpeakerPath {
  polar: Polar
  delay: DelayNode
  gain: GainNode
  panner: PannerNode
  send: GainNode
}

export const DEFAULT_SPEAKER: Placement = { az: 0, el: 40, dist: 4 }

/**
 * Tannoy-style PA: bandpass 300–3400 Hz, horn honk, soft clipping, a short metallic IR, then emitted from
 * every location speaker (each with a small distance-based delay) into the given bus and its reverb send.
 */
export class PaChain {
  readonly input: GainNode
  private post: GainNode
  private paths: SpeakerPath[] = []
  private yaw = 0

  constructor(private ctx: BaseAudioContext, private strip: BusStrip, ir: AudioBuffer | null, private hrtf: () => boolean) {
    this.input = ctx.createGain()
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.8
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.8
    const honk = ctx.createBiquadFilter()
    honk.type = 'peaking'; honk.frequency.value = 1800; honk.Q.value = 1.1; honk.gain.value = 5
    const shaper = ctx.createWaveShaper()
    shaper.curve = softClipCurve(2.6)
    try { shaper.oversample = '2x' } catch { /* ignore */ }
    const pre = ctx.createGain()
    pre.gain.value = 1.4
    const dry = ctx.createGain()
    dry.gain.value = 0.55
    this.post = ctx.createGain()
    this.post.gain.value = 0.9
    this.input.connect(hp).connect(lp).connect(honk).connect(pre).connect(shaper)
    shaper.connect(dry).connect(this.post)
    if (ir) {
      try {
        const conv = ctx.createConvolver()
        conv.normalize = true
        conv.buffer = ir
        const wet = ctx.createGain()
        wet.gain.value = 0.7
        shaper.connect(conv).connect(wet).connect(this.post)
      } catch (e) {
        warnOnce('pa-ir', 'PA horn IR unavailable', e)
      }
    }
  }

  /** (re)build the speaker fan-out; old paths fade out briefly */
  setSpeakers(speakers: readonly Placement[] | undefined, yaw: number): void {
    const list = speakers && speakers.length ? speakers : [DEFAULT_SPEAKER]
    const old = this.paths
    this.paths = []
    this.yaw = yaw
    const norm = 1 / Math.sqrt(list.length)
    // first build: full level at once (a line may start right away); rebuilds crossfade
    const fadeIn = old.length ? 0.25 : 0
    list.forEach((s, i) => {
      const polar = polarOf(s, 4)
      const delay = this.ctx.createDelay(1)
      delay.delayTime.value = Math.min(0.9, polar.dist / 343 + i * 0.007)
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      const panner = makePanner(this.ctx, this.hrtf())
      const send = this.ctx.createGain()
      send.gain.value = 1
      this.post.connect(delay).connect(gain).connect(panner).connect(this.strip.input)
      gain.connect(send).connect(this.strip.send)
      setPannerPosition(this.ctx, panner, polarToCartesian(polar.az, polar.el, polar.dist, yaw), false)
      if (fadeIn > 0) linearTo(this.ctx, gain.gain, norm, fadeIn)
      else gain.gain.value = norm
      this.paths.push({ polar, delay, gain, panner, send })
    })
    for (const p of old) {
      linearTo(this.ctx, p.gain.gain, 0, 0.3)
      setTimeout(() => {
        for (const n of [p.delay, p.gain, p.panner, p.send]) try { n.disconnect() } catch { /* ignore */ }
      }, 450)
    }
  }

  updateYaw(yaw: number, smooth: boolean): void {
    this.yaw = yaw
    for (const p of this.paths) setPannerPosition(this.ctx, p.panner, polarToCartesian(p.polar.az, p.polar.el, p.polar.dist, yaw), smooth)
  }

  speakers(): Polar[] {
    return this.paths.map(p => p.polar)
  }
}
