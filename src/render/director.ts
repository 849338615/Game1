/**
 * Director: the Renderer implementation shared by both backends. It owns the scene graph (current view,
 * incoming view, clip scenes, CCTV), sequences navigation (show / turn / transition / move / playClip /
 * CCTV are serialized; effects, overlays and flash images run concurrently), drives animations from the
 * frame loop with timer safety nets, and keeps the DOM layers (hints, CCTV label, and in-scene text for the DOM
 * backend: the WebGL backend draws text inside its compositor) in sync.
 * A backend (WebGL2 or DOM) only turns the per-frame state into pixels.
 */
import type { Area } from '../content/schema'
import type {
  CctvFeedView, ClipPlayOptions, EffectKind, EventBus, HintMark, RenderStats, Renderer, ResolvedClipRef, ResolvedView, TurnDir,
} from '../core/contracts'
import { Effects, type FxUniforms } from './effects'
import {
  computeFit, distFrame, frameLayout, frameToScreen as fitFrameToScreen, frameWindow, gutterClass, IDENTITY_PARALLAX,
  screenToFrame as fitScreenToFrame, screenToFrameClamped, windowFit, type Fit, type ParallaxMap,
} from './fit'
import { BEAM_RADIUS, Flashlight, type Beam } from './flashlight'
import { HintsLayer } from './hints'
import type { ImageHandle } from './images'
import { warnOnce } from './log'
import {
  clamp01, easeInCubic, easeInOutCubic, easeInOutCubicVel, easeInOutSine, easeInQuad, easeOutCubic, fadeMsOf, focusUv,
  smoothK, smoothstep, zoomOffset,
} from './math'
import { ParallaxMotion } from './parallax'
import { QualityController, type QualityMode } from './quality'
import {
  darkOf, Scene, specForCctv, specFromView, specSignature, type Backend, type DarkRamp, type DisplayState, type FrameState,
  type SceneSpec,
} from './scene'
import { CctvLabel, CctvSplitLabels, type LabelFeed } from './cctv'
import { IMAGE_DARK_FALLBACK, imageDarkLevel } from './darkmatch'
import { layerAlpha } from './layers'
import { injectStyles } from './styles'
import { RevealClock, TextLayer } from './text'
import { isImagePath, isMapPath, isVideoPath, VideoPool, type VideoEntry } from './video'

export interface DirectorOptions {
  hands: Record<string, string>
  testMode: boolean
  /** backend factory; 'dom' is always available */
  createBackend: (kind: 'webgl2' | 'dom') => Backend
  preferDom?: boolean
}

interface Anim {
  t0: number
  ms: number
  fn: (t: number) => void
  resolve: () => void
  timer: ReturnType<typeof setTimeout> | null
  done: boolean
}

const FIRST_FRAME_TIMEOUT = 1500
const TURN_MS = 450
const BACK_MS = 760
/** the dissolve from the view into a clip held on its frame 0 (which matches the start still) */
const CLIP_IN_MS = 150
/** a view coming out of a clip ramps its scene layers in over their `in`, at most this long (s) */
const ARRIVE_LAYER_IN = 0.4

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const race = <T>(p: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([p, sleep(ms).then(() => undefined)])

function freshDisplay(): DisplayState {
  return {
    a: null, b: null, slide: false, mix: 0, offA: [0, 0], offB: [0, 0], zoomA: 1, zoomB: 1, rollA: 0, rollB: 0,
    blur: [0, 0], radial: 0, radialC: [0.5, 0.5], bright: 1,
  }
}

/** at most this many animated overlays play in a split CCTV monitor */
const SPLIT_MAX_OVERLAYS = 2
/** static held over a dead (noSignal) CCTV channel */
const NO_SIGNAL_STATIC = 0.9

const nowSec = () => performance.now() / 1000

export class Director implements Renderer {
  private backend: Backend | null = null
  private pool!: VideoPool
  private canvas!: HTMLCanvasElement
  private layer!: HTMLDivElement
  private holder!: HTMLDivElement
  private fit: Fit = computeFit(1, 1)
  private screenFit: Fit = computeFit(1, 1)
  private resizeDirty = true
  private current: Scene | null = null
  private d: DisplayState = freshDisplay()
  private cctvScene: Scene | null = null
  /** split monitor: one feed scene per quadrant (index = channel − 1), drawn instead of cctvScene */
  private cctvQuads: (Scene | null)[] | null = null
  private cctvStatic = 0
  private flash: { img: ImageHandle<unknown>; alpha: number } | null = null
  private scenes = new Set<Scene>()
  private opPins = new Set<Scene>()
  private opChain: Promise<void> = Promise.resolve()
  private opsPending = 0
  private anims = new Set<Anim>()
  private presentCbs: (() => void)[] = []
  private parallax = new ParallaxMotion()
  private beam = new Flashlight()
  private beamState: Beam = { on: false, x: 0.5, y: 0.5, radius: BEAM_RADIUS, intensity: 0 }
  private fx = new Effects()
  private fxState: FxUniforms = new Effects().sample(0)
  private quality = new QualityController()
  private text!: TextLayer
  /** write-ons of the text the WebGL backend draws (the DOM text layer keeps its own) */
  private reveals = new RevealClock()
  private hints!: HintsLayer
  private label!: CctvLabel
  private splitLabels!: CctvSplitLabels
  private textVis = 0
  /** the incoming picture of a same-view dissolve whose painted text is unchanged: the text stays up meanwhile */
  private textHold: Scene | null = null
  private raf = 0
  private startT = 0
  private lastT = 0
  private frameNo = 0
  private fps = 0
  private fpsFrames = 0
  private fpsT0 = 0
  private disposers: (() => void)[] = []
  private ctxLostTimer: ReturnType<typeof setTimeout> | null = null
  private initialized = false

  constructor(private bus: EventBus, private opts: DirectorOptions) {}

  // ================================================================ setup

  async init(canvas: HTMLCanvasElement, overlayRoot: HTMLElement): Promise<void> {
    if (this.initialized) return
    this.initialized = true
    injectStyles()
    this.canvas = canvas
    const cs = canvas.style
    cs.display = 'block'
    cs.touchAction = 'none'
    try {
      // an unstyled canvas becomes a full-screen layer; a canvas the page already positions is left alone
      if (getComputedStyle(canvas).position === 'static') {
        Object.assign(cs, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%' })
      }
    } catch { /* detached canvas */ }

    this.holder = document.createElement('div')
    this.holder.className = 'r7-videos'
    this.holder.setAttribute('aria-hidden', 'true')
    const parent = canvas.parentNode ?? document.body
    parent.insertBefore(this.holder, canvas.parentNode ? canvas : null)
    this.layer = document.createElement('div')
    this.layer.className = 'r7-layer'
    overlayRoot.appendChild(this.layer)

    this.pool = new VideoPool(this.holder)
    this.text = new TextLayer(this.layer, this.opts.hands)
    this.hints = new HintsLayer(this.layer)
    this.label = new CctvLabel(this.layer)
    this.splitLabels = new CctvSplitLabels(this.layer)

    const wantDom = this.opts.preferDom || /[?&]render=dom\b/.test(location.search)
    this.backend = wantDom ? null : this.tryBackend('webgl2')
    if (!this.backend) this.backend = this.tryBackend('dom')
    if (!this.backend) throw new Error('no render backend')

    this.listen()
    this.startT = performance.now()
    this.applySize()
    this.raf = requestAnimationFrame(this.loop)
  }

  private tryBackend(kind: 'webgl2' | 'dom'): Backend | null {
    try {
      const b = this.opts.createBackend(kind)
      b.init(this.canvas, this.layer, this.pool, { testMode: this.opts.testMode, hands: this.opts.hands })
      b.onLost = lost => this.onContextLost(lost)
      if (kind === 'dom') this.canvas.style.opacity = '0'
      return b
    } catch (err) {
      if (kind === 'webgl2') warnOnce('no-webgl2', 'WebGL2 unavailable, using the DOM renderer', err instanceof Error ? err.message : err)
      else warnOnce('no-dom', 'DOM renderer failed', err)
      return null
    }
  }

  private onContextLost(lost: boolean): void {
    if (lost) {
      if (this.ctxLostTimer) clearTimeout(this.ctxLostTimer)
      // give Safari a moment to restore; otherwise fall back to the DOM renderer for the rest of the session
      this.ctxLostTimer = setTimeout(() => this.swapBackend('dom'), 2500)
    } else {
      if (this.ctxLostTimer) clearTimeout(this.ctxLostTimer)
      this.ctxLostTimer = null
      this.rebindScenes()
      this.resizeDirty = true
    }
  }

  private swapBackend(kind: 'webgl2' | 'dom'): void {
    const old = this.backend
    const next = this.tryBackend(kind)
    if (!next) return
    this.backend = next
    this.rebindScenes()
    this.syncDomText()
    if (old) {
      try { old.dispose() } catch { /* ignore */ }
    }
    this.resizeDirty = true
  }

  /** in-scene text goes in the DOM layer only when the backend does not draw it (the DOM fallback) */
  private syncDomText(): void {
    const v = this.current?.view
    this.text?.set(v && !this.backend?.drawsText ? v.text ?? [] : [], v?.id ?? '')
  }

  private rebindScenes(): void {
    const b = this.backend
    if (!b) return
    for (const s of this.scenes) s.bind(b.images)
    if (this.flash) this.flash = null
  }

  private listen(): void {
    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      window.addEventListener(type, fn, o)
      this.disposers.push(() => window.removeEventListener(type, fn, o))
    }
    const dirty = () => { this.resizeDirty = true }
    on('resize', dirty)
    on('orientationchange', dirty)
    if (window.visualViewport) {
      const vv = window.visualViewport
      vv.addEventListener('resize', dirty)
      this.disposers.push(() => vv.removeEventListener('resize', dirty))
    }
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(dirty)
      ro.observe(this.canvas)
      this.disposers.push(() => ro.disconnect())
    }
    const vis = () => {
      if (document.visibilityState === 'visible') {
        this.lastT = 0
        this.resizeDirty = true
      }
    }
    document.addEventListener('visibilitychange', vis)
    this.disposers.push(() => document.removeEventListener('visibilitychange', vis))
    // let the pooled videos play once inside early user gestures (iOS Low Power Mode / gesture rules)
    let blessings = 0
    const bless = () => {
      this.pool.bless()
      if (++blessings >= 4) {
        window.removeEventListener('touchend', bless, true)
        window.removeEventListener('pointerup', bless, true)
      }
    }
    window.addEventListener('touchend', bless, true)
    window.addEventListener('pointerup', bless, true)
    this.disposers.push(() => {
      window.removeEventListener('touchend', bless, true)
      window.removeEventListener('pointerup', bless, true)
    })

    this.disposers.push(this.bus.on('input:drag', p => {
      if (!p || p.phase === 'end') return
      // a finger in a side gutter holds the beam at the picture's edge
      if (this.resizeDirty && this.canvas) this.applySize()
      const f = screenToFrameClamped(this.screenFit, this.mapFor(this.d.a ?? this.current), p.x, p.y)
      if (f) this.beam.moveTo(f[0], f[1])
    }))
    this.disposers.push(this.bus.on('ui:settings', s => {
      if (s && typeof s.quality === 'string') this.setQuality(s.quality)
    }))
  }

  private applySize(): void {
    this.resizeDirty = false
    const r = this.canvas.getBoundingClientRect()
    const w = r.width || this.canvas.clientWidth || window.innerWidth || 1
    const h = r.height || this.canvas.clientHeight || window.innerHeight || 1
    this.fit = computeFit(w, h)
    this.screenFit = { ...this.fit, ox: this.fit.ox + r.left, oy: this.fit.oy + r.top }
    this.backend?.resize(w, h, window.devicePixelRatio || 1, this.quality.scale)
    this.publishLayout()
  }

  private layoutKey = ''

  /**
   * The frame layout for the UI (docs/ENGINE_ADDITIONS.md, phone layout): CSS custom properties on <html>
   * (--frame-left / --frame-right: side gutter widths, --frame-width: the picture's width on screen,
   * --frame-crop-top / --frame-crop-bottom: frame px hidden above / below the screen) and data-gutter = 'wide' |
   * 'narrow' (absent without gutters). The CCTV labels follow the picture window.
   */
  private publishLayout(): void {
    const l = frameLayout(this.fit)
    const g = gutterClass(this.fit)
    const r2 = (v: number) => String(Math.round(v * 100) / 100)
    const key = [l.left, l.right, l.width, l.cropTop, l.cropBottom].map(r2).join('|') + '|' + (g ?? '')
    if (key === this.layoutKey) return
    this.layoutKey = key
    try {
      const root = document.documentElement
      const st = root.style
      st.setProperty('--frame-left', `${r2(l.left)}px`)
      st.setProperty('--frame-right', `${r2(l.right)}px`)
      st.setProperty('--frame-width', `${r2(l.width)}px`)
      st.setProperty('--frame-crop-top', `${r2(l.cropTop)}px`)
      st.setProperty('--frame-crop-bottom', `${r2(l.cropBottom)}px`)
      if (g) root.dataset.gutter = g
      else delete root.dataset.gutter
    } catch { /* no document */ }
    const win = frameWindow(this.screenFit)
    this.label?.place(win)
    this.splitLabels?.place(win)
  }

  // ================================================================ frame loop

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop)
    try {
      this.frame(now)
    } catch (err) {
      warnOnce('frame', 'render frame failed', err)
    }
  }

  private frame(now: number): void {
    const dtMs = this.lastT ? now - this.lastT : 1000 / 60
    this.lastT = now
    if (this.quality.sample(dtMs, now)) this.resizeDirty = true
    if (this.resizeDirty) this.applySize()
    const t = (now - this.startT) / 1000
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000))
    this.parallax.update(t, dt)
    this.beamState = this.beam.update(t, dt)
    this.fxState = this.fx.sample(now)
    this.stepAnims(now)
    this.pool.tick(now)
    this.updateScenes(dt)
    const b = this.backend
    if (b) b.draw(this.frameState(now, t))
    this.frameNo++
    this.updateDom(now, dt)
    this.fpsFrames++
    if (now - this.fpsT0 >= 1000) {
      this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsT0))
      this.fpsFrames = 0
      this.fpsT0 = now
    }
    if (this.presentCbs.length) {
      const cbs = this.presentCbs
      this.presentCbs = []
      for (const cb of cbs) {
        try { cb() } catch (err) { warnOnce('present-cb', 'present callback failed', err) }
      }
    }
  }

  private frameState(now: number, t: number): FrameState {
    const lvl = this.quality.level
    return {
      ...this.d,
      now, time: t, frame: this.frameNo, fit: this.fit,
      par: [this.parallax.x, this.parallax.y],
      beam: this.beamState,
      fx: this.fxState,
      flash: this.flash,
      cctv: this.cctvScene && this.d.a === this.cctvScene ? 1 : 0,
      cctvStatic: Math.max(this.cctvStatic, this.collapseStatic()),
      split: this.splitDrawn(),
      quality: lvl,
      post: { grain: lvl === 'low' ? 0.06 : 0.075, vignette: 0.55, chroma: lvl === 'low' ? 0 : 1.6 },
    }
  }

  private updateScenes(dt: number): void {
    const b = this.backend
    if (!b) return
    const k = smoothK(dt, 0.07)
    for (const s of [this.d.a, this.d.b, ...(this.cctvQuads ?? [])]) {
      if (!s || s.disposed) continue
      if (s.loop) s.loopAlpha += ((b.videoReady(s.loop) ? 1 : 0) - s.loopAlpha) * k
      const ov = s.overlayOverride?.entry ?? s.overlay
      if (ov) s.overlayAlpha += ((b.videoReady(ov) ? 1 : 0) - s.overlayAlpha) * k
      if (s.baseVideo) {
        const el = s.baseVideo.el
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0
        if (dur) s.baseProgress = clamp01(el.currentTime / dur)
      }
    }
  }

  private updateDom(now: number, dt: number): void {
    const fx = this.fxState
    // a same-view dissolve to a variant with the same text (the basin falls, frost thaws) keeps the painted text up
    const held = !!this.d.b && this.d.b === this.textHold && !this.d.slide
    const resting = !!this.current && this.d.a === this.current && (!this.d.b || held) && !this.cctvScene && !this.flash
    this.textVis += ((resting ? 1 : 0) - this.textVis) * smoothK(dt, resting ? 0.09 : 0.04)
    if (Math.abs(this.textVis - (resting ? 1 : 0)) < 0.01) this.textVis = resting ? 1 : 0
    const vis = this.textVis * (1 - fx.fade) * this.d.bright * (1 - fx.white)
    const map = this.mapFor(this.current)
    const cur = this.current
    if (cur && this.text.count) {
      const dark = cur.darkness().mode !== 0
      this.text.update(this.screenFit, map, vis, dark, this.beamState)
    }
    // text drawn by the backend: its write-ons start once the view is up, as the DOM layer's do
    if (cur?.view && vis > 0.3 && this.backend?.drawsText) this.reveals.start(cur.view.id, cur.texts(), nowSec())
    this.hints.update(this.screenFit, map, vis, (fx, fy) => this.isLit(fx, fy))
    const cctvVis = this.cctvScene && this.d.a === this.cctvScene ? 1 - fx.fade : 0
    this.label.update(now, cctvVis)
    // the quadrant labels hide while a clip collapses the split (splitDrawn)
    this.splitLabels.update(now, this.splitDrawn() ? cctvVis : 0)
  }

  /**
   * The split monitor's quadrant scenes to draw, or null. While a clip plays on the monitor (playClip / overlay in
   * CCTV mode put it on cctvScene as overlayOverride), the split collapses: the monitor scene is drawn full frame
   * with the clip on top, then the quadrants come back when it ends.
   */
  private splitDrawn(): (Scene | null)[] | null {
    const cs = this.cctvScene
    if (!this.cctvQuads || !cs || this.d.a !== cs || cs.overlayOverride) return null
    return this.cctvQuads
  }

  /** a collapsed split: static covers the monitor scene until the clip is fully up, and again as it fades out */
  private collapseStatic(): number {
    const cs = this.cctvScene
    const ov = cs?.overlayOverride
    if (!this.cctvQuads || !cs || !ov || this.d.a !== cs) return 0
    return 1 - clamp01(cs.overlayAlpha * ov.fade)
  }

  private mapFor(s: Scene | null): ParallaxMap {
    if (!s) return IDENTITY_PARALLAX
    return s.parallaxMap(this.parallax.x, this.parallax.y)
  }

  // ================================================================ animation helpers

  /** run fn(t) for t 0→1 over ms, stepped by the frame loop; a timer finishes it if frames stop */
  private animate(ms: number, fn: (t: number) => void): Promise<void> {
    return new Promise(resolve => {
      const a: Anim = { t0: performance.now(), ms: Math.max(1, ms), fn, resolve, timer: null, done: false }
      try { fn(0) } catch { /* ignore */ }
      a.timer = setTimeout(() => this.finishAnim(a), a.ms + 600)
      this.anims.add(a)
    })
  }

  private stepAnims(now: number): void {
    for (const a of [...this.anims]) {
      const t = clamp01((now - a.t0) / a.ms)
      if (t >= 1) this.finishAnim(a)
      else {
        try { a.fn(t) } catch (err) { warnOnce('anim', 'animation step failed', err); this.finishAnim(a) }
      }
    }
  }

  private finishAnim(a: Anim): void {
    if (a.done) return
    a.done = true
    if (a.timer) clearTimeout(a.timer)
    this.anims.delete(a)
    try { a.fn(1) } catch { /* ignore */ }
    a.resolve()
  }

  /** resolves after the next frame has been drawn (or after a timeout if frames stopped) */
  private presented(): Promise<void> {
    return new Promise(resolve => {
      let done = false
      const fin = () => { if (!done) { done = true; resolve() } }
      this.presentCbs.push(fin)
      setTimeout(fin, 400)
    })
  }

  // ================================================================ scene bookkeeping

  private enqueue(name: string, fn: () => Promise<void>): Promise<void> {
    this.opsPending++
    const p = this.opChain
      .then(fn)
      .catch(err => { warnOnce('op:' + name + String(err), `${name} failed`, err) })
      .finally(() => {
        this.opsPending--
        this.opPins.clear()
        this.gc()
      })
    this.opChain = p
    return p
  }

  private makeScene(spec: SceneSpec, view: ResolvedView | null, videos = true): Scene {
    const s = new Scene(spec, view, this.pool)
    if (this.backend) s.bind(this.backend.images)
    if (videos) s.bindVideos()
    this.scenes.add(s)
    this.opPins.add(s)
    return s
  }

  private makeClipScene(entry: VideoEntry, key: string, from: Scene | null, to: Scene | null): Scene {
    const s = this.makeScene({ key: 'clip:' + key, dark: { mode: 'none' }, lightOnly: [], parallax: 1 }, null, false)
    s.baseVideo = entry
    const ramp: DarkRamp = { fromMix: 0, toMix: 0, fromLevel: 0.9, toLevel: 0.9, fromGlow: 0, toGlow: 0 }
    const fromDark = this.clipDark(from, l => { ramp.fromLevel = l })
    const toDark = this.clipDark(to ?? from, l => { ramp.toLevel = l })
    Object.assign(ramp, {
      fromMix: fromDark.mix, toMix: toDark.mix, fromLevel: fromDark.level, toLevel: toDark.level,
      fromGlow: fromDark.glow, toGlow: toDark.glow,
    })
    s.baseRamp = ramp
    return s
  }

  /**
   * A view's darkness as a clip ramp end. An image-mode view's `level` only grades the loop delta over its DRK_ still,
   * so the ramp uses the shader level that grades the lit still as dark as the DRK_ still looks (darkmatch.ts);
   * `late` receives it if it is still being measured.
   */
  private clipDark(sc: Scene | null, late: (level: number) => void): { mix: number; level: number; glow: number } {
    const spec = sc?.spec
    const d = darkOf(spec?.dark)
    if (spec?.dark.mode === 'image' && spec.dark.image && spec.still) {
      const lvl = imageDarkLevel(spec.still, spec.dark.image, l => { if (l != null) late(l) })
      d.level = lvl ?? IMAGE_DARK_FALLBACK
    }
    return d
  }

  private gc(): void {
    const keep = new Set<Scene>()
    for (const s of [this.current, this.d.a, this.d.b, this.cctvScene, ...(this.cctvQuads ?? [])]) if (s) keep.add(s)
    for (const s of this.opPins) keep.add(s)
    for (const s of [...this.scenes]) {
      if (keep.has(s)) continue
      this.scenes.delete(s)
      this.backend?.forget(s)
      s.dispose()
    }
    this.syncPlayback()
  }

  /** shown scenes' loops/overlays play; everything else pauses (its frame-0 seek is kept by the pool) */
  private syncPlayback(): void {
    const quads = this.cctvQuads && this.cctvScene && this.d.a === this.cctvScene ? this.cctvQuads : []
    const shown = [this.d.a, this.d.b, ...quads].filter(Boolean) as Scene[]
    const used = new Set<VideoEntry>()
    for (const s of shown) {
      for (const e of [s.loop, s.overlayOverride ? null : s.overlay]) {
        if (!e) continue
        used.add(e)
        if (!e.wantPlay) void this.pool.play(e)
      }
      if (s.overlayOverride) used.add(s.overlayOverride.entry)
      if (s.baseVideo) used.add(s.baseVideo)
    }
    for (const s of this.scenes) {
      for (const e of [s.loop, s.overlay]) {
        if (e && !used.has(e) && e.wantPlay) this.pool.pause(e)
      }
    }
  }

  private setCurrent(s: Scene): void {
    this.current = s
    this.syncDomText()
  }

  /**
   * A scene for a view, with its layers: a new picture of the view on screen inherits the running layer states
   * (glides, ramps and seeds continue; new layers ramp in); any other view starts its layers at once.
   */
  private viewScene(view: ResolvedView): Scene {
    const scene = this.makeScene(specFromView(view), view)
    scene.textReveal = t => this.reveals.progress(scene.view?.id ?? '', t, nowSec())
    const now = nowSec()
    const cur = this.current
    // a clip's last frame is on screen (playClip): it drew no layers, so the old states are stale and the new
    // picture's layers ramp in instead of popping (or flashing a layer that is switching off)
    const fromClip = !!this.d.a?.baseVideo
    if (cur && cur.view?.id === view.id && !fromClip) {
      scene.layers.inherit(cur.layers, now)
      scene.layers.update(view.layers, now, false)
    } else {
      scene.layers.update(view.layers, now, true)
      if (fromClip) scene.layers.arrive(now, ARRIVE_LAYER_IN)
    }
    // an image-mode dark view: measure its clip-ramp level now, before a clip needs it
    const dk = scene.spec.dark
    if (dk.mode === 'image' && dk.image && scene.spec.still) imageDarkLevel(scene.spec.still, dk.image)
    return scene
  }

  /**
   * Pause a clip that has just shown it can play (the play() inside the tap's gesture also lets it play again later)
   * and put it back on frame 0, waiting (briefly) for that frame. The view dissolves into the held frame 0, which
   * matches the start still, and the clip runs only after that: a clip already moving during the dissolve
   * double-exposes two zoom levels of the room.
   */
  private async holdFrame0(entry: VideoEntry): Promise<void> {
    this.pool.pause(entry)
    if (!(entry.el.currentTime > 0.02)) return
    let serial = entry.frameSerial
    this.pool.rewind(entry)
    const t0 = performance.now()
    while (performance.now() - t0 < 300) {
      // a frame decoded before the pause can still arrive: wait for the seek's own frame
      const mt = await this.pool.nextFrame(entry, serial, 300 - (performance.now() - t0))
      if (mt == null || mt <= 0.05) return
      serial = entry.frameSerial
    }
  }

  private async ready(s: Scene, ms: number): Promise<void> {
    await race(s.ready, ms)
  }

  private resetDisplay(a: Scene | null): void {
    const bright = this.d.bright
    this.d = freshDisplay()
    this.d.a = a
    this.d.bright = bright
  }

  // ================================================================ Renderer: views

  showView(view: ResolvedView, style: 'cut' | 'fade' | 'black' = 'cut', opts?: { fadeMs?: number }): Promise<void> {
    return this.enqueue('showView', async () => {
      if (!view) return
      const spec = specFromView(view)
      const cur = this.current
      if (cur && cur.view?.id === view.id && cur.sig === specSignature(spec) && (this.d.a === cur || this.cctvScene)) {
        // same picture: only the text / layers / interactive data changed (updated in place, no dissolve)
        cur.view = view
        this.syncDomText()
        cur.layers.update(view.layers, nowSec(), false)
        return
      }
      const fadeMs = fadeMsOf(opts?.fadeMs)
      if (style === 'fade' && fadeMs <= 0) style = 'cut'
      const scene = this.viewScene(view)
      await this.ready(scene, 4000)
      if (this.cctvScene) {
        this.setCurrent(scene)
        return
      }
      if (!this.d.a) {
        this.setCurrent(scene)
        this.resetDisplay(scene)
        this.syncPlayback()
        if (style === 'cut') {
          this.d.bright = 1
          await this.presented()
        } else {
          if (style === 'black') this.fx.resetFade()
          await this.animate(style === 'black' ? 700 : fadeMs, t => { this.d.bright = easeInOutSine(t) })
        }
        return
      }
      await this.swapTo(scene, style, { fadeMs })
    })
  }

  /**
   * replace the displayed scene with `scene` using a simple style.
   * opts.fadeMs: 'fade' length (default 450); opts.focus: frame point the 'walk' zoom heads for (default centre)
   */
  private async swapTo(scene: Scene, style: 'cut' | 'fade' | 'black' | 'walk', opts?: { fadeMs?: number; focus?: [number, number] }): Promise<void> {
    this.carryOverlay(this.current, scene)
    if (style === 'cut' || !this.d.a) {
      this.setCurrent(scene)
      this.resetDisplay(scene)
      this.syncPlayback()
      await this.presented()
      return
    }
    if (style === 'black') {
      await this.animate(320, t => { this.d.bright = 1 - easeInCubic(t) })
      this.setCurrent(scene)
      this.resetDisplay(scene)
      this.d.bright = 0
      this.fx.resetFade()
      this.syncPlayback()
      await sleep(120)
      await this.animate(420, t => { this.d.bright = easeOutCubic(t) })
      return
    }
    if (style === 'walk') {
      this.d.b = scene
      this.d.slide = false
      this.syncPlayback()
      // zoom about the focus point (its screen position stays fixed while the picture grows around it)
      const c = focusUv(windowFit(this.fit), opts?.focus)
      this.d.radialC = c
      await this.animate(850, t => {
        this.d.zoomA = 1 + 0.24 * easeInQuad(t)
        this.d.zoomB = 1.05 - 0.05 * easeOutCubic(t)
        this.d.offA = zoomOffset(c, this.d.zoomA)
        this.d.offB = zoomOffset(c, this.d.zoomB)
        this.d.radial = 0.075 * Math.sin(Math.PI * Math.min(1, t * 1.15))
        this.d.mix = smoothstep(0.32, 0.95, t)
      })
    } else {
      this.d.b = scene
      this.d.slide = false
      this.textHold = sameText(this.d.a, scene) ? scene : null
      this.syncPlayback()
      await this.animate(fadeMsOf(opts?.fadeMs), t => { this.d.mix = easeInOutSine(t) })
    }
    this.textHold = null
    this.setCurrent(scene)
    this.resetDisplay(scene)
    this.syncPlayback()
  }

  turn(to: ResolvedView, dir: TurnDir, durationMs?: number): Promise<void> {
    return this.enqueue('turn', async () => {
      if (!to) return
      const scene = this.viewScene(to)
      await this.ready(scene, 2500)
      if (!this.d.a || this.cctvScene) {
        this.setCurrent(scene)
        if (!this.cctvScene) { this.resetDisplay(scene); this.syncPlayback() }
        return
      }
      const back = dir === 'back'
      const ms = Number.isFinite(durationMs) && (durationMs as number) > 50 ? (durationMs as number) : back ? BACK_MS : TURN_MS
      // turning left swings the picture to the right
      const s = dir === 'left' ? 1 : -1
      this.d.b = scene
      this.d.slide = true
      this.d.mix = 1
      this.syncPlayback()
      await this.animate(ms, t => {
        const p = easeInOutCubic(t)
        const v = easeInOutCubicVel(t)
        this.d.offA = [s * p, 0]
        this.d.offB = [s * (p - 1), 0]
        this.d.blur = [s * v * (back ? 0.05 : 0.034), 0]
        const roll = -s * (back ? 0.03 : 0.018) * Math.sin(Math.PI * t)
        this.d.rollA = roll
        this.d.rollB = roll
        this.d.zoomA = this.d.zoomB = 1 + (back ? 0.04 : 0.02) * Math.sin(Math.PI * t)
        if (back) this.d.bright = 1 - 0.55 * Math.pow(Math.sin(Math.PI * t), 2)
      })
      this.setCurrent(scene)
      this.resetDisplay(scene)
      this.d.bright = 1
      this.syncPlayback()
    })
  }

  move(to: ResolvedView, style: 'cut' | 'fade' | 'black' | 'walk', opts?: { focus?: [number, number] }): Promise<void> {
    return this.enqueue('move', () => this.doMove(to, style, opts?.focus))
  }

  private async doMove(to: ResolvedView, style: 'cut' | 'fade' | 'black' | 'walk', focus?: [number, number]): Promise<void> {
    if (!to) return
    const scene = this.viewScene(to)
    await this.ready(scene, 3000)
    if (this.cctvScene) { this.setCurrent(scene); return }
    if (!this.d.a) {
      this.setCurrent(scene)
      this.resetDisplay(scene)
      this.syncPlayback()
      await this.presented()
      return
    }
    await this.swapTo(scene, style, { focus })
    this.parallax.setGain(1, 0.6)
  }

  transition(clip: ResolvedClipRef, to: ResolvedView, opts?: ClipPlayOptions): Promise<void> {
    const t0 = performance.now()
    // start decoding right now if nothing is queued: keeps us inside the tap's user gesture
    if (!this.pool) return Promise.resolve()
    const early = clip && clip.file && this.opsPending === 0 ? this.pool.acquire(clip.file) : null
    let earlyPlay: Promise<boolean> | null = null
    let earlySerial = 0
    if (early && this.pool.hasFrame(early)) {
      earlySerial = early.frameSerial
      this.pool.rewind(early)
      earlyPlay = this.pool.play(early)
    }
    return this.enqueue('transition', async () => {
      if (!to) { this.pool.unpin(early); return }
      if (!clip || !clip.file) { await this.doMove(to, 'walk'); return }
      const entry = early ?? this.pool.acquire(clip.file)
      const target = this.viewScene(to)
      // the 1.5 s budget starts when this op starts (not while it waited behind another one)
      const start = early ? t0 : performance.now()
      const budget = () => Math.max(0, (this.pool.playBlocked ? 400 : FIRST_FRAME_TIMEOUT) - (performance.now() - start))
      const fail = async (why: string) => {
        warnOnce('transition-fallback:' + clip.file + why, `transition ${clip.id} → walk (${why})`)
        if (entry) { this.pool.pause(entry); this.pool.unpin(entry) }
        await this.doMove(to, 'walk')
      }
      if (!entry || !this.d.a || this.cctvScene) {
        if (!entry) return fail('no video slot')
        this.pool.unpin(entry)
        await this.doMove(to, 'cut')
        return
      }
      if (!earlyPlay) {
        const loaded = await this.pool.whenLoaded(entry, budget())
        if (!loaded) return fail('not loaded')
        this.pool.rewind(entry)
      }
      const serial = entry.frameSerial
      const playing = await race(earlyPlay ?? this.pool.play(entry), budget() + 50)
      if (!playing) return fail('play refused')
      const mt = await this.pool.nextFrame(entry, earlyPlay ? earlySerial : serial, budget())
      if (mt == null) return fail('no first frame')

      // first frame decoded: hold the clip on frame 0, crossfade from whatever is on screen into it, then let it run
      await this.holdFrame0(entry)
      const clipScene = this.makeClipScene(entry, clip.id, this.current, target)
      this.parallax.setGain(0, 0.12)
      this.d.b = clipScene
      this.d.slide = false
      this.d.mix = 0
      await this.clipIn(clip)
      this.resetDisplay(clipScene)
      if (!(await race(this.pool.play(entry), FIRST_FRAME_TIMEOUT))) {
        // the clip scene (on screen now) keeps the pin and releases it when gc disposes it
        warnOnce('transition-fallback:' + clip.file + 'replay', `transition ${clip.id} → walk (play refused after the dissolve)`)
        this.pool.pause(entry)
        await this.doMove(to, 'walk')
        return
      }
      this.notifyStart(clipScene, entry, opts)

      const el = entry.el
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : clip.duration
      const left = Math.max(0, dur - el.currentTime)
      // the final crossfade (Clip.endFade, default 0.13 s) waits for the target to be decoded; a short one (up to
      // END_OVERLAP_MAX) starts while the clip's last frames still play, so a clip still moving at its end does not
      // halt before the dissolve; a longer one (a darkness handoff, a blackout) starts from the clip's last frame
      const fadeMs = endFadeMs(clip)
      const overlap = Math.min(endOverlapSec(clip), dur / 2)
      await Promise.all([
        overlap > 0 ? this.pool.whenTime(entry, dur - overlap, left * 1000 + 4000) : this.pool.whenEnded(entry, left * 1000 + 4000),
        this.ready(target, left * 1000 + 3000),
      ])
      this.d.b = target
      this.d.mix = 0
      target.layers.arrive(nowSec(), ARRIVE_LAYER_IN)
      this.syncPlayback()
      await this.animate(fadeMs, t => { this.d.mix = easeInOutSine(t) })
      this.setCurrent(target)
      this.resetDisplay(target)
      this.syncPlayback()
      this.parallax.setGain(1, 0.9)
      // the clip scene (and with it the clip's pin) is released by gc once this op ends
    })
  }

  /**
   * Dissolve from the view (d.a) into the clip held on frame 0 (d.b) over Clip.startFade. When frame 0 is framed
   * tighter than the still (Clip.startZoom), the view pushes in to the clip's framing at the same time, ahead of the
   * dissolve, so the two pictures line up instead of double-exposing.
   */
  private clipIn(clip: ResolvedClipRef): Promise<void> {
    const z = startZoomOf(clip)
    const c = focusUv(windowFit(this.fit), [0.5, 0.5])
    return this.animate(startFadeMs(clip), t => {
      this.d.mix = easeInOutSine(t)
      if (z !== 1) {
        this.d.zoomA = 1 + (z - 1) * easeOutCubic(t)
        this.d.offA = zoomOffset(c, this.d.zoomA)
      }
    })
  }

  /** call onStart once the clip's first frame is actually on screen; t0 is when clip time 0 was shown */
  private notifyStart(scene: Scene, entry: VideoEntry, opts?: ClipPlayOptions, alive?: () => boolean): void {
    const cb = opts?.onStart
    if (!cb) return
    const wait = () => {
      if (alive ? !alive() : scene.disposed) return
      const b = this.backend
      if (b && !b.videoReady(entry)) { this.presentCbs.push(wait); return }
      const mt = b ? b.videoMediaTime(entry) : 0
      try { cb(performance.now() - Math.max(0, mt) * 1000) } catch (err) { warnOnce('onStart', 'onStart callback failed', err) }
    }
    this.presentCbs.push(wait)
  }

  playClip(clip: ResolvedClipRef, opts?: ClipPlayOptions): Promise<void> {
    if (!clip || !clip.file) return Promise.resolve()
    if (!this.pool) return Promise.resolve()
    if (opts?.layer === 'overlay') return this.playOverlay(clip, opts)
    const t0 = performance.now()
    const early = this.opsPending === 0 ? this.pool.acquire(clip.file) : null
    let earlyPlay: Promise<boolean> | null = null
    let earlySerial = 0
    if (early && this.pool.hasFrame(early)) {
      earlySerial = early.frameSerial
      this.pool.rewind(early)
      earlyPlay = this.pool.play(early)
    }
    return this.enqueue('playClip', async () => {
      if (this.cctvScene) {
        // CCTV mode: a base clip plays as a full-frame overlay on the monitor (the CCTV look stays on)
        if (early) { this.pool.pause(early); this.pool.unpin(early) }
        await this.overlayOn(this.cctvScene, { ...clip, region: undefined }, opts)
        return
      }
      const entry = early ?? this.pool.acquire(clip.file)
      if (!entry) return
      const start = early ? t0 : performance.now()
      const budget = () => Math.max(0, (this.pool.playBlocked ? 400 : FIRST_FRAME_TIMEOUT) - (performance.now() - start))
      const giveUp = (why: string) => {
        warnOnce('clip-skip:' + clip.file + why, `clip ${clip.id} skipped (${why})`)
        this.pool.pause(entry)
        this.pool.unpin(entry)
      }
      if (!earlyPlay) {
        if (!(await this.pool.whenLoaded(entry, budget()))) return giveUp('not loaded')
        this.pool.rewind(entry)
      }
      const serial = entry.frameSerial
      if (!(await race(earlyPlay ?? this.pool.play(entry), budget() + 50))) return giveUp('play refused')
      const mt = await this.pool.nextFrame(entry, earlyPlay ? earlySerial : serial, budget())
      if (mt == null) return giveUp('no first frame')
      const dissolve = !!this.d.a && !this.cctvScene
      // dissolving in from a view: hold the clip on frame 0 until the dissolve is done (see holdFrame0)
      if (dissolve) await this.holdFrame0(entry)
      const clipScene = this.makeClipScene(entry, clip.id, this.current, this.current)
      this.parallax.setGain(0, 0.12)
      if (dissolve) {
        const prev = this.d.a
        this.d.b = clipScene
        this.d.mix = 0
        await this.clipIn(clip)
        this.resetDisplay(clipScene)
        if (!(await race(this.pool.play(entry), FIRST_FRAME_TIMEOUT))) {
          // refused after the dissolve: back to the view (the clip scene releases its pin when gc disposes it)
          warnOnce('clip-skip:' + clip.file + 'replay', `clip ${clip.id} skipped (play refused after the dissolve)`)
          this.pool.pause(entry)
          this.resetDisplay(prev)
          this.syncPlayback()
          this.parallax.setGain(1, 0.6)
          return
        }
        this.notifyStart(clipScene, entry, opts)
      } else {
        this.notifyStart(clipScene, entry, opts)
      }
      this.resetDisplay(clipScene)
      const el = entry.el
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : clip.duration
      await this.pool.whenEnded(entry, Math.max(0, dur - el.currentTime) * 1000 + 4000)
      // the clip's last frame stays on screen (paused) until the next showView / move / turn / transition
      this.parallax.setGain(1, 1.2)
    })
  }

  private playOverlay(clip: ResolvedClipRef, opts?: ClipPlayOptions): Promise<void> {
    // in CCTV mode the overlay goes on the monitor scene (the view underneath isn't drawn)
    const scene = this.cctvScene ?? this.current
    if (!scene || scene.disposed) return Promise.resolve()
    return this.overlayOn(scene, clip, opts)
  }

  private async overlayOn(scene: Scene, clip: ResolvedClipRef, opts?: ClipPlayOptions): Promise<void> {
    if (!scene || scene.disposed) return
    const entry = this.pool.acquire(clip.file)
    if (!entry) return
    let ov: OverlayOverride | null = null
    try {
      if (!(await this.pool.whenLoaded(entry, FIRST_FRAME_TIMEOUT))) {
        warnOnce('overlay-skip:' + clip.file, `overlay clip ${clip.id} skipped (not loaded)`)
        return
      }
      // the view may have been replaced by another picture of it while the clip loaded (a variant dissolve): the
      // overlay goes on every live picture of the view, so it survives the swap
      const targets = this.overlayTargets(scene)
      if (!targets.length) return
      for (const s of targets) {
        if (!s.overlayOverride) continue
        const prev = s.overlayOverride.entry
        s.overlayOverride = null
        this.pool.pause(prev)
        this.pool.unpin(prev)
      }
      this.pool.rewind(entry)
      this.pool.setLoop(entry, false)
      const o: OverlayOverride = { entry, region: clip.region, fade: 0, ...(clip.dark ? { dark: true } : {}) }
      ov = o
      // one pin per scene holding it (the acquire above is the first); dropOverlay / Scene.dispose release them
      targets.forEach((s, i) => {
        if (i > 0) this.pool.acquire(clip.file)
        s.overlayOverride = o
        s.overlayAlpha = 0
      })
      const serial = entry.frameSerial
      if (!(await this.pool.play(entry))) return
      const mt = await this.pool.nextFrame(entry, serial, FIRST_FRAME_TIMEOUT)
      if (mt == null) return
      this.notifyStart(targets[targets.length - 1]!, entry, opts, () => this.overlayHeld(o))
      await this.animate(120, t => { o.fade = t })
      const el = entry.el
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : clip.duration
      await this.pool.whenEnded(entry, Math.max(0, dur - el.currentTime) * 1000 + 4000)
      await this.animate(160, t => { o.fade = 1 - t })
    } finally {
      if (!ov) this.pool.unpin(entry)
      else this.dropOverlay(ov)
      // a scene that no longer holds it was given another overlay or was disposed, and that path unpinned it
    }
  }

  /** the live scenes an overlay started on `scene` goes on: it, and a newer picture of the same view */
  private overlayTargets(scene: Scene): Scene[] {
    const out: Scene[] = scene.disposed ? [] : [scene]
    if (this.cctvScene) return out
    for (const s of [this.d.b, this.current]) {
      if (s && !s.disposed && !out.includes(s) && samePicturedView(scene, s)) out.push(s)
    }
    return out
  }

  /**
   * A view replaced by another picture of itself (a variant dissolve, e.g. the basin landing while S_BASIN plays)
   * keeps a running playClip overlay: the new scene shares the same overlay (its fade and the video) with its own pin.
   */
  private carryOverlay(from: Scene | null, to: Scene): void {
    const ov = from?.overlayOverride
    if (!from || !ov || from === to || from.disposed || to.overlayOverride || !samePicturedView(from, to)) return
    const e = this.pool.acquire(ov.entry.path)
    if (e !== ov.entry) { this.pool.unpin(e); return }
    to.overlayOverride = ov
    to.overlayAlpha = from.overlayAlpha
  }

  /** some live scene still draws this overlay */
  private overlayHeld(ov: OverlayOverride): boolean {
    for (const s of this.scenes) if (!s.disposed && s.overlayOverride === ov) return true
    return false
  }

  /** an overlay ended: take it off every scene still holding it (one pin each) */
  private dropOverlay(ov: OverlayOverride): void {
    let held = 0
    for (const s of this.scenes) {
      if (s.overlayOverride !== ov) continue
      s.overlayOverride = null
      this.pool.unpin(ov.entry)
      held++
    }
    if (held) {
      this.pool.pause(ov.entry)
      this.syncPlayback()
    }
  }

  async flashImage(path: string, durationMs: number): Promise<void> {
    const ms = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 600
    const b = this.backend
    if (!b || !path) { await sleep(ms); return }
    const h = b.images.acquire(path, 'rgba')
    try {
      await race(h.ready, 1000)
      if (h.value == null || h.failed) { await sleep(ms); return }
      const f = { img: h, alpha: 1 }
      this.flash = f
      await this.presented()
      await sleep(ms)
      await this.animate(90, t => { f.alpha = 1 - t })
      if (this.flash === f) this.flash = null
    } finally {
      b.images.unpin(h)
    }
  }

  /** true when setCctv draws a 4-way `split` monitor (the WebGL backend); the DOM fallback draws the top feed */
  get cctvSplit(): boolean {
    return this.backend?.kind === 'webgl2'
  }

  setCctv(feed: (CctvFeedView & { split?: (CctvFeedView | null)[] }) | null): Promise<void> {
    return this.enqueue('cctv', async () => {
      if (feed && feed.view) {
        const scene = this.makeScene(specForCctv(feed.view, feed.overlay), feed.view)
        let quads: (Scene | null)[] | null = null
        if (Array.isArray(feed.split) && this.cctvSplit) {
          let overlays = 0
          quads = [0, 1, 2, 3].map(i => {
            const f = feed.split![i]
            if (!f || !f.view) return null
            const hasOverlay = !!(f.overlay ?? f.view.overlay)
            const allow = hasOverlay && overlays < SPLIT_MAX_OVERLAYS
            if (allow) overlays++
            const q = this.makeScene(specForCctv(f.view, f.overlay, allow), f.view)
            q.noise = f.noSignal ? NO_SIGNAL_STATIC : 0
            return q
          })
        }
        await Promise.all([scene, ...(quads ?? [])].map(q => (q ? this.ready(q, 3000) : null)))
        await this.animate(this.cctvScene ? 90 : 150, t => { this.cctvStatic = easeInOutSine(t) })
        this.cctvScene = scene
        this.cctvQuads = quads
        this.resetDisplay(scene)
        this.d.bright = 1
        const now = performance.now()
        if (quads) {
          this.label.hide()
          this.splitLabels.show([0, 1, 2, 3].map(i => {
            const f = feed.split![i]
            return f && f.view ? labelFeed(f) : null
          }), now)
        } else {
          this.splitLabels.hide()
          this.label.show(feed.name ?? '', feed.time ?? '', now, feed.timeAlt, feed.altEvery, feed.noSignal)
        }
        this.syncPlayback()
        await this.presented()
        const hold = !quads && feed.noSignal ? NO_SIGNAL_STATIC : 0
        await this.animate(280, t => { this.cctvStatic = 1 - (1 - hold) * easeInOutSine(t) })
        this.cctvStatic = hold
        return
      }
      if (this.cctvScene) {
        const from = this.cctvStatic
        await this.animate(120, t => { this.cctvStatic = from + (1 - from) * easeInOutSine(t) })
        this.label.hide()
        this.splitLabels.hide()
        this.cctvScene = null
        this.cctvQuads = null
        this.resetDisplay(this.current)
        this.syncPlayback()
        await this.presented()
        await this.animate(240, t => { this.cctvStatic = 1 - easeInOutSine(t) })
      }
      this.cctvStatic = 0
    })
  }

  // ================================================================ Renderer: caches

  /**
   * Warm files, most needed first. Videos go to the pool as one pass (VideoPool.preloadList): the head of the list
   * keeps its slots, a tail that does not fit is skipped instead of evicting what was listed before it.
   */
  preload(paths: string[]): void {
    const b = this.backend
    if (!b || !Array.isArray(paths)) return
    const videos: string[] = []
    for (const p of paths) {
      if (typeof p !== 'string' || !p) continue
      if (isVideoPath(p)) videos.push(p)
      else if (isImagePath(p)) b.images.preload(p, isMapPath(p) ? 'map' : 'rgba')
    }
    if (videos.length) this.pool.preloadList(videos)
  }

  release(paths: string[]): void {
    const b = this.backend
    if (!b || !Array.isArray(paths)) return
    for (const p of paths) {
      if (typeof p !== 'string' || !p) continue
      if (isVideoPath(p)) this.pool.release(p)
      else b.images.release(p)
    }
  }

  // ================================================================ Renderer: flashlight, parallax, effects

  setFlashlight(state: { on: boolean; x?: number; y?: number; flicker?: number }): void {
    if (state) this.beam.set(state)
  }

  getFlashlight(): { on: boolean; x: number; y: number; radius: number } {
    const [x, y] = this.beam.centre
    return { on: this.beam.on, x, y, radius: BEAM_RADIUS }
  }

  isLit(fx: number, fy: number): boolean {
    if (this.cctvScene) return true
    const s = this.current
    if (!s) return true
    if (s.darkness().mode === 0) return true
    const amb = s.amb?.grid
    if (amb && amb.sample(fx, fy) > 0.5) return true
    // inside an active light layer that is currently bright
    if (s.layers.size && s.layers.lightAt(fx, fy, nowSec()) > 0.5) return true
    if (this.beam.on && this.beamState.intensity > 0.2) {
      const [cx, cy] = this.beam.centre
      return distFrame(fx, fy, cx, cy) <= BEAM_RADIUS * 0.9
    }
    return false
  }

  effect(kind: EffectKind, opts?: { dur?: number; strength?: number }): Promise<void> {
    return this.fx.start(kind, opts?.dur, opts?.strength)
  }

  setParallaxInput(x: number, y: number): void {
    this.parallax.setInput(x, y)
  }

  setHints(on: boolean, areas: HintMark[], clear?: Area[]): void {
    this.hints?.set(!!on, Array.isArray(areas) ? areas : [], Array.isArray(clear) ? clear : [])
  }

  hintAt(x: number, y: number): Area | null {
    const r = this.layer.getBoundingClientRect()
    return this.hints?.hitBadge(x - r.left, y - r.top) ?? null
  }

  setHintLevel(level: 'full' | 'subtle'): void {
    this.hints?.setLevel(level)
  }

  hintFlash(ms: number): void {
    this.hints?.flash(ms)
  }

  hintTap(x: number, y: number, hit: boolean): void {
    // screen px → the layer's own coordinates (the layer covers the surface)
    const r = this.layer.getBoundingClientRect()
    this.hints?.tap(x - r.left, y - r.top, hit)
  }

  // ================================================================ Renderer: geometry, quality, stats

  screenToFrame(x: number, y: number): [number, number] | null {
    if (this.resizeDirty && this.canvas) this.applySize()
    return fitScreenToFrame(this.screenFit, this.mapFor(this.d.a ?? this.current), x, y)
  }

  frameToScreen(fx: number, fy: number): [number, number] {
    if (this.resizeDirty && this.canvas) this.applySize()
    return fitFrameToScreen(this.screenFit, this.mapFor(this.d.a ?? this.current), fx, fy)
  }

  setQuality(q: QualityMode): void {
    if (q !== 'auto' && q !== 'high' && q !== 'medium' && q !== 'low') return
    if (q === this.quality.mode) return
    this.quality.setMode(q, performance.now())
    this.resizeDirty = true
  }

  stats(): RenderStats {
    const img = this.backend?.images.stats() ?? { count: 0, bytes: 0 }
    return {
      fps: this.fps,
      textures: img.count,
      textureMB: Math.round((img.bytes / (1024 * 1024)) * 10) / 10,
      videos: this.pool?.count ?? 0,
      quality: this.quality.label(),
      backend: this.backend?.kind ?? 'dom',
    }
  }

  // ================================================================ extras (not part of the contract)

  /** test / dev introspection */
  debug(): {
    probe: { mean: number; max: number } | null
    scenes: number
    videos: { path: string; pins: number; state: string; playing: boolean }[]
    display: { a: string | null; b: string | null; mix: number; slide: boolean; zoomA: number; offA: [number, number] }
    current: string | null
    backing: [number, number]
    /** the frame layout (CSS px): side gutters, picture width, crop; and the fit itself */
    layout: ReturnType<typeof frameLayout> & { gutter: string | null; fit: Fit }
    cctv: { on: boolean; split: number; splitDrawn: boolean; static: number; overlay: boolean; label: string | null; splitLabels: (string | null)[] }
    layers: { id: string; kind: string; alpha: number; active: boolean; removed: boolean }[]
    text: { revealed: string[]; gl: { layers: number; bytes: number; boxes: number; overlays: string[] } | null }
  } {
    const now = performance.now()
    const layers = this.current ? this.current.layers.drawable(now / 1000).map(st => ({
      id: st.id, kind: st.layer.kind, alpha: layerAlpha(st, now / 1000), active: st.active, removed: st.removed,
    })) : []
    const cs = this.cctvScene
    return {
      probe: this.backend?.probe?.() ?? null,
      scenes: this.scenes.size,
      videos: this.pool.list().map(e => ({ path: e.path, pins: e.pins, state: e.state, playing: !e.el.paused })),
      display: { a: this.d.a?.spec.key ?? null, b: this.d.b?.spec.key ?? null, mix: this.d.mix, slide: this.d.slide, zoomA: this.d.zoomA, offA: [this.d.offA[0], this.d.offA[1]] },
      current: this.current?.spec.key ?? null,
      backing: [this.canvas?.width ?? 0, this.canvas?.height ?? 0],
      layout: { ...frameLayout(this.fit), gutter: gutterClass(this.fit), fit: { ...this.fit } },
      cctv: {
        on: !!cs && this.d.a === cs,
        split: this.cctvQuads ? this.cctvQuads.filter(Boolean).length : 0,
        splitDrawn: !!this.splitDrawn(),
        static: Math.max(this.cctvStatic, this.collapseStatic()),
        overlay: !!cs?.overlayOverride,
        label: this.label?.visible ? (this.layer.querySelector('.r7-cctv:not(.r7-cctv-split) .r7-cctv-time')?.textContent ?? null) : null,
        splitLabels: this.splitLabels?.visible ? this.splitLabels.texts(now) : [],
      },
      layers,
      text: { revealed: [...(this.text?.revealedKeys() ?? []), ...this.reveals.keys()], gl: this.glTextStats() },
    }
  }

  private glTextStats(): { layers: number; bytes: number; boxes: number; overlays: string[] } | null {
    const b = this.backend as (Backend & { textStats?: () => { layers: number; bytes: number; boxes: number; overlays: string[] } | null }) | null
    return b?.textStats ? b.textStats() : null
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    for (const d of this.disposers) d()
    this.disposers = []
    for (const a of [...this.anims]) this.finishAnim(a)
    this.fx.clear()
    for (const s of this.scenes) s.dispose()
    this.scenes.clear()
    this.current = null
    this.d = freshDisplay()
    this.backend?.dispose()
    this.backend = null
    this.pool?.dispose()
    this.text?.dispose()
    this.hints?.dispose()
    this.label?.dispose()
    this.splitLabels?.dispose()
    this.layer?.remove()
    this.holder?.remove()
    this.initialized = false
  }
}


/** CctvFeedView → split label */
function labelFeed(f: CctvFeedView): LabelFeed {
  return { name: f.name ?? '', time: f.time ?? '', timeAlt: f.timeAlt, altEvery: f.altEvery, noSignal: f.noSignal }
}

type OverlayOverride = NonNullable<Scene['overlayOverride']>

/** two view scenes (not clips) that picture the same view */
function samePicturedView(a: Scene, b: Scene): boolean {
  return !!a.view && !!b.view && a.view.id === b.view.id && !a.baseVideo && !b.baseVideo
}

/**
 * Two pictures of the same view that paint the same text: a dissolve between them (a variant change) keeps the text
 * on screen instead of blinking it off and on. A changed text set still hides during the dissolve and comes back
 * with the new picture.
 */
export function sameText(a: { view: ResolvedView | null } | null | undefined, b: { view: ResolvedView | null } | null | undefined): boolean {
  const va = a?.view, vb = b?.view
  if (!va || !vb || va.id !== vb.id) return false
  const ta = va.text ?? [], tb = vb.text ?? []
  return ta.length === tb.length && ta.every((t, i) => t === tb[i] || JSON.stringify(t) === JSON.stringify(tb[i]))
}

/** the final crossfade of a transition clip into its target view (ms): Clip.endFade seconds, default 130 ms */
export function endFadeMs(clip: Pick<ResolvedClipRef, 'endFade'> | null | undefined): number {
  const e = clip?.endFade
  return typeof e === 'number' && Number.isFinite(e) && e >= 0 ? Math.max(1, e * 1000) : 130
}

/** the dissolve from the view into a clip's held frame 0 (ms): Clip.startFade seconds, default CLIP_IN_MS */
export function startFadeMs(clip: Pick<ResolvedClipRef, 'startFade'> | null | undefined): number {
  const e = clip?.startFade
  return typeof e === 'number' && Number.isFinite(e) && e >= 0 ? Math.round(Math.min(2, e) * 1000) : CLIP_IN_MS
}

/** how much tighter a clip's frame 0 is than its start still (Clip.startZoom, 0.95..1.1; 1 = none) */
export function startZoomOf(clip: Pick<ResolvedClipRef, 'startZoom'> | null | undefined): number {
  const z = clip?.startZoom
  return typeof z === 'number' && Number.isFinite(z) && z > 0 ? Math.min(1.1, Math.max(0.95, z)) : 1
}

/** an end crossfade up to this long (s) overlaps the clip's last frames; a longer one starts from the last frame */
export const END_OVERLAP_MAX = 0.3

/**
 * Seconds before the clip's end that its final crossfade starts: the whole endFade when it is at most
 * END_OVERLAP_MAX (the default 0.13 s included), so the dissolve runs over the clip's last moving frames; 0 for a
 * longer endFade (darkness handoffs and blackouts fade the clip to black first) and for endFade 0 (a hard cut).
 */
export function endOverlapSec(clip: Pick<ResolvedClipRef, 'endFade'> | null | undefined): number {
  const e = clip?.endFade
  if (typeof e === 'number' && Number.isFinite(e) && e >= 0) return e <= END_OVERLAP_MAX ? e : 0
  return 0.13
}
