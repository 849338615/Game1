/** Game controller additions (ENGINE_ADDITIONS WP-CORE) against the stub renderer / audio / UI. */
import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { Game } from '../../src/core/game'
import { memoryStore, type KeyValueStore } from '../../src/core/save'
import type { ContentBundle, Trigger } from '../../src/content/schema'
import { StubAudio, StubRenderer, StubUI, SCREEN, flush } from './stubs'
import { makeContent } from './fixture'
import { loadContentFromDisk } from './runner'

function setup(o: { triggers?: Trigger[]; content?: ContentBundle; edit?: (c: ContentBundle) => void; store?: KeyValueStore } = {}) {
  const content = o.content ?? makeContent({ triggers: o.triggers })
  o.edit?.(content)
  const bus = createBus()
  const renderer = new StubRenderer()
  const audio = new StubAudio()
  const ui = new StubUI()
  const store = o.store ?? memoryStore()
  const game = new Game({ content, bus, renderer, audio, ui, store, sleep: async () => {} })
  game.boot()
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await flush(3)
      await game.story.idle()
    }
  }
  const tapFrame = async (fx: number, fy: number) => {
    bus.emit('input:tap', { x: fx * SCREEN.w, y: fy * SCREEN.h })
    await settle()
  }
  const start = async () => { await game.newGame(); await settle() }
  return { game, bus, renderer, audio, ui, store, content, settle, tapFrame, start }
}

describe('C2 beats clock costs', () => {
  it('clip exit +exit, clipless +pushStep, close-up and hotspot doc +closeup, turn +0', async () => {
    const t = setup({ edit: c => { c.game.clock = { exit: 3, pushStep: 1, closeup: 1 } } })
    await t.start()
    await t.tapFrame(0.03, 0.5) // turn left
    expect(t.game.state.view).toBe('V_A2')
    expect(t.game.state.minute).toBe(0)
    await t.tapFrame(0.97, 0.5) // turn back
    await t.tapFrame(0.12, 0.5) // h_box → close-up
    expect(t.game.state.view).toBe('C_BOX')
    expect(t.game.state.minute).toBe(1)
    await t.tapFrame(0.5, 0.5) // h_paper → doc
    expect(t.game.state.minute).toBe(2)
    await t.tapFrame(0.5, 0.97) // back out (no cost)
    expect(t.game.state.view).toBe('V_A1')
    expect(t.game.state.minute).toBe(2)
    await t.tapFrame(0.5, 0.5) // x_out, clip
    expect(t.game.state.minute).toBe(5)
    await t.tapFrame(0.07, 0.5) // x_back, no clip
    expect(t.game.state.minute).toBe(6)
  })
  it('Exit.minutes overrides; without game.clock a clip exit adds 2 and a clipless one 1 (no randomness)', async () => {
    const t = setup({ edit: c => { c.locations[0]!.views[0]!.exits![0]!.minutes = 7 } })
    await t.start()
    await t.tapFrame(0.5, 0.5)
    expect(t.game.state.minute).toBe(7)
    const d = setup()
    await d.start()
    await d.tapFrame(0.5, 0.5)
    expect(d.game.state.minute).toBe(2)
    await d.tapFrame(0.07, 0.5)
    expect(d.game.state.minute).toBe(3)
  })
})

describe('C7 choices one at a time', () => {
  it('a second choice waits for the first; neither resolves the other', async () => {
    const t = setup()
    await t.start()
    t.ui.holdChoices = true
    const p1 = t.game.choice('甲', ['一'])
    const p2 = t.game.choice('乙', ['二', '三'])
    await flush()
    expect(t.ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['甲'])
    t.ui.choiceGates.shift()!(0)
    expect(await p1).toBe(0)
    await flush()
    expect(t.ui.calls.filter(c => c[0] === 'choice').map(c => c[1])).toEqual(['甲', '乙'])
    t.ui.choiceGates.shift()!(1)
    expect(await p2).toBe(1)
    expect(t.game.canAct()).toBe(true)
  })
  it('a queued choice from an old epoch resolves −1 without being shown', async () => {
    const t = setup()
    await t.start()
    t.ui.holdChoices = true
    const p1 = t.game.choice('甲', ['一'])
    const p2 = t.game.choice('乙', ['二'])
    await flush()
    t.game.story.reset()
    t.ui.choiceGates.shift()!(0)
    expect(await p1).toBe(0)
    expect(await p2).toBe(-1)
    expect(t.ui.calls.filter(c => c[0] === 'choice')).toHaveLength(1)
  })
})

describe('C8 hour card', () => {
  it('the card reaches the UI with the hand font; without UI.card the text is a subtitle', async () => {
    const t = setup()
    await t.start()
    await t.game.story.run([{ do: 'card', text: '一点', sub: '查寝', hand: 'print', dur: 3 }])
    expect(t.ui.cards).toEqual([{ text: '一点', opts: { sub: '查寝', font: 'NotoSerifSC', dur: 3 } }])
    t.ui.card = undefined
    await t.game.story.run([{ do: 'card', text: '两点', dur: 0.01 }])
    expect(t.ui.subtitles).toContain('两点')
  })
})

describe('C9 HUD clock and pause reasons', () => {
  it('the HUD clock follows the clock mode, also on 继续', async () => {
    const store = memoryStore()
    const t = setup({ store })
    await t.start()
    expect(t.ui.hudClock.at(-1)).toBe(false)
    await t.game.story.run([{ do: 'clock', mode: 'realtime', rate: 60 }])
    expect(t.ui.hudClock.at(-1)).toBe(true)
    t.game.saveNow()
    const r = setup({ store })
    expect(await r.game.continueGame()).toBe(true)
    expect(r.ui.hudClock.at(-1)).toBe(true)
    await t.game.story.run([{ do: 'clock', mode: 'beats' }])
    expect(t.ui.hudClock.at(-1)).toBe(false)
  })
  it('ui:pause freezes the realtime clock and timers; hidden + settings stays paused until both clear', async () => {
    const t = setup()
    await t.start()
    await t.game.story.run([{ do: 'clock', mode: 'realtime', rate: 60 }])
    t.game.step(0.25); t.game.step(0.25); t.game.step(0.25); t.game.step(0.25)
    expect(t.game.state.minute).toBe(1)
    const night = t.game.state.timers!.night
    t.bus.emit('ui:pause', { paused: true })
    for (let i = 0; i < 12; i++) t.game.step(0.25)
    expect(t.game.state.minute).toBe(1)
    expect(t.game.state.timers!.night).toBe(night)
    const g = t.game as unknown as { setPauseReason(r: string, on: boolean): void }
    g.setPauseReason('hidden', true)
    t.bus.emit('ui:pause', { paused: false })
    for (let i = 0; i < 8; i++) t.game.step(0.25)
    expect(t.game.state.minute).toBe(1)
    g.setPauseReason('hidden', false)
    for (let i = 0; i < 4; i++) t.game.step(0.25)
    expect(t.game.state.minute).toBe(2)
  })
})

describe('C10 loop carry-over', () => {
  it('a loop ending keeps Notes and marks, remembers what was seen and resets record flags', async () => {
    const t = setup({ edit: c => { c.game.carryOver = ['notes', 'marks']; c.game.persistentFlags = ['meta'] } })
    await t.start()
    t.ui.docMarks = { B1: '假' }
    await t.tapFrame(0.12, 0.5)
    await t.tapFrame(0.5, 0.5) // read D_PAPER (kept)
    await t.game.story.run([{ do: 'note', note: 'N1' }, { do: 'set', flag: 'record_held', value: true }, { do: 'set', flag: 'meta', value: 1 }])
    await t.game.ending('loop')
    await t.settle()
    const s = t.game.state
    expect(s.loop).toBe(1)
    expect(s.notes).toEqual(['D_PAPER', 'N1'])
    expect(s.marks).toEqual({ B1: '假' })
    expect(s.flags).toEqual({ meta: 1 })
    expect(s.memory).toEqual(expect.arrayContaining(['h_box', 'h_paper', 'D_PAPER', 'N1']))
    expect(t.game.story.evaluate({ remembered: 'D_PAPER' })).toBe(true)
    expect(t.ui.phone.notes.map(n => n.id)).toEqual(['D_PAPER', 'N1'])
  })
})

function signalContent(c: ContentBundle): void {
  c.locations[0]!.signal = 0
  c.locations[1]!.signal = 2
  const th = c.chat.threads[0]!
  th.members[0]!.minSignal = 1
  th.members.push({ id: 'me', name: '我' })
  c.chat.messages.push(
    { id: 'M2', thread: 'G', from: 'a', text: '第二条' },
    { id: 'M3', thread: 'G', from: 'a', text: '第三条' },
    { id: 'M4', thread: 'G', from: 'a', text: '要满格', minSignal: 3 },
  )
}

describe('C11 signal and the chat queue', () => {
  it('queues at 0 bars without a banner, bursts in order when the signal returns; force bypasses', async () => {
    const t = setup({ edit: signalContent, triggers: [{ id: 'sig', on: 'condition', when: { signal: { gte: 1 } }, actions: [{ do: 'set', flag: 'has_signal', value: true }] }] })
    await t.start()
    expect(t.ui.phone.signals).toEqual([0])
    await t.game.story.run([{ do: 'chat', message: 'M1' }, { do: 'chat', message: 'M2' }, { do: 'chat', message: 'M4' }])
    expect(t.game.state.chatQueue).toEqual(['M1', 'M2', 'M4'])
    expect(t.ui.phone.chats.map(m => m.id)).toEqual(['M0'])
    expect(t.ui.notifications).toEqual([])
    expect(t.game.story.evaluate({ signal: { gte: 1 } })).toBe(false)
    await t.game.story.run([{ do: 'chat', message: 'M3', force: true }])
    expect(t.ui.phone.chats.map(m => m.id)).toEqual(['M0', 'M3'])
    await t.settle()
    expect(t.game.state.flags.has_signal).toBeUndefined()
    await t.tapFrame(0.5, 0.5) // → corridor, 2 bars
    await t.settle()
    expect(t.ui.phone.signals).toEqual([0, 2])
    expect(t.ui.phone.chats.map(m => m.id)).toEqual(['M0', 'M3', 'M1', 'M2'])
    expect(t.game.state.chatQueue).toEqual(['M4'])
    expect(t.game.state.flags.has_signal).toBe(true)
    expect(t.game.story.evaluate({ signal: { gte: 1 } })).toBe(true)
  })
  it('save / load keeps the queue (queued messages stay off the phone)', async () => {
    const store = memoryStore()
    const t = setup({ edit: signalContent, store })
    await t.start()
    await t.game.story.run([{ do: 'chat', message: 'M1' }])
    t.game.saveNow()
    const r = setup({ edit: signalContent, store })
    expect(await r.game.continueGame()).toBe(true)
    await r.settle()
    expect(r.game.state.chatQueue).toEqual(['M1'])
    expect(r.ui.phone.chats.map(m => m.id)).toEqual(['M0'])
  })
  it('a continued game in a place with signal delivers what it can', async () => {
    const store = memoryStore()
    const t = setup({ edit: signalContent, store })
    await t.start()
    await t.game.story.run([{ do: 'chat', message: 'M1' }])
    t.game.state.view = 'V_B1'
    t.game.saveNow()
    const r = setup({ edit: signalContent, store })
    await r.game.continueGame()
    await r.settle()
    expect(r.game.state.chatQueue).toEqual([])
    expect(r.ui.phone.chats.map(m => m.id)).toContain('M1')
  })
  it('content without signal settings never touches the signal bars', async () => {
    const { bundle } = loadContentFromDisk()
    // the real content sets signal per location: strip it to test the "no signal configured" path
    const strip = (o: unknown): void => {
      if (Array.isArray(o)) { o.forEach(strip); return }
      if (o && typeof o === 'object') {
        delete (o as Record<string, unknown>).signal
        delete (o as Record<string, unknown>).minSignal
        Object.values(o as Record<string, unknown>).forEach(strip)
      }
    }
    strip(bundle.locations)
    const t = setup({ content: bundle })
    await t.start()
    await t.tapFrame(0.5, 0.75)
    await t.settle()
    expect(t.ui.phone.signals).toEqual([])
  })
})

function chatContent(c: ContentBundle): void {
  const th = c.chat.threads[0]!
  th.members.push({ id: 'me', name: '周宁', variants: [{ when: { flag: 'erasure', gte: 1 }, name: '周□' }] })
  th.count = 48
  th.variants = [{ when: { flag: 'joined' }, count: 49 }]
  c.chat.messages.push(
    { id: 'Q1', thread: 'G', from: 'a', text: '你在吗', replies: [{ label: '在', message: 'Q1_ME', actions: [{ do: 'set', flag: 'replied', value: true }] }] },
    { id: 'Q1_ME', thread: 'G', from: 'me', text: '在', recalledWhen: { flag: 'erasure', gte: 2 } },
    { id: 'F1', thread: 'G', from: 'a', image: 'assets/img/chat/forum.webp', doc: 'D_FORUM' },
  )
  c.docs.push({ id: 'D_FORUM', title: '帖子', paper: 'screen', pages: [{ blocks: [{ text: '帖子内容', hand: 'print' }] }] })
}

describe('C12 chat replies, recall, ui:doc, thread variants', () => {
  it('a reply pushes its message and runs its actions once; it is not offered again after save / load', async () => {
    const store = memoryStore()
    const t = setup({ edit: chatContent, store })
    await t.start()
    await t.game.story.run([{ do: 'chat', message: 'Q1' }])
    expect(t.ui.phone.chats.find(m => m.id === 'Q1')!.replies).toHaveLength(1)
    t.bus.emit('ui:chatReply', { message: 'Q1', index: 0 })
    await t.settle()
    expect(t.game.state.replies).toEqual({ Q1: 0 })
    expect(t.game.state.flags.replied).toBe(true)
    expect(t.ui.phone.chats.find(m => m.id === 'Q1')!.replies).toBeUndefined()
    expect(t.ui.phone.chats.map(m => m.id)).toContain('Q1_ME')
    expect(t.ui.phone.calls.filter(c => c[0] === 'pushChat' && c[1] === 'Q1').at(-1)).toEqual(['pushChat', 'Q1', true])
    t.bus.emit('ui:chatReply', { message: 'Q1', index: 0 })
    t.bus.emit('ui:chatReply', { message: 'M0', index: 0 })
    await t.settle()
    expect(t.game.state.chat.filter(id => id === 'Q1_ME')).toHaveLength(1)
    t.game.saveNow()
    const r = setup({ edit: chatContent, store })
    await r.game.continueGame()
    expect(r.ui.phone.chats.find(m => m.id === 'Q1')!.replies).toBeUndefined()
  })
  it('recalledWhen flips delivered messages silently; a reload keeps them recalled', async () => {
    const store = memoryStore()
    const t = setup({ edit: chatContent, store })
    await t.start()
    await t.game.story.run([{ do: 'chat', message: 'Q1_ME' }])
    expect(t.ui.phone.chats.find(m => m.id === 'Q1_ME')!.recalled).toBeUndefined()
    const pushes = () => t.ui.phone.calls.filter(c => c[0] === 'pushChat' && c[1] === 'Q1_ME')
    expect(pushes()).toHaveLength(1)
    t.game.setFlag('erasure', 1)
    await t.settle()
    expect(pushes()).toHaveLength(1)
    t.game.setFlag('erasure', 2)
    await t.settle()
    expect(pushes()).toHaveLength(2)
    expect(pushes()[1]).toEqual(['pushChat', 'Q1_ME', true])
    expect(t.ui.phone.chats.find(m => m.id === 'Q1_ME')!.recalled).toBe(true)
    t.game.saveNow()
    const r = setup({ edit: chatContent, store })
    await r.game.continueGame()
    expect(r.ui.phone.chats.find(m => m.id === 'Q1_ME')!.recalled).toBe(true)
  })
  it('ui:doc opens a held doc with a fresh context and emits docClosed; unknown or unseen docs are ignored', async () => {
    const t = setup({ edit: chatContent, triggers: [{ id: 'dc', on: 'docClosed', target: 'D_PAPER', once: false, actions: [{ do: 'inc', flag: 'closed' }] }] })
    await t.start()
    t.bus.emit('ui:doc', { doc: 'D_PAPER' })
    t.bus.emit('ui:doc', { doc: 'NOPE' })
    t.bus.emit('ui:doc', { doc: 'D_FORUM' })
    await t.settle()
    expect(t.ui.calls.filter(c => c[0] === 'openDoc')).toEqual([])
    await t.tapFrame(0.12, 0.5)
    await t.tapFrame(0.5, 0.5) // read D_PAPER in C_BOX (lit view)
    await t.tapFrame(0.5, 0.97)
    expect(t.game.state.flags.closed).toBe(1)
    t.game.flashlight(false)
    t.bus.emit('ui:doc', { doc: 'D_PAPER' }) // from Notes, in the dark V_A1
    await t.settle()
    expect(t.ui.lastDocCtx!.lit).toBe(false)
    expect(t.game.state.flags.closed).toBe(2)
    await t.game.story.run([{ do: 'chat', message: 'F1' }])
    t.bus.emit('ui:doc', { doc: 'D_FORUM' }) // attached to a delivered message
    await t.settle()
    expect(t.ui.calls.filter(c => c[0] === 'openDoc').map(c => c[1])).toEqual(['D_PAPER', 'D_PAPER', 'D_FORUM'])
  })
  it('thread count and member name variants resolve; updateThreads once per change; banners use the resolved name', async () => {
    const t = setup({ edit: chatContent })
    await t.start()
    expect(t.ui.phone.threads[0]!.count).toBe(48)
    expect(t.ui.phone.threads[0]!.members.find(m => m.id === 'me')!.name).toBe('周宁')
    t.game.setFlag('joined', true)
    await t.settle()
    t.game.setFlag('unrelated', true)
    await t.settle()
    t.game.setFlag('erasure', 1)
    await t.settle()
    expect(t.ui.phone.threadUpdates.map(u => [u[0]!.count, u[0]!.members.find(m => m.id === 'me')!.name])).toEqual([[49, '周宁'], [49, '周□']])
    expect(t.ui.phone.threads[0]!.variants).toBeUndefined()
    await t.game.story.run([{ do: 'chat', message: 'Q1_ME' }])
    expect(t.ui.notifications.at(-1)).toBe('周□：在')
  })
})

describe('C13 notes sections and handwriting comparison', () => {
  it('notes reach the UI with sections and the fonts map', async () => {
    const t = setup({ edit: c => {
      c.game.noteSections = [{ id: 'files', title: '文件' }, { id: 'q', title: '问题' }]
      c.notes[0]!.section = 'q'
      c.notes[0]!.hand = 'print'
      c.docs[0]!.section = 'files'
    } })
    await t.start()
    await t.game.story.run([{ do: 'note', note: 'N1' }])
    await t.tapFrame(0.12, 0.5)
    await t.tapFrame(0.5, 0.5)
    expect(t.ui.phone.notes.map(n => [n.id, n.section, n.hand])).toEqual([['N1', 'q', 'print'], ['D_PAPER', 'files', undefined]])
    expect(t.ui.phone.notesMeta).toEqual({ sections: [{ id: 'files', title: '文件' }, { id: 'q', title: '问题' }], fonts: { print: 'NotoSerifSC' } })
  })
  it('the doc context lists held samples; onCompare records, persists and fires r|D', async () => {
    const store = memoryStore()
    const edit = (c: ContentBundle) => {
      c.game.hands.push({ id: 'xu', font: 'LongCang' })
      c.docs.push({ id: 'D_ESSAY', title: '作文', paper: 'lined', sample: 'xu', pages: [{ blocks: [{ text: '作文', hand: 'xu' }] }] })
      c.docs.push({ id: 'D_OTHER', title: '别的', paper: 'lined', sample: 'xu', pages: [{ blocks: [{ text: '别的', hand: 'xu' }] }] })
    }
    const t = setup({ edit, store, triggers: [{ id: 'cmp', on: 'compare', target: 'B1|D_ESSAY', actions: [{ do: 'set', flag: 'matched', value: true }] }] })
    await t.start()
    await t.game.story.run([{ do: 'doc', doc: 'D_ESSAY' }])
    await t.game.story.run([{ do: 'doc', doc: 'D_PAPER' }])
    const ctx = t.ui.lastDocCtx!
    expect(ctx.samples).toEqual([{ id: 'D_ESSAY', title: '作文', hand: 'xu' }])
    expect(ctx.compares).toEqual({})
    ctx.onCompare!('B1', 'D_ESSAY', true)
    ctx.onCompare!('B1', 'D_ESSAY', true)
    await t.settle()
    expect(t.game.state.compares).toEqual({ B1: ['D_ESSAY'] })
    expect(t.game.state.flags.matched).toBe(true)
    t.game.saveNow()
    const r = setup({ edit, store })
    await r.game.continueGame()
    await r.game.story.run([{ do: 'doc', doc: 'D_PAPER' }])
    expect(r.ui.lastDocCtx!.compares).toEqual({ B1: ['D_ESSAY'] })
  })
})

describe('C14 endings', () => {
  const endingsContent = (c: ContentBundle) => {
    c.game.credits = ['制作']
    c.game.strings['ending.erased.text'] = '查无此人'
    c.game.strings['ending.erased.c.text'] = '另一种\n结局'
    c.game.endings = {
      'erased.b': { heading: '查无此人', lines: [{ text: '应到五人', hand: 'print', color: '#27408b', write: true }, '她被点到了。'], voice: 'VO_1', voiceAt: 5, credits: false },
    }
  }
  it('looks up "<id>.<variant>", passes styled lines and the heading, plays the voice after stopAll', async () => {
    const t = setup({ edit: endingsContent })
    const events: unknown[] = []
    t.bus.on('game:ending', p => events.push(p))
    await t.start()
    await t.game.story.run([{ do: 'ending', id: 'erased', variant: 'b' }])
    expect(t.ui.endings[0]).toEqual({
      id: 'erased', lines: ['应到五人', '她被点到了。'], credits: undefined,
      opts: { heading: '查无此人', styled: [{ text: '应到五人', font: 'NotoSerifSC', color: '#27408b', write: true }, { text: '她被点到了。' }] },
    })
    const names = t.audio.calls.map(c => c[0])
    expect(names.lastIndexOf('stopAll')).toBeLessThan(names.lastIndexOf('say'))
    expect(t.audio.calls.find(c => c[0] === 'say')).toEqual(['say', 'VO_1'])
    expect(events).toEqual([{ id: 'erased', variant: 'b' }])
  })
  it('falls back to strings "ending.<id>.<variant>.text", then "ending.<id>.text"', async () => {
    const a = setup({ edit: endingsContent })
    await a.start()
    await a.game.story.run([{ do: 'ending', id: 'erased', variant: 'c' }])
    expect(a.ui.endings[0]).toMatchObject({ lines: ['另一种', '结局'], credits: ['制作'] })
    const b = setup({ edit: endingsContent })
    await b.start()
    await b.game.story.run([{ do: 'ending', id: 'erased', variant: 'zzz' }])
    expect(b.ui.endings[0]).toMatchObject({ lines: ['查无此人'] })
  })
  it('the sample-style ending is unchanged (strings only, no opts)', async () => {
    const t = setup()
    await t.start()
    await t.game.story.run([{ do: 'ending', id: 'counted' }])
    expect(t.ui.endings[0]).toEqual({ id: 'counted', lines: ['第一行', '第二行'], credits: undefined, opts: undefined })
  })
})

describe('C15 small fixes', () => {
  it('effect durations reach the renderer in milliseconds; the jump-scare shake is 600 ms', async () => {
    const t = setup()
    await t.start()
    await t.game.story.run([{ do: 'effect', kind: 'shake', dur: 2, strength: 0.5 }, { do: 'jumpScare', id: 'JS', sound: 'door', fallback: [] }])
    expect(t.renderer.effects).toContainEqual(['shake', { dur: 2000, strength: 0.5 }])
    expect(t.renderer.effects).toContainEqual(['shake', { dur: 600, strength: 1 }])
    expect(t.renderer.effects).toContainEqual(['flash', { dur: 300, strength: 1 }])
  })
  it('subtitle() shows nothing with subtitles off but still takes its time', async () => {
    const t = setup()
    await t.start()
    t.game.applySettings({ ...t.game.settings, subtitles: false })
    const t0 = Date.now()
    await t.game.subtitle('字幕', 0.05)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(40)
    expect(t.ui.subtitles).toEqual([])
  })
  it('VoiceLine.label overrides the speaker; "" hides it', async () => {
    const shown: (string | undefined)[] = []
    const t = setup({ edit: c => { c.voice.push({ id: 'VL', file: 'a.m4a', speaker: '韩姨', text: '点名', label: '韩姨（广播）' }, { id: 'VE', file: 'b.m4a', speaker: '韩姨', text: '回声', label: '' }) } })
    t.ui.subtitle = (text: string | null, speaker?: string) => { if (text) shown.push(speaker) }
    await t.start()
    await t.game.say('VL')
    await t.game.say('VE')
    await t.game.say('VO_1')
    expect(shown).toEqual(['韩姨（广播）', undefined, '某人'])
  })
  it('Sound.caption shows with subtitles on, not over a voice line', async () => {
    const t = setup({ edit: c => { c.sounds.find(s => s.id === 'rattle')!.caption = '〔咔哒〕' } })
    await t.start()
    t.game.sound('rattle')
    expect(t.ui.subtitles.at(-1)).toBe('〔咔哒〕')
    t.game.sound('rattle')
    expect(t.ui.subtitles.filter(s => s === '〔咔哒〕')).toHaveLength(2)
    // a voice line owns the subtitle: no caption over it
    t.audio.say = async (_id, onSub) => { onSub?.('说话', '某人'); t.game.sound('rattle'); await flush(); onSub?.(null) }
    await t.game.say('VO_1')
    expect(t.ui.subtitles.filter(s => s === '〔咔哒〕')).toHaveLength(2)
    t.game.applySettings({ ...t.game.settings, subtitles: false })
    t.game.sound('rattle')
    expect(t.ui.subtitles.filter(s => s === '〔咔哒〕')).toHaveLength(2)
  })
  it('the optional "turn" sound plays on every turn', async () => {
    const t = setup({ edit: c => { c.sounds.push({ id: 'turn', files: ['assets/audio/turn.m4a'], bus: 'sfx' }) } })
    await t.start()
    await t.tapFrame(0.03, 0.5)
    expect(t.audio.plays.filter(p => p.id === 'turn')).toHaveLength(1)
  })
})

function variantContent(c: ContentBundle): void {
  const v = c.locations[0]!.views[0]!
  v.variants = [
    { id: 'cutv', when: { flag: 'c' }, still: 'assets/img/c.webp', fade: 0 },
    { id: 'slow', when: { flag: 's' }, still: 'assets/img/s.webp', fade: 6 },
  ]
  v.layers = [{ id: 'sign', kind: 'light', rect: [0.4, 0.1, 0.5, 0.2], when: { flag: 'lamp' } }]
  v.exits![0]!.actions = [{ do: 'set', flag: 'c', value: true }]
  const b1 = c.locations[1]!.views[0]!
  b1.exits!.push({ id: 'x_self', to: 'V_B1', area: [0.6, 0.2, 0.7, 0.9] })
}

describe('C16 re-resolve and self-exits', () => {
  it('variant fades: 0 = cut, 6 s = fadeMs 6000; a layer-only change re-shows the view', async () => {
    const t = setup({ edit: variantContent })
    await t.start()
    t.game.setFlag('c', true)
    await t.settle()
    expect(t.renderer.showViews.at(-1)).toEqual(['V_A1', 'cut', undefined])
    t.game.setFlag('c', false)
    t.game.setFlag('s', true)
    await t.settle()
    expect(t.renderer.showViews.at(-1)).toEqual(['V_A1', 'fade', { fadeMs: 6000 }])
    const n = t.renderer.showViews.length
    t.game.setFlag('lamp', true)
    await t.settle()
    expect(t.renderer.showViews).toHaveLength(n + 1)
    expect(t.game.current!.layers![0]!.active).toBe(true)
  })
  it('exit actions do not re-render the departure view', async () => {
    const t = setup({ edit: variantContent })
    await t.start()
    const before = t.renderer.showViews.length
    await t.tapFrame(0.5, 0.5) // x_out sets c (V_A1 would cut to its variant)
    expect(t.game.state.view).toBe('V_B1')
    expect(t.renderer.showViews.slice(before).filter(s => s[0] === 'V_A1')).toEqual([])
    expect(t.renderer.calls).toContainEqual(['transition', 'T_OUT', 'V_B1'])
    await t.tapFrame(0.07, 0.5)
    expect(t.renderer.view!.still).toBe('assets/img/c.webp')
  })
  it('a self-arrival emits enterView and re-arms dwell', async () => {
    const t = setup({ edit: variantContent, triggers: [
      { id: 'ev', on: 'enterView', target: 'V_B1', once: false, actions: [{ do: 'inc', flag: 'enter' }] },
      { id: 'dw', on: 'dwell', target: 'V_B1', after: 1, once: false, actions: [{ do: 'inc', flag: 'dwell' }] },
    ] })
    await t.start()
    await t.tapFrame(0.5, 0.5)
    for (let i = 0; i < 8; i++) t.game.step(0.25)
    await t.settle()
    expect(t.game.state.flags).toMatchObject({ enter: 1, dwell: 1 })
    await t.tapFrame(0.65, 0.5) // x_self
    expect(t.game.state.flags.enter).toBe(2)
    for (let i = 0; i < 8; i++) t.game.step(0.25)
    await t.settle()
    expect(t.game.state.flags.dwell).toBe(2)
  })
})

describe('C18 pass-throughs', () => {
  it('no procedural footsteps when the clip carries them; move focus is the exit area centre', async () => {
    const t = setup({ edit: c => { c.clips[0]!.footsteps = false } })
    await t.start()
    await t.tapFrame(0.5, 0.5)
    expect(t.audio.calls.filter(c => c[0] === 'footsteps')).toEqual([])
    await t.tapFrame(0.07, 0.5)
    expect(t.renderer.moves.at(-1)).toEqual(['V_A1', 'walk', { focus: [0.075, 0.55] }])
  })
  it('battery runs from game.battery[0] at the start to [1] at 05:30', async () => {
    const t = setup({ edit: c => { c.game.battery = [64, 41]; c.game.start.minute = -10 } })
    await t.start()
    expect(t.ui.phone.battery).toBe(64)
    await t.game.story.run([{ do: 'time', minute: 390 }])
    expect(t.ui.phone.battery).toBe(41)
    await t.game.story.run([{ do: 'time', minute: 190 }])
    expect(t.ui.phone.battery).toBe(Math.round(64 + (41 - 64) * (200 / 400)))
    const d = setup()
    await d.start()
    expect(d.ui.phone.battery).toBe(82)
  })
  it('sound options, phone thread / caller and trace fade reach audio and UI', async () => {
    const t = setup()
    await t.start()
    await t.game.story.run([
      { do: 'sound', sound: 'door', at: { az: 270, el: 70, dist: 4 }, to: { az: 90, el: 70, dist: 4 }, move: 14, reverb: 0, fadeIn: 8, occlusion: 0.95 },
      { do: 'phone', open: true, app: 'chat', thread: 'G' },
      { do: 'phone', ring: true, caller: '孙婷' },
      { do: 'trace', text: '许静', fade: true, actions: [] },
    ])
    expect(t.audio.plays.find(p => p.id === 'door')!.opts).toMatchObject({ at: { az: 270, el: 70, dist: 4 }, to: { az: 90, el: 70, dist: 4 }, move: 14, reverb: 0, fadeIn: 8, occlusion: 0.95 })
    expect(t.ui.phone.calls).toContainEqual(['open', 'chat', 'G'])
    expect(t.ui.phone.calls).toContainEqual(['ring', true, '孙婷'])
    expect(t.ui.traces.at(-1)).toMatchObject({ text: '许静', opts: { fade: true } })
  })
  it('clip refs carry endFade', async () => {
    const t = setup({ edit: c => { c.clips[0]!.endFade = 0.6 } })
    expect(t.game.clipRef('T_OUT')!.endFade).toBe(0.6)
  })
  it('the audio preload list includes voice ids', async () => {
    const t = setup({ edit: c => { c.locations[0]!.views[0]!.preload = ['VO_1'] } })
    await t.start()
    expect(t.audio.preloads.some(l => l.includes('VO_1'))).toBe(true)
  })
})

function cctvContent(split: boolean) {
  return (c: ContentBundle) => {
    const mon = c.locations[1]!.views[2]!
    if (split) mon.cctvLayout = 'split4'
    mon.feeds = [
      { id: 'F1', name: '通道1', view: 'V_A1', channel: 1, stamp: { date: '1999-01-20' } },
      { id: 'F1b', name: '通道1　二', view: 'V_A2', channel: 1 },
      { id: 'F2', name: '通道2　回放', view: 'V_B1', still: 'assets/img/cctv_b1.webp', channel: 2, stamp: { date: '2019-01-20', minute: 180, alt: '1999-01-20', altEvery: 0.7 } },
      { id: 'F4', name: '通道4', view: 'V_A2', channel: 4, noSignal: true },
    ]
    c.game.strings['cctv.noSignal'] = '无信号'
  }
}

describe('C19 CCTV', () => {
  it('stamps: the feed date, a fixed DVR minute, an alternating date and 无信号', async () => {
    const t = setup({ edit: cctvContent(false) })
    await t.start()
    await t.game.story.run([{ do: 'chapter', hour: '01:00' }, { do: 'time', minute: 130 }])
    await t.game.jumpToView('C_MON', 'cut')
    await t.settle()
    expect(t.renderer.cctv!.name).toBe('通道1')
    expect(t.renderer.cctv!.time).toMatch(/^1999-01-21 01:10:\d\d$/)
    const right = async () => { await t.tapFrame(0.97, 0.5) }
    await right()
    await right()
    expect(t.renderer.cctv!.name).toBe('通道2　回放')
    expect(t.renderer.cctv!.time).toMatch(/^2019-01-21 02:00:\d\d$/)
    expect(t.renderer.cctv!.timeAlt).toMatch(/^1999-01-21 02:00:\d\d$/)
    expect(t.renderer.cctv!.altEvery).toBe(0.7)
    await right()
    expect(t.renderer.cctv).toMatchObject({ name: '通道4', time: '无信号', noSignal: true })
    expect(t.renderer.cctv!.split).toBeUndefined()
  })
  it('split4: overview → tap a quadrant → cycle that channel → back to the overview → leave', async () => {
    const t = setup({ edit: cctvContent(true) })
    t.renderer.cctvSplit = true
    await t.start()
    await t.game.jumpToView('C_MON', 'cut')
    await t.settle()
    const split = t.renderer.cctv!.split!
    expect(split.map(f => f?.name ?? null)).toEqual(['通道1', '通道2　回放', null, '通道4'])
    expect(t.renderer.cctv!.name).toBe('通道1')
    expect(t.game.state.seen).toEqual(expect.arrayContaining(['F1', 'F2', 'F4']))
    await t.tapFrame(0.25, 0.25) // quadrant 1
    expect(t.renderer.cctv!.split).toBeUndefined()
    expect(t.renderer.cctv!.name).toBe('通道1')
    await t.tapFrame(0.97, 0.5)
    expect(t.renderer.cctv!.name).toBe('通道1　二')
    await t.tapFrame(0.97, 0.5)
    expect(t.renderer.cctv!.name).toBe('通道1')
    await t.tapFrame(0.5, 0.97) // back → overview
    expect(t.renderer.cctv!.split).toHaveLength(4)
    expect(t.game.inCctv).toBe(true)
    await t.tapFrame(0.25, 0.75) // empty quadrant 3: nothing
    expect(t.renderer.cctv!.split).toHaveLength(4)
    await t.tapFrame(0.75, 0.75) // quadrant 4
    expect(t.renderer.cctv!.name).toBe('通道4')
    await t.tapFrame(0.97, 0.5) // only one feed on channel 4: no cycling
    expect(t.renderer.cctv!.name).toBe('通道4')
    await t.tapFrame(0.5, 0.97)
    await t.tapFrame(0.5, 0.97) // leave
    expect(t.game.inCctv).toBe(false)
    expect(t.game.state.view).toBe('V_B2')
  })
  it('without renderer split support the feeds cycle as before', async () => {
    const t = setup({ edit: cctvContent(true) })
    await t.start()
    await t.game.jumpToView('C_MON', 'cut')
    await t.settle()
    expect(t.renderer.cctv!.split).toBeUndefined()
    const names: string[] = []
    for (let i = 0; i < 4; i++) { names.push(t.renderer.cctv!.name); await t.tapFrame(0.97, 0.5) }
    expect(names).toEqual(['通道1', '通道1　二', '通道2　回放', '通道4'])
  })
})

describe('C22 cues of graded and trimmed clips', () => {
  it('gradeOf inherits the source cues; trim drops outside cues and shifts by −start', () => {
    const t = setup({ edit: c => {
      c.clips.push(
        { id: 'T_OUT_G', kind: 'transition', file: 'assets/video/t_out_g.mp4', duration: 2, derive: { gradeOf: 'T_OUT', grade: { exposure: -2 } } },
        { id: 'T_OUT_GT', kind: 'transition', file: 'assets/video/t_out_gt.mp4', duration: 1, derive: { gradeOf: 'T_OUT', trim: [0.05, 1.05] } },
        { id: 'T_OUT_LATE', kind: 'transition', file: 'assets/video/t_out_late.mp4', duration: 1, derive: { gradeOf: 'T_OUT', trim: [0.5, 1.5] } },
        { id: 'T_OUT_RT', kind: 'transition', file: 'assets/video/t_out_rt.mp4', duration: 2, derive: { retimeOf: 'T_OUT', trim: [0, 1] } },
        { id: 'T_OUT_GG', kind: 'transition', file: 'assets/video/t_out_gg.mp4', duration: 2, derive: { gradeOf: 'T_OUT_G' } },
      )
    } })
    const cues = (id: string) => t.game.cuesOf(t.game.index.clips.get(id)!).map(c => [c.sound, Number(c.t.toFixed(4))])
    expect(cues('T_OUT_G')).toEqual([['door', 0.1]])
    expect(cues('T_OUT_GT')).toEqual([['door', 0.05]])
    expect(cues('T_OUT_LATE')).toEqual([])
    expect(cues('T_OUT_RT')).toEqual([['door', 0.2]])
    expect(cues('T_OUT_GG')).toEqual([['door', 0.1]])
  })
})
