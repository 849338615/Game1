/**
 * WP-PRES UI additions (docs/ENGINE_ADDITIONS.md P8–P11), pure logic: notes grouping, the date switch, chat titles
 * with `count`, the reply-chip rule, recalled re-pushes, 笔迹对照 verdicts, lazy pages, positioned blocks, doc fx,
 * ending write timing, the HUD clock and hour card rules and the new default strings.
 */
import { describe, expect, it } from 'vitest'
import type { ChatMessage, ChatThread, Note } from '../../src/content/schema'
import { groupNotes, noteFont, phoneDate } from '../../src/ui/logic/notes'
import { isGroup, memberCount, membersTitle, replyTarget, threadTitle, upsertMessage } from '../../src/ui/logic/chat'
import { canCompare, compareVerdict, verdictsFor } from '../../src/ui/logic/compare'
import { absPlacement, fxClasses, pageMounted, writeMs } from '../../src/ui/logic/layout'
import { DEFAULT_STRINGS, makeT } from '../../src/ui/strings'
import { hasLatin } from '../../src/ui/logic/text'
import { hudClockVisible, overlayOpen } from '../../src/ui/components/Hud'
import { cardFade } from '../../src/ui/components/Overlays'
import { endingLines, lineGap } from '../../src/ui/components/Ending'
import { TRACE_FADE_MS } from '../../src/ui/components/Trace'
import { CARD_DEFAULT_SEC, createUI } from '../../src/ui/index'
import { createBus } from '../../src/core/bus'
import type { UI } from '../../src/core/contracts'

const t = makeT({ 'phone.date': '1月20日 星期日' })

describe('notes', () => {
  const notes: Note[] = [
    { id: 'a', title: 'A', text: '', section: 'breath', hand: 'zn' },
    { id: 'b', title: 'B', text: '' },
    { id: 'c', title: 'C', text: '', section: 'rules' },
    { id: 'd', title: 'D', text: '', section: 'nope' },
    { id: 'e', title: 'E', text: '', section: 'breath' },
  ]
  const sections = [{ id: 'rules', title: '守则' }, { id: 'files', title: '文件' }, { id: 'breath', title: '呼吸' }]
  it('groups by section order, skips empty sections, puts unsectioned and unknown last', () => {
    const g = groupNotes(notes, sections)
    expect(g.map(x => x.title)).toEqual(['守则', '呼吸', ''])
    expect(g[1]!.notes.map(n => n.id)).toEqual(['a', 'e'])
    expect(g[2]!.notes.map(n => n.id)).toEqual(['b', 'd'])
  })
  it('without sections everything is one untitled group in order', () => {
    expect(groupNotes(notes, undefined)).toEqual([{ id: '', title: '', notes }])
    expect(groupNotes([], sections)).toEqual([])
  })
  it('a note with a hand gets its font', () => {
    expect(noteFont(notes[0], { fonts: { zn: 'LXGWWenKai' } })).toBe('LXGWWenKai')
    expect(noteFont(notes[1], { fonts: { zn: 'LXGWWenKai' } })).toBeUndefined()
    expect(noteFont(notes[0], {})).toBeUndefined()
  })
  it('the lock-screen date turns at midnight when phone.date.next is defined', () => {
    const t2 = makeT({ 'phone.date': '1月20日 星期日', 'phone.date.next': '1月21日 星期一' })
    expect(phoneDate(59, t2)).toBe('1月20日 星期日')
    expect(phoneDate(60, t2)).toBe('1月21日 星期一')
    expect(phoneDate(-10, t2)).toBe('1月20日 星期日')
    expect(phoneDate(200, t)).toBe('1月20日 星期日')
  })
})

describe('chat additions', () => {
  const group: ChatThread = {
    id: 'G', name: '高三（3）班', count: 49, members: [{ id: 'me', name: '周宁' }, { id: 'a', name: '林悦' }, { id: 'del', name: '该用户已注销', deleted: true }],
  }
  const dm: ChatThread = { id: 'P', name: '孙婷', members: [{ id: 'me', name: '周宁' }, { id: 'st', name: '孙婷' }] }
  const m = (id: string, thread: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, thread, from: 'a', ...extra })

  it('titles groups with `count` ?? members', () => {
    expect(threadTitle(group)).toBe('高三（3）班（49）')
    expect(threadTitle({ ...group, count: undefined })).toBe('高三（3）班（3）')
    expect(threadTitle(dm)).toBe('孙婷')
    expect(memberCount(group)).toBe(49)
    expect(isGroup(group) && !isGroup(dm)).toBe(true)
    expect(membersTitle('群成员（{n}）', 48)).toBe('群成员（48）')
    expect(membersTitle('群成员（{数}）', 48)).toBe('群成员（48）')
    expect(membersTitle('群成员', 49)).toBe('群成员（49）')
  })
  it('shows reply chips for the newest unanswered message with replies in the open thread', () => {
    const replies = [{ label: '我在' }]
    const list = [m('1', 'P', { replies }), m('2', 'P'), m('3', 'G', { replies }), m('4', 'P', { replies, recalled: true })]
    expect(replyTarget(list, 'P')?.id).toBe('1')
    expect(replyTarget(list, 'G')?.id).toBe('3')
    expect(replyTarget(list, 'P', { '1': true })).toBeNull()
    expect(replyTarget([m('5', 'P', { replies }), m('6', 'P', { replies })], 'P')?.id).toBe('6')
    expect(replyTarget([], 'P')).toBeNull()
  })
  it('a re-push without replies drops them; a recalled re-push replaces in place', () => {
    let list = upsertMessage([], m('1', 'P', { text: '老周', replies: [{ label: '我在' }] }))
    list = upsertMessage(list, m('2', 'P', { text: '?' }))
    list = upsertMessage(list, m('1', 'P', { text: '老周' }))
    expect(list[0]!.replies).toBeUndefined()
    list = upsertMessage(list, m('1', 'P', { text: '老周', recalled: true }))
    expect(list.map(x => x.id)).toEqual(['1', '2'])
    expect(list[0]!.recalled).toBe(true)
    list = upsertMessage(list, m('2', 'P', { text: '?', replies: [{ label: 'x' }] }))
    expect(list[1]!.replies?.length).toBe(1)
  })
})

describe('笔迹对照', () => {
  const samples = [{ id: 'D_ESSAY', title: '作文', hand: 'xu' }, { id: 'D_DUTYLOG', title: '值班日志', hand: 'han' }]
  it('same hand → same, otherwise diff', () => {
    expect(compareVerdict('xu', 'xu')).toBe('same')
    expect(compareVerdict('xu', 'han')).toBe('diff')
    expect(compareVerdict(undefined, undefined)).toBe('diff')
  })
  it('lists earlier verdicts for a block, skipping unknown samples and repeats', () => {
    expect(verdictsFor('r_xu1', 'xu', { r_xu1: ['D_ESSAY', 'D_DUTYLOG', 'D_GONE', 'D_ESSAY'] }, samples)).toEqual([
      { sampleId: 'D_ESSAY', title: '作文', verdict: 'same' },
      { sampleId: 'D_DUTYLOG', title: '值班日志', verdict: 'diff' },
    ])
    expect(verdictsFor('r_x', 'xu', undefined, samples)).toEqual([])
  })
  it('the toggle needs samples and a markable block on the page', () => {
    expect(canCompare(samples, true)).toBe(true)
    expect(canCompare(samples, false)).toBe(false)
    expect(canCompare([], true)).toBe(false)
    expect(canCompare(undefined, true)).toBe(false)
  })
})

describe('document reader layout', () => {
  it('mounts at most the current page and its neighbours (21 pages → ≤ 3)', () => {
    for (const page of [0, 7, 20]) {
      const n = Array.from({ length: 21 }, (_, i) => pageMounted(i, page)).filter(Boolean).length
      expect(n).toBeLessThanOrEqual(3)
      expect(pageMounted(page, page)).toBe(true)
    }
    expect(pageMounted(8, 7) && pageMounted(6, 7) && !pageMounted(9, 7)).toBe(true)
  })
  it('places positioned blocks in page percentages', () => {
    expect(absPlacement({ at: [0.56, 0.33], width: 0.4 })).toEqual({ left: '56.00%', top: '33.00%', width: '40.00%' })
    expect(absPlacement({ at: [0.46, 0.42] })).toEqual({ left: '46.00%', top: '42.00%' })
    expect(absPlacement({})).toBeNull()
    expect(absPlacement({ at: [NaN, 0] as [number, number] })).toBeNull()
  })
  it('maps fx to classes', () => {
    expect(fxClasses(['tape', 'pencil'])).toEqual(['fx-tape', 'fx-pencil'])
    expect(fxClasses(['offset', 'bogus', 'offset'] as string[])).toEqual(['fx-offset'])
    expect(fxClasses(undefined)).toEqual([])
  })
})

describe('endings, trace fade, card, HUD clock', () => {
  it('styled lines replace plain ones; a written line takes ~110 ms per character and delays the next', () => {
    expect(endingLines({ lines: ['a', 'b'] })).toEqual([{ text: 'a' }, { text: 'b' }])
    const styled = [{ text: '一九九九年一月二十日', write: true }, { text: '现在记下了。' }]
    expect(endingLines({ lines: ['x'], styled })).toBe(styled)
    expect(writeMs('一九九九年一月二十日')).toBe(10 * 110)
    expect(writeMs('一 九')).toBe(220)
    const long = { text: '一九九九年一月二十日　三〇二　应到六人　实到六人', write: true }
    expect(lineGap(long)).toBe(writeMs(long.text) + 700)
    expect(lineGap({ text: '短' })).toBe(2700)
    expect(lineGap({ text: '短', write: true })).toBe(2700)
  })
  it('the trace fade lasts 2.4 s; the card defaults to 3.5 s with 0.8 s fades', () => {
    expect(TRACE_FADE_MS).toBe(2400)
    expect(CARD_DEFAULT_SEC).toBe(3.5)
    expect(cardFade(3.5)).toBe(0.8)
    expect(cardFade(1)).toBe(0.5)
  })
  const ui = (over: Record<string, unknown> = {}) => ({
    hudClock: true, mounted: true, title: null, ending: null, doc: null, card: null, choice: null, trace: null,
    settingsOpen: false, loading: null, phone: { open: false }, ...over,
  }) as never
  it('the HUD clock hides under the title, the ending, the doc reader and the hour card only', () => {
    expect(hudClockVisible(ui())).toBe(true)
    expect(hudClockVisible(ui({ hudClock: false }))).toBe(false)
    for (const k of ['title', 'ending', 'doc', 'card']) expect(hudClockVisible(ui({ [k]: {} })), k).toBe(false)
    for (const k of ['choice', 'trace']) expect(hudClockVisible(ui({ [k]: {} })), k).toBe(true)
    expect(hudClockVisible(ui({ phone: { open: true } }))).toBe(true)
  })
  it('an hour card makes the corner controls step aside', () => {
    expect(overlayOpen(ui({ card: {} }))).toBe(true)
    expect(overlayOpen(ui())).toBe(false)
  })
})

describe('default strings', () => {
  it('cover the new keys, in Chinese', () => {
    for (const k of ['phone.noService', 'chat.members', 'compare.toggle', 'compare.same', 'compare.diff']) {
      expect(DEFAULT_STRINGS[k], k).toBeTruthy()
      expect(hasLatin(DEFAULT_STRINGS[k]!.replace('{n}', '')), k).toBe(false)
    }
    // phone.date.next has no default: the date only switches when the content defines it
    expect(DEFAULT_STRINGS['phone.date.next']).toBeUndefined()
  })
})

describe('UIController without a DOM (ending, settings pause, dismiss)', () => {
  // the controller's store and promises work without rendering: pretend it is mounted
  const make = () => {
    const bus = createBus()
    const events: [string, unknown][] = []
    bus.on('ui:pause', p => { events.push(['ui:pause', p?.paused]) })
    const ui = createUI() as unknown as UI & {
      container: unknown; bus: unknown; actions: { finishEnding(k: number): void }
      store: { get(): { settingsOpen: boolean; ending: { key: number } | null; choice: unknown; trace: unknown; card: unknown } }
    }
    ui.container = {}
    ui.bus = bus
    return { ui, events }
  }
  it('an ending that closes Settings sends paused:false, so the next Settings open pauses again', async () => {
    const { ui, events } = make()
    ui.openSettings()
    expect(events).toEqual([['ui:pause', true]])
    const ended = ui.showEnding('loop', ['又是熄灯'])
    expect(ui.store.get().settingsOpen).toBe(false)
    expect(events).toEqual([['ui:pause', true], ['ui:pause', false]])
    ui.actions.finishEnding(ui.store.get().ending!.key)
    await ended
    ui.openSettings()
    expect(events.at(-1)).toEqual(['ui:pause', true])
  })
  it('an ending closes the night’s choice, trace and hour card (their promises resolve)', async () => {
    const { ui } = make()
    const choice = ui.choice('门外有人', ['一', '二'])
    const trace = ui.trace('周宁')
    const card = ui.card!('一点', { dur: 60 })
    void ui.showEnding('loop', [])
    expect(await choice).toBe(-1)
    await trace
    await card
    expect([ui.store.get().choice, ui.store.get().trace, ui.store.get().card]).toEqual([null, null, null])
  })
  it('dismiss(kind) closes only that kind; a choice resolves −1', async () => {
    const { ui } = make()
    const choice = ui.choice('门外有人', ['一', '二'])
    const trace = ui.trace('周宁')
    ui.dismiss!('choice')
    expect(await choice).toBe(-1)
    expect(ui.store.get().trace).not.toBeNull()
    ui.dismiss!('trace')
    await trace
    expect(ui.store.get().trace).toBeNull()
    ui.dismiss!('card') // nothing open: no-op
  })
})
