/** Story engine additions: C1 prologue minutes, C2 beats clock, C3 holds, C4 at, C5 timers + condition triggers,
 *  C6 background triggers + cancel, C7 choice reprompt, C8 card, C9 clock → onStateChange, pass-throughs. */
import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { createStoryEngine, type StoryOptions } from '../../src/core/story'
import type { Action, ContentBundle, Game, Trigger } from '../../src/content/schema'
import { FakeHost, flush } from './stubs'
import { makeContent } from './fixture'

function setup(triggers: Trigger[] = [], o: { game?: Partial<Game>; start?: Partial<Game['start']>; sequences?: Record<string, Action[]>; opts?: StoryOptions; content?: (c: ContentBundle) => void } = {}) {
  const host = new FakeHost()
  const content = makeContent({ triggers, sequences: o.sequences })
  content.game = { ...content.game, ...o.game, start: { ...content.game.start, ...o.start } }
  o.content?.(content)
  const warnings: string[] = []
  const story = createStoryEngine(content, host, createBus(), { sleep: async () => {}, warn: m => warnings.push(m), ...o.opts })
  return { host, story, warnings, content }
}

/** a sleep the test resolves by hand */
function manualSleep() {
  const pending: { sec: number; resolve: () => void }[] = []
  return {
    pending,
    sleep: (sec: number) => new Promise<void>(r => pending.push({ sec, resolve: r })),
    next: async () => { await flush(); const p = pending.shift(); p?.resolve(); await flush(); return p },
  }
}

const tickFor = (story: { tick(d: number): void }, sec: number, step = 0.25) => {
  for (let t = 0; t < sec - 1e-9; t += step) story.tick(Math.min(step, sec - t))
}

describe('C1 prologue minutes', () => {
  it('a fresh night starts at start.minute; minute triggers fire across negative minutes', async () => {
    const { story } = setup([
      { id: 'm-2', on: 'minute', after: -2, actions: [{ do: 'set', flag: 'at2258', value: true }] },
      { id: 'm0', on: 'minute', after: 0, actions: [{ do: 'set', flag: 'at2300', value: true }] },
    ], { start: { minute: -10 } })
    story.reset()
    expect(story.state.minute).toBe(-10)
    await story.run([{ do: 'time', minute: -1 }])
    await story.idle()
    expect(story.state.flags).toMatchObject({ at2258: true })
    expect(story.getFlag('at2300')).toBeUndefined()
    await story.run([{ do: 'time', minute: -50 }])
    expect(story.state.minute).toBe(-50)
    await story.run([{ do: 'time', minute: -500 }])
    expect(story.state.minute).toBe(-120)
  })
  it('backward moves fire nothing; the first chapter owns the prologue minutes', async () => {
    const { story } = setup([{ id: 'm', on: 'minute', actions: [{ do: 'inc', flag: 'n' }] }], { start: { minute: -10 } })
    story.reset()
    await story.run([{ do: 'time', minute: -20 }])
    await story.idle()
    expect(story.getFlag('n')).toBeUndefined()
    story.setChapter('23:00')
    expect(story.state.minute).toBe(-20)
  })
})

describe('C2 beats clock: idle advances and holdBefore', () => {
  it('+1 capped minute per idleSec of real time without a minute change; minute changes reset it', () => {
    const { story } = setup([], { game: { clock: { idleSec: 45 } } })
    tickFor(story, 44.9)
    expect(story.state.minute).toBe(0)
    tickFor(story, 0.1)
    expect(story.state.minute).toBe(1)
    tickFor(story, 40)
    story.advance(2, { cap: true })
    expect(story.state.minute).toBe(3)
    tickFor(story, 44)
    expect(story.state.minute).toBe(3)
    tickFor(story, 1)
    expect(story.state.minute).toBe(4)
  })
  it('no idle advance while paused, in realtime mode, or without idleSec', async () => {
    const a = setup([], { game: { clock: { idleSec: 10 } } })
    a.story.setPaused(true)
    tickFor(a.story, 30)
    expect(a.story.state.minute).toBe(0)
    a.story.setPaused(false)
    await a.story.run([{ do: 'clock', mode: 'realtime', rate: 0.0001 }])
    tickFor(a.story, 30)
    expect(a.story.state.minute).toBe(0)
    const b = setup()
    tickFor(b.story, 120)
    expect(b.story.state.minute).toBe(0)
  })
  it('holdBefore caps beats advances that many minutes before the next chapter', () => {
    const { story } = setup([], { game: { clock: { holdBefore: 2 } } })
    expect(story.capMinute()).toBe(58)
    story.advance(100, { cap: true })
    expect(story.state.minute).toBe(58)
    for (const [h, cap] of [['00:00', 118], ['01:00', 178], ['02:00', 238]] as const) {
      story.setChapter(h)
      story.advance(500, { cap: true })
      expect(story.state.minute).toBe(cap)
    }
    const d = setup()
    d.story.advance(100, { cap: true })
    expect(d.story.state.minute).toBe(59)
  })
  it('{ time, add, cap } is a capped advance; { time, minute, cap } clamps forward moves', async () => {
    const { story } = setup([], { game: { clock: { holdBefore: 2 } } })
    await story.run([{ do: 'time', add: 90, cap: true }])
    expect(story.state.minute).toBe(58)
    await story.run([{ do: 'time', minute: 10, cap: true }])
    expect(story.state.minute).toBe(10)
    await story.run([{ do: 'time', minute: 200, cap: true }])
    expect(story.state.minute).toBe(58)
    await story.run([{ do: 'time', add: 30 }])
    expect(story.state.minute).toBe(88)
    expect(story.state.hour).toBe('00:00')
  })
})

describe('C3 holds', () => {
  it('a hold caps exit and idle advances; releasing resumes; time without cap passes it', async () => {
    const { story } = setup([], { game: { clock: { idleSec: 5 } } })
    await story.run([{ do: 'hold', minute: 28 }])
    expect(story.state.hold).toBe(28)
    story.advance(40, { cap: true })
    expect(story.state.minute).toBe(28)
    tickFor(story, 20)
    expect(story.state.minute).toBe(28)
    await story.run([{ do: 'hold' }])
    expect(story.state.hold).toBeUndefined()
    story.advance(2, { cap: true })
    expect(story.state.minute).toBe(30)
    await story.run([{ do: 'hold', minute: 31 }, { do: 'time', minute: 45 }])
    expect(story.state.minute).toBe(45)
    story.advance(1, { cap: true })
    expect(story.state.minute).toBe(45)
  })
  it('a chapter change clears the hold; save / load round-trips it', async () => {
    const { story } = setup()
    await story.run([{ do: 'hold', minute: 20 }])
    const saved = story.serialize()
    story.reset()
    expect(story.state.hold).toBeUndefined()
    story.load(saved)
    expect(story.state.hold).toBe(20)
    await story.run([{ do: 'chapter', hour: '00:00' }])
    expect(story.state.hold).toBeUndefined()
  })
})

describe('C4 { at }', () => {
  it('evaluates against the view set by setView', () => {
    const { story } = setup()
    story.setView('V_B1')
    expect(story.evaluate({ at: 'V_B1' })).toBe(true)
    expect(story.evaluate({ at: 'L_B' })).toBe(true)
    expect(story.evaluate({ at: 'L_A' })).toBe(false)
  })
})

describe('C5 timers and condition triggers', () => {
  it('timers advance only while unpaused (cutscenes included); chapter resets on a chapter change', async () => {
    const { story, host } = setup([{ id: 'cut', on: 'hotspot', target: 'h', cutscene: true, actions: [{ do: 'say', line: 'VO_1' }] }])
    tickFor(story, 2)
    expect(story.state.timers).toEqual({ chapter: 2, night: 2 })
    story.setPaused(true)
    tickFor(story, 5)
    expect(story.state.timers!.night).toBe(2)
    story.setPaused(false)
    host.holdOn.add('say')
    void story.emit('hotspot', 'h')
    await flush()
    expect(story.inCutscene).toBe(true)
    tickFor(story, 1)
    expect(story.state.timers!.night).toBe(3)
    host.gate.say!()
    await story.idle()
    await story.run([{ do: 'chapter', hour: '00:00' }])
    expect(story.state.timers).toEqual({ chapter: 0, night: 3 })
  })
  it('the timer action starts, restarts and stops timers; built-ins cannot be stopped', async () => {
    const { story, warnings } = setup()
    await story.run([{ do: 'timer', id: 'stuck' }])
    tickFor(story, 3)
    expect(story.state.timers!.stuck).toBe(3)
    await story.run([{ do: 'timer', id: 'stuck', set: 100 }])
    expect(story.state.timers!.stuck).toBe(100)
    await story.run([{ do: 'timer', id: 'stuck', stop: true }, { do: 'timer', id: 'night', stop: true }])
    expect(story.state.timers!.stuck).toBeUndefined()
    expect(story.state.timers!.night).toBe(3)
    expect(warnings.some(w => w.includes('built in'))).toBe(true)
  })
  it('a condition trigger fires once on a false → true edge (microtask after a change, or the 4 Hz scan)', async () => {
    const { story } = setup([
      { id: 'c_flag', on: 'condition', when: { flag: 'x' }, actions: [{ do: 'inc', flag: 'n' }] },
      { id: 'c_timer', on: 'condition', when: { timer: 'chapter', gte: 2 }, actions: [{ do: 'set', flag: 't2', value: true }] },
    ])
    story.setFlag('x', true)
    await story.idle(); await flush()
    expect(story.getFlag('n')).toBe(1)
    story.setFlag('x', false)
    story.setFlag('x', true)
    await story.idle(); await flush()
    expect(story.getFlag('n')).toBe(1)
    tickFor(story, 1.9)
    await flush()
    expect(story.getFlag('t2')).toBeUndefined()
    tickFor(story, 0.25)
    await story.idle(); await flush()
    expect(story.getFlag('t2')).toBe(true)
    expect(story.state.fired).toEqual(['c_flag', 'c_timer'])
  })
  it('once: false fires again after the condition falls and rises', async () => {
    const { story } = setup([{ id: 'rep', on: 'condition', once: false, when: { flag: 'x' }, actions: [{ do: 'inc', flag: 'n' }] }])
    for (const v of [true, false, true, true, false, true]) { story.setFlag('x', v); await flush(); await story.idle() }
    expect(story.getFlag('n')).toBe(3)
  })
  it('nothing fires on load for fired or once: false conditions that hold; an unfired once-trigger does', async () => {
    const triggers: Trigger[] = [
      { id: 'fired', on: 'condition', when: { flag: 'a' }, actions: [{ do: 'inc', flag: 'nf' }] },
      { id: 'rep', on: 'condition', once: false, when: { flag: 'a' }, actions: [{ do: 'inc', flag: 'nr' }] },
      { id: 'unfired', on: 'condition', when: { flag: 'b' }, actions: [{ do: 'inc', flag: 'nu' }] },
    ]
    const a = setup(triggers)
    a.story.setFlag('a', true)
    await flush(); await a.story.idle()
    expect(a.story.state.flags).toMatchObject({ nf: 1, nr: 1 })
    const saved = a.story.serialize()
    saved.flags.b = true // set while the trigger could not see it (e.g. an edited save)
    const b = setup(triggers)
    b.story.load(saved)
    await flush(); await b.story.idle()
    tickFor(b.story, 1)
    await flush(); await b.story.idle()
    expect(b.story.state.flags).toMatchObject({ nf: 1, nr: 1, nu: 1 })
  })
  it('a save taken after a self-resetting timer condition rose but before the scan still fires after load (§8.9 breath)', async () => {
    const breath: Trigger = {
      id: 'puff', on: 'condition', once: false, background: true, when: { timer: 'breath', gte: 6 },
      actions: [{ do: 'inc', flag: 'puffs' }, { do: 'timer', id: 'breath' }],
    }
    const a = setup([breath])
    await a.story.run([{ do: 'timer', id: 'breath', set: 5.9 }])
    await flush()
    // crosses 6 s; the condition check is only queued (a 4 Hz scan or the microtask) when the autosave runs
    void a.story.run([{ do: 'timer', id: 'breath', set: 6.05 }])
    const saved = a.story.serialize()
    expect(saved.condEdges).toEqual([])
    const b = setup([breath])
    b.story.load(saved)
    expect(b.story.state.condEdges).toBeUndefined()
    await flush(); await b.story.idle()
    expect(b.story.getFlag('puffs')).toBe(1)
    expect(b.story.state.timers!.breath).toBeLessThan(1)
    tickFor(b.story, 6.5)
    await flush()
    expect(b.story.getFlag('puffs')).toBe(2)
  })
  it('the saved edge memory keeps a once: false trigger whose condition held at the save from re-firing', async () => {
    const rep: Trigger = { id: 'rep', on: 'condition', once: false, when: { flag: 'a' }, actions: [{ do: 'inc', flag: 'n' }] }
    const a = setup([rep])
    a.story.setFlag('a', true)
    await flush(); await a.story.idle()
    const saved = a.story.serialize()
    expect(saved.condEdges).toEqual(['rep'])
    const b = setup([rep])
    b.story.load(saved)
    tickFor(b.story, 1)
    await flush(); await b.story.idle()
    expect(b.story.getFlag('n')).toBe(1)
    // content without once: false condition triggers saves no edge memory
    expect('condEdges' in setup().story.serialize()).toBe(false)
  })
  it('no condition checks while paused; edges resume on unpause', async () => {
    const { story } = setup([{ id: 'c', on: 'condition', when: { flag: 'x' }, actions: [{ do: 'set', flag: 'hit', value: true }] }])
    story.setPaused(true)
    story.setFlag('x', true)
    await flush(); await story.idle()
    expect(story.getFlag('hit')).toBeUndefined()
    story.setPaused(false)
    await flush(); await story.idle()
    expect(story.getFlag('hit')).toBe(true)
  })
  it('setSignal changes are edges; a silent setSignal re-seeds once: false triggers', async () => {
    const { story } = setup([{ id: 'nosig', on: 'condition', once: false, when: { signal: { lt: 1 } }, actions: [{ do: 'inc', flag: 'n' }] }])
    story.setSignal(0, { silent: true })
    await flush(); await story.idle()
    expect(story.getFlag('n')).toBeUndefined()
    story.setSignal(2)
    await flush()
    story.setSignal(0)
    await flush(); await story.idle()
    expect(story.getFlag('n')).toBe(1)
    // changes inside one microtask coalesce into one check (no edge when it ends where it started)
    story.setSignal(3)
    story.setSignal(0)
    await flush(); await story.idle()
    expect(story.getFlag('n')).toBe(1)
    expect(story.signal).toBe(0)
  })
  it('dwell still fires within 0.25 s of after', async () => {
    const { story } = setup([{ id: 'd', on: 'dwell', target: 'V_A1', after: 3, actions: [{ do: 'set', flag: 'dw', value: true }] }])
    story.setView('V_A1')
    tickFor(story, 2.9, 1 / 60)
    await flush()
    expect(story.getFlag('dw')).toBeUndefined()
    tickFor(story, 0.35, 1 / 60)
    await story.idle()
    expect(story.getFlag('dw')).toBe(true)
  })
  it('a self-revisit restarts dwell and re-arms once-per-visit dwell triggers', async () => {
    const { story } = setup([{ id: 'd', on: 'dwell', target: 'V_A1', after: 1, once: false, actions: [{ do: 'inc', flag: 'n' }] }])
    story.setView('V_A1')
    tickFor(story, 2)
    await story.idle()
    story.setView('V_A1')
    tickFor(story, 2)
    await story.idle()
    expect(story.getFlag('n')).toBe(1)
    story.setView('V_A1', { revisit: true })
    expect(story.dwell().view).toBe(0)
    tickFor(story, 2)
    await story.idle()
    expect(story.getFlag('n')).toBe(2)
  })
})

describe('C6 background triggers and cancel', () => {
  it('run concurrently with a pending foreground wait and with a direct run; never block idle()', async () => {
    const ms = manualSleep()
    const { story, host } = setup([
      { id: 'fg', on: 'hotspot', target: 'h', actions: [{ do: 'wait', sec: 5 }, { do: 'set', flag: 'fg_done', value: true }] },
      { id: 'bg', on: 'flag', target: 'go', background: true, actions: [{ do: 'set', flag: 'bg1', value: true }, { do: 'wait', sec: 9 }, { do: 'set', flag: 'bg2', value: true }] },
    ], { opts: { sleep: ms.sleep } })
    void story.emit('hotspot', 'h')
    await flush()
    expect(story.busy).toBe(true)
    story.setFlag('go', true)
    await flush()
    expect(story.getFlag('bg1')).toBe(true)
    // direct run (exit actions) while both are pending
    host.holdOn.add('say')
    const direct = story.run([{ do: 'say', line: 'VO_1' }])
    story.setFlag('go', false)
    story.setFlag('go', true) // re-dispatch while running: ignored
    await flush()
    expect(story.backgroundRuns()).toEqual(['bg'])
    host.gate.say!()
    await direct
    expect(ms.pending.map(p => p.sec).sort()).toEqual([5, 9])
    const fg = ms.pending.find(p => p.sec === 5)!
    ms.pending.splice(ms.pending.indexOf(fg), 1)
    fg.resolve()
    await story.idle()
    expect(story.getFlag('fg_done')).toBe(true)
    expect(story.busy).toBe(false) // the background run is still waiting
    expect(story.getFlag('bg2')).toBeUndefined()
    await ms.next()
    expect(story.getFlag('bg2')).toBe(true)
    expect(story.backgroundRuns()).toEqual([])
  })
  it('once bookkeeping: a once background trigger fires once per night; once: false may run again after it ends', async () => {
    const { story } = setup([
      { id: 'b1', on: 'flag', target: 'go', background: true, actions: [{ do: 'inc', flag: 'n1' }] },
      { id: 'b2', on: 'flag', target: 'go', background: true, once: false, actions: [{ do: 'inc', flag: 'n2' }] },
    ])
    for (const v of [true, false, true]) { story.setFlag('go', v); await flush() }
    expect(story.state.flags).toMatchObject({ n1: 1, n2: 3 })
    expect(story.state.fired).toEqual(['b1'])
  })
  it('cancel stops a run before its next action; reset aborts all runs; cancel of nothing is a no-op', async () => {
    const ms = manualSleep()
    const { story } = setup([
      { id: 'knock', on: 'flag', target: 'k', background: true, once: false, actions: [{ do: 'set', flag: 'k1', value: true }, { do: 'wait', sec: 3 }, { do: 'set', flag: 'k2', value: true }] },
    ], { opts: { sleep: ms.sleep } })
    story.setFlag('k', true)
    await flush()
    expect(story.getFlag('k1')).toBe(true)
    await story.run([{ do: 'cancel', trigger: 'knock' }, { do: 'cancel', trigger: 'nothing' }])
    await flush()
    expect(story.backgroundRuns()).toEqual([])
    await ms.next()
    expect(story.getFlag('k2')).toBeUndefined()
    // runs again after a cancel; reset aborts it
    story.setFlag('k', false)
    story.setFlag('k', true)
    await flush()
    expect(story.backgroundRuns()).toEqual(['knock'])
    story.reset()
    expect(story.backgroundRuns()).toEqual([])
    await ms.next()
    expect(story.getFlag('k2')).toBeUndefined()
  })
  it('a background condition trigger runs at once; events raised inside are queued normally', async () => {
    const { story } = setup([
      { id: 'cb', on: 'condition', background: true, when: { flag: 'x' }, actions: [{ do: 'set', flag: 'y', value: true }] },
      { id: 'onY', on: 'flag', target: 'y', actions: [{ do: 'set', flag: 'z', value: true }] },
    ])
    story.setFlag('x', true)
    await flush(); await story.idle()
    expect(story.state.flags).toMatchObject({ y: true, z: true })
  })
})

describe('C7 choice reprompt', () => {
  it('repeats the reprompt every `every` seconds while open, stops after the answer and runs the option', async () => {
    const ms = manualSleep()
    const { story, host } = setup([], { opts: { sleep: ms.sleep } })
    host.holdOn.add('choice')
    host.choices = [1]
    const p = story.run([{ do: 'choice', options: [{ label: '答到', actions: [{ do: 'set', flag: 'r', value: 'a' }] }, { label: '不出声', actions: [{ do: 'stopSound', sound: 'V09' }, { do: 'set', flag: 'r', value: 's' }] }], reprompt: { every: 8, actions: [{ do: 'say', line: 'V09' }] } }])
    await flush()
    expect(ms.pending.map(x => x.sec)).toEqual([8])
    await ms.next(); await ms.next(); await ms.next()
    expect(host.count('say')).toBe(3)
    host.gate.choice!()
    await p
    expect(story.getFlag('r')).toBe('s')
    expect(host.count('stopSound')).toBe(1)
    await ms.next()
    expect(host.count('say')).toBe(3)
  })
  it('stops on reset', async () => {
    const ms = manualSleep()
    const { story, host } = setup([], { opts: { sleep: ms.sleep } })
    host.holdOn.add('choice')
    void story.run([{ do: 'choice', options: [{ label: '甲', actions: [] }], reprompt: { every: 8, actions: [{ do: 'say', line: 'V09' }] } }])
    await ms.next()
    expect(host.count('say')).toBe(1)
    story.reset()
    await ms.next(); await ms.next()
    expect(host.count('say')).toBe(1)
  })
})

describe('C8 card, C9 clock, pass-throughs', () => {
  it('card is awaited; without host.card the subtitle fallback runs', async () => {
    const { story, host } = setup()
    host.holdOn.add('card')
    let done = false
    const p = story.run([{ do: 'card', text: '一点', hand: 'print', dur: 4 }, { do: 'set', flag: 'after', value: true }]).then(() => { done = true })
    await flush()
    expect(host.calls.find(c => c[0] === 'card')).toEqual(['card', '一点', { hand: 'print', dur: 4 }])
    expect(done).toBe(false)
    host.gate.card!()
    await p
    expect(story.getFlag('after')).toBe(true)
    const b = setup()
    b.host.card = undefined
    await b.story.run([{ do: 'card', text: '零点', dur: 2 }])
    expect(b.host.calls).toContainEqual(['subtitle', '零点'])
  })
  it('clock changes tell the host (HUD clock)', async () => {
    const { story, host } = setup()
    await story.run([{ do: 'clock', mode: 'realtime', rate: 3.3333 }])
    expect(host.calls).toContainEqual(['change', 'minute', undefined])
  })
  it('passes the new action options through', async () => {
    const { story, host } = setup()
    await story.run([
      { do: 'sound', sound: 'fs', at: { az: 270 }, to: { az: 90 }, move: 14, reverb: 0, fadeIn: 8 },
      { do: 'sound', sound: 'plain' },
      { do: 'trace', text: '许静', fade: true, actions: [] },
      { do: 'phone', open: true, app: 'chat', thread: 'P_ST', caller: '孙婷' },
      { do: 'ending', id: 'erased', variant: 'b' },
      { do: 'chat', message: 'M1', force: true },
    ])
    expect(host.calls).toContainEqual(['sound', 'fs', { reverb: 0, to: { az: 90 }, move: 14, fadeIn: 8 }])
    expect(host.calls).toContainEqual(['sound', 'plain'])
    expect(host.calls).toContainEqual(['trace', '许静', { fade: true }])
    expect(host.calls).toContainEqual(['phone', true, 'chat', undefined, { thread: 'P_ST', caller: '孙婷' }])
    expect(host.calls).toContainEqual(['ending', 'erased', 'b'])
    expect(host.calls).toContainEqual(['chat', 'M1', true])
  })
  it('a forced chat pushes a message queued earlier', async () => {
    const { story, host } = setup()
    await story.run([{ do: 'chat', message: 'M1' }])
    story.state.chatQueue = ['M1']
    await story.run([{ do: 'chat', message: 'M1' }])
    expect(host.count('chat')).toBe(1)
    await story.run([{ do: 'chat', message: 'M1', force: true }])
    expect(host.calls.filter(c => c[0] === 'chat')).toEqual([['chat', 'M1'], ['chat', 'M1', true]])
  })
})

describe('halt and the cancel signal of blocking host calls', () => {
  it('halt() stops foreground and background sequences and drops queued events; the state is kept', async () => {
    const ms = manualSleep()
    const { story, host } = setup([
      { id: 'bg', on: 'flag', target: 'go', background: true, actions: [{ do: 'wait', sec: 1 }, { do: 'sound', sound: 'door' }] },
      { id: 'fg', on: 'flag', target: 'go', actions: [{ do: 'wait', sec: 1 }, { do: 'goto', view: 'V_B1' }] },
    ], { opts: { sleep: ms.sleep } })
    story.setFlag('go', true)
    await flush()
    expect(ms.pending).toHaveLength(2)
    expect(story.backgroundRuns()).toEqual(['bg'])
    const ep = story.epoch
    story.halt()
    expect(story.epoch).toBe(ep + 1)
    expect(story.backgroundRuns()).toEqual([])
    for (const p of ms.pending.splice(0)) p.resolve()
    await flush(); await story.idle()
    expect(host.count('sound')).toBe(0)
    expect(host.count('goto')).toBe(0)
    expect(story.getFlag('go')).toBe(true)
  })
  it('choice, trace, doc and card get a cancel promise that resolves when their run is cancelled or the epoch ends', async () => {
    const seen: Record<string, Promise<void> | undefined> = {}
    const { story, host } = setup([
      { id: 'bgc', on: 'flag', target: 'c', background: true, actions: [{ do: 'choice', options: [{ label: '一', actions: [] }] }] },
      { id: 'bgt', on: 'flag', target: 't', background: true, actions: [{ do: 'trace', text: '周', actions: [] }] },
    ])
    host.holdOn.add('choice')
    const hostAny = host as unknown as Record<string, unknown>
    const origChoice = host.choice.bind(host)
    hostAny.choice = (p: string | undefined, o: string[], t?: number, ctl?: { cancel?: Promise<void> }) => { seen.choice = ctl?.cancel; return origChoice(p, o) }
    hostAny.trace = (text: string, _p?: string, _o?: unknown, ctl?: { cancel?: Promise<void> }) => { seen.trace = ctl?.cancel; return new Promise<void>(() => {}) }
    story.setFlag('c', true)
    story.setFlag('t', true)
    await flush()
    let choiceCancelled = false
    let traceCancelled = false
    void seen.choice!.then(() => { choiceCancelled = true })
    void seen.trace!.then(() => { traceCancelled = true })
    await story.run([{ do: 'cancel', trigger: 'bgc' }])
    await flush()
    expect([choiceCancelled, traceCancelled]).toEqual([true, false])
    story.halt()
    await flush()
    expect(traceCancelled).toBe(true)
  })
})
