import { describe, expect, it, vi } from 'vitest'
import {
  applyHomography, backingSize, computeFit, coverToFrame, frameToCover, frameToScreen, quadMatrix3d, screenToFrame,
  squareToQuad, visibleFrame, type ParallaxMap,
} from '../../src/render/fit'
import { ByteLru } from '../../src/render/lru'
import { QualityController } from '../../src/render/quality'
import { Effects } from '../../src/render/effects'
import { formatStamp, parseStamp } from '../../src/render/cctv'
import { regionMapping } from '../../src/render/scene'
import { SampleGrid } from '../../src/render/grid'
import { Flashlight } from '../../src/render/flashlight'
import { MAX_OFFSET, OVERSCAN_ZOOM, ParallaxMotion } from '../../src/render/parallax'
import { isMapPath, isVideoPath, isImagePath } from '../../src/render/video'

describe('cover fit', () => {
  it('fills a wide iPad screen and crops top/bottom', () => {
    const f = computeFit(1180, 820)
    expect(f.fw).toBe(1180)
    expect(f.fh).toBeCloseTo(885, 5)
    expect(f.ox).toBe(0)
    expect(f.oy).toBeCloseTo(-32.5, 5)
    const [, y0, , y1] = visibleFrame(f)
    expect(y0).toBeCloseTo(0.0367, 3)
    expect(y1).toBeCloseTo(0.9633, 3)
  })
  it('crops the sides on a tall screen', () => {
    const f = computeFit(800, 900)
    expect(f.fh).toBe(900)
    expect(f.fw).toBe(1200)
    expect(f.ox).toBe(-200)
  })
  it('round-trips screen ↔ frame without parallax', () => {
    const f = computeFit(1180, 820)
    const id: ParallaxMap = { zoom: 1, ox: 0, oy: 0 }
    const p = screenToFrame(f, id, 590, 410)!
    expect(p[0]).toBeCloseTo(0.5)
    expect(p[1]).toBeCloseTo(0.5)
    const s = frameToScreen(f, id, 0.25, 0.75)
    const back = screenToFrame(f, id, s[0], s[1])!
    expect(back[0]).toBeCloseTo(0.25)
    expect(back[1]).toBeCloseTo(0.75)
  })
  it('returns null outside the frame', () => {
    const f = computeFit(800, 900)
    expect(screenToFrame(f, { zoom: 1, ox: 0, oy: 0 }, 400, 450)).not.toBeNull()
    // contain-style screens never happen with cover, but a point beyond the frame must still be rejected
    expect(screenToFrame(f, { zoom: 1, ox: 0, oy: 0 }, 400, 2000)).toBeNull()
  })
})

describe('parallax mapping', () => {
  const depth = new SampleGrid(2, 2, new Float32Array([0, 1, 0.2, 0.9]))
  it('inverts the depth displacement', () => {
    const p: ParallaxMap = { zoom: OVERSCAN_ZOOM, ox: 0.015, oy: -0.01, depth }
    for (const [x, y] of [[0.1, 0.1], [0.5, 0.5], [0.8, 0.3], [0.95, 0.9]] as [number, number][]) {
      const [fx, fy] = coverToFrame(p, x, y)
      const [cx, cy] = frameToCover(p, fx, fy)
      expect(cx).toBeCloseTo(x, 4)
      expect(cy).toBeCloseTo(y, 4)
    }
  })
  it('never samples outside the frame at the maximum offset', () => {
    const p: ParallaxMap = { zoom: OVERSCAN_ZOOM, ox: MAX_OFFSET, oy: MAX_OFFSET * 0.7, depth: new SampleGrid(1, 1, new Float32Array([1])) }
    for (const c of [0, 1]) {
      const [fx, fy] = coverToFrame(p, c, c)
      expect(fx).toBeGreaterThanOrEqual(0)
      expect(fx).toBeLessThanOrEqual(1)
      expect(fy).toBeGreaterThanOrEqual(0)
      expect(fy).toBeLessThanOrEqual(1)
    }
    const q: ParallaxMap = { ...p, ox: -MAX_OFFSET, oy: -MAX_OFFSET * 0.7 }
    for (const c of [0, 1]) {
      const [fx, fy] = coverToFrame(q, c, c)
      expect(fx).toBeGreaterThanOrEqual(0)
      expect(fy).toBeLessThanOrEqual(1)
    }
  })
  it('uses a half-strength global shift for video', () => {
    const [fx] = coverToFrame({ zoom: 1, ox: 0.01, oy: 0, global: true }, 0.5, 0.5)
    expect(fx).toBeCloseTo(0.505)
  })
  it('parallax motion stays within the clamp and ramps with gain', () => {
    const m = new ParallaxMotion()
    m.setInput(5, -5)
    for (let i = 0; i < 300; i++) m.update(i / 60, 1 / 60)
    expect(Math.abs(m.x)).toBeLessThanOrEqual(MAX_OFFSET + 1e-9)
    expect(Math.abs(m.y)).toBeLessThanOrEqual(MAX_OFFSET + 1e-9)
    m.setGain(0, 0.05)
    for (let i = 0; i < 120; i++) m.update(5 + i / 60, 1 / 60)
    expect(Math.abs(m.x)).toBeLessThan(1e-4)
  })
})

describe('backing store', () => {
  it('uses CSS size × min(dpr, 2) × quality', () => {
    expect(backingSize(1180, 820, 2, 1)).toEqual([2360, 1640])
    expect(backingSize(1180, 820, 3, 1)).toEqual([2360, 1640])
    expect(backingSize(1180, 820, 2, 0.75)).toEqual([1770, 1230])
    expect(backingSize(1180, 820, 2, 0.55)).toEqual([1298, 902])
  })
  it('caps the width at 2560 device px', () => {
    const [w, h] = backingSize(1366, 1024, 2, 1)
    expect(w).toBe(2560)
    expect(h).toBe(Math.round(2048 * (2560 / 2732)))
  })
})

describe('homography / matrix3d', () => {
  it('maps the unit square onto the quad corners', () => {
    const q: [number, number][] = [[10, 20], [200, 30], [190, 150], [20, 140]]
    const H = squareToQuad(q[0]!, q[1]!, q[2]!, q[3]!)
    const corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
    corners.forEach(([u, v], i) => {
      const [x, y] = applyHomography(H, u, v)
      expect(x).toBeCloseTo(q[i]![0], 6)
      expect(y).toBeCloseTo(q[i]![1], 6)
    })
  })
  it('produces an affine matrix for a rectangle', () => {
    const m = quadMatrix3d(100, 50, [[10, 10], [110, 10], [110, 60], [10, 60]])!
    expect(m).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,10,10,0,1)')
  })
  it('matrix3d applied to the box corners hits the quad', () => {
    const q: [[number, number], [number, number], [number, number], [number, number]] = [[100, 80], [400, 120], [380, 300], [90, 260]]
    const m = quadMatrix3d(300, 180, q)!
    const v = m.slice(9, -1).split(',').map(Number)
    const apply = (x: number, y: number) => {
      const X = v[0]! * x + v[4]! * y + v[12]!
      const Y = v[1]! * x + v[5]! * y + v[13]!
      const W = v[3]! * x + v[7]! * y + v[15]!
      return [X / W, Y / W]
    }
    const pts = [apply(0, 0), apply(300, 0), apply(300, 180), apply(0, 180)]
    pts.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(q[i]![0], 4)
      expect(p[1]).toBeCloseTo(q[i]![1], 4)
    })
  })
})

describe('byte LRU', () => {
  it('evicts least-recently-used unpinned entries over budget', () => {
    const evicted: string[] = []
    const l = new ByteLru<number>(100, k => evicted.push(k))
    l.set('a', 1, 40)
    l.set('b', 2, 40)
    l.get('a')
    l.set('c', 3, 40)
    expect(evicted).toEqual(['b'])
    expect(l.bytes).toBe(80)
  })
  it('never evicts pinned entries and trims on unpin', () => {
    const evicted: string[] = []
    const l = new ByteLru<number>(50, k => evicted.push(k))
    l.set('a', 1, 40, true)
    l.set('b', 2, 40, true)
    expect(evicted).toEqual([])
    expect(l.delete('a')).toBe(false)
    l.unpin('a')
    expect(evicted).toEqual(['a'])
    expect(l.has('b')).toBe(true)
  })
})

describe('quality controller', () => {
  it('steps down after sustained slow frames and back up after a long good run', () => {
    const q = new QualityController({ downAfter: 1000, upAfter: 3000, cooldown: 500, blockFor: 0 })
    let t = 1000
    for (let i = 0; i < 40; i++) { t += 33; q.sample(33, t) }
    expect(q.level).toBe('medium')
    for (let i = 0; i < 60; i++) { t += 33; q.sample(33, t) }
    expect(q.level).toBe('low')
    for (let i = 0; i < 600; i++) { t += 16.7; q.sample(16.7, t) }
    expect(q.level).not.toBe('low')
  })
  it('blocks re-raising a level that just proved too slow', () => {
    const q = new QualityController({ downAfter: 500, upAfter: 1000, cooldown: 100, blockFor: 60000 })
    let t = 1000
    for (let i = 0; i < 20; i++) { t += 33; q.sample(33, t) }
    expect(q.level).toBe('medium')
    for (let i = 0; i < 300; i++) { t += 16.7; q.sample(16.7, t) }
    expect(q.level).toBe('medium')
  })
  it('ignores hiccups and fixed modes', () => {
    const q = new QualityController()
    q.setMode('low')
    expect(q.sample(500, 10)).toBe(false)
    expect(q.scale).toBe(0.55)
    q.setMode('auto')
    expect(q.sample(1000, 20)).toBe(false)
  })
})

describe('effects', () => {
  it('resolves by timer and keeps fadeOut black until fadeIn', async () => {
    vi.useFakeTimers()
    let now = 0
    const fx = new Effects(() => now)
    let done = false
    void fx.start('fadeOut', 300).then(() => { done = true })
    now = 150
    expect(fx.sample(now).fade).toBeGreaterThan(0.2)
    now = 300
    await vi.advanceTimersByTimeAsync(300)
    expect(done).toBe(true)
    expect(fx.sample(now + 5000).fade).toBe(1)
    void fx.start('fadeIn', 200)
    now = 400
    expect(fx.sample(now).fade).toBeLessThan(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(fx.sample(now + 1000).fade).toBe(0)
    vi.useRealTimers()
  })
  it('produces the per-kind uniforms', () => {
    let now = 0
    const fx = new Effects(() => now)
    void fx.start('flash', 300)
    void fx.start('breath', 2000)
    void fx.start('heartbeat', 2000)
    void fx.start('blackout', 1000)
    now = 40
    const u = fx.sample(now)
    expect(u.white).toBeGreaterThan(0.3)
    expect(u.fade).toBe(1)
    now = 600
    const v = fx.sample(now)
    expect(v.breath).toBeGreaterThan(0.5)
    expect(v.breathT).toBeCloseTo(0.3)
    fx.clear()
  })
})

describe('cctv timestamp', () => {
  it('parses and ticks a dated stamp', () => {
    const s = parseStamp('2019-01-19 02:13:44')!
    expect(s.dated).toBe(true)
    expect(formatStamp(s.secs + 16, true)).toBe('2019-01-19 02:14:00')
    expect(formatStamp(s.secs + 22 * 3600, true)).toBe('2019-01-20 00:13:44')
  })
  it('handles clock-only stamps and rejects free text', () => {
    const s = parseStamp('23:59:58')!
    expect(formatStamp(s.secs + 3, false)).toBe('00:00:01')
    expect(parseStamp('三楼走廊')).toBeNull()
  })
})

describe('region mapping', () => {
  it('maps a cropped region video into its region', () => {
    const m = regionMapping([0.3, 0.05, 0.75, 0.6], 648, 594)
    expect(m.full).toBe(false)
    expect(m.map[0]).toBeCloseTo(0.3)
    expect(m.map[2]).toBeCloseTo(0.45)
    expect(m.feather[0]).toBeGreaterThan(0)
  })
  it('detects a full-frame video under a non-4:3 region', () => {
    const m = regionMapping([0.6, 0.1, 0.8, 0.6], 1440, 1080)
    expect(m.full).toBe(true)
    expect(m.map).toEqual([0, 0, 1, 1])
  })
  it('extends feathering past frame edges the region touches', () => {
    const m = regionMapping([0, 0.2, 0.5, 1], 720, 864)
    expect(m.rect[0]).toBeLessThan(0)
    expect(m.rect[3]).toBeGreaterThan(1)
    expect(m.rect[1]).toBeCloseTo(0.2)
  })
  it('treats a missing region as the full frame', () => {
    const m = regionMapping(undefined, 1440, 1080)
    expect(m.full).toBe(true)
  })
})

describe('flashlight', () => {
  it('ramps on, follows its target and stays near it with wobble', () => {
    const f = new Flashlight()
    f.set({ on: true, x: 0.7, y: 0.3 })
    let b = f.update(0, 1 / 60)
    for (let i = 1; i < 60; i++) b = f.update(i / 60, 1 / 60)
    expect(b.intensity).toBeGreaterThan(0.85)
    expect(Math.abs(b.x - 0.7)).toBeLessThan(0.01)
    expect(Math.abs(b.y - 0.3)).toBeLessThan(0.01)
    f.set({ on: false })
    for (let i = 60; i < 120; i++) b = f.update(i / 60, 1 / 60)
    expect(b.intensity).toBe(0)
  })
  it('flicker produces dropouts', () => {
    const f = new Flashlight()
    f.set({ on: true, flicker: 1 })
    let min = 1
    for (let i = 0; i < 600; i++) {
      const b = f.update(i / 60, 1 / 60)
      if (i > 30) min = Math.min(min, b.intensity)
    }
    expect(min).toBeLessThan(0.7)
  })
})

describe('path classification', () => {
  it('sorts media paths', () => {
    expect(isVideoPath('assets/video/t_a.mp4')).toBe(true)
    expect(isImagePath('assets/img/a.webp')).toBe(true)
    expect(isMapPath('assets/depth/v_302_bed.png')).toBe(true)
    expect(isMapPath('assets/img/302/v_302_door.amb.png')).toBe(true)
    expect(isMapPath('assets/img/302/v_302_door.webp')).toBe(false)
  })
})
