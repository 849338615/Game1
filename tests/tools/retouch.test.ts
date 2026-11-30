import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RETOUCH, VIDEO_RETOUCH, fitGainOffset, keyAt, rowMedian, videoRetouchFor, type VideoOp } from '../../scripts/lib/retouch'

const ROOT = join(import.meta.dirname, '..', '..')

describe('build-time retouch (scripts/lib/retouch.ts)', () => {
  it('row median keeps a horizontal edge and drops a thin vertical stroke', () => {
    const w = 15, h = 2
    const lum = new Uint8Array(w * h)
    lum.fill(100)
    lum[7] = 240 // a 1-px stroke in row 0
    for (let x = 0; x < w; x++) lum[w + x] = 30 // row 1: a darker band (an edge between rows)
    const med = rowMedian(lum, w, h, 5)
    expect(med[7]).toBe(100)
    expect(med[w + 7]).toBe(30)
  })

  it('gain/offset fit ignores the 30 % that differs (the thing being removed)', () => {
    const src: number[] = [], dst: number[] = []
    for (let i = 0; i < 100; i++) { src.push(i); dst.push(i < 80 ? 0.5 * i + 10 : 255) }
    const [a, b] = fitGainOffset(src, dst)
    expect(a).toBeCloseTo(0.5, 2)
    expect(b).toBeCloseTo(10, 1)
  })

  it('keyframes: single polygons interpolate, multi-polygon keys hold for their frame, outside the keys nothing', () => {
    const base = { op: 'strokeFill', window: 21, thresh: 20, grow: 2, sigma: 5, poly: [[0, 0], [1, 0], [1, 1]] } as const
    const lerp: VideoOp = { ...base, poly: [[0, 0], [1, 0], [1, 1]], keys: [{ f: 0, poly: [[0, 0], [1, 0], [1, 1]] }, { f: 10, poly: [[1, 0], [2, 0], [2, 1]], scale: 2 }] }
    expect(keyAt(lerp, 5)).toEqual({ polys: [[[0.5, 0], [1.5, 0], [1.5, 1]]], scale: 1.5 })
    expect(keyAt(lerp, 11)).toBeNull()
    const multi: VideoOp = { ...base, poly: [[0, 0], [1, 0], [1, 1]], keys: [{ f: 0, polys: [[[0, 0], [1, 0], [1, 1]], [[2, 2], [3, 2], [3, 3]]] }, { f: 1, polys: [] }] }
    expect(keyAt(multi, 0)?.polys).toHaveLength(2)
    expect(keyAt(multi, 1)?.polys).toHaveLength(0)
    const still: VideoOp = { ...base, poly: [[0, 0], [1, 0], [1, 1]] }
    expect(keyAt(still, 99)).toEqual({ polys: [[[0, 0], [1, 0], [1, 1]]], scale: 1 })
  })

  it('the hanging cable is cleaned from every 302 still and door clip that shows it; its sources exist', () => {
    for (const p of ['v_302_door', 'var_302_door_nopink', 'var_302_door_slip6', 'var_302_door_slipdoor', 'v_302_right', 'var_302_right_net',
      'var_302_right_netdown', 'var_302_right_bottle', 'var_302_right_prints', 'var_302_right_dawn', 'var_302_right_dawn_bottle', 'drk_302_right_sil']) {
      expect(RETOUCH[`assets/img/${p}.webp`]?.length, p).toBeGreaterThan(0)
    }
    for (const c of ['t_door_out', 'i_locker', 's_wr_shape']) expect(videoRetouchFor(`assets/video/${c}.mp4`), c).toBeDefined()
    for (const list of [...Object.values(RETOUCH), ...Object.values(VIDEO_RETOUCH).map(v => v.ops)]) {
      for (const r of list) {
        if ('src' in r && r.src) expect(existsSync(join(ROOT, r.src)), r.src).toBe(true)
        for (const [x, y] of r.poly) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true)
      }
    }
  })
})

describe('bed 5 re-spacing (V_302_RIGHT)', () => {
  it('maps the old bunk posts onto the desks and leaves the frame edges and rows below the deck alone', async () => {
    const { bed5Wide, warpWeight } = await import('../../scripts/lib/retouch')
    expect(bed5Wide(0)).toBeCloseTo(0, 6)
    expect(bed5Wide(0.11)).toBeCloseTo(0.11, 6)
    expect(bed5Wide(0.4907)).toBeCloseTo(0.405, 6)
    expect(bed5Wide(0.6457)).toBeCloseTo(0.645, 6)
    expect(bed5Wide(0.9)).toBeCloseTo(0.9, 3)
    expect(warpWeight(0.3, 0.4555, 0.4585)).toBe(1)
    expect(warpWeight(0.6, 0.4555, 0.4585)).toBe(0)
    for (const p of ['v_302_right', 'var_302_right_net', 'var_302_right_end2a', 'var_302_right_end2b', 'drk_302_right_sil']) {
      expect(RETOUCH[`assets/img/${p}.webp`]?.some(r => r.op === 'warpX'), p).toBe(true)
    }
    expect(RETOUCH['assets/depth/v_302_right.png']?.some(r => r.op === 'warpX')).toBe(true)
    for (const c of ['l_bed6_net', 's_net_sil']) expect(videoRetouchFor(`assets/video/${c}.mp4`)?.ops.some(o => o.op === 'warpX'), c).toBe(true)
  })
})
