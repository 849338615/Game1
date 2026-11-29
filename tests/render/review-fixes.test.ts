/**
 * Renderer fixes from the engine-additions review: the video pool's preload pass never evicts what it listed earlier
 * (no thrash), layer uniforms are packed without per-frame garbage, and CCTV labels format a stamp once a second.
 * Runs in Node with a fake video element.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
