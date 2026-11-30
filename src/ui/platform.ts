/**
 * Platform helpers for iPad and iPhone Safari (and other browsers): fullscreen, orientation lock, wake lock, motion
 * permission, gesture prevention, orientation, audio session. Every function is safe to call anywhere: unsupported APIs degrade to a
 * no-op and nothing throws. Functions that need a user gesture must be called synchronously inside the handler.
 */
import { assetUrl } from '../core/assets'

type AnyDoc = Document & {
  webkitFullscreenElement?: Element | null
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => void
  webkitCancelFullScreen?: () => void
}
type AnyEl = HTMLElement & {
  webkitRequestFullscreen?: (opts?: unknown) => void
  webkitRequestFullScreen?: (opts?: unknown) => void
}
type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>

const hasWindow = () => typeof window !== 'undefined' && typeof document !== 'undefined'

const warned = new Set<string>()

/** log each kind of degradation once */
function warn(msg: string, e?: unknown): void {
  if (warned.has(msg)) return
  warned.add(msg)
  console.warn(`[platform] ${msg}`, e ?? '')
}

// ================================================================ device

export function isIOS(): boolean {
  if (!hasWindow()) return false
  try {
    const ua = navigator.userAgent || ''
    if (/iPad|iPhone|iPod/.test(ua)) return true
    // iPadOS 13+ reports a desktop Mac user agent
    return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1
  } catch {
    return false
  }
}

/**
 * an iPhone or iPod touch: Safari there has no element fullscreen (only video), so the game offers no 全屏 button and
 * points to 添加到主屏幕 instead (the Home Screen app runs without browser bars)
 */
export function isIPhone(): boolean {
  if (!hasWindow()) return false
  try {
    return /iPhone|iPod/.test(navigator.userAgent || '')
  } catch {
    return false
  }
}

/** running from the home screen (or as an installed PWA) */
export function isStandalone(): boolean {
  if (!hasWindow()) return false
  try {
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true
    const mm = window.matchMedia
    if (typeof mm !== 'function') return false
    return mm('(display-mode: standalone)').matches || mm('(display-mode: fullscreen)').matches
  } catch {
    return false
  }
}

// ================================================================ fullscreen

export function fullscreenSupported(): boolean {
  if (!hasWindow() || isIPhone()) return false
  const d = document as AnyDoc
  const el = document.documentElement as AnyEl
  const enabled = d.fullscreenEnabled ?? d.webkitFullscreenEnabled ?? true
  return !!enabled && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function' || typeof el.webkitRequestFullScreen === 'function')
}

export function isFullscreen(): boolean {
  if (!hasWindow()) return false
  const d = document as AnyDoc
  return !!(d.fullscreenElement || d.webkitFullscreenElement)
}

/**
 * Must run inside a user gesture; resolves true if the page went (or already was) fullscreen. Once fullscreen, the
 * screen is also locked to landscape where the browser allows it (Android Chrome; elsewhere it fails silently).
 * iPhone Safari has no element fullscreen: resolves false without trying.
 */
export function requestFullscreen(el?: HTMLElement): Promise<boolean> {
  if (!hasWindow() || isIPhone()) return Promise.resolve(false)
  if (isFullscreen()) {
    void lockLandscape()
    return Promise.resolve(true)
  }
  const target = (el ?? document.documentElement) as AnyEl
  const locked = (on: boolean) => {
    if (on) void lockLandscape()
    return on
  }
  try {
    if (typeof target.requestFullscreen === 'function') {
      const p = target.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
      if (p && typeof p.then === 'function') return p.then(() => locked(true), e => { warn('fullscreen refused', e); return false })
      return Promise.resolve(locked(true))
    }
    const legacy = target.webkitRequestFullscreen ?? target.webkitRequestFullScreen
    if (typeof legacy === 'function') {
      legacy.call(target)
      return new Promise(resolve => setTimeout(() => resolve(locked(isFullscreen())), 350))
    }
  } catch (e) {
    warn('fullscreen failed', e)
  }
  return Promise.resolve(false)
}

/**
 * Lock the screen to landscape (Screen Orientation API). Android Chrome allows it only in fullscreen or in an
 * installed app; Safari and desktop browsers reject it. Never throws; resolves true when locked.
 */
export function lockLandscape(): Promise<boolean> {
  if (!hasWindow()) return Promise.resolve(false)
  try {
    const so = (screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } }).orientation
    if (!so || typeof so.lock !== 'function') return Promise.resolve(false)
    const p = so.lock.call(so, 'landscape')
    if (!p || typeof p.then !== 'function') return Promise.resolve(true)
    return p.then(() => true, () => false)
  } catch {
    return Promise.resolve(false)
  }
}

export function exitFullscreen(): Promise<void> {
  if (!hasWindow() || !isFullscreen()) return Promise.resolve()
  const d = document as AnyDoc
  try {
    if (typeof d.exitFullscreen === 'function') return d.exitFullscreen().catch(e => warn('exit fullscreen failed', e))
    const legacy = d.webkitExitFullscreen ?? d.webkitCancelFullScreen
    if (typeof legacy === 'function') legacy.call(d)
  } catch (e) {
    warn('exit fullscreen failed', e)
  }
  return Promise.resolve()
}

export function onFullscreenChange(fn: (on: boolean) => void): () => void {
  if (!hasWindow()) return () => {}
  const h = () => { try { fn(isFullscreen()) } catch (e) { warn('fullscreen listener failed', e) } }
  document.addEventListener('fullscreenchange', h)
  document.addEventListener('webkitfullscreenchange', h)
  return () => {
    document.removeEventListener('fullscreenchange', h)
    document.removeEventListener('webkitfullscreenchange', h)
  }
}

// ================================================================ wake lock

interface WakeSentinel { released?: boolean; release(): Promise<void>; addEventListener?(t: 'release', fn: () => void): void }

const wake = {
  wanted: false,
  sentinel: null as WakeSentinel | null,
  video: null as HTMLVideoElement | null,
  listening: false,
  pending: false,
}

/** the keep-awake fallback clip (a tiny muted looping video; public/assets/ui/keepawake.mp4) */
export const KEEPAWAKE_PATH = 'assets/ui/keepawake.mp4'

function keepAwakeVideo(): HTMLVideoElement | null {
  if (wake.video) return wake.video
  try {
    const v = document.createElement('video')
    v.setAttribute('muted', '')
    v.setAttribute('playsinline', '')
    v.setAttribute('webkit-playsinline', '')
    v.setAttribute('loop', '')
    v.setAttribute('aria-hidden', 'true')
    v.muted = true
    v.loop = true
    v.playsInline = true
    v.preload = 'auto'
    // on screen (WebKit may pause invisible muted video) but imperceptible and untouchable
    v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;'
    let failed = false
    v.addEventListener('error', () => {
      if (failed) return
      failed = true
      warn(`keep-awake video unavailable (${KEEPAWAKE_PATH}); the screen may dim`)
    })
    v.src = assetUrl(KEEPAWAKE_PATH)
    document.body.appendChild(v)
    wake.video = v
    return v
  } catch (e) {
    warn('keep-awake video failed', e)
    return null
  }
}

function playKeepAwake(): void {
  const v = keepAwakeVideo()
  if (!v) return
  try {
    const p = v.play()
    if (p && typeof p.catch === 'function') p.catch(() => { /* needs a gesture; retried on the next one */ })
  } catch { /* ignore */ }
}

function stopKeepAwake(): void {
  const v = wake.video
  if (!v) return
  try { v.pause() } catch { /* ignore */ }
}

async function requestNativeLock(): Promise<boolean> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeSentinel> } }).wakeLock
  if (!wl || typeof wl.request !== 'function') return false
  if (wake.sentinel && !wake.sentinel.released) return true
  if (wake.pending) return true
  wake.pending = true
  try {
    const s = await wl.request('screen')
    wake.sentinel = s
    s.addEventListener?.('release', () => {
      if (wake.sentinel === s) wake.sentinel = null
    })
    return true
  } catch (e) {
    warn('wake lock refused, using keep-awake video', e)
    return false
  } finally {
    wake.pending = false
  }
}

function onVisibility(): void {
  if (!wake.wanted || document.visibilityState !== 'visible') return
  void acquireWakeLock()
}

/**
 * Keep the screen on. Call inside a user gesture the first time (the video fallback needs one).
 * Re-acquired automatically when the page becomes visible again.
 */
export function acquireWakeLock(): Promise<boolean> {
  if (!hasWindow()) return Promise.resolve(false)
  wake.wanted = true
  if (!wake.listening) {
    wake.listening = true
    document.addEventListener('visibilitychange', onVisibility)
  }
  const hasNative = typeof (navigator as Navigator & { wakeLock?: unknown }).wakeLock === 'object'
  // start the video synchronously (still inside the gesture) when there is no native API
  if (!hasNative) {
    playKeepAwake()
    return Promise.resolve(!!wake.video)
  }
  return requestNativeLock().then(ok => {
    if (ok) stopKeepAwake()
    else playKeepAwake()
    return ok || !!wake.video
  })
}

export function releaseWakeLock(): void {
  wake.wanted = false
  stopKeepAwake()
  const s = wake.sentinel
  wake.sentinel = null
  if (s && !s.released) s.release().catch(() => { /* already released */ })
}

// ================================================================ motion

export type MotionPermission = 'granted' | 'denied' | 'unsupported'
let motionState: MotionPermission | null = null

/** true when iOS needs DeviceOrientationEvent.requestPermission() from a gesture */
export function motionPermissionRequired(): boolean {
  if (!hasWindow()) return false
  const DOE = (window as Window & { DeviceOrientationEvent?: { requestPermission?: PermissionFn } }).DeviceOrientationEvent
  return !!DOE && typeof DOE.requestPermission === 'function'
}

export function motionPermissionState(): MotionPermission | null {
  return motionState
}

/** ask for device orientation/motion access; call synchronously inside a user gesture on iOS */
export function requestMotionPermission(): Promise<MotionPermission> {
  if (!hasWindow()) return Promise.resolve('unsupported')
  const w = window as Window & {
    DeviceOrientationEvent?: { requestPermission?: PermissionFn }
    DeviceMotionEvent?: { requestPermission?: PermissionFn }
  }
  if (!w.DeviceOrientationEvent) {
    motionState = 'unsupported'
    return Promise.resolve(motionState)
  }
  const ask = w.DeviceOrientationEvent.requestPermission
  if (typeof ask !== 'function') {
    motionState = 'granted'
    return Promise.resolve(motionState)
  }
  if (motionState === 'granted') return Promise.resolve(motionState)
  try {
    const p = ask.call(w.DeviceOrientationEvent)
    // motion is requested in the same gesture; failures there don't matter for parallax
    try {
      const askMotion = w.DeviceMotionEvent?.requestPermission
      if (typeof askMotion === 'function') askMotion.call(w.DeviceMotionEvent).catch(() => {})
    } catch { /* ignore */ }
    return Promise.resolve(p).then(
      r => (motionState = r === 'granted' ? 'granted' : 'denied'),
      e => { warn('motion permission failed', e); return (motionState = 'denied') },
    )
  } catch (e) {
    warn('motion permission failed', e)
    motionState = 'denied'
    return Promise.resolve(motionState)
  }
}

// ================================================================ gestures

let gestureDisposer: (() => void) | null = null

/** the touch is inside a `data-scroll` element that can scroll (nested ones: any of them, e.g. a page inside the
 * document reader's scroller) */
function inScrollable(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && el.dataset.scroll !== undefined) {
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true
    }
    el = el.parentElement
  }
  return false
}

/**
 * Stop the page from zooming, bouncing, selecting or showing callouts. Elements marked with `data-scroll` keep
 * native one-finger scrolling. Idempotent; returns a disposer.
 */
export function preventDefaultGestures(): () => void {
  if (!hasWindow()) return () => {}
  if (gestureDisposer) return gestureDisposer
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault() }
  const opts: AddEventListenerOptions = { passive: false }
  const onTouchMove = (e: TouchEvent) => {
    if (!e.cancelable) return
    if (e.touches.length > 1) { e.preventDefault(); return }
    if (!inScrollable(e.target)) e.preventDefault()
  }
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length > 1 && e.cancelable) e.preventDefault()
  }
  const onWheel = (e: WheelEvent) => { if (e.ctrlKey && e.cancelable) e.preventDefault() }
  const types: [string, EventListener][] = [
    ['gesturestart', stop],
    ['gesturechange', stop],
    ['gestureend', stop],
    ['dblclick', stop],
    ['contextmenu', stop],
    ['selectstart', stop],
    ['touchmove', onTouchMove as EventListener],
    ['touchstart', onTouchStart as EventListener],
    ['wheel', onWheel as EventListener],
  ]
  for (const [t, fn] of types) document.addEventListener(t, fn, opts)
  try {
    const b = document.body.style
    b.position = 'fixed'
    b.inset = '0'
    b.overflow = 'hidden'
    b.overscrollBehavior = 'none'
    document.documentElement.style.overscrollBehavior = 'none'
  } catch { /* ignore */ }
  gestureDisposer = () => {
    for (const [t, fn] of types) document.removeEventListener(t, fn, opts)
    gestureDisposer = null
  }
  return gestureDisposer
}

// ================================================================ orientation

/** the device (not just the window) is held in portrait */
export function isPortrait(): boolean {
  if (!hasWindow()) return false
  const w = window.innerWidth
  const h = window.innerHeight
  if (!(h > w)) return false
  try {
    const type = (screen as Screen & { orientation?: { type?: string } }).orientation?.type
    if (typeof type === 'string') return type.startsWith('portrait')
    const wo = (window as Window & { orientation?: number }).orientation
    if (typeof wo === 'number') return wo === 0 || wo === 180
  } catch { /* ignore */ }
  return true
}

/** calls fn now and whenever the orientation (or window shape) changes; returns a disposer */
export function watchOrientation(fn: (portrait: boolean) => void): () => void {
  if (!hasWindow()) return () => {}
  let last: boolean | null = null
  let raf = 0
  const check = () => {
    raf = 0
    const p = isPortrait()
    if (p === last) return
    last = p
    try { fn(p) } catch (e) { warn('orientation listener failed', e) }
  }
  const later = () => {
    if (!raf) raf = requestAnimationFrame(check)
    // iOS reports the new size a little after orientationchange
    setTimeout(check, 300)
  }
  window.addEventListener('resize', later)
  window.addEventListener('orientationchange', later)
  const so = (screen as Screen & { orientation?: EventTarget }).orientation
  so?.addEventListener?.('change', later)
  check()
  return () => {
    window.removeEventListener('resize', later)
    window.removeEventListener('orientationchange', later)
    so?.removeEventListener?.('change', later)
    if (raf) cancelAnimationFrame(raf)
  }
}

// ================================================================ audio session

/** let audio play with the iOS silent switch on (Safari 16.4+) */
export function setAudioSessionPlayback(): boolean {
  if (!hasWindow()) return false
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (!nav.audioSession) return false
    nav.audioSession.type = 'playback'
    return true
  } catch {
    return false
  }
}
