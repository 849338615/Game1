/** C21: integrity errors and warnings for the ENGINE_ADDITIONS content fields. */
import { describe, expect, it } from 'vitest'
import { checkIntegrity } from '../../scripts/lib/integrity'
import type { Issue } from '../../scripts/lib/issues'
import type { Action, ContentBundle } from '../../src/content/schema'
import { fixture, fixtureBundle } from './helpers'

const sources = fixture().sources
const check = (edit: (b: ContentBundle) => void): Issue[] => {
  const b = fixtureBundle()
  edit(b)
  return checkIntegrity(b, sources)
}
const find = (issues: Issue[], level: 'error' | 'warning', text: string) => issues.filter(i => i.level === level && `${i.where}: ${i.message}`.includes(text))
const expectIssue = (issues: Issue[], level: 'error' | 'warning', text: string) => {
  const hits = find(issues, level, text)
  if (!hits.length) throw new Error(`no ${level} containing "${text}" in:\n${issues.map(i => `  ${i.level} ${i.where}: ${i.message}`).join('\n')}`)
}
const addTrigger = (b: ContentBundle, actions: Action[], extra: Partial<ContentBundle['triggers'][number]> = {}) => {
  b.triggers.push({ id: 't_new', on: 'start', actions, ...extra })
}

describe('integrity: errors', () => {
  it('a condition trigger without when', () => {
    expectIssue(check(b => { b.triggers.push({ id: 'c', on: 'condition', actions: [] }) }), 'error', 'trigger c: condition trigger needs "when"')
  })
  it('an unknown { at } id anywhere (triggers, exits, chat variants, if actions)', () => {
    const issues = check(b => {
      b.triggers.push({ id: 'c', on: 'condition', when: { all: [{ at: 'V_A' }, { at: 'L_A' }, { at: 'NOWHERE' }] }, actions: [] })
      b.locations[0]!.views[0]!.exits![0]!.when = { not: { at: 'V_ZZ' } }
      b.chat.threads[0]!.variants = [{ when: { at: 'V_QQ' }, count: 3 }]
      addTrigger(b, [{ do: 'if', when: { at: 'V_IF' }, then: [] }])
    })
    expectIssue(issues, 'error', 'trigger c › when: unknown view or location "NOWHERE"')
    expectIssue(issues, 'error', 'exit x_ab › when: unknown view or location "V_ZZ"')
    expectIssue(issues, 'error', 'chat thread G1 › variants[0] › when: unknown view or location "V_QQ"')
    expectIssue(issues, 'error', 'unknown view or location "V_IF"')
    expect(find(issues, 'error', 'unknown view or location "V_A"')).toEqual([])
    expect(find(issues, 'error', 'unknown view or location "L_A"')).toEqual([])
  })
  it('unknown ids: reply message, ChatMessage.doc, card / note / ending-line hands, Doc.sample, ending voice, gradeOf, phone thread, cancel trigger', () => {
    const issues = check(b => {
      b.chat.messages[0]!.replies = [{ label: '在', message: 'M_NOPE' }]
      b.chat.messages[1]!.doc = 'D_NOPE'
      addTrigger(b, [{ do: 'card', text: '一点', hand: 'h_nope' }, { do: 'phone', open: true, thread: 'T_NOPE' }, { do: 'cancel', trigger: 'trig_nope' }])
      b.notes[0]!.hand = 'h_note'
      b.docs[0]!.sample = 'h_sample'
      b.game.endings = { counted: { lines: [{ text: '甲', hand: 'h_end' }], voice: 'VO_NOPE' } }
      b.clips.push({ id: 'T_G', kind: 'transition', file: 'assets/video/t_g.mp4', duration: 1, derive: { gradeOf: 'T_NOPE' } })
    })
    for (const text of [
      'chat message M1 › reply 1 › message: unknown chat message "M_NOPE"',
      'chat message M2 › doc: unknown doc "D_NOPE"',
      'card › hand: unknown hand "h_nope"',
      'note N_FIRST › hand: unknown hand "h_note"',
      '› sample: unknown hand "h_sample"',
      'game.endings["counted"] › lines[0] › hand: unknown hand "h_end"',
      'game.endings["counted"] › voice: unknown voice line "VO_NOPE"',
      'clip T_G › derive: unknown clip "T_NOPE"',
      'phone › thread: unknown chat thread "T_NOPE"',
      'cancel › trigger: unknown trigger "trig_nope"',
    ]) expectIssue(issues, 'error', text)
  })
  it('trim outside the source, a reversed trim, and grade fades longer than the clip', () => {
    const issues = check(b => {
      b.clips.push(
        { id: 'T_TR', kind: 'transition', file: 'assets/video/t_tr.mp4', duration: 1, derive: { retimeOf: 'T_AB', trim: [0.5, 3] } },
        { id: 'T_TR2', kind: 'transition', file: 'assets/video/t_tr2.mp4', duration: 1, derive: { gradeOf: 'T_AB', trim: [1, 0.5] } },
        { id: 'T_GR', kind: 'transition', file: 'assets/video/t_gr.mp4', duration: 1, derive: { gradeOf: 'T_AB', grade: { fadeIn: 0.6, fadeOut: 0.6 } } },
        { id: 'T_OK', kind: 'transition', file: 'assets/video/t_ok.mp4', duration: 1, derive: { gradeOf: 'T_AB', trim: [0, 1.5], grade: { exposure: -2, fadeOut: 0.5 } } },
      )
    })
    expectIssue(issues, 'error', 'clip T_TR › derive.trim: trim [0.5, 3] is outside the source clip "T_AB"')
    expectIssue(issues, 'error', 'clip T_TR2 › derive.trim: trim end 0.5s must be after its start 1s')
    expectIssue(issues, 'error', 'clip T_GR › derive.grade: fadeIn + fadeOut (1.2s) is longer than the clip (1s)')
    expect(find(issues, 'error', 'T_OK')).toEqual([])
  })
  it('duplicate layer ids within a view or within one variant (upserts across lists are fine)', () => {
    const issues = check(b => {
      const v = b.locations[0]!.views[0]!
      v.layers = [{ id: 'sign', kind: 'light' }, { id: 'sign', kind: 'light' }]
      v.variants![0]!.addLayers = [{ id: 'snow', kind: 'snow' }, { id: 'snow', kind: 'snow', wind: 0 }, { id: 'sign', kind: 'light', pattern: 'dead' }]
    })
    expectIssue(issues, 'error', 'view V_A: duplicate layer id "sign"')
    expectIssue(issues, 'error', 'variant var_late: duplicate layer id "snow"')
    expect(find(issues, 'error', 'duplicate layer id')).toHaveLength(2)
  })
  it('start.minute outside the start chapter', () => {
    expectIssue(check(b => { b.game.start.minute = 75 }), 'error', 'game.start.minute: start minute 75 is outside the start chapter 23:00')
    expectIssue(check(b => { b.game.start = { ...b.game.start, hour: '01:00', minute: 100 } }), 'error', 'outside the start chapter 01:00')
    expect(find(check(b => { b.game.start.minute = -10 }), 'error', 'start.minute')).toEqual([])
  })
})

describe('integrity: warnings', () => {
  it('a timer read but never started (chapter / night are built in)', () => {
    const issues = check(b => {
      b.triggers.push({ id: 'n1', on: 'condition', when: { timer: 'stuck', gte: 240 }, actions: [] })
      b.triggers.push({ id: 'n2', on: 'condition', when: { any: [{ timer: 'chapter', gte: 1 }, { timer: 'night', gte: 1 }, { timer: 'breath', gte: 6 }] }, actions: [{ do: 'timer', id: 'breath' }] })
    })
    expectIssue(issues, 'warning', 'timer "stuck" is read but never started')
    expect(find(issues, 'warning', 'timer "chapter"')).toEqual([])
    expect(find(issues, 'warning', 'timer "breath"')).toEqual([])
  })
  it('a cancel of a non-background trigger', () => {
    const issues = check(b => {
      b.triggers.push({ id: 'fg', on: 'flag', target: 'x', actions: [] }, { id: 'bg', on: 'flag', target: 'y', background: true, actions: [] })
      addTrigger(b, [{ do: 'cancel', trigger: 'fg' }, { do: 'cancel', trigger: 'bg' }])
    })
    expectIssue(issues, 'warning', 'trigger "fg" is not a background trigger')
    expect(find(issues, 'warning', 'trigger "bg"')).toEqual([])
  })
  it('more than 8 distinct layer ids in a view', () => {
    const issues = check(b => {
      const v = b.locations[0]!.views[0]!
      v.layers = Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, kind: 'dust' as const }))
      v.variants![0]!.addLayers = [{ id: 'l0', kind: 'dust' }, { id: 'x1', kind: 'snow' }, { id: 'x2', kind: 'snow' }, { id: 'x3', kind: 'snow' }]
    })
    expectIssue(issues, 'warning', 'view V_A: 9 scene layers (base + variants)')
  })
  it('a note or doc section that is not in noteSections', () => {
    const issues = check(b => {
      b.game.noteSections = [{ id: 'files', title: '文件' }]
      b.notes[0]!.section = 'filez'
      b.docs[0]!.section = 'files'
    })
    expectIssue(issues, 'warning', 'note N_FIRST › section: section "filez" is not in game.noteSections (did you mean "files"?)')
    expect(find(issues, 'warning', '› section')).toHaveLength(1)
  })
  it('a preload entry that is neither a clip, sound or voice id nor an image used elsewhere', () => {
    const issues = check(b => {
      const v = b.locations[0]!.views[0]!
      v.preload = ['T_AB', 'sfx_hit', 'VO_WHISPER', 'assets/img/a/v_b.webp', 'assets/img/nowhere.webp']
      v.variants![0]!.addPreload = ['typo_id']
    })
    expectIssue(issues, 'warning', 'view V_A › preload: preload entry "assets/img/nowhere.webp"')
    expectIssue(issues, 'warning', 'variant var_late › addPreload: preload entry "typo_id"')
    expect(find(issues, 'warning', 'preload entry')).toHaveLength(2)
  })
  it('more than 3 streamed beds in a location, and a surface without its step sound', () => {
    const issues = check(b => {
      for (const id of ['s1', 's2', 's3']) b.sounds.push({ id, files: [`assets/audio/${id}.m4a`], bus: 'amb', loop: true, stream: true })
      b.locations[0]!.ambience = [...(b.locations[0]!.ambience ?? []), { sound: 's1' }, { sound: 's2' }, { sound: 's3' }]
      b.locations[0]!.surface = 'dust'
    })
    expectIssue(issues, 'warning', 'location L_A › ambience: 4 streamed ambience beds')
    expectIssue(issues, 'warning', 'location L_A › surface: surface "dust" has no "step_dust" sound')
  })
  it('a remembered id that matches no doc, note, hotspot, feed or jump-scare id', () => {
    const issues = check(b => {
      b.triggers.push({ id: 'r', on: 'condition', when: { any: [{ remembered: 'D_NOTE' }, { remembered: 'h_box' }, { remembered: 'F1' }, { remembered: 'N_FIRST' }, { remembered: 'D_GHOST' }] }, actions: [] })
    })
    expectIssue(issues, 'warning', '{ remembered: "D_GHOST" } matches no doc')
    expect(find(issues, 'warning', 'remembered')).toHaveLength(1)
  })
  it('a feed channel on a view without cctvLayout split4', () => {
    expectIssue(check(b => { b.locations[0]!.views[3]!.feeds![0]!.channel = 1 }), 'warning', 'feed F1 › channel: channel is only used on a view with "cctvLayout": "split4"')
    expect(find(check(b => { const v = b.locations[0]!.views[3]!; v.cctvLayout = 'split4'; v.feeds![0]!.channel = 1 }), 'warning', 'channel')).toEqual([])
  })
  it('an ending variant with neither a spec nor a string', () => {
    const issues = check(b => {
      b.game.endings = { 'erased.b': { lines: ['乙'] } }
      b.game.strings['ending.erased.c.text'] = '丙'
      addTrigger(b, [{ do: 'ending', id: 'erased', variant: 'b' }, { do: 'ending', id: 'erased', variant: 'c' }, { do: 'ending', id: 'erased', variant: 'd' }])
    })
    expectIssue(issues, 'warning', 'ending "erased.d" has neither a game.endings spec')
    expect(find(issues, 'warning', 'ending "erased.')).toHaveLength(1)
  })
  it('dev.* sequences are exempt from the unused-sequence warning; ENGINE_SOUND knows turn and player_breath_tense', () => {
    const issues = check(b => {
      b.game.sequences = { ...b.game.sequences, 'dev.03:00': [{ do: 'chapter', hour: '03:00' }], unused_one: [] }
      b.sounds.push({ id: 'turn', files: ['assets/audio/turn.m4a'], bus: 'sfx' }, { id: 'player_breath_tense', files: ['assets/audio/pbt.m4a'], bus: 'sfx' })
    })
    expectIssue(issues, 'warning', 'sequence unused_one: sequence is never run')
    expect(find(issues, 'warning', 'dev.03:00')).toEqual([])
    expect(find(issues, 'warning', 'sound turn')).toEqual([])
    expect(find(issues, 'warning', 'sound player_breath_tense')).toEqual([])
  })
  it('compare trigger targets are "<block>|<sample doc>"', () => {
    const issues = check(b => {
      b.triggers.push({ id: 'c1', on: 'compare', target: 'nobar', actions: [] }, { id: 'c2', on: 'compare', target: 'b1|D_GONE', actions: [] })
    })
    expectIssue(issues, 'warning', 'compare target "nobar" should be')
    expectIssue(issues, 'error', 'unknown doc "D_GONE" in compare target')
  })
})
