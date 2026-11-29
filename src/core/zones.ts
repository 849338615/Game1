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

export type Zone = 'left' | 'right' | 'back' | null

/** screen-relative turn zones: left / right 12 % of the width, bottom 10 % of the height (back) */
export const ZONE_SIDE = 0.12
export const ZONE_BOTTOM = 0.1

export function zoneAt(x: number, y: number, width: number, height: number, side = ZONE_SIDE, bottom = ZONE_BOTTOM): Zone {
  if (!(width > 0) || !(height > 0)) return null
  const u = x / width
  const v = y / height
  if (v >= 1 - bottom) return 'back'
  if (u <= side) return 'left'
  if (u >= 1 - side) return 'right'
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
