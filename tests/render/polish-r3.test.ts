/**
 * Polish round 3 (engine): the start dissolve for departures from a variant, text kept through same-view
 * dissolves, the breath fog fading with the picture, the lit steam cap, edge frost fans, the slip paper and
 * turn-neighbour loops in the preload plan.
 */
import { describe, expect, it } from 'vitest'
import { Doc as DocSchema } from '../../src/content/schema'
import type { ContentBundle } from '../../src/content/schema'
import type { ResolvedClipRef, ResolvedView } from '../../src/core/contracts'
import { createBus } from '../../src/core/bus'
import { Game } from '../../src/core/game'
import { indexContent } from '../../src/core/graph'
import { planPreload } from '../../src/core/preload'
import { REVEAL_START_FADE, resolveView, revealOnDeparture } from '../../src/core/resolve'
import { memoryStore } from '../../src/core/save'
import { sameText, startFadeMs } from '../../src/render/director'
import { POST_FRAG, SCENE_FRAG } from '../../src/render/shaders'
import { PAPER_ASPECT, paperAspect, paperMaxW } from '../../src/ui/logic/layout'
import slipDoc from '../../content/docs/d_slip.json'
import { makeContent } from '../core/fixture'
import { SCREEN, StubAudio, StubRenderer, StubUI, flush } from '../core/stubs'

describe('revealOnDeparture', () => {
  const ref = { id: 'T_DOOR_OUT', file: 'f.mp4', duration: 2.6 }

  it('dissolves slowly when the view on screen is not the still the clip starts from', () => {
    const r = revealOnDeparture(ref, 'assets/img/v_302_door.webp', 'assets/img/var_302_door_nopink.webp')
    expect(r.startFade).toBe(REVEAL_START_FADE)
    expect(startFadeMs(r)).toBe(500)
    expect(revealOnDeparture({ ...ref, startFade: 0.8 }, 'a.webp', 'b.webp').startFade).toBe(0.8)
    expect(revealOnDeparture({ ...ref, startFade: 0.35 }, 'a.webp', 'b.webp').startFade).toBe(REVEAL_START_FADE)
  })

  it('leaves matching departures, unknown start stills and hard cuts alone', () => {
    expect(revealOnDeparture(ref, 'a.webp', 'a.webp')).toBe(ref)
    expect(revealOnDeparture(ref, undefined, 'a.webp')).toBe(ref)
    expect(revealOnDeparture(ref, 'a.webp', undefined)).toBe(ref)
    expect(revealOnDeparture({ ...ref, startFade: 0 }, 'a.webp', 'b.webp').startFade).toBe(0)
  })
})

describe('Game: departures from a variant', () => {
  function setup() {
    const content = makeContent()
    const a1 = content.locations[0]!.views[0]!
    a1.variants = [{ id: 'VAR_A1_X', when: { flag: 'x' }, still: 'assets/img/var_a1_x.webp' }]
    content.clips[0]!.from = 'V_A1'
    content.clips[0]!.to = 'V_B1'
    const bus = createBus()
    const renderer = new StubRenderer()
    const refs: ResolvedClipRef[] = []
    const transition = renderer.transition.bind(renderer)
    renderer.transition = async (clip, to, opts) => { refs.push(clip); return transition(clip, to, opts) }
    const game = new Game({ content, bus, renderer, audio: new StubAudio(), ui: new StubUI(), store: memoryStore(), sleep: async () => {} })
    game.boot()
    const settle = async () => { for (let i = 0; i < 6; i++) { await flush(3); await game.story.idle() } }
    const exitOut = async () => { bus.emit('input:tap', { x: 0.5 * SCREEN.w, y: 0.5 * SCREEN.h }); await settle() }
    return { game, refs, settle, exitOut }
  }

  it('keeps the default start dissolve when the base still is on screen', async () => {
    const t = setup()
    await t.game.newGame(); await t.settle()
    await t.exitOut()
    expect(t.game.state.view).toBe('V_B1')
    expect(t.refs.map(r => r.id)).toEqual(['T_OUT'])
    expect(t.refs[0]!.startFade).toBeUndefined()
  })

  it('dissolves over REVEAL_START_FADE when a variant is on screen', async () => {
    const t = setup()
    await t.game.newGame(); await t.settle()
    t.game.setFlag('x', true); await t.settle()
    expect(t.game.current?.still).toBe('assets/img/var_a1_x.webp')
    await t.exitOut()
    expect(t.game.state.view).toBe('V_B1')
    expect(t.refs[0]!.startFade).toBe(REVEAL_START_FADE)
  })
})

describe('sameText', () => {
  const view = (id: string, text?: ResolvedView['text']) => ({ view: { id, text } as unknown as ResolvedView })
  const wall = [{ id: 't1', quad: [[0, 0], [1, 0], [1, 1], [0, 1]], text: '我们没下去。' }] as ResolvedView['text']

  it('holds the text for two pictures of one view that paint the same text', () => {
    expect(sameText(view('V_414_LEFT', wall), view('V_414_LEFT', JSON.parse(JSON.stringify(wall))))).toBe(true)
    expect(sameText(view('V_A'), view('V_A', []))).toBe(true)
  })

  it('does not hold across views, clips or a changed text set', () => {
    expect(sameText(view('V_A', wall), view('V_B', wall))).toBe(false)
    expect(sameText(view('V_A', wall), { view: null })).toBe(false)
    expect(sameText(view('V_A', wall), view('V_A', []))).toBe(false)
    expect(sameText(view('V_A', wall), view('V_A', [{ ...wall![0]!, text: '我们毕业了。' }]))).toBe(false)
  })
})

describe('shaders', () => {
  it('fades the breath fog out with the picture', () => {
    expect(POST_FRAG).toMatch(/smoothstep\(0\.006, 0\.05, pl\)/)
  })
  it('mixes lit steam up to 0.9', () => {
    expect(SCENE_FRAG).toMatch(/const float STEAM_LIT = 0\.9;/)
    expect(SCENE_FRAG).toMatch(/\* STEAM_LIT\)/)
  })
  it('fans edge-origin frost from the middle of its edge', () => {
    expect(SCENE_FRAG).toMatch(/if \(from > 0\.5 && from < 4\.5\)/)
  })
})

describe('slip paper', () => {
  it('is a small landscape sheet', () => {
    expect(PAPER_ASPECT.slip).toBe(1.6)
    expect(paperAspect('slip')).toBe(1.6)
    expect(paperMaxW('slip')).toBe(620)
    const doc = { ...slipDoc, paper: 'slip' }
    expect(DocSchema.safeParse(doc).success).toBe(true)
    expect(DocSchema.safeParse({ ...doc, paper: 'napkin' }).success).toBe(false)
  })
})

describe('preload: turn neighbours', () => {
  function plan(content: ContentBundle, at: string) {
    const index = indexContent(content)
    const res = (id: string) => {
      const e = index.views.get(id)
      return e ? resolveView(e.view, e.location, c => c === undefined, index.clips) : null
    }
    return planPreload(index, res(at)!, res)
  }

  it('warms the loops of the views a turn reaches, after everything else', () => {
    const content = makeContent()
    content.locations[0]!.views[1]!.loop = { clip: 'L_LOOP' }
    const p = plan(content, 'V_A1')
    expect(p.preload).toContain('assets/video/l_loop.mp4')
    expect(p.preload[p.preload.length - 1]).toBe('assets/video/l_loop.mp4')
    const videos = p.preload.filter(f => f.endsWith('.mp4'))
    expect(videos.indexOf('assets/video/l_loop.mp4')).toBeGreaterThan(videos.indexOf('assets/video/t_out.mp4'))
  })
})
