/**
 * UI module (Preact): title, phone (clock, chat, notes, flashlight), document reader, subtitles, notifications,
 * choice, finger-trace, loading, rotate prompt, ending, settings and the corner controls.
 *
 * The controller below implements the `UI` contract; it owns a small store that the Preact tree renders. All text
 * comes from the strings passed to mount() (or content); missing keys fall back to Chinese defaults (strings.ts).
 *
 * Bus out: ui:phone, ui:chatOpen, ui:flashlight, ui:settings, ui:back, ui:menu (= leave to the title screen; the
 * menu button itself only opens the settings panel, whose 回到标题 button emits ui:menu).
 * Bus in: state:view (shows a back button on close-ups / CCTV).
 */
import { render } from 'preact'
import type { ChatMessage, ChatThread, Doc, Note } from '../content/schema'
import { DEFAULT_SETTINGS, type BusEvents, type DocContext, type EventBus, type PhoneApi, type Settings, type UI } from '../core/contracts'
import { DocReader } from './components/DocReader'
import { Ending } from './components/Ending'
import { Hud } from './components/Hud'
import { Banners, Choice, Loading, Rotate, Subtitles } from './components/Overlays'
import { Phone } from './components/Phone'
import { SettingsPanel } from './components/Settings'
import { Title } from './components/Title'
import { Trace } from './components/Trace'
import { clampInt } from './logic/clock'
import { findMember, upsertMessage } from './logic/chat'
import { isMark, type Mark } from './logic/marks'
import {
  isFullscreen, onFullscreenChange, preventDefaultGestures, requestFullscreen, requestMotionPermission,
  setAudioSessionPlayback, watchOrientation,
} from './platform'
import { Store, uiDebug, useStore, warnOnce } from './store'
import { makeT, type T } from './strings'
import type { NotifyIcon, PhoneApp, PhoneState, UIActions, UIState } from './types'
import './styles/fonts.css'
import './styles/base.css'
import './styles/ui.css'
import './styles/phone.css'
import './styles/doc.css'
import './styles/screens.css'

const BANNER_MAX = 3
const SUB_FADE_MS = 450
const TITLE_FADE_MS = 700

function sanitizeSettings(s: Partial<Settings> | null | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS }
  if (!s || typeof s !== 'object') return out
  for (const k of ['master', 'amb', 'sfx', 'voice', 'music'] as const) {
    const v = s[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(1, v))
  }
  for (const k of ['subtitles', 'jumpScares', 'hints', 'motion'] as const) {
    if (typeof s[k] === 'boolean') out[k] = s[k] as boolean
  }
  if (s.quality === 'auto' || s.quality === 'high' || s.quality === 'medium' || s.quality === 'low') out.quality = s.quality
  return out
}

function initialPhone(): PhoneState {
  return {
    open: false, app: 'home', thread: null, note: null, minute: 0, battery: 82, signal: 3, ringing: false,
    flashlight: false, flashlightDisabled: false, threads: [], messages: [], unread: {}, notes: [], buzz: 0,
  }
}

function initialState(): UIState {
  return {
    mounted: false, strings: {}, title: null, loading: null, subtitle: null, banners: [], doc: null, choice: null,
    trace: null, ending: null, settings: { ...DEFAULT_SETTINGS }, settingsOpen: false, inputBlocked: false,
    hintsAvailable: false, phone: initialPhone(), viewKind: null, portrait: false, fullscreen: false,
  }
}

interface Pending<V> { key: number; resolve: (v: V) => void; timer?: ReturnType<typeof setTimeout> }

class UIController implements UI {
  readonly store = new Store<UIState>(initialState())
  readonly phone: PhoneApi
  readonly actions: UIActions
  private bus: EventBus | null = null
  private root: HTMLElement | null = null
  private container: HTMLElement | null = null
  private disposers: (() => void)[] = []
  private seq = 1
  private tCache: { strings: Record<string, string>; t: T } | null = null
  // pending promises
  private titleResolvers: ((c: 'new' | 'continue') => void)[] = []
  private titleGestures: (() => void)[] = []
  private docResolvers = new Map<number, () => void>()
  private choicePending: Pending<number> | null = null
  private tracePending: Pending<void> | null = null
  private endingPending: Pending<void> | null = null
  // documents kept for re-reading from the notes app, and marks made this session
  private docMemory = new Map<string, { doc: Doc; ctx: DocContext }>()
  private markOverlay: Record<string, Mark | null> = {}
  // banners and subtitles
  private bannerTimers = new Map<number, ReturnType<typeof setTimeout>[]>()
  private recentBanners = new Map<string, number>()
  private pendingChatBanner: ReturnType<typeof setTimeout> | null = null
  private suppressChatUntil = 0
  private subTimer: ReturnType<typeof setTimeout> | null = null
  private loadingTimer: ReturnType<typeof setTimeout> | null = null
  private titleTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    this.phone = this.makePhoneApi()
    this.actions = this.makeActions()
  }

  get t(): T {
    const strings = this.store.get().strings
    if (!this.tCache || this.tCache.strings !== strings) this.tCache = { strings, t: makeT(strings) }
    return this.tCache.t
  }

  private emit<K extends keyof BusEvents>(type: K, payload: BusEvents[K]): void {
    if (!this.bus) return
    try {
      this.bus.emit(type, payload)
    } catch (e) {
      console.error(`[ui] emit ${String(type)} failed`, e)
    }
  }

  private patchPhone(p: Partial<PhoneState> | ((ph: PhoneState) => Partial<PhoneState>)): void {
    this.store.set(s => ({ phone: { ...s.phone, ...(typeof p === 'function' ? p(s.phone) : p) } }))
  }

  // ================================================================ mount

  mount(root: HTMLElement, bus: EventBus, strings: Record<string, string>): void {
    if (this.root) this.unmount()
    this.root = root
    this.bus = bus
    this.store.set({ mounted: true, strings: strings && typeof strings === 'object' ? strings : {} })
    const container = document.createElement('div')
    container.className = 'ui-root'
    root.appendChild(container)
    this.container = container
    this.disposers.push(preventDefaultGestures())
    this.disposers.push(watchOrientation(portrait => this.store.set({ portrait })))
    this.disposers.push(onFullscreenChange(fullscreen => this.store.set({ fullscreen })))
    this.store.set({ fullscreen: isFullscreen() })
    const size = () => {
      container.style.setProperty('--app-w', `${window.innerWidth}px`)
      container.style.setProperty('--app-h', `${window.innerHeight}px`)
    }
    size()
    window.addEventListener('resize', size)
    window.addEventListener('orientationchange', size)
    this.disposers.push(() => {
      window.removeEventListener('resize', size)
      window.removeEventListener('orientationchange', size)
    })
    try {
      this.disposers.push(bus.on('state:view', p => {
        const kind = p?.view?.kind
        this.store.set({ viewKind: kind === 'closeup' || kind === 'cctv' || kind === 'scene' ? kind : null })
      }))
    } catch (e) {
      warnOnce('bus-on', 'could not subscribe to the bus', e)
    }
    render(<App ui={this} />, container)
  }

  private unmount(): void {
    for (const d of this.disposers.splice(0)) { try { d() } catch { /* ignore */ } }
    if (this.container) {
      render(null, this.container)
      this.container.remove()
    }
    this.container = null
    this.root = null
  }

  private get mounted(): boolean {
    return !!this.container
  }

  // ================================================================ title

  showTitle(opts: { canContinue: boolean; title: string; subtitle?: string; onGesture: () => void }): Promise<'new' | 'continue'> {
    return new Promise(resolve => {
      this.titleResolvers.push(resolve)
      if (typeof opts?.onGesture === 'function' && !this.titleGestures.includes(opts.onGesture)) this.titleGestures.push(opts.onGesture)
      if (this.titleTimer) { clearTimeout(this.titleTimer); this.titleTimer = null }
      this.resetTransient()
      this.store.set({
        title: { title: opts?.title ?? '', subtitle: opts?.subtitle, canContinue: !!opts?.canContinue, leaving: false },
        settingsOpen: false,
      })
    })
  }

  /** synchronous inside the start/continue gesture: platform work first, then resolve */
  private pickTitle(choice: 'new' | 'continue'): void {
    const title = this.store.get().title
    if (!title || title.leaving) return
    setAudioSessionPlayback()
    for (const g of this.titleGestures.splice(0)) {
      try { g() } catch (e) { console.error('[ui] title gesture handler failed', e) }
    }
    this.store.set({ title: { ...title, leaving: true } })
    for (const r of this.titleResolvers.splice(0)) r(choice)
  }

  hideTitle(): void {
    const title = this.store.get().title
    if (!title) return
    if (!title.leaving) this.store.set({ title: { ...title, leaving: true } })
    if (this.titleTimer) clearTimeout(this.titleTimer)
    this.titleTimer = setTimeout(() => {
      this.titleTimer = null
      if (this.store.get().title?.leaving) this.store.set({ title: null })
    }, TITLE_FADE_MS)
  }

  /** leaving the game for the title: close everything that belongs to a running night */
  private resetTransient(): void {
    if (this.store.get().doc) this.closeDocNow()
    this.endChoice(this.choicePending?.key ?? -1, -1)
    this.endTrace(this.tracePending?.key ?? -1)
    for (const timers of this.bannerTimers.values()) for (const t of timers) clearTimeout(t)
    this.bannerTimers.clear()
    if (this.pendingChatBanner) { clearTimeout(this.pendingChatBanner); this.pendingChatBanner = null }
    this.markOverlay = {}
    this.docMemory.clear()
    this.patchPhone({ open: false, app: 'home', thread: null, note: null, ringing: false })
    this.store.set({ subtitle: null, banners: [], inputBlocked: false, viewKind: null })
  }

  // ================================================================ simple overlays

  /**
   * progress 0..1 shows a progress line (≥ 1 completes and hides shortly after); a negative or non-finite number
   * shows an indeterminate loader; null hides the overlay.
   */
  showLoading(progress: number | null): void {
    if (this.loadingTimer) { clearTimeout(this.loadingTimer); this.loadingTimer = null }
    if (progress === null || progress === undefined) {
      this.store.set({ loading: null })
      return
    }
    if (typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0) {
      this.store.set({ loading: { progress: null } })
      return
    }
    this.store.set({ loading: { progress: Math.min(1, progress) } })
    if (progress >= 1) {
      this.loadingTimer = setTimeout(() => { this.loadingTimer = null; this.store.set({ loading: null }) }, 450)
    }
  }

  subtitle(text: string | null, speaker?: string): void {
    if (this.subTimer) { clearTimeout(this.subTimer); this.subTimer = null }
    const cur = this.store.get().subtitle
    if (!text) {
      if (!cur) return
      this.store.set({ subtitle: { ...cur, leaving: true } })
      const key = cur.key
      this.subTimer = setTimeout(() => {
        this.subTimer = null
        if (this.store.get().subtitle?.key === key) this.store.set({ subtitle: null })
      }, SUB_FADE_MS)
      return
    }
    if (cur && !cur.leaving && cur.text === text && cur.speaker === speaker) return
    this.store.set({ subtitle: { key: this.seq++, text: String(text), speaker: speaker || undefined, leaving: false } })
  }

  notify(text: string, icon?: NotifyIcon): void {
    if (icon === 'chat' && this.pendingChatBanner) {
      // the game announces the message itself: drop the phone's own banner
      clearTimeout(this.pendingChatBanner)
      this.pendingChatBanner = null
    }
    if (icon === 'chat' && performance.now() < this.suppressChatUntil) return
    this.showBanner(text, icon)
  }

  private showBanner(text: string, icon?: NotifyIcon): void {
    if (!text || typeof text !== 'string') return
    const now = performance.now()
    const last = this.recentBanners.get(text)
    if (last !== undefined && now - last < 1500) return
    this.recentBanners.set(text, now)
    if (this.recentBanners.size > 40) {
      for (const [k, v] of this.recentBanners) if (now - v > 5000) this.recentBanners.delete(k)
    }
    const id = this.seq++
    this.store.set(s => {
      let banners = [...s.banners, { id, text, icon, leaving: false }]
      const live = banners.filter(b => !b.leaving)
      if (live.length > BANNER_MAX) {
        const drop = new Set(live.slice(0, live.length - BANNER_MAX).map(b => b.id))
        banners = banners.filter(b => !drop.has(b.id))
        for (const d of drop) this.clearBannerTimers(d)
      }
      return { banners }
    })
    const ms = 3400 + Math.min(3000, [...text].length * 70)
    this.bannerTimers.set(id, [setTimeout(() => this.dismissBanner(id), ms)])
  }

  private clearBannerTimers(id: number): void {
    for (const t of this.bannerTimers.get(id) ?? []) clearTimeout(t)
    this.bannerTimers.delete(id)
  }

  private dismissBanner(id: number): void {
    const b = this.store.get().banners.find(x => x.id === id)
    if (!b || b.leaving) return
    this.clearBannerTimers(id)
    this.store.set(s => ({ banners: s.banners.map(x => (x.id === id ? { ...x, leaving: true } : x)) }))
    this.bannerTimers.set(id, [setTimeout(() => {
      this.bannerTimers.delete(id)
      this.store.set(s => ({ banners: s.banners.filter(x => x.id !== id) }))
    }, 420)])
  }

  // ================================================================ documents

  openDoc(doc: Doc, ctx: DocContext): Promise<void> {
    if (!doc || typeof doc !== 'object') return Promise.resolve()
    if (!this.mounted) {
      warnOnce('doc-unmounted', 'openDoc before mount; skipped')
      return Promise.resolve()
    }
    if (this.store.get().doc) this.closeDocNow()
    const safeCtx = this.safeCtx(ctx)
    if (doc.id) this.docMemory.set(doc.id, { doc, ctx: safeCtx })
    const key = this.seq++
    return new Promise(resolve => {
      this.docResolvers.set(key, resolve)
      this.store.set({ doc: { key, doc, ctx: safeCtx, reread: false } })
    })
  }

  private safeCtx(ctx: DocContext | undefined): DocContext {
    return {
      evaluate: typeof ctx?.evaluate === 'function' ? ctx.evaluate : () => true,
      lit: !!ctx?.lit,
      marks: ctx?.marks && typeof ctx.marks === 'object' ? ctx.marks : {},
      onMark: typeof ctx?.onMark === 'function' ? ctx.onMark : () => {},
      hands: ctx?.hands && typeof ctx.hands === 'object' ? ctx.hands : {},
    }
  }

  /** open a kept document again from the notes app (no game promise involved) */
  private rereadDoc(id: string): boolean {
    const mem = this.docMemory.get(id)
    if (!mem) return false
    const marks: Record<string, Mark> = {}
    for (const [k, v] of Object.entries(mem.ctx.marks ?? {})) if (isMark(v)) marks[k] = v
    for (const [k, v] of Object.entries(this.markOverlay)) {
      if (v) marks[k] = v
      else delete marks[k]
    }
    const key = this.seq++
    this.store.set({ doc: { key, doc: mem.doc, ctx: { ...mem.ctx, marks }, reread: true } })
    return true
  }

  private closeDoc(key: number): void {
    const cur = this.store.get().doc
    if (cur?.key === key) this.store.set({ doc: null })
    const r = this.docResolvers.get(key)
    this.docResolvers.delete(key)
    r?.()
  }

  private closeDocNow(): void {
    const cur = this.store.get().doc
    if (cur) this.closeDoc(cur.key)
    for (const [k, r] of this.docResolvers) { this.docResolvers.delete(k); r() }
  }

  private markBlock(key: number, blockId: string, mark: Mark | null): void {
    const cur = this.store.get().doc
    if (!cur || cur.key !== key || !blockId) return
    this.markOverlay[blockId] = mark
    try { cur.ctx.onMark(blockId, mark) } catch (e) { console.error('[ui] onMark failed', e) }
  }

  // ================================================================ choice / trace / ending

  choice(prompt: string | undefined, options: string[], timeoutSec?: number): Promise<number> {
    const opts = Array.isArray(options) ? options.map(o => String(o ?? '')) : []
    if (!opts.length) return Promise.resolve(-1)
    if (!this.mounted) {
      warnOnce('choice-unmounted', 'choice before mount; resolved -1')
      return Promise.resolve(-1)
    }
    if (this.choicePending) this.endChoice(this.choicePending.key, -1)
    const key = this.seq++
    const sec = typeof timeoutSec === 'number' && Number.isFinite(timeoutSec) && timeoutSec > 0 ? timeoutSec : undefined
    return new Promise(resolve => {
      const timer = sec ? setTimeout(() => this.endChoice(key, -1), sec * 1000) : undefined
      this.choicePending = { key, resolve, timer }
      this.store.set({ choice: { key, prompt: prompt || undefined, options: opts, timeoutSec: sec } })
    })
  }

  private endChoice(key: number, index: number): void {
    const p = this.choicePending
    if (!p || p.key !== key) return
    this.choicePending = null
    if (p.timer) clearTimeout(p.timer)
    if (this.store.get().choice?.key === key) this.store.set({ choice: null })
    p.resolve(index)
  }

  trace(text: string, prompt?: string): Promise<void> {
    if (!this.mounted) {
      warnOnce('trace-unmounted', 'trace before mount; skipped')
      return Promise.resolve()
    }
    if (this.tracePending) this.endTrace(this.tracePending.key)
    const key = this.seq++
    return new Promise(resolve => {
      this.tracePending = { key, resolve }
      this.store.set({ trace: { key, text: typeof text === 'string' ? text : '', prompt: prompt || undefined } })
    })
  }

  private endTrace(key: number): void {
    const p = this.tracePending
    if (!p || p.key !== key) return
    this.tracePending = null
    if (this.store.get().trace?.key === key) this.store.set({ trace: null })
    p.resolve()
  }

  showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[]): Promise<void> {
    if (!this.mounted) {
      warnOnce('ending-unmounted', 'showEnding before mount; skipped')
      return Promise.resolve()
    }
    if (this.endingPending) this.endEnding(this.endingPending.key)
    const key = this.seq++
    this.patchPhone({ open: false, ringing: false })
    this.store.set({ subtitle: null, settingsOpen: false })
    return new Promise(resolve => {
      this.endingPending = { key, resolve }
      this.store.set({
        ending: {
          key,
          id: id === 'counted' || id === 'erased' || id === 'loop' ? id : 'loop',
          lines: Array.isArray(lines) ? lines.map(String) : [],
          credits: Array.isArray(credits) ? credits.map(String) : undefined,
        },
      })
    })
  }

  private endEnding(key: number): void {
    const p = this.endingPending
    if (!p || p.key !== key) return
    this.endingPending = null
    if (this.store.get().ending?.key === key) this.store.set({ ending: null })
    p.resolve()
  }

  // ================================================================ settings / input

  setSettings(s: Settings): void {
    this.store.set({ settings: sanitizeSettings(s) })
  }

  openSettings(): void {
    this.store.set({ settingsOpen: true })
  }

  setInputBlocked(blocked: boolean): void {
    this.store.set({ inputBlocked: !!blocked })
  }

  setHintsAvailable(on: boolean): void {
    this.store.set({ hintsAvailable: !!on })
  }

  // ================================================================ phone

  private makePhoneApi(): PhoneApi {
    return {
      open: (app?: 'home' | 'chat' | 'notes') => {
        const a: PhoneApp = app === 'chat' || app === 'notes' ? app : 'home'
        this.patchPhone(ph => ({ open: true, app: a, thread: a === ph.app ? ph.thread : null, note: a === ph.app ? ph.note : null }))
        this.markOpenThreadRead()
      },
      close: () => this.patchPhone({ open: false }),
      isOpen: () => this.store.get().phone.open,
      setClock: (minute: number) => this.patchPhone({ minute: Number.isFinite(minute) ? minute : 0 }),
      // the game calls this at the start of every session and then re-pushes the history: start a fresh log
      setThreads: (threads: ChatThread[]) => this.patchPhone({
        threads: Array.isArray(threads) ? threads.filter(t => t && t.id) : [],
        messages: [],
        unread: {},
        thread: null,
      }),
      pushChat: (msg: ChatMessage, opts?: { silent?: boolean }) => this.pushChat(msg, !!opts?.silent),
      setNotes: (notes: Note[]) => this.patchPhone({ notes: Array.isArray(notes) ? notes.filter(n => n && n.id) : [] }),
      ring: (on: boolean) => this.patchPhone({ ringing: !!on }),
      setFlashlight: (on: boolean, disabled?: boolean) => this.patchPhone(ph => ({
        flashlight: !!on,
        flashlightDisabled: disabled === undefined ? ph.flashlightDisabled : !!disabled,
      })),
      setBattery: (pct: number) => this.patchPhone({ battery: clampInt(pct, 0, 100, 80) }),
      setSignal: (bars: number) => this.patchPhone({ signal: clampInt(bars, 0, 4, 3) }),
    }
  }

  private pushChat(msg: ChatMessage, silent: boolean): void {
    if (!msg || typeof msg !== 'object' || !msg.id || !msg.thread) return
    const ph = this.store.get().phone
    const viewing = ph.open && ph.app === 'chat' && ph.thread === msg.thread
    const announce = !silent && !msg.system && !msg.recalled
    this.patchPhone(p => ({
      messages: upsertMessage(p.messages, msg),
      unread: announce && !viewing ? { ...p.unread, [msg.thread]: (p.unread[msg.thread] ?? 0) + 1 } : p.unread,
      buzz: announce ? p.buzz + 1 : p.buzz,
    }))
    if (!announce) return
    if (viewing) {
      this.suppressChatUntil = performance.now() + 400
      return
    }
    const thread = ph.threads.find(t => t.id === msg.thread)
    const member = findMember(thread, msg.from)
    const name = member?.name ?? thread?.name ?? ''
    const body = msg.text ?? this.t('chat.image')
    const text = name ? `${name}：${body}` : body
    if (this.pendingChatBanner) clearTimeout(this.pendingChatBanner)
    // give the game a moment to announce it itself (notify with icon 'chat'); otherwise show our own banner
    this.pendingChatBanner = setTimeout(() => {
      this.pendingChatBanner = null
      this.showBanner(text, 'chat')
    }, 120)
  }

  private markOpenThreadRead(): void {
    const ph = this.store.get().phone
    if (ph.open && ph.app === 'chat' && ph.thread && ph.unread[ph.thread]) {
      this.patchPhone(p => ({ unread: { ...p.unread, [ph.thread as string]: 0 } }))
    }
  }

  // ================================================================ actions for components

  private makeActions(): UIActions {
    const self = this
    return {
      get t() { return self.t },
      pickTitle: c => this.pickTitle(c),
      openSettings: () => this.openSettings(),
      closeSettings: () => this.store.set({ settingsOpen: false }),
      changeSettings: s => {
        const next = sanitizeSettings(s)
        this.store.set({ settings: next })
        this.emit('ui:settings', next)
      },
      quitToTitle: () => {
        this.store.set({ settingsOpen: false })
        this.emit('ui:menu', undefined)
      },
      requestMotion: () => { void requestMotionPermission() },
      requestFullscreen: () => {
        void requestFullscreen(document.documentElement).then(on => this.store.set({ fullscreen: on || isFullscreen() }))
      },
      openPhone: (app: PhoneApp = 'home') => {
        const s = this.store.get()
        if (s.inputBlocked) return
        this.patchPhone(ph => ({ open: true, app, thread: app === ph.app ? ph.thread : null, note: null }))
        this.markOpenThreadRead()
        this.emit('ui:phone', { open: true, app: app === 'chat' || app === 'notes' ? app : 'home' })
      },
      closePhone: () => {
        if (!this.store.get().phone.open) return
        this.patchPhone({ open: false })
        this.emit('ui:phone', { open: false })
      },
      phoneGo: (app: PhoneApp) => {
        this.patchPhone({ app, thread: null, note: null })
        if (app === 'chat' || app === 'notes') this.emit('ui:phone', { open: true, app })
      },
      openThread: (id: string | null) => {
        this.patchPhone(p => ({ thread: id, unread: id ? { ...p.unread, [id]: 0 } : p.unread }))
        if (id) this.emit('ui:chatOpen', { thread: id })
      },
      openNote: (id: string | null) => {
        if (id && this.rereadDoc(id)) return
        this.patchPhone({ note: id })
      },
      toggleFlashlight: () => {
        const ph = this.store.get().phone
        if (ph.flashlightDisabled) return
        const on = !ph.flashlight
        this.patchPhone({ flashlight: on })
        this.emit('ui:flashlight', { on })
      },
      closeDoc: key => this.closeDoc(key),
      markBlock: (key, id, mark) => this.markBlock(key, id, mark),
      pickChoice: (key, index) => this.endChoice(key, index),
      finishTrace: key => this.endTrace(key),
      finishEnding: key => this.endEnding(key),
      dismissBanner: id => this.dismissBanner(id),
      tapBanner: id => {
        const s = this.store.get()
        const b = s.banners.find(x => x.id === id)
        this.dismissBanner(id)
        if (b?.icon === 'chat' && !s.inputBlocked && !s.doc && !s.choice && !s.trace && !s.ending && !s.title && !s.settingsOpen) {
          this.actions.openPhone('chat')
        }
      },
      back: () => this.emit('ui:back', undefined),
    }
  }
}

function App({ ui: c }: { ui: UIController }) {
  const s = useStore(c.store)
  const a = c.actions
  const t = a.t
  return (
    <div class={`ui-layers${s.inputBlocked ? ' blocked' : ''}`}>
      <Hud state={s} actions={a} />
      <Phone phone={s.phone} actions={a} covered={!!s.doc} />
      {s.choice ? <Choice key={s.choice.key} state={s.choice} actions={a} /> : null}
      {s.doc ? <DocReader key={s.doc.key} state={s.doc} actions={a} /> : null}
      {s.trace ? <Trace key={s.trace.key} state={s.trace} actions={a} /> : null}
      <Subtitles sub={s.subtitle} />
      <Banners banners={s.banners} actions={a} />
      {s.title ? <Title state={s.title} actions={a} fullscreen={s.fullscreen} settingsOpen={s.settingsOpen} /> : null}
      {s.ending ? <Ending key={s.ending.key} state={s.ending} actions={a} /> : null}
      {s.settingsOpen ? (
        <SettingsPanel settings={s.settings} actions={a} hintsAvailable={s.hintsAvailable} fromTitle={!!s.title} fullscreen={s.fullscreen} />
      ) : null}
      {s.loading ? <Loading state={s.loading} label={t('loading')} /> : null}
      {s.portrait ? <Rotate label={t('rotate')} /> : null}
    </div>
  )
}

export function createUI(): UI {
  return new UIController()
}

/** test pages: publish window.__uiTrace and similar hooks */
export function enableUiDebug(): void {
  uiDebug.enabled = true
}

export type { UIState } from './types'
