/** WP-PRES dev tool additions (docs/ENGINE_ADDITIONS.md P12): presets, negative minutes, runtime rows. */
import { describe, expect, it } from 'vitest'
import type { Action } from '../../src/content/schema'
import type { GameState, ResolvedView } from '../../src/core/contracts'
import { MIN_MINUTE } from '../../src/core/clock'
import { devPresets, hourPreset, parseMinuteInput, runtimeRows } from '../../src/dev/presets'
import { chapterEnd } from '../../src/dev/ui/JumpPanel'

const SEQ: Record<string, Action[]> = {
  hour_change_0100: [{ do: 'card', text: '一点' }],
  'dev.03:00': [{ do: 'set', flag: 'pipes_off', value: true }, { do: 'chapter', hour: '03:00' }],
  'dev.loop2': [{ do: 'set', flag: 'loop2', value: true }],
  'dev.broken': 'nope' as unknown as Action[],
}

describe('dev presets', () => {
  it('lists dev.* sequences in content order', () => {
    expect(devPresets(SEQ)).toEqual(['dev.03:00', 'dev.loop2'])
    expect(devPresets(undefined)).toEqual([])
    expect(devPresets({})).toEqual([])
  })
  it('finds the preset of an hour', () => {
    expect(hourPreset('03:00', SEQ)).toBe('dev.03:00')
    expect(hourPreset('01:00', SEQ)).toBeNull()
    expect(hourPreset('03:00', undefined)).toBeNull()
  })
  it('runs a preset through hooks.run (the call the Jump panel makes)', async () => {
    const ran: Action[][] = []
    const hooks = { run: async (a: Action[]) => { ran.push(a) } }
    const name = hourPreset('03:00', SEQ)!
    await hooks.run(SEQ[name]!)
    expect(ran[0]![1]).toEqual({ do: 'chapter', hour: '03:00' })
  })
})

describe('minute input', () => {
  it('accepts negative minutes down to MIN_MINUTE', () => {
    expect(MIN_MINUTE).toBe(-120)
    expect(parseMinuteInput('-10')).toBe(-10)
    expect(parseMinuteInput('−8')).toBe(-8)
    expect(parseMinuteInput(' 130 ')).toBe(130)
    expect(parseMinuteInput('-120')).toBe(-120)
    expect(parseMinuteInput('2.6')).toBe(3)
  })
  it('rejects junk and minutes below the floor', () => {
    expect(parseMinuteInput('-121')).toBeNull()
    expect(parseMinuteInput('')).toBeNull()
    expect(parseMinuteInput('abc')).toBeNull()
  })
  it('keeps the chapter ends', () => {
    expect(chapterEnd('23:00')).toBe(60)
    expect(chapterEnd('05:30')).toBe(1440)
  })
})

describe('runtime rows', () => {
  const base = { version: 1, view: 'V', hour: '23:00', minute: -10, clockMode: 'beats', clockRate: 1, flags: {}, visited: [], seen: [], fired: [], chat: [], notes: [], marks: {}, tension: 0, loop: 0, endingsSeen: [], flashlight: false } as GameState
  it('renders hold, live timers, chat queue, memory, replies and signal', () => {
    const st: GameState = { ...base, hold: 28, timers: { chapter: 12.34, night: 99, stuck: 241 }, chatQueue: ['PL_1', 'PL_2'], memory: ['D_DUTYLOG'], replies: { PS_0444: 0 } }
    const rows = runtimeRows(st, { signal: 0 } as ResolvedView)
    const get = (k: string) => rows.find(r => r.key === k)?.value
    expect(get('hold')).toBe('min 28')
    expect(get('timer chapter')).toBe('12.3 s')
    expect(get('timer stuck')).toBe('241.0 s')
    expect(get('chatQueue')).toBe('PL_1, PL_2')
    expect(get('memory')).toBe('1: D_DUTYLOG')
    expect(get('replies')).toBe('PS_0444→0')
    expect(get('signal')).toBe('0 bars')
  })
  it('shows placeholders for the sample state (no additions in use)', () => {
    const rows = runtimeRows(base, { } as ResolvedView)
    expect(rows.map(r => r.key)).toEqual(['hold', 'timers', 'chatQueue', 'memory', 'replies', 'signal'])
    expect(rows.find(r => r.key === 'signal')?.value).toBe('unrestricted')
    expect(runtimeRows(null, null).length).toBe(6)
  })
})
