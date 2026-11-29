/**
 * WP-PRES render additions (docs/ENGINE_ADDITIONS.md P1–P6): scene layers, text overlay extras, dark glow,
 * CCTV stamps / split geometry, clip end fade and the walk focus. Pure logic plus the text layer against a tiny
 * fake DOM (vitest runs in Node).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedLayer, ResolvedView } from '../../src/core/contracts'
import {
  LAYER_DEFAULTS, LayerSet, MAX_LAYERS, layerAlpha, layerRect, packLayers, parseHexColor, patternIntensity, seedOf,
  insideArea, type LayerState,
} from '../../src/render/layers'
import { StampClock, splitViewport } from '../../src/render/cctv'
import { darkOf, glowOf, rampDarkness, specForCctv, specFromView, specSignature } from '../../src/render/scene'
import { fadeMsOf, focusUv, zoomOffset } from '../../src/render/math'
import { computeFit } from '../../src/render/fit'
import { endFadeMs } from '../../src/render/director'
import { REVEAL_HIDDEN, REVEAL_SHOWN, TextLayer, cssColor, revealSec, textClass, textGroup } from '../../src/render/text'
import { resetWarnings } from '../../src/render/log'

const L = (l: Partial<ResolvedLayer> & { id: string }): ResolvedLayer => ({ kind: 'light', active: true, ...l } as ResolvedLayer)

function state(layer: ResolvedLayer, over: Partial<LayerState> = {}): LayerState {
  return { id: layer.id, layer, active: true, changedAt: 0, from: 0, activatedAt: 0, removed: false, seed: 3, order: 0, ...over }
}

function view(extra: Partial<ResolvedView> = {}): ResolvedView {
  return {
    id: 'V', locationId: 'L', kind: 'scene', yaw: 0, still: 'a.webp', dark: { mode: 'shader', level: 0.9 }, lightOnly: [],
    parallax: 1, turns: {}, exits: [], hotspots: [], text: [], feeds: [], ...extra,
  }
}

// ================================================================ layers (P2)

describe('layer patterns', () => {
  it('steady and dead are constant 1', () => {
    for (const t of [0, 0.37, 5.2]) {
      expect(patternIntensity('steady', undefined, t)).toBe(1)
      expect(patternIntensity(undefined, undefined, t)).toBe(1)
      expect(patternIntensity('dead', 7, t)).toBe(1)
    }
  })
  it('strobe is a square wave at `rate` Hz', () => {
    expect(patternIntensity('strobe', 10, 0.01)).toBe(1)
    expect(patternIntensity('strobe', 10, 0.06)).toBe(0)
    expect(patternIntensity('strobe', 10, 0.11)).toBe(1)
    expect(patternIntensity('strobe', 2, 0.3)).toBe(0)
  })
  it('pulse is a 0..1 sine', () => {
    expect(patternIntensity('pulse', 1, 0)).toBeCloseTo(0.5, 6)
    expect(patternIntensity('pulse', 1, 0.25)).toBeCloseTo(1, 6)
    expect(patternIntensity('pulse', 1, 0.75)).toBeCloseTo(0, 6)
  })
  it('flicker is deterministic per (t, seed), stays in 0..1 and has dropouts', () => {
    const a = Array.from({ length: 400 }, (_, i) => patternIntensity('flicker', 7, i * 0.05, 11))
    const b = Array.from({ length: 400 }, (_, i) => patternIntensity('flicker', 7, i * 0.05, 11))
    expect(a).toEqual(b)
    expect(a.every(v => v >= 0 && v <= 1)).toBe(true)
    const off = a.filter(v => v < 0.4).length
    expect(off).toBeGreaterThan(40)
    expect(off).toBeLessThan(220)
    const c = Array.from({ length: 400 }, (_, i) => patternIntensity('flicker', 7, i * 0.05, 12))
    expect(c).not.toEqual(a)
  })
})

describe('layer ramps and rects', () => {
  it('ramps in and out over in / out seconds (defaults 0.4)', () => {
    const l = L({ id: 'x' })
    expect(LAYER_DEFAULTS.in).toBe(0.4)
    expect(layerAlpha(state(l, { changedAt: 10, from: 0 }), 10.2)).toBeCloseTo(0.5, 6)
    expect(layerAlpha(state(l, { changedAt: 10, from: 0 }), 11)).toBe(1)
    const lo = L({ id: 'y', out: 2 })
    expect(layerAlpha(state(lo, { active: false, changedAt: 0, from: 1 }), 1)).toBeCloseTo(0.5, 6)
    expect(layerAlpha(state(L({ id: 'z', in: 0 }), { changedAt: 5, from: 0 }), 5)).toBe(1)
    // a flip mid-ramp continues from the alpha it had
    expect(layerAlpha(state(l, { active: false, changedAt: 0, from: 0.6 }), 0.2)).toBeCloseTo(0.3, 6)
  })
  it('lerps rect → to over dur with easing', () => {
    const l = { rect: [0, 0, 0.2, 0.2] as [number, number, number, number], to: [0.6, 0.4, 0.8, 0.6] as [number, number, number, number], dur: 4 }
    expect(layerRect(l, 0)).toEqual([0, 0, 0.2, 0.2])
    const mid = layerRect(l, 2)
    expect(mid[0]).toBeCloseTo(0.3, 6)
    expect(mid[3]).toBeCloseTo(0.4, 6)
    const q = layerRect(l, 1)
    expect(q[0]).toBeLessThan(0.15) // eased: slow start
    expect(layerRect(l, 9)).toEqual([0.6, 0.4, 0.8, 0.6])
    expect(layerRect({}, 3)).toEqual([0, 0, 1, 1])
    expect(layerRect({ rect: [0.5, 0.6, 0.1, 0.2] }, 0)).toEqual([0.1, 0.2, 0.5, 0.6])
  })
  it('parses hex tints and tests areas', () => {
    expect(parseHexColor('#ff0000')).toEqual([1, 0, 0])
    expect(parseHexColor('#0f0')).toEqual([0, 1, 0])
    expect(parseHexColor('#3cff8c80')![1]).toBe(1)
    expect(parseHexColor('red')).toBeNull()
    expect(insideArea([0, 0, 1, 1], true, 0.5, 0.5)).toBe(true)
    expect(insideArea([0, 0, 1, 1], true, 0.02, 0.02)).toBe(false)
    expect(insideArea([0, 0, 1, 1], false, 0.02, 0.02)).toBe(true)
    expect(seedOf('x2')).toBe(seedOf('x2'))
  })
})

describe('LayerSet', () => {
  beforeEach(() => resetWarnings())

  it('shows layers present at creation at once and ramps later additions in', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a' }), L({ id: 'off', active: false })], 0, true)
    expect(layerAlpha(s.states.get('a')!, 0)).toBe(1)
    expect(layerAlpha(s.states.get('off')!, 0)).toBe(0)
    s.update([L({ id: 'a' }), L({ id: 'off', active: false }), L({ id: 'b', in: 1 })], 5, false)
    expect(layerAlpha(s.states.get('b')!, 5.5)).toBeCloseTo(0.5, 6)
    expect(layerAlpha(s.states.get('a')!, 5.5)).toBe(1)
  })

  it('flips ramp with in / out and a removed layer fades with its last `out`, then is dropped', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a', out: 1 }), L({ id: 'g', out: 2 })], 0, true)
    s.update([L({ id: 'a', out: 1, active: false }), L({ id: 'g', out: 2 })], 10, false)
    expect(layerAlpha(s.states.get('a')!, 10.5)).toBeCloseTo(0.5, 6)
    s.update([L({ id: 'a', out: 1, active: false })], 20, false)
    const g = s.states.get('g')!
    expect(g.removed).toBe(true)
    expect(layerAlpha(g, 21)).toBeCloseTo(0.5, 6)
    expect(s.drawable(21).map(x => x.id)).toEqual(['a', 'g'])
    s.prune(22.1)
    expect(s.states.has('g')).toBe(false)
  })

  it('a layer coming back while fading out ramps in from its current alpha', () => {
    const s = new LayerSet()
    s.update([L({ id: 'a', in: 1, out: 1 })], 0, true)
    s.update([], 1, false)
    s.update([L({ id: 'a', in: 1, out: 1 })], 1.5, false)
    const st = s.states.get('a')!
    expect(st.removed).toBe(false)
    expect(layerAlpha(st, 1.5)).toBeCloseTo(0.5, 6)
    expect(layerAlpha(st, 2)).toBeCloseTo(0.75, 6)
    expect(layerAlpha(st, 2.5)).toBe(1)
  })

  it('keeps at most 8 layers and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const s = new LayerSet()
    const many = Array.from({ length: 11 }, (_, i) => L({ id: 'l' + i }))
    s.update(many, 0, true)
    s.update(many, 1, false)
    expect(s.size).toBe(MAX_LAYERS)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('inherits states from the previous picture of the view (the beam glide continues)', () => {
    const beam = L({ id: 'beam', rect: [0, 0, 0.2, 0.2], to: [0.8, 0, 1, 0.2], dur: 4 })
    const a = new LayerSet()
    a.update([beam], 0, true)
    const b = new LayerSet()
    b.inherit(a, 2)
    b.update([beam, L({ id: 'new' })], 2, false)
    expect(b.states.get('beam')!.activatedAt).toBe(0)
    expect(layerAlpha(b.states.get('beam')!, 2)).toBe(1)
    expect(layerAlpha(b.states.get('new')!, 2)).toBe(0)
  })

  it('reports light for isLit only inside an active, bright, non-dead light', () => {
    const s = new LayerSet()
    s.update([
      L({ id: 'sign', rect: [0.4, 0.1, 0.6, 0.3] }),
      L({ id: 'dead', rect: [0, 0.5, 0.3, 0.9], pattern: 'dead' }),
      L({ id: 'dim', rect: [0.7, 0.5, 1, 0.9], strength: 0.4 }),
      L({ id: 'ell', rect: [0, 0, 0.2, 0.2], shape: 'ellipse' }),
      L({ id: 'snow', kind: 'snow', rect: [0, 0, 1, 1] }),
    ], 0, true)
    expect(s.lightAt(0.5, 0.2, 0)).toBe(1)
    expect(s.lightAt(0.1, 0.7, 0)).toBe(0)
    expect(s.lightAt(0.8, 0.7, 0)).toBeCloseTo(0.4, 6)
    expect(s.lightAt(0.1, 0.1, 0)).toBe(1)
    expect(s.lightAt(0.01, 0.01, 0)).toBe(0)
    expect(s.lightAt(0.9, 0.2, 0)).toBe(0)
    s.update([L({ id: 'sign', rect: [0.4, 0.1, 0.6, 0.3], active: false, out: 0 })], 1, false)
    expect(s.lightAt(0.5, 0.2, 1)).toBe(0)
  })
})

describe('layer uniforms', () => {
  it('packs kind codes, amounts, tints and glides; low quality halves particle density', () => {
    const states = [
      state(L({ id: 'x2', color: '#3cff8c', glow: 0.35, shape: 'ellipse' })),
      state(L({ id: 'd', pattern: 'dead', strength: 0.8 })),
      state(L({ id: 's', kind: 'snow', wind: 0.7, strength: 1.2 })),
      state(L({ id: 'f', kind: 'frost', from: 'top' })),
      state(L({ id: 'st', kind: 'steam', strength: 0.6 })),
      state(L({ id: 'off', active: false }), { active: false }),
    ]
    const u = packLayers(states, 1, { low: true })
    expect(u.count).toBe(5)
    expect(u.p[0]).toBe(0 + 8 * 1) // light, ellipse
    expect(u.p[2]).toBeCloseTo(0.35, 6)
    expect(u.col[1]).toBe(1)
    expect(u.col[3]).toBe(1)
    expect(u.p[4]).toBe(0 + 8 * 2) // dead
    expect(u.p[5]).toBeCloseTo(0.8, 6)
    expect(u.p[8]).toBe(1) // snow
    expect(u.p[9]).toBeCloseTo(0.6, 6) // 1.2 halved
    expect(u.p[10]).toBeCloseTo(0.7, 6)
    expect(u.p[12]).toBe(4 + 8 * 1) // frost from top
    expect(u.p[16]).toBe(2)
    const hi = packLayers(states, 1, {})
    expect(hi.p[9]).toBeCloseTo(1.2, 6)
    // rect of a gliding layer follows layerRect
    const g = packLayers([state(L({ id: 'g', rect: [0, 0, 0.2, 0.2], to: [0.6, 0.4, 0.8, 0.6], dur: 4 }))], 2)
    expect(g.rect[0]).toBeCloseTo(0.3, 6)
  })
})

// ================================================================ scene specs, dark glow (P2, P4)

describe('scene specs and dark glow', () => {
  it('layer-only changes keep the picture signature', () => {
    const a = specFromView(view({ layers: [L({ id: 'x' })] }))
    const b = specFromView(view({ layers: [L({ id: 'x', active: false }), L({ id: 'y', kind: 'snow' })] }))
    expect(a.layers?.length).toBe(1)
    expect(specSignature(a)).toBe(specSignature(b))
  })
  it('CCTV specs drop layers and, when asked, the overlay', () => {
    const v = view({ layers: [L({ id: 'x' })], overlay: { id: 'O', file: 'o.mp4', duration: 1 } })
    expect(specForCctv(v).layers).toBeUndefined()
    expect(specForCctv(v).overlay?.id).toBe('O')
    expect(specForCctv(v, undefined, false).overlay).toBeUndefined()
  })
  it('DarkSpec.glow is clamped and ramps across a transition clip like level', () => {
    expect(glowOf({ mode: 'shader', glow: 0.6 })).toBe(0.6)
    expect(glowOf({ mode: 'shader', glow: 3 })).toBe(1)
    expect(glowOf({ mode: 'shader' })).toBe(0)
    expect(darkOf({ mode: 'none', glow: 0.6 }).glow).toBe(0)
    expect(darkOf({ mode: 'shader', level: 0.85, glow: 0.6 })).toEqual({ mix: 1, level: 0.85, glow: 0.6 })
    const r = { fromMix: 1, toMix: 1, fromLevel: 0.9, toLevel: 0.9, fromGlow: 0.6, toGlow: 0 }
    expect(rampDarkness(r, 0).glow).toBeCloseTo(0.6, 6)
    expect(rampDarkness(r, 0.5).glow).toBeCloseTo(0.3, 6)
    expect(rampDarkness(r, 1).glow).toBe(0)
    expect(rampDarkness(null, 0.5)).toEqual({ mode: 0, level: 0.9, mix: 0, glow: 0 })
  })
})

// ================================================================ fades, focus, end fade (P1, P6)

describe('fade timing, walk focus and clip end fade', () => {
  it('uses opts.fadeMs, else 450', () => {
    expect(fadeMsOf(undefined)).toBe(450)
    expect(fadeMsOf(3000)).toBe(3000)
    expect(fadeMsOf(0)).toBe(0)
    expect(fadeMsOf(-5)).toBe(450)
    expect(fadeMsOf(NaN)).toBe(450)
  })
  it('maps the focus to screen uv and keeps it fixed under the zoom', () => {
    const fit = computeFit(1180, 820)
    expect(focusUv(fit)).toEqual([0.5, 0.5])
    const c = focusUv(fit, [0.5, 0.5])
    expect(c[0]).toBeCloseTo(0.5, 6)
    expect(c[1]).toBeCloseTo(0.5, 6)
    const d = focusUv(fit, [0.25, 0.75])
    expect(d[0]).toBeCloseTo(0.25, 6)
    expect(d[1]).toBeGreaterThan(0.75) // the cover fit crops top and bottom
    for (const z of [1, 1.12, 1.24]) {
      const off = zoomOffset(d, z)
      // the post pass samples (uv − 0.5 − off) / zoom + 0.5: the focus maps onto itself
      expect((d[0] - 0.5 - off[0]) / z + 0.5).toBeCloseTo(d[0], 9)
      expect((d[1] - 0.5 - off[1]) / z + 0.5).toBeCloseTo(d[1], 9)
    }
    const z0 = zoomOffset([0.5, 0.5], 1.24)
    expect(Math.abs(z0[0]) + Math.abs(z0[1])).toBe(0)
  })
  it('converts Clip.endFade seconds to ms (default 130)', () => {
    expect(endFadeMs({})).toBe(130)
    expect(endFadeMs(undefined)).toBe(130)
    expect(endFadeMs({ endFade: 0.6 })).toBe(600)
    expect(endFadeMs({ endFade: 0 })).toBe(1)
  })
})

// ================================================================ CCTV (P5)

describe('CCTV stamps and split geometry', () => {
  it('alternates between two ticking stamps every altEvery seconds', () => {
    const c = new StampClock('2019-01-20 04:44:00', 1000, { timeAlt: '1999-01-20 04:44:00', altEvery: 0.7 })
    expect(c.text(1000)).toBe('2019-01-20 04:44:00')
    expect(c.phase(1600)).toBe(0)
    expect(c.phase(1800)).toBe(1)
    expect(c.text(1800)).toBe('1999-01-20 04:44:00')
    expect(c.text(2500)).toBe('2019-01-20 04:44:01')
    expect(c.text(3200)).toBe('1999-01-20 04:44:02')
  })
  it('without an alt it ticks; noSignal holds the text', () => {
    expect(new StampClock('02:13:44', 0).text(2500)).toBe('02:13:46')
    const ns = new StampClock('无信号', 0, { noSignal: true, timeAlt: '1999-01-20 00:00:00', altEvery: 1 })
    expect(ns.text(0)).toBe('无信号')
    expect(ns.text(5000)).toBe('无信号')
    expect(new StampClock('2019-01-20 04:44:00', 0, { noSignal: true }).text(9000)).toBe('2019-01-20 04:44:00')
  })
  it('places four 4:3 quadrants inside their quarters', () => {
    const W = 2360
    const H = 1640
    const rects = [0, 1, 2, 3].map(i => splitViewport(i, W, H, 4))
    for (const [i, [x, y, w, h]] of rects.entries()) {
      expect(w / h).toBeCloseTo(4 / 3, 2)
      const qx = (i % 2) * (W / 2)
      const qy = Math.floor(i / 2) * (H / 2)
      expect(x).toBeGreaterThanOrEqual(qx)
      expect(y).toBeGreaterThanOrEqual(qy)
      expect(x + w).toBeLessThanOrEqual(qx + W / 2 + 1)
      expect(y + h).toBeLessThanOrEqual(qy + H / 2 + 1)
    }
    expect(rects[0]![0]).toBeLessThan(rects[1]![0])
    expect(rects[0]![1]).toBeLessThan(rects[2]![1])
  })
})

// ================================================================ text overlays (P3)

class FakeEl {
  style: Record<string, string> = {}
  className = ''
  textContent = ''
  children: FakeEl[] = []
  parent: FakeEl | null = null
  offsetWidth = 10
  appendChild(c: FakeEl): FakeEl { c.parent = this; this.children.push(c); return c }
  append(...cs: FakeEl[]): void { for (const c of cs) this.appendChild(c) }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this)
    this.parent = null
  }
}

describe('text overlays: bg, effect, glow, reveal', () => {
  const g = globalThis as unknown as { document?: unknown }
  let saved: unknown
  beforeEach(() => {
    saved = g.document
    g.document = { createElement: () => new FakeEl() }
  })
  afterEach(() => { g.document = saved })

  const quad: [[number, number], [number, number], [number, number], [number, number]] = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.2], [0.1, 0.2]]
  const fit = computeFit(1180, 820)
  const map = { zoom: 1, ox: 0, oy: 0 }
  const beam = { x: 0.5, y: 0.5, radius: 0.2, intensity: 0 }

  it('pure helpers', () => {
    expect(textGroup({ effect: 'glow' })).toBe('glow')
    expect(textGroup({ effect: 'glow', lightOnly: true })).toBe('light')
    expect(textGroup({})).toBe('lit')
    expect(textClass({ effect: 'fog' })).toBe('r7-text r7-fx-fog')
    expect(textClass({})).toBe('r7-text')
    expect(cssColor('#a3201c')).toBe('#a3201c')
    expect(cssColor('rgba(10, 20, 30, .5)')).toBe('rgba(10, 20, 30, .5)')
    expect(cssColor('url(x)')).toBeUndefined()
    expect(revealSec({ reveal: 2.5 })).toBe(2.5)
    expect(revealSec({})).toBe(0)
  })

  it('applies bg, effect classes and the glow group (which skips the dark mask)', () => {
    const parent = new FakeEl()
    const layer = new TextLayer(parent as unknown as HTMLElement, {})
    const [lit, light, glow] = parent.children
    layer.set([
      { id: 'banner', quad, text: '欢迎', bg: '#a3201c' },
      { id: 'tag', quad, text: '许', effect: 'scratch' },
      { id: 'sign', quad, text: '安全出口', effect: 'glow', color: '#3cff8c' },
      { id: 'ghost', quad, text: '她', lightOnly: true },
    ], 'V1')
    expect(lit!.children.map(c => c.textContent)).toEqual(['欢迎', '许'])
    expect(light!.children.map(c => c.textContent)).toEqual(['她'])
    expect(glow!.children.map(c => c.textContent)).toEqual(['安全出口'])
    expect(lit!.children[0]!.style.background).toBe('#a3201c')
    expect(lit!.children[1]!.className).toBe('r7-text r7-fx-scratch')
    expect(glow!.children[0]!.className).toBe('r7-text r7-fx-glow')
    // dark view, beam off: ordinary text drops to the floor opacity, emissive text stays fully visible
    layer.update(fit, map, 1, true, beam)
    expect(Number(lit!.style.opacity)).toBeLessThan(0.2)
    expect(glow!.style.opacity).toBe('1')
    expect(glow!.style.maskImage ?? '').toBe('')
  })

  it('reveals once per (view, overlay) with a clip-path wipe and never replays', () => {
    const parent = new FakeEl()
    const layer = new TextLayer(parent as unknown as HTMLElement, {})
    const fog = { id: 'fog', quad, text: '别回头', reveal: 2.5, effect: 'fog' as const }
    layer.set([fog], 'V_MIRROR')
    const el = parent.children[0]!.children[0]!
    expect(el.style.clipPath).toBe(REVEAL_HIDDEN)
    // hidden during a move: nothing starts
    layer.update(fit, map, 0, false, beam)
    expect(el.style.clipPath).toBe(REVEAL_HIDDEN)
    layer.update(fit, map, 1, false, beam)
    expect(el.style.clipPath).toBe(REVEAL_SHOWN)
    expect(el.style.transition).toContain('clip-path 2.5s linear')
    expect(layer.revealedKeys()).toEqual(['V_MIRROR|fog'])
    // a second set with the same overlays keeps the element; a changed list rebuilds it without the wipe
    layer.set([fog], 'V_MIRROR')
    expect(parent.children[0]!.children[0]).toBe(el)
    layer.set([fog, { id: 'other', quad, text: '二' }], 'V_MIRROR')
    const el2 = parent.children[0]!.children[0]!
    expect(el2).not.toBe(el)
    expect(el2.style.clipPath).toBeUndefined()
    // the same overlay id in another view plays again
    layer.set([fog], 'V_OTHER')
    expect(parent.children[0]!.children[0]!.style.clipPath).toBe(REVEAL_HIDDEN)
  })
})
