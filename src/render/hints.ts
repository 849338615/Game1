/**
 * Interaction markers, drawn as SVG above the canvas (pointer-events none), following the parallax so they stay on
 * their objects. Every marker says what a tap does:
 *  - hotspots: a warm round badge with a glyph: magnifier = look closer, page = read, pointing hand = use;
 *  - exits: a cool round badge with the way you will go: an arrow (forward / left / right), a U-turn (back), stairs
 *    with ↑ / ↓, or a door; a small padlock when the exit is locked;
 *  - turns: a dark pill at the screen edge with a bold chevron (left / right) or a U-turn arrow at the bottom (turn
 *    around). Close-ups have the HUD 返回 button instead, so no back marker is drawn there.
 * Levels: 'full' (setting on) keeps every marker visible; 'subtle' keeps the navigation markers and shows hotspot
 * badges only during a flash (arrival, or a tap on nothing). Hotspots that need the torch show only while lit.
 * Taps leave a short ripple (tap()).
 */
import type { Area } from '../content/schema'
import { frameToScreen, polygonOf, type Fit, type ParallaxMap, type Pt } from './fit'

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

  constructor(parent: HTMLElement) {
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.setAttribute('class', 'r7-hints')
    this.svg.setAttribute('aria-hidden', 'true')
    this.g = document.createElementNS(NS, 'g')
    this.fx = document.createElementNS(NS, 'g')
    this.svg.append(this.g, this.fx)
    this.svg.style.display = 'none'
    parent.appendChild(this.svg)
  }

  setLevel(level: HintLevel): void {
    this.level = level === 'subtle' ? 'subtle' : 'full'
    this.svg.dataset.level = this.level
  }

  set(on: boolean, areas: HintArea[]): void {
    this.on = on
    this.g.textContent = ''
    this.items = []
    if (on) {
      for (const h of areas) {
        if (!h || !Array.isArray(h.area) || h.area.length < 3) continue
        const poly = polygonOf(h.area as number[] | [number, number][])
        const glyph = h.glyph ?? (h.kind === 'hotspot' ? 'use' : h.kind === 'exit' ? 'forward' : turnGlyph(poly))
        const g = buildMarker(h, glyph)
        this.g.appendChild(g)
        this.items.push({ h, glyph, poly, size: polyArea(poly), g, at: null, last: '', shown: -1 })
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
    c.setAttribute('r', '22')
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
        const p = markerSpot(it, proj[i]!, fit, map, blockers)
        it.g.setAttribute('transform', `translate(${p[0].toFixed(1)},${p[1].toFixed(1)})`)
        it.at = it.h.kind === 'turn' ? null : screenToFrameApprox(fit, map, it.poly, p)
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

  dispose(): void { this.svg.remove() }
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
    const w = back ? 108 : 46
    const hh = back ? 44 : 76
    inner.appendChild(el('rect', { class: 'r7-pill', x: String(-w / 2), y: String(-hh / 2), width: String(w), height: String(hh), rx: String(Math.min(w, hh) / 2) }))
    if (back) {
      inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: 'translate(-26,0) scale(0.95) translate(-12,-12)' }))
      const t = el('text', { class: 'r7-cap r7-cap-in', x: '12', y: '0.5', 'dominant-baseline': 'middle', 'text-anchor': 'middle' })
      t.textContent = CAPTION.turnBack!
      inner.appendChild(t)
    } else {
      inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: 'scale(1.15) translate(-12,-12)' }))
    }
    return g
  }
  const r = h.kind === 'exit' ? 20 : 18
  inner.appendChild(el('circle', { class: 'r7-ring', r: String(r + 6) }))
  inner.appendChild(el('circle', { class: 'r7-badge', r: String(r) }))
  inner.appendChild(el('path', { class: 'r7-glyph', d: ICON[glyph], transform: 'scale(0.95) translate(-12,-12)' }))
  if (h.locked) {
    const lk = el('g', { class: 'r7-lock', transform: `translate(${r * 0.72},${r * 0.62})` })
    lk.appendChild(el('circle', { r: '7.5' }))
    lk.appendChild(el('path', { d: LOCK }))
    inner.appendChild(lk)
  }
  const cap = h.kind === 'exit' ? (h.locked ? '锁着' : CAPTION[glyph]) : undefined
  if (cap) {
    const t = el('text', { class: 'r7-cap', x: '0', y: String(r + 16), 'text-anchor': 'middle' })
    t.textContent = cap
    inner.appendChild(t)
  }
  return g
}

/** where a marker stands: turns at their screen zone (side edges at mid height, the bottom centre); hotspots and
 * exits at the area's centre, or the nearest point of their own area that no winning area covers */
function markerSpot(it: Item, pts: Pt[], fit: Fit, map: ParallaxMap, blockers: Pt[][]): Pt {
  if (it.h.kind === 'turn') {
    if (it.glyph === 'turnBack') return [fit.w / 2, fit.h - 34]
    return it.glyph === 'turnLeft' ? [30, fit.h * 0.5] : [fit.w - 30, fit.h * 0.5]
  }
  let cx = 0
  let cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= pts.length
  cy /= pts.length
  // keep badges inside the screen, clear of the edge turn pills
  const clamp = (p: Pt): Pt => [Math.min(fit.w - 74, Math.max(74, p[0])), Math.min(fit.h - 100, Math.max(56, p[1]))]
  let c: Pt = [cx, cy]
  if (blockers.some(b => inPoly(b, c[0], c[1])) || !inPoly(pts, c[0], c[1])) {
    const cands = gridIn(it.poly).map(p => frameToScreen(fit, map, p[0], p[1]))
    c = chevronSpot(c, cands, blockers, [16, 16])
  }
  return clamp(c)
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

/** candidate points in a turn's screen zone (left / right: the side 12 %, back: the bottom 10 %), as a 9×3 grid along
 * the zone; the back row stays clear of the corner HUD buttons */
export function zoneGrid(dir: 'left' | 'right' | 'up' | 'down', fit: Fit): Pt[] {
  const out: Pt[] = []
  const { w, h } = fit
  for (let a = 0; a < 9; a++) {
    for (let b = 0; b < 3; b++) {
      const t = (a + 0.5) / 9
      const u = (b + 0.5) / 3
      if (dir === 'down') out.push([w * (0.15 + 0.7 * t), h * (0.9 + 0.1 * u)])
      else if (dir === 'left') out.push([w * 0.12 * u, h * (0.15 + 0.7 * t)])
      else if (dir === 'right') out.push([w * (1 - 0.12 * u), h * (0.15 + 0.7 * t)])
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

function polyArea(pts: Pt[]): number {
  let a = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]![0] + pts[i]![0]) * (pts[j]![1] - pts[i]![1])
  return Math.abs(a / 2)
}
