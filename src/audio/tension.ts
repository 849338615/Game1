/**
 * Tension layer: heartbeat, the player's breathing and a sub-bass drone, all driven by an eased tension
 * value (target set by setTension, eased over ~2 s). Uses the content sounds `heartbeat` / `player_breath`
 * when they exist and decode; otherwise synthesises them (double-thump beats, band-passed noise breaths).
 * Output goes to the graph's tension input, which bypasses silence() ducking (breathing and the drone are
 * ducked separately so silence() still feels like near silence).
 *
 * When the content also defines `player_breath_tense`, it is crossfaded in against `player_breath` by
 * smoothstep(0.5, 0.8, tension). The sampled breath loop runs on a virtual clock (breathClock()), so placements
 * with `sync: 'breath'` can start in phase with it and follow its rate.
 */
import { linearTo, rampParam } from './graph'
import { breathHabituation, breathParams, clamp01, droneGain, easeToward, heartbeatParams, tenseBreathMix, type BreathClock } from './math'
import { breathEnvelope, heartbeatSamples, noiseSamples } from './procedural'

export interface TensionHost {
  /**
   * decoded buffer for a content sound id, kept pinned in the buffer cache while the tension layer holds it;
   * null when the id is undefined. Resolves to null when the file fails.
   */
  loadSound(id: string): Promise<AudioBuffer | null> | null
  /** release everything loadSound pinned (content reload) */
  releaseSounds(): void
  running(): boolean
}

type Mode = 'idle' | 'loading' | 'sample' | 'procedural'

const EASE_TAU = 0.65 // ~2 s to 95 %
const LOOKAHEAD = 0.35
const IDLE_STOP_SEC = 6

interface LoopVoice {
  mode: Mode
  buf: AudioBuffer | null
  src: AudioBufferSourceNode | null
  quietFor: number
}

export class TensionSystem {
  private target = 0
  value = 0
  private hbOut: GainNode
  private brOut: GainNode
  private brDuck: GainNode
  /** crossfade between the normal and the tense breath (both feed brOut) */
  private brNorm: GainNode
  private brTense: GainNode
  private droneOut: GainNode
  private droneDuck: GainNode
  private hb: LoopVoice = { mode: 'idle', buf: null, src: null, quietFor: 0 }
  private br: LoopVoice = { mode: 'idle', buf: null, src: null, quietFor: 0 }
  /** optional `player_breath_tense` sample ('procedural' here means: not defined) */
  private brT: LoopVoice = { mode: 'idle', buf: null, src: null, quietFor: 0 }
  /** seconds into the breath loop on the virtual breath clock */
  private brPhase = 0
  private brRate = 1
  private tenseMix = 0
  /** seconds of continuous audible breathing (habituation) */
  private brSustain = 0
  private beatBuf: AudioBuffer | null = null
  private noiseBuf: AudioBuffer | null = null
  private nextBeat = 0
  private nextBreath = 0
  private drone: { oscs: OscillatorNode[]; lfo: OscillatorNode } | null = null
  private generation = 0

  constructor(private ctx: AudioContext, out: AudioNode, private host: TensionHost) {
    this.hbOut = ctx.createGain()
    this.hbOut.gain.value = 0
    this.brOut = ctx.createGain()
    this.brOut.gain.value = 0
    this.brDuck = ctx.createGain()
    this.brNorm = ctx.createGain()
    this.brTense = ctx.createGain()
    this.brTense.gain.value = 0
    this.droneOut = ctx.createGain()
    this.droneOut.gain.value = 0
    this.droneDuck = ctx.createGain()
    this.hbOut.connect(out)
    this.brNorm.connect(this.brOut)
    this.brTense.connect(this.brOut)
    this.brOut.connect(this.brDuck).connect(out)
    this.droneOut.connect(this.droneDuck).connect(out)
  }

  /** content changed: re-resolve which voices use samples */
  reset(): void {
    this.generation++
    for (const v of [this.hb, this.br, this.brT]) {
      this.stopLoop(v)
      v.mode = 'idle'
      v.buf = null
    }
    this.brPhase = 0
    this.host.releaseSounds()
  }

  setTarget(t: number): void {
    this.target = clamp01(t)
  }

  get targetValue(): number { return this.target }

  /** silence(): breathing ducks with everything else, the drone only partly, the heartbeat not at all */
  duck(level: number, tau: number): void {
    rampParam(this.ctx, this.brDuck.gain, level, tau)
    rampParam(this.ctx, this.droneDuck.gain, Math.max(level, 0.45), tau)
  }

  update(dt: number): void {
    this.value = easeToward(this.value, this.target, dt, EASE_TAU)
    if (this.value < 1e-4 && this.target === 0) this.value = 0
    const t = this.value
    const hb = heartbeatParams(t)
    const br = breathParams(t)
    const running = this.host.running()

    // samples are only fetched once tension is on its way up (they are big loops; nothing plays below ~0.2)
    if (this.target > 0.12 || t > 0.12) {
      this.resolveMode(this.hb, 'heartbeat')
      this.resolveMode(this.br, 'player_breath')
      this.resolveMode(this.brT, 'player_breath_tense')
    }

    // the virtual breath clock (only meaningful once the breath sample is known)
    this.brRate = br.rate
    if (this.br.mode === 'sample' && this.br.buf && this.br.buf.duration > 0) {
      this.brPhase = (this.brPhase + Math.max(0, dt) * br.rate) % this.br.buf.duration
    }

    // heartbeat
    rampParam(this.ctx, this.hbOut.gain, hb.gain, 0.25)
    this.driveLoop(this.hb, hb.gain, hb.rate, dt)
    if (this.hb.mode === 'procedural' && running) this.scheduleBeats(hb.gain, hb.bpm)

    // breathing (normal / tense crossfade when the tense sample exists)
    if (br.gain > 0.04) this.brSustain += Math.max(0, dt)
    else this.brSustain = Math.max(0, this.brSustain - 2 * Math.max(0, dt))
    rampParam(this.ctx, this.brOut.gain, br.gain * breathHabituation(this.brSustain), 1.2)
    const k = this.brT.mode === 'sample' ? tenseBreathMix(t) : 0
    this.tenseMix = k
    rampParam(this.ctx, this.brNorm.gain, 1 - k, 0.3)
    rampParam(this.ctx, this.brTense.gain, k, 0.3)
    this.driveLoop(this.br, br.gain, br.rate, dt)
    this.driveLoop(this.brT, k > 0.001 ? br.gain : 0, br.rate, dt)
    if (this.br.mode === 'procedural' && running) this.scheduleBreaths(br.gain, br.period)

    // drone
    const dg = droneGain(t)
    if (dg > 0.001 && !this.drone) this.startDrone()
    rampParam(this.ctx, this.droneOut.gain, dg, 0.4)
  }

  private resolveMode(v: LoopVoice, id: string): void {
    if (v.mode !== 'idle') return
    const p = this.host.loadSound(id)
    if (!p) { v.mode = 'procedural'; return }
    v.mode = 'loading'
    const gen = this.generation
    p.then(buf => {
      if (gen !== this.generation) return
      v.buf = buf
      v.mode = buf ? 'sample' : 'procedural'
    }, () => {
      if (gen === this.generation) v.mode = 'procedural'
    })
  }

  private driveLoop(v: LoopVoice, gain: number, rate: number, dt: number): void {
    if (v.mode !== 'sample' || !v.buf) return
    if (gain > 0.001) {
      v.quietFor = 0
      if (!v.src) {
        const src = this.ctx.createBufferSource()
        src.buffer = v.buf
        src.loop = true
        src.playbackRate.value = rate
        src.connect(v === this.hb ? this.hbOut : v === this.brT ? this.brTense : this.brNorm)
        const when = this.ctx.currentTime + 0.02
        // breath loops start on the breath clock (synced placements follow the same clock); the heartbeat anywhere
        const offset = v === this.hb ? Math.random() * v.buf.duration : (this.brPhase + 0.02 * rate) % v.buf.duration
        try { src.start(when, offset) } catch { return }
        v.src = src
      } else {
        rampParam(this.ctx, v.src.playbackRate, rate, 0.5)
      }
    } else if (v.src) {
      v.quietFor += dt
      if (v.quietFor > IDLE_STOP_SEC) this.stopLoop(v)
    }
  }

  private stopLoop(v: LoopVoice): void {
    if (!v.src) return
    try { v.src.stop() } catch { /* ignore */ }
    try { v.src.disconnect() } catch { /* ignore */ }
    v.src = null
    v.quietFor = 0
  }

  private scheduleBeats(gain: number, bpm: number): void {
    const now = this.ctx.currentTime
    if (gain <= 0.001) { this.nextBeat = now + 0.1; return }
    if (!this.beatBuf) {
      const s = heartbeatSamples(this.ctx.sampleRate)
      this.beatBuf = this.ctx.createBuffer(1, s.length, this.ctx.sampleRate)
      this.beatBuf.getChannelData(0).set(s)
    }
    if (this.nextBeat < now - 0.5) this.nextBeat = now + 0.05
    while (this.nextBeat < now + LOOKAHEAD) {
      const src = this.ctx.createBufferSource()
      src.buffer = this.beatBuf
      src.connect(this.hbOut)
      src.onended = () => { try { src.disconnect() } catch { /* ignore */ } }
      try { src.start(Math.max(now, this.nextBeat)) } catch { /* ignore */ }
      this.nextBeat += (60 / bpm) * (0.98 + Math.random() * 0.04)
    }
  }

  private scheduleBreaths(gain: number, period: number): void {
    const now = this.ctx.currentTime
    if (gain <= 0.001) { this.nextBreath = now + 0.2; return }
    if (!this.noiseBuf) {
      const s = noiseSamples(this.ctx.sampleRate, 3, 11)
      this.noiseBuf = this.ctx.createBuffer(1, s.length, this.ctx.sampleRate)
      this.noiseBuf.getChannelData(0).set(s)
    }
    if (this.nextBreath < now - 0.5) this.nextBreath = now + 0.1
    while (this.nextBreath < now + LOOKAHEAD) {
      const p = period * (0.94 + Math.random() * 0.12)
      const inDur = p * 0.36
      const outDur = p * 0.46
      const t0 = Math.max(now, this.nextBreath)
      this.breath(t0, inDur, 1500, 1950, 0.55)
      this.breath(t0 + inDur + 0.1, outDur, 950, 620, 0.7)
      this.nextBreath += p
    }
  }

  private breath(start: number, dur: number, f0: number, f1: number, peak: number): void {
    const buf = this.noiseBuf
    if (!buf) return
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    const bp = this.ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.9
    bp.frequency.setValueAtTime(f0, start)
    bp.frequency.linearRampToValueAtTime(f1, start + dur)
    const hp = this.ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 220
    const env = this.ctx.createGain()
    env.gain.value = 0
    const curve = breathEnvelope(32, 0.38)
    for (let i = 0; i < curve.length; i++) curve[i] = curve[i]! * peak
    try {
      env.gain.setValueCurveAtTime(curve, start, dur)
    } catch {
      env.gain.setValueAtTime(0, start)
      env.gain.linearRampToValueAtTime(peak, start + dur * 0.38)
      env.gain.linearRampToValueAtTime(0, start + dur)
    }
    src.connect(bp).connect(hp).connect(env).connect(this.brNorm)
    src.onended = () => { for (const n of [src, bp, hp, env]) try { n.disconnect() } catch { /* ignore */ } }
    try {
      src.start(start, Math.random() * Math.max(0, buf.duration - dur - 0.1))
      src.stop(start + dur + 0.05)
    } catch { /* ignore */ }
  }

  private startDrone(): void {
    const ctx = this.ctx
    const mix = ctx.createGain()
    mix.gain.value = 0.7
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 150
    lp.Q.value = 0.7
    const mk = (type: OscillatorType, f: number, g: number) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      const gn = ctx.createGain()
      gn.gain.value = g
      o.connect(gn).connect(lp)
      return o
    }
    const oscs = [mk('sine', 41, 0.6), mk('sine', 41.55, 0.5), mk('triangle', 82.6, 0.12), mk('sine', 61.7, 0.08)]
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const depth = ctx.createGain()
    depth.gain.value = 0.28
    lfo.connect(depth).connect(mix.gain)
    lp.connect(mix).connect(this.droneOut)
    const t = ctx.currentTime + 0.01
    for (const o of oscs) o.start(t)
    lfo.start(t)
    this.drone = { oscs, lfo }
  }

  /**
   * The player's breath loop clock: a loop of `period` seconds at position ((now − t0) · rate) mod period, now
   * being the audio clock. null while the breath is synthesised (no `player_breath` sample yet).
   */
  breathClock(): BreathClock | null {
    const b = this.br.buf
    if (this.br.mode !== 'sample' || !b || !(b.duration > 0)) return null
    const rate = this.brRate > 0 ? this.brRate : 1
    return { t0: this.ctx.currentTime - this.brPhase / rate, rate, period: b.duration }
  }

  /** stop everything immediately (engine teardown) */
  dispose(): void {
    this.stopLoop(this.hb)
    this.stopLoop(this.br)
    this.stopLoop(this.brT)
    if (this.drone) {
      for (const o of [...this.drone.oscs, this.drone.lfo]) try { o.stop() } catch { /* ignore */ }
      this.drone = null
    }
    linearTo(this.ctx, this.hbOut.gain, 0, 0.05)
  }

  debug(): { target: number; value: number; heartbeat: Mode; breath: Mode; drone: boolean; bpm: number; tense: number; tenseMode: Mode } {
    return {
      target: this.target, value: this.value, heartbeat: this.hb.mode, breath: this.br.mode, drone: !!this.drone,
      bpm: heartbeatParams(this.value).bpm, tense: this.tenseMix, tenseMode: this.brT.mode,
    }
  }
}
