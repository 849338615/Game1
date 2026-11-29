/** C1 (negative minutes), C3/C5/C10 (state fields), C4/C5/C10/C11 (new conditions) */
import { describe, expect, it } from 'vitest'
import { MIN_MINUTE, cctvStamp, formatClock } from '../../src/core/clock'
import { evaluateCondition, type ConditionContext } from '../../src/core/conditions'
import { cloneState, freshState, normalizeState, startMinute } from '../../src/core/state'
import type { Game } from '../../src/content/schema'
import { makeContent } from './fixture'

const game = (extra: Partial<Game> = {}, start: Partial<Game['start']> = {}): Game => {
  const g = makeContent().game
  return { ...g, ...extra, start: { ...g.start, ...start } }
}

describe('clock: negative minutes (C1)', () => {
  it('formats minutes before 23:00', () => {
    expect(MIN_MINUTE).toBe(-120)
    expect(formatClock(-10)).toBe('22:50')
    expect(formatClock(-120)).toBe('21:00')
    expect(formatClock(-1)).toBe('22:59')
    expect(formatClock(0)).toBe('23:00')
    expect(formatClock(390)).toBe('05:30')
  })
  it('dates CCTV stamps before 23:00 on the same evening', () => {
    expect(cctvStamp(-10, 0, '2019-01-20')).toBe('2019-01-20 22:50:00')
    expect(cctvStamp(130, 7, '1999-01-20')).toBe('1999-01-21 01:10:07')
  })
})

describe('fresh state', () => {
  it('starts at game.start.minute within the first chapter, else at the chapter start', () => {
    expect(freshState(game()).minute).toBe(0)
    const s = freshState(game({}, { minute: -10 }))
    expect(s.minute).toBe(-10)
    expect(s.hour).toBe('23:00')
    expect(startMinute(game({}, { minute: -500 }))).toBe(-120)
    expect(startMinute(game({}, { minute: 75 }))).toBe(59)
    // a later start chapter cannot start before its own minute
    expect(startMinute(game({}, { hour: '01:00', minute: 10 }))).toBe(120)
    expect(startMinute(game({}, { hour: '01:00', minute: 130.4 }))).toBe(130)
  })
  it('has the built-in timers and no hold', () => {
    const s = freshState(game())
    expect(s.timers).toEqual({ chapter: 0, night: 0 })
    expect(s.hold).toBeUndefined()
    expect(s.memory).toBeUndefined()
  })
})

describe('loop carry-over (C10)', () => {
  const prevOf = (g: Game) => {
    const prev = freshState(g)
    prev.seen.push('h_box', 'D_PAPER')
    prev.notes.push('N1', 'D_PAPER')
    prev.marks.B1 = '假'
    prev.memory = ['OLD']
    prev.flags.keep = 1
    prev.flags.record_held = true
    return prev
  }
  it('a loop remembers seen ∪ notes and keeps notes and marks per carryOver', () => {
    const g = game({ carryOver: ['notes', 'marks'], persistentFlags: ['keep'] })
    const s = freshState(g, prevOf(g), true)
    expect(s.memory).toEqual(['OLD', 'h_box', 'D_PAPER', 'N1'])
    expect(s.notes).toEqual(['N1', 'D_PAPER'])
    expect(s.marks).toEqual({ B1: '假' })
    expect(s.flags).toEqual({ keep: 1 })
    expect(s.loop).toBe(1)
  })
  it('without carryOver only memory carries; a plain reset clears everything', () => {
    const g = game()
    const looped = freshState(g, prevOf(g), true)
    expect(looped.notes).toEqual([])
    expect(looped.marks).toEqual({})
    expect(looped.memory).toContain('h_box')
    const plain = freshState(game({ carryOver: ['notes', 'marks'] }), prevOf(g), false)
    expect(plain.memory).toBeUndefined()
    expect(plain.notes).toEqual([])
    expect(plain.marks).toEqual({})
  })
})

describe('normalizeState', () => {
  it('keeps negative minutes and clamps to MIN_MINUTE', () => {
    const g = game()
    expect(normalizeState({ ...freshState(g), minute: -10 }, g).minute).toBe(-10)
    expect(normalizeState({ ...freshState(g), minute: -500 }, g).minute).toBe(-120)
  })
  it('round-trips the new fields', () => {
    const g = game()
    const s = freshState(g)
    s.hold = 28
    s.timers = { chapter: 12.5, night: 600, stuck: 3 }
    s.memory = ['D_DUTYLOG']
    s.chatQueue = ['M1', 'M2']
    s.replies = { PS_0444: 0 }
    s.compares = { r_xu1: ['D_ESSAY'] }
    expect(normalizeState(cloneState(s), g)).toEqual(s)
  })
  it('sanitises malformed new fields and restores the built-in timers', () => {
    const g = game()
    const n = normalizeState({ ...freshState(g), hold: 'x', timers: { stuck: -1, ok: 2, bad: NaN, night: 9 }, memory: [1, 'a', 'a'], chatQueue: 'no', replies: { a: 1.5, b: 2, c: -1 }, compares: { r: ['x', 3], e: [] } }, g)
    expect(n.hold).toBeUndefined()
    expect(n.timers).toEqual({ ok: 2, night: 9, chapter: 0 })
    expect(n.memory).toEqual(['a'])
    expect(n.chatQueue).toBeUndefined()
    expect(n.replies).toEqual({ b: 2 })
    expect(n.compares).toEqual({ r: ['x'] })
    // an old save without timers gets them
    const old = freshState(g) as unknown as Record<string, unknown>
    delete old.timers
    expect(normalizeState(old, g).timers).toEqual({ chapter: 0, night: 0 })
  })
})

describe('conditions: at, timer, remembered, signal', () => {
  const ctx = (extra: Partial<ConditionContext> = {}): ConditionContext => ({
    getFlag: () => undefined, hour: '23:00', minute: 0, visited: [], seen: [], loop: 0, ...extra,
  })
  it('at matches the current view or location (C4)', () => {
    const c = ctx({ view: 'V_302_DOOR', location: '302' })
    expect(evaluateCondition({ at: 'V_302_DOOR' }, c)).toBe(true)
    expect(evaluateCondition({ at: '302' }, c)).toBe(true)
    expect(evaluateCondition({ at: 'hall' }, c)).toBe(false)
    expect(evaluateCondition({ at: '302' }, ctx())).toBe(false)
  })
  it('timer: gte / lt both apply; a missing timer is false (C5)', () => {
    const c = ctx({ timers: { stuck: 300, chapter: 10 } })
    expect(evaluateCondition({ timer: 'stuck', gte: 240 }, c)).toBe(true)
    expect(evaluateCondition({ timer: 'stuck', gte: 240, lt: 300 }, c)).toBe(false)
    expect(evaluateCondition({ timer: 'stuck', lt: 480 }, c)).toBe(true)
    expect(evaluateCondition({ timer: 'chapter' }, c)).toBe(true)
    expect(evaluateCondition({ timer: 'nope', lt: 1e9 }, c)).toBe(false)
    expect(evaluateCondition({ not: { timer: 'nope' } }, c)).toBe(true)
  })
  it('remembered tests state.memory (C10)', () => {
    expect(evaluateCondition({ remembered: 'D_DUTYLOG' }, ctx({ memory: ['D_DUTYLOG'] }))).toBe(true)
    expect(evaluateCondition({ remembered: 'D_X' }, ctx({ memory: ['D_DUTYLOG'] }))).toBe(false)
    expect(evaluateCondition({ remembered: 'D_X' }, ctx())).toBe(false)
  })
  it('signal reads the bars, unrestricted = 4 (C11)', () => {
    expect(evaluateCondition({ signal: { gte: 1 } }, ctx({ signal: 0 }))).toBe(false)
    expect(evaluateCondition({ signal: { gte: 1 } }, ctx({ signal: 2 }))).toBe(true)
    expect(evaluateCondition({ signal: { lt: 3 } }, ctx({ signal: 2 }))).toBe(true)
    expect(evaluateCondition({ signal: { gte: 4 } }, ctx())).toBe(true)
    expect(evaluateCondition({ signal: { lt: 4 } }, ctx())).toBe(false)
  })
})
