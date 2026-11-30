/**
 * In-scene text for the WebGL compositor (src/render/gltext.ts): the pure maths (homographies, layout, colours,
 * per-overlay material) and the 2D-canvas rasteriser of one overlay's box.
 *
 * A box canvas holds three coverage channels, drawn white-on-black with additive compositing so they stay
 * independent: R = the `bg` box, G = the text, B = a blurred copy of the text (glow halo, fog smear, relief height).
 * Colours, effect and wear are applied on the GPU when the box is warped into the frame-space text layer, so one
 * canvas serves every look.
 */
import type { TextOverlay } from '../content/schema'
import { squareToQuad, type Pt } from './fit'

export type Mat3 = [number, number, number, number, number, number, number, number, number]

/**
 * 3×3 matrix (row-major) taking a frame point (x, y, 1) to homogeneous unit-square coords of the quad:
 * u = r0 / r2, v = r1 / r2. Null for a degenerate quad.
 */
export function quadToSquare(q: readonly Pt[]): Mat3 | null {
  if (!Array.isArray(q) || q.length !== 4) return null
  const H = squareToQuad(q[0]!, q[1]!, q[2]!, q[3]!)
  if (!H.every(Number.isFinite)) return null
  const [a, b, c, d, e, f, g, h] = H as [number, number, number, number, number, number, number, number]
  return invert3([a, b, c, d, e, f, g, h, 1])
}

/** inverse of a row-major 3×3 matrix (null when singular) */
export function invert3(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  if (!Number.isFinite(det) || Math.abs(det) < 1e-14) return null
  const k = 1 / det
  return [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ]
}

/** apply a row-major 3×3 projective matrix to (x, y) */
export function project3(m: Mat3, x: number, y: number): Pt {
  const w = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]
}

/** RGBA 0..1 (straight alpha) */
export type Rgba = [number, number, number, number]

const NAMED: Record<string, Rgba> = {
  black: [0, 0, 0, 1], white: [1, 1, 1, 1], red: [1, 0, 0, 1], green: [0, 128 / 255, 0, 1], blue: [0, 0, 1, 1],
  yellow: [1, 1, 0, 1], gray: [128 / 255, 128 / 255, 128 / 255, 1], grey: [128 / 255, 128 / 255, 128 / 255, 1],
  transparent: [0, 0, 0, 0],
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** parse a CSS colour (hex, rgb(), rgba(), hsl(), hsla(), a few names); null when not understood */
export function parseCssColor(input: string | undefined | null): Rgba | null {
  if (typeof input !== 'string') return null
  const s = input.trim().toLowerCase()
  if (!s) return null
  if (NAMED[s]) return [...NAMED[s]!] as Rgba
  let m = /^#([0-9a-f]{3,8})$/.exec(s)
  if (m) {
    const h = m[1]!
    if (h.length === 3 || h.length === 4) {
      const v = [...h].map(c => parseInt(c + c, 16) / 255)
      return [v[0]!, v[1]!, v[2]!, h.length === 4 ? v[3]! : 1]
    }
    if (h.length === 6 || h.length === 8) {
      const v = [0, 2, 4, 6].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
      return [v[0]!, v[1]!, v[2]!, h.length === 8 ? v[3]! : 1]
    }
    return null
  }
  m = /^(rgba?|hsla?)\(\s*([^)]*)\)$/.exec(s)
  if (!m) return null
  const parts = m[2]!.split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  const num = (p: string, scale: number) => (p.endsWith('%') ? (parseFloat(p) / 100) * scale : parseFloat(p))
  const alpha = parts[3] != null ? clamp01(num(parts[3], 1)) : 1
  if (m[1]!.startsWith('rgb')) {
    const v = parts.slice(0, 3).map(p => clamp01(num(p, 255) / 255))
    if (v.some(x => !Number.isFinite(x)) || !Number.isFinite(alpha)) return null
    return [v[0]!, v[1]!, v[2]!, alpha]
  }
  const H = (((parseFloat(parts[0]!) % 360) + 360) % 360) / 360
  const S = clamp01(num(parts[1]!, 1))
  const L = clamp01(num(parts[2]!, 1))
  if (![H, S, L, alpha].every(Number.isFinite)) return null
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S
  const p = 2 * L - q
  const hue = (t: number) => {
    t = (t + 1) % 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [hue(H + 1 / 3), hue(H), hue(H - 1 / 3), alpha]
}

/** text colour when an overlay names none (the DOM presets in styles.ts) */
export const DEFAULT_INK: Rgba = [0x1d / 255, 0x1b / 255, 0x18 / 255, 1]
export const EFFECT_INK: Record<'emboss' | 'scratch' | 'fog', Rgba> = {
  emboss: [40 / 255, 36 / 255, 32 / 255, 0.5],
  scratch: [232 / 255, 226 / 255, 212 / 255, 0.62],
  fog: [22 / 255, 28 / 255, 32 / 255, 0.5],
}

/** effect codes shared with the warp shader */
export const FX = { none: 0, emboss: 1, scratch: 2, fog: 3, glow: 4 } as const

export interface TextMaterial {
  fx: number
  /** straight-alpha text colour */
  ink: Rgba
  /** bg box colour (alpha 0 = none) */
  bg: Rgba
  /** 0..1 edge roughness / patchy wear of the text (paint and carving high, print on paper low) */
  wear: number
  /** paint never covers completely: the text alpha is capped at this */
  maxAlpha: number
  lightOnly: boolean
  /** the blurred channel's blur radii in em, with their weights (empty = no B channel) */
  blur: [number, number][]
}

/** the hand ids that write with a pen or brush (anything else that is not 'print' counts as handwriting too) */
const PRINT_HANDS = new Set(['print', 'book'])

/** how an overlay looks as a material on the surface */
export function textMaterial(t: Pick<TextOverlay, 'effect' | 'color' | 'bg' | 'lightOnly' | 'hand'>): TextMaterial {
  const effect = t.effect
  const fx = effect === 'emboss' ? FX.emboss : effect === 'scratch' ? FX.scratch : effect === 'fog' ? FX.fog : effect === 'glow' ? FX.glow : FX.none
  const preset = effect === 'emboss' || effect === 'scratch' || effect === 'fog' ? EFFECT_INK[effect] : DEFAULT_INK
  const ink = parseCssColor(t.color) ?? ([...preset] as Rgba)
  const bg = parseCssColor(t.bg) ?? ([0, 0, 0, 0] as Rgba)
  const hasBg = bg[3] > 0.01
  const printed = !t.hand || PRINT_HANDS.has(t.hand)
  let wear: number
  let maxAlpha = 1
  let blur: [number, number][] = []
  if (fx === FX.scratch) { wear = 0.55; blur = [[0.05, 1]] }
  else if (fx === FX.emboss) { wear = 0.3; blur = [[0.06, 1]] }
  else if (fx === FX.fog) { wear = 0.25; blur = [[0.045, 1], [0.14, 0.6]] }
  else if (fx === FX.glow) { wear = 0.12; blur = [[0.18, 0.55], [0.5, 0.3], [1.1, 0.2]] }
  else if (hasBg) wear = 0.12 // printed on a paper strip / card / cloth
  else if (printed) { wear = 0.34; maxAlpha = 0.93 } // stencil or brush paint straight on the wall
  else { wear = 0.2; maxAlpha = 0.96 } // pen, marker, chalk
  return { fx, ink, bg, wear, maxAlpha, lightOnly: !!t.lightOnly, blur }
}

/** the frame-space halo margin of an overlay (glow halos and blur reach past the quad), in quad heights */
export function haloMargin(m: Pick<TextMaterial, 'blur'>): number {
  let r = 0
  for (const [em] of m.blur) r = Math.max(r, em)
  return r ? r * 1.6 : 0.04
}

/** font size as a fraction of the box height (as the DOM layer: `size`, else min(0.8, 0.9 / (lines × 1.25))) */
export function fontFrac(t: Pick<TextOverlay, 'size' | 'text'>): number {
  const lines = Math.max(1, String(t.text ?? '').split('\n').length)
  return Number.isFinite(t.size) && (t.size as number) > 0 ? (t.size as number) : Math.min(0.8, 0.9 / (lines * 1.25))
}

/** average edge lengths of a quad in pixel units (x scaled by sx, y by sy): [width, height] */
export function quadSize(q: readonly Pt[], sx: number, sy: number): [number, number] {
  const d = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * sx, (a[1] - b[1]) * sy)
  return [(d(q[0]!, q[1]!) + d(q[3]!, q[2]!)) / 2, (d(q[0]!, q[3]!) + d(q[1]!, q[2]!)) / 2]
}

/**
 * Break text into lines that fit `maxW` (as CSS `white-space: pre-wrap` does for CJK text: at any character, but
 * keeping runs of Latin letters / digits together; an over-long run overflows, as in CSS). `measure` returns a string's
 * advance width.
 */
export function wrapLines(text: string, maxW: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of String(text).split('\n')) {
    if (!para || measure(para) <= maxW) { out.push(para); continue }
    const tokens = para.match(/[A-Za-z0-9.%-]+|[\s\S]/gu) ?? [para]
    let line = ''
    for (const tok of tokens) {
      const next = line + tok
      if (!line || measure(next) <= maxW) { line = next; continue }
      out.push(line)
      line = tok
    }
    out.push(line)
  }
  return out
}

/** CSS font-family list of a hand (as the DOM layer) */
export function fontFamilyOf(hand: string | undefined, hands: Record<string, string>): string {
  const font = hand ? hands[hand] : undefined
  return font
    ? `"${font.replace(/"/g, '')}", "PingFang SC", "Songti SC", serif`
    : `"PingFang SC", "Songti SC", "Noto Serif SC", serif`
}

/** the overlays of a text list that can be drawn (a 4-point quad and a string) */
export function drawableTexts(texts: readonly TextOverlay[] | null | undefined): TextOverlay[] {
  if (!Array.isArray(texts)) return []
  return texts.filter(t => !!t && Array.isArray(t.quad) && t.quad.length === 4 && typeof t.text === 'string'
    && (t.quad as unknown[]).every((p: unknown) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])))
}

/** identity of a rasterised text set: overlays (minus `when`) plus the fonts they resolve to */
export function textSetKey(texts: readonly TextOverlay[], hands: Record<string, string>): string {
  return JSON.stringify(texts.map(t => [t.id, t.quad, t.text, t.hand ? hands[t.hand] ?? '' : '', t.color, t.size, t.bg, t.effect, !!t.lightOnly, t.reveal ?? 0]))
}

/** frame-space bounds [x0, y0, x1, y1] of the overlays including their halo margins, clamped to the frame */
export function textBounds(texts: readonly TextOverlay[]): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const t of texts) {
    const q = t.quad as Pt[]
    const [, hgt] = quadSize(q, 1, 0.75)
    const m = haloMargin(textMaterial(t)) * hgt
    for (const p of q) {
      x0 = Math.min(x0, p[0] - m)
      x1 = Math.max(x1, p[0] + m)
      y0 = Math.min(y0, p[1] - m / 0.75)
      y1 = Math.max(y1, p[1] + m / 0.75)
    }
  }
  if (!(x1 > x0 && y1 > y0)) return null
  const r: [number, number, number, number] = [Math.max(0, x0), Math.max(0, y0), Math.min(1, x1), Math.min(1, y1)]
  return r[2] > r[0] && r[3] > r[1] ? r : null
}

/** text-layer size in texels for frame bounds at `density` texels per frame width (4:3 frame, square texels) */
export function layerSize(b: [number, number, number, number], density: number, max = 2048): { w: number; h: number; density: number } {
  let d = density
  const fw = (b[2] - b[0]) * d
  const fh = (b[3] - b[1]) * d * 0.75
  const over = Math.max(fw / max, fh / max, 1)
  d /= over
  return { w: Math.max(1, Math.ceil((b[2] - b[0]) * d)), h: Math.max(1, Math.ceil((b[3] - b[1]) * d * 0.75)), density: d }
}

/** reveal progress 0..1 of a write-on started at t0 (s) lasting sec; null t0 = not started */
export function revealProgress(t0: number | null, sec: number, now: number): number {
  if (!(sec > 0)) return 1
  if (t0 == null) return 0
  return clamp01((now - t0) / sec)
}

// ------------------------------------------------------------------------------------------------ rasteriser

export interface BoxRaster {
  canvas: HTMLCanvasElement
  /** canvas px */
  w: number
  h: number
  /** inner box (mapped onto the quad) offset and size inside the canvas, px */
  padX: number
  padY: number
  innerW: number
  innerH: number
  /** font size, canvas px */
  em: number
  /** canvas px per layer texel */
  texelPx: number
}

/** box canvases are drawn at this many px per layer texel (mipmapped when warped) */
export const BOX_SUPERSAMPLE = 1.5
const BOX_MAX = 1536

/**
 * Draw one overlay's coverage box: R = bg, G = text, B = blurred text. `boxW`×`boxH` is the quad's size in layer
 * texels; the canvas adds a margin for the blurred channel.
 */
export function rasterizeBox(t: TextOverlay, m: TextMaterial, family: string, boxW: number, boxH: number, doc: Document = document): BoxRaster | null {
  let s = BOX_SUPERSAMPLE
  const big = Math.max(boxW, boxH) * s
  if (big > BOX_MAX) s *= BOX_MAX / big
  const innerW = Math.max(4, Math.round(boxW * s))
  const innerH = Math.max(4, Math.round(boxH * s))
  const em = Math.max(3, fontFrac(t) * innerH)
  const marginEm = m.blur.length ? haloMargin(m) : 0.04
  const pad = Math.ceil(Math.min(400, marginEm * innerH) + 2)
  const w = innerW + pad * 2
  const h = innerH + pad * 2
  const canvas = doc.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'lighter'
  if (m.bg[3] > 0.01) {
    g.fillStyle = '#ff0000'
    g.fillRect(pad, pad, innerW, innerH)
  }
  const font = `${em.toFixed(2)}px ${family}`
  g.font = font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const lines = wrapLines(t.text, innerW, str => g.measureText(str).width)
  const lh = em * 1.25
  const cx = pad + innerW / 2
  const top = pad + innerH / 2 - (lines.length * lh) / 2 + lh / 2
  const draw = (dx: number) => {
    lines.forEach((ln, i) => { if (ln) g.fillText(ln, cx + dx, top + i * lh) })
  }
  g.fillStyle = '#00ff00'
  draw(0)
  if (m.blur.length) {
    // blurred copies via the shadow of text drawn off-canvas (ctx.filter is not available in Safari)
    const off = w + 4 * pad + 1000
    g.fillStyle = '#000'
    for (const [r, wgt] of m.blur) {
      g.shadowColor = `rgba(0, 0, 255, ${Math.min(1, wgt).toFixed(3)})`
      g.shadowBlur = Math.max(0.5, r * em)
      g.shadowOffsetX = off
      g.shadowOffsetY = 0
      draw(-off)
    }
    g.shadowColor = 'rgba(0,0,0,0)'
    g.shadowBlur = 0
    g.shadowOffsetX = 0
  }
  return { canvas, w, h, padX: pad, padY: pad, innerW, innerH, em, texelPx: innerH / Math.max(1, boxH) }
}

/**
 * Wait (at most `ms`) for the fonts of a text set to load, so a canvas never rasterises a fallback face. Resolves
 * true when every face is ready (or the browser has no FontFaceSet), false on timeout.
 */
export function fontsReady(texts: readonly TextOverlay[], hands: Record<string, string>, ms = 1500): Promise<boolean> | true {
  const fonts = typeof document !== 'undefined' ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined
  if (!fonts || typeof fonts.check !== 'function') return true
  const need: [string, string][] = []
  for (const t of texts) {
    const f = t.hand ? hands[t.hand] : undefined
    if (!f) continue
    const spec = `16px "${f.replace(/"/g, '')}"`
    const chars = t.text.replace(/\s/g, '') || 'a'
    try {
      if (!fonts.check(spec, chars)) need.push([spec, chars])
    } catch { /* invalid spec: draw with the fallback */ }
  }
  if (!need.length) return true
  const all = Promise.all(need.map(([spec, chars]) => fonts.load(spec, chars).catch(() => []))).then(() => true)
  return Promise.race([all, new Promise<boolean>(r => setTimeout(() => r(false), ms))])
}

// ------------------------------------------------------------------------------------------------ blend maths

const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const maxc = (c: readonly number[]) => Math.max(c[0]!, c[1]!, c[2]!)

/**
 * The compositor's ink-on-surface blend (shaders.ts `inkOn`, kept in step with it; exported for tests).
 * `s` the lit surface colour, `ink` premultiplied RGBA, `shS` / `shL` the still's local brightness at a small and a
 * wide scale. The ink colour is scaled by the light there (shS / shL: a shadow crossing the wall crosses the paint),
 * by the surface's fine texture (brightness / shS: fibres and grain show through, fully under dark ink, partly under
 * light paint) and by a rough illumination estimate; dark ink also takes a little of the surface's tint.
 */
export function inkBlend(s: readonly [number, number, number], ink: Rgba, shS: number, shL: number): [number, number, number] {
  if (ink[3] <= 0.002) return [s[0], s[1], s[2]]
  const ic = [ink[0] / ink[3], ink[1] / ink[3], ink[2] / ink[3]]
  const ls = maxc(s)
  const L = Math.max(shL, 0.03)
  const shade = Math.min(1.5, Math.max(0.45, shS / L))
  const tex = Math.min(1.6, Math.max(0.55, ls / Math.max(shS, 0.03)))
  const darkInk = 1 - smooth(-0.08, 0.14, maxc(ic) - L)
  const E = Math.min(1.1, Math.max(0.62, Math.pow(L / 0.6, 0.6)))
  const texK = Math.pow(tex, 0.45 + (1 - 0.45) * darkInk)
  const a = clamp01(ink[3])
  return [0, 1, 2].map(i => {
    const tint = 1 + ((s[i]! / Math.max(ls, 0.03)) - 1) * 0.3 * darkInk
    const p = clamp01(ic[i]! * tint * E * shade * texK)
    return s[i]! + (p - s[i]!) * a
  }) as [number, number, number]
}
