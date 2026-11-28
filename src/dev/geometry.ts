/**
 * Pure geometry for the hotspot editor and the sound radar. Frame coordinates are fractions (0..1) of the 4:3
 * frame, origin top-left; areas are rects [x0, y0, x1, y1] or polygons [[x, y], ...] (content/schema.ts).
 */
import type { Area, Poly, Rect } from '../content/schema'
import type { Pt } from './types'

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0)

/** round to 3 decimals (never -0) */
export function round3(v: number): number {
  if (!Number.isFinite(v)) return 0
  const r = Math.round(v * 1000) / 1000
  return r === 0 ? 0 : r
}

export function isRectArea(a: unknown): a is Rect {
  return Array.isArray(a) && a.length === 4 && a.every(v => typeof v === 'number')
}

export function isPolyArea(a: unknown): a is Poly {
  return Array.isArray(a) && a.length >= 3 && a.every(p => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number')
}

export function isArea(a: unknown): a is Area {
  return isRectArea(a) || isPolyArea(a)
}

/** rect spanning two points, sorted and clamped to the frame */
export function normRect(a: Pt, b: Pt): Rect {
  const x0 = clamp01(Math.min(a[0], b[0]))
  const x1 = clamp01(Math.max(a[0], b[0]))
  const y0 = clamp01(Math.min(a[1], b[1]))
  const y1 = clamp01(Math.max(a[1], b[1]))
  return [x0, y0, x1, y1]
}

/** content form of an area: clamped to the frame, 3 decimals, rect sorted, duplicate polygon points dropped */
export function roundArea(area: Area): Area {
  if (isRectArea(area)) {
    const r = normRect([area[0], area[1]], [area[2], area[3]])
    return [round3(r[0]), round3(r[1]), round3(r[2]), round3(r[3])]
  }
  const out: [number, number][] = []
  for (const p of area) {
    const q: [number, number] = [round3(clamp01(p[0])), round3(clamp01(p[1]))]
    const last = out[out.length - 1]
    if (last && last[0] === q[0] && last[1] === q[1]) continue
    out.push(q)
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (out.length > 3 && first && last && first[0] === last[0] && first[1] === last[1]) out.pop()
  return out
}

/** a rect's corners TL, TR, BR, BL; a polygon's points */
export function areaPoints(area: Area): Pt[] {
  if (isRectArea(area)) {
    const [x0, y0, x1, y1] = area
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  }
  return area.map(p => [p[0], p[1]] as Pt)
}

export function areaBounds(area: Area): Rect {
  const pts = areaPoints(area)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) {
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (x > x1) x1 = x
    if (y > y1) y1 = y
  }
  return pts.length ? [x0, y0, x1, y1] : [0, 0, 0, 0]
}

export function areaCentroid(area: Area): Pt {
  const b = areaBounds(area)
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
}

export function pointInArea(area: Area, x: number, y: number): boolean {
  if (isRectArea(area)) {
    const [x0, y0, x1, y1] = area
    return x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)
  }
  let inside = false
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [xi, yi] = area[i]!
    const [xj, yj] = area[j]!
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside
  }
  return inside
}

export function areaSize(area: Area): number {
  if (isRectArea(area)) return Math.abs((area[2] - area[0]) * (area[3] - area[1]))
  let s = 0
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) s += (area[j]![0] + area[i]![0]) * (area[j]![1] - area[i]![1])
  return Math.abs(s / 2)
}

/** translate an area, keeping it inside the frame (the whole shape stops at the edge) */
export function moveArea(area: Area, dx: number, dy: number): Area {
  const b = areaBounds(area)
  const mx = Math.min(Math.max(dx, -b[0]), 1 - b[2])
  const my = Math.min(Math.max(dy, -b[1]), 1 - b[3])
  if (isRectArea(area)) return [area[0] + mx, area[1] + my, area[2] + mx, area[3] + my]
  return area.map(p => [p[0] + mx, p[1] + my] as [number, number])
}

/**
 * Editing handles. Rect: 4 corners (0 TL, 1 TR, 2 BR, 3 BL) and 4 edges (0 top, 1 right, 2 bottom, 3 left).
 * Polygon: one per vertex, plus one per edge midpoint (dragging it inserts a vertex).
 */
export interface Handle {
  kind: 'corner' | 'edge' | 'vertex' | 'mid'
  index: number
  pt: Pt
}

export function handlesOf(area: Area): Handle[] {
  if (isRectArea(area)) {
    const [x0, y0, x1, y1] = area
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    return [
      { kind: 'corner', index: 0, pt: [x0, y0] }, { kind: 'corner', index: 1, pt: [x1, y0] },
      { kind: 'corner', index: 2, pt: [x1, y1] }, { kind: 'corner', index: 3, pt: [x0, y1] },
      { kind: 'edge', index: 0, pt: [cx, y0] }, { kind: 'edge', index: 1, pt: [x1, cy] },
      { kind: 'edge', index: 2, pt: [cx, y1] }, { kind: 'edge', index: 3, pt: [x0, cy] },
    ]
  }
  const out: Handle[] = area.map((p, i) => ({ kind: 'vertex' as const, index: i, pt: [p[0], p[1]] as Pt }))
  for (let i = 0; i < area.length; i++) {
    const a = area[i]!
    const b = area[(i + 1) % area.length]!
    out.push({ kind: 'mid', index: i, pt: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] })
  }
  return out
}

/** new area after dragging `h` to frame point `p` (a 'mid' handle must first be turned into a vertex: insertVertex) */
export function dragHandle(area: Area, h: Pick<Handle, 'kind' | 'index'>, p: Pt): Area {
  const x = clamp01(p[0])
  const y = clamp01(p[1])
  if (isRectArea(area)) {
    let [x0, y0, x1, y1] = area
    if (h.kind === 'corner') {
      if (h.index === 0) { x0 = x; y0 = y }
      else if (h.index === 1) { x1 = x; y0 = y }
      else if (h.index === 2) { x1 = x; y1 = y }
      else { x0 = x; y1 = y }
    } else if (h.kind === 'edge') {
      if (h.index === 0) y0 = y
      else if (h.index === 1) x1 = x
      else if (h.index === 2) y1 = y
      else x0 = x
    }
    return [x0, y0, x1, y1]
  }
  if (h.kind !== 'vertex' || h.index < 0 || h.index >= area.length) return area
  return area.map((q, i) => (i === h.index ? [x, y] : [q[0], q[1]]) as [number, number])
}

/** insert a vertex after `afterIndex`; returns the polygon and the new vertex index */
export function insertVertex(poly: Poly, afterIndex: number, p: Pt): { poly: Poly; index: number } {
  const i = Math.max(0, Math.min(poly.length - 1, afterIndex)) + 1
  const next = poly.map(q => [q[0], q[1]] as [number, number])
  next.splice(i, 0, [clamp01(p[0]), clamp01(p[1])])
  return { poly: next, index: i }
}

/** remove a vertex (a polygon keeps at least 3) */
export function removeVertex(poly: Poly, index: number): Poly {
  if (poly.length <= 3 || index < 0 || index >= poly.length) return poly
  return poly.filter((_, i) => i !== index).map(q => [q[0], q[1]] as [number, number])
}

/** a rect as a 4-point polygon, a polygon as its bounding rect */
export function convertArea(area: Area, to: 'rect' | 'poly'): Area {
  if (to === 'rect') return isRectArea(area) ? area : areaBounds(area)
  return isRectArea(area) ? areaPoints(area) : area
}

/** the nearest of `pts` within `radius` (screen px) of (x, y), or -1 */
export function nearestWithin(pts: readonly [number, number][], x: number, y: number, radius: number): number {
  let best = -1
  let bestD = radius * radius
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i]![0] - x
    const dy = pts[i]![1] - y
    const d = dx * dx + dy * dy
    if (d <= bestD) { best = i; bestD = d }
  }
  return best
}

// ---------------------------------------------------------------- radar

export interface RadarScale {
  /** distance (m) at which the log scale starts to bend */
  near: number
  /** distance (m) mapped to the outer edge */
  far: number
}
export const RADAR_SCALE: RadarScale = { near: 0.5, far: 20 }
export const RADAR_RINGS = [0.5, 1, 2, 4, 8, 16] as const

/** log-scale radius in px for a distance in metres (0 m = centre, `far` and beyond = `R`) */
export function radarRadius(dist: number, R: number, s: RadarScale = RADAR_SCALE): number {
  if (!(dist > 0) || !(R > 0)) return 0
  const k = Math.log1p(dist / s.near) / Math.log1p(s.far / s.near)
  return R * Math.min(1, k)
}

/** azimuth in degrees, clockwise, 0 = up (the listener's facing), radius px → offset from the centre */
export function polarToXY(azDeg: number, r: number): [number, number] {
  const a = (azDeg * Math.PI) / 180
  return [r * Math.sin(a), -r * Math.cos(a)]
}

/** RMS / linear level → dBFS (floor -96) */
export function levelToDb(level: number): number {
  if (!(level > 0)) return -96
  return Math.max(-96, 20 * Math.log10(level))
}

/** dot radius in px for a level: -60 dB → 3 px, 0 dB → 11 px */
export function dotSize(level: number): number {
  const db = levelToDb(level)
  const t = Math.min(1, Math.max(0, (db + 60) / 60))
  return 3 + 8 * t
}

/** level → 0..1 meter fill (-60..0 dB) */
export function meterFill(level: number): number {
  return Math.min(1, Math.max(0, (levelToDb(level) + 60) / 60))
}
