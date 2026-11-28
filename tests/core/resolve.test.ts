import { describe, expect, it, vi } from 'vitest'
import { resolveView, visualKey, interactiveKey } from '../../src/core/resolve'
import type { Clip, Condition, Location, View } from '../../src/content/schema'

const clips = new Map<string, Clip>([
  ['L1', { id: 'L1', kind: 'loop', file: 'assets/video/l1.mp4', duration: 4, region: [0.1, 0.1, 0.5, 0.5] }],
  ['L2', { id: 'L2', kind: 'loop', file: 'assets/video/l2.mp4', duration: 3 }],
  ['O1', { id: 'O1', kind: 'story', file: 'assets/video/o1.mp4', duration: 5 }],
])
const loc: Location = { id: 'L_X', name: '某处', floor: 1, space: 'room', views: [] }

const base: View = {
  id: 'V',
  still: 'a.webp',
  depth: 'a.depth.png',
  loop: { clip: 'L1' },
  lightOnly: [{ image: 'lo1.webp' }, { image: 'lo2.webp', when: { flag: 'never' } }],
  hotspots: [
    { id: 'h1', area: [0, 0, 0.1, 0.1] },
    { id: 'h2', area: [0.2, 0.2, 0.3, 0.3], when: { flag: 'h2' } },
  ],
  exits: [
    { id: 'e1', to: 'V2', area: [0.4, 0.4, 0.5, 0.5] },
    { id: 'e2', to: 'V3', area: [0.6, 0.4, 0.7, 0.5], when: { flag: 'open' }, locked: [{ do: 'sound', sound: 'rattle' }] },
    { id: 'e3', to: 'V4', area: [0.8, 0.4, 0.9, 0.5], when: { flag: 'open' } },
  ],
  text: [{ id: 't1', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '守则' }],
  sounds: [{ sound: 's1' }],
  variants: [
    { id: 'va', when: { flag: 'a' }, still: 'a2.webp', loop: null, addHotspots: [{ id: 'h3', area: [0.5, 0.5, 0.6, 0.6] }], hideExits: ['e1'] },
    { id: 'vb', when: { flag: 'b' }, still: 'a3.webp', loop: { clip: 'L2', region: [0, 0, 1, 0.5] }, overlayClip: { clip: 'O1' }, dark: { mode: 'shader', level: 0.8 },
      lightOnly: [{ image: 'lo3.webp' }], hideHotspots: ['h1'], addExits: [{ id: 'e1', to: 'V9', area: [0, 0, 1, 1] }], addSounds: [{ sound: 's2' }],
      addText: [{ id: 't1', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '改写' }, { id: 't2', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '新字', when: { flag: 'never' } }] },
  ],
}

function evalWith(flags: Record<string, boolean>) {
  return (c?: Condition) => {
    if (c === undefined) return true
    if (typeof c === 'boolean') return c
    if ('flag' in c) return !!flags[c.flag]
    return false
  }
}

describe('resolveView', () => {
  it('applies defaults', () => {
    const r = resolveView({ id: 'V0', still: 'x.webp' }, loc, () => true, clips)
    expect(r).toMatchObject({ id: 'V0', locationId: 'L_X', kind: 'scene', yaw: 0, parallax: 1, dark: { mode: 'none' }, lightOnly: [], exits: [], hotspots: [], text: [], feeds: [], sounds: [], variants: [] })
    expect(r.loop).toBeUndefined()
  })

  it('filters by own conditions and keeps locked exits marked', () => {
    const r = resolveView(base, loc, evalWith({}), clips)
    expect(r.hotspots.map(h => h.id)).toEqual(['h1'])
    expect(r.exits.map(e => [e.id, !!e.blocked])).toEqual([['e1', false], ['e2', true]])
    expect(r.lightOnly).toEqual(['lo1.webp'])
    expect(r.loop).toEqual({ id: 'L1', file: 'assets/video/l1.mp4', duration: 4, region: [0.1, 0.1, 0.5, 0.5] })
    const open = resolveView(base, loc, evalWith({ open: true, h2: true }), clips)
    expect(open.exits.map(e => [e.id, !!e.blocked])).toEqual([['e1', false], ['e2', false], ['e3', false]])
    expect(open.hotspots.map(h => h.id)).toEqual(['h1', 'h2'])
  })

  it('applies matching variants in order', () => {
    const a = resolveView(base, loc, evalWith({ a: true }), clips)
    expect(a.variants).toEqual(['va'])
    expect(a.still).toBe('a2.webp')
    expect(a.loop).toBeUndefined()
    expect(a.hotspots.map(h => h.id)).toEqual(['h1', 'h3'])
    expect(a.exits.map(e => e.id)).toEqual(['e2'])

    const ab = resolveView(base, loc, evalWith({ a: true, b: true }), clips)
    expect(ab.variants).toEqual(['va', 'vb'])
    expect(ab.still).toBe('a3.webp') // later overrides earlier
    expect(ab.loop).toMatchObject({ id: 'L2', region: [0, 0, 1, 0.5] }) // re-added after null
    expect(ab.overlay).toMatchObject({ id: 'O1', file: 'assets/video/o1.mp4' })
    expect(ab.dark).toEqual({ mode: 'shader', level: 0.8 })
    expect(ab.lightOnly).toEqual(['lo1.webp', 'lo3.webp'])
    expect(ab.hotspots.map(h => h.id)).toEqual(['h3'])
    expect(ab.exits.map(e => [e.id, e.to])).toEqual([['e2', 'V3'], ['e1', 'V9']])
    expect(ab.sounds.map(s => s.sound)).toEqual(['s1', 's2'])
    expect(ab.text.map(t => [t.id, t.text])).toEqual([['t1', '改写']])
    expect(ab.depth).toBe('a.depth.png')
  })

  it('drops missing clips with a warning instead of failing', () => {
    const warn = vi.fn()
    const r = resolveView({ id: 'V', still: 'x.webp', loop: { clip: 'NOPE' } }, loc, () => true, clips, warn)
    expect(r.loop).toBeUndefined()
    expect(warn).toHaveBeenCalledWith('missing clip "NOPE"')
  })

  it('filters CCTV feeds and copies back info', () => {
    const r = resolveView({ id: 'C', kind: 'cctv', still: 'm.webp', back: 'V', backClip: 'I', feeds: [{ id: 'f1', name: '一', view: 'V' }, { id: 'f2', name: '二', view: 'V', when: { flag: 'x' } }] }, loc, evalWith({}), clips)
    expect(r.feeds.map(f => f.id)).toEqual(['f1'])
    expect(r.back).toBe('V')
    expect(r.backClip).toBe('I')
  })

  it('keys separate visual from interactive changes', () => {
    const r0 = resolveView(base, loc, evalWith({}), clips)
    const r1 = resolveView(base, loc, evalWith({ h2: true }), clips)
    const r2 = resolveView(base, loc, evalWith({ a: true }), clips)
    expect(visualKey(r0)).toBe(visualKey(r1))
    expect(interactiveKey(r0)).not.toBe(interactiveKey(r1))
    expect(visualKey(r0)).not.toBe(visualKey(r2))
  })
})
