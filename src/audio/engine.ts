/**
 * AudioEngine implementation (see the contract in src/core/contracts.ts and TECH_PLAN §5).
 *
 * Every public method is safe to call at any time: before init/unlock, without Web Audio support, with
 * unknown sound ids or missing files. Problems are logged once and the engine degrades (silence, or for
 * voice lines, subtitles on a timer) instead of throwing or stalling the game.
 */
import type { Bus, Condition, Location, Placement, Primitive, Sound, SoundPlacement, SpaceId, VoiceLine } from '../content/schema'
import type { AudioEngine, AudioSourceInfo, EventBus, Settings, SoundHandle, SoundOpts } from '../core/contracts'
import { DEFAULT_SETTINGS } from '../core/contracts'
import { assetUrl } from '../core/assets'
import { BufferStore, DEFAULT_BUFFER_BUDGET } from './buffers'
import { Chain, Playback, type PlaybackKind } from './chain'
import { fixListener, MixGraph, PaChain, rampParam, BUS_IDS } from './graph'
import { generateImpulse, generatePaImpulse, spaceParams, SPACES } from './impulse'
import { warnOnce, setWarnSink } from './log'
import {
  ambienceThinning, breathSyncOffset, clamp, clamp01, easeInOutSine, estimateLineDuration, polarOf, resolveOcclusion,
  soundSendLevel, tensionWindowGain, wrapDeg, type Polar,
} from './math'
import { voiceRouting } from './voice'
import { MediaPool, StreamPlayer } from './media'
import { softClipCurve } from './procedural'
import { FilePicker, PoolScheduler, type Rng } from './scheduler'
import { TensionSystem } from './tension'

export interface AudioEngineOptions {
  /** real impulse-response files per space (override the procedural IRs once decoded) */
  irFiles?: Partial<Record<SpaceId, string>>
  /** decoded-buffer budget in bytes (default 40 MB) */
  bufferBudget?: number
  /** at most this many HRTF panners at once; further positional sources use equal-power panning */
  maxHrtf?: number
  /** at most this many playing instances; further one-shots are dropped */
  maxVoices?: number
  /** content path -> URL (default: assetUrl) */
  resolveUrl?: (path: string) => string
  /** randomness source (tests) */
  random?: Rng
}

/** Extra methods for dev tools (sound radar) and tests; not part of the game contract. */
export interface AudioEngineDebug extends AudioEngine {
  readonly context: AudioContext | null
  debugInfo(): AudioDebugInfo
  /** RMS level per bus and master (meters attach on first call) */
  debugBuses(): Record<Bus | 'master', number>
  debugMute(key: string, muted: boolean): void
  debugSolo(key: string | null): void
  /** close the AudioContext and remove listeners */
  dispose(): void
}

export interface AudioDebugInfo {
  state: string
  unlocked: boolean
  yaw: number
  space: SpaceId | null
  location: string | null
  tension: { target: number; value: number; heartbeat: string; breath: string; drone: boolean; bpm: number; tense: number; tenseMode: string } | null
  buffers: { bytes: number; count: number; budget: number; pending: number; failed: number } | null
  sources: number
  streams: number
  /** media elements: in use / playing / pool size */
  media: { busy: number; playing: number; total: number } | null
  layers: { key: string; sound: string; on: boolean; playing: boolean }[]
  pools: number
  reverb: { space: string | null; slots: { space: string | null; gain: number }[] } | null
  sampleRate: number
  speakers: Polar[]
}

interface Layer {
  key: string
  placement: SoundPlacement
  playback: Playback | null
  /** stopped by stop(soundId): stays off until the layer is rebuilt */
  stopped: boolean
  /** non-looping layer already played once */
  played: boolean
}

interface SourceSpec {
  id: string
  files: string[]
  bus: Bus
  stream?: boolean
}

interface SpawnOptions {
  spec: SourceSpec
  sound: Sound | null
  kind: PlaybackKind
  polar: Polar | null
  occlusion?: number
  gain: number
  /** playback gain multiplier applied by SoundHandle.setGain (the sound's own gain) */
  gainScale?: number
  loop: boolean
  fadeIn?: number
  /** audio time the fade-in starts (default now) */
  fadeAt?: number
  bed?: boolean
  when?: number
  rate?: number
  pa?: boolean
  sendLevel?: number
  fx?: { input: AudioNode; output: AudioNode }
  wobble?: { depth: number; rate: number }
  locationBound: boolean
  mod?: number
  randomOffset?: boolean
  buffer?: AudioBuffer | null
  /** drop a non-looping sound if its buffer arrives later than this (s) after its planned start */
  lateDrop?: number
  /** decided when the buffer actually starts: offset into it (s) and playback rate (breath-synced layers) */
  startAt?: (now: number, buf: AudioBuffer) => { offset: number; rate?: number } | null
}

type AudioCtor = typeof AudioContext
type AudioSessionLike = { type?: string }

const LOC_XFADE = 1.2
const VIEW_FADE = 0.8
const LAYER_FADE = 1.0
const TICK_MS = 100
const POOL_LOOKAHEAD = 0.3
const VOICE_LOAD_WAIT_MS = 2500

function getAudioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, Math.max(0, ms)))
}

function setPlaybackSession(): void {
  try {
    const nav = (typeof navigator !== 'undefined' ? navigator : null) as (Navigator & { audioSession?: AudioSessionLike }) | null
    const s = nav?.audioSession
    if (s && s.type !== 'playback') s.type = 'playback'
  } catch { /* not supported */ }
}

export class Engine implements AudioEngineDebug {
  private ctx: AudioContext | null = null
  private graph: MixGraph | null = null
  private buffers: BufferStore | null = null
  private media: MediaPool | null = null
  private tension: TensionSystem | null = null
  private paIR: AudioBuffer | null = null
  private paChains = new Map<Bus, PaChain>()
  private irCache = new Map<string, AudioBuffer>()
  private irPinned = new Set<string>()
  private tensionPins = new Set<string>()

  private sounds = new Map<string, Sound>()
  private voices = new Map<string, VoiceLine>()
  private files: FilePicker
  private rnd: Rng
  private active = new Map<string, Playback>()
  private streams = new Set<StreamPlayer>()
  private lineFinishers = new Set<() => void>()
  private keySeq = 0

  private loc: Location | null = null
  private evaluate: (c?: Condition) => boolean = () => true
  private getFlag: (f: string) => Primitive | undefined = () => undefined
  private locLayers = new Map<string, Layer>()
  private viewLayers = new Map<string, Layer>()
  private pools: PoolScheduler
  private spaceId: SpaceId | null = null

  private yaw = 0
  private yawAnim: { from: number; to: number; t0: number; dur: number } | null = null
  private yawRaf = 0

  private volumes: Pick<Settings, 'master' | 'amb' | 'sfx' | 'voice' | 'music'> = {
    master: DEFAULT_SETTINGS.master, amb: DEFAULT_SETTINGS.amb, sfx: DEFAULT_SETTINGS.sfx, voice: DEFAULT_SETTINGS.voice, music: DEFAULT_SETTINGS.music,
  }
  private silenceToken = 0
  private wantRunning = false
  private resuming = false
  private hidden = false
  private suspendedByUs = false
  private initFailed = false
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private lastTick = 0
  private lastWindowT = -1
  private meters = false
  private muted = new Set<string>()
  private solo: string | null = null
  private refreshQueued = false
  /** stopAll() ran: location layers and pools stay off until the next setLocation / setViewSounds */
  private halted = false
  private unsubs: (() => void)[] = []
  private resumeTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private bus: EventBus, private opts: AudioEngineOptions = {}) {
    this.rnd = opts.random ?? Math.random
    this.files = new FilePicker(this.rnd)
    this.pools = new PoolScheduler(this.rnd)
    setWarnSink(msg => {
      try { this.bus.emit('dev:log', { msg }) } catch { /* ignore */ }
    })
    this.unsubs.push(
      bus.on('ui:settings', s => this.setVolumes(s)),
      bus.on('state:tension', p => this.setTension(p.tension)),
      bus.on('state:flag', () => this.queueRefresh()),
      bus.on('state:chapter', () => this.queueRefresh()),
      bus.on('state:minute', () => this.queueRefresh()),
    )
  }

  // =========================================================================== lifecycle

  get context(): AudioContext | null { return this.ctx }

  get unlocked(): boolean {
    return this.ctx?.state === 'running'
  }

  get space(): SpaceId | null { return this.spaceId }

  async init(): Promise<void> {
    setPlaybackSession()
    this.ensure()
  }

  /** create the context and the fixed graph (synchronous; safe outside a gesture: the context starts suspended) */
  private ensure(): boolean {
    if (this.ctx && this.graph) return this.ctx.state !== 'closed'
    if (this.initFailed) return false
    const Ctor = getAudioCtor()
    if (!Ctor) {
      this.initFailed = true
      warnOnce('no-webaudio', 'Web Audio is unavailable; the game runs silent (subtitles still work)')
      return false
    }
    try {
      let ctx: AudioContext
      try { ctx = new Ctor({ latencyHint: 'balanced' }) } catch { ctx = new Ctor() }
      this.ctx = ctx
      fixListener(ctx)
      this.graph = new MixGraph(ctx)
      this.buffers = new BufferStore(ctx, this.opts.bufferBudget ?? DEFAULT_BUFFER_BUDGET, this.opts.resolveUrl ?? assetUrl)
      this.media = new MediaPool(ctx)
      this.tension = new TensionSystem(ctx, this.graph.tension, {
        loadSound: id => this.loadDecodedSound(id),
        releaseSounds: () => {
          for (const p of this.tensionPins) this.buffers?.unpin(p)
          this.tensionPins.clear()
        },
        running: () => this.ctx?.state === 'running',
      })
      try {
        const ch = generatePaImpulse(ctx.sampleRate)
        this.paIR = this.toBuffer(ch)
      } catch (e) {
        warnOnce('pa-ir-gen', 'PA impulse generation failed', e)
      }
      this.applyVolumes()
      ctx.onstatechange = () => this.onStateChange()
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.onVisibility)
        window.addEventListener('pageshow', this.onVisibility)
        window.addEventListener('pagehide', this.onPageHide)
        for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(ev, this.onGesture, { capture: true, passive: true })
        this.hidden = document.visibilityState === 'hidden'
      }
      this.lastTick = performance.now()
      this.tickTimer = setInterval(this.tick, TICK_MS)
      // warm real IR overrides
      for (const path of Object.values(this.opts.irFiles ?? {})) if (path) void this.buffers.load(path)
      return true
    } catch (e) {
      this.initFailed = true
      try { void this.ctx?.close().catch(() => { /* ignore */ }) } catch { /* ignore */ }
      this.ctx = null
      this.graph = null
      warnOnce('ctx-fail', 'could not create the audio graph; the game runs silent', e)
      return false
    }
  }

  /** MUST be called synchronously inside a user gesture (touchend / click). */
  unlock(): Promise<void> {
    this.wantRunning = true
    setPlaybackSession()
    if (!this.ensure()) return Promise.resolve()
    const ctx = this.ctx!
    let p: Promise<void> = Promise.resolve()
    if (ctx.state !== 'running') {
      this.resuming = true
      try { p = ctx.resume() } catch (e) { p = Promise.reject(e) }
    }
    this.playSilentBuffer()
    this.media?.bless()
    this.media?.retryBlocked()
    const timeout = sleep(1500)
    return Promise.race([p.catch(e => { warnOnce('resume', 'audio resume refused', e) }), timeout]).then(() => {
      this.resuming = false
      if (ctx.state !== 'running') warnOnce('unlock-pending', 'audio context not running yet; it will resume on the next touch')
    })
  }

  private playSilentBuffer(): void {
    const ctx = this.ctx
    if (!ctx) return
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate)
      const src = ctx.createBufferSource()
      src.buffer = b
      src.connect(ctx.destination)
      src.onended = () => { try { src.disconnect() } catch { /* ignore */ } }
      src.start(0)
    } catch { /* ignore */ }
  }

  private canPlayNow(): boolean {
    const s = this.ctx?.state
    return s === 'running' || (this.resuming && s !== 'closed')
  }

  private onStateChange = (): void => {
    const ctx = this.ctx
    if (!ctx) return
    const st = ctx.state as string
    if (st === 'running') {
      this.suspendedByUs = false
      return
    }
    // iOS 'interrupted' (call, Siri, alarm) or an unexpected suspend: try again shortly, else on the next touch
    if (this.wantRunning && !this.hidden && !this.suspendedByUs && st !== 'closed') {
      if (this.resumeTimer) clearTimeout(this.resumeTimer)
      this.resumeTimer = setTimeout(() => {
        this.resumeTimer = null
        if (this.ctx && this.ctx.state !== 'running' && !this.hidden) this.ctx.resume().catch(() => { /* next touch */ })
      }, 400)
    }
  }

  private onVisibility = (): void => {
    if (typeof document === 'undefined') return
    const ctx = this.ctx
    if (document.visibilityState === 'hidden') {
      this.onPageHide()
      return
    }
    this.hidden = false
    if (!ctx) return
    if (this.wantRunning && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => { /* resumes on the next touch */ })
    this.suspendedByUs = false
    this.media?.resumeHeld()
  }

  private onPageHide = (): void => {
    this.hidden = true
    const ctx = this.ctx
    if (!ctx) return
    this.media?.holdAll()
    if (ctx.state === 'running') {
      this.suspendedByUs = true
      ctx.suspend().catch(() => { /* ignore */ })
    }
  }

  private onGesture = (): void => {
    if (!this.wantRunning || !this.ctx || this.hidden) return
    const ctx = this.ctx
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      setPlaybackSession()
      ctx.resume().catch(() => { /* ignore */ })
      this.playSilentBuffer()
    }
    this.media?.bless()
    this.media?.retryBlocked()
  }

  dispose(): void {
    for (const u of this.unsubs) u()
    this.unsubs = []
    if (this.tickTimer) clearInterval(this.tickTimer)
    this.tickTimer = null
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility)
      window.removeEventListener('pageshow', this.onVisibility)
      window.removeEventListener('pagehide', this.onPageHide)
      for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.removeEventListener(ev, this.onGesture, { capture: true })
    }
    for (const pb of [...this.active.values()]) pb.finish()
    for (const f of [...this.lineFinishers]) f()
    this.tension?.dispose()
    setWarnSink(null)
    const ctx = this.ctx
    this.ctx = null
    this.graph = null
    if (ctx) ctx.close().catch(() => { /* ignore */ })
  }

  // =========================================================================== content

  loadContent(sounds: Sound[], voice: VoiceLine[]): void {
    this.sounds.clear()
    for (const s of sounds ?? []) if (s && s.id && Array.isArray(s.files) && s.files.length) this.sounds.set(s.id, s)
    this.voices.clear()
    for (const v of voice ?? []) if (v && v.id) this.voices.set(v.id, v)
    this.tension?.reset()
    // real impulse responses provided as content sounds (`ir_<space>`) are small: warm them now
    if (this.buffers) for (const s of this.sounds.values()) if (s.id.startsWith('ir_')) void this.buffers.load(s.files[0]!)
    // layers that referenced sounds unknown before this load get another chance
    for (const map of [this.locLayers, this.viewLayers]) for (const l of map.values()) if (!l.playback) l.played = false
    this.refresh()
  }

  preload(soundIds: string[]): Promise<void> {
    if (!this.ensure() || !this.buffers) return Promise.resolve()
    const jobs: Promise<unknown>[] = []
    for (const id of soundIds ?? []) {
      const s = this.sounds.get(id)
      if (s) {
        if (s.stream && this.media?.supported) continue
        for (const f of s.files) jobs.push(this.buffers.load(f))
        continue
      }
      const v = this.voices.get(id)
      if (v) { jobs.push(this.buffers.load(v.file)); continue }
      warnOnce('preload-unknown:' + id, `preload: unknown sound "${id}"`)
    }
    return Promise.all(jobs).then(() => undefined, () => undefined)
  }

  /** decoded buffer for a content sound (tension voices), pinned while held; null if undefined */
  private loadDecodedSound(id: string): Promise<AudioBuffer | null> | null {
    const s = this.sounds.get(id)
    const store = this.buffers
    if (!s || !store) return null
    const path = s.files[0]!
    return store.load(path).then(buf => {
      if (buf && !this.tensionPins.has(path)) {
        store.pin(path)
        this.tensionPins.add(path)
      }
      return buf
    })
  }

  // =========================================================================== volumes

  setVolumes(s: Pick<Settings, 'master' | 'amb' | 'sfx' | 'voice' | 'music'>): void {
    if (!s) return
    const v = this.volumes
    const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? clamp01(x) : d)
    this.volumes = { master: num(s.master, v.master), amb: num(s.amb, v.amb), sfx: num(s.sfx, v.sfx), voice: num(s.voice, v.voice), music: num(s.music, v.music) }
    this.applyVolumes()
  }

  private applyVolumes(): void {
    const g = this.graph
    if (!g) return
    g.setMaster(this.volumes.master)
    g.strips.amb.setVolume(this.volumes.amb)
    g.strips.sfx.setVolume(this.volumes.sfx)
    g.strips.voice.setVolume(this.volumes.voice)
    g.strips.music.setVolume(this.volumes.music)
    g.strips.ui.setVolume(1)
  }

  // =========================================================================== locations, layers, pools

  setLocation(loc: Location, evaluate: (c?: Condition) => boolean, getFlag: (f: string) => Primitive | undefined): void {
    if (!loc) return
    this.evaluate = evaluate ?? (() => true)
    this.getFlag = getFlag ?? (() => undefined)
    if (this.loc && this.loc.id === loc.id && !this.halted) {
      const speakersChanged = JSON.stringify(this.loc.speakers ?? []) !== JSON.stringify(loc.speakers ?? [])
      const ambChanged = JSON.stringify(this.loc.ambience ?? []) !== JSON.stringify(loc.ambience ?? [])
      const poolsChanged = JSON.stringify(this.loc.oneShots ?? []) !== JSON.stringify(loc.oneShots ?? [])
      this.loc = loc
      if (this.ctx) {
        if (speakersChanged) for (const pa of this.paChains.values()) pa.setSpeakers(loc.speakers, this.yaw)
        if (ambChanged) this.rebuildLocLayers(LAYER_FADE)
        if (poolsChanged) this.pools.setPools(loc.oneShots ?? [], this.ctx.currentTime)
        this.applySpace(loc.space)
      }
      this.refresh()
      return
    }
    this.loc = loc
    this.halted = false
    if (!this.ensure()) return
    const ctx = this.ctx!
    for (const l of [...this.locLayers.values(), ...this.viewLayers.values()]) this.endLayer(l, LOC_XFADE)
    this.locLayers.clear()
    this.viewLayers.clear()
    // positional loops started by story actions belong to the location they were placed in
    for (const pb of this.active.values()) if (pb.locationBound && pb.kind === 'loop') pb.stop(LOC_XFADE)
    this.applySpace(loc.space)
    for (const pa of this.paChains.values()) pa.setSpeakers(loc.speakers, this.yaw)
    this.rebuildLocLayers(LOC_XFADE)
    this.pools.setPools(loc.oneShots ?? [], ctx.currentTime)
    // warm decoded buffers for this location (beds that stream are skipped)
    const ids = new Set<string>()
    for (const p of loc.ambience ?? []) ids.add(p.sound)
    for (const pool of loc.oneShots ?? []) for (const s of pool.sounds) ids.add(s)
    void this.preload([...ids].filter(id => this.sounds.has(id)))
  }

  private rebuildLocLayers(fade: number): void {
    const loc = this.loc
    if (!loc) return
    const next = new Map<string, Layer>()
    this.keyPlacements(loc.ambience ?? [], 'loc').forEach(([key, pl]) => {
      const old = this.locLayers.get(key)
      if (old) { old.placement = pl; next.set(key, old) } else next.set(key, { key, placement: pl, playback: null, stopped: false, played: false })
    })
    for (const [k, l] of this.locLayers) if (!next.has(k)) this.endLayer(l, fade)
    this.locLayers = next
    this.syncLayers(this.locLayers, fade)
  }

  setViewSounds(placements: SoundPlacement[]): void {
    const next = new Map<string, Layer>()
    this.keyPlacements(placements ?? [], 'view').forEach(([key, pl]) => {
      const old = this.viewLayers.get(key)
      if (old) { old.placement = pl; next.set(key, old) } else next.set(key, { key, placement: pl, playback: null, stopped: false, played: false })
    })
    for (const [k, l] of this.viewLayers) if (!next.has(k)) this.endLayer(l, VIEW_FADE)
    this.viewLayers = next
    if (!this.ensure()) return
    // navigating again after stopAll() (loop ending, back from the title) in the same location: bring it back
    if (this.halted && this.loc && this.ctx) {
      this.halted = false
      this.rebuildLocLayers(LOC_XFADE)
      this.pools.setPools(this.loc.oneShots ?? [], this.ctx.currentTime)
    }
    this.syncLayers(this.viewLayers, VIEW_FADE)
  }

  /** stable keys for placements: same sound at the same spot keeps playing across views/variants */
  private keyPlacements(list: readonly SoundPlacement[], scope: string): [string, SoundPlacement][] {
    const out: [string, SoundPlacement][] = []
    const counts = new Map<string, number>()
    for (const pl of list) {
      if (!pl || typeof pl.sound !== 'string') continue
      const at = pl.at ? `${pl.at.az},${pl.at.el ?? 0},${pl.at.dist ?? ''}` : '-'
      const base = `${scope}:${pl.sound}@${at}`
      const n = counts.get(base) ?? 0
      counts.set(base, n + 1)
      out.push([n ? `${base}#${n}` : base, pl])
    }
    return out
  }

  refresh(): void {
    this.refreshQueued = false
    if (!this.ctx || this.halted) return
    this.syncLayers(this.locLayers, LAYER_FADE)
    this.syncLayers(this.viewLayers, LAYER_FADE)
  }

  private queueRefresh(): void {
    if (this.refreshQueued) return
    this.refreshQueued = true
    queueMicrotask(() => { if (this.refreshQueued) this.refresh() })
  }

  private evalSafe(c?: Condition): boolean {
    if (c === undefined) return true
    try { return !!this.evaluate(c) } catch (e) {
      warnOnce('eval:' + JSON.stringify(c), 'condition evaluation failed', e)
      return false
    }
  }

  private syncLayers(map: Map<string, Layer>, fade: number): void {
    if (!this.ctx) return
    const t = this.tension?.value ?? 0
    for (const layer of map.values()) {
      const pl = layer.placement
      const on = !layer.stopped && this.evalSafe(pl.when)
      const pb = layer.playback
      if (on) {
        if (pb && pb.active) {
          // only touch what changed (re-targeting a param would cut a running fade-in short)
          const sound = this.sounds.get(pl.sound)
          const c = pb.chain
          const g = (pl.gain ?? 1) * (sound?.gain ?? 1)
          if (Math.abs(g - c.gain) > 1e-4) c.setGain(g, 0.5)
          const occ = resolveOcclusion(pl.occlusion, this.getFlag)
          if (Math.abs(occ - c.occlusion) > 1e-4) c.setOcclusion(occ, 0.25)
          const m = this.modFor(pb.key, tensionWindowGain(t, pl.tension))
          if (Math.abs(m - c.modValue) > 1e-4) c.setMod(m, 0.25)
        } else if (!layer.played) {
          this.startLayer(layer, fade)
        }
      } else if (pb) {
        pb.stop(fade)
        layer.playback = null
        layer.played = false
      }
    }
  }

  private startLayer(layer: Layer, fade: number): void {
    const pl = layer.placement
    const sound = this.sounds.get(pl.sound)
    if (!sound) {
      warnOnce('unknown-sound:' + pl.sound, `unknown sound "${pl.sound}" in ambience/view sounds`)
      layer.played = true
      return
    }
    const positional = !!pl.at && sound.positional !== false
    const loop = sound.loop ?? sound.bus === 'amb'
    // sync 'breath': start in phase with the player's breath loop and play at its rate (when it is sampled)
    const synced = pl.sync === 'breath' && loop
    const pb = this.spawn({
      spec: sound,
      sound,
      kind: 'layer',
      polar: positional ? polarOf(pl.at) : null,
      occlusion: resolveOcclusion(pl.occlusion, this.getFlag),
      gain: (pl.gain ?? 1) * (sound.gain ?? 1),
      gainScale: sound.gain ?? 1,
      loop,
      fadeIn: loop ? fade : 0.02,
      bed: !positional && sound.bus === 'amb',
      locationBound: true,
      mod: tensionWindowGain(this.tension?.value ?? 0, pl.tension),
      randomOffset: loop && !synced,
      lateDrop: 1,
      startAt: synced ? (now, buf) => {
        const c = this.tension?.breathClock()
        return c ? { offset: breathSyncOffset(c, now, buf.duration), rate: c.rate } : null
      } : undefined,
    }, `${layer.key}~${++this.keySeq}`)
    layer.playback = pb
    if (!loop) layer.played = true
    if (pb && loop) {
      pb.onDone(() => {
        if (layer.playback !== pb) return
        layer.playback = null
        // a loop that ends on its own failed to load/play: don't retry until the layer is rebuilt
        if (!pb.stoppedEarly) layer.played = true
      })
    }
  }

  private endLayer(layer: Layer, fade: number): void {
    layer.playback?.stop(fade)
    layer.playback = null
  }

  private firePools(now: number): void {
    const fires = this.pools.due(now, POOL_LOOKAHEAD, pool => this.evalSafe(pool.when))
    for (const f of fires) {
      const sound = this.sounds.get(f.sound)
      if (!sound) {
        warnOnce('unknown-sound:' + f.sound, `unknown sound "${f.sound}" in one-shot pool "${f.pool.id}"`)
        continue
      }
      this.spawn({
        spec: sound,
        sound,
        kind: 'pool',
        polar: sound.positional !== false ? f.at : null,
        occlusion: resolveOcclusion(f.pool.occlusion, this.getFlag),
        gain: (f.pool.gain ?? 1) * (sound.gain ?? 1),
        gainScale: sound.gain ?? 1,
        loop: false,
        when: f.time,
        locationBound: true,
        lateDrop: 0.4,
      })
    }
  }

  // =========================================================================== space / reverb

  private toBuffer(channels: Float32Array[]): AudioBuffer {
    const ctx = this.ctx!
    const n = channels[0]?.length ?? 1
    const b = ctx.createBuffer(Math.max(1, channels.length), Math.max(1, n), ctx.sampleRate)
    channels.forEach((ch, i) => b.getChannelData(i).set(ch))
    return b
  }

  private proceduralIR(space: SpaceId): AudioBuffer | null {
    const hit = this.irCache.get(space)
    if (hit) return hit
    const p = spaceParams(space)
    if (!p || !this.ctx) return null
    try {
      const buf = this.toBuffer(generateImpulse(p, this.ctx.sampleRate, space))
      this.irCache.set(space, buf)
      return buf
    } catch (e) {
      warnOnce('ir:' + space, `impulse generation failed for "${space}"`, e)
      return null
    }
  }

  /** a real IR file for a space: engine option, or a content sound with id `ir_<space>` */
  private irOverride(space: SpaceId): string | undefined {
    return this.opts.irFiles?.[space] ?? this.sounds.get('ir_' + space)?.files[0]
  }

  private applySpace(space: SpaceId): void {
    const g = this.graph
    if (!g || !this.ctx) return
    const known = typeof space === 'string' && Object.prototype.hasOwnProperty.call(SPACES, space)
    if (!known) warnOnce('space:' + String(space), `unknown space "${String(space)}"; using dry`)
    const target: SpaceId = known ? space : 'dry'
    if (target === this.spaceId) return
    this.spaceId = target
    const params = spaceParams(target)
    if (!params) { g.setSpace(target, null, 0); return }
    const override = this.irOverride(target)
    if (override && this.buffers) {
      const real = this.buffers.peek(override)
      if (real) {
        if (!this.irPinned.has(override)) { this.buffers.pin(override); this.irPinned.add(override) }
        g.setSpace(target + ':file', real, params.wet)
        return
      }
      void this.buffers.load(override).then(buf => {
        if (!buf || this.spaceId !== target || !this.buffers) return
        if (!this.irPinned.has(override)) { this.buffers.pin(override); this.irPinned.add(override) }
        g.setSpace(target + ':file', buf, params.wet)
      })
    }
    g.setSpace(target, this.proceduralIR(target), params.wet)
  }

  // =========================================================================== orientation

  setYaw(yaw: number, durationMs?: number): void {
    if (!Number.isFinite(yaw)) return
    if (!durationMs || durationMs <= 0 || !this.ctx) {
      this.yawAnim = null
      this.yaw = wrapDeg(yaw)
      this.applyYaw(false)
      return
    }
    this.yawAnim = { from: this.yaw, to: this.yaw + wrapDeg(yaw - this.yaw), t0: performance.now(), dur: durationMs }
    if (!this.yawRaf) this.scheduleYawFrame()
  }

  private scheduleYawFrame(): void {
    const step = () => {
      this.yawRaf = 0
      this.yawFrame()
      if (this.yawAnim) this.scheduleYawFrame()
    }
    const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden'
    if (visible && typeof requestAnimationFrame === 'function') this.yawRaf = requestAnimationFrame(step) as unknown as number
    else this.yawRaf = setTimeout(step, 16) as unknown as number
  }

  private yawFrame(): void {
    const a = this.yawAnim
    if (!a) return
    const p = (performance.now() - a.t0) / a.dur
    if (p >= 1) {
      this.yaw = wrapDeg(a.to)
      this.yawAnim = null
      this.applyYaw(true)
      return
    }
    this.yaw = a.from + (a.to - a.from) * easeInOutSine(p)
    this.applyYaw(true)
  }

  private applyYaw(smooth: boolean): void {
    for (const pb of this.active.values()) if (pb.chain.positional) pb.chain.updateYaw(this.yaw, smooth)
    for (const pa of this.paChains.values()) pa.updateYaw(this.yaw, smooth)
  }

  // =========================================================================== playback core

  private positionalCount(): number {
    let n = 0
    for (const pb of this.active.values()) if (pb.chain.positional) n++
    return n
  }

  private paChain(bus: Bus): PaChain | null {
    const g = this.graph
    if (!g || !this.ctx) return null
    let pa = this.paChains.get(bus)
    if (!pa) {
      pa = new PaChain(this.ctx, g.strips[bus] ?? g.strips.sfx, this.paIR, () => this.positionalCount() < (this.opts.maxHrtf ?? 24))
      pa.setSpeakers(this.loc?.speakers, this.yaw)
      this.paChains.set(bus, pa)
    }
    return pa
  }

  private modFor(key: string, windowGain: number): number {
    if (this.solo && this.solo !== key) return 0
    if (this.muted.has(key)) return 0
    return windowGain
  }

  /** create the chain + playback for a sound and start it (now, at `when`, or once its buffer has decoded) */
  private spawn(o: SpawnOptions, fixedKey?: string): Playback | null {
    const ctx = this.ctx
    const g = this.graph
    if (!ctx || !g || !this.buffers) return null
    const maxVoices = this.opts.maxVoices ?? 64
    if (this.active.size >= maxVoices && (o.kind === 'pool' || o.kind === 'oneshot' || o.kind === 'step')) {
      warnOnce('voice-cap', `voice limit (${maxVoices}) reached; dropping one-shots`)
      return null
    }
    const spec = o.spec
    const strip = g.strips[spec.bus] ?? g.strips.sfx
    const positional = !!o.polar && !o.pa
    // explicit level (sound action / voice routing) > Sound.reverb > default by position and bus; PA: dry
    const sendLevel = soundSendLevel({ pa: o.pa, reverb: o.sendLevel, soundReverb: o.sound?.reverb, positional, bus: spec.bus })
    const key = fixedKey ?? `${o.kind}:${spec.id}#${++this.keySeq}`
    const dest = o.pa ? this.paChain(spec.bus)?.input : undefined
    const chain = new Chain(ctx, {
      strip,
      bed: o.bed,
      polar: positional ? o.polar : null,
      occlusion: o.occlusion ?? 0,
      sendLevel,
      fx: o.fx,
      dest,
      hrtf: this.positionalCount() < (this.opts.maxHrtf ?? 24),
      gain: o.gain,
      fadeIn: o.fadeIn,
      fadeAt: o.fadeAt,
      wobble: o.wobble,
      meter: this.meters,
    }, this.yaw)
    chain.setMod(this.modFor(key, o.mod ?? 1), 0)
    const pb = new Playback(ctx, spec.id, key, o.kind, o.sound, spec.bus, chain, o.locationBound, o.gainScale ?? 1)
    const prev = this.active.get(key)
    if (prev && prev !== pb) prev.stop(0.3)
    this.active.set(key, pb)
    pb.onDone(() => { if (this.active.get(key) === pb) this.active.delete(key) })

    const idx = this.files.pick(spec.id, spec.files.length)
    const path = spec.files[idx] ?? spec.files[0]!
    const planned = o.when ?? ctx.currentTime

    // long beds: stream through a media element
    if (spec.stream && !o.buffer && this.media?.supported) {
      const sp = new StreamPlayer(ctx, this.media, (this.opts.resolveUrl ?? assetUrl)(path), o.loop, chain.input, spec.id, 1.6, o.rate ?? 1)
      if (pb.startStream(sp)) {
        this.streams.add(sp)
        pb.onDone(() => this.streams.delete(sp))
        return pb
      }
      warnOnce('media-busy', 'no free media element for streaming; decoding instead')
    }

    const start = (buf: AudioBuffer) => {
      if (pb.state !== 'pending') return
      const now = ctx.currentTime
      if (!o.loop && now - planned > (o.lateDrop ?? 0.3)) { pb.finish(); return }
      let loopStart = 0
      let loopEnd = 0
      let offset = 0
      let rate = o.rate
      if (o.loop && this.buffers) {
        const b = this.buffers.loopBounds(path, buf)
        loopStart = b.start
        loopEnd = b.end
        offset = o.randomOffset ? loopStart + this.rnd() * Math.max(0, loopEnd - loopStart) : loopStart
      }
      const when = Math.max(planned, now)
      const at = o.startAt?.(when, buf)
      if (at) {
        offset = at.offset
        if (typeof at.rate === 'number' && at.rate > 0) rate = at.rate
      }
      this.buffers?.pin(path)
      pb.onDone(() => this.buffers?.unpin(path))
      pb.startBuffer(buf, { when, loop: o.loop, offset, rate, loopStart, loopEnd })
    }
    const ready = o.buffer ?? this.buffers.peek(path)
    if (ready) start(ready)
    else {
      this.buffers.load(path).then(buf => {
        if (buf) start(buf)
        else pb.finish()
      }, () => pb.finish())
    }
    return pb
  }

  play(
    soundId: string,
    opts?: { at?: Placement; gain?: number; occlusion?: number; pa?: boolean; loop?: boolean; delay?: number } & SoundOpts,
  ): SoundHandle | null {
    const sound = this.sounds.get(soundId)
    if (!sound) {
      warnOnce('unknown-sound:' + soundId, `play: unknown sound "${soundId}"`)
      return null
    }
    if (!this.ensure()) return null
    const loop = opts?.loop ?? sound.loop ?? false
    // one-shots requested while the context can't run would pile up and fire together on resume
    if (!loop && !this.canPlayNow()) return null
    const positional = !!opts?.at && sound.positional !== false
    const delay = Math.max(0, Number.isFinite(opts?.delay ?? 0) ? opts?.delay ?? 0 : 0)
    const when = this.ctx!.currentTime + delay
    const fadeIn = typeof opts?.fadeIn === 'number' && Number.isFinite(opts.fadeIn) && opts.fadeIn > 0 ? opts.fadeIn : loop ? 0.05 : 0
    const pb = this.spawn({
      spec: sound,
      sound,
      kind: loop ? 'loop' : 'oneshot',
      polar: positional ? polarOf(opts!.at) : null,
      occlusion: clamp01(opts?.occlusion ?? 0),
      gain: (opts?.gain ?? 1) * (sound.gain ?? 1),
      gainScale: sound.gain ?? 1,
      loop,
      fadeIn,
      fadeAt: when,
      pa: !!opts?.pa,
      sendLevel: typeof opts?.reverb === 'number' && Number.isFinite(opts.reverb) ? clamp01(opts.reverb) : undefined,
      when,
      locationBound: positional,
      lateDrop: 0.3,
    })
    // a moving source: glide from `at` to `to` over `move` seconds from its start
    const move = opts?.move
    if (pb && positional && opts?.to && typeof move === 'number' && Number.isFinite(move) && move > 0) {
      pb.chain.glide(polarOf(opts.to, polarOf(opts.at).dist), move, when)
    }
    return pb
  }

  stop(soundId: string, fade = 0.3): void {
    for (const pb of this.active.values()) if (pb.id === soundId) pb.stop(fade)
    for (const map of [this.locLayers, this.viewLayers]) {
      for (const l of map.values()) {
        if (l.placement.sound !== soundId) continue
        l.stopped = true
        this.endLayer(l, fade)
      }
    }
  }

  stopAll(fade = 1): void {
    for (const l of [...this.locLayers.values(), ...this.viewLayers.values()]) this.endLayer(l, fade)
    this.locLayers.clear()
    this.viewLayers.clear()
    this.pools.clear()
    for (const pb of [...this.active.values()]) if (pb.bus !== 'ui') pb.stop(fade)
    for (const f of [...this.lineFinishers]) f()
    // the location stays known (reverb keeps its space) but stays silent until the next navigation
    this.halted = true
  }

  // =========================================================================== voice

  async say(lineId: string, onSub?: (text: string | null, speaker?: string) => void): Promise<void> {
    const line = this.voices.get(lineId)
    const emit = (text: string | null, speaker?: string) => {
      try { onSub?.(text, speaker) } catch (e) { console.error('[audio] subtitle callback failed', e) }
    }
    if (!line) {
      warnOnce('unknown-line:' + lineId, `say: unknown voice line "${lineId}"`)
      return
    }
    let buf: AudioBuffer | null = null
    if (this.ensure() && this.canPlayNow() && this.buffers) {
      const store = this.buffers
      buf = store.peek(line.file) ?? await Promise.race([store.load(line.file), sleep(VOICE_LOAD_WAIT_MS).then(() => null)])
    }
    const pb = buf ? this.spawnVoice(line, buf) : null
    const dur = buf ? buf.duration : line.duration && line.duration > 0 ? line.duration : estimateLineDuration(line.text)
    const lead = pb ? Math.max(0, (pb.startedAt - (this.ctx?.currentTime ?? 0)) * 1000) : 0
    return new Promise<void>(resolve => {
      const timers: ReturnType<typeof setTimeout>[] = []
      let done = false
      const finish = () => {
        if (done) return
        done = true
        for (const t of timers) clearTimeout(t)
        this.lineFinishers.delete(stopLine)
        emit(null)
        resolve()
      }
      const stopLine = () => { pb?.stop(0.15); finish() }
      this.lineFinishers.add(stopLine)
      const subs = line.subs && line.subs.length ? [...line.subs].sort((a, b) => a.t - b.t) : [{ t: 0, text: line.text }]
      for (const s of subs) {
        const at = clamp(Number.isFinite(s.t) ? s.t : 0, 0, Math.max(0, dur - 0.1))
        timers.push(setTimeout(() => { if (!done) emit(s.text, line.speaker) }, lead + at * 1000))
      }
      timers.push(setTimeout(finish, lead + dur * 1000 + 120))
      if (pb) pb.ended.then(() => { if (pb.stoppedEarly) finish() })
    })
  }

  private spawnVoice(line: VoiceLine, buf: AudioBuffer): Playback | null {
    const ctx = this.ctx
    if (!ctx) return null
    const spec: SourceSpec = { id: line.id, files: [line.file], bus: 'voice' }
    const r = voiceRouting(line)
    const fxNodes = r.filters === 'whisper' ? this.whisperFx() : r.filters === 'phone' ? this.phoneFx() : r.filters === 'glass' ? this.glassFx() : undefined
    const when = ctx.currentTime + 0.03
    const pb = this.spawn({
      spec, sound: null, kind: 'voice', polar: r.polar, occlusion: r.occlusion, gain: (line.gain ?? 1) * r.gainMul, loop: false,
      pa: r.pa, sendLevel: r.sendLevel, fx: fxNodes, wobble: r.wobble, when, locationBound: false, buffer: buf, lateDrop: 1,
    })
    if (pb && r.to && r.move > 0) pb.chain.glide(r.to, r.move, when)
    return pb
  }

  /** a voice behind glass: thin low end, a little presence */
  private glassFx(): { input: AudioNode; output: AudioNode } {
    const ctx = this.ctx!
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'; hp.frequency.value = 180; hp.Q.value = 0.7
    const pk = ctx.createBiquadFilter()
    pk.type = 'peaking'; pk.frequency.value = 2400; pk.Q.value = 1; pk.gain.value = 3
    hp.connect(pk)
    return { input: hp, output: pk }
  }

  /** close, high-passed, airy */
  private whisperFx(): { input: AudioNode; output: AudioNode } {
    const ctx = this.ctx!
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'; hp.frequency.value = 480; hp.Q.value = 0.7
    const air = ctx.createBiquadFilter()
    air.type = 'highshelf'; air.frequency.value = 4500; air.gain.value = 7
    const scoop = ctx.createBiquadFilter()
    scoop.type = 'peaking'; scoop.frequency.value = 900; scoop.Q.value = 0.8; scoop.gain.value = -3
    hp.connect(scoop).connect(air)
    return { input: hp, output: air }
  }

  /** narrow-band phone line with a little grit */
  private phoneFx(): { input: AudioNode; output: AudioNode } {
    const ctx = this.ctx!
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'; hp.frequency.value = 500; hp.Q.value = 0.9
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'; lp.frequency.value = 2800; lp.Q.value = 0.9
    const mid = ctx.createBiquadFilter()
    mid.type = 'peaking'; mid.frequency.value = 1500; mid.Q.value = 1; mid.gain.value = 4
    const sh = ctx.createWaveShaper()
    sh.curve = softClipCurve(1.8)
    hp.connect(lp).connect(mid).connect(sh)
    return { input: hp, output: sh }
  }

  // =========================================================================== foley, tension, silence

  footsteps(surface: string, steps: number, durationSec: number): void {
    const id = 'step_' + surface
    const sound = this.sounds.get(id)
    if (!sound) {
      warnOnce('unknown-sound:' + id, `footsteps: no sound "${id}"`)
      return
    }
    if (!this.ensure() || !this.canPlayNow()) return
    const n = clamp(Math.round(Number.isFinite(steps) ? steps : 0), 0, 64)
    if (n === 0) return
    const dur = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 1)
    const interval = dur / n
    const t0 = this.ctx!.currentTime + 0.03
    for (let i = 0; i < n; i++) {
      const t = t0 + interval * (i + 0.5) + (this.rnd() - 0.5) * interval * 0.16
      this.spawn({
        spec: sound,
        sound,
        kind: 'step',
        polar: sound.positional === true ? { az: 0, el: -65, dist: 0.9 } : null,
        gain: (sound.gain ?? 1) * (0.78 + 0.22 * this.rnd()),
        gainScale: sound.gain ?? 1,
        rate: 1 + (this.rnd() * 2 - 1) * 0.04,
        loop: false,
        when: t,
        locationBound: false,
        sendLevel: typeof sound.reverb === 'number' && Number.isFinite(sound.reverb) ? clamp01(sound.reverb) : 0.55,
        lateDrop: 0.15,
      })
    }
  }

  setTension(t: number): void {
    if (!Number.isFinite(t)) return
    this.ensure()
    this.tension?.setTarget(t)
  }

  async silence(durSec: number): Promise<void> {
    const d = Math.max(0.1, Number.isFinite(durSec) ? durSec : 1)
    const g = this.graph
    if (!g || !this.ctx) return sleep(d * 1000)
    const token = ++this.silenceToken
    const fall = Math.min(1.5, d * 0.4)
    for (const id of ['amb', 'sfx', 'voice', 'music'] as const) g.strips[id].setDuck(0.015, 0.3, fall / 3)
    this.tension?.duck(0.1, fall / 3)
    await sleep(d * 1000)
    if (token !== this.silenceToken || !this.graph) return
    for (const id of ['amb', 'sfx', 'voice', 'music'] as const) g.strips[id].setDuck(1, 1, 0.6)
    this.tension?.duck(1, 0.6)
  }

  // =========================================================================== housekeeping tick

  private tick = (): void => {
    const ctx = this.ctx
    const g = this.graph
    if (!ctx || !g) return
    const now = performance.now()
    const dt = clamp((now - this.lastTick) / 1000, 0, 0.5)
    this.lastTick = now
    const running = ctx.state === 'running'
    try {
      const tn = this.tension
      if (tn) {
        tn.update(dt)
        if (g.strips.amb.thin) rampParam(ctx, g.strips.amb.thin.gain, ambienceThinning(tn.value), 0.3)
        if (Math.abs(tn.value - this.lastWindowT) > 0.004) {
          this.lastWindowT = tn.value
          for (const map of [this.locLayers, this.viewLayers]) {
            for (const l of map.values()) {
              if (!l.placement.tension || !l.playback?.active) continue
              const m = this.modFor(l.playback.key, tensionWindowGain(tn.value, l.placement.tension))
              if (Math.abs(m - l.playback.chain.modValue) > 1e-4) l.playback.chain.setMod(m, 0.3)
            }
          }
        }
      }
      if (running && this.loc && !this.halted && this.pools.size) this.firePools(ctx.currentTime)
      for (const sp of this.streams) sp.tick(running)
      for (const pb of this.active.values()) {
        if (pb.chain.positional && (pb.chain.wobble || pb.chain.gliding) && !this.yawAnim) pb.chain.updateYaw(this.yaw, true)
      }
      // breath-synced layers follow the player's breath rate
      const clock = this.tension?.breathClock()
      if (clock) {
        for (const map of [this.locLayers, this.viewLayers]) {
          for (const l of map.values()) if (l.placement.sync === 'breath' && l.playback?.active) l.playback.setRate(clock.rate, 0.5)
        }
      }
      const a = this.yawAnim
      if (a && now - a.t0 > a.dur + 250) this.yawFrame()
    } catch (e) {
      warnOnce('tick', 'audio tick failed', e)
    }
  }

  // =========================================================================== debug

  debugSources(): AudioSourceInfo[] {
    if (!this.meters) {
      this.meters = true
      for (const pb of this.active.values()) pb.chain.attachMeter()
    }
    const out: AudioSourceInfo[] = []
    for (const pb of this.active.values()) {
      if (pb.state === 'done') continue
      const c = pb.chain
      out.push({
        key: pb.key,
        sound: pb.id,
        bus: pb.bus,
        az: c.relativeAz(this.yaw),
        el: c.polar && c.positional ? c.polar.el : 0,
        dist: c.polar && c.positional ? c.polar.dist : 0,
        occlusion: c.occlusion,
        level: c.level(),
      })
    }
    return out
  }

  debugBuses(): Record<Bus | 'master', number> {
    const g = this.graph
    const out = { amb: 0, sfx: 0, voice: 0, music: 0, ui: 0, master: 0 }
    if (!g) return out
    for (const id of BUS_IDS) out[id] = g.strips[id].level()
    out.master = g.masterLevel()
    return out
  }

  debugMute(key: string, muted: boolean): void {
    if (muted) this.muted.add(key)
    else this.muted.delete(key)
    this.reapplyMods()
  }

  debugSolo(key: string | null): void {
    this.solo = key
    this.reapplyMods()
  }

  private reapplyMods(): void {
    const t = this.tension?.value ?? 0
    const layerOf = new Map<string, Layer>()
    for (const map of [this.locLayers, this.viewLayers]) for (const l of map.values()) if (l.playback) layerOf.set(l.playback.key, l)
    for (const pb of this.active.values()) {
      const l = layerOf.get(pb.key)
      pb.chain.setMod(this.modFor(pb.key, l ? tensionWindowGain(t, l.placement.tension) : 1), 0.05)
    }
  }

  debugInfo(): AudioDebugInfo {
    const layers: AudioDebugInfo['layers'] = []
    for (const map of [this.locLayers, this.viewLayers]) {
      for (const l of map.values()) {
        layers.push({ key: l.key, sound: l.placement.sound, on: !l.stopped && this.evalSafe(l.placement.when), playing: !!l.playback?.active })
      }
    }
    return {
      state: this.ctx?.state ?? (this.initFailed ? 'unavailable' : 'none'),
      unlocked: this.unlocked,
      yaw: this.yaw,
      space: this.spaceId,
      location: this.loc && !this.halted ? this.loc.id : null,
      tension: this.tension?.debug() ?? null,
      buffers: this.buffers?.stats() ?? null,
      sources: this.active.size,
      streams: this.streams.size,
      media: this.media ? { busy: this.media.busyCount, playing: this.media.playingCount, total: this.media.total } : null,
      layers,
      pools: this.pools.size,
      reverb: this.graph?.reverbInfo() ?? null,
      sampleRate: this.ctx?.sampleRate ?? 0,
      speakers: this.paChains.values().next().value?.speakers() ?? (this.loc?.speakers ?? []).map(s => polarOf(s, 4)),
    }
  }
}
