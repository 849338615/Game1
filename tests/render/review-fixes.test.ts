/**
 * Renderer fixes from the engine-additions review: the video pool's preload pass never evicts what it listed earlier
 * (no thrash), layer uniforms are packed without per-frame garbage, and CCTV labels format a stamp once a second.
 * Runs in Node with a fake video element.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ResolvedLayer } from '../../src/core/contracts'
import { StampClock } from '../../src/render/cctv'
import { LayerSet, layerRect } from '../../src/render/layers'
import { VideoPool } from '../../src/render/video'

class FakeVideo {
  parentNode: FakeHolder | null = null
  style = {}
  loop = false
  muted = false
  defaultMuted = false
  playsInline = false
  preload = ''
  controls = false
  disablePictureInPicture = false
  tabIndex = 0
  readyState = 0
  currentTime = 0
  videoWidth = 0
  crossOrigin: string | null = null
  private _src = ''
  srcSets = 0
  loads = 0
  get src(): string { return this._src }
  set src(v: string) { this._src = v; this.srcSets++; counts.srcSets++ }
  addEventListener(): void {}
  removeEventListener(): void {}
  setAttribute(): void {}
  removeAttribute(name: string): void { if (name === 'src') this._src = '' }
  load(): void { this.loads++; counts.loads++ }
  pause(): void {}
  play(): Promise<void> { return Promise.resolve() }
  remove(): void { this.parentNode = null }
}
class FakeHolder {
  appendChild(el: FakeVideo): FakeVideo { el.parentNode = this; return el }
}
const counts = { srcSets: 0, loads: 0 }

describe('VideoPool.preloadList', () => {
  const g = globalThis as unknown as { document?: unknown }
  let saved: unknown
  beforeEach(() => {
    saved = g.document
    g.document = { createElement: () => new FakeVideo() }
    counts.srcSets = 0
    counts.loads = 0
  })
  afterEach(() => { g.document = saved })

  const held = (pool: VideoPool) => pool.list().map(e => e.path).sort()

  it('keeps the head of an over-long list (exit clips) and skips the tail; a repeat pass loads nothing', () => {
    const pool = new VideoPool(new FakeHolder() as unknown as HTMLElement, 6)
    pool.acquire('loop.mp4', { loop: true }) // the view's pinned loop
    const exits = ['e1.mp4', 'e2.mp4', 'e3.mp4', 'e4.mp4']
    const story = ['s1.mp4', 's2.mp4', 's3.mp4', 's4.mp4', 's5.mp4']
    const plan = ['loop.mp4', ...exits, ...story]
    pool.preloadList(plan)
    expect(held(pool)).toEqual(['e1.mp4', 'e2.mp4', 'e3.mp4', 'e4.mp4', 'loop.mp4', 's1.mp4'])
    const before = { ...counts }
    for (let i = 0; i < 3; i++) pool.preloadList(plan)
    expect(counts).toEqual(before)
    expect(held(pool)).toEqual(['e1.mp4', 'e2.mp4', 'e3.mp4', 'e4.mp4', 'loop.mp4', 's1.mp4'])
  })
  it('one video over the free slots: no cyclic reloads on repeat passes', () => {
    const pool = new VideoPool(new FakeHolder() as unknown as HTMLElement, 6)
    pool.acquire('loop.mp4', { loop: true })
    const plan = ['v1.mp4', 'v2.mp4', 'v3.mp4', 'v4.mp4', 'v5.mp4', 'v6.mp4']
    pool.preloadList(plan)
    const before = { ...counts }
    pool.preloadList(plan)
    pool.preloadList(plan)
    expect(counts).toEqual(before)
    expect(pool.get('v6.mp4')).toBeUndefined()
  })
  it('evicts entries of an older view, and a lower-priority entry for a higher-priority new one', () => {
    const pool = new VideoPool(new FakeHolder() as unknown as HTMLElement, 4)
    pool.preloadList(['old1.mp4', 'old2.mp4', 'old3.mp4', 'low.mp4'])
    pool.preloadList(['high1.mp4', 'high2.mp4', 'high3.mp4', 'low.mp4'])
    expect(held(pool)).toEqual(['high1.mp4', 'high2.mp4', 'high3.mp4', 'low.mp4'])
    // a new head item takes the slot of the tail item (one eviction, no cascade through the list)
    const before = { ...counts }
    pool.preloadList(['top.mp4', 'high1.mp4', 'high2.mp4', 'high3.mp4', 'low.mp4'])
    expect(held(pool)).toEqual(['high1.mp4', 'high2.mp4', 'high3.mp4', 'top.mp4'])
    expect(counts.srcSets - before.srcSets).toBe(1)
  })
  it('never evicts a pinned entry; with every slot pinned the list is skipped', () => {
    const pool = new VideoPool(new FakeHolder() as unknown as HTMLElement, 2)
    pool.acquire('a.mp4')
    pool.acquire('b.mp4')
    pool.preloadList(['c.mp4'])
    expect(held(pool)).toEqual(['a.mp4', 'b.mp4'])
  })
})

describe('LayerSet caches without going stale', () => {
  const L = (o: Partial<ResolvedLayer> & { id: string }): ResolvedLayer => ({ kind: 'light', active: true, ...o }) as ResolvedLayer
  it('reuses the draw order between frames and rebuilds it after update, prune and inherit', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a' }), L({ id: 'b', out: 1 })], 0, true)
    const d1 = s.drawable(0.1)
    expect(s.drawable(0.2)).toBe(d1)
    expect(d1.map(x => x.id)).toEqual(['a', 'b'])
    s.update([L({ id: 'c' }), L({ id: 'a' })], 1, false)
    expect(s.drawable(1.1).map(x => x.id)).toEqual(['c', 'a', 'b']) // b fades out last
    expect(s.drawable(2.5).map(x => x.id)).toEqual(['c', 'a']) // pruned
    const t = new LayerSet()
    t.inherit(s, 3)
    expect(t.drawable(3).map(x => x.id)).toEqual(['c', 'a'])
    s.clear()
    expect(s.drawable(3)).toEqual([])
  })
  it('packs colour and gliding rects from the cached definition (same values as layerRect)', () => {
    const beam = L({ id: 'beam', color: '#ff0000', rect: [0.05, 0.25, 0.3, 0.7], to: [0.62, 0.18, 0.9, 0.62], dur: 6 })
    const s = new LayerSet()
    s.update([beam], 0, true)
    for (const now of [0, 1.5, 3, 6, 9]) {
      const u = s.pack(now, { low: false })
      const r = layerRect(beam, now)
      for (let k = 0; k < 4; k++) expect(u.rect[k]).toBeCloseTo(r[k]!, 6)
      expect([u.col[0], u.col[1], u.col[2]]).toEqual([1, 0, 0])
    }
    // a new definition object (a re-resolve) is parsed afresh
    s.update([{ ...beam, color: '#0000ff', to: undefined }], 10, false)
    const u = s.pack(10, { low: false })
    expect([u.col[0], u.col[2]]).toEqual([0, 1])
    expect(u.rect[0]).toBeCloseTo(0.05, 6)
  })
})

describe('StampClock caches its text per second', () => {
  it('ticks once a second and flips with its phase', () => {
    const c = new StampClock('2019-01-20 04:44:00', 1000, { timeAlt: '1999-01-20 04:44:00', altEvery: 0.7 })
    expect(c.text(1000)).toBe('2019-01-20 04:44:00')
    expect(c.text(1500)).toBe('2019-01-20 04:44:00')
    expect(c.text(1800)).toBe('1999-01-20 04:44:00') // phase flip inside the same second
    expect(c.text(2100)).toBe('1999-01-20 04:44:01')
    expect(c.text(2500)).toBe('2019-01-20 04:44:01')
    expect(c.text(1000)).toBe('2019-01-20 04:44:00') // going back recomputes
  })
})
