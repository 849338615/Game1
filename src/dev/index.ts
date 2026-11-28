/**
 * Dev tools (English, not part of the game). Lazy-loaded by src/core/devhooks.ts only when the URL has ?dev, as its
 * own chunk; production players never download it.
 *
 *   installDev(hooks)        mounts the tools into a shadow root above the game (styles can't leak either way)
 *
 * Toggle: the small DEV button (top-left), the backtick key, or a three-finger tap. Tools: hotspot editor (with a
 * canvas overlay on the view), sound radar, jump to hour / view + free roam, state & flag inspector with the dev
 * log, asset status and renderer / audio stats. Panels drag by their title bar and collapse; layout and editor
 * drafts persist in localStorage. window.__dorm7dev exposes a small API for automation (tests).
 */
import { render } from 'preact'
import { h } from 'preact'
import type { DevHooks } from '../core/devhooks'
import { DevController } from './controller'
import { DEV_CSS } from './styles'
import { PANEL_IDS, type PanelId } from './types'
import { App } from './ui/App'

export type { DevHooks }

export interface DevApi {
  readonly controller: DevController
  readonly visible: boolean
  /** the last snippet the hotspot editor copied */
  readonly lastCopy: string | null
  show(): void
  hide(): void
  toggle(): void
  open(panel: PanelId): void
  close(panel: PanelId): void
  dispose(): void
}

declare global {
  interface Window { __dorm7dev?: DevApi }
}

let api: DevApi | null = null

function isEditable(t: EventTarget | null | undefined): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true
}

/** keyboard: ` toggles, Esc cancels the shape being drawn, Delete removes the selected draft */
function installKeys(ctl: DevController): () => void {
  const onKey = (e: KeyboardEvent) => {
    const target = (e.composedPath?.()[0] ?? e.target) as EventTarget | null
    if (isEditable(target) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === '`' || e.code === 'Backquote') {
      e.preventDefault()
      ctl.toggleVisible()
      return
    }
    if (!ctl.layout.visible || !ctl.layout.panels.hotspots.open) return
    if (e.key === 'Escape') { ctl.editor.cancel(); ctl.editor.select(null) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && ctl.editor.state.selected) {
      e.preventDefault()
      ctl.editor.remove(ctl.editor.state.selected)
    } else if (e.key === 'Enter' && ctl.editor.state.tool === 'poly') ctl.editor.closePoly()
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}

/**
 * Three fingers down and up again quickly without moving = toggle. The gesture's pointers are swallowed (window,
 * capture phase) so they never become a game tap; the fingers that landed before the third one already reached
 * their target, so they get a synthetic pointercancel there (the game drops the tracked pointer, no tap fires).
 */
function installThreeFingerTap(ctl: DevController): () => void {
  const down = new Map<number, { x: number; y: number; target: EventTarget | null }>()
  let gesture: { t: number; ids: Set<number>; moved: boolean } | null = null
  const cancelAt = (id: number, info: { x: number; y: number; target: EventTarget | null }) => {
    try {
      info.target?.dispatchEvent(new PointerEvent('pointercancel', {
        pointerId: id, pointerType: 'touch', isPrimary: false, clientX: info.x, clientY: info.y, bubbles: true, composed: true,
      }))
    } catch { /* PointerEvent constructor unavailable */ }
  }
  // our own synthetic pointercancel (untrusted) must pass through to the game
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !e.isTrusted) return
    down.set(e.pointerId, { x: e.clientX, y: e.clientY, target: e.composedPath?.()[0] ?? e.target })
    if (gesture) {
      gesture.ids.add(e.pointerId)
      if (down.size > 3) gesture.moved = true
      e.stopPropagation()
      return
    }
    if (down.size === 3) {
      gesture = { t: performance.now(), ids: new Set(down.keys()), moved: false }
      e.stopPropagation()
      for (const [id, info] of down) if (id !== e.pointerId) cancelAt(id, info)
    }
  }
  const onMove = (e: PointerEvent) => {
    if (!gesture || !e.isTrusted || !gesture.ids.has(e.pointerId)) return
    e.stopPropagation()
    const d = down.get(e.pointerId)
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 30) gesture.moved = true
  }
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !e.isTrusted) return
    down.delete(e.pointerId)
    if (!gesture || !gesture.ids.has(e.pointerId)) return
    e.stopPropagation()
    if (down.size > 0) return
    const ok = !gesture.moved && performance.now() - gesture.t < 700
    gesture = null
    if (ok) ctl.toggleVisible()
  }
  const opts: AddEventListenerOptions = { capture: true }
  window.addEventListener('pointerdown', onDown, opts)
  window.addEventListener('pointermove', onMove, opts)
  window.addEventListener('pointerup', onUp, opts)
  window.addEventListener('pointercancel', onUp, opts)
  return () => {
    window.removeEventListener('pointerdown', onDown, opts)
    window.removeEventListener('pointermove', onMove, opts)
    window.removeEventListener('pointerup', onUp, opts)
    window.removeEventListener('pointercancel', onUp, opts)
  }
}

/**
 * Touches inside the dev UI must not reach the game UI's document-level gesture guard (it cancels every
 * touchmove outside elements it knows to be scrollable, which would freeze the panels' lists). The dev UI does its
 * own guarding: pinches and moves outside a scrollable dev element are cancelled here.
 */
function guardTouches(host: HTMLElement): () => void {
  const scrollable = (e: Event): boolean => {
    for (const n of e.composedPath()) {
      if (n === host) break
      const el = n as HTMLElement
      if (el && el.nodeType === 1 && el.dataset && el.dataset.scroll !== undefined) {
        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true
      }
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return true
    }
    return false
  }
  const onMove = (e: TouchEvent) => {
    e.stopPropagation()
    if (!e.cancelable) return
    if (e.touches.length > 1 || !scrollable(e)) e.preventDefault()
  }
  const stop = (e: Event) => e.stopPropagation()
  host.addEventListener('touchmove', onMove, { passive: false })
  host.addEventListener('selectstart', stop)
  host.addEventListener('contextmenu', stop)
  return () => {
    host.removeEventListener('touchmove', onMove)
    host.removeEventListener('selectstart', stop)
    host.removeEventListener('contextmenu', stop)
  }
}

export function installDev(hooks: DevHooks): void {
  if (api || typeof document === 'undefined' || !hooks) return
  let host: HTMLElement | null = null
  try {
    const ctl = new DevController(hooks)
    host = document.createElement('div')
    host.id = 'dorm7-dev'
    host.setAttribute('data-dev-root', '')
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;'
    document.body.appendChild(host)
    const root: ShadowRoot | HTMLElement = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host
    const style = document.createElement('style')
    style.textContent = DEV_CSS
    root.appendChild(style)
    const mount = document.createElement('div')
    root.appendChild(mount)

    const offs = [installKeys(ctl), installThreeFingerTap(ctl), guardTouches(host)]
    render(h(App, { ctl }), mount)

    const hostEl = host
    api = {
      controller: ctl,
      get visible() { return ctl.layout.visible },
      get lastCopy() { return ctl.lastCopy },
      show: () => ctl.setVisible(true),
      hide: () => ctl.setVisible(false),
      toggle: () => ctl.toggleVisible(),
      open: (p: PanelId) => { if (PANEL_IDS.includes(p)) ctl.openPanel(p) },
      close: (p: PanelId) => { if (PANEL_IDS.includes(p)) ctl.closePanel(p) },
      dispose: () => {
        for (const off of offs) { try { off() } catch { /* ignore */ } }
        try { render(null, mount) } catch { /* ignore */ }
        ctl.dispose()
        hostEl.remove()
        api = null
        if (window.__dorm7dev) delete window.__dorm7dev
      },
    }
    window.__dorm7dev = api
    console.info('[dev] dev tools ready: DEV button, ` key or three-finger tap')
  } catch (e) {
    console.warn('[dev] dev tools failed to start', e)
    try { host?.remove() } catch { /* ignore */ }
    api = null
  }
}
