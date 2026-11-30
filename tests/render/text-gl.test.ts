import { describe, expect, it } from 'vitest'
import { applyHomography, squareToQuad, type Pt } from '../../src/render/fit'
import {
  DEFAULT_INK, EFFECT_INK, FX, drawableTexts, fontFamilyOf, fontFrac, haloMargin, inkBlend, invert3, layerSize, parseCssColor, project3,
  quadSize, quadToSquare, revealProgress, textBounds, textMaterial, textSetKey, wrapLines, type Mat3,
} from '../../src/render/textraster'
import { RevealClock } from '../../src/render/text'
import type { TextOverlay } from '../../src/content/schema'

const Q: Pt[] = [[0.452, 0.392], [0.548, 0.39], [0.55, 0.418], [0.45, 0.42]]
const P: Pt[] = [[0.031, 0.094], [0.156, 0.154], [0.167, 0.371], [0.051, 0.388]]

describe('homography', () => {
  it('quadToSquare inverts squareToQuad (perspective quads)', () => {
    for (const q of [Q, P]) {
      const H = squareToQuad(q[0]!, q[1]!, q[2]!, q[3]!)
      const inv = quadToSquare(q)!
      expect(inv).not.toBeNull()
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5], [0.2, 0.8]] as Pt[]) {
        const [x, y] = applyHomography(H, u, v)
        const [uu, vv] = project3(inv, x, y)
        expect(uu).toBeCloseTo(u, 6)
        expect(vv).toBeCloseTo(v, 6)
      }
      // corners map to the unit square
      const c = project3(inv, q[2]![0], q[2]![1])
      expect(c[0]).toBeCloseTo(1, 6)
      expect(c[1]).toBeCloseTo(1, 6)
    }
  })
  it('degenerate quads give null', () => {
    expect(quadToSquare([[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 0.1]])).toBeNull()
    expect(quadToSquare([[0, 0]])).toBeNull()
  })
  it('invert3', () => {
    const m: Mat3 = [2, 0, 1, 0, 3, 0, 0, 0, 1]
    const i = invert3(m)!
    const id = [0, 1, 2].flatMap(r => [0, 1, 2].map(c => m[r * 3]! * i[c]! + m[r * 3 + 1]! * i[3 + c]! + m[r * 3 + 2]! * i[6 + c]!))
    expect(id.map(v => Math.round(v * 1e9) / 1e9)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1])
    expect(invert3([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeNull()
  })
})

describe('colours and materials', () => {
  it('parses CSS colours', () => {
    expect(parseCssColor('#a3201c')).toEqual([0xa3 / 255, 0x20 / 255, 0x1c / 255, 1])
    expect(parseCssColor('#fff')).toEqual([1, 1, 1, 1])
    expect(parseCssColor('rgba(29, 27, 24, 0.3)')![3]).toBeCloseTo(0.3)
    expect(parseCssColor('rgb(255 0 0 / 50%)')).toEqual([1, 0, 0, 0.5])
    expect(parseCssColor('hsl(120, 100%, 50%)')!.map(v => Math.round(v * 255))).toEqual([0, 255, 0, 255])
    expect(parseCssColor('white')).toEqual([1, 1, 1, 1])
    expect(parseCssColor('url(x)')).toBeNull()
    expect(parseCssColor(undefined)).toBeNull()
  })
  it('materials: effect presets, wear by kind, glow halo', () => {
    expect(textMaterial({}).ink).toEqual(DEFAULT_INK)
    expect(textMaterial({ effect: 'fog' }).ink).toEqual(EFFECT_INK.fog)
    expect(textMaterial({ effect: 'scratch', color: '#000' }).ink).toEqual([0, 0, 0, 1])
    const paper = textMaterial({ hand: 'print', bg: '#efe7d2' })
    const paint = textMaterial({ hand: 'print' })
    const pen = textMaterial({ hand: 'girls' })
    expect(paper.wear).toBeLessThan(pen.wear)
    expect(pen.wear).toBeLessThan(paint.wear)
    expect(paint.maxAlpha).toBeLessThan(1)
    expect(paper.maxAlpha).toBe(1)
    const glow = textMaterial({ effect: 'glow', bg: 'rgba(8, 34, 22, 0.88)' })
    expect(glow.fx).toBe(FX.glow)
    expect(glow.bg[3]).toBeCloseTo(0.88)
    expect(haloMargin(glow)).toBeGreaterThan(1)
    expect(textMaterial({ lightOnly: true, effect: 'glow' }).lightOnly).toBe(true)
  })
})

describe('layout', () => {
  it('font size as the DOM layer', () => {
    expect(fontFrac({ text: 'a', size: 0.7 })).toBe(0.7)
    expect(fontFrac({ text: 'a' })).toBeCloseTo(0.72)
    expect(fontFrac({ text: 'a\nb\nc' })).toBeCloseTo(0.24)
  })
  it('wraps CJK by character and keeps Latin runs', () => {
    const m = (s: string) => s.length * 10
    expect(wrapLines('一二三四五', 30, m)).toEqual(['一二三', '四五'])
    expect(wrapLines('a\nb', 100, m)).toEqual(['a', 'b'])
    expect(wrapLines('距高考138天', 50, m)).toEqual(['距高考', '138天'])
    expect(wrapLines('一abcdefgh', 30, m)).toEqual(['一', 'abcdefgh'])
  })
  it('quad size, bounds and layer size', () => {
    const [w, h] = quadSize(Q, 2048, 1536)
    expect(w).toBeCloseTo(0.098 * 2048, -1)
    expect(h).toBeCloseTo(0.028 * 1536, -1)
    const t = (q: Pt[], extra: Partial<TextOverlay> = {}) => ({ id: 'x', quad: q, text: 'x', ...extra }) as TextOverlay
    const b = textBounds([t(Q), t(P)])!
    expect(b[0]).toBeLessThan(0.031)
    expect(b[2]).toBeGreaterThan(0.55)
    expect(b[1]).toBeGreaterThanOrEqual(0)
    const bg = textBounds([t(Q, { effect: 'glow' })])!
    const bp = textBounds([t(Q)])!
    expect(bg[2] - bg[0]).toBeGreaterThan(bp[2] - bp[0])
    expect(textBounds([])).toBeNull()
    const s = layerSize([0, 0, 1, 1], 2048)
    expect([s.w, s.h]).toEqual([2048, 1536])
    const small = layerSize([0.4, 0.3, 0.6, 0.4], 2048)
    expect([small.w, small.h]).toEqual([Math.ceil(0.2 * 2048), Math.ceil(0.1 * 1536)])
    expect(layerSize([0, 0, 1, 1], 4096).w).toBe(2048)
  })
  it('drawable texts and keys', () => {
    const ok = { id: 'a', quad: Q, text: 'x' } as TextOverlay
    expect(drawableTexts([ok, { id: 'b', quad: [[0, 0]], text: 'x' } as unknown as TextOverlay, null as unknown as TextOverlay])).toEqual([ok])
    expect(drawableTexts(undefined)).toEqual([])
    const hands = { print: 'NotoSerifSC' }
    expect(textSetKey([ok], hands)).toBe(textSetKey([{ ...ok, when: { flag: 'x' } }], hands))
    expect(textSetKey([ok], hands)).not.toBe(textSetKey([{ ...ok, text: 'y' }], hands))
    expect(textSetKey([{ ...ok, hand: 'print' }], hands)).not.toBe(textSetKey([{ ...ok, hand: 'print' }], { print: 'Other' }))
    expect(fontFamilyOf('print', hands)).toContain('"NotoSerifSC"')
    expect(fontFamilyOf(undefined, hands)).toContain('serif')
  })
})

describe('ink blend (shader inkOn)', () => {
  const ink = (c: string, a = 1): [number, number, number, number] => { const p = parseCssColor(c)!; const k = p[3] * a; return [p[0] * k, p[1] * k, p[2] * k, k] }
  it('alpha 0 leaves the surface alone', () => {
    expect(inkBlend([0.5, 0.4, 0.3], [0, 0, 0, 0], 0.5, 0.5)).toEqual([0.5, 0.4, 0.3])
  })
  it('dark ink darkens and keeps the paper texture', () => {
    const fibreHi = inkBlend([0.88, 0.86, 0.82], ink('#1d1b18', 0.85), 0.8, 0.8)
    const fibreLo = inkBlend([0.72, 0.7, 0.67], ink('#1d1b18', 0.85), 0.8, 0.8)
    expect(Math.max(...fibreHi)).toBeLessThan(0.3)
    expect(fibreHi[0]).toBeGreaterThan(fibreLo[0])
  })
  it('a shadow falling across the wall falls across the paint', () => {
    const lit = inkBlend([0.7, 0.7, 0.7], ink('#f3e6c4'), 0.7, 0.6)
    const shadow = inkBlend([0.35, 0.35, 0.35], ink('#f3e6c4'), 0.35, 0.6)
    expect(shadow[0]).toBeLessThan(lit[0] * 0.75)
  })
  it('light paint on a dark surface is lighter than the surface but dimmed by the low light', () => {
    const r = inkBlend([0.15, 0.15, 0.15], ink('#ffffff'), 0.15, 0.15)
    expect(r[0]).toBeGreaterThan(0.4)
    expect(r[0]).toBeLessThan(0.75)
  })
  it('full-strength paint in good light keeps its colour', () => {
    const r = inkBlend([0.6, 0.6, 0.6], ink('#a3201c'), 0.6, 0.6)
    expect(r[0]).toBeCloseTo(0xa3 / 255, 1)
    expect(r[1]).toBeLessThan(0.2)
  })
})

describe('reveal clock', () => {
  it('plays once per view and overlay', () => {
    const c = new RevealClock()
    const t = { id: 'fog', reveal: 2 }
    expect(c.progress('V', t, 10)).toBe(0)
    expect(c.progress('V', { id: 'plain' }, 10)).toBe(1)
    c.start('V', [t, { id: 'plain' }], 10)
    expect(c.progress('V', t, 11)).toBeCloseTo(0.5)
    c.start('V', [t], 50)
    expect(c.progress('V', t, 12)).toBe(1)
    expect(c.progress('W', t, 12)).toBe(0)
    expect(c.keys()).toEqual(['V|fog'])
    expect(revealProgress(null, 1, 5)).toBe(0)
    expect(revealProgress(4, 0, 5)).toBe(1)
  })
})
