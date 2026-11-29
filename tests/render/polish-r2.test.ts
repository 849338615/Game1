/**
 * Polish round 2 (engine): hint chevrons that avoid the areas winning the tap, the LongCang glyph fix, the hum tube
 * pattern, the reveal dissolve for arrivals that are not the clip's end still, the start push-in / start fade, and
 * the dark-footage overlay flag.
 */
import { describe, expect, it } from 'vitest'
import { Clip as ClipSchema, SceneLayer as LayerSchema } from '../../src/content/schema'
import type { Clip } from '../../src/content/schema'
import { GLYPH_FIXES, fontFaceCss } from '../../src/core/fonts'
import { REVEAL_END_FADE, clipRef, revealOnArrival } from '../../src/core/resolve'
import { startFadeMs, startZoomOf } from '../../src/render/director'
import { chevronSpot, gridIn, zoneGrid } from '../../src/render/hints'
import { DEFAULT_RATE, patternIntensity } from '../../src/render/layers'
import type { Fit, Pt } from '../../src/render/fit'

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

describe('hint chevrons', () => {
  const fit: Fit = { w: 1180, h: 820, fw: 1180, fh: 885, ox: 0, oy: -32.5 }

  it('keeps the centre when nothing covers it', () => {
    expect(chevronSpot([100, 100], [[0, 0]], [rect(200, 200, 300, 300)])).toEqual([100, 100])
  })

  it('moves to the nearest free candidate, preferring one whose whole chevron is clear', () => {
    const block = rect(80, 80, 120, 120)
    const cands: Pt[] = [[100, 100], [100, 130], [100, 60], [100, 150]]
    // (100,130) is free but its chevron box (±5, ±12) reaches into the blocker; (100,60) is clear
    expect(chevronSpot([100, 100], cands, [block], [5, 12])).toEqual([100, 60])
    expect(chevronSpot([100, 100], cands, [block])).toEqual([100, 130])
    // all covered: the centre stays
    expect(chevronSpot([100, 100], [[90, 90]], [block])).toEqual([100, 100])
  })

  it('grids an area 9 along its longer side, 3 across', () => {
    const wide = gridIn(rect(0.35, 0.9, 0.65, 0.97))
    expect(wide).toHaveLength(27)
    expect(new Set(wide.map(p => p[0].toFixed(4))).size).toBe(9)
    const tall = gridIn(rect(0.37, 0.12, 0.64, 0.85))
    expect(new Set(tall.map(p => p[1].toFixed(4))).size).toBe(9)
    expect(tall.every(([x, y]) => x > 0.37 && x < 0.64 && y > 0.12 && y < 0.85)).toBe(true)
  })

  it('places turn candidates inside the screen zones the tap test uses', () => {
    const down = zoneGrid('down', fit)
    expect(down).toHaveLength(27)
    expect(down.every(([x, y]) => y >= 0.9 * fit.h && x >= 0.15 * fit.w && x <= 0.85 * fit.w)).toBe(true)
    expect(zoneGrid('left', fit).every(([x]) => x <= 0.12 * fit.w)).toBe(true)
    expect(zoneGrid('right', fit).every(([x]) => x >= 0.88 * fit.w)).toBe(true)
  })

  it('V_302_DOOR: the back chevron leaves the slipper row', () => {
    // h_302_sliprow [0.33,0.86,0.68,0.96] on screen at 1180×820 (cover fit, no parallax)
    const toScreen = ([x, y]: Pt): Pt => [fit.ox + x * fit.fw, fit.oy + y * fit.fh]
    const slip = rect(0.33, 0.86, 0.68, 0.96).map(toScreen)
    const s = Math.max(10, Math.min(22, fit.w * 0.016))
    const clamp = ([x, y]: Pt): Pt => [Math.min(fit.w - s * 2, Math.max(s * 2, x)), Math.min(fit.h - s * 2.5, Math.max(s * 2, y))]
    const centre = clamp(toScreen([0.5, 0.935]))
    const spot = chevronSpot(centre, zoneGrid('down', fit).map(clamp), [slip], [s * 0.8, s * 0.45])
    expect(spot).not.toEqual(centre)
    expect(spot[0] < 0.33 * fit.w - s * 0.8 || spot[0] > 0.68 * fit.w + s * 0.8).toBe(true)
    expect(spot[1]).toBeGreaterThanOrEqual(0.9 * fit.h)
  })
})

describe('LongCang glyph fix', () => {
  const hands = [{ id: 'han', font: 'LongCang' }, { id: 'girls', font: 'MaShanZheng' }]

  it('adds a later same-family face for 时 韩 敏 from Ma Shan Zheng', () => {
    const css = fontFaceCss(hands)
    const rules = css.split('\n')
    expect(rules).toHaveLength(3)
    expect(rules[1]).toContain('font-family:"LongCang"')
    expect(rules[1]).toContain('fonts/MaShanZheng.woff2')
    expect(rules[1]).toContain('unicode-range:U+65F6,U+97E9,U+654F')
    expect(rules[1]).toContain('font-display:block')
    // the main LongCang face comes first, so the fix face (declared later) wins for its characters
    expect(rules[0]).toContain('fonts/LongCang.woff2')
    expect(GLYPH_FIXES.LongCang?.[0]?.chars).toBe('时韩敏')
  })

  it('skips the fix when the replacement font is not bundled', () => {
    const css = fontFaceCss([{ id: 'han', font: 'LongCang' }])
    expect(css.match(/@font-face/g)).toHaveLength(1)
  })
})

describe('hum light pattern', () => {
  it('shimmers near full and dips rarely and briefly', () => {
    expect(DEFAULT_RATE.hum).toBe(2)
    let dips = 0
    let min = 1
    let n = 0
    for (let t = 0; t < 600; t += 0.01, n++) {
      const v = patternIntensity('hum', undefined, t, 7)
      if (v < 0.9) dips++
      else min = Math.min(min, v)
      expect(v).toBeGreaterThanOrEqual(0.72)
      expect(v).toBeLessThanOrEqual(1)
    }
    expect(min).toBeGreaterThanOrEqual(0.92)
    // 1 slot in 20 at 2 Hz, dipping for 0.3 of the slot: about 1.5 % of the time
    expect(dips / n).toBeGreaterThan(0.005)
    expect(dips / n).toBeLessThan(0.03)
  })

  it('is a valid layer pattern', () => {
    expect(LayerSchema.safeParse({ id: 'tube', kind: 'light', rect: [0.355, 0.02, 0.665, 0.06], pattern: 'hum', glow: 0.3 }).success).toBe(true)
  })
})

describe('clip fields: dark, startZoom, startFade', () => {
  const base: Clip = { id: 'S_X', kind: 'story', file: 'assets/video/x.mp4', duration: 4, to: 'V_A' }

  it('validates and resolves them', () => {
    expect(ClipSchema.safeParse({ ...base, dark: true, startZoom: 1.032, startFade: 0.4 }).success).toBe(true)
    expect(ClipSchema.safeParse({ ...base, startZoom: 1.5 }).success).toBe(false)
    const ref = clipRef({ S_X: { ...base, dark: true, startZoom: 1.032, startFade: 0.4 } }, { clip: 'S_X' })!
    expect(ref.dark).toBe(true)
    expect(ref.startZoom).toBe(1.032)
    expect(ref.startFade).toBe(0.4)
    const plain = clipRef({ S_X: base }, { clip: 'S_X' })!
    expect('dark' in plain || 'startZoom' in plain || 'startFade' in plain).toBe(false)
  })

  it('times the start dissolve and clamps the push-in', () => {
    expect(startFadeMs({})).toBe(150)
    expect(startFadeMs({ startFade: 0.4 })).toBe(400)
    expect(startFadeMs({ startFade: 0 })).toBe(0)
    expect(startZoomOf({})).toBe(1)
    expect(startZoomOf({ startZoom: 1.02 })).toBe(1.02)
    expect(startZoomOf({ startZoom: 3 })).toBe(1.1)
  })
})

describe('revealOnArrival', () => {
  const ref = { id: 'T_ST_UP_FAST', file: 'f.mp4', duration: 2 }

  it('holds and dissolves slowly when the arrival is not the still the clip ends on', () => {
    expect(revealOnArrival(ref, 'assets/img/v_st_up.webp', 'assets/img/var_st_up_6f_open.webp').endFade).toBe(REVEAL_END_FADE)
    expect(revealOnArrival({ ...ref, endFade: 0.9 }, 'a.webp', 'b.webp').endFade).toBe(0.9)
  })

  it('leaves matching arrivals, unknown end stills and hard cuts alone', () => {
    expect(revealOnArrival(ref, 'a.webp', 'a.webp')).toBe(ref)
    expect(revealOnArrival(ref, undefined, 'a.webp')).toBe(ref)
    expect(revealOnArrival({ ...ref, endFade: 0 }, 'a.webp', 'b.webp').endFade).toBe(0)
  })
})
