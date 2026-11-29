/**
 * App bootstrap: load (and in dev validate) content, create the modules, run the title flow.
 *
 * main.ts passes the real module factories; tests pass stubs. Everything that needs a user gesture on iPad Safari
 * (audio unlock, motion permission, fullscreen, wake lock) happens synchronously inside the title screen's gesture.
 */
import { loadBundledContent, validateContent } from '../content/loader'
import type { ContentBundle } from '../content/schema'
import { createBus } from './bus'
import type { AudioEngine, EventBus, Renderer, UI } from './contracts'
import { devRequested, installDevHooks } from './devhooks'
import { installFonts } from './fonts'
import { Game } from './game'
import type { KeyValueStore } from './save'

/** platform helpers (src/ui/platform.ts); method syntax keeps parameter checks lenient across implementations */
export interface PlatformHelpers {
  requestFullscreen(el?: HTMLElement): unknown
  acquireWakeLock(): unknown
  requestMotionPermission(): unknown
  isStandalone(): boolean
  /** true while the page is in (element) fullscreen; defaults to a document.fullscreenElement check */
  isFullscreen?(): boolean
}

export interface AppFactories {
  createRenderer(bus: EventBus, opts: { hands: Record<string, string> }): Renderer
  createAudioEngine(bus: EventBus): AudioEngine
  createUI(): UI
  platform: PlatformHelpers
}

export interface AppOptions {
  content?: ContentBundle
  store?: KeyValueStore
  /** force dev behaviour (validation, window.__dorm7) */
  dev?: boolean
}

const el = (id: string) => document.getElementById(id)

/** shown under the headline to players (the technical detail goes to the console only) */
const BOOT_HINT = '请刷新页面重试'

/**
 * Fatal start-up error: a Chinese headline for the player. The technical detail (English, stack traces) is always
 * logged; it is shown under the headline only in dev (`detail`), players get a short Chinese hint instead.
 */
function showBootPanel(title: string, lines: string[], detail = false): void {
  console.error('[boot]', title, ...lines)
  const box = el('boot')
  if (!box) return
  box.textContent = ''
  const h = document.createElement('h1')
  h.textContent = title
  const pre = document.createElement('pre')
  pre.textContent = detail ? lines.join('\n') : title.includes('刷新') ? '' : BOOT_HINT
  box.append(h, pre)
  box.style.display = 'block'
}

/** call a platform helper that may throw or return a rejecting promise */
function attempt(label: string, fn: () => unknown): unknown {
  try {
    const r = fn()
    if (r && typeof (r as Promise<unknown>).then === 'function') {
      return (r as Promise<unknown>).catch(e => { console.warn(`[boot] ${label} failed`, e); return undefined })
    }
    return r
  } catch (e) {
    console.warn(`[boot] ${label} failed`, e)
    return undefined
  }
}

function guardPage(): void {
  const stop = (e: Event) => e.preventDefault()
  document.addEventListener('gesturestart', stop, { passive: false })
  document.addEventListener('gesturechange', stop, { passive: false })
  document.addEventListener('dblclick', stop, { passive: false })
}

export async function startApp(f: AppFactories, opts: AppOptions = {}): Promise<Game | null> {
  const dev = opts.dev ?? (import.meta.env.DEV || devRequested())
  let content: ContentBundle
  try {
    content = opts.content ?? loadBundledContent()
  } catch (e) {
    showBootPanel('游戏数据无法载入', ['Content failed to load', String(e)], dev)
    return null
  }
  if (dev) {
    const errors = validateContent(content)
    if (errors.length) {
      showBootPanel('游戏数据有误', ['Content validation failed', ...errors], dev)
      return null
    }
  }
  guardPage()
  const g = content.game
  if (g?.title) document.title = g.title
  installFonts(g?.hands ?? [])

  const canvas = el('stage') as HTMLCanvasElement | null
  const overlay = el('overlay')
  const uiRoot = el('ui')
  const surface = el('game')
  if (!canvas || !overlay || !uiRoot || !surface) {
    showBootPanel('页面结构缺失', ['Page structure missing: index.html needs #game, #stage, #overlay and #ui'], dev)
    return null
  }

  const bus = createBus()
  const hands = Object.fromEntries((g?.hands ?? []).map(h => [h.id, h.font]))
  let renderer: Renderer
  let audio: AudioEngine
  let ui: UI
  try {
    renderer = f.createRenderer(bus, { hands })
    audio = f.createAudioEngine(bus)
    ui = f.createUI()
    ui.mount(uiRoot, bus, g?.strings ?? {})
  } catch (e) {
    showBootPanel('游戏无法启动，请刷新页面', ['Engine failed to start', String((e as Error)?.stack ?? e)], dev)
    return null
  }
  try { await renderer.init(canvas, overlay) } catch (e) { console.error('[boot] renderer.init failed', e) }
  try { await audio.init() } catch (e) { console.error('[boot] audio.init failed', e) }
  try { audio.loadContent(content.sounds ?? [], content.voice ?? []) } catch (e) { console.error('[boot] audio.loadContent failed', e) }

  const game = new Game({ content, bus, renderer, audio, ui, store: opts.store, dev })
  game.attach(surface)
  game.boot()
  installDevHooks(game)

  const platform = f.platform
  let wakeWanted = false
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeWanted) attempt('wake lock', () => platform.acquireWakeLock())
  })

  // iPad Safari leaves element fullscreen on a swipe down from the top edge, which is easy to do while dragging the
  // flashlight beam: the next tap on the game surface (a user gesture) goes back to fullscreen. A player who leaves
  // fullscreen three times evidently wants the windowed page, so the game stops insisting.
  const inFullscreen = (): boolean => {
    try {
      if (platform.isFullscreen) return !!platform.isFullscreen()
      const d = document as Document & { webkitFullscreenElement?: Element | null }
      return !!(d.fullscreenElement || d.webkitFullscreenElement)
    } catch { return false }
  }
  let fullscreenWanted = false
  let fullscreenExits = 0
  let wasFullscreen = false
  const onFullscreenChange = () => {
    const now = inFullscreen()
    if (wasFullscreen && !now && fullscreenWanted && ++fullscreenExits >= 3) fullscreenWanted = false
    wasFullscreen = now
  }
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('webkitfullscreenchange', onFullscreenChange)
  const regainFullscreen = () => {
    if (!fullscreenWanted || !game.isRunning || inFullscreen()) return
    attempt('fullscreen', () => platform.requestFullscreen(document.documentElement))
  }
  surface.addEventListener('touchend', regainFullscreen, { passive: true })
  surface.addEventListener('click', regainFullscreen)

  /** everything that needs a user gesture; must stay synchronous */
  const inGesture = () => {
    attempt('audio unlock', () => audio.unlock())
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
    } catch { /* not supported */ }
    if (game.settings.motion) attempt('motion permission', () => platform.requestMotionPermission())
    let standalone = false
    try { standalone = !!platform.isStandalone() } catch { /* assume browser */ }
    if (!standalone) {
      fullscreenWanted = fullscreenExits < 3
      attempt('fullscreen', () => platform.requestFullscreen(document.documentElement))
    }
    wakeWanted = true
    attempt('wake lock', () => platform.acquireWakeLock())
  }

  const title = async (): Promise<void> => {
    let gestured = false
    let choice: 'new' | 'continue' = 'new'
    try {
      choice = await ui.showTitle({
        canContinue: game.hasSave(),
        title: g?.title ?? '',
        subtitle: g?.subtitle,
        onGesture: () => {
          if (gestured) return
          gestured = true
          inGesture()
        },
      })
    } catch (e) {
      console.error('[boot] title screen failed', e)
    }
    if (!gestured) inGesture()
    try { ui.hideTitle() } catch (e) { console.warn('[boot] hideTitle failed', e) }
    if (choice === 'continue' && (await game.continueGame())) return
    await game.newGame()
  }
  game.onTitle = () => { void title() }
  game.warm()
  void title()
  return game
}
