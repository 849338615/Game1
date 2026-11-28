/**
 * Unit checks for the cross-module wiring added during integration (the browser smoke test is smoke.mjs):
 * UI sounds played by the Game controller, engine-played sound ids in the content check, the dev setMinute hook,
 * the content loader with default-export JSON modules, and the single source of @font-face rules.
 */
import { describe, expect, it } from 'vitest'
import { assembleContent } from '../../src/content/loader'
import type { ContentBundle } from '../../src/content/schema'
import { createBus } from '../../src/core/bus'
import type { UI } from '../../src/core/contracts'
import { createDevHooks } from '../../src/core/devhooks'
import { fontFaceCss } from '../../src/core/fonts'
import { Game } from '../../src/core/game'
import { memoryStore } from '../../src/core/save'
import { ENGINE_SOUND, checkIntegrity } from '../../scripts/lib/integrity'
import { makeContent } from '../core/fixture'
import { StubAudio, StubRenderer, StubUI, flush } from '../core/stubs'
import { fixtureBundle } from '../tools/helpers'

function setup(content: ContentBundle = makeContent()) {
  const bus = createBus()
  const renderer = new StubRenderer()
  const audio = new StubAudio()
  const ui = new StubUI()
  const game = new Game({ content, bus, renderer, audio, ui, store: memoryStore(), sleep: async () => {} })
  game.boot()
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await flush(3)
      await game.story.idle()
    }
  }
  return { game, bus, audio, settle }
}

function withUiSounds(): ContentBundle {
  const c = makeContent()
  c.sounds.push(
    { id: 'ui_flashlight', files: ['assets/audio/ui_flashlight.m4a'], bus: 'ui', positional: false },
    { id: 'ui_phone', files: ['assets/audio/ui_phone.m4a'], bus: 'ui', positional: false },
  )
  return c
}

const plays = (audio: StubAudio, id: string) => audio.calls.filter(c => c[0] === 'play' && c[1] === id).length

describe('integration wiring', () => {
  it('plays the content UI sounds when the flashlight switches and the phone opens', async () => {
    const t = setup(withUiSounds())
    await t.game.newGame()
    await t.settle()
    t.bus.emit('ui:flashlight', { on: true })
    t.bus.emit('ui:flashlight', { on: true }) // no change, no click
    t.bus.emit('ui:flashlight', { on: false })
    expect(plays(t.audio, 'ui_flashlight')).toBe(2)
    t.bus.emit('ui:phone', { open: true, app: 'home' })
    t.bus.emit('ui:phone', { open: false })
    expect(plays(t.audio, 'ui_phone')).toBe(1)
  })

  it('stays silent (and does not warn) when the content has no UI sounds', async () => {
    const t = setup()
    await t.game.newGame()
    await t.settle()
    t.bus.emit('ui:flashlight', { on: true })
    t.bus.emit('ui:phone', { open: true })
    expect(plays(t.audio, 'ui_flashlight') + plays(t.audio, 'ui_phone')).toBe(0)
  })

  it('treats engine-played sound ids as used in the content check', () => {
    for (const id of ['heartbeat', 'player_breath', 'ui_flashlight', 'ui_phone', 'step_tile', 'step_wood', 'ir_corridor']) {
      expect(ENGINE_SOUND.test(id)).toBe(true)
    }
    expect(ENGINE_SOUND.test('sfx_door')).toBe(false)
    const b = fixtureBundle()
    b.sounds.push(
      { id: 'step_tile', files: ['assets/audio/step_tile_01.m4a'], bus: 'sfx', positional: false },
      { id: 'sfx_forgotten', files: ['assets/audio/sfx_forgotten.m4a'], bus: 'sfx' },
    )
    const unused = checkIntegrity(b).filter(i => i.code === 'unused').map(i => i.where)
    expect(unused).toContain('sound sfx_forgotten')
    expect(unused).not.toContain('sound step_tile')
  })

  it('dev setMinute moves the clock forward through minute triggers and back into an earlier chapter', async () => {
    const content = makeContent({ triggers: [{ id: 'm30', on: 'minute', after: 30, actions: [{ do: 'set', flag: 'm30', value: true }] }] })
    const t = setup(content)
    await t.game.newGame()
    await t.settle()
    const hooks = createDevHooks(t.game)
    hooks.setMinute!(45)
    await t.settle()
    expect(t.game.state.minute).toBe(45)
    expect(t.game.state.flags.m30).toBe(true)
    hooks.setMinute!(130)
    await t.settle()
    expect(t.game.state.hour).toBe('01:00')
    expect(t.game.state.minute).toBe(130)
    hooks.setMinute!(10)
    await t.settle()
    expect(t.game.state.hour).toBe('23:00')
    expect(t.game.state.minute).toBe(10)
  })

  it('assembles content from default-export JSON modules (import: "default")', () => {
    const b = assembleContent({
      '/content/game.json': { title: '标题', start: { view: 'V1', hour: '23:00' }, strings: {} },
      '/content/locations/a.json': { id: 'L_A', name: '甲', floor: 1, space: 'room', views: [{ id: 'V1', still: 'assets/img/v1.webp' }] },
      '/content/clips.json': [],
      '/content/story/00.json': { triggers: [{ id: 't', on: 'start', actions: [] }], sequences: { s: [] } },
    })
    expect(b.game.title).toBe('标题')
    expect(b.locations.map(l => l.id)).toEqual(['L_A'])
    expect(b.triggers.map(t => t.id)).toEqual(['t'])
    expect(Object.keys(b.game.sequences ?? {})).toEqual(['s'])
  })

  it('shows the loading indicator only when the first picture is slow, and always hides it', async () => {
    const content = makeContent()
    const renderer = new StubRenderer()
    const ui = new StubUI()
    const loading: (number | null)[] = []
    ;(ui as UI).showLoading = (p: number | null) => { loading.push(p) }
    let release: () => void = () => {}
    renderer.showView = async view => {
      renderer.view = view
      await new Promise<void>(r => { release = r })
    }
    const game = new Game({ content, bus: createBus(), renderer, audio: new StubAudio(), ui, store: memoryStore(), sleep: async () => {} })
    const started = game.newGame()
    await new Promise(r => setTimeout(r, 300))
    expect(loading).toEqual([])
    await new Promise(r => setTimeout(r, 600))
    expect(loading).toEqual([-1])
    release()
    await started
    expect(loading).toEqual([-1, null])

    // a fast first picture never flashes the indicator
    const fast = setup()
    const seen: (number | null)[] = []
    ;(fast.game.ui as UI).showLoading = (p: number | null) => { seen.push(p) }
    await fast.game.newGame()
    await new Promise(r => setTimeout(r, 900))
    expect(seen).toEqual([])
  })

  it('warms the first picture (saved view, else the start view) while the title is up', async () => {
    const t = setup()
    const renderer = t.game.renderer as StubRenderer
    t.game.warm()
    expect(renderer.preloaded.has('assets/img/v_a1.webp')).toBe(true)
    await t.game.newGame()
    await t.settle()
    await t.game.jumpToView('V_B1', 'cut')
    await t.settle()
    expect(t.game.saveNow()).toBe(true)
    const again = new Game({ content: t.game.content, bus: createBus(), renderer: new StubRenderer(), audio: new StubAudio(), ui: new StubUI(), store: (t.game as unknown as { store: ReturnType<typeof memoryStore> }).store })
    again.warm()
    expect((again.renderer as StubRenderer).preloaded.has('assets/img/v_b1.webp')).toBe(true)
  })

  it('builds blocking @font-face rules from content hands only', () => {
    const css = fontFaceCss([{ id: 'print', font: 'NotoSerifSC' }, { id: 'a', font: 'LXGWWenKai' }])
    expect(css.match(/@font-face/g)).toHaveLength(2)
    expect(css).toContain('font-display:block')
  })
})
