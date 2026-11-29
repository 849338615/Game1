/**
 * Game controller: implements ActionHost for the StoryEngine and orchestrates Renderer, AudioEngine and UI.
 *
 *   const game = new Game({ content, bus, renderer, audio, ui })
 *   game.attach(surfaceElement)      // pointer input, gyro, visibility, frame loop
 *   await game.newGame()  /  await game.continueGame()
 *
 * Input: pointer events on the surface become bus 'input:tap' / 'input:drag' (tap vs drag: > 10 px or > 250 ms is a
 * drag). The renderer moves the flashlight beam on drags; with the flashlight off a drag is touch parallax (when
 * the gyro isn't active). Taps hit-test hotspots (needsLight ones only where renderer.isLit) → exits → turn zones
 * (left / right 12 %, bottom 10 % = back) → close-up back. A tap on nothing moves the beam there.
 * Anything can drive the game by emitting 'input:tap' on the bus (dev tools, tests).
 *
 * Bus inputs handled: input:tap, input:drag, ui:flashlight, ui:phone, ui:chatOpen, ui:settings, ui:back,
 * ui:menu (save and return to the title screen), ui:pause (settings open during play: pauses the story clocks),
 * ui:doc (open a document the player holds: Notes rereads, chat messages with `doc`) and ui:chatReply (a reply chip).
 * Content sounds `ui_flashlight` / `ui_phone` / `turn` (if defined) play when the flashlight is switched, when the
 * phone opens and on every turn.
 *
 * Clock (beats mode, game.clock): a clip exit adds `exit` minutes (default 2), a clipless move `pushStep` (default 1)
 * and a close-up or hotspot document `closeup` (default 0); Exit.minutes overrides. All are capped advances (see
 * story.ts). Story pauses have reasons ('hidden', 'settings'); the story runs only when there are none.
 *
 * Signal: the resolved view's `signal` (variant > view > location; undefined everywhere = unrestricted, the phone UI
 * is never touched). A chat message whose requirement (msg.minSignal ?? member.minSignal ?? 0) exceeds the bars
 * waits in state.chatQueue (no banner) and is delivered, in order and 0.6 s apart, when the bars rise far enough.
 */
import { HOURS, type Action, type Area, type ChatMessage, type ChatThread, type Clip, type ContentBundle, type Condition, type CctvFeed, type Doc, type HourId, type Hotspot, type Note, type Placement, type Primitive, type Rect, type View } from '../content/schema'
import type { AudioEngine, CctvFeedView, CompareSample, DocContext, EffectKind, EndingOpts, EndingStyledLine, EventBus, GameState, Renderer, ResolvedClipRef, Settings, SoundOpts, TurnDir, UI } from './contracts'
import { cctvStamp, formatClock } from './clock'
import { indexContent, type ContentIndex } from './graph'
import { GyroTracker } from './gyro'
import { planPreload } from './preload'
import { clipRef as makeClipRef, interactiveKey, layersKey, resolveThreads, resolveView, soundsKey, variantTransition, visualKey, type ResolvedExit, type ResolvedViewEx } from './resolve'
import { SaveStore, defaultStore, loadSettings, sanitizeSettings, saveSettings, type KeyValueStore } from './save'
import { startMinute } from './state'
import { createStoryEngine, type StoryHost, type StoryRuntime } from './story'
import { effectiveTension } from './tension'
import { clamp01, onceLogger, safely, withTimeout } from './util'
import { ZONE_RECTS, areaFocus, isDrag, pickSmallest, zoneAt, DRAG_TIME, type Zone } from './zones'

export const TURN_MS = 450
const SAVE_DEBOUNCE_MS = 1200
/** seconds between queued chat messages bursting out when the signal returns */
const CHAT_BURST_SEC = 0.6
/** seconds a Sound.caption stays up */
const CAPTION_SEC = 1.5
/** a session's first picture taking longer than this (cold start, slow network) shows the loading indicator */
const LOADING_DELAY_MS = 700

export interface GameOptions {
  content: ContentBundle
  bus: EventBus
  renderer: Renderer
  audio: AudioEngine
  ui: UI
  /** persistence (default: localStorage, or memory when blocked) */
  store?: KeyValueStore
  /** timer for { do: 'wait' }, chat bursts and ending voices (tests pass an instant one) */
  sleep?: (sec: number) => Promise<void>
  /** called when an ending (or ui:menu) returns to the title screen */
  onTitle?: () => void
  /** keep a dev log of triggers / actions (and mirror it to bus 'dev:log') */
  dev?: boolean
}

export interface LogEntry { t: number; msg: string }

interface PointerTrack { id: number; x0: number; y0: number; x: number; y: number; t0: number; drag: boolean; timer: ReturnType<typeof setTimeout> | null }
interface CctvState {
  feeds: CctvFeed[]
  index: number
  key: string
  /** split4 monitor (renderer.cctvSplit and view.cctvLayout 'split4') */
  split: boolean
  /** split mode: the channel shown full-screen, or null for the 4-way overview */
  zoom: number | null
}

type PauseReason = 'hidden' | 'settings'

export class Game implements StoryHost {
  readonly content: ContentBundle
  readonly index: ContentIndex
  readonly story: StoryRuntime
  readonly bus: EventBus
  readonly renderer: Renderer
  readonly audio: AudioEngine
  readonly ui: UI
  readonly saves: SaveStore
  readonly hands: Record<string, string>
  readonly strings: Record<string, string>
  onTitle?: () => void

  settings: Settings
  /** the view on screen, resolved for the current state */
  current: ResolvedViewEx | null = null
  freeRoam = false
  jumpScareCount = 0

  private store: KeyValueStore
  private running = false
  private endingActive = false
  private cutsceneBlocked = false
  private busyInput = 0
  private navCount = 0
  private modal = 0
  private navChain: Promise<unknown> = Promise.resolve()
  private returnStack: string[] = []
  private chatTimes: Record<string, string> = {}
  private flashDisabled = false
  private cctvState: CctvState | null = null
  private pauseReasons = new Set<PauseReason>()
  private choiceChain: Promise<unknown> = Promise.resolve()
  private readonly sleepFn: (sec: number) => Promise<void>
  /** resolved signal of the current view (undefined = unrestricted) */
  private signalBars: number | undefined = undefined
  /** a defined signal has been shown this session (going back to unrestricted then shows 4 bars) */
  private signalShown = false
  private flushing = false
  private flushAgain = false
  /** delivered message id → recalled state last pushed to the phone */
  private recallState = new Map<string, boolean>()
  private threadsKey = ''
  private readonly hasThreadVariants: boolean
  private readonly startMinute: number
  private readonly sampleDocs: Doc[]
  private endingToken = 0
  private captionOwner = -1
  private preloaded = new Set<string>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private pendingSave = false
  /** the state as of the last moment the story was idle (always consistent: no half-run sequence) */
  private idleSnapshot: { state: GameState; written: boolean } | null = null
  private refreshQueued = false
  private reresolvePending = false
  private lastTension = -1
  private tensionAcc = 0
  private subToken = 0
  private subOwner = 0
  private gyro = new GyroTracker()
  private touchParallax: { x: number; y: number } | null = null
  private surface: HTMLElement | null = null
  private pointer: PointerTrack | null = null
  private raf = 0
  private lastFrame = 0
  private disposers: (() => void)[] = []
  private logBuf: LogEntry[] = []
  private logListeners = new Set<(e: LogEntry) => void>()
  private readonly devLog: boolean
  readonly warn: (msg: string) => void

  constructor(opts: GameOptions) {
    this.content = opts.content
    this.bus = opts.bus
    this.renderer = opts.renderer
    this.audio = opts.audio
    this.ui = opts.ui
    this.onTitle = opts.onTitle
    this.devLog = !!opts.dev
    this.warn = onceLogger('[game]', m => { console.warn(m); this.log(m) })
    this.sleepFn = opts.sleep ?? ((sec: number) => new Promise<void>(r => setTimeout(r, Math.max(0, sec) * 1000)))
    this.index = indexContent(opts.content)
    this.startMinute = startMinute(opts.content.game)
    this.hasThreadVariants = (opts.content.chat?.threads ?? []).some(t => t.variants?.length || t.members?.some(m => m.variants?.length))
    this.sampleDocs = (opts.content.docs ?? []).filter(d => typeof d.sample === 'string' && d.sample)
    this.store = opts.store ?? defaultStore()
    this.saves = new SaveStore(this.store, opts.content.game, id => this.index.views.has(id))
    this.settings = loadSettings(this.store)
    this.hands = Object.fromEntries((opts.content.game?.hands ?? []).map(h => [h.id, h.font]))
    this.strings = opts.content.game?.strings ?? {}
    this.story = createStoryEngine(opts.content, this, opts.bus, {
      getSettings: () => this.settings,
      sleep: opts.sleep,
      log: this.devLog ? m => this.log(m) : undefined,
      warn: onceLogger('[story]', m => { console.warn(m); this.log(m) }),
      onIdle: () => this.onStoryIdle(),
    })
    this.subscribe()
  }

  get state(): GameState { return this.story.state }
  get isRunning(): boolean { return this.running }
  get inCctv(): boolean { return this.cctvState !== null }

  // ================================================================ lifecycle

  /** wire pointer input, gyro, visibility handling and the frame loop to the game surface */
  attach(surface: HTMLElement): void {
    this.surface = surface
    surface.style.touchAction = 'none'
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, o)
      this.disposers.push(() => el.removeEventListener(type, fn as EventListener, o))
    }
    on(surface, 'pointerdown', e => this.onPointerDown(e), { passive: false })
    on(surface, 'pointermove', e => this.onPointerMove(e), { passive: false })
    on(surface, 'pointerup', e => this.onPointerUp(e))
    on(surface, 'pointercancel', e => this.onPointerCancel(e))
    on(surface, 'lostpointercapture', e => this.onPointerCancel(e))
    on(surface, 'contextmenu', e => e.preventDefault())

    const orient = (e: DeviceOrientationEvent) => {
      if (!this.settings.motion || e.beta === null || e.gamma === null) return
      this.gyro.update({ beta: e.beta, gamma: e.gamma }, screenAngle())
    }
    window.addEventListener('deviceorientation', orient)
    this.disposers.push(() => window.removeEventListener('deviceorientation', orient))

    const vis = () => {
      if (document.visibilityState === 'hidden') {
        this.setPauseReason('hidden', true)
        this.saveNow()
      } else {
        this.lastFrame = 0
        this.setPauseReason('hidden', false)
      }
    }
    document.addEventListener('visibilitychange', vis)
    this.disposers.push(() => document.removeEventListener('visibilitychange', vis))
    const hide = () => this.saveNow()
    window.addEventListener('pagehide', hide)
    this.disposers.push(() => window.removeEventListener('pagehide', hide))

    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame)
      const dt = this.lastFrame ? (now - this.lastFrame) / 1000 : 0
      this.lastFrame = now
      this.step(dt)
    }
    this.raf = requestAnimationFrame(frame)
    this.disposers.push(() => cancelAnimationFrame(this.raf))
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) safely(d)
    if (this.saveTimer) clearTimeout(this.saveTimer)
  }

  /** apply the stored settings everywhere (UI, audio, renderer); call once after the modules are initialised */
  boot(): void {
    this.applySettings(this.settings, false)
    safely(() => this.ui.setHintsAvailable(true), this.warn, 'ui.setHintsAvailable')
  }

  hasSave(): boolean {
    return this.saves.has()
  }

  async newGame(): Promise<void> {
    this.story.reset()
    this.state.endingsSeen = this.saves.endingsSeen()
    await this.startNight()
  }

  async continueGame(): Promise<boolean> {
    const file = this.saves.load()
    if (!file) return false
    this.story.load(file.state)
    const meta = this.saves.endingsSeen()
    for (const id of meta) if (!this.state.endingsSeen.includes(id)) this.state.endingsSeen.push(id)
    this.chatTimes = { ...(file.extra.chatTimes ?? {}) }
    const stack = file.extra.returnStack ?? (this.state.returnView ? [this.state.returnView] : [])
    await this.beginSession(stack, false)
    return true
  }

  /** advance clocks, dwell, tension and gyro smoothing by dt seconds (the frame loop calls this) */
  step(dt: number): void {
    if (!this.running || this.endingActive) return
    const d = Math.max(0, Math.min(0.25, dt))
    this.story.tick(d)
    this.tensionAcc += d
    if (this.tensionAcc >= 0.25) {
      this.tensionAcc = 0
      this.applyTension()
    }
    if (this.settings.motion && this.gyro.active && !this.touchParallax) {
      const [x, y] = this.gyro.step(d)
      this.renderer.setParallaxInput(x, y)
    }
  }

  private async startNight(): Promise<void> {
    if (!this.index.views.has(this.state.view)) this.state.view = this.fallbackStart()
    this.chatTimes = {}
    await this.beginSession([], true)
  }

  private async beginSession(stack: string[], fresh: boolean): Promise<void> {
    this.current = null
    this.cctvState = null
    this.returnStack = [...stack]
    this.flashDisabled = false
    this.jumpScareCount = fresh ? 0 : this.jumpScareCount
    this.preloaded.clear()
    this.pauseReasons.clear()
    this.signalBars = undefined
    this.signalShown = false
    this.recallState.clear()
    // nothing is running yet: this state is consistent and can be written while the first sequences run
    this.idleSnapshot = { state: this.story.serialize(), written: false }
    this.pendingSave = false
    this.running = true
    this.endingActive = false
    // the story stays paused (no clocks, no condition checks) until the first picture is up and the night's first
    // events are queued, so condition triggers can never run ahead of 'start' / 'enterView'
    this.story.setPaused(true)
    const first = this.index.views.has(this.state.view) ? this.state.view : this.fallbackStart()
    // restore the saved view's signal silently, so it does not read as a condition edge on 继续
    this.story.setSignal(this.resolve(first)?.signal, { silent: true })
    this.syncPhone()
    safely(() => this.renderer.setFlashlight({ on: this.state.flashlight }), this.warn, 'renderer.setFlashlight')
    this.lastTension = -1
    this.applyTension()
    const view = this.index.views.has(this.state.view) ? this.state.view : this.fallbackStart()
    let loading = false
    const loadingTimer = setTimeout(() => {
      loading = true
      safely(() => this.ui.showLoading(-1), this.warn, 'ui.showLoading')
    }, LOADING_DELAY_MS)
    const hideLoading = () => {
      clearTimeout(loadingTimer)
      if (loading) safely(() => this.ui.showLoading(null), this.warn, 'ui.showLoading')
      loading = false
    }
    try {
      await this.arrive(view, async to => {
        try { await this.renderer.showView(to, 'black') } finally { hideLoading() }
      }, {
        beforeEvents: fresh ? () => { void this.story.emit('start') } : undefined,
      })
    } finally {
      hideLoading()
    }
    this.syncPause()
    if (this.state.chatQueue?.length) void this.flushChatQueue()
    this.saveNow()
  }

  // ================================================================ pause reasons

  private setPauseReason(r: PauseReason, on: boolean): void {
    if (on) this.pauseReasons.add(r)
    else this.pauseReasons.delete(r)
    this.syncPause()
  }

  /** the story runs only while the game runs, no ending is on screen and nothing pauses it */
  private syncPause(): void {
    if (!this.running || this.endingActive) return
    this.story.setPaused(this.pauseReasons.size > 0)
  }

  /**
   * Title screen: start fetching the first picture (the saved view, else the start view) while the player reads the
   * title, so the first frame after the tap is quick even on a cold start.
   */
  warm(): void {
    try {
      const id = this.saves.load()?.state.view ?? this.content.game?.start?.view
      const v = id ? this.resolve(id) : null
      if (!v) return
      const paths = [v.still, v.depth, v.loop?.file, ...v.lightOnly].filter((p): p is string => !!p)
      if (paths.length) this.renderer.preload(paths)
    } catch (e) {
      this.warn(`warm-up failed: ${String(e)}`)
    }
  }

  private fallbackStart(): string {
    const s = this.content.game?.start?.view
    if (s && this.index.views.has(s)) return s
    return this.index.views.keys().next().value ?? ''
  }

  // ================================================================ settings

  applySettings(next: Settings, persist = true): void {
    const s = sanitizeSettings(next)
    const changed = JSON.stringify(s) !== JSON.stringify(this.settings)
    this.settings = s
    safely(() => this.audio.setVolumes(s), this.warn, 'audio.setVolumes')
    safely(() => this.renderer.setQuality(s.quality), this.warn, 'renderer.setQuality')
    safely(() => this.ui.setSettings(s), this.warn, 'ui.setSettings')
    if (!s.motion) {
      this.gyro.reset()
      safely(() => this.renderer.setParallaxInput(0, 0))
    }
    this.updateHints()
    if (changed) this.queueRefresh()
    if (persist) saveSettings(this.store, s)
  }

  // ================================================================ bus

  private subscribe(): void {
    const b = this.bus
    this.disposers.push(
      b.on('input:tap', p => { if (p) this.handleTap(p.x, p.y) }),
      b.on('input:drag', p => { if (p) this.handleDrag(p.x, p.y, p.phase) }),
      b.on('ui:flashlight', p => this.onUiFlashlight(!!p?.on)),
      b.on('ui:phone', p => {
        if (!p?.open || !this.running) return
        this.uiSound('ui_phone')
        void this.story.emit('phoneOpen', p.app ?? 'home')
      }),
      b.on('ui:chatOpen', p => { if (p?.thread && this.running) void this.story.emit('chatOpen', p.thread) }),
      b.on('ui:settings', s => {
        if (!s || typeof s !== 'object') return
        // merge over the current settings so a partial payload never resets the rest to defaults
        const next = sanitizeSettings({ ...this.settings, ...s })
        if (JSON.stringify(next) !== JSON.stringify(this.settings)) this.applySettings(next, true)
      }),
      b.on('ui:back', () => { if (this.canAct()) void this.back() }),
      b.on('ui:menu', () => this.quitToTitle()),
      b.on('ui:pause', p => this.setPauseReason('settings', !!p?.paused)),
      b.on('ui:doc', p => { if (p?.doc) this.onUiDoc(p.doc) }),
      b.on('ui:chatReply', p => { if (p && typeof p.message === 'string') this.onChatReply(p.message, p.index) }),
    )
  }

  /** a document the player holds (kept, seen, or attached to a delivered message), opened from the phone */
  private onUiDoc(id: string): void {
    if (!this.running || this.endingActive || !this.index.docs.has(id)) return
    const delivered = this.deliveredIds()
    const held = this.state.notes.includes(id) || this.state.seen.includes(id)
      || [...delivered].some(m => this.index.messages.get(m)?.doc === id)
    if (!held) return
    void this.openDoc(id)
  }

  /** the player tapped reply chip `index` under chat message `messageId` (answered once per night) */
  private onChatReply(messageId: string, index: number): void {
    if (!this.running || this.endingActive) return
    const msg = this.index.messages.get(messageId)
    const r = Number.isInteger(index) ? msg?.replies?.[index] : undefined
    if (!msg || !r) return
    if (!this.deliveredIds().has(messageId)) return
    if (this.state.replies?.[messageId] !== undefined) return
    ;(this.state.replies ??= {})[messageId] = index
    this.pushMessage(msg, { silent: true })
    const actions: Action[] = [...(r.message ? [{ do: 'chat', message: r.message } as Action] : []), ...(r.actions ?? [])]
    this.scheduleSave()
    if (actions.length) void this.story.run(actions)
  }

  /** save and leave to the title screen (the save can be continued) */
  quitToTitle(): void {
    if (!this.running || this.endingActive) return
    this.saveNow()
    this.running = false
    this.story.setPaused(true)
    safely(() => this.audio.stopAll(1), this.warn, 'audio.stopAll')
    this.onTitle?.()
  }

  // ================================================================ pointer input

  private onPointerDown(e: PointerEvent): void {
    if (!e.isPrimary || this.pointer) return
    e.preventDefault()
    try { this.surface?.setPointerCapture(e.pointerId) } catch { /* not capturable */ }
    const p: PointerTrack = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), drag: false, timer: null }
    p.timer = setTimeout(() => {
      if (this.pointer === p && !p.drag) this.beginDrag(p)
    }, DRAG_TIME + 10)
    this.pointer = p
  }

  private onPointerMove(e: PointerEvent): void {
    const p = this.pointer
    if (!p || p.id !== e.pointerId) return
    e.preventDefault()
    p.x = e.clientX
    p.y = e.clientY
    if (!p.drag && isDrag(p.x - p.x0, p.y - p.y0, performance.now() - p.t0)) this.beginDrag(p)
    if (p.drag) this.bus.emit('input:drag', { x: p.x, y: p.y, phase: 'move' })
  }

  private onPointerUp(e: PointerEvent): void {
    const p = this.pointer
    if (!p || p.id !== e.pointerId) return
    this.endPointer(p)
    if (p.drag) this.bus.emit('input:drag', { x: e.clientX, y: e.clientY, phase: 'end' })
    else if (!isDrag(e.clientX - p.x0, e.clientY - p.y0, performance.now() - p.t0)) this.bus.emit('input:tap', { x: e.clientX, y: e.clientY })
  }

  private onPointerCancel(e: PointerEvent): void {
    const p = this.pointer
    if (!p || p.id !== e.pointerId) return
    this.endPointer(p)
    if (p.drag) this.bus.emit('input:drag', { x: p.x, y: p.y, phase: 'end' })
  }

  private endPointer(p: PointerTrack): void {
    if (p.timer) clearTimeout(p.timer)
    this.pointer = null
  }

  private beginDrag(p: PointerTrack): void {
    p.drag = true
    this.bus.emit('input:drag', { x: p.x, y: p.y, phase: 'start' })
  }

  private handleDrag(x: number, y: number, phase: 'start' | 'move' | 'end'): void {
    // flashlight on: the renderer moves the beam (it listens to input:drag itself)
    if (this.state.flashlight || !this.settings.motion || this.gyro.active) {
      if (this.touchParallax) this.endTouchParallax()
      return
    }
    if (phase === 'start') { this.touchParallax = { x, y }; return }
    if (!this.touchParallax) return
    if (phase === 'end') { this.endTouchParallax(); return }
    const { w, h } = this.surfaceSize()
    const px = Math.max(-1, Math.min(1, (x - this.touchParallax.x) / (w * 0.4)))
    const py = Math.max(-1, Math.min(1, (y - this.touchParallax.y) / (h * 0.4)))
    this.renderer.setParallaxInput(px, py)
  }

  private endTouchParallax(): void {
    this.touchParallax = null
    safely(() => this.renderer.setParallaxInput(0, 0))
  }

  private surfaceSize(): { left: number; top: number; w: number; h: number } {
    const r = this.surface?.getBoundingClientRect()
    if (r && r.width > 0 && r.height > 0) return { left: r.left, top: r.top, w: r.width, h: r.height }
    const w = typeof window !== 'undefined' ? window.innerWidth : 1180
    const h = typeof window !== 'undefined' ? window.innerHeight : 820
    return { left: 0, top: 0, w, h }
  }

  /** true when the player may interact with the scene right now */
  canAct(): boolean {
    return this.running && !this.endingActive && !this.cutsceneBlocked && this.busyInput === 0 && this.navCount === 0 && this.modal === 0
  }

  /** tap at screen px (what input:tap does) */
  handleTap(x: number, y: number): void {
    if (!this.canAct()) return
    const cur = this.current
    if (!cur) return
    const s = this.surfaceSize()
    const zone = zoneAt(x - s.left, y - s.top, s.w, s.h)
    if (this.cctvState) {
      this.cctvTap(zone)
      return
    }
    const f = this.renderer.screenToFrame(x, y)
    if (f) {
      const [fx, fy] = f
      const hs = pickSmallest(cur.hotspots, h => h.area, fx, fy, h => !h.needsLight || this.renderer.isLit(fx, fy))
      if (hs) { void this.useHotspot(hs); return }
      const ex = pickSmallest(cur.exits, e => e.area, fx, fy)
      if (ex) { void this.takeExit(ex); return }
    }
    if (zone && zone !== 'back' && cur.turns[zone]) { void this.turn(zone); return }
    if (zone === 'back') {
      if (cur.turns.back) { void this.turn('back'); return }
      if (cur.kind !== 'scene') { void this.back(); return }
    }
    if (this.state.flashlight) {
      this.bus.emit('input:drag', { x, y, phase: 'start' })
      this.bus.emit('input:drag', { x, y, phase: 'end' })
    }
  }

  // ================================================================ navigation

  /** present a view: resolve → renderer → audio → preload → story events (serialized) */
  private arrive(
    id: string,
    present: (to: ResolvedViewEx) => Promise<unknown>,
    o: { beforeEvents?: () => void; yawMs?: number; timeoutMs?: number } = {},
  ): Promise<boolean> {
    const run = async (): Promise<boolean> => {
      const entry = this.index.views.get(id)
      if (!entry) { this.warn(`missing view "${id}"`); return false }
      const prev = this.current
      const prevLoc = prev?.locationId
      this.navCount++
      try {
        if (this.cctvState) await this.exitCctvMode()
        const to = this.resolve(id)!
        this.story.setView(id, prev?.id === id ? { revisit: true } : undefined)
        this.state.returnView = this.returnStack[this.returnStack.length - 1]
        if (this.state.returnView === undefined) delete this.state.returnView
        this.current = to
        this.applySignal(to)
        if (to.locationId !== prevLoc) {
          safely(() => this.audio.setLocation(entry.location, c => this.story.evaluate(c), f => this.story.getFlag(f)), this.warn, 'audio.setLocation')
        }
        safely(() => this.audio.setYaw(to.yaw, o.yawMs ?? 0), this.warn, 'audio.setYaw')
        safely(() => this.audio.setViewSounds(to.sounds), this.warn, 'audio.setViewSounds')
        await withTimeout(Promise.resolve().then(() => present(to)), o.timeoutMs ?? 15000, undefined, `present ${id}`, this.warn)
        this.bus.emit('state:view', { view: to, from: prev?.id })
        this.preload(to)
        this.updateHints()
        o.beforeEvents?.()
        if (prev && prev.id !== id) void this.story.emit('leaveView', prev.id)
        if (prevLoc && prevLoc !== to.locationId) void this.story.emit('leaveLocation', prevLoc)
        void this.story.emit('enterView', id)
        if (to.locationId !== prevLoc) void this.story.emit('enterLocation', to.locationId)
        if (this.reresolvePending) { this.reresolvePending = false; this.reresolve() }
        if (to.kind === 'cctv' && this.current?.id === id) await this.enterCctvMode()
        this.scheduleSave()
        return true
      } finally {
        this.navCount--
      }
    }
    const p = this.navChain.then(run, run)
    this.navChain = p.catch(() => undefined)
    return p.catch(e => { this.warn(`enter ${id} failed: ${String(e)}`); return false })
  }

  /** resolve a view for the current state (null if it doesn't exist) */
  resolve(id: string): ResolvedViewEx | null {
    const e = this.index.views.get(id)
    if (!e) return null
    return resolveView(e.view, e.location, c => this.story.evaluate(c), this.index.clips, this.warn)
  }

  /** dev / story: jump straight to a view (cut) */
  async jumpToView(id: string, style: 'cut' | 'fade' | 'black' = 'fade'): Promise<void> {
    const kind = this.index.views.get(id)?.view.kind ?? 'scene'
    if (kind === 'scene') this.returnStack = []
    else if (this.state.view !== id && !this.returnStack.includes(this.state.view)) this.returnStack.push(this.state.view)
    await this.arrive(id, to => this.renderer.showView(to, style))
  }

  async takeExit(exit: ResolvedExit): Promise<void> {
    if (exit.blocked && !this.freeRoam) {
      this.busyInput++
      try { await this.story.run(exit.locked ?? []) } finally { this.busyInput-- }
      return
    }
    const from = this.state.view
    const ep = this.story.epoch
    this.busyInput++
    try {
      if (exit.actions?.length) {
        // flag changes made by the exit's actions show up on the arrival, never on the departure view
        this.navCount++
        try {
          await this.story.run(exit.actions)
        } finally {
          this.navCount--
        }
      }
      if (this.story.epoch !== ep || this.state.view !== from || !this.running || !this.index.views.has(exit.to)) {
        if (this.running && this.index.views.has(from) && !this.index.views.has(exit.to)) this.warn(`exit ${exit.id}: missing view "${exit.to}"`)
        this.flushReresolve()
        return
      }
      void this.story.emit('exit', exit.id)
      const clip = exit.clip ? this.clipRef(exit.clip) : undefined
      const clipDef = clip ? this.index.clips.get(clip.id) : undefined
      const surface = this.index.views.get(from)?.location.surface ?? 'tile'
      const kind = this.index.views.get(exit.to)!.view.kind ?? 'scene'
      if (kind === 'scene') this.returnStack = []
      else this.returnStack.push(from)
      const ok = await this.arrive(exit.to, async to => {
        if (clip) {
          await this.renderer.transition(clip, to, {
            onStart: t0 => {
              this.scheduleCues(clip.id, t0)
              if (clipDef?.footsteps !== false) safely(() => this.audio.footsteps(surface, Math.max(2, Math.round(clip.duration * 1.7)), clip.duration), this.warn, 'audio.footsteps')
            },
          })
        } else {
          const style = exit.style ?? 'walk'
          if (style === 'walk') safely(() => this.audio.footsteps(surface, 3, 1.2), this.warn, 'audio.footsteps')
          const focus = areaFocus(exit.area)
          await this.renderer.move(to, style, focus ? { focus } : undefined)
        }
      }, { yawMs: clip ? clip.duration * 1000 : 0, timeoutMs: ((clip?.duration ?? 2) + 12) * 1000 })
      if (ok && this.state.clockMode === 'beats') {
        const cfg = this.content.game?.clock ?? {}
        const add = exit.minutes ?? (clip ? cfg.exit ?? 2 : cfg.pushStep ?? 1)
        this.story.advance(add, { cap: true })
      }
    } finally {
      this.busyInput--
    }
  }

  /** a re-resolve deferred while navigating, when the navigation did not happen after all */
  private flushReresolve(): void {
    if (this.reresolvePending && this.navCount === 0) {
      this.reresolvePending = false
      this.reresolve()
    }
  }

  /** beats mode: the clock cost of a close-up or a hotspot document (game.clock.closeup, default 0) */
  private closeupAdvance(): void {
    if (this.state.clockMode !== 'beats') return
    this.story.advance(this.content.game?.clock?.closeup ?? 0, { cap: true })
  }

  async turn(dir: TurnDir): Promise<void> {
    const target = this.current?.turns[dir]
    if (!target || !this.index.views.has(target)) return
    const surface = this.current ? this.index.locations.get(this.current.locationId)?.surface ?? 'tile' : 'tile'
    this.busyInput++
    try {
      if ((this.index.views.get(target)!.view.kind ?? 'scene') === 'scene') this.returnStack = []
      safely(() => this.audio.footsteps(surface, 1, TURN_MS / 1000), this.warn, 'audio.footsteps')
      this.uiSound('turn')
      await this.arrive(target, to => this.renderer.turn(to, dir, TURN_MS), { yawMs: TURN_MS })
    } finally {
      this.busyInput--
    }
  }

  async useHotspot(h: Hotspot): Promise<void> {
    const from = this.state.view
    const ep = this.story.epoch
    this.busyInput++
    try {
      this.story.markSeen(h.id)
      let clipPlayed = false
      if (h.clip) {
        const ref = this.clipRef(h.clip)
        if (ref) {
          await withTimeout(this.renderer.playClip(ref, { layer: 'base', onStart: t0 => this.scheduleCues(ref.id, t0) }), (ref.duration + 8) * 1000, undefined, `clip ${ref.id}`, this.warn)
          clipPlayed = true
          void this.story.emit('clipEnd', ref.id)
        }
      }
      if (this.story.epoch !== ep) return
      if (h.closeup && this.index.views.has(h.closeup)) {
        this.returnStack.push(from)
        const ok = await this.arrive(h.closeup, to => (clipPlayed ? this.renderer.showView(to, 'fade') : this.renderer.move(to, 'walk')))
        if (!ok) this.returnStack.pop()
        else this.closeupAdvance()
      } else {
        if (h.closeup) this.warn(`hotspot ${h.id}: missing close-up "${h.closeup}"`)
        if (h.doc) {
          await this.openDoc(h.doc)
          if (this.story.epoch === ep) this.closeupAdvance()
        }
        if (clipPlayed && this.state.view === from && this.current) await this.renderer.showView(this.current, 'fade')
      }
      if (this.story.epoch !== ep) return
      if (h.actions?.length) await this.story.run(h.actions)
      if (this.story.epoch === ep) void this.story.emit('hotspot', h.id)
    } finally {
      this.busyInput--
    }
  }

  /** back gesture: leave CCTV, back out of a close-up, or turn around in a scene */
  async back(): Promise<void> {
    const cur = this.current
    if (!cur) return
    if (this.cctvState) {
      await this.exitCctvMode()
      if (cur.kind === 'cctv') await this.closeupBack()
      return
    }
    if (cur.kind === 'scene') {
      if (cur.turns.back) await this.turn('back')
      return
    }
    await this.closeupBack()
  }

  private async closeupBack(): Promise<void> {
    const cur = this.current
    if (!cur) return
    const top = this.returnStack[this.returnStack.length - 1]
    const target = (cur.back && this.index.views.has(cur.back) ? cur.back : undefined) ?? (top && this.index.views.has(top) ? top : undefined) ?? this.sceneIn(cur.locationId)
    if (!target || target === cur.id) return
    const i = this.returnStack.lastIndexOf(target)
    if (i >= 0) this.returnStack.length = i
    else if ((this.index.views.get(target)?.view.kind ?? 'scene') === 'scene') this.returnStack = []
    const rev = cur.backClip ? this.index.reversed.get(cur.backClip) : undefined
    const ref = rev ? this.clipRef(rev.id) : undefined
    this.busyInput++
    try {
      await this.arrive(target, to =>
        ref ? this.renderer.transition(ref, to, { onStart: t0 => this.scheduleCues(ref.id, t0) }) : this.renderer.move(to, 'fade'),
      { timeoutMs: ((ref?.duration ?? 1) + 12) * 1000 })
    } finally {
      this.busyInput--
    }
  }

  private sceneIn(locationId: string): string | undefined {
    const loc = this.index.locations.get(locationId)
    return loc?.views.find(v => (v.kind ?? 'scene') === 'scene')?.id ?? this.fallbackStart()
  }

  // ================================================================ clips and cues

  clipRef(id: string, region?: Rect): ResolvedClipRef | undefined {
    const ref = makeClipRef(this.index.clips, { clip: id, region }, this.warn)
    return ref
  }

  /**
   * cues of a clip; derived reversed / retimed / graded clips without their own cues inherit the source's (a trim
   * drops the cues outside [start, end] and shifts the rest by −start), mirrored / scaled to this clip's duration
   */
  cuesOf(clip: Clip): NonNullable<Clip['cues']> {
    if (clip.cues?.length) return clip.cues
    const d = clip.derive
    const srcId = d?.reverseOf ?? d?.retimeOf ?? d?.gradeOf
    const src = srcId ? this.index.clips.get(srcId) : undefined
    if (!d || !src) return []
    const srcCues = this.cuesOf(src)
    if (!srcCues.length) return []
    let cues = srcCues
    let srcDur = src.duration
    const trim = d.trim
    if (trim && trim.length === 2 && trim[1] > trim[0]) {
      const [a, b] = trim
      cues = cues.filter(c => c.t >= a && c.t <= b).map(c => ({ ...c, t: c.t - a }))
      srcDur = Math.max(0, Math.min(b, src.duration > 0 ? src.duration : b) - a)
    }
    if (d.reverseOf) return cues.map(c => ({ ...c, t: Math.max(0, clip.duration - c.t * (clip.duration / (srcDur || clip.duration))) })).sort((x, y) => x.t - y.t)
    const scale = srcDur > 0 ? clip.duration / srcDur : 1 / (d.speed || 1)
    return cues.map(c => ({ ...c, t: c.t * scale }))
  }

  /** schedule a clip's sound cues relative to the moment its first frame was presented (performance.now() t0) */
  scheduleCues(clipId: string, t0: number): void {
    const clip = this.index.clips.get(clipId)
    if (!clip) return
    const cues = this.cuesOf(clip)
    if (!cues.length) return
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const elapsed = Math.max(0, (now - (Number.isFinite(t0) ? t0 : now)) / 1000)
    for (const cue of cues) {
      const delay = cue.t - elapsed
      if (delay < -0.25) continue
      safely(() => this.audio.play(cue.sound, { at: cue.at, gain: cue.gain, delay: Math.max(0, delay) }), this.warn, `cue ${cue.sound}`)
      if (this.index.sounds.get(cue.sound)?.caption) {
        const ep = this.story.epoch
        setTimeout(() => { if (this.running && this.story.epoch === ep) this.showCaption(cue.sound) }, Math.max(0, delay) * 1000)
      }
    }
  }

  /** a Sound.caption ("〔咔哒〕"), when subtitles are on and no voice line owns the subtitle */
  private showCaption(soundId: string): void {
    const cap = this.index.sounds.get(soundId)?.caption
    if (!cap || !this.settings.subtitles) return
    if (this.subOwner !== 0 && this.subOwner !== this.captionOwner) return
    void this.subtitle(cap, CAPTION_SEC)
    this.captionOwner = this.subOwner
  }

  // ================================================================ state refresh

  private queueRefresh(): void {
    if (this.refreshQueued) return
    this.refreshQueued = true
    queueMicrotask(() => {
      this.refreshQueued = false
      if (!this.running) return
      safely(() => this.audio.refresh(), this.warn, 'audio.refresh')
      this.refreshChat()
      if (this.navCount > 0) { this.reresolvePending = true; return }
      this.reresolve()
    })
  }

  /** re-resolve the current view; cross-dissolve if its picture changed */
  private reresolve(): void {
    const cur = this.current
    if (!cur) return
    const next = this.resolve(cur.id)
    if (!next) return
    const vChanged = visualKey(next) !== visualKey(cur)
    const lChanged = layersKey(next) !== layersKey(cur)
    const iChanged = interactiveKey(next) !== interactiveKey(cur)
    const sChanged = soundsKey(next) !== soundsKey(cur)
    this.current = next
    this.applySignal(next)
    if ((vChanged || lChanged) && !this.cctvState) {
      const def = this.index.views.get(cur.id)?.view
      const sec = def ? variantTransition(def, cur.variants, next.variants) : undefined
      safely(() => this.renderer.showView(next, sec === 0 ? 'cut' : 'fade', sec ? { fadeMs: sec * 1000 } : undefined), this.warn, 'renderer.showView')
    }
    if (sChanged) safely(() => this.audio.setViewSounds(next.sounds), this.warn, 'audio.setViewSounds')
    if (vChanged || iChanged || lChanged) {
      this.updateHints()
      this.preload(next)
      this.bus.emit('state:view', { view: next, from: cur.id })
    }
    if (this.cctvState) void this.refreshCctv()
  }

  private preload(cur: ResolvedViewEx): void {
    try {
      const plan = planPreload(this.index, cur, id => this.resolve(id))
      this.renderer.preload(plan.preload)
      const release = [...this.preloaded].filter(p => !plan.keep.has(p))
      if (release.length) this.renderer.release(release)
      for (const p of release) this.preloaded.delete(p)
      for (const p of plan.preload) this.preloaded.add(p)
      if (plan.sounds.length) safely(() => this.audio.preload(plan.sounds), this.warn, 'audio.preload')
    } catch (e) {
      this.warn(`preload failed: ${String(e)}`)
    }
  }

  private updateHints(): void {
    const cur = this.current
    if (!this.settings.hints || !cur || !this.running) {
      safely(() => this.renderer.setHints(false, []))
      return
    }
    const areas: { area: Area; kind: 'hotspot' | 'exit' | 'turn' }[] = []
    if (this.cctvState) {
      if (this.cctvState.feeds.length > 1) areas.push({ area: ZONE_RECTS.left, kind: 'turn' }, { area: ZONE_RECTS.right, kind: 'turn' })
      areas.push({ area: ZONE_RECTS.back, kind: 'turn' })
    } else {
      for (const h of cur.hotspots) areas.push({ area: h.area, kind: 'hotspot' })
      for (const e of cur.exits) areas.push({ area: e.area, kind: 'exit' })
      for (const d of ['left', 'right', 'back'] as const) if (cur.turns[d]) areas.push({ area: ZONE_RECTS[d], kind: 'turn' })
      if (cur.kind !== 'scene' && !cur.turns.back) areas.push({ area: ZONE_RECTS.back, kind: 'turn' })
    }
    safely(() => this.renderer.setHints(true, areas), this.warn, 'renderer.setHints')
  }

  // ================================================================ tension

  private applyTension(force = false): void {
    const eff = effectiveTension(this.state.tension, this.story.dwell().location)
    if (!force && Math.abs(eff - this.lastTension) < 0.004) return
    this.lastTension = eff
    safely(() => this.audio.setTension(eff), this.warn, 'audio.setTension')
    this.bus.emit('state:tension', { tension: eff })
  }

  /** the tension the audio currently gets (story base + dwell) */
  get effectiveTension(): number {
    return effectiveTension(this.state.tension, this.story.dwell().location)
  }

  // ================================================================ phone, chat, notes

  private syncPhone(): void {
    const phone = this.ui.phone
    safely(() => phone.setThreads(this.content.chat?.threads ?? []), this.warn, 'phone.setThreads')
    for (const t of this.content.chat?.threads ?? []) {
      for (const id of t.history ?? []) {
        const m = this.index.messages.get(id)
        if (m) safely(() => phone.pushChat({ ...m, time: m.time ?? '' }, { silent: true }))
        else this.warn(`thread ${t.id}: missing history message "${id}"`)
      }
    }
    for (const id of this.state.chat) {
      const m = this.index.messages.get(id)
      if (m) safely(() => phone.pushChat({ ...m, time: m.time ?? this.chatTimes[id] ?? formatClock(this.state.minute) }, { silent: true }))
    }
    this.refreshNotes()
    safely(() => phone.setClock(this.state.minute))
    safely(() => phone.setFlashlight(this.state.flashlight, this.flashDisabled))
    this.updateBattery()
  }

  private updateBattery(): void {
    const pct = Math.round(Math.max(5, Math.min(100, 82 - this.state.minute * 0.15)))
    safely(() => this.ui.phone.setBattery(pct))
  }

  private notesList(): Note[] {
    const out: Note[] = []
    for (const id of this.state.notes) {
      const n = this.index.notes.get(id)
      if (n) { out.push(n); continue }
      const d = this.index.docs.get(id)
      if (d) out.push({ id: d.id, title: d.title, text: this.docText(id) })
    }
    return out
  }

  /** plain text of a kept doc for the notes app, with the player's pencil marks */
  docText(docId: string): string {
    const d = this.index.docs.get(docId)
    if (!d) return ''
    const lines: string[] = []
    for (const page of d.pages) {
      for (const b of page.blocks) {
        if (b.lightOnly || !this.story.evaluate(b.when)) continue
        const mark = b.id ? this.state.marks[b.id] : undefined
        lines.push(mark ? `【${mark}】${b.text}` : b.text)
      }
    }
    return lines.join('\n')
  }

  private refreshNotes(): void {
    safely(() => this.ui.phone.setNotes(this.notesList()), this.warn, 'phone.setNotes')
  }

  // ================================================================ flashlight

  private onUiFlashlight(on: boolean): void {
    if (!this.running) return
    if (on && this.flashDisabled) {
      safely(() => this.ui.phone.setFlashlight(false, true))
      return
    }
    if (this.state.flashlight === on) return
    this.state.flashlight = on
    this.uiSound('ui_flashlight')
    safely(() => this.renderer.setFlashlight({ on }), this.warn, 'renderer.setFlashlight')
    safely(() => this.ui.phone.setFlashlight(on, false))
    if (on && this.touchParallax) this.endTouchParallax()
    this.scheduleSave()
  }

  /** a UI click (flashlight switch, phone) when the content defines that sound id */
  private uiSound(id: string): void {
    if (!this.index.sounds.has(id)) return
    safely(() => this.audio.play(id), this.warn, `sound ${id}`)
  }

  // ================================================================ CCTV

  private allFeeds(): CctvFeed[] {
    const cur = this.current
    if (cur?.feeds.length) return cur.feeds
    const out: CctvFeed[] = []
    for (const { view } of this.index.views.values()) {
      if (view.kind !== 'cctv') continue
      for (const f of view.feeds ?? []) if (this.story.evaluate(f.when)) out.push(f)
    }
    return out
  }

  private async enterCctvMode(feedId?: string): Promise<void> {
    const feeds = this.allFeeds()
    if (!feeds.length) { this.warn('no CCTV feeds available'); return }
    const i = feedId ? feeds.findIndex(f => f.id === feedId) : this.cctvState ? this.cctvState.index : 0
    this.cctvState = { feeds, index: Math.max(0, Math.min(feeds.length - 1, i)), key: '' }
    await this.showFeed()
    this.updateHints()
  }

  private feedView(f: CctvFeed): ResolvedViewEx | null {
    const v = this.resolve(f.view)
    if (!v) { this.warn(`CCTV feed ${f.id}: missing view "${f.view}"`); return null }
    if (f.still) {
      const out: ResolvedViewEx = { ...v, still: f.still, lightOnly: [] }
      delete out.depth
      return out
    }
    return v
  }

  private async showFeed(): Promise<void> {
    const st = this.cctvState
    if (!st) return
    const f = st.feeds[st.index]
    if (!f) return
    const view = this.feedView(f)
    if (!view) return
    const overlay = f.overlayClip ? makeClipRef(this.index.clips, f.overlayClip, this.warn) : undefined
    st.key = f.id + '|' + visualKey(view) + '|' + (overlay?.file ?? '')
    const secs = Math.floor((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) % 60
    const time = cctvStamp(this.state.minute, secs, this.strings['cctv.date'])
    this.story.markSeen(f.id)
    await withTimeout(this.renderer.setCctv({ view, name: f.name, time, ...(overlay ? { overlay } : {}) }), 8000, undefined, 'renderer.setCctv', this.warn)
    if (this.cctvState === st) void this.story.emit('cctvFeed', f.id)
  }

  private async refreshCctv(): Promise<void> {
    const st = this.cctvState
    if (!st) return
    const feeds = this.allFeeds()
    if (!feeds.length) { await this.exitCctvMode(); return }
    const curId = st.feeds[st.index]?.id
    const idx = feeds.findIndex(f => f.id === curId)
    st.feeds = feeds
    st.index = idx >= 0 ? idx : Math.min(st.index, feeds.length - 1)
    const f = feeds[st.index]!
    const view = this.feedView(f)
    const overlay = f.overlayClip ? makeClipRef(this.index.clips, f.overlayClip) : undefined
    const key = view ? f.id + '|' + visualKey(view) + '|' + (overlay?.file ?? '') : ''
    if (key !== st.key) await this.showFeed()
    this.updateHints()
  }

  private async exitCctvMode(): Promise<void> {
    if (!this.cctvState) return
    this.cctvState = null
    await withTimeout(this.renderer.setCctv(null), 5000, undefined, 'renderer.setCctv(null)', this.warn)
    this.updateHints()
  }

  private cctvTap(zone: Zone): void {
    const st = this.cctvState
    if (!st) return
    if (zone === 'back') { void this.back(); return }
    if ((zone === 'left' || zone === 'right') && st.feeds.length > 1) {
      st.index = (st.index + (zone === 'left' ? -1 : 1) + st.feeds.length) % st.feeds.length
      this.busyInput++
      void this.showFeed().finally(() => { this.busyInput-- })
    }
  }

  // ================================================================ saving

  private scheduleSave(): void {
    if (!this.running || this.endingActive) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.saveNow() }, SAVE_DEBOUNCE_MS)
  }

  /**
   * Write the autosave now. A half-run sequence is never saved: while the story is busy, the last idle snapshot is
   * written instead (once) and the current state follows as soon as the story is idle again.
   */
  saveNow(): boolean {
    if (!this.running || this.endingActive) return false
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null }
    if (this.story.busy) {
      this.pendingSave = true
      const snap = this.idleSnapshot
      if (snap && !snap.written) {
        snap.written = true
        return this.saves.save(snap.state, { chatTimes: { ...this.chatTimes }, returnStack: [...this.returnStack] })
      }
      return false
    }
    this.pendingSave = false
    return this.saves.save(this.story.serialize(), { chatTimes: { ...this.chatTimes }, returnStack: [...this.returnStack] })
  }

  private onStoryIdle(): void {
    if (!this.running || this.endingActive) return
    this.idleSnapshot = { state: this.story.serialize(), written: false }
    if (this.pendingSave) {
      this.pendingSave = false
      this.scheduleSave()
    }
  }

  // ================================================================ log (dev)

  log(msg: string): void {
    if (!this.devLog) return
    const e: LogEntry = { t: Date.now(), msg }
    this.logBuf.push(e)
    if (this.logBuf.length > 500) this.logBuf.splice(0, this.logBuf.length - 500)
    for (const fn of this.logListeners) safely(() => fn(e))
    this.bus.emit('dev:log', { msg })
  }

  onLog(fn: (e: LogEntry) => void): () => void {
    this.logListeners.add(fn)
    return () => { this.logListeners.delete(fn) }
  }

  logHistory(): LogEntry[] {
    return [...this.logBuf]
  }

  /** dev: enter a chapter now */
  jumpToHour(hour: HourId): void {
    if (!(HOURS as readonly string[]).includes(hour)) return
    this.story.setChapter(hour)
  }

  /** dev: set a flag (fires flag triggers) */
  setFlag(flag: string, value: Primitive): void {
    this.story.setFlag(flag, value)
  }

  // ================================================================ ActionHost

  setInputBlocked(blocked: boolean): void {
    this.cutsceneBlocked = blocked
    safely(() => this.ui.setInputBlocked(blocked), this.warn, 'ui.setInputBlocked')
    if (blocked && this.pointer) {
      const p = this.pointer
      this.endPointer(p)
      if (p.drag) this.bus.emit('input:drag', { x: p.x, y: p.y, phase: 'end' })
    }
  }

  async goto(view: string, clip?: string, style?: 'cut' | 'fade' | 'black'): Promise<void> {
    const entry = this.index.views.get(view)
    if (!entry) { this.warn(`goto: missing view "${view}"`); return }
    const ref = clip ? this.clipRef(clip) : undefined
    const kind = entry.view.kind ?? 'scene'
    if (kind === 'scene') this.returnStack = []
    else if (this.state.view !== view && this.index.views.has(this.state.view)) this.returnStack.push(this.state.view)
    await this.arrive(view, to =>
      ref ? this.renderer.transition(ref, to, { onStart: t0 => this.scheduleCues(ref.id, t0) }) : this.renderer.showView(to, style ?? 'fade'),
    { yawMs: ref ? ref.duration * 1000 : 0, timeoutMs: ((ref?.duration ?? 2) + 12) * 1000 })
  }

  async playClip(clipId: string, region?: Rect, layer: 'base' | 'overlay' = 'base', _wait = true): Promise<void> {
    const ref = this.clipRef(clipId, region)
    if (!ref) return
    const viewAt = this.state.view
    await withTimeout(this.renderer.playClip(ref, { layer, onStart: t0 => this.scheduleCues(ref.id, t0) }), (ref.duration + 8) * 1000, undefined, `clip ${clipId}`, this.warn)
    if (layer === 'base' && this.state.view === viewAt && this.current && !this.cctvState) {
      await withTimeout(this.renderer.showView(this.current, 'fade'), 8000, undefined, 'renderer.showView', this.warn)
    }
    void this.story.emit('clipEnd', clipId)
  }

  sound(soundId: string, at?: Placement, gain?: number, occlusion?: number, pa?: boolean): void {
    safely(() => this.audio.play(soundId, { at, gain, occlusion, pa }), this.warn, `sound ${soundId}`)
  }

  stopSound(soundId: string, fade?: number): void {
    safely(() => this.audio.stop(soundId, fade), this.warn, `stopSound ${soundId}`)
  }

  async say(lineId: string, _wait = true): Promise<void> {
    const line = this.index.voice.get(lineId)
    if (!line) this.warn(`missing voice line "${lineId}"`)
    const token = ++this.subToken
    const estimate = line ? line.duration ?? Math.max(1.5, line.text.length * 0.28) : 2
    const p = Promise.resolve().then(() => this.audio.say(lineId, (text, speaker) => {
      if (!this.settings.subtitles) return
      this.subOwner = token
      safely(() => this.ui.subtitle(text, speaker))
    }))
    await withTimeout(p, (estimate + 6) * 1000, undefined, `say ${lineId}`, this.warn)
    if (this.subOwner === token) {
      this.subOwner = 0
      safely(() => this.ui.subtitle(null))
    }
  }

  subtitle(text: string, dur?: number, speaker?: string): Promise<void> {
    const token = ++this.subToken
    this.subOwner = token
    safely(() => this.ui.subtitle(text, speaker), this.warn, 'ui.subtitle')
    const sec = dur && dur > 0 ? dur : Math.max(2, [...text].length * 0.22 + 1)
    return new Promise(resolve => setTimeout(() => {
      if (this.subOwner === token) {
        this.subOwner = 0
        safely(() => this.ui.subtitle(null))
      }
      resolve()
    }, sec * 1000))
  }

  chat(messageId: string): void {
    const msg = this.index.messages.get(messageId)
    if (!msg) { this.warn(`missing chat message "${messageId}"`); return }
    const time = msg.time ?? formatClock(this.state.minute)
    this.chatTimes[messageId] = time
    safely(() => this.ui.phone.pushChat({ ...msg, time }), this.warn, 'phone.pushChat')
    if (!msg.system && !msg.recalled) {
      const thread = this.index.threads.get(msg.thread)
      const member = thread?.members.find(m => m.id === msg.from)
      const name = member?.name ?? thread?.name ?? ''
      const body = msg.text ?? this.strings['chat.image'] ?? '[图片]'
      safely(() => this.ui.notify(name ? `${name}：${body}` : body, 'chat'), this.warn, 'ui.notify')
    }
    this.scheduleSave()
  }

  notify(text: string, icon?: 'chat' | 'battery' | 'signal' | 'clock'): void {
    safely(() => this.ui.notify(text, icon), this.warn, 'ui.notify')
  }

  /** open a document (hotspot or story); resolves when it is closed, then emits 'docClosed' */
  async doc(docId: string): Promise<void> {
    await this.openDoc(docId)
  }

  async openDoc(docId: string): Promise<void> {
    const doc = this.index.docs.get(docId)
    if (!doc) { this.warn(`missing doc "${docId}"`); return }
    this.story.markSeen(docId)
    if (doc.keep && !this.state.notes.includes(docId)) {
      this.state.notes.push(docId)
      this.refreshNotes()
    }
    const cur = this.current
    const ctx: DocContext = {
      evaluate: (c?: Condition) => this.story.evaluate(c),
      lit: !cur || cur.dark.mode === 'none' || this.state.flashlight,
      marks: this.state.marks,
      onMark: (blockId, mark) => {
        if (!blockId) return
        if (mark === null) delete this.state.marks[blockId]
        else this.state.marks[blockId] = mark
        this.refreshNotes()
        this.scheduleSave()
      },
      hands: this.hands,
    }
    this.modal++
    try {
      await this.ui.openDoc(doc, ctx)
    } catch (e) {
      this.warn(`doc ${docId} failed: ${String(e)}`)
    } finally {
      this.modal--
    }
    void this.story.emit('docClosed', docId)
    this.scheduleSave()
  }

  note(noteId: string): void {
    const n = this.index.notes.get(noteId) ?? this.index.docs.get(noteId)
    if (!n) { this.warn(`missing note "${noteId}"`); return }
    this.refreshNotes()
    const prefix = this.strings['notes.added']
    if (prefix) this.notify(`${prefix}：${n.title}`)
    this.scheduleSave()
  }

  async choice(prompt: string | undefined, options: string[], timeout?: number): Promise<number> {
    this.modal++
    try {
      const r = await this.ui.choice(prompt, options, timeout)
      return typeof r === 'number' && Number.isInteger(r) && r < options.length ? r : -1
    } catch (e) {
      this.warn(`choice failed: ${String(e)}`)
      return -1
    } finally {
      this.modal--
    }
  }

  async trace(text: string, prompt?: string): Promise<void> {
    this.modal++
    try {
      await this.ui.trace(text, prompt ?? this.strings['trace.prompt'])
    } catch (e) {
      this.warn(`trace failed: ${String(e)}`)
    } finally {
      this.modal--
    }
  }

  async jumpScare(id: string, clip: string | undefined, image: string | undefined, sound: string): Promise<boolean> {
    if (!this.settings.jumpScares) return false
    this.jumpScareCount++
    this.story.markSeen(id)
    const ref = clip ? this.clipRef(clip) : undefined
    let played = false
    const hit = () => {
      if (played) return
      played = true
      safely(() => this.audio.play(sound, { gain: 1 }), this.warn, `jumpScare sound ${sound}`)
      safely(() => this.renderer.effect('shake', { dur: 0.6, strength: 1 }), this.warn, 'renderer.effect')
    }
    if (ref) {
      await withTimeout(this.renderer.playClip(ref, { layer: 'base', onStart: t0 => { hit(); this.scheduleCues(ref.id, t0) } }), (ref.duration + 6) * 1000, undefined, `jumpScare clip ${ref.id}`, this.warn)
      if (!played) {
        hit()
        if (image) await withTimeout(this.renderer.flashImage(image, 450), 4000, undefined, 'flashImage', this.warn)
      }
      if (this.current && !this.cctvState) await withTimeout(this.renderer.showView(this.current, 'cut'), 8000, undefined, 'renderer.showView', this.warn)
    } else if (image) {
      hit()
      await withTimeout(this.renderer.flashImage(image, 450), 4000, undefined, 'flashImage', this.warn)
    } else {
      hit()
      await withTimeout(this.renderer.effect('flash', { dur: 0.3, strength: 1 }), 3000, undefined, 'renderer.effect', this.warn)
    }
    this.tension(undefined, 0.1)
    return true
  }

  async effect(kind: EffectKind, dur?: number, strength?: number): Promise<void> {
    await withTimeout(this.renderer.effect(kind, { dur, strength }), ((dur ?? 1) + 5) * 1000, undefined, `effect ${kind}`, this.warn)
  }

  flashlight(on?: boolean, flicker?: number, disabled?: boolean): void {
    if (disabled !== undefined) this.flashDisabled = disabled
    if (on !== undefined) this.state.flashlight = on
    if (this.flashDisabled) this.state.flashlight = false
    safely(() => this.renderer.setFlashlight({ on: this.state.flashlight, ...(flicker !== undefined ? { flicker } : {}) }), this.warn, 'renderer.setFlashlight')
    safely(() => this.ui.phone.setFlashlight(this.state.flashlight, this.flashDisabled), this.warn, 'phone.setFlashlight')
  }

  phone(open?: boolean, app?: 'home' | 'chat' | 'notes', ring?: boolean): void {
    if (open === true) safely(() => this.ui.phone.open(app), this.warn, 'phone.open')
    else if (open === false) safely(() => this.ui.phone.close(), this.warn, 'phone.close')
    if (ring !== undefined) safely(() => this.ui.phone.ring(ring), this.warn, 'phone.ring')
  }

  async cctv(open: boolean, feed?: string): Promise<void> {
    if (open) await this.enterCctvMode(feed)
    else await this.exitCctvMode()
  }

  async ending(id: 'counted' | 'erased' | 'loop'): Promise<void> {
    if (this.endingActive || !this.running) return
    this.endingActive = true
    this.story.setPaused(true)
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null }
    try {
      this.bus.emit('game:ending', { id })
      const seen = this.saves.recordEnding(id)
      for (const e of seen) if (!this.state.endingsSeen.includes(e)) this.state.endingsSeen.push(e)
      const lines = (this.strings[`ending.${id}.text`] ?? '').split('\n').map(s => s.trim()).filter(Boolean)
      if (id === 'loop') {
        safely(() => this.audio.stopAll(1.5), this.warn, 'audio.stopAll')
        if (lines.length) await this.safeEnding(id, lines)
        await withTimeout(this.renderer.effect('glitch', { dur: 0.9, strength: 1 }), 4000, undefined, 'glitch', this.warn)
        this.story.reset({ keepPersistent: true })
        this.endingActive = false
        await this.startNight()
      } else {
        safely(() => this.audio.stopAll(3), this.warn, 'audio.stopAll')
        await this.safeEnding(id, lines, this.content.game?.credits)
        this.saves.clear()
        this.story.reset()
        this.running = false
        this.current = null
        this.cctvState = null
        this.onTitle?.()
      }
    } finally {
      this.endingActive = false
      if (this.running) this.story.setPaused(false)
    }
  }

  private async safeEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[]): Promise<void> {
    this.modal++
    try {
      await this.ui.showEnding(id, lines, credits)
    } catch (e) {
      this.warn(`showEnding failed: ${String(e)}`)
    } finally {
      this.modal--
    }
  }

  tension(set?: number, add?: number): void {
    const next = typeof set === 'number' ? set : this.state.tension + (add ?? 0)
    this.state.tension = clamp01(next)
    this.applyTension()
  }

  async silence(dur: number, _wait = true): Promise<void> {
    await withTimeout(this.audio.silence(dur), (Math.max(0, dur) + 4) * 1000, undefined, 'audio.silence', this.warn)
  }

  save(): void {
    this.saveNow()
    const msg = this.strings.saved
    if (msg) this.notify(msg)
  }

  onStateChange(kind: 'flag' | 'minute' | 'chapter', _key?: string): void {
    if (kind === 'minute') {
      safely(() => this.ui.phone.setClock(this.state.minute))
      this.updateBattery()
    }
    this.queueRefresh()
    if (kind === 'chapter') this.saveNow()
    else this.scheduleSave()
  }
}

function screenAngle(): number {
  try {
    const so = (screen as Screen & { orientation?: { angle?: number } }).orientation
    if (so && typeof so.angle === 'number') return so.angle
    const wo = (window as Window & { orientation?: number }).orientation
    if (typeof wo === 'number') return wo
  } catch { /* ignore */ }
  return 0
}

export type { View }
