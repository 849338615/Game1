import { describe, expect, it } from 'vitest'
import { createBus } from '../../src/core/bus'
import { createStoryEngine, type StoryOptions } from '../../src/core/story'
import type { Action, Trigger } from '../../src/content/schema'
import { FakeHost, flush } from './stubs'
import { makeContent } from './fixture'

function setup(triggers: Trigger[] = [], o: { sequences?: Record<string, Action[]>; persistentFlags?: string[]; opts?: StoryOptions } = {}) {
  const host = new FakeHost()
  const bus = createBus()
  const busEvents: [string, unknown][] = []
  for (const k of ['state:flag', 'state:minute', 'state:chapter'] as const) bus.on(k, p => busEvents.push([k, p]))
  const warnings: string[] = []
  const story = createStoryEngine(makeContent({ triggers, sequences: o.sequences, persistentFlags: o.persistentFlags }), host, bus, {
    sleep: async () => {},
    warn: m => warnings.push(m),
    ...o.opts,
  })
  return { host, bus, story, busEvents, warnings }
}

describe('sequencer', () => {
  it('runs actions in order and awaits blocking ones', async () => {
    const { host, story } = setup()
    host.holdOn.add('say')
    let done = false
    const p = story.run([
      { do: 'sound', sound: 'a' },
      { do: 'say', line: 'VO_1' },
      { do: 'set', flag: 'after', value: true },
    ]).then(() => { done = true })
    await flush()
    expect(host.names()).toEqual(['sound', 'say'])
    expect(story.getFlag('after')).toBeUndefined()
    expect(done).toBe(false)
    host.gate.say!()
    await p
    expect(story.getFlag('after')).toBe(true)
  })

  it('does not await non-blocking variants', async () => {
    const { host, story } = setup()
    host.holdOn.add('say')
    host.holdOn.add('playClip')
    await story.run([
      { do: 'say', line: 'VO_1', wait: false },
      { do: 'playClip', clip: 'S_GHOST', wait: false },
      { do: 'subtitle', text: '字幕' },
      { do: 'effect', kind: 'shake' },
      { do: 'set', flag: 'x', value: 1 },
    ])
    expect(story.getFlag('x')).toBe(1)
    expect(host.names()).toEqual(['say', 'playClip', 'subtitle', 'effect'])
  })

  it('handles if / run / choice / trace / jumpScare fallback', async () => {
    const { host, story } = setup([], {
      sequences: { greet: [{ do: 'set', flag: 'greeted', value: true }, { do: 'run', seq: 'greet2' }], greet2: [{ do: 'inc', flag: 'n', by: 2 }] },
    })
    host.choices = [1, -1]
    host.jumpScaresOn = false
    await story.run([
      { do: 'if', when: { flag: 'nope' }, then: [{ do: 'set', flag: 'wrong', value: true }], else: [{ do: 'run', seq: 'greet' }] },
      { do: 'choice', options: [{ label: '甲', actions: [{ do: 'set', flag: 'c', value: 'a' }] }, { label: '乙', actions: [{ do: 'set', flag: 'c', value: 'b' }] }] },
      { do: 'choice', options: [{ label: '甲', actions: [] }], onTimeout: [{ do: 'set', flag: 'timeout', value: true }] },
      { do: 'trace', text: '许静', actions: [{ do: 'set', flag: 'traced', value: true }] },
      { do: 'jumpScare', id: 'JS1', sound: 'boom', fallback: [{ do: 'set', flag: 'gentle', value: true }] },
    ])
    expect(story.state.flags).toMatchObject({ greeted: true, n: 2, c: 'b', timeout: true, traced: true, gentle: true })
    expect(story.getFlag('wrong')).toBeUndefined()
  })

  it('skips the fallback when the jump scare played', async () => {
    const { story } = setup()
    await story.run([{ do: 'jumpScare', id: 'JS1', sound: 'boom', fallback: [{ do: 'set', flag: 'gentle', value: true }] }])
    expect(story.getFlag('gentle')).toBeUndefined()
  })

  it('guards against recursive sequences and unknown actions', async () => {
    const { story, warnings } = setup([], { sequences: { loop: [{ do: 'inc', flag: 'depth' }, { do: 'run', seq: 'loop' }] } })
    await story.run([{ do: 'run', seq: 'loop' }, { do: 'run', seq: 'missing' }, { do: 'bogus' } as unknown as Action, { do: 'set', flag: 'end', value: true }])
    expect(story.getFlag('depth')).toBe(32)
    expect(story.getFlag('end')).toBe(true)
    expect(warnings.some(w => w.includes('nested too deep'))).toBe(true)
    expect(warnings.some(w => w.includes('unknown sequence "missing"'))).toBe(true)
  })

  it('records chat and notes once and applies tension', async () => {
    const { host, story } = setup()
    await story.run([{ do: 'chat', message: 'M1' }, { do: 'chat', message: 'M1' }, { do: 'note', note: 'N1' }, { do: 'note', note: 'N1' }, { do: 'tension', set: 0.5 }, { do: 'tension', add: 0.7 }])
    expect(story.state.chat).toEqual(['M1'])
    expect(story.state.notes).toEqual(['N1'])
    expect(host.count('chat')).toBe(1)
    expect(host.count('note')).toBe(1)
    expect(story.state.tension).toBe(1)
  })
})

describe('triggers', () => {
  it('matches event + target, honours when, priority and once', async () => {
    const { story } = setup([
      { id: 'low', on: 'hotspot', target: 'h1', priority: 1, actions: [{ do: 'inc', flag: 'order' }, { do: 'set', flag: 'low_at', value: 0 }] },
      { id: 'high', on: 'hotspot', target: 'h1', priority: 5, actions: [{ do: 'set', flag: 'high_first', value: true }] },
      { id: 'any', on: 'hotspot', once: false, actions: [{ do: 'inc', flag: 'anyCount' }] },
      { id: 'other', on: 'hotspot', target: 'h2', actions: [{ do: 'set', flag: 'wrong', value: true }] },
      { id: 'gated', on: 'hotspot', target: 'h1', when: { flag: 'high_first' }, actions: [{ do: 'set', flag: 'gated', value: true }] },
    ])
    await story.emit('hotspot', 'h1')
    expect(story.state.flags).toMatchObject({ high_first: true, order: 1, anyCount: 1, gated: true })
    expect(story.getFlag('wrong')).toBeUndefined()
    expect(story.state.fired).toEqual(['high', 'low', 'gated'])
    await story.emit('hotspot', 'h1')
    expect(story.state.flags).toMatchObject({ order: 1, anyCount: 2 })
  })

  it('queues events raised during a sequence and processes them after it', async () => {
    const log: string[] = []
    const { host, story } = setup([
      { id: 'a', on: 'enterView', target: 'V_A1', actions: [{ do: 'set', flag: 'x', value: 1 }, { do: 'say', line: 'VO_1' }, { do: 'set', flag: 'a_done', value: true }] },
      { id: 'onx', on: 'flag', target: 'x', actions: [{ do: 'if', when: { flag: 'a_done' }, then: [{ do: 'set', flag: 'saw_a_done', value: true }] }] },
    ], { opts: { log: m => log.push(m) } })
    host.holdOn.add('say')
    story.setView('V_A1')
    const p = story.emit('enterView', 'V_A1')
    await flush()
    expect(story.getFlag('x')).toBe(1)
    expect(story.state.fired).toEqual(['a']) // flag trigger not yet run
    host.gate.say!()
    await p
    await story.idle()
    expect(story.getFlag('saw_a_done')).toBe(true)
    expect(story.state.fired).toEqual(['a', 'onx'])
  })

  it('only fires flag triggers on change', async () => {
    const { story } = setup([{ id: 'f', on: 'flag', target: 'k', once: false, actions: [{ do: 'inc', flag: 'hits' }] }])
    story.setFlag('k', true)
    await story.idle()
    story.setFlag('k', true)
    await story.idle()
    story.setFlag('k', false)
    await story.idle()
    expect(story.getFlag('hits')).toBe(2)
  })

  it('blocks input during cutscenes', async () => {
    const { host, story } = setup([{ id: 'cut', on: 'start', cutscene: true, actions: [{ do: 'say', line: 'VO_1' }] }])
    host.holdOn.add('say')
    void story.emit('start')
    await flush()
    expect(host.blocked).toEqual([true])
    expect(story.inCutscene).toBe(true)
    host.gate.say!()
    await story.idle()
    expect(host.blocked).toEqual([true, false])
  })

  it('drops stale view-bound events', async () => {
    const { host, story } = setup([
      { id: 'busy', on: 'start', actions: [{ do: 'say', line: 'VO_1' }] },
      { id: 'enterA', on: 'enterView', target: 'V_A1', actions: [{ do: 'set', flag: 'a', value: true }] },
    ])
    host.holdOn.add('say')
    void story.emit('start')
    await flush()
    story.setView('V_A1')
    void story.emit('enterView', 'V_A1')
    story.setView('V_B1') // player moved on before the queue got to it
    host.gate.say!()
    await story.idle()
    expect(story.getFlag('a')).toBeUndefined()
    expect(story.state.fired).toEqual(['busy']) // still armed
    story.setView('V_A1')
    await story.emit('enterView', 'V_A1')
    expect(story.getFlag('a')).toBe(true)
  })

  it('fires dwell triggers per view / location, once or per visit', async () => {
    const { story } = setup([
      { id: 'd_view', on: 'dwell', target: 'V_A1', after: 5, actions: [{ do: 'inc', flag: 'dv' }] },
      { id: 'd_loc', on: 'dwell', target: 'L_A', after: 8, once: false, actions: [{ do: 'inc', flag: 'dl' }] },
    ])
    story.setView('V_A1')
    for (let i = 0; i < 4; i++) story.tick(1)
    await story.idle()
    expect(story.getFlag('dv')).toBeUndefined()
    story.tick(1); story.tick(0.5)
    await story.idle()
    expect(story.getFlag('dv')).toBe(1)
    story.setView('V_A2') // same location: location dwell keeps counting
    story.tick(1); story.tick(1); story.tick(1)
    await story.idle()
    expect(story.getFlag('dl')).toBe(1)
    for (let i = 0; i < 20; i++) story.tick(1)
    await story.idle()
    expect(story.getFlag('dl')).toBe(1) // once per visit
    story.setView('V_B1')
    story.setView('V_A1')
    for (let i = 0; i < 10; i++) story.tick(1)
    await story.idle()
    expect(story.getFlag('dl')).toBe(2)
    expect(story.getFlag('dv')).toBe(1) // once: true
    expect(story.dwell().view).toBeCloseTo(10)
  })

  it('pauses dwell and the realtime clock', async () => {
    const { story } = setup([{ id: 'd', on: 'dwell', after: 2, actions: [{ do: 'set', flag: 'd', value: true }] }])
    story.setView('V_A1')
    story.setPaused(true)
    for (let i = 0; i < 10; i++) story.tick(1)
    await story.idle()
    expect(story.getFlag('d')).toBeUndefined()
    story.setPaused(false)
    story.tick(1); story.tick(1.1)
    await story.idle()
    expect(story.getFlag('d')).toBe(true)
  })
})

describe('clock and chapters', () => {
  it('fires chapter and minute triggers, and crosses chapters with time', async () => {
    const { story, busEvents } = setup([
      { id: 'ch1', on: 'chapter', target: '00:00', actions: [{ do: 'inc', flag: 'ch00' }] },
      { id: 'ch2', on: 'chapter', target: '01:00', actions: [{ do: 'inc', flag: 'ch01' }] },
      { id: 'm30', on: 'minute', after: 30, actions: [{ do: 'set', flag: 'm30', value: true }] },
      { id: 'm90', on: 'minute', after: 90, actions: [{ do: 'set', flag: 'm90', value: true }] },
    ])
    await story.run([{ do: 'time', add: 31 }])
    await story.idle()
    expect(story.getFlag('m30')).toBe(true)
    expect(story.state.hour).toBe('23:00')
    await story.run([{ do: 'time', minute: 125 }])
    await story.idle()
    expect(story.state.hour).toBe('01:00')
    expect(story.state.flags).toMatchObject({ ch00: 1, ch01: 1, m90: true })
    expect(busEvents.filter(e => e[0] === 'state:chapter').map(e => (e[1] as { hour: string }).hour)).toEqual(['00:00', '01:00'])
  })

  it('chapter action moves the clock into the chapter', async () => {
    const { story } = setup([{ id: 'c', on: 'chapter', target: '02:00', actions: [{ do: 'set', flag: 'two', value: true }] }])
    await story.run([{ do: 'chapter', hour: '02:00' }])
    await story.idle()
    expect(story.state.hour).toBe('02:00')
    expect(story.state.minute).toBe(180)
    expect(story.getFlag('two')).toBe(true)
  })

  it('beats advance is capped below the next chapter', () => {
    const { story } = setup()
    story.advance(2, { cap: true })
    expect(story.state.minute).toBe(2)
    story.advance(500, { cap: true })
    expect(story.state.minute).toBe(59)
    expect(story.state.hour).toBe('23:00')
  })

  it('runs the realtime clock in tick()', async () => {
    const { story } = setup([{ id: 'c', on: 'chapter', target: '00:00', actions: [{ do: 'set', flag: 'midnight', value: true }] }])
    await story.run([{ do: 'time', minute: 58 }, { do: 'clock', mode: 'realtime', rate: 60 }])
    // rate 60: one game minute per real second
    story.tick(1); story.tick(1.05)
    await story.idle()
    expect(story.state.minute).toBe(60)
    expect(story.state.hour).toBe('00:00')
    expect(story.getFlag('midnight')).toBe(true)
  })
})

describe('save state', () => {
  it('round-trips serialize / load', async () => {
    const { story } = setup([{ id: 't', on: 'start', actions: [{ do: 'set', flag: 'started', value: true }] }])
    await story.emit('start')
    story.setView('V_B1')
    story.markSeen('h_box')
    await story.run([{ do: 'chat', message: 'M1' }, { do: 'time', add: 7 }])
    const snap = story.serialize()
    snap.marks = { R1: '假' }
    const { story: other } = setup([{ id: 't', on: 'start', actions: [{ do: 'set', flag: 'again', value: true }] }])
    other.load(JSON.parse(JSON.stringify(snap)))
    expect(other.serialize()).toEqual(snap)
    await other.emit('start')
    expect(other.getFlag('again')).toBeUndefined() // `once` bookkeeping survived
    // serialize returns a copy
    const copy = other.serialize()
    copy.flags.started = false
    expect(other.getFlag('started')).toBe(true)
  })

  it('load() sanitises bad data and falls back to the start view', () => {
    const { story } = setup()
    story.load({ view: 'NOPE', hour: '99:00', minute: 'x', flags: { ok: 1, bad: {} }, visited: 'no', marks: { R1: '真', R2: 'maybe' } } as never)
    const s = story.state
    expect(s.view).toBe('V_A1')
    expect(s.hour).toBe('23:00')
    expect(s.minute).toBe(0)
    expect(s.flags).toEqual({ ok: 1 })
    expect(s.visited).toEqual([])
    expect(s.marks).toEqual({ R1: '真' })
  })

  it('reset keeps persistent flags and increments the loop', async () => {
    const { story } = setup([], { persistentFlags: ['knows_name'] })
    await story.run([{ do: 'set', flag: 'knows_name', value: true }, { do: 'set', flag: 'temp', value: true }, { do: 'time', add: 20 }])
    story.reset({ keepPersistent: true })
    expect(story.state.flags).toEqual({ knows_name: true })
    expect(story.state.loop).toBe(1)
    expect(story.state.minute).toBe(0)
    expect(story.state.fired).toEqual([])
    story.reset()
    expect(story.state.flags).toEqual({})
    expect(story.state.loop).toBe(0)
  })

  it('reset aborts a running sequence', async () => {
    const { host, story } = setup([{ id: 't', on: 'start', actions: [{ do: 'say', line: 'VO_1' }, { do: 'set', flag: 'after', value: true }] }])
    host.holdOn.add('say')
    void story.emit('start')
    await flush()
    story.reset()
    await story.idle()
    host.gate.say!()
    await flush()
    expect(story.getFlag('after')).toBeUndefined()
    expect(story.busy).toBe(false)
  })
})
