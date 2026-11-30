/**
 * Geometry shared by both backends (pure, no DOM):
 *  - the fit of the 4:3 frame onto the screen: COVER (fills the screen, crops the overflow) while that crops at most
 *    MAX_CROP of the frame height; on wider screens (phones in landscape) the crop stays at MAX_CROP and the rest of
 *    the width becomes side gutters (ox > 0),
 *  - the picture window (the visible part of the frame on screen) that both backends draw into,
 *  - the parallax mapping (overscan zoom + depth-weighted offset) and its inverse,
 *  - backing-store sizing,
 *  - quad → CSS matrix3d homography for perspective-mapped text.
 *
 * Coordinate systems:
 *  screen  CSS px, origin top-left of the canvas
 *  s       screen uv 0..1
 *  w       window uv 0..1 over the picture window (= screen uv when there are no gutters)
 *  c       "cover" frame coords 0..1 (frame point under a screen point, ignoring zoom/parallax)
 *  f       frame coords 0..1 after zoom + parallax: the content point actually drawn there
 */
import { FRAME_ASPECT, MAX_CROP } from '../core/zones'

export { FRAME_ASPECT, MAX_CROP }

export interface Fit {
  /** screen size, CSS px */
  w: number
  h: number
  /** displayed frame size, CSS px (>= screen height; >= screen width unless there are side gutters) */
  fw: number
  fh: number
  /** frame origin on screen, CSS px (<= 0 when cropped; ox > 0 = side gutters of ox px) */
  ox: number
  oy: number
}

export function computeFit(w: number, h: number, maxCrop = MAX_CROP): Fit {
  const W = Math.max(1, w)
  const H = Math.max(1, h)
  let fw: number
  let fh: number
  if (W / H >= FRAME_ASPECT) {
    const cover = W / FRAME_ASPECT
    const cap = H / (1 - Math.min(0.9, Math.max(0, maxCrop)))
    if (cover <= cap) {
      // cover (iPad, 4:3): unchanged
      fw = W
      fh = cover
    } else {
      // crop limit reached: keep the crop, gutters at the sides
      fh = cap
      fw = cap * FRAME_ASPECT
    }
  } else {
    fh = H
    fw = H * FRAME_ASPECT
  }
  return { w: W, h: H, fw, fh, ox: (W - fw) / 2, oy: (H - fh) / 2 }
}

/** shader uniform: c = s * scale + offset (s = screen uv) */
export function fitUniform(fit: Fit): [number, number, number, number] {
  return [fit.w / fit.fw, fit.h / fit.fh, -fit.ox / fit.fw, -fit.oy / fit.fh]
}

/** visible part of the frame in cover coords [x0, y0, x1, y1] */
export function visibleFrame(fit: Fit): [number, number, number, number] {
  return [
    Math.max(0, -fit.ox / fit.fw), Math.max(0, -fit.oy / fit.fh),
    Math.min(1, (fit.w - fit.ox) / fit.fw), Math.min(1, (fit.h - fit.oy) / fit.fh),
  ]
}

/** the picture window: the part of the screen the frame covers [x0, y0, x1, y1], CSS px (the whole screen when cover) */
export function frameWindow(fit: Fit): [number, number, number, number] {
  return [
    Math.max(0, fit.ox), Math.max(0, fit.oy),
    Math.min(fit.w, fit.ox + fit.fw), Math.min(fit.h, fit.oy + fit.fh),
  ]
}

/**
 * The fit relative to a window of the screen (CSS px rect x0, y0, x1, y1; default the picture window): a "screen"
 * that is just the window, with the same frame on it. Backends draw into the window with this fit.
 */
export function windowFit(fit: Fit, win: [number, number, number, number] = frameWindow(fit)): Fit {
  const [x0, y0, x1, y1] = win
  return { w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0), fw: fit.fw, fh: fit.fh, ox: fit.ox - x0, oy: fit.oy - y0 }
}

/** what the UI needs of the layout (CSS px): side gutters, the picture's width on screen, frame hidden top / bottom */
export interface FrameLayout {
  left: number
  right: number
  width: number
  cropTop: number
  cropBottom: number
}

export function frameLayout(fit: Fit): FrameLayout {
  const [x0, , x1] = frameWindow(fit)
  return {
    left: x0,
    right: Math.max(0, fit.w - x1),
    width: Math.max(0, x1 - x0),
    cropTop: Math.max(0, -fit.oy),
    cropBottom: Math.max(0, fit.oy + fit.fh - fit.h),
  }
}

/** gutter class for `data-gutter`: 'wide' when each gutter is ≥ 64 px, 'narrow' when 1–63 px, null without gutters */
export function gutterClass(fit: Fit): 'wide' | 'narrow' | null {
  const l = frameLayout(fit)
  const g = Math.round(Math.min(l.left, l.right))
  return g >= 64 ? 'wide' : g >= 1 ? 'narrow' : null
}

/** soft dark fade at the picture's side edges (only with gutters): its width in frame widths */
export const EDGE_FADE = 0.03
/** the gutter colour (#050607), 0..1 */
export const GUTTER_RGB: [number, number, number] = [5 / 255, 6 / 255, 7 / 255]

/**
 * The side-edge fade of the picture: [width in window uv, strength 0..1]. Strength grows with the gutter (full once
 * the gutter is as wide as the fade), so a screen just past the crop limit gets no hard step; 0 without gutters.
 */
export function edgeFade(fit: Fit): [number, number] {
  const l = frameLayout(fit)
  const g = Math.min(l.left, l.right)
  if (!(g > 0) || !(l.width > 0)) return [0, 0]
  const fadePx = EDGE_FADE * fit.fw
  return [fadePx / l.width, Math.min(1, g / Math.max(1, fadePx))]
}

/** depth lookup: 0 = far, 1 = near; undefined grid = flat (0.5) */
export interface DepthSampler {
  sample(x: number, y: number): number
}

/**
 * Parallax state for one frame: f = z + o * (depth(z) - 0.5) * 2, z = 0.5 + (c - 0.5) / zoom.
 * For video bases (no depth) the offset is applied globally at half strength.
 */
export interface ParallaxMap {
  zoom: number
  /** offset in frame units (x in widths, y in heights) */
  ox: number
  oy: number
  depth?: DepthSampler | null
  /** true = no depth: uniform shift of o * 0.5 */
  global?: boolean
}

export const IDENTITY_PARALLAX: ParallaxMap = { zoom: 1, ox: 0, oy: 0 }

function disp(p: ParallaxMap, zx: number, zy: number): [number, number] {
  if (p.ox === 0 && p.oy === 0) return [0, 0]
  if (p.global) return [p.ox * 0.5, p.oy * 0.5]
  const d = p.depth ? p.depth.sample(zx, zy) : 0.5
  const k = (d - 0.5) * 2
  return [p.ox * k, p.oy * k]
}

/** cover coords → drawn frame coords */
export function coverToFrame(p: ParallaxMap, cx: number, cy: number): [number, number] {
  const zx = 0.5 + (cx - 0.5) / p.zoom
  const zy = 0.5 + (cy - 0.5) / p.zoom
  const [dx, dy] = disp(p, zx, zy)
  return [zx + dx, zy + dy]
}

/** drawn frame coords → cover coords (fixed-point inverse of the depth displacement) */
export function frameToCover(p: ParallaxMap, fx: number, fy: number): [number, number] {
  let zx = fx
  let zy = fy
  for (let i = 0; i < 4; i++) {
    const [dx, dy] = disp(p, zx, zy)
    zx = fx - dx
    zy = fy - dy
  }
  return [0.5 + (zx - 0.5) * p.zoom, 0.5 + (zy - 0.5) * p.zoom]
}

/** screen px → frame coords; null if outside the frame (the side gutters included) */
export function screenToFrame(fit: Fit, p: ParallaxMap, x: number, y: number): [number, number] | null {
  const cx = (x - fit.ox) / fit.fw
  const cy = (y - fit.oy) / fit.fh
  // the gutters show no picture: a tap there is not on the frame (it falls through to the turn zones)
  if (fit.ox > 0 && (cx < 0 || cx > 1)) return null
  const [fx, fy] = coverToFrame(p, cx, cy)
  const e = 0.002
  if (fx < -e || fy < -e || fx > 1 + e || fy > 1 + e) return null
  return [Math.min(1, Math.max(0, fx)), Math.min(1, Math.max(0, fy))]
}

/**
 * screen px → frame coords, with the point first pulled into the picture window (a finger dragging the torch into a
 * gutter keeps the beam at the picture's edge); null only if the frame is not on screen
 */
export function screenToFrameClamped(fit: Fit, p: ParallaxMap, x: number, y: number): [number, number] | null {
  const [x0, y0, x1, y1] = frameWindow(fit)
  if (!(x1 > x0) || !(y1 > y0)) return null
  return screenToFrame(fit, p, Math.min(x1, Math.max(x0, x)), Math.min(y1, Math.max(y0, y)))
}

/** frame coords → screen px */
export function frameToScreen(fit: Fit, p: ParallaxMap, fx: number, fy: number): [number, number] {
  const [cx, cy] = frameToCover(p, fx, fy)
  return [fit.ox + cx * fit.fw, fit.oy + cy * fit.fh]
}

/**
 * Backing store: CSS size × min(dpr, 2) × quality scale, capped at `maxW` device px wide
 * (and at the GPU's max texture/viewport size).
 */
export function backingSize(cssW: number, cssH: number, dpr: number, scale: number, maxW = 2560, maxDim = 8192): [number, number] {
  const r = Math.min(Math.max(dpr || 1, 1), 2) * scale
  let w = Math.max(1, cssW) * r
  let h = Math.max(1, cssH) * r
  const capW = Math.min(maxW, maxDim)
  if (w > capW) {
    h *= capW / w
    w = capW
  }
  if (h > maxDim) {
    w *= maxDim / h
    h = maxDim
  }
  return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))]
}

export type Pt = [number, number]

/**
 * Homography mapping the unit square (0,0),(1,0),(1,1),(0,1) onto quad p0..p3 (TL, TR, BR, BL).
 * Returns [a, b, c, d, e, f, g, h]: x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1).
 */
export function squareToQuad(p0: Pt, p1: Pt, p2: Pt, p3: Pt): number[] {
  const [x0, y0] = p0
  const [x1, y1] = p1
  const [x2, y2] = p2
  const [x3, y3] = p3
  const dx3 = x0 - x1 + x2 - x3
  const dy3 = y0 - y1 + y2 - y3
  let g = 0
  let h = 0
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const dx1 = x1 - x2
    const dx2 = x3 - x2
    const dy1 = y1 - y2
    const dy2 = y3 - y2
    const den = dx1 * dy2 - dx2 * dy1
    if (Math.abs(den) > 1e-12) {
      g = (dx3 * dy2 - dx2 * dy3) / den
      h = (dx1 * dy3 - dx3 * dy1) / den
    }
  }
  const a = x1 - x0 + g * x1
  const b = x3 - x0 + h * x3
  const c = x0
  const d = y1 - y0 + g * y1
  const e = y3 - y0 + h * y3
  const f = y0
  return [a, b, c, d, e, f, g, h]
}

export function applyHomography(H: number[], u: number, v: number): Pt {
  const [a, b, c, d, e, f, g, h] = H as [number, number, number, number, number, number, number, number]
  const w = g * u + h * v + 1
  return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]
}

/**
 * CSS matrix3d (transform-origin 0 0) that maps an element box of boxW × boxH px onto the screen quad.
 * Returns null for degenerate quads.
 */
export function quadMatrix3d(boxW: number, boxH: number, q: [Pt, Pt, Pt, Pt]): string | null {
  const H = squareToQuad(q[0], q[1], q[2], q[3])
  if (!H.every(Number.isFinite)) return null
  const [a, b, c, d, e, f, g, h] = H as [number, number, number, number, number, number, number, number]
  const sx = 1 / Math.max(1e-6, boxW)
  const sy = 1 / Math.max(1e-6, boxH)
  // column-major: column 1 multiplies x, column 2 multiplies y, column 4 is translation
  const m = [
    a * sx, d * sx, 0, g * sx,
    b * sy, e * sy, 0, h * sy,
    0, 0, 1, 0,
    c, f, 0, 1,
  ]
  return `matrix3d(${m.map(v => (Math.abs(v) < 1e-12 ? 0 : +v.toPrecision(10))).join(',')})`
}

export function polygonOf(area: number[] | [number, number][]): Pt[] {
  if (area.length === 4 && typeof area[0] === 'number') {
    const [x0, y0, x1, y1] = area as number[] as [number, number, number, number]
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  }
  return (area as [number, number][]).map(p => [p[0], p[1]] as Pt)
}

export function distFrame(ax: number, ay: number, bx: number, by: number): number {
  // frame height is 0.75 frame widths
  const dx = ax - bx
  const dy = (ay - by) * (1 / FRAME_ASPECT)
  return Math.sqrt(dx * dx + dy * dy)
}
