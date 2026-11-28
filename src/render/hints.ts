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
        const it: Item = { h, poly, shape: null, arrow: null, last: '' }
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
    for (const it of this.items) {
      const pts = it.poly.map(p => frameToScreen(fit, map, p[0], p[1]))
      const key = pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
      if (key === it.last) continue
      it.last = key
      if (it.shape) it.shape.setAttribute('points', key)
      if (it.arrow) it.arrow.setAttribute('d', arrowPath(it, pts, fit))
    }
  }

  dispose(): void { this.svg.remove() }
}

/** chevron at the area's centre; turn arrows point toward the screen edge they sit on, exits point up */
function arrowPath(it: Item, pts: Pt[], fit: Fit): string {
  let cx = 0
  let cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= pts.length
  cy /= pts.length
  const s = Math.max(10, Math.min(22, fit.w * 0.016))
  let dir: 'left' | 'right' | 'up' | 'down' = 'up'
  if (it.h.kind === 'turn') {
    let fx = 0
    let fy = 0
    for (const p of it.poly) { fx += p[0]; fy += p[1] }
    fx /= it.poly.length
    fy /= it.poly.length
    dir = fy > 0.75 && fx > 0.2 && fx < 0.8 ? 'down' : fx < 0.5 ? 'left' : 'right'
    // keep edge arrows inside the visible screen
    cx = Math.min(fit.w - s * 2, Math.max(s * 2, cx))
    cy = Math.min(fit.h - s * 2.5, Math.max(s * 2, cy))
  }
  const f = (x: number, y: number) => `${(cx + x).toFixed(1)},${(cy + y).toFixed(1)}`
  switch (dir) {
    case 'left': return `M${f(s * 0.45, -s)}L${f(-s * 0.45, 0)}L${f(s * 0.45, s)}`
    case 'right': return `M${f(-s * 0.45, -s)}L${f(s * 0.45, 0)}L${f(-s * 0.45, s)}`
    case 'down': return `M${f(-s, -s * 0.45)}L${f(0, s * 0.45)}L${f(s, -s * 0.45)}`
    default: return `M${f(-s * 0.8, s * 0.35)}L${f(0, -s * 0.4)}L${f(s * 0.8, s * 0.35)}`
  }
}
