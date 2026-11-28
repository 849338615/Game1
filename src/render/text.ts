/**
 * In-scene text: DOM elements mapped onto their frame quads with CSS matrix3d (frame → screen, including
 * the parallax offset). Normal text in a dark view is only faintly visible outside the beam; lightOnly text
 * exists only inside the beam (screen-space radial masks on the two groups).
 */
import type { TextOverlay } from '../content/schema'
import { frameToScreen, quadMatrix3d, type Fit, type ParallaxMap, type Pt } from './fit'
import { setMask } from './styles'

interface Item {
  t: TextOverlay
  el: HTMLDivElement
  boxW: number
  boxH: number
  last: string
}

/** opacity of ordinary text outside the beam in a dark view */
const DARK_FLOOR = 0.12

export class TextLayer {
  private lit: HTMLDivElement
  private light: HTMLDivElement
  private items: Item[] = []
  private fitKey = ''
  private opLit = -1
  private opLight = -1
  private maskLit = ''
  private maskLight = ''

  constructor(parent: HTMLElement, private hands: Record<string, string>) {
    this.lit = document.createElement('div')
    this.lit.className = 'r7-text-group'
    this.light = document.createElement('div')
    this.light.className = 'r7-text-group'
    parent.append(this.lit, this.light)
  }

  setHands(h: Record<string, string>): void { this.hands = h }

  get count(): number { return this.items.length }

  set(texts: TextOverlay[]): void {
    const same = texts.length === this.items.length && texts.every((t, i) => JSON.stringify(t) === JSON.stringify(this.items[i]!.t))
    if (same) return
    for (const it of this.items) it.el.remove()
    this.items = []
    for (const t of texts) {
      if (!t || !Array.isArray(t.quad) || t.quad.length !== 4 || typeof t.text !== 'string') continue
      const el = document.createElement('div')
      el.className = 'r7-text'
      el.textContent = t.text
      const font = t.hand ? this.hands[t.hand] : undefined
      el.style.fontFamily = font
        ? `"${font.replace(/"/g, '')}", "PingFang SC", "Songti SC", serif`
        : `"PingFang SC", "Songti SC", "Noto Serif SC", serif`
      if (t.color) el.style.color = t.color
      ;(t.lightOnly ? this.light : this.lit).appendChild(el)
      this.items.push({ t, el, boxW: 0, boxH: 0, last: '' })
    }
    this.fitKey = ''
  }

  /**
   * Per frame. `visible` 0..1 is the group opacity (0 during moves, CCTV, fades);
   * `dark` = the view is dark; beam in frame coords.
   */
  update(fit: Fit, map: ParallaxMap, visible: number, dark: boolean, beam: { x: number; y: number; radius: number; intensity: number }): void {
    if (!this.items.length) return
    const key = `${fit.w}x${fit.h}`
    if (key !== this.fitKey) {
      this.fitKey = key
      for (const it of this.items) this.layout(it, fit)
    }
    if (visible > 0.005) {
      for (const it of this.items) {
        const q = it.t.quad.map(p => frameToScreen(fit, map, p[0], p[1])) as [Pt, Pt, Pt, Pt]
        const m = quadMatrix3d(it.boxW, it.boxH, q)
        if (m && m !== it.last) {
          it.last = m
          it.el.style.transform = m
        }
      }
    }

    // masks
    const [bx, by] = frameToScreen(fit, map, beam.x, beam.y)
    const R = Math.max(1, beam.radius * fit.fw)
    const core = Math.max(0, Math.min(1, beam.intensity))
    const pos = `circle ${R.toFixed(1)}px at ${bx.toFixed(1)}px ${by.toFixed(1)}px`
    let litOpacity = visible
    let maskLit = 'none'
    if (dark) {
      if (core > 0.01) {
        const a = Math.max(DARK_FLOOR, core)
        maskLit = `radial-gradient(${pos}, rgba(0,0,0,${a.toFixed(3)}) ${(R * 0.2).toFixed(1)}px, rgba(0,0,0,${DARK_FLOOR}) ${R.toFixed(1)}px)`
      } else {
        litOpacity = visible * DARK_FLOOR
      }
    }
    let lightOpacity = 0
    let maskLight = 'none'
    if (core > 0.01) {
      lightOpacity = visible
      maskLight = `radial-gradient(${pos}, rgba(0,0,0,${core.toFixed(3)}) ${(R * 0.2).toFixed(1)}px, rgba(0,0,0,0) ${R.toFixed(1)}px)`
    }
    if (maskLit !== this.maskLit) { this.maskLit = maskLit; setMask(this.lit, maskLit) }
    if (maskLight !== this.maskLight) { this.maskLight = maskLight; setMask(this.light, maskLight) }
    const o1 = Math.round(litOpacity * 100) / 100
    const o2 = Math.round(lightOpacity * 100) / 100
    if (o1 !== this.opLit) { this.opLit = o1; this.lit.style.opacity = String(o1) }
    if (o2 !== this.opLight) { this.opLight = o2; this.light.style.opacity = String(o2) }
  }

  /** element box ≈ the quad's on-screen size so text is laid out (and rasterised) near final scale */
  private layout(it: Item, fit: Fit): void {
    const q = it.t.quad.map(p => [p[0] * fit.fw, p[1] * fit.fh] as Pt)
    const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
    it.boxW = Math.max(4, (d(q[0]!, q[1]!) + d(q[3]!, q[2]!)) / 2)
    it.boxH = Math.max(4, (d(q[0]!, q[3]!) + d(q[1]!, q[2]!)) / 2)
    const lines = Math.max(1, it.t.text.split('\n').length)
    const size = Number.isFinite(it.t.size) && (it.t.size as number) > 0 ? (it.t.size as number) : Math.min(0.8, 0.9 / (lines * 1.25))
    it.el.style.width = `${it.boxW.toFixed(1)}px`
    it.el.style.height = `${it.boxH.toFixed(1)}px`
    it.el.style.fontSize = `${Math.max(4, size * it.boxH).toFixed(1)}px`
    it.last = ''
  }

  clear(): void { this.set([]) }

  dispose(): void {
    this.clear()
    this.lit.remove()
    this.light.remove()
  }
}
