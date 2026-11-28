/**
 * Hotspot editor state machine (no DOM): drafts per view, tools, pointer interactions in screen px mapped to frame
 * coordinates through an injected environment (the renderer's screenToFrame / frameToScreen).
 *
 * Tools:
 *   select – tap a draft to select it; drag inside to move; drag a handle to reshape (polygon edge midpoints insert
 *            a vertex); tapping an area of the resolved view copies it into an editable draft.
 *   rect   – drag to draw a rectangle (then switches to select).
 *   poly   – tap to add points; double-tap, tap the first point, or closePoly() to finish (≥ 3 points).
 */
import type { Area, Poly } from '../content/schema'
import {
  areaSize, clamp01, convertArea, dragHandle, handlesOf, insertVertex, isArea, isRectArea,
  moveArea, nearestWithin, normRect, pointInArea, removeVertex, type Handle,
} from './geometry'
import { existingItem, nextId } from './snippet'
import type { DraftShape, ExistingItem, Pt, ShapeType, Tool } from './types'

export interface EditorEnv {
  toFrame(x: number, y: number): Pt | null
  toScreen(fx: number, fy: number): [number, number]
  /** handle / point hit radius in screen px */
  hitRadius: number
  now(): number
}

export interface EditorState {
  tool: Tool
  viewId: string | null
  /** drafts of the current view */
  drafts: DraftShape[]
  existing: ExistingItem[]
  selected: string | null
  /** polygon being drawn */
  poly: Pt[]
  /** rectangle being drawn */
  rect: { a: Pt; b: Pt } | null
  /** frame point under the pointer */
  hover: Pt | null
  /** type given to newly drawn shapes */
  newType: ShapeType
  /** the overlay takes taps (edit mode); off = outlines only, the game gets the taps */
  capture: boolean
  showExisting: boolean
  showZones: boolean
  showGrid: boolean
  /** polygon vertex last grabbed (for "delete vertex") */
  activeVertex: number | null
}

type Drag =
  | { kind: 'handle'; key: string; handle: Pick<Handle, 'kind' | 'index'> }
  | { kind: 'move'; key: string; start: Area; p0: Pt; s0: [number, number]; moved: boolean }
  | { kind: 'rect' }

const DOUBLE_TAP_MS = 350
const MOVE_THRESHOLD_PX = 5
const MIN_RECT = 0.004

export interface EditorPersistence {
  load(): Record<string, DraftShape[]>
  save(drafts: Record<string, DraftShape[]>): void
}

function cloneArea(a: Area): Area {
  return isRectArea(a) ? [a[0], a[1], a[2], a[3]] : a.map(p => [p[0], p[1]] as [number, number])
}

/** keep only well-formed drafts (persisted data may be stale or hand-edited) */
export function sanitizeDrafts(v: unknown): Record<string, DraftShape[]> {
  const out: Record<string, DraftShape[]> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [view, list] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue
    const ok: DraftShape[] = []
    for (const d of list) {
      if (!d || typeof d !== 'object') continue
      const o = d as Record<string, unknown>
      if (typeof o.key !== 'string' || (o.type !== 'hotspot' && o.type !== 'exit') || !isArea(o.area)) continue
      const fields = o.fields && typeof o.fields === 'object' && !Array.isArray(o.fields) ? (o.fields as Record<string, unknown>) : {}
      ok.push({
        key: o.key, type: o.type, area: cloneArea(o.area), fields: { ...fields },
        origin: o.origin === 'existing' ? 'existing' : 'new',
        ...(typeof o.origId === 'string' ? { origId: o.origId } : {}),
        ...(o.origType === 'hotspot' || o.origType === 'exit' ? { origType: o.origType } : {}),
        dirty: o.dirty !== false,
      })
    }
    if (ok.length) out[view] = ok
  }
  return out
}

export class EditorStore {
  state: EditorState = {
    tool: 'select', viewId: null, drafts: [], existing: [], selected: null, poly: [], rect: null, hover: null,
    newType: 'hotspot', capture: true, showExisting: true, showZones: true, showGrid: false, activeVertex: null,
  }
  /** bumps on every change (cheap dirty check for the overlay) */
  version = 0
  private byView: Record<string, DraftShape[]>
  private drag: Drag | null = null
  private lastTap: { t: number; x: number; y: number } | null = null
  private listeners = new Set<() => void>()
  private seq = 0
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly persist?: EditorPersistence) {
    let loaded: Record<string, DraftShape[]> = {}
    try { loaded = sanitizeDrafts(persist?.load()) } catch { loaded = {} }
    this.byView = loaded
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private changed(save = false): void {
    this.version++
    if (save) {
      const v = this.state.viewId
      if (v) {
        const keep = this.state.drafts.filter(d => d.dirty)
        if (keep.length) this.byView[v] = keep
        else delete this.byView[v]
      }
      this.scheduleSave()
    }
    for (const fn of [...this.listeners]) {
      try { fn() } catch (e) { console.warn('[dev] editor listener failed', e) }
    }
  }

  /** persistence is debounced: drags change the drafts on every pointer move */
  private scheduleSave(): void {
    if (!this.persist) return
    if (this.saveTimer !== null) return
    this.saveTimer = setTimeout(() => this.flush(), 400)
  }

  /** write pending drafts now */
  flush(): void {
    if (this.saveTimer !== null) { clearTimeout(this.saveTimer); this.saveTimer = null }
    try { this.persist?.save(this.byView) } catch { /* optional */ }
  }

  private set(patch: Partial<EditorState>, save = false): void {
    this.state = { ...this.state, ...patch }
    this.changed(save)
  }

  // ---------------------------------------------------------------- view

  /** the view changed (or was re-resolved): show its drafts and existing areas */
  setView(viewId: string | null, hotspots: readonly unknown[], exits: readonly unknown[]): void {
    const existing: ExistingItem[] = []
    for (const h of hotspots) { const it = existingItem('hotspot', h); if (it) existing.push(it) }
    for (const e of exits) { const it = existingItem('exit', e); if (it) existing.push(it) }
    const same = viewId === this.state.viewId
    if (!same && this.state.viewId) {
      const keep = this.state.drafts.filter(d => d.dirty)
      if (keep.length) this.byView[this.state.viewId] = keep
      else delete this.byView[this.state.viewId]
    }
    const drafts = same ? this.state.drafts : (viewId ? (this.byView[viewId] ?? []).map(d => ({ ...d, area: cloneArea(d.area), fields: { ...d.fields } })) : [])
    this.drag = null
    this.set({
      viewId, existing, drafts,
      selected: same && drafts.some(d => d.key === this.state.selected) ? this.state.selected : null,
      ...(same ? {} : { poly: [], rect: null, activeVertex: null }),
    })
  }

  /** drafts of every view (for "copy all") */
  allDrafts(): Record<string, DraftShape[]> {
    const out: Record<string, DraftShape[]> = { ...this.byView }
    if (this.state.viewId) {
      const cur = this.state.drafts.filter(d => d.dirty)
      if (cur.length) out[this.state.viewId] = cur
      else delete out[this.state.viewId]
    }
    return out
  }

  // ---------------------------------------------------------------- settings

  setTool(tool: Tool): void {
    this.drag = null
    this.set({ tool, poly: tool === 'poly' ? this.state.poly : [], rect: null })
  }
  setNewType(newType: ShapeType): void { this.set({ newType }) }
  setCapture(capture: boolean): void { this.drag = null; this.set({ capture, rect: null }) }
  toggle(k: 'showExisting' | 'showZones' | 'showGrid'): void { this.set({ [k]: !this.state[k] } as Partial<EditorState>) }

  // ---------------------------------------------------------------- drafts

  get selectedDraft(): DraftShape | null {
    return this.state.drafts.find(d => d.key === this.state.selected) ?? null
  }

  private newKey(): string {
    return `d${Date.now().toString(36)}${(this.seq++).toString(36)}`
  }

  /** every id in use in the view (existing areas and drafts), except `exceptKey`'s own */
  takenIds(exceptKey?: string): Set<string> {
    const s = new Set<string>()
    const self = this.state.drafts.find(d => d.key === exceptKey)
    for (const e of this.state.existing) if (e.id !== self?.origId) s.add(e.id)
    for (const d of this.state.drafts) {
      if (d.key === exceptKey) continue
      const id = d.fields.id
      if (typeof id === 'string' && id) s.add(id)
    }
    return s
  }

  /** a draft is drawn instead of the existing area it was copied from */
  isShadowed(item: ExistingItem): boolean {
    return this.state.drafts.some(d => d.origin === 'existing' && d.origId === item.id && d.origType === item.type)
  }

  addDraft(type: ShapeType, area: Area): DraftShape {
    const id = nextId(type, this.takenIds())
    const fields: Record<string, unknown> = { id }
    if (type === 'exit') fields.to = ''
    const d: DraftShape = { key: this.newKey(), type, area: cloneArea(area), fields, origin: 'new', dirty: true }
    this.set({ drafts: [...this.state.drafts, d], selected: d.key, tool: 'select', poly: [], rect: null }, true)
    return d
  }

  /** copy an area of the resolved view into an editable draft (or select its draft) */
  editExisting(item: ExistingItem): DraftShape {
    const prev = this.state.drafts.find(d => d.origin === 'existing' && d.origId === item.id && d.origType === item.type)
    if (prev) { this.select(prev.key); return prev }
    const fields: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(item.raw)) if (k !== 'area') fields[k] = v
    const d: DraftShape = {
      key: this.newKey(), type: item.type, area: cloneArea(item.area), fields, origin: 'existing', origId: item.id, origType: item.type, dirty: false,
    }
    this.set({ drafts: [...this.state.drafts, d], selected: d.key }, true)
    return d
  }

  select(key: string | null): void {
    if (key === this.state.selected) return
    // an untouched copy of an existing area disappears when deselected
    const drafts = this.state.drafts.filter(d => d.dirty || d.key === key)
    this.set({ selected: key && drafts.some(d => d.key === key) ? key : null, drafts, activeVertex: null }, true)
  }

  update(key: string, patch: { type?: ShapeType; area?: Area; fields?: Record<string, unknown> }): void {
    let hit = false
    const drafts = this.state.drafts.map(d => {
      if (d.key !== key) return d
      hit = true
      const fields = patch.fields ? { ...d.fields, ...patch.fields } : d.fields
      for (const [k, v] of Object.entries(patch.fields ?? {})) if (v === undefined) delete fields[k]
      const type = patch.type ?? d.type
      if (type === 'exit' && typeof fields.to !== 'string') fields.to = ''
      return { ...d, type, area: patch.area ? cloneArea(patch.area) : d.area, fields, dirty: true }
    })
    if (hit) this.set({ drafts }, true)
  }

  remove(key: string): void {
    this.set({ drafts: this.state.drafts.filter(d => d.key !== key), selected: this.state.selected === key ? null : this.state.selected }, true)
  }

  clearView(): void {
    this.set({ drafts: [], selected: null, poly: [], rect: null }, true)
  }

  convert(key: string, to: 'rect' | 'poly'): void {
    const d = this.state.drafts.find(x => x.key === key)
    if (d) this.update(key, { area: convertArea(d.area, to) })
  }

  removeVertexAt(key: string, index: number): void {
    const d = this.state.drafts.find(x => x.key === key)
    if (!d || isRectArea(d.area) || d.area.length <= 3) return
    this.update(key, { area: removeVertex(d.area, index) })
    this.set({ activeVertex: null })
  }

  // ---------------------------------------------------------------- polygon tool

  closePoly(): DraftShape | null {
    if (this.state.poly.length < 3) return null
    const pts: Poly = this.state.poly.map(p => [clamp01(p[0]), clamp01(p[1])] as [number, number])
    if (areaSize(pts) < 1e-6) { this.set({ poly: [] }); return null }
    return this.addDraft(this.state.newType, pts)
  }

  undoPoint(): void {
    if (this.state.poly.length) this.set({ poly: this.state.poly.slice(0, -1) })
  }

  /** abort the shape being drawn (Escape) */
  cancel(): void {
    this.drag = null
    this.set({ poly: [], rect: null })
  }

  // ---------------------------------------------------------------- pointer input (screen px)

  /** returns true if the event was consumed */
  pointerDown(x: number, y: number, env: EditorEnv): boolean {
    if (!this.state.capture) return false
    const f = env.toFrame(x, y)
    if (!f) return false
    const p: Pt = [clamp01(f[0]), clamp01(f[1])]
    const now = env.now()
    const tap = this.lastTap
    const isDouble = !!tap && now - tap.t < DOUBLE_TAP_MS && Math.hypot(tap.x - x, tap.y - y) < env.hitRadius
    this.lastTap = { t: now, x, y }

    // handles of the selected draft win in every tool
    const sel = this.selectedDraft
    if (sel) {
      const hs = handlesOf(sel.area)
      const i = nearestWithin(hs.map(h => env.toScreen(h.pt[0], h.pt[1])), x, y, env.hitRadius)
      if (i >= 0 && this.state.tool !== 'poly') {
        const h = hs[i]!
        if (h.kind === 'mid' && !isRectArea(sel.area)) {
          const r = insertVertex(sel.area, h.index, p)
          this.update(sel.key, { area: r.poly })
          this.drag = { kind: 'handle', key: sel.key, handle: { kind: 'vertex', index: r.index } }
          this.set({ activeVertex: r.index })
        } else {
          this.drag = { kind: 'handle', key: sel.key, handle: { kind: h.kind, index: h.index } }
          this.set({ activeVertex: h.kind === 'vertex' ? h.index : null })
        }
        return true
      }
    }

    if (this.state.tool === 'rect') {
      this.drag = { kind: 'rect' }
      this.set({ rect: { a: p, b: p }, hover: p })
      return true
    }

    if (this.state.tool === 'poly') {
      const pts = this.state.poly
      if (pts.length >= 3) {
        const first = env.toScreen(pts[0]![0], pts[0]![1])
        if (Math.hypot(first[0] - x, first[1] - y) <= env.hitRadius) { this.closePoly(); this.lastTap = null; return true }
        if (isDouble) {
          // the first tap of the double-tap already added a point here
          this.closePoly()
          this.lastTap = null
          return true
        }
      }
      if (isDouble && pts.length) return true
      this.set({ poly: [...pts, p], hover: p })
      return true
    }

    // select tool: drafts (smallest under the finger), then areas of the resolved view
    const under = this.state.drafts
      .filter(d => pointInArea(d.area, p[0], p[1]))
      .sort((a, b) => areaSize(a.area) - areaSize(b.area))[0]
    if (under) {
      if (under.key !== this.state.selected) this.select(under.key)
      this.drag = { kind: 'move', key: under.key, start: cloneArea(under.area), p0: p, s0: [x, y], moved: false }
      return true
    }
    if (this.state.showExisting) {
      const ex = this.state.existing
        .filter(e => !this.isShadowed(e) && pointInArea(e.area, p[0], p[1]))
        .sort((a, b) => areaSize(a.area) - areaSize(b.area))[0]
      if (ex) {
        const d = this.editExisting(ex)
        this.drag = { kind: 'move', key: d.key, start: cloneArea(d.area), p0: p, s0: [x, y], moved: false }
        return true
      }
    }
    this.select(null)
    return true
  }

  pointerMove(x: number, y: number, env: EditorEnv): void {
    if (!this.state.capture) return
    const f = env.toFrame(x, y)
    if (!f) return
    const p: Pt = [clamp01(f[0]), clamp01(f[1])]
    const d = this.drag
    if (!d) { this.set({ hover: p }); return }
    if (d.kind === 'rect') {
      if (this.state.rect) this.set({ rect: { a: this.state.rect.a, b: p }, hover: p })
      return
    }
    const draft = this.state.drafts.find(x2 => x2.key === d.key)
    if (!draft) { this.drag = null; return }
    if (d.kind === 'handle') {
      this.update(d.key, { area: dragHandle(draft.area, d.handle, p) })
      this.state = { ...this.state, hover: p }
      return
    }
    if (!d.moved && Math.hypot(x - d.s0[0], y - d.s0[1]) < MOVE_THRESHOLD_PX) return
    d.moved = true
    this.update(d.key, { area: moveArea(d.start, p[0] - d.p0[0], p[1] - d.p0[1]) })
  }

  pointerUp(x: number, y: number, env: EditorEnv): void {
    const d = this.drag
    this.drag = null
    if (!d) return
    if (d.kind === 'rect') {
      const r = this.state.rect
      const f = env.toFrame(x, y)
      const b: Pt = f ? [clamp01(f[0]), clamp01(f[1])] : r?.b ?? [0, 0]
      if (!r) return
      const rect = normRect(r.a, b)
      if (rect[2] - rect[0] >= MIN_RECT && rect[3] - rect[1] >= MIN_RECT) this.addDraft(this.state.newType, rect)
      else this.set({ rect: null })
      return
    }
    if (d.kind === 'handle') {
      // normalise a rect dragged inside out
      const draft = this.state.drafts.find(x2 => x2.key === d.key)
      if (draft && isRectArea(draft.area)) this.update(d.key, { area: normRect([draft.area[0], draft.area[1]], [draft.area[2], draft.area[3]]) })
    }
  }

  pointerCancel(): void {
    this.drag = null
    if (this.state.rect) this.set({ rect: null })
  }

  get dragging(): boolean {
    return this.drag !== null
  }

  /** screen-space points of the selected draft's handles (for drawing) */
  handleScreenPoints(env: Pick<EditorEnv, 'toScreen'>): { kind: Handle['kind']; x: number; y: number }[] {
    const sel = this.selectedDraft
    if (!sel) return []
    return handlesOf(sel.area).map(h => {
      const [sx, sy] = env.toScreen(h.pt[0], h.pt[1])
      return { kind: h.kind, x: sx, y: sy }
    })
  }
}
