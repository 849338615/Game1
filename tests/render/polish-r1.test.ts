/**
 * Polish round 1 (engine): layers ramping in when a view comes out of a clip, the image-mode dark level for clip
 * ramps, and the end crossfade that overlaps a clip's last frames.
 */
import { describe, expect, it } from 'vitest'
import type { ResolvedLayer } from '../../src/core/contracts'
import { LayerSet, layerAlpha } from '../../src/render/layers'
import { darkGradeLum, equivalentDarkLevel, meanLum } from '../../src/render/darkmatch'
import { END_OVERLAP_MAX, endFadeMs, endOverlapSec } from '../../src/render/director'

const L = (l: Partial<ResolvedLayer> & { id: string }): ResolvedLayer => ({ kind: 'snow', active: true, ...l } as ResolvedLayer)
const alpha = (s: LayerSet, id: string, now: number) => layerAlpha(s.states.get(id)!, now)

describe('LayerSet.arrive', () => {
  it('ramps active layers in from nothing over their in, capped', () => {
    const s = new LayerSet()
    s.update([L({ id: 'snow' }), L({ id: 'frost', kind: 'frost', in: 8 }), L({ id: 'strobe', kind: 'light', in: 0 })], 0, true)
    expect(alpha(s, 'snow', 0)).toBe(1)
    s.arrive(10, 0.4)
    expect(alpha(s, 'snow', 10)).toBe(0)
    expect(alpha(s, 'snow', 10.2)).toBeCloseTo(0.5, 6)
    expect(alpha(s, 'snow', 10.4)).toBe(1)
    // a slow frost grows within the cap, not over its own 8 s
    expect(alpha(s, 'frost', 10.2)).toBeCloseTo(0.5, 6)
    expect(alpha(s, 'frost', 10.4)).toBe(1)
    // in 0 still shows at once
    expect(alpha(s, 'strobe', 10)).toBe(1)
  })

  it('hides layers that are off or fading out at once, and restarts glides', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a' }), L({ id: 'b', active: false }), L({ id: 'c' })], 0, true)
    s.update([L({ id: 'a' }), L({ id: 'b', active: false })], 1)
    expect(alpha(s, 'c', 1.1)).toBeGreaterThan(0)
    s.arrive(1.1, 0.4)
    expect(s.states.has('c')).toBe(false)
    expect(alpha(s, 'b', 1.1)).toBe(0)
    expect(s.states.get('a')!.activatedAt).toBe(1.1)
  })

  it('a later flip uses the layer\'s own ramps again', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a', in: 2, out: 1 })], 0, true)
    s.arrive(5, 0.4)
    s.update([L({ id: 'a', in: 2, out: 1, active: false })], 6)
    expect(alpha(s, 'a', 6.5)).toBeCloseTo(0.5, 6)
    s.update([L({ id: 'a', in: 2, out: 1 })], 7)
    expect(alpha(s, 'a', 8)).toBeCloseTo(0.5, 6)
  })
})

describe('image-mode dark level for clip ramps', () => {
  const thumb = (fn: (i: number) => [number, number, number], n = 64) => {
    const out = new Uint8ClampedArray(n * 4)
    for (let i = 0; i < n; i++) { const [r, g, b] = fn(i); out.set([r, g, b, 255], i * 4) }
    return out
  }
  const lit = thumb(i => [60 + (i * 3) % 150, 70 + (i * 5) % 140, 80 + (i * 7) % 120])
  const gradeTo = (src: Uint8ClampedArray, level: number) => {
    // a grey "dark picture" whose luminance is the grade's at `level`
    return thumb(i => {
      const y = darkGradeLum(src[i * 4]! / 255, src[i * 4 + 1]! / 255, src[i * 4 + 2]! / 255, level) * 255
      return [y, y, y]
    })
  }

  it('darkGradeLum darkens monotonically with the level', () => {
    let prev = Infinity
    for (let l = 0; l <= 1.03; l += 0.05) {
      const v = darkGradeLum(0.5, 0.45, 0.4, l)
      expect(v).toBeLessThan(prev)
      prev = v
    }
  })

  it('recovers the level whose grade matches the dark picture', () => {
    for (const level of [0.4, 0.6, 0.88, 0.95]) {
      expect(equivalentDarkLevel(lit, gradeTo(lit, level))).toBeCloseTo(level, 1)
    }
  })

  it('clamps at both ends', () => {
    expect(equivalentDarkLevel(lit, thumb(() => [255, 255, 255]))).toBe(0)
    expect(equivalentDarkLevel(lit, thumb(() => [0, 0, 0]))).toBeGreaterThan(1)
    expect(meanLum(thumb(() => [255, 255, 255]))).toBeCloseTo(1, 6)
  })
})

describe('end crossfade overlap', () => {
  it('a short endFade overlaps the clip end; a long one or a hard cut does not', () => {
    expect(endOverlapSec(undefined)).toBeCloseTo(endFadeMs(undefined) / 1000, 6)
    expect(endOverlapSec({ endFade: 0.3 })).toBe(0.3)
    expect(endOverlapSec({ endFade: END_OVERLAP_MAX + 0.01 })).toBe(0)
    expect(endOverlapSec({ endFade: 0.6 })).toBe(0)
    expect(endOverlapSec({ endFade: 0 })).toBe(0)
  })
})
