/** C20: dev hooks accept negative minutes and run actions */
import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { createDevHooks } from '../../src/core/devhooks'
import { Game } from '../../src/core/game'
import { memoryStore } from '../../src/core/save'
import { StubAudio, StubRenderer, StubUI, flush } from './stubs'
import { makeContent } from './fixture'

async function setup() {
  const content = makeContent({ triggers: [{ id: 'm', on: 'minute', actions: [{ do: 'inc', flag: 'ticks' }] }] })
  content.game.start.minute = -10
  const game = new Game({ content, bus: createBus(), renderer: new StubRenderer(), audio: new StubAudio(), ui: new StubUI(), store: memoryStore(), sleep: async () => {} })
  game.boot()
  await game.newGame()
  await flush()
  return { game, hooks: createDevHooks(game) }
}

describe('dev hooks', () => {
  it('setMinute accepts negative minutes; backward moves place the minute exactly and fire nothing', async () => {
    const { game, hooks } = await setup()
    expect(game.state.minute).toBe(-10)
    hooks.setMinute!(30)
    await game.story.idle()
    expect(game.state.minute).toBe(30)
    const ticks = game.state.flags.ticks
    hooks.setMinute!(-5)
    await game.story.idle()
    expect(game.state.minute).toBe(-5)
    expect(game.state.hour).toBe('23:00')
    expect(game.state.flags.ticks).toBe(ticks)
    hooks.setMinute!(-121)
    expect(game.state.minute).toBe(-5)
    hooks.setMinute!(130)
    await game.story.idle()
    expect(game.state.hour).toBe('01:00')
    hooks.setMinute!(70)
    await game.story.idle()
    expect([game.state.hour, game.state.minute]).toEqual(['00:00', 70])
  })
  it('a backward move into an earlier chapter enters it but fires no minute trigger on the way to the target', async () => {
    const content = makeContent({
      triggers: [
        { id: 'm70', on: 'minute', after: 70, once: false, actions: [{ do: 'inc', flag: 'm70' }] },
        { id: 'any', on: 'minute', once: false, actions: [{ do: 'inc', flag: 'anyMinute' }] },
        { id: 'ch0', on: 'chapter', target: '00:00', once: false, actions: [{ do: 'inc', flag: 'ch0' }] },
      ],
    })
    const game = new Game({ content, bus: createBus(), renderer: new StubRenderer(), audio: new StubAudio(), ui: new StubUI(), store: memoryStore(), sleep: async () => {} })
    game.boot()
    await game.newGame()
    await flush()
    const hooks = createDevHooks(game)
    hooks.setMinute!(130)
    await flush(); await game.story.idle()
    expect(game.state.flags).toMatchObject({ m70: 1, ch0: 1 })
    const any = game.state.flags.anyMinute
    const phoneClock = (game.ui as StubUI).phone.clock
    hooks.setMinute!(75)
    await flush(); await game.story.idle()
    expect([game.state.hour, game.state.minute]).toEqual(['00:00', 75])
    // entering the chapter is a chapter jump (its chapter trigger fires); no minute trigger fires on the way
    expect(game.state.flags).toMatchObject({ m70: 1, ch0: 2, anyMinute: any })
    expect((game.ui as StubUI).phone.clock).toBe(75)
    expect(phoneClock).toBe(130)
    // and a backward move inside the chapter fires nothing at all
    hooks.setMinute!(62)
    await flush(); await game.story.idle()
    expect(game.state.minute).toBe(62)
    expect(game.state.flags).toMatchObject({ m70: 1, ch0: 2, anyMinute: any })
  })
  it('run executes actions through the story', async () => {
    const { game, hooks } = await setup()
    await hooks.run!([{ do: 'set', flag: 'preset', value: 'dev' }, { do: 'chapter', hour: '03:00' }])
    expect(game.state.flags.preset).toBe('dev')
    expect(game.state.hour).toBe('03:00')
  })
})
