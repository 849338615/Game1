/**
 * In-scene text for the DOM fallback renderer (`?render=dom`; the WebGL backend draws text inside its compositor,
 * gltext.ts): DOM elements mapped onto their frame quads with CSS matrix3d (frame → screen, including
 * the parallax offset). Normal text in a dark view is only faintly visible outside the beam; lightOnly text
 * exists only inside the beam (screen-space radial masks on the two groups). Emissive text (effect 'glow')
 * sits in a third group that skips the dark mask.
 *
 * TextOverlay extras: `bg` paints a colour behind the quad; `effect` adds the class r7-fx-<effect> (presets in
 * styles.ts); `reveal` (seconds) writes the text on left to right with a clip-path wipe the first time it is
 * visible in a view, once per (view id, overlay id) for the session.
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
  /** reveal key "<view>|<overlay id>" while its write-on has not started yet */
  revealKey: string | null
}

/** opacity of ordinary text outside the beam in a dark view */
const DARK_FLOOR = 0.12

export const TEXT_EFFECTS = ['emboss', 'scratch', 'fog', 'glow'] as const
export type TextGroup = 'lit' | 'light' | 'glow'

/** which group an overlay goes in: lightOnly → light (beam only); effect glow → glow (ignores darkness) */
export function textGroup(t: Pick<TextOverlay, 'lightOnly' | 'effect'>): TextGroup {
  if (t.lightOnly) return 'light'
  if (t.effect === 'glow') return 'glow'
  return 'lit'
}

/** class list of a text element */
export function textClass(t: Pick<TextOverlay, 'effect'>): string {
  return t.effect && (TEXT_EFFECTS as readonly string[]).includes(t.effect) ? `r7-text r7-fx-${t.effect}` : 'r7-text'
}

/** a CSS colour from content (plain syntaxes only) */
export function cssColor(c: string | undefined): string | undefined {
  if (typeof c !== 'string') return undefined
  const s = c.trim()
  if (/^#[0-9a-f]{3,8}$/i.test(s) || /^(rgb|rgba|hsl|hsla)\(\s*[-\d.%\s,/]+\)$/i.test(s) || /^[a-z]{3,20}$/i.test(s)) return s
  return undefined
}

/** reveal duration in seconds (0 = none) */
export function revealSec(t: Pick<TextOverlay, 'reveal'>): number {
  const r = t.reveal
  return typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : 0
}

/**
 * Write-on clock for text drawn by the WebGL compositor: a reveal starts the first time its overlay is visible in a
 * view and plays once per (view id, overlay id) for the session, like the DOM layer's.
 */
export class RevealClock {
  private started = new Map<string, number>()

  /** progress 0..1 of overlay `t` in view `viewId` at `now` (s); overlays without `reveal` are always 1 */
  progress(viewId: string, t: Pick<TextOverlay, 'id' | 'reveal'>, now: number): number {
    const sec = revealSec(t)
    if (!sec) return 1
    const t0 = this.started.get(`${viewId}|${t.id}`)
    if (t0 == null) return 0
    return Math.max(0, Math.min(1, (now - t0) / sec))
  }

  /** start the pending write-ons of a view's overlays (once each) */
  start(viewId: string, texts: readonly Pick<TextOverlay, 'id' | 'reveal'>[], now: number): void {
    for (const t of texts) {
      if (!t || !revealSec(t)) continue
      const key = `${viewId}|${t.id}`
      if (!this.started.has(key)) this.started.set(key, now)
    }
  }

  keys(): string[] { return [...this.started.keys()] }
}

export const REVEAL_HIDDEN = 'inset(0 100% 0 0)'
export const REVEAL_SHOWN = 'inset(0 0 0 0)'

export class TextLayer {
  private lit: HTMLDivElement
  private light: HTMLDivElement
  private glow: HTMLDivElement
  private items: Item[] = []
  private fitKey = ''
  private opLit = -1
  private opLight = -1
  private opGlow = -1
  private maskLit = ''
  private maskLight = ''
  /** "<view>|<overlay id>" keys whose reveal already played this session */
  private revealed = new Set<string>()
  private viewId = ''

  constructor(parent: HTMLElement, private hands: Record<string, string>) {
    this.lit = document.createElement('div')
    this.lit.className = 'r7-text-group'
    this.light = document.createElement('div')
    this.light.className = 'r7-text-group'
    this.glow = document.createElement('div')
    this.glow.className = 'r7-text-group r7-text-glow'
    parent.append(this.lit, this.light, this.glow)
  }

  setHands(h: Record<string, string>): void { this.hands = h }

  get count(): number { return this.items.length }

  /** the overlays of the view on screen; `viewId` scopes the once-per-view reveal */
  set(texts: TextOverlay[], viewId = ''): void {
    const vid = typeof viewId === 'string' ? viewId : ''
    const same = vid === this.viewId && texts.length === this.items.length && texts.every((t, i) => JSON.stringify(t) === JSON.stringify(this.items[i]!.t))
    if (same) return
    this.viewId = vid
    for (const it of this.items) it.el.remove()
    this.items = []
    for (const t of texts) {
      if (!t || !Array.isArray(t.quad) || t.quad.length !== 4 || typeof t.text !== 'string') continue
      const el = document.createElement('div')
      el.className = textClass(t)
      el.textContent = t.text
      const font = t.hand ? this.hands[t.hand] : undefined
      el.style.fontFamily = font
        ? `"${font.replace(/"/g, '')}", "PingFang SC", "Songti SC", serif`
        : `"PingFang SC", "Songti SC", "Noto Serif SC", serif`
      if (t.color) el.style.color = t.color
      const bg = cssColor(t.bg)
      if (bg) el.style.background = bg
      let revealKey: string | null = null
      if (revealSec(t) > 0) {
        const key = `${vid}|${t.id}`
        if (!this.revealed.has(key)) {
          revealKey = key
          el.style.clipPath = REVEAL_HIDDEN
          ;(el.style as CSSStyleDeclaration & { webkitClipPath?: string }).webkitClipPath = REVEAL_HIDDEN
        }
      }
      const g = textGroup(t)
      ;(g === 'light' ? this.light : g === 'glow' ? this.glow : this.lit).appendChild(el)
      this.items.push({ t, el, boxW: 0, boxH: 0, last: '', revealKey })
    }
    this.fitKey = ''
  }

  /** start pending write-ons (once the text is actually visible) */
  private startReveals(): void {
    for (const it of this.items) {
      if (!it.revealKey) continue
      const sec = revealSec(it.t)
      this.revealed.add(it.revealKey)
      it.revealKey = null
      const st = it.el.style as CSSStyleDeclaration & { webkitClipPath?: string; webkitTransition?: string }
      void it.el.offsetWidth // flush the hidden state so the change animates
      const tr = `clip-path ${sec}s linear, -webkit-clip-path ${sec}s linear`
      st.transition = tr
      st.webkitTransition = tr
      st.clipPath = REVEAL_SHOWN
      st.webkitClipPath = REVEAL_SHOWN
    }
  }

  /** test hook: reveal keys already played */
  revealedKeys(): string[] { return [...this.revealed] }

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
    if (visible > 0.3) this.startReveals()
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
    // emissive text ignores darkness: full opacity, no mask
    const o3 = Math.round(visible * 100) / 100
    if (o1 !== this.opLit) { this.opLit = o1; this.lit.style.opacity = String(o1) }
    if (o2 !== this.opLight) { this.opLight = o2; this.light.style.opacity = String(o2) }
    if (o3 !== this.opGlow) { this.opGlow = o3; this.glow.style.opacity = String(o3) }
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
    this.glow.remove()
  }
}
