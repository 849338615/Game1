import { describe, expect, it, vi } from 'vitest'
import { conditionFlags, evaluateCondition, hourIndex, type ConditionContext } from '../../src/core/conditions'
import type { Condition, HourId, Primitive } from '../../src/content/schema'

function ctx(over: Partial<ConditionContext> & { flags?: Record<string, Primitive> } = {}): ConditionContext {
  const flags = over.flags ?? {}
  return {
    getFlag: f => flags[f],
    hour: '01:00' as HourId,
    minute: 130,
    visited: ['V_A', 'L_A'],
    seen: ['h_box'],
    loop: 1,
    settings: { jumpScares: false, subtitles: true, hints: false },
    ...over,
  }
}
const ev = (c: Condition | undefined, o?: Parameters<typeof ctx>[0]) => evaluateCondition(c, ctx(o))

describe('conditions', () => {
  it('handles undefined and booleans', () => {
    expect(ev(undefined)).toBe(true)
    expect(ev(true)).toBe(true)
    expect(ev(false)).toBe(false)
  })

  it('combines all / any / not', () => {
    expect(ev({ all: [] })).toBe(true)
    expect(ev({ any: [] })).toBe(false)
    expect(ev({ all: [true, { not: false }] })).toBe(true)
    expect(ev({ any: [false, { all: [true, false] }] })).toBe(false)
    expect(ev({ any: [false, { not: { any: [false] } }] })).toBe(true)
  })

  it('tests flags: truthiness and comparators', () => {
    const flags = { a: true, n: 3, s: 'open', z: 0 }
    expect(ev({ flag: 'a' }, { flags })).toBe(true)
    expect(ev({ flag: 'z' }, { flags })).toBe(false)
    expect(ev({ flag: 'missing' }, { flags })).toBe(false)
    expect(ev({ flag: 'n', eq: 3 }, { flags })).toBe(true)
    expect(ev({ flag: 'n', ne: 3 }, { flags })).toBe(false)
    expect(ev({ flag: 'n', gt: 2, lte: 3 }, { flags })).toBe(true)
    expect(ev({ flag: 'n', gte: 4 }, { flags })).toBe(false)
    expect(ev({ flag: 'n', lt: 3 }, { flags })).toBe(false)
    expect(ev({ flag: 's', eq: 'open' }, { flags })).toBe(true)
    expect(ev({ flag: 's', gt: 0 }, { flags })).toBe(false)
  })

  it('compares an unset flag as the zero of the comparand type', () => {
    expect(ev({ flag: 'x', eq: false })).toBe(true)
    expect(ev({ flag: 'x', eq: 0 })).toBe(true)
    expect(ev({ flag: 'x', eq: '' })).toBe(true)
    expect(ev({ flag: 'x', ne: true })).toBe(true)
    expect(ev({ flag: 'x', lt: 1 })).toBe(true)
    expect(ev({ flag: 'x', gte: 1 })).toBe(false)
  })

  it('orders hours by the HOURS index, not lexically', () => {
    expect(hourIndex('23:00')).toBe(0)
    expect(hourIndex('05:30')).toBe(6)
    expect(ev({ hour: { gte: '00:00' } })).toBe(true) // '01:00' >= '00:00'
    expect(ev({ hour: { gte: '23:00' } })).toBe(true) // lexically '01:00' < '23:00', but 23:00 comes first
    expect(ev({ hour: { lt: '23:00' } })).toBe(false)
    expect(ev({ hour: { eq: '01:00' } })).toBe(true)
    expect(ev({ hour: { gt: '01:00' } })).toBe(false)
    expect(ev({ hour: { lte: '01:00', gt: '00:00' } })).toBe(true)
    expect(ev({ hour: { gte: '04:44' } }, { hour: '05:30' })).toBe(true)
  })

  it('compares minutes', () => {
    expect(ev({ minute: { gte: 120, lt: 180 } })).toBe(true)
    expect(ev({ minute: { gte: 131 } })).toBe(false)
    expect(ev({ minute: { lt: 130 } })).toBe(false)
  })

  it('checks visited, seen, setting and loop', () => {
    expect(ev({ visited: 'V_A' })).toBe(true)
    expect(ev({ visited: 'V_B' })).toBe(false)
    expect(ev({ seen: 'h_box' })).toBe(true)
    expect(ev({ visited: 'L_A' }, { visited: new Set(['L_A']) })).toBe(true)
    expect(ev({ setting: 'jumpScares', eq: false })).toBe(true)
    expect(ev({ setting: 'subtitles', eq: false })).toBe(false)
    expect(ev({ setting: 'jumpScares', eq: true }, { settings: undefined })).toBe(true)
    expect(ev({ loop: { gte: 1 } })).toBe(true)
    expect(ev({ loop: { eq: 0 } })).toBe(false)
  })

  it('treats malformed conditions as false and warns', () => {
    const warn = vi.fn()
    expect(evaluateCondition({ bogus: 1 } as unknown as Condition, ctx({ warn }))).toBe(false)
    expect(evaluateCondition({ hour: { gte: '25:00' } } as unknown as Condition, ctx({ warn }))).toBe(false)
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('lists the flags a condition reads', () => {
    expect([...conditionFlags({ all: [{ flag: 'a' }, { not: { flag: 'b', eq: 1 } }, { any: [{ hour: { gte: '00:00' } }, { flag: 'c' }] }] })].sort()).toEqual(['a', 'b', 'c'])
  })
})
