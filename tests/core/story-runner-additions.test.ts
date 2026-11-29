/** C24: the headless runner's new steps, on fixture content (hold + release, condition and background triggers,
 *  signal + chat queue, reply chips, handwriting compare, timed choices during real time). */
import { describe, expect, it } from 'vitest'
import { runPlaythrough, type Playthrough } from './runner'
import { makeContent } from './fixture'
import type { ContentBundle } from '../../src/content/schema'

function holdContent(): ContentBundle {
  const c = makeContent({
    triggers: [
      { id: 'st', on: 'start', actions: [{ do: 'hold', minute: 3 }, { do: 'timer', id: 'stuck' }] },
      { id: 'rel', on: 'condition', when: { at: 'V_B2' }, actions: [{ do: 'hold' }, { do: 'set', flag: 'released', value: true }] },
      { id: 'bg', on: 'condition', background: true, when: { timer: 'stuck', gte: 2 }, actions: [{ do: 'set', flag: 'bg_started', value: true }, { do: 'wait', sec: 1 }, { do: 'set', flag: 'bg_done', value: true }] },
      { id: 'nudge', on: 'condition', once: false, when: { timer: 'stuck', gte: 1 }, actions: [{ do: 'inc', flag: 'nudges' }, { do: 'timer', id: 'stuck' }] },
    ],
  })
  c.game.clock = { exit: 2, pushStep: 1 }
  return c
}

describe('runner: hold, release, condition and background triggers', () => {
  it('plays through', async () => {
    const script: Playthrough = {
      name: 'fixture: hold + release',
      steps: [
        { expectView: 'V_A1', expectMinute: 0, expectTimer: { stuck: [0, 0] } },
        { exit: 'x_out', expectView: 'V_B1', expectMinute: 2 },
        { exit: 'x_back', expectView: 'V_A1', expectMinute: 3 },
        { exit: 'x_out', expectMinute: 3, expectFlag: { released: null } },
        { turn: 'left', expectView: 'V_B2', expectFlag: { released: true } },
        { turn: 'right' },
        { exit: 'x_back', expectMinute: 4 },
        { real: 0.75, expectFlag: { nudges: null }, expectTimer: { stuck: [0.75, 0.75] } },
        { real: 0.5, expectFlag: { nudges: 1, bg_started: null }, expectTimer: { stuck: [0.25, 0.25] } },
        { real: 1, expectFlag: { nudges: 2 } },
      ],
    }
    const r = await runPlaythrough(holdContent(), script)
    expect(r.problems).toEqual([])
    expect(r.state.hold).toBeUndefined()
  })
  it('a background trigger runs while a choice waits', async () => {
    const c = holdContent()
    c.triggers.push({ id: 'ask', on: 'enterView', target: 'V_A2', actions: [{ do: 'choice', options: [{ label: '甲', actions: [{ do: 'set', flag: 'picked', value: 'a' }] }], timeout: 3, onTimeout: [{ do: 'set', flag: 'picked', value: 'timeout' }] }] })
    c.triggers = c.triggers.filter(t => t.id !== 'nudge')
    const r = await runPlaythrough(c, { steps: [
      { turn: 'left' },
      { real: 2.5, expectFlag: { bg_done: true, picked: null } },
      { real: 1, expectFlag: { picked: 'timeout' } },
    ] })
    expect(r.problems).toEqual([])
  })
})

describe('runner: signal, chat queue, replies, compare, cards', () => {
  function chatContent(): ContentBundle {
    const c = makeContent({
      triggers: [
        { id: 'st', on: 'start', actions: [{ do: 'chat', message: 'M1' }, { do: 'chat', message: 'M2', force: true }, { do: 'card', text: '二十三点' }] },
        { id: 'cmp', on: 'compare', target: 'B1|D_ESSAY', actions: [{ do: 'set', flag: 'matched', value: true }] },
        { id: 'sig', on: 'condition', when: { signal: { gte: 2 } }, actions: [{ do: 'set', flag: 'bars2', value: true }] },
      ],
    })
    c.locations[0]!.signal = 0
    c.locations[1]!.signal = 2
    c.chat.threads[0]!.members.push({ id: 'me', name: '我' })
    c.chat.messages.push(
      { id: 'M2', thread: 'G', from: 'a', text: '有信号吗', replies: [{ label: '有', message: 'M_ME', actions: [{ do: 'set', flag: 'replied', value: true }] }] },
      { id: 'M_ME', thread: 'G', from: 'me', text: '有' },
    )
    c.chat.threads[0]!.members[0]!.minSignal = 1
    c.docs.push({ id: 'D_ESSAY', title: '作文', paper: 'lined', sample: 'print', pages: [{ blocks: [{ text: '作文', hand: 'print' }] }] })
    return c
  }
  it('plays through', async () => {
    const r = await runPlaythrough(chatContent(), { steps: [
      { expectQueued: ['M1'], expectChat: ['M1', 'M2'] },
      { reply: { message: 'M2', index: 0 }, expectFlag: { replied: true }, expectChat: ['M_ME'], expectQueued: ['M1'] },
      { exit: 'x_out', expectView: 'V_B1', expectQueued: [], expectFlag: { bars2: true } },
      { signal: 0, exit: 'x_back' },
      { doc: 'D_ESSAY' },
      { compare: { block: 'B1', sample: 'D_ESSAY' }, expectFlag: { matched: true } },
    ] })
    expect(r.problems).toEqual([])
    expect(r.cards).toEqual(['二十三点'])
    expect(r.state.replies).toEqual({ M2: 0 })
    expect(r.state.compares).toEqual({ B1: ['D_ESSAY'] })
    expect(r.story.signal).toBe(0)
  })
  it('a reply to an undelivered or answered message fails the step', async () => {
    await expect(runPlaythrough(chatContent(), { steps: [{ reply: { message: 'M_ME', index: 0 } }] })).rejects.toThrow('has no reply 0')
    await expect(runPlaythrough(chatContent(), { steps: [{ reply: { message: 'M2', index: 0 } }, { reply: { message: 'M2', index: 0 } }] })).rejects.toThrow('already answered')
  })
})
