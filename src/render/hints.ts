/**
 * Interaction markers, drawn as SVG above the canvas (pointer-events none), following the parallax so they stay on
 * their objects. Every marker says what a tap does:
 *  - hotspots: a warm round badge with a glyph: magnifier = look closer, page = read, pointing hand = use;
 *  - exits: a cool round badge with the way you will go: an arrow (forward / left / right), a U-turn (back), stairs
 *    with ↑ / ↓, or a door; a small padlock when the exit is locked;
 *  - turns: a dark pill at the screen edge (centred in the side gutter when the frame has gutters wide enough, as on
 *    phones) with a bold chevron (left / right) or a U-turn arrow at the bottom (turn around). Close-ups have the HUD
 *    返回 button instead, so no back marker is drawn there.
 * The markers are small and see-through at rest (a light tint, a thin outline, the glyph) so the picture stays the
 * picture; they brighten while flashing (arrival, a tap on nothing). A badge never sits on scene text (signs, name
 * cards, notices): it moves to a free point of its own area, or just outside the area's edge (set()'s `clear`).
 * On short viewports (phones in landscape) every marker is drawn smaller (markerScale), never below 24 px across for a
 * badge or 10 px for a caption. Badges stay inside the picture window (the screen minus the gutters).
 * Levels: 'full' (setting on) keeps every marker visible; 'subtle' keeps the navigation markers and shows hotspot
 * badges only during a flash (arrival, or a tap on nothing). Hotspots that need the torch show only while lit.
 * Taps leave a short ripple (tap()).
 */
import type { Area } from '../content/schema'
import { zoneSideWidth } from '../core/zones'
import { frameToScreen, frameWindow, gutterClass, polygonOf, type Fit, type ParallaxMap, type Pt } from './fit'

const NS = 'http://www.w3.org/2000/svg'

export type HintGlyph =
  | 'look' | 'read' | 'use'
  | 'forward' | 'left' | 'right' | 'back' | 'up' | 'down' | 'door'
  | 'turnLeft' | 'turnRight' | 'turnBack'

export interface HintArea {
  area: Area
  kind: 'hotspot' | 'exit' | 'turn'
  /** what the marker shows (default: use / forward / from the turn zone) */
  glyph?: HintGlyph
  /** exit: tapping only rattles it (locked actions) */
  locked?: boolean
  /** hotspot: only interactable inside the torch beam */
  needsLight?: boolean
}

export type HintLevel = 'full' | 'subtle'

interface Item {
  h: HintArea
  glyph: HintGlyph
  poly: Pt[]
  /** frame-area size: the smaller area wins the tap */
  size: number
  g: SVGGElement
  /** frame point the marker stands on (for the lit test) */
  at: Pt | null
  /** where the badge is drawn (screen px, layer coordinates) and its scale; null for turns */
  pos: Pt | null
  k: number
  last: string
  shown: number
}

/** 24-unit icon paths, centred on (12, 12) */
const ICON: Record<HintGlyph, string> = {
  look: 'M15.6 15.6 19.5 19.5M16.8 10.4a6.4 6.4 0 1 1-12.8 0 6.4 6.4 0 0 1 12.8 0Z',
  read: 'M7 4.5h10a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM9 9h6M9 12h6M9 15h4',
  use: 'M9.5 12.5V5.5a1.5 1.5 0 0 1 3 0v5M12.5 10.5V9a1.5 1.5 0 0 1 3 0v2M15.5 11a1.5 1.5 0 0 1 3 0v3c0 3.3-2.5 6-5.6 6h-1c-1.8 0-3.3-.9-4.3-2.3l-2.2-3.2a1.4 1.4 0 0 1 2.2-1.7l1.4 1.7',
  forward: 'M12 19V6M6.5 11.5 12 6l5.5 5.5',
  left: 'M18 18 7 7M7 14V7h7',
  right: 'M6 18 17 7M10 7h7v7',
  back: 'M15.5 19v-7.5a3.5 3.5 0 0 0-7 0V14M5.5 11l3 3 3-3',
  up: 'M12 14.5V4.5M7.5 9 12 4.5 16.5 9M4.5 19.5h4v-2.5h7v2.5h4',
  down: 'M12 4.5v10M7.5 10 12 14.5 16.5 10M4.5 19.5h4v-2.5h7v2.5h4',
  door: 'M7 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M5 20h14M14.2 12.2v.6',
  turnLeft: 'M14.5 5 7.5 12l7 7',
  turnRight: 'M9.5 5l7 7-7 7',
  turnBack: 'M17 19v-8a5 5 0 0 0-10 0v2.5M3.8 10.2 7 13.4l3.2-3.2',
}
const LOCK = 'M-3.2 0h6.4v4.6h-6.4ZM-2 0v-1.6a2 2 0 0 1 4 0V0'

/** a two-character caption under each exit badge, and in the turn-around pill: the plainest way to say where a tap
 * takes you */
const CAPTION: Partial<Record<HintGlyph, string>> = {
  forward: '前进', left: '左边', right: '右边', back: '往回走', up: '上楼', down: '下楼', door: '开门', turnBack: '转身',
}

/** badge radii (exit / hotspot), side pill and back pill sizes at scale 1, px */
export const R_EXIT = 15
export const R_HOTSPOT = 13
const PILL_SIDE: Pt = [38, 64]
const PILL_BACK: Pt = [92, 36]
/** an exit caption's baseline below the badge centre, beyond the radius, px at scale 1 */
export const CAP_DY = 13
/** the smallest a badge may be drawn (px across) */
export const MIN_BADGE = 24

/**
 * Marker scale for a viewport `h` px tall: 1 from 560 px up (iPad, desktop), down to 0.86 on phones in landscape
 * (captions 11.5 px → 9.9 px; badges are held at MIN_BADGE across, see badgeScale).
 */
export function markerScale(h: number): number {
  if (!(h > 0) || h >= 560) return 1
  return Math.max(0.86, h / 560)
}

/** a badge's own scale: the marker scale, but never under MIN_BADGE px across */
export function badgeScale(kind: 'hotspot' | 'exit', s: number): number {
  const r = kind === 'exit' ? R_EXIT : R_HOTSPOT
  return Math.min(1, Math.max(s, MIN_BADGE / (2 * r)))
}

/** where the markers may go on this screen */
export interface MarkerGeo {
  /** the picture window [x0, y0, x1, y1] (CSS px) */
  win: [number, number, number, number]
  /** marker scale (markerScale) */
  s: number
  /** side turn pills' x (left, right) */
  pillX: [number, number]
  /** the side pills sit in the gutters (not over the picture) */
  pillsInGutter: boolean
  /** both gutters are 'wide' (≥ 64 px, html[data-gutter=wide]): the HUD lives in them, not over the picture's corners */
  hudInGutters: boolean
  /** screen size, CSS px */
  w: number
  h: number
  /** a back (turn around) pill is drawn at the bottom centre */
  back: boolean
}

/**
 * Marker geometry for a fit: a side pill is centred in its gutter when the gutter holds it (with 4 px either side; the
 * part of the gutter under a safe-area inset, e.g. the notch, is skipped when there is room), else it stands 30 px
 * from the screen edge as on a gutter-free screen. `safe` = safe-area insets [left, right], px.
 */
export function markerGeo(fit: Fit, safe: [number, number] = [0, 0], back = false): MarkerGeo {
  const win = frameWindow(fit)
  const s = markerScale(fit.h)
  const pw = PILL_SIDE[0] * s
  const gl = win[0]
  const gr = fit.w - win[2]
  const need = pw + 8
  const inL = gl >= need
  const inR = gr >= need
  const left = inL ? (Math.max(0, Math.min(safe[0], gl - need)) + gl) / 2 : 30 * s
  const right = inR ? fit.w - (Math.max(0, Math.min(safe[1], gr - need)) + gr) / 2 : fit.w - 30 * s
  return { win, s, pillX: [left, right], pillsInGutter: inL && inR, hudInGutters: gutterClass(fit) === 'wide', w: fit.w, h: fit.h, back }
}

export class HintsLayer {
  private svg: SVGSVGElement
  private g: SVGGElement
  private fx: SVGGElement
  private items: Item[] = []
  private on = false
  private level: HintLevel = 'full'
  private opacity = -1
  private flashUntil = 0
  private lastFit: Fit | null = null
  private scale = 1
  /** frame polygons a badge must not sit on (scene text) */
  private clear: Pt[][] = []
  /** reads env(safe-area-inset-left / -right) */
  private safeProbe: HTMLDivElement | null = null

  constructor(parent: HTMLElement) {
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.setAttribute('class', 'r7-hints')
    this.svg.setAttribute('aria-hidden', 'true')
    this.g = document.createElementNS(NS, 'g')
    this.fx = document.createElementNS(NS, 'g')
    this.svg.append(this.g, this.fx)
    this.svg.style.display = 'none'
    parent.appendChild(this.svg)
    try {
      const d = document.createElement('div')
      d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
        + 'padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)'
      parent.appendChild(d)
      this.safeProbe = d
    } catch { /* no DOM */ }
  }

  private safeInsets(): [number, number] {
    const d = this.safeProbe
    if (!d) return [0, 0]
    try {
      const cs = getComputedStyle(d)
      return [parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingRight) || 0]
    } catch {
      return [0, 0]
    }
  }

  setLevel(level: HintLevel): void {
    this.level = level === 'subtle' ? 'subtle' : 'full'
    this.svg.dataset.level = this.level
  }

  /** `clear`: frame areas no badge may cover (the view's scene text: signs, name cards, notices) */
  set(on: boolean, areas: HintArea[], clear: Area[] = []): void {
    this.on = on
    this.g.textContent = ''
    this.items = []
    this.clear = on && Array.isArray(clear)
      ? clear.filter(a => Array.isArray(a) && a.length >= 3).map(a => polygonOf(a as number[] | [number, number][]))
      : []
    if (on) {
      for (const h of areas) {
        if (!h || !Array.isArray(h.area) || h.area.length < 3) continue
        const poly = polygonOf(h.area as number[] | [number, number][])
        const glyph = h.glyph ?? (h.kind === 'hotspot' ? 'use' : h.kind === 'exit' ? 'forward' : turnGlyph(poly))
        const g = buildMarker(h, glyph)
        this.g.appendChild(g)
        this.items.push({ h, glyph, poly, size: polyArea(poly), g, at: null, pos: null, k: 1, last: '', shown: -1 })
      }
    }
    this.lastFit = null
    this.svg.style.display = on && this.items.length ? '' : 'none'
  }

  /** brighten every marker for `ms` (arrival, or a tap that hit nothing) */
  flash(ms: number): void {
    this.flashUntil = Math.max(this.flashUntil, performance.now() + Math.max(0, ms))
    this.svg.classList.add('r7-flash')
  }

  /** a short ripple where the finger landed; a miss also flashes the markers */
  tap(x: number, y: number, hit: boolean): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const c = document.createElementNS(NS, 'circle')
    c.setAttribute('cx', x.toFixed(1))
    c.setAttribute('cy', y.toFixed(1))
    c.setAttribute('r', (22 * this.scale).toFixed(1))
    c.setAttribute('class', `r7-ripple${hit ? ' hit' : ''}`)
    this.fx.appendChild(c)
    this.svg.style.display = ''
    setTimeout(() => { c.remove(); if (!this.on || !this.items.length) this.svg.style.display = this.fx.childNodes.length ? '' : 'none' }, 520)
    if (!hit) this.flash(2400)
  }

  update(fit: Fit, map: ParallaxMap, visible: number, isLit?: (fx: number, fy: number) => boolean): void {
    if (!this.on || !this.items.length) return
    const o = Math.round(visible * 100) / 100
    if (o !== this.opacity) {
      this.opacity = o
      this.svg.style.opacity = String(o)
    }
    if (o <= 0) return
    const now = performance.now()
    const flashing = now < this.flashUntil
    if (!flashing && this.svg.classList.contains('r7-flash')) this.svg.classList.remove('r7-flash')
    const proj = this.items.map(it => it.poly.map(p => frameToScreen(fit, map, p[0], p[1])))
    const fitKey = `${fit.w}x${fit.h}`
    let changed = this.lastFit === null || `${this.lastFit.w}x${this.lastFit.h}` !== fitKey
    this.items.forEach((it, i) => {
      const key = proj[i]!.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
      if (key !== it.last) { it.last = key; changed = true }
    })
    if (changed) {
      this.lastFit = fit
      const geo = markerGeo(fit, this.safeInsets(), this.items.some(it => it.glyph === 'turnBack'))
      const clearProj = this.clear.map(poly => poly.map(p => frameToScreen(fit, map, p[0], p[1])))
      this.scale = geo.s
      this.items.forEach((it, i) => {
        // areas that win a tap over this marker's point: hotspots beat exits and turns, exits beat turns, the
        // smaller area wins among its kind
        const blockers: Pt[][] = []
        this.items.forEach((o2, j) => {
          if (j === i || o2.h.kind === 'turn') return
          if (it.h.kind === 'turn') { blockers.push(proj[j]!); return }
          if (o2.h.kind === 'hotspot' && it.h.kind === 'exit') { blockers.push(proj[j]!); return }
          if (o2.h.kind === it.h.kind && o2.size < it.size) blockers.push(proj[j]!)
        })
        const p = markerSpot(it, proj[i]!, fit, map, blockers, geo, clearProj)
        const k = it.h.kind === 'turn' ? geo.s : badgeScale(it.h.kind, geo.s)
        it.g.setAttribute('transform', `translate(${p[0].toFixed(1)},${p[1].toFixed(1)})${k !== 1 ? ` scale(${+k.toFixed(3)})` : ''}`)
        // the lit test reads the object: the badge's own point, or the area's centre when the badge stands beside it
        it.at = it.h.kind === 'turn' ? null
          : inPoly(proj[i]!, p[0], p[1]) ? screenToFrameApprox(fit, map, it.poly, p) : centroid(it.poly)
        it.pos = it.h.kind === 'turn' ? null : p
        it.k = k
      })
    }
    // visibility per marker: subtle mode hides hotspot badges unless flashing; torch-only hotspots need the beam
    for (const it of this.items) {
      let show = 1
      if (it.h.kind === 'hotspot' && this.level === 'subtle' && !flashing) show = 0
      if (it.h.needsLight && it.at && isLit && !isLit(it.at[0], it.at[1])) show = 0
      if (show !== it.shown) {
        it.shown = show
        it.g.classList.toggle('off', show === 0)
      }
    }
  }

  /**
   * The area of the badge under a layer point (a badge can stand just outside its own area, off a sign): the nearest
   * visible hotspot or exit badge within its ring, else null. The area is the one given to set() (same object).
   */
  hitBadge(x: number, y: number): Area | null {
    if (!this.on || this.opacity <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null
    let best: Item | null = null
    let bd = Infinity
    for (const it of this.items) {
      if (!it.pos || it.shown === 0 || it.h.kind === 'turn') continue
      const r = ((it.h.kind === 'exit' ? R_EXIT : R_HOTSPOT) + 7) * it.k
      const d = Math.hypot(x - it.pos[0], y - it.pos[1])
      if (d <= r && d < bd) { best = it; bd = d }
    }
    return best ? best.h.area : null
  }

  dispose(): void {
    this.svg.remove()
    this.safeProbe?.remove()
  }
}

function turnGlyph(poly: Pt[]): HintGlyph {
  let fx = 0
  let fy = 0
  for (const p of poly) { fx += p[0]; fy += p[1] }
  fx /= poly.length
  fy /= poly.length
  return fy > 0.75 && fx > 0.2 && fx < 0.8 ? 'turnBack' : fx < 0.5 ? 'turnLeft' : 'turnRight'
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}

function buildMarker(h: HintArea, glyph: HintGlyph): SVGGElement {
  const g = el('g', { class: `r7-mk r7-mk-${h.kind}${h.locked ? ' locked' : ''}` })
  const inner = el('g', { class: 'r7-mk-in' })
  g.appendChild(inner)
  if (h.kind === 'turn') {
    const back = glyph === 'turnBack'
    // pill: tall at the side edges, wide at the bottom (icon + 转身)
    const [w, hh] = back ? PILL_BACK : PILL_SIDE
    inner.appendChild(el('rect', { class: 'r7-pill', x: String(-w / 2), y: String(-hh / 2), width: String(w), height: String(hh), rx: String(Math.min(w, hh) / 2) }))
    if (back) {
      inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: 'translate(-22,0) scale(0.78) translate(-12,-12)' }))
      const t = el('text', { class: 'r7-cap r7-cap-in', x: '10', y: '0.5', 'dominant-baseline': 'middle', 'text-anchor': 'middle' })
      t.textContent = CAPTION.turnBack!
      inner.appendChild(t)
    } else {
      inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: 'scale(0.95) translate(-12,-12)' }))
    }
    return g
  }
  const r = h.kind === 'exit' ? R_EXIT : R_HOTSPOT
  inner.appendChild(el('circle', { class: 'r7-ring', r: String(r + 5) }))
  inner.appendChild(el('circle', { class: 'r7-badge', r: String(r) }))
  inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: `scale(${h.kind === 'exit' ? 0.74 : 0.7}) translate(-12,-12)` }))
  if (h.locked) {
    const lk = el('g', { class: 'r7-lock', transform: `translate(${r * 0.78},${r * 0.66}) scale(0.8)` })
    lk.appendChild(el('circle', { r: '7.5' }))
    lk.appendChild(el('path', { d: LOCK }))
    inner.appendChild(lk)
  }
  const cap = h.kind === 'exit' ? (h.locked ? '锁着' : CAPTION[glyph]) : undefined
  if (cap) {
    const t = el('text', { class: 'r7-cap', x: '0', y: String(r + CAP_DY), 'text-anchor': 'middle' })
    t.textContent = cap
    inner.appendChild(t)
  }
  return g
}

/** where a marker stands: turns at their screen zone (side edges or gutters at mid height, the bottom centre);
 * hotspots and exits at the area's centre, or the nearest point of their own area that no winning area covers; off
 * any scene text (`clear`, screen polygons) */
function markerSpot(it: Item, pts: Pt[], fit: Fit, map: ParallaxMap, blockers: Pt[][], geo: MarkerGeo, clear: Pt[][] = []): Pt {
  const s = geo.s
  if (it.h.kind === 'turn') {
    if (it.glyph === 'turnBack') return [fit.w / 2, fit.h - 34 * s]
    return it.glyph === 'turnLeft' ? [geo.pillX[0], fit.h * 0.5] : [geo.pillX[1], fit.h * 0.5]
  }
  let cx = 0
  let cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= pts.length
  cy /= pts.length
  let c: Pt = [cx, cy]
  const covered = (q: Pt) => blockers.some(b => inPoly(b, q[0], q[1]))
  if (covered(c) || !inPoly(pts, c[0], c[1])) {
    const cands = gridIn(it.poly).map(p => frameToScreen(fit, map, p[0], p[1]))
    c = chevronSpot(c, cands, blockers, [16 * s, 16 * s])
  }
  const kind = it.h.kind === 'exit' ? 'exit' : 'hotspot'
  if (clear.length) c = offText(c, kind, it, pts, fit, map, blockers, geo, clear)
  if (kind === 'hotspot' && inPoly(pts, c[0], c[1])) c = besideSmall(c, pts, blockers, geo, clear)
  if (s >= 1) return clampBadge(c, kind, geo)
  // short viewports: the badge may go down to the screen's bottom edge (floor objects: slippers, a doorsill) except
  // over the back pill, where it moves to another free point of its own area beside the pill
  const p = clampLow(c, kind, geo)
  if (!underBackPill(p, kind, geo)) return p
  const best = gridIn(it.poly).map(q => clampLow(frameToScreen(fit, map, q[0], q[1]), kind, geo))
    .filter(q => !underBackPill(q, kind, geo) && !covered(q))
    .sort((a, b) => Math.hypot(a[0] - c[0], a[1] - c[1]) - Math.hypot(b[0] - c[0], b[1] - c[1]))[0]
  return best ?? clampBadge(c, kind, geo)
}

/** the points a badge at c (and an exit's caption under it) covers, screen px */
export function badgeFootprint(c: Pt, kind: 'hotspot' | 'exit', k: number): Pt[] {
  const r = ((kind === 'exit' ? R_EXIT : R_HOTSPOT) + 2) * k
  const out: Pt[] = [c]
  for (let a = 0; a < 8; a++) out.push([c[0] + r * Math.cos((a * Math.PI) / 4), c[1] + r * Math.sin((a * Math.PI) / 4)])
  if (kind === 'exit') {
    const y = c[1] + (R_EXIT + CAP_DY - 4) * k
    out.push([c[0], y], [c[0] - 13 * k, y], [c[0] + 13 * k, y])
  }
  return out
}

/** a badge at c would cover part of one of the `clear` polygons (screen px) */
export function coversText(c: Pt, kind: 'hotspot' | 'exit', k: number, clear: Pt[][]): boolean {
  if (!clear.length) return false
  const foot = badgeFootprint(c, kind, k)
  const r = ((kind === 'exit' ? R_EXIT : R_HOTSPOT) + 2) * k
  return clear.some(poly => foot.some(q => inPoly(poly, q[0], q[1]))
    || poly.some(v => Math.hypot(v[0] - c[0], v[1] - c[1]) < r))
}

/**
 * Move a badge off scene text: the nearest free point of its own area (no text, no winning area); else the nearest
 * point just outside the area's box (a pin on its edge, on the side closest to its centre) that covers no text and no
 * other marker's area; else where it was.
 */
function offText(c: Pt, kind: 'hotspot' | 'exit', it: Item, pts: Pt[], fit: Fit, map: ParallaxMap, blockers: Pt[][],
  geo: MarkerGeo, clear: Pt[][]): Pt {
  const k = badgeScale(kind, geo.s)
  if (!coversText(c, kind, k, clear)) return c
  const covered = (q: Pt) => blockers.some(b => inPoly(b, q[0], q[1]))
  const [x0, y0, x1, y1] = geo.win
  const onPic = (q: Pt) => q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1
  const near = (a: Pt[]) => a.sort((p, q) => Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q[0] - c[0], q[1] - c[1]))[0]
  const inner = gridIn(it.poly).map(q => frameToScreen(fit, map, q[0], q[1]))
    .filter(q => !covered(q) && !coversText(q, kind, k, clear))
  const a = near(inner)
  if (a) return a
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  const r = ((kind === 'exit' ? R_EXIT : R_HOTSPOT) + 3) * k
  const bx0 = Math.min(...xs) - r * 0.35
  const bx1 = Math.max(...xs) + r * 0.35
  const by0 = Math.min(...ys) - r * 0.35
  const by1 = Math.max(...ys) + r * 0.35
  const ring: Pt[] = []
  for (let i = 0; i <= 6; i++) {
    const t = i / 6
    ring.push([bx0 + (bx1 - bx0) * t, by0], [bx0 + (bx1 - bx0) * t, by1], [bx0, by0 + (by1 - by0) * t], [bx1, by0 + (by1 - by0) * t])
  }
  const outer = ring.filter(q => onPic(q) && !covered(q) && !coversText(q, kind, k, clear))
  return near(outer) ?? c
}

/**
 * A hotspot on a small object (a sign, a label, a speaker, a mug): the badge would hide most of it, so it stands just
 * beside the object instead (below, above, right, left: the first spot on the picture that covers no other area and no
 * text). Objects big enough to show around the badge keep it at their centre.
 */
export function besideSmall(c: Pt, pts: Pt[], blockers: Pt[][], geo: MarkerGeo, clear: Pt[][] = []): Pt {
  const k = badgeScale('hotspot', geo.s)
  const r = (R_HOTSPOT + 2) * k
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  const bx0 = Math.min(...xs)
  const bx1 = Math.max(...xs)
  const by0 = Math.min(...ys)
  const by1 = Math.max(...ys)
  if (bx1 - bx0 >= 4.4 * r && by1 - by0 >= 3.2 * r) return c
  const gap = r + 3 * k
  const mx = (bx0 + bx1) / 2
  const my = (by0 + by1) / 2
  const [x0, y0, x1, y1] = geo.win
  const top = y0 + (geo.hudInGutters ? r + 8 * k : 56 * geo.s)
  const bot = y1 - (geo.s >= 1 ? 100 * geo.s : r + 4 * k)
  const ok = (q: Pt) => q[0] - r > x0 && q[0] + r < x1 && q[1] >= top && q[1] <= bot
    && !badgeFootprint(q, 'hotspot', k).some(f => blockers.some(b => inPoly(b, f[0], f[1])))
    && !coversText(q, 'hotspot', k, clear) && !underBackPill(q, 'hotspot', geo)
  const cands: Pt[] = [[mx, by1 + gap], [mx, by0 - gap], [bx1 + gap, my], [bx0 - gap, my]]
  return cands.find(ok) ?? c
}

/** short viewports: inside the picture window as clampBadge, from the top HUD margin (none when the HUD has the
 * gutters) down to where the badge (and an exit's caption) still fits on screen */
export function clampLow(p: Pt, kind: 'hotspot' | 'exit', geo: MarkerGeo): Pt {
  const [x, y] = clampBadge(p, kind, geo)
  const [, y0, , y1] = geo.win
  const k = badgeScale(kind, geo.s)
  const r = (kind === 'exit' ? R_EXIT : R_HOTSPOT) * k
  const top = geo.hudInGutters ? y0 + r + 8 * k : y0 + 56 * geo.s
  const bot = y1 - (kind === 'exit' ? (R_EXIT + CAP_DY + 6) * k : r + 4 * k)
  return [x, top <= bot ? Math.min(bot, Math.max(top, p[1])) : y]
}

/** a badge (with its ring and an exit's caption) at p would touch the back pill */
export function underBackPill(p: Pt, kind: 'hotspot' | 'exit', geo: MarkerGeo): boolean {
  if (!geo.back) return false
  const s = geo.s
  const k = badgeScale(kind, s)
  const ring = ((kind === 'exit' ? R_EXIT : R_HOTSPOT) + 5) * k
  // an exit's caption: baseline r + CAP_DY below the centre, plus its descent
  const cap = kind === 'exit' ? (R_EXIT + CAP_DY + 4) * k : 0
  const pillTop = geo.h - 34 * s - (PILL_BACK[1] / 2) * s
  return Math.abs(p[0] - geo.w / 2) < (PILL_BACK[0] / 2) * s + ring + 4 && p[1] + Math.max(ring, cap) > pillTop - 4
}

/**
 * Keep a badge inside the picture window: clear of its side edges by the badge's ring (and, when the side pills
 * stand at the screen edge, by 74 px × scale from the screen edge, clear of them), 56 px × scale below the top and
 * 100 px × scale above the bottom (the back pill and the exit caption).
 */
export function clampBadge(p: Pt, kind: 'hotspot' | 'exit', geo: MarkerGeo): Pt {
  const [x0, y0, x1, y1] = geo.win
  const s = geo.s
  const k = badgeScale(kind, s)
  const ring = ((kind === 'exit' ? R_EXIT : R_HOTSPOT) + 10) * k
  const lo = geo.pillsInGutter ? x0 + ring : Math.max(x0 + ring, 74 * s)
  const hi = geo.pillsInGutter ? x1 - ring : Math.min(x1 - ring, geo.pillX[1] - 44 * s)
  const xs = lo <= hi ? Math.min(hi, Math.max(lo, p[0])) : (x0 + x1) / 2
  const top = y0 + 56 * s
  const bot = y1 - 100 * s
  const ys = top <= bot ? Math.min(bot, Math.max(top, p[1])) : (y0 + y1) / 2
  return [xs, ys]
}

/** the frame point under a screen point, interpolated from the area's own projection (cheap, parallax-aware enough
 * for the lit test) */
function screenToFrameApprox(fit: Fit, map: ParallaxMap, poly: Pt[], p: Pt): Pt {
  const a = frameToScreen(fit, map, 0, 0)
  const b = frameToScreen(fit, map, 1, 1)
  const fx = (p[0] - a[0]) / ((b[0] - a[0]) || 1)
  const fy = (p[1] - a[1]) / ((b[1] - a[1]) || 1)
  if (Number.isFinite(fx) && Number.isFinite(fy)) return [fx, fy]
  let x = 0
  let y = 0
  for (const q of poly) { x += q[0]; y += q[1] }
  return [x / poly.length, y / poly.length]
}

/** candidate points inside a frame area: a 9×3 grid over its bounds (9 along the longer side), kept when inside */
export function gridIn(poly: Pt[]): Pt[] {
  if (poly.length < 3) return []
  const xs = poly.map(p => p[0])
  const ys = poly.map(p => p[1])
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  const wide = x1 - x0 >= (y1 - y0) / 0.75
  const nx = wide ? 9 : 3
  const ny = wide ? 3 : 9
  const out: Pt[] = []
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p: Pt = [x0 + ((i + 0.5) / nx) * (x1 - x0), y0 + ((j + 0.5) / ny) * (y1 - y0)]
      if (inPoly(poly, p[0], p[1])) out.push(p)
    }
  }
  return out
}

/** candidate points in a turn's screen zone (left / right: the side zone of zones.ts, i.e. the gutter + 12 % of the
 * picture, the side 12 % without gutters; back: the bottom 10 %), as a 9×3 grid along the zone; the back row stays
 * clear of the corner HUD buttons */
export function zoneGrid(dir: 'left' | 'right' | 'up' | 'down', fit: Fit): Pt[] {
  const out: Pt[] = []
  const { w, h } = fit
  const zw = zoneSideWidth(w, h)
  for (let a = 0; a < 9; a++) {
    for (let b = 0; b < 3; b++) {
      const t = (a + 0.5) / 9
      const u = (b + 0.5) / 3
      if (dir === 'down') out.push([w * (0.15 + 0.7 * t), h * (0.9 + 0.1 * u)])
      else if (dir === 'left') out.push([zw * u, h * (0.15 + 0.7 * t)])
      else if (dir === 'right') out.push([w - zw * u, h * (0.15 + 0.7 * t)])
    }
  }
  return out
}

/** where to draw a marker: the centre when no blocker covers it, otherwise the nearest candidate whose point (and,
 * preferably, whose box of half-size `half`) no blocker covers; the centre when every candidate is covered */
export function chevronSpot(centre: Pt, cands: Pt[], blockers: Pt[][], half: [number, number] = [0, 0]): Pt {
  const covered = (x: number, y: number) => blockers.some(b => inPoly(b, x, y))
  if (!covered(centre[0], centre[1])) return centre
  const [hx, hy] = half
  const boxFree = (p: Pt) => !covered(p[0] - hx, p[1] - hy) && !covered(p[0] + hx, p[1] - hy) && !covered(p[0] - hx, p[1] + hy) && !covered(p[0] + hx, p[1] + hy)
  const free = cands.filter(p => !covered(p[0], p[1]))
    .map(p => ({ p, d: Math.hypot(p[0] - centre[0], p[1] - centre[1]), box: boxFree(p) }))
    .sort((a, b) => (a.box === b.box ? a.d - b.d : a.box ? -1 : 1))
  return free[0]?.p ?? centre
}

function inPoly(pts: Pt[], x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!
    const [xj, yj] = pts[j]!
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside
  }
  return inside
}

function centroid(pts: Pt[]): Pt {
  let x = 0
  let y = 0
  for (const p of pts) { x += p[0]; y += p[1] }
  return [x / pts.length, y / pts.length]
}

function polyArea(pts: Pt[]): number {
  let a = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]![0] + pts[i]![0]) * (pts[j]![1] - pts[i]![1])
  return Math.abs(a / 2)
}
