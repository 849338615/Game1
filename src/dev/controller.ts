/**
 * Dev tools controller: owns the shared stores (layout, editor drafts, log, asset probe) and wires them to the
 * game through DevHooks and the bus. The Preact tree only renders what this holds.
 */
import { assetUrl } from '../core/assets'
import type { DevHooks } from '../core/devhooks'
import { AssetProbe } from './assets'
import { audioDebug, type AudioDebug } from './audio'
import { EditorStore, type EditorPersistence } from './editor'
import { collectContentFlags, type ContentFlag } from './flags'
import { loadPref, savePref } from './persist'
import { PANEL_IDS, type DraftShape, type LogLine, type PanelId } from './types'

export interface PanelLayout {
  open: boolean
  collapsed: boolean
  /** null = not placed yet (default position on first open) */
  x: number | null
  y: number | null
}

export interface Layout {
  visible: boolean
  panels: Record<PanelId, PanelLayout>
  /** back to front */
  order: PanelId[]
}

export const PANEL_WIDTH: Record<PanelId, number> = { hotspots: 340, radar: 340, jump: 330, flags: 400, assets: 430 }
export const PANEL_TITLE: Record<PanelId, string> = {
  hotspots: 'Hotspot editor', radar: 'Sound radar', jump: 'Jump', flags: 'State & flags', assets: 'Assets & stats',
}

const LOG_MAX = 1000

export function classifyLog(msg: string): LogLine['kind'] {
  if (msg.startsWith('trigger ')) return 'trigger'
  if (msg.startsWith('do ')) return 'action'
  if (/warn|fail|missing|unknown|error|skip|timeout|timed out|cannot|can't|invalid/i.test(msg)) return 'warn'
  return 'info'
}

export class LogStore {
  lines: LogLine[] = []
  version = 0
  private listeners = new Set<() => void>()

  add(msg: string, t = Date.now()): void {
    this.lines.push({ t, msg: String(msg), kind: classifyLog(String(msg)) })
    if (this.lines.length > LOG_MAX) this.lines.splice(0, this.lines.length - LOG_MAX)
    this.version++
    for (const fn of [...this.listeners]) {
      try { fn() } catch (e) { console.warn('[dev] log listener failed', e) }
    }
  }

  clear(): void {
    this.lines = []
    this.version++
    for (const fn of [...this.listeners]) {
      try { fn() } catch { /* ignore */ }
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
}

function defaultLayout(): Layout {
  const panels = {} as Record<PanelId, PanelLayout>
  for (const id of PANEL_IDS) panels[id] = { open: false, collapsed: false, x: null, y: null }
  return { visible: false, panels, order: [...PANEL_IDS] }
}

function isLayout(v: unknown): v is Layout {
  if (!v || typeof v !== 'object') return false
  const o = v as Layout
  if (typeof o.visible !== 'boolean' || !o.panels || !Array.isArray(o.order)) return false
  return PANEL_IDS.every(id => {
    const p = o.panels[id]
    return !!p && typeof p.open === 'boolean' && typeof p.collapsed === 'boolean'
      && (p.x === null || typeof p.x === 'number') && (p.y === null || typeof p.y === 'number')
  })
}

function isDraftRecord(v: unknown): v is Record<string, DraftShape[]> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

const draftPersistence: EditorPersistence = {
  load: () => loadPref<Record<string, DraftShape[]>>('drafts', {}, isDraftRecord),
  save: d => savePref('drafts', d),
}

/** default top-left of a panel for the current viewport */
export function defaultPosition(id: PanelId, vw: number, vh: number): { x: number; y: number } {
  const w = Math.min(PANEL_WIDTH[id], vw - 12)
  const top = 58
  const right = Math.max(6, vw - w - 6)
  switch (id) {
    case 'hotspots': return { x: 6, y: top }
    case 'radar': return { x: right, y: top }
    case 'jump': return { x: Math.min(right, 6 + PANEL_WIDTH.hotspots + 8), y: top }
    case 'flags': return { x: right, y: Math.min(vh - 200, top + 40) }
    case 'assets': return { x: Math.min(right, Math.round((vw - w) / 2)), y: Math.min(vh - 200, Math.round(vh * 0.35)) }
  }
}

export class DevController {
  readonly hooks: DevHooks
  readonly editor: EditorStore
  readonly log = new LogStore()
  readonly probe: AssetProbe
  readonly audio: AudioDebug
  readonly contentFlags: ContentFlag[]
  layout: Layout
  lastCopy: string | null = null
  /** sound radar solo / mute state (the engine does not report it back) */
  solo: string | null = null
  muted = new Set<string>()
  private listeners = new Set<() => void>()
  private disposers: (() => void)[] = []

  constructor(hooks: DevHooks) {
    this.hooks = hooks
    this.editor = new EditorStore(draftPersistence)
    this.probe = new AssetProbe(p => assetUrl(p))
    this.audio = audioDebug(hooks.audio)
    this.contentFlags = collectContentFlags(hooks.content)
    const saved = loadPref<Layout>('layout', defaultLayout(), isLayout)
    const order = [...saved.order.filter(id => PANEL_IDS.includes(id)), ...PANEL_IDS.filter(id => !saved.order.includes(id))]
    this.layout = { ...saved, order }

    for (const e of safeCall(() => hooks.logHistory(), [])) this.log.add(e.msg, e.t)
    this.disposers.push(
      hooks.bus.on('dev:log', p => this.log.add(typeof p?.msg === 'string' ? p.msg : String(p))),
      hooks.bus.on('state:view', p => this.syncView(p?.view ?? null)),
    )
    this.syncView(safeCall(() => hooks.view(), null))
  }

  private syncView(view: { id: string; hotspots?: unknown[]; exits?: unknown[] } | null): void {
    try {
      this.editor.setView(view?.id ?? null, view?.hotspots ?? [], view?.exits ?? [])
    } catch (e) {
      console.warn('[dev] editor view sync failed', e)
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private changed(): void {
    savePref('layout', this.layout)
    for (const fn of [...this.listeners]) {
      try { fn() } catch (e) { console.warn('[dev] listener failed', e) }
    }
  }

  // ---------------------------------------------------------------- layout

  setVisible(visible: boolean): void {
    if (this.layout.visible === visible) return
    this.layout = { ...this.layout, visible }
    if (!visible) this.editor.pointerCancel()
    this.changed()
  }

  toggleVisible(): void {
    this.setVisible(!this.layout.visible)
  }

  private patchPanel(id: PanelId, patch: Partial<PanelLayout>): void {
    this.layout = { ...this.layout, panels: { ...this.layout.panels, [id]: { ...this.layout.panels[id], ...patch } } }
  }

  openPanel(id: PanelId): void {
    if (!PANEL_IDS.includes(id)) return
    this.patchPanel(id, { open: true, collapsed: false })
    this.layout = { ...this.layout, visible: true, order: [...this.layout.order.filter(x => x !== id), id] }
    this.changed()
  }

  closePanel(id: PanelId): void {
    if (!PANEL_IDS.includes(id)) return
    this.patchPanel(id, { open: false })
    if (id === 'hotspots') this.editor.cancel()
    this.changed()
  }

  togglePanel(id: PanelId): void {
    const p = this.layout.panels[id]
    if (p?.open && this.layout.order[this.layout.order.length - 1] === id) this.closePanel(id)
    else this.openPanel(id)
  }

  collapse(id: PanelId, collapsed?: boolean): void {
    this.patchPanel(id, { collapsed: collapsed ?? !this.layout.panels[id].collapsed })
    this.changed()
  }

  move(id: PanelId, x: number, y: number): void {
    this.patchPanel(id, { x: Math.round(x), y: Math.round(y) })
    this.changed()
  }

  focus(id: PanelId): void {
    const o = this.layout.order
    if (o[o.length - 1] === id) return
    this.layout = { ...this.layout, order: [...o.filter(x => x !== id), id] }
    this.changed()
  }

  resetLayout(): void {
    const visible = this.layout.visible
    this.layout = { ...defaultLayout(), visible }
    this.changed()
  }

  // ---------------------------------------------------------------- audio solo / mute

  setSolo(key: string | null): void {
    this.solo = key
    this.audio.solo(key)
    this.changed()
  }

  setMuted(key: string, muted: boolean): void {
    if (muted) this.muted.add(key)
    else this.muted.delete(key)
    this.audio.mute(key, muted)
    this.changed()
  }

  /** forget solo / mute state for sources that no longer exist */
  pruneAudio(activeKeys: ReadonlySet<string>): void {
    let changed = false
    if (this.solo && !activeKeys.has(this.solo)) { this.audio.solo(null); this.solo = null; changed = true }
    for (const k of [...this.muted]) if (!activeKeys.has(k)) { this.audio.mute(k, false); this.muted.delete(k); changed = true }
    if (changed) this.changed()
  }

  recordCopy(text: string): void {
    this.lastCopy = text
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) {
      try { d() } catch { /* ignore */ }
    }
    this.editor.flush()
    this.listeners.clear()
  }
}

export function safeCall<T>(fn: () => T, fallback: T): T {
  try {
    const v = fn()
    return v === undefined || v === null ? fallback : v
  } catch {
    return fallback
  }
}
