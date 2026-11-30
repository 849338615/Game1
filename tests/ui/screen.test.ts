/**
 * Phones in landscape: the short-screen breakpoint, the HUD's use of the renderer's side gutters, and the document
 * reader's reading sizes (src/ui/logic/screen.ts).
 */
import { describe, expect, it } from 'vitest'
import {
  BODY_TEXT_PX, clampZoomW, cssPx, GUTTER_MIN, gutterLayout, isShortScreen, MIN_TEXT_PX, readingLayout, zoomRange,
} from '../../src/ui/logic/screen'
import { paperAspect, paperMaxW } from '../../src/ui/logic/layout'

describe('short screens', () => {
  it('phones in landscape are short, iPads are not', () => {
    for (const h of [320, 343, 360, 375, 393, 412, 430]) expect(isShortScreen(h), String(h)).toBe(true)
    for (const h of [744, 768, 820, 1024]) expect(isShortScreen(h), String(h)).toBe(false)
    expect(isShortScreen(0)).toBe(false)
    expect(isShortScreen(NaN)).toBe(false)
  })
})

describe('HUD in the side gutters', () => {
  it('stays in the corners without wide gutters (iPad, narrow gutters)', () => {
    expect(gutterLayout({ gutter: null, frameLeft: 0, frameRight: 0, sal: 0, sar: 0 })).toEqual({ left: false, right: false, leftW: 0, rightW: 0 })
    expect(gutterLayout({ gutter: 'narrow', frameLeft: 48, frameRight: 48, sal: 0, sar: 0 }).right).toBe(false)
    // a wide gutter that the renderer did not flag is not used either
    expect(gutterLayout({ gutter: undefined, frameLeft: 120, frameRight: 120, sal: 0, sar: 0 }).left).toBe(false)
  })
  it('moves into wide gutters, minus the safe area (iPhone 15 landscape: 126 px gutters, 59 px insets)', () => {
    const g = gutterLayout({ gutter: 'wide', frameLeft: 126.5, frameRight: 126.5, sal: 59, sar: 59 })
    expect(g).toEqual({ left: true, right: true, leftW: 67, rightW: 67 })
  })
  it('decides per side: a gutter mostly under a camera cut-out keeps that side in the corner', () => {
    const g = gutterLayout({ gutter: 'wide', frameLeft: 90, frameRight: 90, sal: 60, sar: 0 })
    expect(g.left).toBe(false)
    expect(g.leftW).toBe(0)
    expect(g.right).toBe(true)
    expect(g.rightW).toBe(90)
  })
  it('needs a full 44 px tap target', () => {
    expect(gutterLayout({ gutter: 'wide', frameLeft: GUTTER_MIN, frameRight: GUTTER_MIN - 1, sal: 0, sar: 0 })).toMatchObject({ left: true, right: false })
  })
  it('reads computed CSS lengths', () => {
    expect(cssPx('126.5px')).toBe(126.5)
    expect(cssPx(' 59px ')).toBe(59)
    expect(cssPx('')).toBe(0)
    expect(cssPx(undefined)).toBe(0)
    expect(cssPx('auto')).toBe(0)
  })
})

describe('document reader on a phone', () => {
  const BASE_FS: Record<string, number> = { laminated: 3.5, ledger: 1.95, card: 3.3, slip: 3.5, old: 3.4 }
  const layout = (paper: string, stageW: number, stageH: number, minSize: number) =>
    readingLayout({ stageW, stageH, aspect: paperAspect(paper), maxW: paperMaxW(paper), baseFs: BASE_FS[paper], minSize, pad: 10 })

  it('the rules sheet on an iPhone SE (667x375): (nearly) fitted to the width, the smallest hand at least 11 px', () => {
    // the reader's scroller: the screen minus the bottom bar
    const l = layout('laminated', 667, 311, 0.56)
    expect(l.page.w).toBeLessThan(230)
    expect(l.read.w).toBeGreaterThanOrEqual(640)
    expect(l.read.w).toBeLessThanOrEqual(647)
    const px = (size: number) => (l.read.w * 3.5 / 100) * size
    expect(px(0.56)).toBeGreaterThanOrEqual(MIN_TEXT_PX)
    // the 仃 line (r_hanC, size 0.7) and the printed rules (0.72)
    expect(px(0.7)).toBeGreaterThanOrEqual(BODY_TEXT_PX)
    expect(px(0.72)).toBeGreaterThanOrEqual(BODY_TEXT_PX)
  })
  it('the rules sheet on the first iPhone SE (568x320): a hair over the width is fitted to the width', () => {
    const l = layout('laminated', 568, 256, 0.56)
    expect(l.read.w).toBe(548)
  })
  it('on a larger phone the reading size stops at comfortable type instead of filling the width (iPhone 15)', () => {
    const l = layout('laminated', 734, 330, 0.56)
    expect(l.read.w).toBeLessThan(714)
    expect(l.read.w).toBe(Math.floor(l.legibleW * 1.15))
    expect((l.read.w * 3.5 / 100) * 0.56).toBeGreaterThanOrEqual(12)
  })
  it('the ledger (small base type) may run a little wider than the screen, never more than 1.3x', () => {
    const l = layout('ledger', 667, 311, 0.8)
    expect(l.read.w).toBeGreaterThan(647)
    expect(l.read.w).toBeLessThanOrEqual(Math.ceil(647 * 1.3))
    expect((l.read.w * 1.95 / 100) * 0.8).toBeGreaterThanOrEqual(MIN_TEXT_PX - 0.01)
    expect(l.read.h).toBe(Math.floor(l.read.w / paperAspect('ledger')))
  })
  it('a page already legible as a whole is not enlarged (the window slip)', () => {
    const l = layout('slip', 852, 330, 0.8)
    expect(l.read).toEqual(l.page)
  })
  it('zoom runs from the whole page to 2.5x the reading size', () => {
    const l = layout('laminated', 667, 311, 0.56)
    const r = zoomRange(l)
    expect(r.min).toBe(l.page.w)
    expect(r.max).toBeCloseTo(l.read.w * 2.5)
    expect(clampZoomW(10, l)).toBe(l.page.w)
    expect(clampZoomW(1e6, l)).toBe(Math.round(l.read.w * 2.5))
    expect(clampZoomW(NaN, l)).toBe(l.read.w)
  })
  it('degrades without a stage or with odd input', () => {
    const l = readingLayout({ stageW: NaN, stageH: 0, aspect: 0, maxW: 0, baseFs: NaN, minSize: 0 })
    expect(l.page.w).toBeGreaterThanOrEqual(0)
    expect(Number.isFinite(l.read.w)).toBe(true)
  })
})
