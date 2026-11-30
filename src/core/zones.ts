/**
 * Hit testing (pure). Areas are rects [x0, y0, x1, y1] or polygons [[x, y], ...] in fractions of the 4:3 frame.
 */
import type { Area, Rect } from '../content/schema'

export function isRect(a: Area): a is Rect {
  return Array.isArray(a) && a.length === 4 && a.every(v => typeof v === 'number')
}

export function pointInArea(a: Area | undefined, x: number, y: number): boolean {
  if (!a || !Array.isArray(a)) return false
  if (isRect(a)) {
    const [x0, y0, x1, y1] = a
    return x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)
  }
  return pointInPoly(a as [number, number][], x, y)
}

function pointInPoly(pts: [number, number][], x: number, y: number): boolean {
  if (!Array.isArray(pts) || pts.length < 3) return false
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const pi = pts[i]
    const pj = pts[j]
    if (!pi || !pj) return false
    const [xi, yi] = pi
    const [xj, yj] = pj
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside
  }
  return inside
}

/** centre of an area: the rect centre, or the centre of a polygon's bounding box (null when malformed) */
export function areaFocus(a: Area | undefined): [number, number] | null {
  if (!a || !Array.isArray(a) || a.length === 0) return null
  const c = (v: number) => Math.min(1, Math.max(0, v))
  if (isRect(a)) {
    const [x0, y0, x1, y1] = a
    return [x0, y0, x1, y1].every(Number.isFinite) ? [c((x0 + x1) / 2), c((y0 + y1) / 2)] : null
  }
  const pts = (a as [number, number][]).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  if (!pts.length) return null
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [c((Math.min(...xs) + Math.max(...xs)) / 2), c((Math.min(...ys) + Math.max(...ys)) / 2)]
}

/** area size as a fraction of the frame (used to prefer the smallest of overlapping areas) */
export function areaSize(a: Area | undefined): number {
  if (!a || !Array.isArray(a)) return Infinity
  if (isRect(a)) return Math.abs((a[2] - a[0]) * (a[3] - a[1]))
  const pts = a as [number, number][]
  let s = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j]![0] + pts[i]![0]) * (pts[j]![1] - pts[i]![1])
  return Math.abs(s / 2)
}

/** among items whose area contains (x, y), the one with the smallest area (ties: the later one, drawn on top) */
export function pickSmallest<T>(items: readonly T[], area: (t: T) => Area | undefined, x: number, y: number, accept: (t: T) => boolean = () => true): T | undefined {
  let best: T | undefined
  let bestSize = Infinity
  for (const it of items) {
    const a = area(it)
    if (!pointInArea(a, x, y) || !accept(it)) continue
    const s = areaSize(a)
    if (s <= bestSize) { best = it; bestSize = s }
  }
  return best
}

// ---------------------------------------------------------------- the frame on screen

/** the picture's aspect ratio */
export const FRAME_ASPECT = 4 / 3

/**
 * On a screen wider than 4:3 the frame is cover-fitted while that crops at most this fraction of its height (split
 * top / bottom); beyond that (phones in landscape) it keeps this crop and the rest of the screen width becomes side
 * gutters. 4:3 and taller screens are cover-fitted as before. 0.125 keeps every hotspot and exit at least 60 % visible
 * (with the parallax overscan; the limits, at 0.127, are bottom-edge areas: the turn-back exits at y 0.80..1.00 and
 * V_302_DOOR's slipper row) and every text line on screen; it also keeps the iPad mini (1133×744) gutter-free. See
 * docs/ENGINE_ADDITIONS.md (phone layout); tests/render/phone-fit.test.ts re-checks the content.
 */
export const MAX_CROP = 0.125

/**
 * Width (px) of each side gutter of the frame on a `width` × `height` screen: 0 while a cover fit crops at most
 * `maxCrop` of the frame height (4:3, iPad, taller screens), else (width − displayed frame width) / 2.
 */
export function frameGutter(width: number, height: number, maxCrop = MAX_CROP): number {
  if (!(width > 0) || !(height > 0)) return 0
  const cover = width / FRAME_ASPECT
  const cap = height / (1 - Math.min(0.9, Math.max(0, maxCrop)))
  if (width / height < FRAME_ASPECT || cover <= cap) return 0
  return Math.max(0, (width - cap * FRAME_ASPECT) / 2)
}

// ---------------------------------------------------------------- turn zones

export type Zone = 'left' | 'right' | 'back' | null

/**
 * Screen turn zones: left / right = the side gutter (phones; none on 4:3 screens) plus 12 % of the picture's width,
 * bottom 10 % of the height (back). On a gutter-free screen that is the side 12 % of the width, as before.
 */
export const ZONE_SIDE = 0.12
export const ZONE_BOTTOM = 0.1

/** width (px) of each side turn zone on a `width` × `height` screen: the gutter + `side` of the picture's width */
export function zoneSideWidth(width: number, height: number, side = ZONE_SIDE): number {
  const g = frameGutter(width, height)
  return g + side * Math.max(0, width - 2 * g)
}

export function zoneAt(x: number, y: number, width: number, height: number, side = ZONE_SIDE, bottom = ZONE_BOTTOM): Zone {
  if (!(width > 0) || !(height > 0)) return null
  const v = y / height
  if (v >= 1 - bottom) return 'back'
  const zw = zoneSideWidth(width, height, side)
  if (x <= zw) return 'left'
  if (x >= width - zw) return 'right'
  return null
}

/** turn zones as frame rects for hint outlines (centre band of the side edges, bottom strip) */
export const ZONE_RECTS: Record<'left' | 'right' | 'back', Rect> = {
  left: [0.0, 0.3, ZONE_SIDE, 0.7],
  right: [1 - ZONE_SIDE, 0.3, 1.0, 0.7],
  back: [0.35, 1 - ZONE_BOTTOM, 0.65, 0.97],
}

/** tap vs drag: moved more than 10 px or held longer than 250 ms = drag */
export const DRAG_DIST = 10
export const DRAG_TIME = 250

export function isDrag(dx: number, dy: number, ms: number): boolean {
  return Math.hypot(dx, dy) > DRAG_DIST || ms > DRAG_TIME
}
