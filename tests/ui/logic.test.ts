import { describe, expect, it } from 'vitest'
import type { ChatMessage, ChatThread } from '../../src/content/schema'
import { clampInt, formatClock, parseClock } from '../../src/ui/logic/clock'
import {
  initial, isSelf, memberName, previewText, recalledLine, threadSummaries, threadTitle, timeLabels, totalUnread, upsertMessage,
} from '../../src/ui/logic/chat'
import { classifyRelease, fitBox, paperAspect, paperMaxW, PAPER_ASPECT } from '../../src/ui/logic/layout'
import { isMark, markKey, nextMark } from '../../src/ui/logic/marks'
import { fontStack, hasLatin, num, safeColor } from '../../src/ui/logic/text'
import {
  ACCEPT_COVERAGE, alphaMask, coverage, LENIENT_STROKES, maskCount, maskPoints, MIN_GLYPH_PIXELS, shouldAccept, traceChars,
} from '../../src/ui/logic/trace'
import { DEFAULT_STRINGS, makeT, UI_STRING_KEYS } from '../../src/ui/strings'

const t = makeT({ 'chat.deleted': '（已注销）', 'chat.recalled': '撤回了一条消息', 'chat.image': '[图片]' })

describe('clock', () => {
  it('formats game minutes from 23:00', () => {
    expect(formatClock(0)).toBe('23:00')
    expect(formatClock(41)).toBe('23:41')
    expect(formatClock(60)).toBe('00:00')
    expect(formatClock(344)).toBe('04:44')
    expect(formatClock(390)).toBe('05:30')
    expect(formatClock(-30)).toBe('22:30')
    expect(formatClock(NaN)).toBe('23:00')
    expect(formatClock(59.9)).toBe('23:59')
  })
  it('parses clock strings', () => {
    expect(parseClock('23:41')).toBe(23 * 60 + 41)
    expect(parseClock('0:05')).toBe(5)
    expect(parseClock('04：44')).toBe(4 * 60 + 44)
    expect(parseClock('25:00')).toBeNull()
    expect(parseClock('昨天')).toBeNull()
    expect(parseClock(undefined)).toBeNull()
  })
  it('clamps integers', () => {
    expect(clampInt(140, 0, 100, 50)).toBe(100)
    expect(clampInt(-3, 0, 4, 3)).toBe(0)
    expect(clampInt('x', 0, 4, 3)).toBe(3)
    expect(clampInt(2.6, 0, 4, 3)).toBe(3)
  })
})

describe('marks', () => {
  it('cycles 真 → 假 → ? → none → 真', () => {
    expect(nextMark(undefined)).toBe('真')
    expect(nextMark(null)).toBe('真')
    expect(nextMark('真')).toBe('假')
    expect(nextMark('假')).toBe('?')
    expect(nextMark('?')).toBeNull()
  })
  it('validates and labels marks', () => {
    expect(isMark('真')).toBe(true)
    expect(isMark('x')).toBe(false)
    expect(markKey('真')).toBe('mark.true')
    expect(markKey('假')).toBe('mark.false')
    expect(markKey('?')).toBe('mark.unknown')
  })
})

describe('strings', () => {
  it('prefers content, falls back to Chinese defaults, never returns the key', () => {
    const tt = makeT({ 'title.start': '进入' })
    expect(tt('title.start')).toBe('进入')
    expect(tt('rotate')).toBe('请将设备横置')
    expect(tt('no.such.key')).toBe('')
    expect(makeT(null)('loading')).toBe('加载中')
  })
  it('defaults contain no Latin letters', () => {
    for (const k of UI_STRING_KEYS) expect(hasLatin((DEFAULT_STRINGS[k] ?? '').replace(/\{\w+\}/g, '')), k).toBe(false)
  })
})

describe('text helpers', () => {
  it('builds font stacks for hands', () => {
    expect(fontStack('NotoSerifSC')).toMatch(/^"NotoSerifSC", "Songti SC"/)
    expect(fontStack('LXGWWenKai')).toMatch(/^"LXGWWenKai", "Kaiti SC"/)
    expect(fontStack('Evil";}body{')).not.toMatch(/[;{}]/)
    expect(fontStack(undefined)).toMatch(/serif$/)
  })
  it('accepts only plain colours', () => {
    expect(safeColor('#7a1c18')).toBe('#7a1c18')
    expect(safeColor('rgba(10, 20, 30, .5)')).toBe('rgba(10, 20, 30, .5)')
    expect(safeColor('crimson')).toBe('crimson')
    expect(safeColor('red;background:url(x)')).toBeUndefined()
    expect(safeColor(undefined)).toBeUndefined()
  })
  it('detects Latin letters', () => {
    expect(hasLatin('监控 03')).toBe(false)
    expect(hasLatin('CAM 03')).toBe(true)
    expect(hasLatin('真？假')).toBe(false)
  })
  it('clamps numbers', () => {
    expect(num(undefined, 1, 0, 2)).toBe(1)
    expect(num(9, 1, 0, 2)).toBe(2)
    expect(num(Infinity, 1)).toBe(1)
  })
})

describe('chat model', () => {
  const group: ChatThread = {
    id: 'G', name: '高三（7）班', members: [
      { id: 'me', name: '周宁' }, { id: 'a', name: '林悦' }, { id: 'xj', name: '许静', deleted: true },
    ],
  }
  const dm: ChatThread = { id: 'D', name: '林悦', members: [{ id: 'me', name: '周宁' }, { id: 'a', name: '林悦' }] }
  const m = (id: string, thread: string, from: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, thread, from, ...extra })

  it('upserts messages by id (a recall replaces in place)', () => {
    let list = upsertMessage([], m('1', 'G', 'a', { text: '在吗' }))
    list = upsertMessage(list, m('2', 'G', 'xj', { text: '我在门外' }))
    list = upsertMessage(list, m('2', 'G', 'xj', { recalled: true }))
    expect(list).toHaveLength(2)
    expect(list[1]).toMatchObject({ id: '2', text: '我在门外', recalled: true })
  })
  it('names deleted accounts with the marker', () => {
    expect(memberName(group.members[2], t)).toBe('许静（已注销）')
    expect(memberName(group.members[1], t)).toBe('林悦')
    expect(memberName(undefined, t)).toBe('')
  })
  it('titles groups with member counts', () => {
    expect(threadTitle(group)).toBe('高三（7）班（3）')
    expect(threadTitle(dm)).toBe('林悦')
  })
  it('previews messages', () => {
    expect(previewText(m('1', 'G', 'a', { text: '在吗' }), group, t)).toBe('林悦：在吗')
    expect(previewText(m('1', 'D', 'a', { text: '在吗' }), dm, t)).toBe('在吗')
    expect(previewText(m('1', 'G', 'me', { text: '在' }), group, t)).toBe('在')
    expect(previewText(m('1', 'G', 'a', { image: 'x.webp' }), group, t)).toBe('林悦：[图片]')
    expect(previewText(m('1', 'G', 'xj', { recalled: true }), group, t)).toBe('“许静”撤回了一条消息')
    expect(previewText(m('1', 'G', 'sys', { system: true, text: '群聊已解散' }), group, t)).toBe('群聊已解散')
    expect(previewText(undefined, group, t)).toBe('')
  })
  it('recognises the player and their recalls', () => {
    expect(isSelf('me')).toBe(true)
    expect(isSelf('zn', 'zn')).toBe(true)
    expect(isSelf('a')).toBe(false)
    expect(recalledLine(m('1', 'G', 'me', { recalled: true }), group, makeT({}))).toBe('你撤回了一条消息')
    expect(recalledLine(m('1', 'G', 'xj', { recalled: true }), group, t)).toBe('“许静”撤回了一条消息')
    expect(recalledLine(m('1', 'G', 'nobody', { recalled: true }), group, t)).toBe('撤回了一条消息')
  })
  it('orders threads by latest activity and counts unread', () => {
    const list = [m('1', 'G', 'a'), m('2', 'D', 'a'), m('3', 'G', 'xj')]
    const rows = threadSummaries([dm, group], list, { G: 2, D: -1 })
    expect(rows.map(r => r.thread.id)).toEqual(['G', 'D'])
    expect(rows[0].last?.id).toBe('3')
    expect(rows[1].unread).toBe(0)
    expect(totalUnread({ G: 2, D: 1, X: -4 })).toBe(3)
    const empty: ChatThread = { id: 'E', name: '空', members: [] }
    expect(threadSummaries([empty, dm], [m('1', 'D', 'a')], {}).map(r => r.thread.id)).toEqual(['D', 'E'])
  })
  it('places time labels at gaps of 5 minutes or more', () => {
    const list = ['22:31', '22:33', '22:40', '23:59', '00:02', '00:09'].map((time, i) => m(String(i), 'G', 'a', { time }))
    expect(timeLabels(list)).toEqual([true, false, true, true, false, true])
    expect(timeLabels([m('1', 'G', 'a'), m('2', 'G', 'a', { time: '昨天' }), m('3', 'G', 'a', { time: '昨天' })])).toEqual([false, true, false])
  })
  it('takes the first character for letter avatars', () => {
    expect(initial(' 林悦')).toBe('林')
    expect(initial('')).toBe('')
    expect(initial(undefined)).toBe('')
  })
})

describe('layout', () => {
  it('fits boxes by aspect and caps width', () => {
    expect(fitBox(1000, 500, 2)).toEqual({ w: 1000, h: 500 })
    expect(fitBox(1000, 400, 2)).toEqual({ w: 800, h: 400 })
    expect(fitBox(1000, 800, 1, 300)).toEqual({ w: 300, h: 300 })
    expect(fitBox(NaN, -5, 0)).toEqual({ w: 1, h: 1 })
  })
  it('knows every paper type', () => {
    for (const p of ['laminated', 'lined', 'ledger', 'plain', 'form', 'old', 'photo', 'card', 'screen']) {
      expect(paperAspect(p)).toBe(PAPER_ASPECT[p as keyof typeof PAPER_ASPECT])
    }
    expect(paperAspect('nope')).toBe(PAPER_ASPECT.plain)
    expect(paperMaxW('card')).toBeLessThan(paperMaxW('plain'))
  })
  it('classifies taps and swipes', () => {
    expect(classifyRelease(3, 2, 120, 600)).toBe('tap')
    expect(classifyRelease(-200, 10, 400, 600)).toBe('next')
    expect(classifyRelease(200, 10, 400, 600)).toBe('prev')
    expect(classifyRelease(-50, 5, 60, 600)).toBe('next')
    expect(classifyRelease(-40, 5, 900, 600)).toBe('none')
    expect(classifyRelease(-30, 200, 300, 600)).toBe('none')
    expect(classifyRelease(4, 3, 1500, 600)).toBe('none')
  })
})

describe('trace scoring', () => {
  const rgba = (alphas: number[]) => {
    const out = new Uint8ClampedArray(alphas.length * 4)
    alphas.forEach((a, i) => { out[i * 4 + 3] = a })
    return out
  }
  it('builds masks from alpha', () => {
    const mask = alphaMask(rgba([0, 50, 97, 255]), 96)
    expect([...mask]).toEqual([0, 0, 1, 1])
    expect(maskCount(mask)).toBe(2)
    expect([...alphaMask(rgba([0, 11, 10]), 10)]).toEqual([0, 1, 0])
  })
  it('measures coverage of glyph pixels only', () => {
    const glyph = Uint8Array.from([1, 1, 1, 1, 0, 0, 0, 0])
    expect(coverage(glyph, Uint8Array.from([1, 1, 0, 0, 1, 1, 1, 1]))).toBe(0.5)
    expect(coverage(glyph, Uint8Array.from([1, 1, 1, 0, 0, 0, 0, 0]))).toBe(0.75)
    expect(coverage(new Uint8Array(8), Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1]))).toBe(0)
  })
  it('accepts at 55% coverage, never with no strokes, leniently after many strokes', () => {
    expect(ACCEPT_COVERAGE).toBe(0.55)
    expect(shouldAccept(0.55, 1, 500)).toBe(true)
    expect(shouldAccept(0.54, 5, 500)).toBe(false)
    expect(shouldAccept(1, 0, 500)).toBe(false)
    expect(shouldAccept(0.45, LENIENT_STROKES, 500)).toBe(true)
    expect(shouldAccept(0.45, LENIENT_STROKES - 1, 500)).toBe(false)
    expect(shouldAccept(0, 1, MIN_GLYPH_PIXELS - 1)).toBe(true)
  })
  it('splits text into characters to write', () => {
    expect(traceChars('许 静')).toEqual(['许', '静'])
    expect(traceChars('')).toEqual([])
    expect(traceChars(undefined)).toEqual([])
    expect(traceChars('𠀀a')).toEqual(['𠀀', 'a'])
  })
  it('lists mask points with thinning', () => {
    const mask = Uint8Array.from([1, 0, 1, 0, 1, 1, 0, 0, 1])
    expect(maskPoints(mask, 3)).toEqual([[0, 0], [2, 0], [1, 1], [2, 1], [2, 2]])
    expect(maskPoints(mask, 3, 2)).toEqual([[0, 0], [2, 0], [2, 2]])
  })
})
