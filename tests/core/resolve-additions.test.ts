/** C16 resolve additions, C11 signal precedence, C12 resolveThreads, C18 endFade */
import { describe, expect, it } from 'vitest'
import { clipRef, layersKey, resolveThreads, resolveView, variantTransition, visualKey } from '../../src/core/resolve'
import type { ChatThread, Clip, Condition, Location, View } from '../../src/content/schema'

const clips = new Map<string, Clip>([
  ['O1', { id: 'O1', kind: 'story', file: 'assets/video/o1.mp4', duration: 5 }],
  ['T1', { id: 'T1', kind: 'transition', file: 'assets/video/t1.mp4', duration: 2, endFade: 0.6 }],
])
const loc: Location = { id: 'L_X', name: '某处', floor: 1, space: 'room', views: [], signal: 1 }
const flags = (on: string[]) => (c?: Condition) => {
  if (c === undefined) return true
  if (typeof c === 'boolean') return c
  return 'flag' in c ? on.includes(c.flag) : false
}

const view: View = {
  id: 'V', still: 'a.webp', overlayClip: { clip: 'O1' }, signal: 2,
  preload: ['assets/img/x.webp', 'gs_palm'],
  text: [{ id: 't1', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '守则' }],
  layers: [
    { id: 'x2', kind: 'light', rect: [0.47, 0.17, 0.53, 0.22], color: '#3cff8c', glow: 0.35 },
    { id: 'beam', kind: 'light', when: { flag: 'sweep' } },
  ],
  variants: [
    { id: 'noov', when: { flag: 'noov' }, overlayClip: null, fade: 0 },
    { id: 'lap1', when: { flag: 'lap1' }, addLayers: [{ id: 'x2', kind: 'light', pattern: 'flicker', rate: 7 }, { id: 'snow', kind: 'snow', wind: 0.7 }], addPreload: ['S_TURN', 'gs_palm'], fade: 6 },
    { id: 'lap2', when: { flag: 'lap2' }, addLayers: [{ id: 'x2', kind: 'light', pattern: 'dead' }], signal: 0, fade: 0.2 },
    { id: 'plain', when: { flag: 'plain' }, still: 'b.webp' },
  ],
}

describe('resolveView additions', () => {
  it('overlayClip: null removes the base overlay', () => {
    expect(resolveView(view, loc, flags([]), clips).overlay?.id).toBe('O1')
    expect(resolveView(view, loc, flags(['noov']), clips).overlay).toBeUndefined()
  })
  it('layers: base + variants upserted by id (fields merged), each with active = its when', () => {
    const r = resolveView(view, loc, flags(['lap1', 'lap2', 'sweep']), clips)
    expect(r.layers).toEqual([
      { id: 'x2', kind: 'light', rect: [0.47, 0.17, 0.53, 0.22], color: '#3cff8c', glow: 0.35, pattern: 'dead', rate: 7, active: true },
      { id: 'beam', kind: 'light', when: { flag: 'sweep' }, active: true },
      { id: 'snow', kind: 'snow', wind: 0.7, active: true },
    ])
    expect(resolveView(view, loc, flags([]), clips).layers!.map(l => [l.id, l.active])).toEqual([['x2', true], ['beam', false]])
    expect(resolveView({ id: 'N', still: 'n.webp' }, loc, flags([]), clips).layers).toBeUndefined()
  })
  it('a layer-only change keeps visualKey but changes layersKey', () => {
    const a = resolveView(view, loc, flags([]), clips)
    const b = resolveView(view, loc, flags(['sweep']), clips)
    expect(visualKey(a)).toBe(visualKey(b))
    expect(layersKey(a)).not.toBe(layersKey(b))
  })
  it('visualKey covers the new text fields', () => {
    const a = resolveView(view, loc, flags([]), clips)
    const b = { ...a, text: [{ ...a.text[0]!, effect: 'fog' as const }] }
    const c = { ...a, text: [{ ...a.text[0]!, reveal: 2.5 }] }
    const d = { ...a, text: [{ ...a.text[0]!, bg: '#a3201c' }] }
    const e = { ...a, dark: { mode: 'shader' as const, glow: 0.6 } }
    for (const x of [b, c, d, e]) expect(visualKey(x)).not.toBe(visualKey(a))
  })
  it('signal: last applied variant > view > location; undefined when unset everywhere', () => {
    expect(resolveView(view, loc, flags([]), clips).signal).toBe(2)
    expect(resolveView(view, loc, flags(['lap2']), clips).signal).toBe(0)
    expect(resolveView({ ...view, signal: undefined }, loc, flags([]), clips).signal).toBe(1)
    expect(resolveView({ id: 'N', still: 'n.webp' }, { ...loc, signal: undefined }, flags([]), clips).signal).toBeUndefined()
  })
  it('preload: View.preload + applied addPreload (deduped)', () => {
    expect(resolveView(view, loc, flags(['lap1']), clips).preload).toEqual(['assets/img/x.webp', 'gs_palm', 'S_TURN'])
    expect(resolveView({ id: 'N', still: 'n.webp' }, loc, flags([]), clips).preload).toBeUndefined()
  })
  it('clipRef copies endFade', () => {
    expect(clipRef(clips, { clip: 'T1' })).toEqual({ id: 'T1', file: 'assets/video/t1.mp4', duration: 2, endFade: 0.6 })
    expect(clipRef(clips, { clip: 'O1' })!.endFade).toBeUndefined()
  })
})

describe('variantTransition', () => {
  it('is the max fade over the variants that switched on or off; undefined when none sets fade', () => {
    expect(variantTransition(view, [], ['lap1'])).toBe(6)
    expect(variantTransition(view, ['lap1'], [])).toBe(6)
    expect(variantTransition(view, ['lap1'], ['lap1', 'lap2'])).toBe(0.2)
    expect(variantTransition(view, ['noov'], ['lap1', 'lap2'])).toBe(6)
    expect(variantTransition(view, [], ['noov'])).toBe(0)
    expect(variantTransition(view, [], ['plain'])).toBeUndefined()
    expect(variantTransition(view, ['lap1'], ['lap1'])).toBeUndefined()
  })
})

describe('resolveThreads', () => {
  const threads: ChatThread[] = [{
    id: 'G', name: '班群', count: 48,
    variants: [{ when: { flag: 'joined' }, count: 49 }, { when: { flag: 'left' }, count: 48, name: '高三（3）班' }],
    members: [{ id: 'me', name: '周宁', variants: [{ when: { flag: 'e1' }, name: '周□' }, { when: { flag: 'end2' }, name: '该用户已注销', deleted: true, card: ['注销'] }] }],
  }, { id: 'P', name: '私聊', members: [{ id: 'a', name: '甲' }] }]
  it('applies thread and member variants in order (later wins) and strips variants', () => {
    const r = resolveThreads(threads, flags(['joined', 'e1']))
    expect(r[0]).toEqual({ id: 'G', name: '班群', count: 49, members: [{ id: 'me', name: '周□' }] })
    const r2 = resolveThreads(threads, flags(['joined', 'left', 'e1', 'end2']))
    expect(r2[0]).toEqual({ id: 'G', name: '高三（3）班', count: 48, members: [{ id: 'me', name: '该用户已注销', deleted: true, card: ['注销'] }] })
    expect(r2[1]).toEqual(threads[1])
    expect(resolveThreads(threads, flags([]))[0]).toEqual({ id: 'G', name: '班群', count: 48, members: [{ id: 'me', name: '周宁' }] })
  })
})
