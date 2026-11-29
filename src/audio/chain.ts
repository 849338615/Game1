/**
 * Per-source node chain and the playing-instance handle.
 *
 *   source ─► line gain ─► mod gain (tension window) ─► occlusion lowpass ─► occlusion gain ─► [fx] ─┬─► panner? ─► bus
 *                                                                                                  └─► send ─► bus reverb send
 *
 * Positional sources rotate with the listener yaw (the listener itself never moves).
 */
import type { Sound } from '../content/schema'
import type { SoundHandle } from '../core/contracts'
import { analyserRms, linearTo, makePanner, rampParam, setPannerPosition, type BusStrip } from './graph'
import { clamp01, glidePolar, inverseDistanceGain, occlusionParams, polarToCartesian, relativeAzimuth, type Polar } from './math'
import { PANNER } from './graph'
import type { StreamPlayer } from './media'

export interface ChainOptions {
  strip: BusStrip
  /** non-positional ambience bed (room tone): enters the amb bus through its bed input */
  bed?: boolean
  /** positional when set */
  polar?: Polar | null
  occlusion?: number
  /** reverb send level (0 = dry) */
  sendLevel: number
  /** processing inserted after the occlusion stage (voice fx) */
  fx?: { input: AudioNode; output: AudioNode }
  /** route the processed signal here instead of panner/bus (PA chain input); no send */
  dest?: AudioNode
  hrtf: boolean
  /** initial line gain */
  gain: number
  /** fade in from silence over this many seconds (0 = start at gain) */
  fadeIn?: number
  /** audio time the fade-in starts (a delayed sound fades in from its start; default now) */
  fadeAt?: number
  /** slow azimuth wobble (whisper): degrees and Hz */
  wobble?: { depth: number; rate: number }
  /** attach a level meter immediately (debug radar active) */
  meter?: boolean
}

export class Chain {
  readonly input: GainNode
  readonly mod: GainNode
  private occFilter: BiquadFilterNode
  private occGain: GainNode
  private panner: PannerNode | null = null
  private send: GainNode | null = null
  private meterNode: AnalyserNode | null = null
  private tail: AudioNode
  polar: Polar | null
  occlusion: number
  wobble: { depth: number; rate: number } | null
  private disposed = false
  private targetGain: number
  private modTarget = 1
  /** a moving source: polar glides from → to over dur seconds from t0 (audio time) */
  private glideState: { from: Polar; to: Polar; t0: number; dur: number } | null = null

  constructor(private ctx: BaseAudioContext, opts: ChainOptions, yaw: number) {
    this.input = ctx.createGain()
    this.mod = ctx.createGain()
    this.occFilter = ctx.createBiquadFilter()
    this.occFilter.type = 'lowpass'
    this.occFilter.Q.value = 0.6
    this.occGain = ctx.createGain()
    this.occlusion = opts.occlusion ?? 0
    const op = occlusionParams(this.occlusion)
    this.occFilter.frequency.value = op.cutoff
    this.occGain.gain.value = op.gain
    this.polar = opts.polar ?? null
    this.wobble = opts.wobble ?? null
    this.targetGain = opts.gain

    const now = ctx.currentTime
    if (opts.fadeIn && opts.fadeIn > 0) {
      const at = Math.max(now, Number.isFinite(opts.fadeAt) ? (opts.fadeAt as number) : now)
      this.input.gain.setValueAtTime(0, now)
      if (at > now) this.input.gain.setValueAtTime(0, at)
      this.input.gain.linearRampToValueAtTime(opts.gain, at + opts.fadeIn)
    } else {
      this.input.gain.setValueAtTime(opts.gain, now)
    }

    this.input.connect(this.mod).connect(this.occFilter).connect(this.occGain)
    let out: AudioNode = this.occGain
    if (opts.fx) {
      out.connect(opts.fx.input)
      out = opts.fx.output
    }
    this.tail = out
    if (opts.dest) {
      out.connect(opts.dest)
    } else {
      if (this.polar) {
        this.panner = makePanner(ctx, opts.hrtf)
        out.connect(this.panner).connect(opts.strip.input)
        this.updateYaw(yaw, false)
      } else {
        out.connect(opts.bed && opts.strip.bedInput ? opts.strip.bedInput : opts.strip.input)
      }
      if (opts.sendLevel > 0) {
        this.send = ctx.createGain()
        this.send.gain.value = opts.sendLevel
        out.connect(this.send).connect(opts.strip.send)
      }
    }
    if (opts.meter) this.attachMeter()
  }

  get positional(): boolean { return this.panner !== null }

  setGain(g: number, ramp = 0.05): void {
    this.targetGain = g
    rampParam(this.ctx, this.input.gain, g, ramp / 3)
  }

  get gain(): number { return this.targetGain }

  /** tension-window / mute factor */
  setMod(f: number, tau = 0.25): void {
    this.modTarget = f
    rampParam(this.ctx, this.mod.gain, f, tau)
  }

  get modValue(): number { return this.modTarget }

  setOcclusion(o: number, tau = 0.25): void {
    this.occlusion = o
    const p = occlusionParams(o)
    rampParam(this.ctx, this.occFilter.frequency, p.cutoff, tau)
    rampParam(this.ctx, this.occGain.gain, p.gain, tau)
  }

  setPolar(p: Polar, yaw: number): void {
    this.glideState = null
    this.polar = p
    this.updateYaw(yaw, false)
  }

  /**
   * Move a positional source from where it is to `to` over `sec` seconds starting at audio time `at` (default now):
   * azimuth on the shortest arc, elevation and distance linearly. The engine re-positions gliding sources on its
   * tick (updateYaw interpolates at ctx.currentTime).
   */
  glide(to: Polar, sec: number, at?: number): void {
    if (!this.panner || !this.polar || !to) return
    if (!(sec > 0)) {
      this.glideState = null
      this.polar = { ...to }
      return
    }
    this.glideState = { from: { ...this.polar }, to: { ...to }, t0: Number.isFinite(at) ? (at as number) : this.ctx.currentTime, dur: sec }
  }

  get gliding(): boolean { return this.glideState !== null }

  /** where the source is now (follows a running glide) */
  currentPolar(): Polar | null {
    const g = this.glideState
    if (!g) return this.polar
    return glidePolar(g.from, g.to, clamp01((this.ctx.currentTime - g.t0) / g.dur))
  }

  /** recompute the panner position for a listener facing `yaw` */
  updateYaw(yaw: number, smooth: boolean): void {
    if (!this.panner || !this.polar) return
    const g = this.glideState
    if (g) {
      const t = (this.ctx.currentTime - g.t0) / g.dur
      this.polar = glidePolar(g.from, g.to, clamp01(t))
      if (t >= 1) this.glideState = null
    }
    let az = this.polar.az
    if (this.wobble) az += this.wobble.depth * Math.sin(2 * Math.PI * this.wobble.rate * this.ctx.currentTime)
    setPannerPosition(this.ctx, this.panner, polarToCartesian(az, this.polar.el, this.polar.dist, yaw), smooth)
  }

  /** fade the line to silence; returns the audio time the fade ends */
  fadeOut(sec: number): number {
    const t = Math.max(0.005, sec)
    linearTo(this.ctx, this.input.gain, 0, t)
    return this.ctx.currentTime + t
  }

  attachMeter(): void {
    if (this.meterNode || this.disposed) return
    const a = this.ctx.createAnalyser()
    a.fftSize = 256
    a.smoothingTimeConstant = 0.6
    ;(this.panner ?? this.tail).connect(a)
    this.meterNode = a
  }

  /** current level: measured if a meter is attached, else estimated from the gain stages */
  level(): number {
    if (this.meterNode) return analyserRms(this.meterNode)
    const dist = this.polar && this.panner ? inverseDistanceGain(this.polar.dist, PANNER.refDistance, PANNER.rolloffFactor) : 1
    return this.input.gain.value * this.mod.gain.value * this.occGain.gain.value * dist
  }

  relativeAz(yaw: number): number {
    return this.polar ? relativeAzimuth(this.polar.az, yaw) : 0
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const n of [this.input, this.mod, this.occFilter, this.occGain, this.panner, this.send, this.meterNode, this.tail]) {
      if (n) try { n.disconnect() } catch { /* ignore */ }
    }
  }
}

export type PlaybackKind = 'oneshot' | 'loop' | 'layer' | 'pool' | 'voice' | 'step'

export interface BufferStartOptions {
  when: number
  loop: boolean
  offset?: number
  rate?: number
  loopStart?: number
  loopEnd?: number
}

/** A playing (or loading) sound instance. Implements the contract's SoundHandle. */
export class Playback implements SoundHandle {
  readonly ended: Promise<void>
  private resolveEnded!: () => void
  state: 'pending' | 'playing' | 'stopping' | 'done' = 'pending'
  private src: AudioBufferSourceNode | null = null
  private stream: StreamPlayer | null = null
  private stopTimer: ReturnType<typeof setTimeout> | null = null
  private onDoneCbs: (() => void)[] = []
  startedAt = 0
  /** stop() was called (as opposed to playing to the end or failing) */
  stoppedEarly = false

  constructor(
    private ctx: BaseAudioContext,
    readonly id: string,
    readonly key: string,
    readonly kind: PlaybackKind,
    readonly sound: Sound | null,
    readonly bus: string,
    readonly chain: Chain,
    readonly locationBound: boolean,
    /** SoundHandle.setGain(g) sets the line to g * gainScale (the sound's own gain) */
    private gainScale = 1,
  ) {
    this.ended = new Promise<void>(r => (this.resolveEnded = r))
  }

  onDone(fn: () => void): void {
    if (this.state === 'done') fn()
    else this.onDoneCbs.push(fn)
  }

  get active(): boolean { return this.state === 'pending' || this.state === 'playing' }

  startBuffer(buf: AudioBuffer, o: BufferStartOptions): void {
    if (this.state !== 'pending') return
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.loop = o.loop
    if (o.loop && o.loopEnd && o.loopEnd > (o.loopStart ?? 0)) {
      src.loopStart = o.loopStart ?? 0
      src.loopEnd = o.loopEnd
    }
    if (o.rate && o.rate !== 1) src.playbackRate.value = o.rate
    src.connect(this.chain.input)
    src.onended = () => this.finish()
    const when = Math.max(this.ctx.currentTime, o.when)
    try {
      src.start(when, Math.max(0, Math.min(o.offset ?? 0, Math.max(0, buf.duration - 0.01))))
    } catch {
      this.finish()
      return
    }
    this.src = src
    this.startedAt = when
    this.state = 'playing'
  }

  startStream(stream: StreamPlayer): boolean {
    if (this.state !== 'pending') return false
    if (!stream.start()) return false
    this.stream = stream
    this.startedAt = this.ctx.currentTime
    this.state = 'playing'
    stream.ended.then(() => this.finish())
    return true
  }

  get streamPlayer(): StreamPlayer | null { return this.stream }
  get sourceNode(): AudioBufferSourceNode | null { return this.src }

  setGain(g: number, ramp = 0.05): void {
    if (this.state === 'done' || this.state === 'stopping' || !Number.isFinite(g)) return
    this.chain.setGain(Math.max(0, g) * this.gainScale, ramp)
  }

  setRate(rate: number, tau = 0.3): void {
    if (this.src) rampParam(this.ctx, this.src.playbackRate, rate, tau)
    else this.stream?.setRate(rate)
  }

  stop(fade = 0.05): void {
    if (this.state === 'done' || this.state === 'stopping') return
    this.stoppedEarly = true
    if (this.state === 'pending') {
      this.finish()
      return
    }
    this.state = 'stopping'
    const f = Math.max(0.01, fade)
    const end = this.chain.fadeOut(f)
    if (this.src) {
      try { this.src.stop(end + 0.02) } catch { this.finish() }
    }
    // streams (and a safety net for buffers whose onended never fires)
    this.stopTimer = setTimeout(() => this.finish(), (f + 0.25) * 1000)
  }

  /** mark finished: disconnect, resolve, notify the engine (idempotent) */
  finish(): void {
    if (this.state === 'done') return
    this.state = 'done'
    if (this.stopTimer) clearTimeout(this.stopTimer)
    if (this.src) {
      this.src.onended = null
      try { this.src.stop() } catch { /* already stopped */ }
      try { this.src.disconnect() } catch { /* ignore */ }
    }
    this.stream?.stop()
    this.chain.dispose()
    this.resolveEnded()
    const cbs = this.onDoneCbs
    this.onDoneCbs = []
    for (const fn of cbs) {
      try { fn() } catch (e) { console.error('[audio] playback cleanup failed', e) }
    }
  }
}
