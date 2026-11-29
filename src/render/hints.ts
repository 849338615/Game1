/**
 * Hint mode: faint outlines of hotspots / exits and edge turn arrows, drawn as SVG above the canvas
 * (pointer-events none), following the parallax so outlines stay on their objects.
 */
import type { Area } from '../content/schema'
import { frameToScreen, polygonOf, type Fit, type ParallaxMap, type Pt } from './fit'

const NS = 'http://www.w3.org/2000/svg'

export interface HintArea { area: Area; kind: 'hotspot' | 'exit' | 'turn' }

interface Item {
  h: HintArea
  poly: Pt[]
  /** frame-area size: among exits the smaller one wins the tap */
  size: number
  shape: SVGPolygonElement | null
  arrow: SVGPathElement | null
  last: string
}

export class HintsLayer {
  private svg: SVGSVGElement
  private g: SVGGElement
  private items: Item[] = []
  private on = false
  private opacity = -1

  constructor(parent: HTMLElement) {
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.setAttribute('class', 'r7-hints')
    this.svg.setAttribute('aria-hidden', 'true')
    this.g = document.createElementNS(NS, 'g')
    this.g.setAttribute('class', 'r7-pulse')
    this.svg.appendChild(this.g)
    this.svg.style.display = 'none'
    parent.appendChild(this.svg)
  }

  set(on: boolean, areas: HintArea[]): void {
    this.on = on
    this.g.textContent = ''
    this.items = []
    if (on) {
      for (const h of areas) {
        if (!h || !Array.isArray(h.area) || h.area.length < 3) continue
        const poly = polygonOf(h.area as number[] | [number, number][])
        const it: Item = { h, poly, size: polyArea(poly), shape: null, arrow: null, last: '' }
        if (h.kind !== 'turn') {
          const s = document.createElementNS(NS, 'polygon')
          const exit = h.kind === 'exit'
          s.setAttribute('fill', exit ? 'rgba(170,200,255,0.05)' : 'rgba(255,255,255,0.035)')
          s.setAttribute('stroke', exit ? 'rgba(190,214,255,0.5)' : 'rgba(236,240,255,0.42)')
          s.setAttribute('stroke-width', '1.5')
          s.setAttribute('stroke-linejoin', 'round')
          if (!exit) s.setAttribute('stroke-dasharray', '7 6')
          this.g.appendChild(s)
          it.shape = s
        }
        if (h.kind !== 'hotspot') {
          const a = document.createElementNS(NS, 'path')
          a.setAttribute('fill', 'none')
          a.setAttribute('stroke', 'rgba(240,244,255,0.62)')
          a.setAttribute('stroke-width', '2.5')
          a.setAttribute('stroke-linecap', 'round')
          a.setAttribute('stroke-linejoin', 'round')
          a.style.filter = 'drop-shadow(0 0 3px rgba(0,0,0,0.8))'
          this.g.appendChild(a)
          it.arrow = a
        }
        this.items.push(it)
      }
    }
    this.svg.style.display = on && this.items.length ? '' : 'none'
  }

  update(fit: Fit, map: ParallaxMap, visible: number): void {
    if (!this.on || !this.items.length) return
    const o = Math.round(visible * 100) / 100
    if (o !== this.opacity) {
      this.opacity = o
      this.svg.style.opacity = String(o)
    }
    if (o <= 0) return
    const proj = this.items.map(it => it.poly.map(p => frameToScreen(fit, map, p[0], p[1])))
    let changed = false
    this.items.forEach((it, i) => {
      const key = proj[i]!.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
      if (key === it.last) return
      it.last = key
      changed = true
      if (it.shape) it.shape.setAttribute('points', key)
    })
    if (!changed) return
    this.items.forEach((it, i) => {
      if (!it.arrow) return
      // areas that win a tap over this arrow: hotspots beat exits and turns, exits beat turns, the smaller exit wins
      const blockers: Pt[][] = []
      this.items.forEach((o, j) => {
        if (j === i || o.h.kind === 'turn') return
        if (o.h.kind === 'hotspot' || it.h.kind === 'turn' || o.size < it.size) blockers.push(proj[j]!)
      })
      it.arrow.setAttribute('d', arrowPath(it, proj[i]!, fit, map, blockers))
    })
  }

  dispose(): void { this.svg.remove() }
}

/** chevron at the area's centre; turn arrows point toward the screen edge they sit on, exits point up.
 * When the centre lies on an area that wins the tap (a hotspot, or an exit under a turn arrow), the chevron moves to
 * the nearest free point of its own area, so tapping the arrow does what it shows. */
function arrowPath(it: Item, pts: Pt[], fit: Fit, map: ParallaxMap, blockers: Pt[][]): string {
  let cx = 0
  let cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= pts.length
  cy /= pts.length
  const s = Math.max(10, Math.min(22, fit.w * 0.016))
  let dir: 'left' | 'right' | 'up' | 'down' = 'up'
  const turn = it.h.kind === 'turn'
  // keep edge arrows inside the visible screen
  const clamp = (p: Pt): Pt => turn ? [Math.min(fit.w - s * 2, Math.max(s * 2, p[0])), Math.min(fit.h - s * 2.5, Math.max(s * 2, p[1]))] : p
  if (turn) {
    let fx = 0
    let fy = 0
    for (const p of it.poly) { fx += p[0]; fy += p[1] }
    fx /= it.poly.length
    fy /= it.poly.length
    dir = fy > 0.75 && fx > 0.2 && fx < 0.8 ? 'down' : fx < 0.5 ? 'left' : 'right'
  }
  ;[cx, cy] = clamp([cx, cy])
  if (blockers.some(b => inPoly(b, cx, cy))) {
    // a turn answers anywhere in its screen zone (core/zones zoneAt), an exit anywhere in its own area
    const cands = turn ? zoneGrid(dir, fit).map(clamp) : gridIn(it.poly).map(p => frameToScreen(fit, map, p[0], p[1]))
    ;[cx, cy] = chevronSpot([cx, cy], cands, blockers, dir === 'left' || dir === 'right' ? [s * 0.45, s] : [s * 0.8, s * 0.45])
  }
  const f = (x: number, y: number) => `${(cx + x).toFixed(1)},${(cy + y).toFixed(1)}`
  switch (dir) {
    case 'left': return `M${f(s * 0.45, -s)}L${f(-s * 0.45, 0)}L${f(s * 0.45, s)}`
    case 'right': return `M${f(-s * 0.45, -s)}L${f(s * 0.45, 0)}L${f(-s * 0.45, s)}`
    case 'down': return `M${f(-s, -s * 0.45)}L${f(0, s * 0.45)}L${f(s, -s * 0.45)}`
    default: return `M${f(-s * 0.8, s * 0.35)}L${f(0, -s * 0.4)}L${f(s * 0.8, s * 0.35)}`
  }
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

/** where to draw a chevron: the centre when no blocker covers it, otherwise the nearest candidate whose point (and,
 * preferably, whose chevron box of half-size `half`) no blocker covers; the centre when every candidate is covered */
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
