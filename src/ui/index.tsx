/**
 * UI module (Preact): title, phone (clock, chat, notes, flashlight), document reader, subtitles, notifications,
 * choice, finger-trace, loading, rotate prompt, ending, settings and the corner controls.
 *
 * The controller below implements the `UI` contract; it owns a small store that the Preact tree renders. All text
 * comes from the strings passed to mount() (or content); missing keys fall back to Chinese defaults (strings.ts).
 *
 * Bus out: ui:phone, ui:chatOpen, ui:flashlight, ui:settings, ui:back, ui:menu (= leave to the title screen; the
 * menu button itself only opens the settings panel, whose 回到标题 button emits ui:menu), ui:pause (the settings
 * panel opened / closed during play, never from the title), ui:doc (a Notes document or a chat message with `doc`
 * was tapped: the game reopens it with a fresh context), ui:chatReply (a reply chip was tapped).
 * Bus in: state:view (shows a back button on close-ups / CCTV).
 */
import { render } from 'preact'
import type { ChatMessage, ChatThread, Doc, Note } from '../content/schema'
import {
  DEFAULT_SETTINGS, type BusEvents, type DocContext, type EndingOpts, type EventBus, type NotesMeta, type PhoneApi, type Settings, type UI,
} from '../core/contracts'
import { DocReader } from './components/DocReader'
import { Ending } from './components/Ending'
import { Hud, HudClock } from './components/Hud'
import { Banners, Choice, HourCard, Loading, Rotate, Subtitles } from './components/Overlays'
import { Phone } from './components/Phone'
import { SettingsPanel } from './components/Settings'
import { Title } from './components/Title'
import { Trace } from './components/Trace'
import { clampInt } from './logic/clock'
import { findMember, memberName, mergeThreads, upsertMessage } from './logic/chat'
import { isMark, type Mark } from './logic/marks'
import { cssPx, gutterLayout, isShortScreen, type GutterLayout } from './logic/screen'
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
/** default hour card length (s): 0.8 fade in, hold, 0.8 fade out */
export const CARD_DEFAULT_SEC = 3.5
/** a Notes document tap waits this long for the game to open it before showing the note's plain text */
const NOTE_DOC_WAIT_MS = 600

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
    flashlight: false, flashlightDisabled: false, threads: [], messages: [], unread: {}, notes: [], notesMeta: {}, answered: {}, buzz: 0,
  }
}

function initialState(): UIState {
  return {
    mounted: false, strings: {}, title: null, loading: null, subtitle: null, banners: [], doc: null, choice: null,
    trace: null, ending: null, card: null, hudClock: false, settings: { ...DEFAULT_SETTINGS }, settingsOpen: false, inputBlocked: false,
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
  private cardPending: Pending<void> | null = null
  private cardShownAt = 0
  /** ui:pause {paused: true} was sent for the open settings panel */
  private pauseSent = false
  /** a Notes document was tapped and ui:doc sent: waiting for the game to open it */
  private noteDoc: { id: string; timer: ReturnType<typeof setTimeout> } | null = null
  // documents kept for re-reading from the notes app, and marks made this session
  private docMemory = new Map<string, { doc: Doc; ctx: DocContext }>()
  private markOverlay: Record<string, Mark | null> = {}
  // banners and subtitles
  private bannerTimers = new Map<number, ReturnType<typeof setTimeout>[]>()
  private recentBanners = new Map<string, number>()
  private pendingChatBanner: ReturnType<typeof setTimeout> | null = null
  private suppressChatUntil = 0
  // on a phone, banners that arrive while a document or the trace sheet is open wait until it closes (they would
  // cover the page's first lines); the newest few are kept
  private heldBanners: { text: string; icon?: NotifyIcon }[] = []
  private heldTimers: ReturnType<typeof setTimeout>[] = []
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
      this.scheduleGutters()
    }
    size()
    window.addEventListener('resize', size)
    window.addEventListener('orientationchange', size)
    this.disposers.push(() => {
      window.removeEventListener('resize', size)
      window.removeEventListener('orientationchange', size)
    })
    // the renderer publishes its picture frame on <html> (--frame-left / --frame-right, data-gutter): follow it
    try {
      const mo = new MutationObserver(() => this.scheduleGutters())
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-gutter'] })
      this.disposers.push(() => mo.disconnect())
    } catch (e) {
      warnOnce('gutter-observer', 'cannot watch the picture frame; the HUD stays in the corners', e)
    }
    this.disposers.push(() => { if (this.gutterRaf) cancelAnimationFrame(this.gutterRaf); this.gutterRaf = 0 })
    try {
      this.disposers.push(bus.on('state:view', p => {
        const kind = p?.view?.kind
        this.store.set({ viewKind: kind === 'closeup' || kind === 'cctv' || kind === 'scene' ? kind : null })
      }))
    } catch (e) {
      warnOnce('bus-on', 'could not subscribe to the bus', e)
    }
    render(<App ui={this} />, container)
    this.scheduleGutters()
  }

  // ================================================================ side gutters (wide screens)

  private gutterRaf = 0
  private gutter: GutterLayout = { left: false, right: false, leftW: 0, rightW: 0 }

  private scheduleGutters(): void {
    if (this.gutterRaf || typeof requestAnimationFrame !== 'function') return
    this.gutterRaf = requestAnimationFrame(() => {
      this.gutterRaf = 0
      this.applyGutters()
    })
  }

  /**
   * On screens wider than the picture the renderer leaves dark side gutters; when they are wide the corner controls
   * move into them (the menu, torch and phone on the right, the clock and the close-up back button on the left), so
   * they no longer cover the picture. The probe element (ui.css .ui-probe) resolves the safe-area insets and the
   * frame variables to px. Classes gut-l / gut-r and --gut-lw / --gut-rw on the UI root drive the CSS.
   */
  private applyGutters(): void {
    const c = this.container
    const probe = c?.querySelector('.ui-probe') as HTMLElement | null
    if (!c || !probe) return
    let next: GutterLayout
    try {
      const cs = getComputedStyle(probe)
      next = gutterLayout({
        gutter: document.documentElement.dataset.gutter ?? null,
        frameLeft: cssPx(cs.marginLeft),
        frameRight: cssPx(cs.marginRight),
        sal: cssPx(cs.paddingLeft),
        sar: cssPx(cs.paddingRight),
      })
    } catch {
      return
    }
    const g = this.gutter
    if (g.left === next.left && g.right === next.right && g.leftW === next.leftW && g.rightW === next.rightW) return
    this.gutter = next
    c.classList.toggle('gut-l', next.left)
    c.classList.toggle('gut-r', next.right)
    c.style.setProperty('--gut-lw', `${next.leftW}px`)
    c.style.setProperty('--gut-rw', `${next.rightW}px`)
  }

  private unmount(): void {
    for (const d of this.disposers.splice(0)) { try { d() } catch { /* ignore */ } }
    if (this.container) {
      render(null, this.container)
      this.container.remove()
    }
    this.container = null
    this.root = null
    this.gutter = { left: false, right: false, leftW: 0, rightW: 0 }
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
      this.setSettingsOpen(false)
      this.store.set({
        title: { title: opts?.title ?? '', subtitle: opts?.subtitle, canContinue: !!opts?.canContinue, leaving: false },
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
    this.closeModals()
    for (const timers of this.bannerTimers.values()) for (const t of timers) clearTimeout(t)
    this.bannerTimers.clear()
    if (this.pendingChatBanner) { clearTimeout(this.pendingChatBanner); this.pendingChatBanner = null }
    this.heldBanners = []
    for (const t of this.heldTimers) clearTimeout(t)
    this.heldTimers = []
    this.markOverlay = {}
    this.docMemory.clear()
    this.patchPhone({ open: false, app: 'home', thread: null, note: null, ringing: false })
    this.store.set({ subtitle: null, banners: [], inputBlocked: false, viewKind: null })
  }

  /** close the night's modals: document, choice (−1), trace sheet, hour card and a pending Notes document */
  private closeModals(): void {
    if (this.store.get().doc) this.closeDocNow()
    this.endChoice(this.choicePending?.key ?? -1, -1)
    this.endTrace(this.tracePending?.key ?? -1)
    this.endCard(this.cardPending?.key ?? -1)
    this.clearNoteDoc()
  }

  /** the story run that opened it has ended: close that kind of modal now (it resolves as if timed out / closed) */
  dismiss(kind: 'choice' | 'trace' | 'doc' | 'card'): void {
    if (kind === 'choice') this.endChoice(this.choicePending?.key ?? -1, -1)
    else if (kind === 'trace') this.endTrace(this.tracePending?.key ?? -1)
    else if (kind === 'card') this.endCard(this.cardPending?.key ?? -1)
    else if (kind === 'doc' && this.store.get().doc) this.closeDocNow()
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
    if (this.holdsBanners()) {
      this.heldBanners = [...this.heldBanners.filter(b => b.text !== text), { text, icon }].slice(-BANNER_MAX)
      return
    }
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

  /** a phone with a document or the trace sheet open: banners wait (see heldBanners) */
  private holdsBanners(): boolean {
    const s = this.store.get()
    return (!!s.doc || !!s.trace) && typeof window !== 'undefined' && isShortScreen(window.innerHeight)
  }

  /** a document or the trace sheet just opened on a phone: banners on screen step aside and come back after it */
  private holdLiveBanners(): void {
    if (!this.holdsBanners()) return
    const live = this.store.get().banners.filter(b => !b.leaving)
    if (!live.length) return
    for (const b of live) this.clearBannerTimers(b.id)
    const ids = new Set(live.map(b => b.id))
    this.store.set(s => ({ banners: s.banners.filter(b => !ids.has(b.id)) }))
    const texts = new Set(this.heldBanners.map(b => b.text))
    this.heldBanners = [...live.filter(b => !texts.has(b.text)).map(b => ({ text: b.text, icon: b.icon })), ...this.heldBanners]
      .slice(-BANNER_MAX)
    for (const b of live) this.recentBanners.delete(b.text)
  }

  /** show the banners held while a document was open, one after another, once it has closed */
  private flushHeldBanners(): void {
    if (!this.heldBanners.length) return
    const held = this.heldBanners
    this.heldBanners = []
    held.forEach((b, i) => {
      const t = setTimeout(() => {
        this.heldTimers = this.heldTimers.filter(x => x !== t)
        this.showBanner(b.text, b.icon)
      }, 450 + i * 700)
      this.heldTimers.push(t)
    })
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
    // the game answered a Notes tap: drop the plain-text fallback so closing the doc returns to the list
    if (this.noteDoc && this.noteDoc.id === doc.id) {
      this.clearNoteDoc()
      if (this.store.get().phone.note === doc.id) this.patchPhone({ note: null })
    }
    const safeCtx = this.safeCtx(ctx)
    if (doc.id) this.docMemory.set(doc.id, { doc, ctx: safeCtx })
    const key = this.seq++
    return new Promise(resolve => {
      this.docResolvers.set(key, resolve)
      this.store.set({ doc: { key, doc, ctx: safeCtx, reread: false } })
      this.holdLiveBanners()
    })
  }

  private safeCtx(ctx: DocContext | undefined): DocContext {
    return {
      evaluate: typeof ctx?.evaluate === 'function' ? ctx.evaluate : () => true,
      lit: !!ctx?.lit,
      marks: ctx?.marks && typeof ctx.marks === 'object' ? ctx.marks : {},
      onMark: typeof ctx?.onMark === 'function' ? ctx.onMark : () => {},
      hands: ctx?.hands && typeof ctx.hands === 'object' ? ctx.hands : {},
      samples: Array.isArray(ctx?.samples) ? ctx.samples.filter(x => x && typeof x.id === 'string') : [],
      compares: ctx?.compares && typeof ctx.compares === 'object' ? ctx.compares : {},
      onCompare: typeof ctx?.onCompare === 'function' ? ctx.onCompare.bind(ctx) : undefined,
    }
  }

  private clearNoteDoc(): void {
    if (this.noteDoc) clearTimeout(this.noteDoc.timer)
    this.noteDoc = null
  }

  /**
   * A Notes entry was tapped. Documents reopen through the game (ui:doc → Game.openDoc with a fresh context);
   * plain notes open here. Which is which isn't in the note data, so: send ui:doc for every tap; if the game opens
   * the document (at once or within NOTE_DOC_WAIT_MS) the reader covers the phone, otherwise the note's text shows.
   * Documents read this session wait for the game; anything else shows its text at once as the fallback.
   */
  private tapNote(id: string | null): void {
    this.clearNoteDoc()
    if (!id) { this.patchPhone({ note: null }); return }
    this.emit('ui:doc', { doc: id })
    if (this.store.get().doc?.doc.id === id) return
    const knownDoc = this.docMemory.has(id)
    if (!knownDoc) this.patchPhone({ note: id })
    this.noteDoc = {
      id,
      timer: setTimeout(() => {
        this.noteDoc = null
        if (knownDoc && this.store.get().doc?.doc.id !== id) this.patchPhone({ note: id })
      }, NOTE_DOC_WAIT_MS),
    }
  }

  private compareBlock(key: number, blockId: string, sampleId: string, same: boolean): void {
    const cur = this.store.get().doc
    if (!cur || cur.key !== key || !blockId || !sampleId) return
    try { cur.ctx.onCompare?.(blockId, sampleId, same) } catch (e) { console.error('[ui] onCompare failed', e) }
  }

  /** open a kept document again from the notes app with the context it was last opened with (legacy path; Notes taps go through ui:doc) */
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
    this.holdLiveBanners()
    return true
  }

  private closeDoc(key: number): void {
    const cur = this.store.get().doc
    if (cur?.key === key) this.store.set({ doc: null })
    const r = this.docResolvers.get(key)
    this.docResolvers.delete(key)
    r?.()
    this.flushHeldBanners()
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

  trace(text: string, prompt?: string, opts?: { fade?: boolean }): Promise<void> {
    if (!this.mounted) {
      warnOnce('trace-unmounted', 'trace before mount; skipped')
      return Promise.resolve()
    }
    if (this.tracePending) this.endTrace(this.tracePending.key)
    const key = this.seq++
    return new Promise(resolve => {
      this.tracePending = { key, resolve }
      this.store.set({ trace: { key, text: typeof text === 'string' ? text : '', prompt: prompt || undefined, fade: !!opts?.fade } })
      this.holdLiveBanners()
    })
  }

  // ================================================================ hour card / HUD clock

  /** full-screen hour card; resolves when it has faded out. Blocks input meanwhile (it covers the screen). */
  card(text: string, opts?: { sub?: string; font?: string; dur?: number }): Promise<void> {
    if (!this.mounted) {
      warnOnce('card-unmounted', 'card before mount; skipped')
      return Promise.resolve()
    }
    if (this.cardPending) this.endCard(this.cardPending.key)
    const key = this.seq++
    const d = opts?.dur
    const dur = typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : CARD_DEFAULT_SEC
    return new Promise(resolve => {
      const timer = setTimeout(() => this.endCard(key), dur * 1000)
      this.cardPending = { key, resolve, timer }
      this.cardShownAt = Date.now()
      this.store.set({
        card: { key, text: typeof text === 'string' ? text : '', sub: opts?.sub || undefined, font: opts?.font || undefined, dur },
      })
    })
  }

  /** a tap on the card: skip it once it has been up for a second (a stray touch at its start does nothing) */
  private skipCard(key: number): void {
    if (Date.now() - this.cardShownAt < 1000) return
    this.endCard(key)
  }

  private endCard(key: number): void {
    const p = this.cardPending
    if (!p || p.key !== key) return
    this.cardPending = null
    if (p.timer) clearTimeout(p.timer)
    if (this.store.get().card?.key === key) this.store.set({ card: null })
    p.resolve()
  }

  /** the small on-screen clock (reads the phone clock) */
  setHudClock(on: boolean): void {
    if (this.store.get().hudClock !== !!on) this.store.set({ hudClock: !!on })
  }

  private endTrace(key: number): void {
    const p = this.tracePending
    if (!p || p.key !== key) return
    this.tracePending = null
    if (this.store.get().trace?.key === key) this.store.set({ trace: null })
    p.resolve()
    this.flushHeldBanners()
  }

  showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[], opts?: EndingOpts): Promise<void> {
    if (!this.mounted) {
      warnOnce('ending-unmounted', 'showEnding before mount; skipped')
      return Promise.resolve()
    }
    if (this.endingPending) this.endEnding(this.endingPending.key)
    const key = this.seq++
    // the ending replaces the night: its modals close (their promises resolve), and settings closes through
    // setSettingsOpen so the ui:pause pair stays balanced for the next night (the game ignores it during the ending)
    this.closeModals()
    this.setSettingsOpen(false)
    this.patchPhone({ open: false, ringing: false })
    this.store.set({ subtitle: null })
    return new Promise(resolve => {
      this.endingPending = { key, resolve }
      this.store.set({
        ending: {
          key,
          id: id === 'counted' || id === 'erased' || id === 'loop' ? id : 'loop',
          lines: Array.isArray(lines) ? lines.map(String) : [],
          credits: Array.isArray(credits) ? credits.map(String) : undefined,
          heading: typeof opts?.heading === 'string' && opts.heading ? opts.heading : undefined,
          styled: Array.isArray(opts?.styled)
            ? opts.styled.filter(l => l && typeof l.text === 'string').map(l => ({ text: l.text, font: l.font, color: l.color, write: !!l.write }))
            : undefined,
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
    this.setSettingsOpen(true)
  }

  /** open / close the settings panel; during play (no title screen) this pauses / resumes the game (ui:pause) */
  private setSettingsOpen(open: boolean): void {
    const s = this.store.get()
    if (s.settingsOpen !== open) this.store.set({ settingsOpen: open })
    if (open && !s.title && !this.pauseSent) {
      this.pauseSent = true
      this.emit('ui:pause', { paused: true })
    } else if (!open && this.pauseSent) {
      this.pauseSent = false
      this.emit('ui:pause', { paused: false })
    }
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
      open: (app?: 'home' | 'chat' | 'notes', thread?: string) => {
        const a: PhoneApp = app === 'chat' || app === 'notes' ? app : 'home'
        const into = a === 'chat' && typeof thread === 'string' && thread ? thread : null
        this.patchPhone(ph => ({
          open: true,
          app: a,
          // straight into a thread when asked (and it exists); otherwise keep what the app showed
          thread: into && ph.threads.some(t => t.id === into) ? into : a === ph.app ? ph.thread : null,
          note: a === ph.app ? ph.note : null,
        }))
        this.markOpenThreadRead()
      },
      close: () => this.patchPhone({ open: false }),
      isOpen: () => this.store.get().phone.open,
      setClock: (minute: number) => this.patchPhone({ minute: Number.isFinite(minute) ? minute : 0 }),
      // the game calls this at the start of every session and then re-pushes the history: start a fresh log
      setThreads: (threads: ChatThread[]) => this.patchPhone({
        threads: mergeThreads(threads),
        messages: [],
        unread: {},
        answered: {},
        thread: null,
      }),
      pushChat: (msg: ChatMessage, opts?: { silent?: boolean }) => this.pushChat(msg, !!opts?.silent),
      setNotes: (notes: Note[], meta?: NotesMeta) => this.patchPhone(ph => ({
        notes: Array.isArray(notes) ? notes.filter(n => n && n.id) : [],
        notesMeta: meta && typeof meta === 'object' ? meta : ph.notesMeta,
      })),
      ring: (on: boolean, caller?: string) => this.patchPhone({ ringing: !!on, caller: on && typeof caller === 'string' && caller ? caller : undefined }),
      // names, counts, avatars and cards change; the conversation log and unread counts stay
      updateThreads: (threads: ChatThread[]) => this.patchPhone(ph => {
        const next = mergeThreads(threads)
        return { threads: next, thread: ph.thread && next.some(t => t.id === ph.thread) ? ph.thread : null }
      }),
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
    const name = (member ? memberName(member, this.t) : '') || thread?.name || ''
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
      closeSettings: () => this.setSettingsOpen(false),
      changeSettings: s => {
        const next = sanitizeSettings(s)
        this.store.set({ settings: next })
        this.emit('ui:settings', next)
      },
      quitToTitle: () => {
        this.setSettingsOpen(false)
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
      openNote: (id: string | null) => this.tapNote(id),
      chatReply: (message: string, index: number) => {
        const ph = this.store.get().phone
        const msg = ph.messages.find(m => m.id === message)
        if (!msg?.replies?.length || ph.answered[message] || !(index >= 0 && index < msg.replies.length)) return
        this.patchPhone(p => ({ answered: { ...p.answered, [message]: true } }))
        this.emit('ui:chatReply', { message, index })
      },
      openDocById: (id: string) => { if (id) this.emit('ui:doc', { doc: id }) },
      toggleFlashlight: () => {
        const ph = this.store.get().phone
        if (ph.flashlightDisabled) return
        const on = !ph.flashlight
        this.patchPhone({ flashlight: on })
        this.emit('ui:flashlight', { on })
      },
      closeDoc: key => this.closeDoc(key),
      markBlock: (key, id, mark) => this.markBlock(key, id, mark),
      compareBlock: (key, id, sample, same) => this.compareBlock(key, id, sample, same),
      pickChoice: (key, index) => this.endChoice(key, index),
      finishTrace: key => this.endTrace(key),
      finishEnding: key => this.endEnding(key),
      dismissBanner: id => this.dismissBanner(id),
      tapBanner: id => {
        const s = this.store.get()
        const b = s.banners.find(x => x.id === id)
        this.dismissBanner(id)
        if (b?.icon === 'chat' && !s.inputBlocked && !s.doc && !s.choice && !s.trace && !s.ending && !s.title && !s.settingsOpen && !s.card) {
          this.actions.openPhone('chat')
        }
      },
      back: () => this.emit('ui:back', undefined),
      skipCard: key => this.skipCard(key),
    }
  }
}

function App({ ui: c }: { ui: UIController }) {
  const s = useStore(c.store)
  const a = c.actions
  const t = a.t
  return (
    <div class={`ui-layers${s.inputBlocked ? ' blocked' : ''}`}>
      {/* resolves the safe-area insets and the renderer's frame variables to px (side gutters, applyGutters) */}
      <i class="ui-probe" aria-hidden="true" />
      <Hud state={s} actions={a} />
      <Phone phone={s.phone} actions={a} covered={!!s.doc} />
      {s.doc ? <DocReader key={s.doc.key} state={s.doc} actions={a} /> : null}
      {s.trace ? <Trace key={s.trace.key} state={s.trace} actions={a} /> : null}
      {/* a story choice shows above an open document or the trace sheet (z-index in ui.css) */}
      {s.choice ? <Choice key={s.choice.key} state={s.choice} actions={a} /> : null}
      <HudClock state={s} />
      <Subtitles sub={s.subtitle} />
      <Banners banners={s.banners} actions={a} />
      {s.card ? <HourCard key={s.card.key} state={s.card} onSkip={() => a.skipCard?.(s.card!.key)} /> : null}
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
