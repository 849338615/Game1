/**
 * Phone layout (renderer): the 4:3 frame is cover-fitted while that crops at most MAX_CROP of its height; wider
 * screens keep that crop and show side gutters. iPad layouts are unchanged; taps in the gutters fall through to the
 * turn zones; markers scale down on short viewports and stay on the picture; every interactive area stays mostly on
 * screen at MAX_CROP (content guard).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { frameGutter, zoneAt, zoneSideWidth, ZONE_SIDE } from '../../src/core/zones'
import {
  computeFit, edgeFade, EDGE_FADE, FRAME_ASPECT, frameLayout, frameToScreen, frameWindow, gutterClass, MAX_CROP,
  screenToFrame, screenToFrameClamped, visibleFrame, windowFit, fitUniform, type Fit, type ParallaxMap, type Pt,
} from '../../src/render/fit'
import { badgeScale, CAP_DY, clampBadge, clampLow, markerGeo, markerScale, MIN_BADGE, R_EXIT, R_HOTSPOT, underBackPill, zoneGrid } from '../../src/render/hints'
import { focusUv } from '../../src/render/math'
import { OVERSCAN_ZOOM } from '../../src/render/parallax'

/** the cover fit as it was before the crop limit */
function coverFit(w: number, h: number): Fit {
  let fw: number
  let fh: number
  if (w / h >= 4 / 3) { fw = w; fh = w / (4 / 3) } else { fh = h; fw = h * (4 / 3) }
  return { w, h, fw, fh, ox: (w - fw) / 2, oy: (h - fh) / 2 }
}

const ID: ParallaxMap = { zoom: 1, ox: 0, oy: 0 }
const PHONES: [string, number, number][] = [
  ['iPhone SE', 667, 375], ['iPhone 15', 852, 393], ['iPhone 15 Pro Max', 932, 430], ['Pixel 7', 915, 412],
  ['Galaxy S9+', 740, 360], ['Android small', 640, 360],
]

describe('fit with a crop limit', () => {
  it('leaves iPad and 4:3 layouts exactly as the cover fit', () => {
    for (const [w, h] of [[1180, 820], [1024, 768], [1194, 834], [1366, 1024], [1133, 744], [800, 900], [768, 1024]]) {
      expect(computeFit(w!, h!)).toEqual(coverFit(w!, h!))
      expect(frameGutter(w!, h!)).toBe(0)
      expect(gutterClass(computeFit(w!, h!))).toBeNull()
      expect(edgeFade(computeFit(w!, h!))).toEqual([0, 0])
    }
    const f = computeFit(1180, 820)
    expect(f.fw).toBe(1180)
    expect(f.ox).toBe(0)
  })

  it('crops at most MAX_CROP of the frame height on phones and shows the rest as equal side gutters', () => {
    expect(MAX_CROP).toBeGreaterThan(0.1)
    expect(MAX_CROP).toBeLessThanOrEqual(0.15)
    for (const [, w, h] of PHONES) {
      const f = computeFit(w, h)
      expect(f.fh).toBeCloseTo(h / (1 - MAX_CROP), 6)
      expect(f.fw / f.fh).toBeCloseTo(FRAME_ASPECT, 9)
      expect(1 - h / f.fh).toBeCloseTo(MAX_CROP, 9)
      expect(f.ox).toBeGreaterThan(0)
      expect(f.oy).toBeCloseTo(-(f.fh - h) / 2, 9)
      expect(f.ox).toBeCloseTo(frameGutter(w, h), 9)
      const l = frameLayout(f)
      expect(l.left).toBeCloseTo(l.right, 9)
      expect(l.left + l.width + l.right).toBeCloseTo(w, 9)
      expect(l.width).toBeCloseTo(f.fw, 9)
      expect(l.cropTop).toBeCloseTo(l.cropBottom, 9)
      expect(l.cropTop + l.cropBottom).toBeCloseTo(MAX_CROP * f.fh, 6)
      const [x0, y0, x1, y1] = visibleFrame(f)
      expect([x0, x1]).toEqual([0, 1])
      expect(y0).toBeCloseTo(MAX_CROP / 2, 9)
      expect(y1).toBeCloseTo(1 - MAX_CROP / 2, 9)
    }
  })

  it('starts the gutters just past the crop limit (no jump)', () => {
    const h = 600
    const wLimit = (h / (1 - MAX_CROP)) * FRAME_ASPECT
    expect(computeFit(wLimit - 1, h).ox).toBe(0)
    expect(computeFit(wLimit + 2, h).ox).toBeCloseTo(1, 6)
    // the edge fade grows with the gutter
    expect(edgeFade(computeFit(wLimit + 2, h))[1]).toBeLessThan(0.1)
    expect(edgeFade(computeFit(wLimit + 200, h))[1]).toBe(1)
  })

  it('classifies the gutters for data-gutter', () => {
    expect(gutterClass(computeFit(852, 393))).toBe('wide')
    expect(gutterClass(computeFit(932, 430))).toBe('wide')
    expect(gutterClass(computeFit(740, 360))).toBe('wide')
    // iPhone SE: (667 − 571.4) / 2 ≈ 47.8 px each side
    expect(gutterClass(computeFit(667, 375))).toBe('narrow')
    expect(frameLayout(computeFit(667, 375)).left).toBeCloseTo(47.79, 1)
    expect(gutterClass(computeFit(1440, 900))).toBe('narrow')
  })

  it('maps the picture window to the frame (window fit / shader uniform)', () => {
    const f = computeFit(852, 393)
    const win = frameWindow(f)
    expect(win[0]).toBeCloseTo(f.ox, 9)
    expect(win[2]).toBeCloseTo(f.ox + f.fw, 9)
    const wf = windowFit(f)
    // window uv 0 / 1 = the frame's left / right edge; the crop splits top / bottom
    const [sx, sy, ox, oy] = fitUniform(wf)
    expect(0 * sx + ox).toBeCloseTo(0, 9)
    expect(1 * sx + ox).toBeCloseTo(1, 9)
    expect(0 * sy + oy).toBeCloseTo(MAX_CROP / 2, 9)
    expect(1 * sy + oy).toBeCloseTo(1 - MAX_CROP / 2, 9)
    // iPad: the window is the screen
    const ip = computeFit(1180, 820)
    expect(windowFit(ip)).toEqual(ip)
    expect(focusUv(windowFit(ip), [0.25, 0.75])).toEqual(focusUv(ip, [0.25, 0.75]))
    // phone: a walk zoom's focus is in window uv
    expect(focusUv(windowFit(f), [0.25, 0.5])[0]).toBeCloseTo(0.25, 9)
  })

  it('edge fade is about 3 % of the frame width', () => {
    const f = computeFit(852, 393)
    const [w, k] = edgeFade(f)
    expect(w * frameLayout(f).width).toBeCloseTo(EDGE_FADE * f.fw, 6)
    expect(k).toBe(1)
  })
})

describe('screen ↔ frame with gutters', () => {
  const f = computeFit(852, 393)
  const par: ParallaxMap = { zoom: OVERSCAN_ZOOM, ox: 0.01, oy: -0.005 }

  it('returns null in the gutters, a frame point on the picture', () => {
    expect(screenToFrame(f, ID, f.ox / 2, 200)).toBeNull()
    expect(screenToFrame(f, ID, 852 - f.ox / 2, 200)).toBeNull()
    expect(screenToFrame(f, par, f.ox - 1, 200)).toBeNull()
    expect(screenToFrame(f, par, f.ox + f.fw + 1, 200)).toBeNull()
    expect(screenToFrame(f, ID, f.ox + 1, 200)).not.toBeNull()
    expect(screenToFrame(f, par, 426, 196)).not.toBeNull()
  })

  it('round-trips frame → screen → frame with parallax', () => {
    for (const p of [[0.1, 0.2], [0.5, 0.5], [0.9, 0.85]] as Pt[]) {
      const s = frameToScreen(f, par, p[0], p[1])
      const back = screenToFrame(f, par, s[0], s[1])!
      expect(back[0]).toBeCloseTo(p[0], 4)
      expect(back[1]).toBeCloseTo(p[1], 4)
    }
  })

  it('puts the frame inside the picture window', () => {
    const [x0] = frameToScreen(f, ID, 0, 0.5)
    const [x1] = frameToScreen(f, ID, 1, 0.5)
    expect(x0).toBeCloseTo(f.ox, 9)
    expect(x1).toBeCloseTo(f.ox + f.fw, 9)
  })

  it('pulls a drag in a gutter to the picture edge (torch)', () => {
    const p = screenToFrameClamped(f, ID, 10, 196)!
    expect(p[0]).toBeCloseTo(0, 6)
    const q = screenToFrameClamped(f, ID, 850, 196)!
    expect(q[0]).toBeCloseTo(1, 6)
    expect(screenToFrameClamped(f, ID, 426, 196)).toEqual(screenToFrame(f, ID, 426, 196))
  })

  it('keeps iPad behaviour (no null on screen)', () => {
    const ip = computeFit(1180, 820)
    expect(screenToFrame(ip, ID, 0, 410)).not.toBeNull()
    expect(screenToFrame(ip, ID, 1180, 410)).not.toBeNull()
  })
})

describe('turn zones with gutters', () => {
  it('are unchanged without gutters', () => {
    expect(zoneSideWidth(1180, 820)).toBeCloseTo(0.12 * 1180, 9)
    expect(zoneAt(141, 400, 1180, 820)).toBe('left')
    expect(zoneAt(142, 400, 1180, 820)).toBe(null)
    expect(zoneAt(1180 - 141, 400, 1180, 820)).toBe('right')
  })

  it('cover the whole gutter plus 12 % of the picture on phones', () => {
    for (const [, w, h] of PHONES) {
      const g = frameGutter(w, h)
      const zw = zoneSideWidth(w, h)
      expect(zw).toBeCloseTo(g + ZONE_SIDE * (w - 2 * g), 9)
      // every point of each gutter turns
      for (const x of [0, g / 2, g - 0.5]) {
        expect(zoneAt(x, h / 2, w, h)).toBe('left')
        expect(zoneAt(w - x, h / 2, w, h)).toBe('right')
      }
      expect(zoneAt(w / 2, h / 2, w, h)).toBe(null)
      expect(zoneAt(w / 2, h - 2, w, h)).toBe('back')
      // a phone zone is at least 44 px wide (a finger)
      expect(zw).toBeGreaterThanOrEqual(44)
    }
  })

  it('puts the turn hint candidates inside the zones', () => {
    const fit = computeFit(852, 393)
    const zw = zoneSideWidth(852, 393)
    expect(zoneGrid('left', fit).every(([x]) => x <= zw && zoneAt(x, 200, 852, 393) === 'left')).toBe(true)
    expect(zoneGrid('right', fit).every(([x]) => x >= 852 - zw && zoneAt(x, 200, 852, 393) === 'right')).toBe(true)
  })
})

describe('hint markers on phones', () => {
  it('scale down on short viewports only, keeping badges ≥ 24 px and captions ≥ 9.8 px', () => {
    expect(markerScale(820)).toBe(1)
    expect(markerScale(768)).toBe(1)
    expect(markerScale(560)).toBe(1)
    for (const [, , h] of PHONES) {
      const s = markerScale(h)
      expect(s).toBeLessThan(1)
      expect(11.5 * s).toBeGreaterThanOrEqual(9.8)
      expect(2 * R_EXIT * badgeScale('exit', s)).toBeGreaterThanOrEqual(MIN_BADGE - 1e-9)
      expect(2 * R_HOTSPOT * badgeScale('hotspot', s)).toBeGreaterThanOrEqual(MIN_BADGE - 1e-9)
    }
  })

  it('centre the side turn pills in wide gutters, at the edge otherwise', () => {
    const ip = markerGeo(computeFit(1180, 820))
    expect(ip.pillX).toEqual([30, 1150])
    expect(ip.pillsInGutter).toBe(false)
    const f = computeFit(852, 393)
    const g = markerGeo(f)
    expect(g.pillsInGutter).toBe(true)
    expect(g.pillX[0]).toBeCloseTo(f.ox / 2, 6)
    expect(g.pillX[1]).toBeCloseTo(852 - f.ox / 2, 6)
    // the notch: the pill moves to the part of the gutter beside the safe-area inset
    const n = markerGeo(f, [59, 59])
    expect(n.pillX[0]).toBeCloseTo((59 + f.ox) / 2, 6)
    expect(n.pillX[0] - 19 * n.s).toBeGreaterThanOrEqual(59)
    expect(n.pillX[0] + 19 * n.s).toBeLessThanOrEqual(f.ox)
    // iPhone SE: the narrow gutter (~48 px) still holds the scaled pill (38 × 0.86 + 8)
    const se = markerGeo(computeFit(667, 375))
    expect(se.pillsInGutter).toBe(true)
  })

  it('keep badges inside the picture window (iPad clamp unchanged)', () => {
    const ip = markerGeo(computeFit(1180, 820))
    expect(clampBadge([0, 0], 'exit', ip)).toEqual([74, 56])
    expect(clampBadge([2000, 2000], 'hotspot', ip)).toEqual([1180 - 74, 820 - 100])
    expect(clampBadge([500, 400], 'hotspot', ip)).toEqual([500, 400])
    const f = computeFit(852, 393)
    const g = markerGeo(f)
    const [x0, , x1] = frameWindow(f)
    const a = clampBadge([0, 200], 'exit', g)
    const b = clampBadge([852, 200], 'hotspot', g)
    expect(a[0]).toBeGreaterThan(x0)
    expect(b[0]).toBeLessThan(x1)
    // the badge's ring stays on the picture
    expect(a[0] - (R_EXIT + 5) * badgeScale('exit', g.s)).toBeGreaterThanOrEqual(x0)
  })
})

describe('low badges on phones', () => {
  const f = computeFit(852, 393)
  it('let a badge sit near the bottom edge (floor objects) but never under the back pill', () => {
    const g = markerGeo(f, [0, 0], true)
    expect(g.hudInGutters).toBe(true)
    // far from the back pill: down to the screen's bottom edge, the badge still on screen
    const side = clampLow([250, 392], 'hotspot', g)
    expect(side[1]).toBeGreaterThan(393 - 100 * g.s)
    expect(side[1] + R_HOTSPOT * badgeScale('hotspot', g.s)).toBeLessThanOrEqual(393)
    expect(underBackPill(side, 'hotspot', g)).toBe(false)
    // over the back pill (bottom centre): flagged, so markerSpot moves it beside the pill
    expect(underBackPill(clampLow([426, 392], 'hotspot', g), 'hotspot', g)).toBe(true)
    // an exit keeps room for its caption
    const ex = clampLow([250, 392], 'exit', g)
    expect(ex[1] + (R_EXIT + CAP_DY + 4) * badgeScale('exit', g.s)).toBeLessThanOrEqual(393)
    // no back pill: nothing to avoid
    expect(underBackPill([426, 380], 'hotspot', markerGeo(f))).toBe(false)
  })
  it('keep the top HUD margin unless the HUD has wide gutters', () => {
    const se = markerGeo(computeFit(667, 375))
    expect(se.hudInGutters).toBe(false)
    expect(clampLow([300, 0], 'hotspot', se)[1]).toBeCloseTo(56 * se.s, 6)
    const wide = markerGeo(f)
    expect(clampLow([300, 0], 'hotspot', wide)[1]).toBeLessThan(56 * wide.s)
  })
})

// ---------------------------------------------------------------- content guard: what MAX_CROP must keep on screen

type Area = number[] | [number, number][]
const poly = (a: Area): Pt[] => (a.length === 4 && typeof a[0] === 'number'
  ? (() => { const [x0, y0, x1, y1] = a as number[]; return [[x0!, y0!], [x1!, y0!], [x1!, y1!], [x0!, y1!]] as Pt[] })()
  : (a as [number, number][]).map(p => [p[0], p[1]] as Pt))
const polyArea = (p: Pt[]) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]!; return s + q[0] * r[1] - r[0] * q[1] }, 0) / 2)
/** clip a polygon to the band y0 ≤ y ≤ y1 */
function clipBand(p: Pt[], y0: number, y1: number): Pt[] {
  const clip = (pts: Pt[], keep: (q: Pt) => boolean, y: number): Pt[] => {
    const out: Pt[] = []
    pts.forEach((b, i) => {
      const a = pts[(i + pts.length - 1) % pts.length]!
      const cut = (): Pt => { const t = (y - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y] }
      if (keep(b)) { if (!keep(a)) out.push(cut()); out.push(b) } else if (keep(a)) out.push(cut())
    })
    return out
  }
  const q = clip(p, v => v[1] >= y0, y0)
  return q.length >= 3 ? clip(q, v => v[1] <= y1, y1) : []
}

describe('content at MAX_CROP', () => {
  const dir = join(__dirname, '..', '..', 'content', 'locations')
  const items: { what: string; kind: 'area' | 'text'; p: Pt[]; text?: { lines: number; size?: number; bg?: string } }[] = []
  for (const file of readdirSync(dir).filter(n => n.endsWith('.json'))) {
    const loc = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { views: Record<string, any>[] }
    for (const v of loc.views) {
      const add = (where: string, o: Record<string, any>) => {
        for (const h of o.hotspots ?? o.addHotspots ?? []) items.push({ what: `${where} ${h.id}`, kind: 'area', p: poly(h.area) })
        for (const e of o.exits ?? o.addExits ?? []) items.push({ what: `${where} ${e.id}`, kind: 'area', p: poly(e.area) })
        for (const t of o.text ?? o.addText ?? []) {
          items.push({ what: `${where} ${t.id}`, kind: 'text', p: poly(t.quad), text: { lines: String(t.text).split('\n').length, size: t.size, bg: t.bg } })
        }
      }
      add(v.id, v)
      for (const va of v.variants ?? []) add(`${v.id}/${va.id}`, va)
    }
  }
  // the visible band of the drawn frame at rest (the parallax overscan zoom included)
  const half = (0.5 - MAX_CROP / 2) / OVERSCAN_ZOOM
  const top = 0.5 - half
  const bot = 0.5 + half

  it('finds the content', () => {
    expect(items.length).toBeGreaterThan(100)
  })

  it('keeps every hotspot and exit at least 60 % on screen', () => {
    const bad = items.filter(i => i.kind === 'area').map(i => ({ what: i.what, vis: polyArea(clipBand(i.p, top, bot)) / Math.max(1e-9, polyArea(i.p)) }))
      .filter(r => r.vis < 0.6).map(r => `${r.what} ${(r.vis * 100).toFixed(0)}%`)
    expect(bad).toEqual([])
  })

  it('keeps every text line (and every painted text background) on screen', () => {
    const bil = (q: Pt[], u: number, v: number): Pt => {
      const t: Pt = [q[0]![0] + (q[1]![0] - q[0]![0]) * u, q[0]![1] + (q[1]![1] - q[0]![1]) * u]
      const b: Pt = [q[3]![0] + (q[2]![0] - q[3]![0]) * u, q[3]![1] + (q[2]![1] - q[3]![1]) * u]
      return [t[0] + (b[0] - t[0]) * v, t[1] + (b[1] - t[1]) * v]
    }
    const bad: string[] = []
    for (const i of items) {
      if (i.kind !== 'text' || !i.text) continue
      const size = i.text.size && i.text.size > 0 ? i.text.size : Math.min(0.8, 0.9 / (i.text.lines * 1.25))
      const hh = i.text.bg ? 0.5 : Math.min(1, i.text.lines * 1.25 * size) / 2
      const ys: number[] = []
      for (let u = 0; u <= 10; u++) for (const v of [0.5 - hh, 0.5 + hh]) ys.push(bil(i.p, u / 10, v)[1])
      if (Math.min(...ys) < top || Math.max(...ys) > bot) bad.push(`${i.what} y ${Math.min(...ys).toFixed(3)}..${Math.max(...ys).toFixed(3)}`)
    }
    expect(bad).toEqual([])
  })
})
