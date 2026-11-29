/**
 * Game controller fixes from the engine-additions review: endings and the title screen halt the story, orphaned
 * choices are dismissed, the chat burst survives a session change, the arrival keeps the story paused, and a jump
 * scare's sound shows its caption.
 */
import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { Game } from '../../src/core/game'
import { memoryStore, type KeyValueStore } from '../../src/core/save'
import type { ContentBundle, Trigger } from '../../src/content/schema'
import type { EndingOpts, ResolvedView } from '../../src/core/contracts'
import { StubAudio, StubRenderer, StubUI, flush } from './stubs'
import { makeContent } from './fixture'

/** a sleep the test resolves by hand (used by `wait`, chat bursts and ending voices) */
function manualSleep() {
  const pending: (() => void)[] = []
  return { pending, sleep: () => new Promise<void>(r => pending.push(r)), next: () => pending.shift()?.() }
}

/** a UI whose ending card stays up until the test ends it */
class HeldEndingUI extends StubUI {
  endGates: (() => void)[] = []
  override async showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[], opts?: EndingOpts): Promise<void> {
    this.endings.push({ id, lines, credits, opts })
    this.calls.push(['showEnding', id])
    await new Promise<void>(r => this.endGates.push(r))
  }
}

/** a renderer whose showView can be held open */
class HeldRenderer extends StubRenderer {
  hold = false
  gates: (() => void)[] = []
  override async showView(view: ResolvedView, style?: string, opts?: { fadeMs?: number }): Promise<void> {
    if (this.hold) await new Promise<void>(r => this.gates.push(r))
    return super.showView(view, style, opts)
  }
}

function setup(o: { triggers?: Trigger[]; edit?: (c: ContentBundle) => void; store?: KeyValueStore; ui?: StubUI; renderer?: StubRenderer; sleep?: (s: number) => Promise<void> } = {}) {
  const content = makeContent({ triggers: o.triggers })
  o.edit?.(content)
  const bus = createBus()
  const renderer = o.renderer ?? new StubRenderer()
  const audio = new StubAudio()
  const ui = o.ui ?? new StubUI()
  const store = o.store ?? memoryStore()
  let titles = 0
  const game = new Game({ content, bus, renderer, audio, ui, store, sleep: o.sleep ?? (async () => {}), onTitle: () => { titles++ } })
  game.boot()
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await flush(3)
      await game.story.idle()
    }
  }
  return { game, bus, renderer, audio, ui, store, settle, titles: () => titles }
}

const BG_DOOR: Trigger = { id: 'bg', on: 'start', background: true, actions: [{ do: 'wait', sec: 1 }, { do: 'sound', sound: 'door' }, { do: 'goto', view: 'V_B1' }] }

describe('endings and the title screen halt the story', () => {
  it('a background run waiting when an ending starts plays nothing and moves nowhere behind the card', async () => {
    const ms = manualSleep()
    const ui = new HeldEndingUI()
    const t = setup({ ui, sleep: ms.sleep, triggers: [BG_DOOR, { id: 'end', on: 'flag', target: 'go', actions: [{ do: 'ending', id: 'counted' }] }] })
    await t.game.newGame()
    await t.settle()
    expect(t.game.story.backgroundRuns()).toEqual(['bg'])
    expect(ms.pending).toHaveLength(1)
    t.game.setFlag('go', true)
    await t.settle()
    expect(ui.endings.map(e => e.id)).toEqual(['counted'])
    expect(t.game.story.backgroundRuns()).toEqual([])
    const stopAt = t.audio.calls.map(c => c[0]).lastIndexOf('stopAll')
    expect(stopAt).toBeGreaterThanOrEqual(0)
    ms.next() // the background run's wait ends while the card is up
    await t.settle()
    expect(t.audio.plays.map(p => p.id)).not.toContain('door')
    expect(t.game.state.view).toBe('V_A1')
    expect(t.renderer.calls.some(c => c[1] === 'V_B1')).toBe(false)
    ui.endGates.shift()!()
    await t.settle()
    expect(t.titles()).toBe(1)
  })
  it('quitting to the title stops background runs (no sounds, no moves on the title screen)', async () => {
    const ms = manualSleep()
    const t = setup({ sleep: ms.sleep, triggers: [BG_DOOR] })
    await t.game.newGame()
    await t.settle()
    expect(t.game.story.backgroundRuns()).toEqual(['bg'])
    t.bus.emit('ui:menu', undefined)
    expect(t.titles()).toBe(1)
    expect(t.game.story.backgroundRuns()).toEqual([])
    ms.next()
    await t.settle()
    expect(t.audio.plays.map(p => p.id)).not.toContain('door')
    expect(t.renderer.calls.some(c => c[1] === 'V_B1')).toBe(false)
    // the save is the continued game
    const r = setup({ store: t.store })
    expect(await r.game.continueGame()).toBe(true)
    expect(r.game.state.view).toBe('V_A1')
  })
})

describe('a choice whose run ended never blocks the next one', () => {
  it('a loop ending from a background trigger dismisses the open foreground choice; the new night’s choice shows', async () => {
    const ui = new StubUI()
    ui.holdChoices = true
    const t = setup({
      ui,
      triggers: [
        { id: 'ask', on: 'flag', target: 'ask', actions: [{ do: 'choice', prompt: '旧', options: [{ label: '一', actions: [{ do: 'set', flag: 'old_answer', value: true }] }] }] },
        { id: 'loopnow', on: 'flag', target: 'loopnow', background: true, actions: [{ do: 'ending', id: 'loop' }] },
        { id: 'newnight', on: 'start', when: { loop: { gte: 1 } }, actions: [{ do: 'choice', prompt: '新', options: [{ label: '二', actions: [{ do: 'set', flag: 'new_answer', value: true }] }] }] },
      ],
    })
    await t.game.newGame()
    await t.settle()
    // (the held foreground choices keep the story busy: wait with flushes, not idle())
    t.game.setFlag('ask', true)
    await flush(10)
    expect(ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['旧'])
    expect(t.game.canAct()).toBe(false)
    t.game.setFlag('loopnow', true)
    await flush(30)
    expect(t.game.state.loop).toBe(1)
    expect(ui.dismissed).toContain('choice')
    expect(ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['旧', '新'])
    ui.choiceGates.shift()!(0)
    await t.settle()
    expect(t.game.state.flags.new_answer).toBe(true)
    expect(t.game.state.flags.old_answer).toBeUndefined()
    expect(t.game.canAct()).toBe(true)
  })
  it('a cancelled background trigger’s choice is dismissed at once; input and later choices are free', async () => {
    const ui = new StubUI()
    ui.holdChoices = true
    const t = setup({
      ui,
      triggers: [
        { id: 'bgask', on: 'flag', target: 'bgask', background: true, actions: [{ do: 'choice', prompt: '背景', options: [{ label: '一', actions: [{ do: 'set', flag: 'bg_answer', value: true }] }] }] },
      ],
    })
    await t.game.newGame()
    await t.settle()
    t.game.setFlag('bgask', true)
    await t.settle()
    expect(t.game.canAct()).toBe(false)
    await t.game.story.run([{ do: 'cancel', trigger: 'bgask' }])
    await t.settle()
    expect(ui.dismissed).toEqual(['choice'])
    expect(t.game.canAct()).toBe(true)
    const next = t.game.choice('下一个', ['甲'])
    await flush()
    expect(ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['背景', '下一个'])
    ui.choiceGates.shift()!(0)
    expect(await next).toBe(0)
    expect(t.game.state.flags.bg_answer).toBeUndefined()
  })
  it('without UI.dismiss the chain still moves on (the next choice replaces the stale one)', async () => {
    const ui = new StubUI()
    ui.holdChoices = true
    ui.dismiss = undefined
    const t = setup({
      ui,
      triggers: [{ id: 'bgask', on: 'flag', target: 'bgask', background: true, actions: [{ do: 'choice', prompt: '背景', options: [{ label: '一', actions: [] }] }] }],
    })
    await t.game.newGame()
    await t.settle()
    t.game.setFlag('bgask', true)
    await t.settle()
    await t.game.story.run([{ do: 'cancel', trigger: 'bgask' }])
    await t.settle()
    expect(t.game.canAct()).toBe(true)
    void t.game.choice('下一个', ['甲'])
    await flush()
    expect(ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['背景', '下一个'])
  })
  it('a cancelled background trace or hour card is dismissed too', async () => {
    const ui = new StubUI()
    let endTrace!: () => void
    ui.trace = async () => new Promise<void>(r => { endTrace = r })
    ui.card = async () => new Promise<void>(() => {})
    ui.dismiss = kind => { ui.dismissed.push(kind); if (kind === 'trace') endTrace() }
    const t = setup({
      ui,
      triggers: [
        { id: 'bgt', on: 'flag', target: 'bgt', background: true, actions: [{ do: 'trace', text: '周宁', actions: [] }] },
        { id: 'bgc', on: 'flag', target: 'bgc', background: true, actions: [{ do: 'card', text: '一点', dur: 60 }] },
      ],
    })
    await t.game.newGame()
    await t.settle()
    t.game.setFlag('bgt', true)
    t.game.setFlag('bgc', true)
    await t.settle()
    expect(t.game.canAct()).toBe(false)
    await t.game.story.run([{ do: 'cancel', trigger: 'bgt' }, { do: 'cancel', trigger: 'bgc' }])
    await t.settle()
    expect(ui.dismissed.sort()).toEqual(['card', 'trace'])
    expect(t.game.canAct()).toBe(true)
  })
})

describe('chat burst across a session change', () => {
  it('a flush asked for while the old burst slept is served when that burst stops', async () => {
    const ms = manualSleep()
    const store = memoryStore()
    const edit = (c: ContentBundle) => {
      c.locations[0]!.signal = 0
      c.locations[1]!.signal = 4
      c.chat.messages.push(
        { id: 'M2', thread: 'G', from: 'a', text: '第二条', minSignal: 1 },
        { id: 'M3', thread: 'G', from: 'a', text: '第三条', minSignal: 1 },
        { id: 'M4', thread: 'G', from: 'a', text: '第四条', minSignal: 1 },
      )
    }
    const t = setup({ edit, store, sleep: ms.sleep })
    await t.game.newGame()
    await t.settle()
    await t.game.story.run([{ do: 'chat', message: 'M2' }, { do: 'chat', message: 'M3' }, { do: 'chat', message: 'M4' }])
    expect(t.game.state.chatQueue).toEqual(['M2', 'M3', 'M4'])
    await t.game.jumpToView('V_B1', 'cut')
    await t.settle()
    expect(t.game.state.chatQueue).toEqual(['M3', 'M4'])
    expect(ms.pending).toHaveLength(1) // the burst sleeps before M3
    t.game.quitToTitle()
    expect(await t.game.continueGame()).toBe(true)
    await t.settle()
    ms.next() // the old burst wakes into a new session and stops; the new session's flush runs now
    await t.settle()
    expect(t.game.state.chatQueue).toEqual(['M4'])
    ms.next()
    await t.settle()
    expect(t.game.state.chatQueue).toEqual([])
    expect(t.ui.phone.chats.map(m => m.id)).toEqual(expect.arrayContaining(['M2', 'M3', 'M4']))
  })
})

describe('the first arrival keeps the story paused', () => {
  it('a settings toggle during the arrival does not unpause the story; the arrival does', async () => {
    const renderer = new HeldRenderer()
    const t = setup({
      renderer,
      triggers: [{ id: 'cond', on: 'condition', when: { flag: 'early' }, actions: [{ do: 'set', flag: 'cond_ran', value: true }] }],
    })
    renderer.hold = true
    const started = t.game.newGame()
    await flush()
    expect(renderer.gates).toHaveLength(1)
    t.bus.emit('ui:pause', { paused: true })
    t.bus.emit('ui:pause', { paused: false })
    expect(t.game.story.paused).toBe(true)
    t.game.state.flags.early = true
    t.game.step(0.5)
    await flush()
    expect(t.game.state.flags.cond_ran).toBeUndefined()
    expect(t.game.state.timers!.night).toBe(0)
    renderer.hold = false
    renderer.gates.shift()!()
    await started
    expect(t.game.story.paused).toBe(false)
    t.game.step(0.3)
    await t.settle()
    expect(t.game.state.flags.cond_ran).toBe(true)
  })
})

describe('captions', () => {
  it('a jump scare’s sound shows its caption', async () => {
    const t = setup({ edit: c => { c.sounds.find(s => s.id === 'door')!.caption = '〔砰〕' } })
    await t.game.newGame()
    await t.settle()
    await t.game.story.run([{ do: 'jumpScare', id: 'JS', sound: 'door', fallback: [] }])
    expect(t.ui.subtitles).toContain('〔砰〕')
  })
})
