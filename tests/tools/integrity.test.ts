import { describe, expect, it } from 'vitest'
import { checkIntegrity, suggest } from '../../scripts/lib/integrity'
import type { Issue } from '../../scripts/lib/issues'
import { formatIssues } from '../../scripts/lib/issues'
import { duplicateSequences } from '../../scripts/lib/content'
import { fixture, fixtureBundle } from './helpers'

const errors = (issues: Issue[]) => issues.filter(i => i.level === 'error')
const msgs = (issues: Issue[]) => errors(issues).map(i => `${i.where}: ${i.message}`)

describe('checkIntegrity', () => {
  it('passes the fixture with no errors or warnings', () => {
    const { bundle, sources } = fixture()
    expect(checkIntegrity(bundle, sources)).toEqual([])
  })

  it('reports unknown targets for exits, turns, close-ups, back and clips', () => {
    const b = fixtureBundle()
    const { sources } = fixture()
    const v = b.locations[0]!.views[0]!
    v.exits![0]!.to = 'V_BB'
    v.exits![0]!.clip = 'T_NOPE'
    v.turns!.left = 'V_GONE'
    v.hotspots![0]!.closeup = 'C_GONE'
    b.locations[0]!.views[2]!.back = 'V_NOWHERE'
    b.locations[0]!.views[2]!.backClip = 'I_NOPE'
    const m = msgs(checkIntegrity(b, sources))
    expect(m).toEqual(expect.arrayContaining([
      'view V_A › exit x_ab › to: unknown view "V_BB" (did you mean "V_B"?)',
      'view V_A › exit x_ab › clip: unknown clip "T_NOPE"',
      'view V_A › turns.left: unknown view "V_GONE"',
      'view V_A › hotspot h_box › closeup: unknown view "C_GONE"',
      'view C_BOX › back: unknown view "V_NOWHERE"',
      'view C_BOX › backClip: unknown clip "I_NOPE"',
    ]))
    expect(errors(checkIntegrity(b, sources)).every(i => i.file === 'content/locations/a.json')).toBe(true)
  })

  it('reports unknown ids referenced by actions anywhere', () => {
    const b = fixtureBundle()
    b.triggers.push({ id: 't_bad', on: 'start', actions: [
      { do: 'say', line: 'VO_NOPE' }, { do: 'chat', message: 'M9' }, { do: 'doc', doc: 'D_X' }, { do: 'note', note: 'N_X' },
      { do: 'run', seq: 'seq_nope' }, { do: 'cctv', open: true, feed: 'F9' }, { do: 'playClip', clip: 'Z' }, { do: 'stopSound', sound: 'zz' },
      { do: 'choice', options: [{ label: '是', actions: [{ do: 'goto', view: 'V_Q' }] }] },
    ] })
    const m = msgs(checkIntegrity(b))
    for (const s of ['unknown voice line "VO_NOPE"', 'unknown chat message "M9"', 'unknown doc "D_X"', 'unknown note "N_X"', 'unknown sequence "seq_nope"', 'unknown CCTV feed "F9"', 'unknown clip "Z"', 'unknown sound "zz"', 'unknown view "V_Q"']) {
      expect(m.some(x => x.includes(s))).toBe(true)
    }
    expect(m.some(x => x.startsWith('trigger t_bad › #9 choice › option 1 › #1 goto › view'))).toBe(true)
  })

  it('reports duplicate ids per kind', () => {
    const b = fixtureBundle()
    b.locations[0]!.views.push({ ...b.locations[0]!.views[1]! })
    b.clips.push({ ...b.clips[0]! })
    b.triggers.push({ ...b.triggers[0]! })
    b.locations[0]!.views[0]!.hotspots!.push({ id: 'h_box', area: [0, 0, 0.1, 0.1] })
    b.docs[0]!.pages[0]!.blocks.push({ id: 'N1', text: '重复', hand: 'print' })
    const m = errors(checkIntegrity(b)).filter(i => i.code === 'dup').map(i => i.message)
    expect(m).toEqual(expect.arrayContaining([
      'duplicate view id "V_B"', 'duplicate clip id "L_A"', 'duplicate trigger id "t_start"',
      'duplicate hotspot id "h_box" in this view', 'duplicate block id "N1" in this doc',
    ]))
  })

  it('checks trigger targets by event type', () => {
    const b = fixtureBundle()
    b.triggers.push(
      { id: 'a', on: 'enterView', target: 'V_X', actions: [] },
      { id: 'b', on: 'enterLocation', target: 'L_X', actions: [] },
      { id: 'c', on: 'hotspot', target: 'h_x', actions: [] },
      { id: 'd', on: 'exit', target: 'x_x', actions: [] },
      { id: 'e', on: 'chapter', target: '02:30', actions: [] },
      { id: 'f', on: 'docClosed', target: 'D_X', actions: [] },
      { id: 'g', on: 'chatOpen', target: 'G_X', actions: [] },
      { id: 'h', on: 'cctvFeed', target: 'F_X', actions: [] },
      { id: 'i', on: 'minute', actions: [] },
      { id: 'j', on: 'hotspot', target: 'h_run', actions: [] },
      { id: 'k', on: 'flag', target: 'anything', actions: [] },
    )
    const bad = new Set(errors(checkIntegrity(b)).map(i => i.where.split(' ')[1]))
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) expect(bad.has(id)).toBe(true)
    expect(bad.has('j')).toBe(false)
    expect(bad.has('k')).toBe(false)
  })

  it('checks chat membership, history, variants, hands and derive', () => {
    const b = fixtureBundle()
    b.chat.messages[0]!.from = 'stranger'
    b.chat.threads[0]!.history = ['M404']
    b.locations[0]!.views[0]!.variants![0]!.hideHotspots = ['h_none']
    b.docs[0]!.pages[0]!.blocks[0]!.hand = 'hand_z'
    b.clips.find(c => c.id === 'T_BA')!.derive = { reverseOf: 'T_BA' }
    const m = msgs(checkIntegrity(b))
    expect(m).toEqual(expect.arrayContaining([
      'chat message M1 › from: "stranger" is not a member of thread G1',
      'chat thread G1 › history: unknown chat message "M404"',
      'view V_A › variant var_late › hideHotspots: unknown hotspot "h_none" in this view',
      'doc D_NOTE › page 1 › block N1 › hand: unknown hand "hand_z" (did you mean "hand_a"?)',
      'clip T_BA › derive: a clip cannot be derived from itself',
    ]))
  })

  it('detects derive cycles and sequence recursion', () => {
    const b = fixtureBundle()
    b.clips.find(c => c.id === 'T_AB')!.derive = { reverseOf: 'T_BA' }
    b.game.sequences = { ...b.game.sequences, s1: [{ do: 'run', seq: 's2' }], s2: [{ do: 'run', seq: 's1' }] }
    const m = msgs(checkIntegrity(b))
    expect(m.some(x => x.includes('derive cycle'))).toBe(true)
    expect(m.some(x => x.includes('sequence recursion'))).toBe(true)
  })

  it('checks asset path extensions', () => {
    const b = fixtureBundle()
    b.clips[0]!.file = 'assets/video/l_a.webp'
    b.sounds[0]!.files = ['assets/audio/amb.mp4x']
    const m = errors(checkIntegrity(b)).filter(i => i.code === 'path').map(i => i.message)
    expect(m).toHaveLength(2)
  })

  it('warns about unused and unreachable content without failing', () => {
    const b = fixtureBundle()
    b.locations[0]!.views.push({ id: 'V_LOST', still: 'assets/img/a/lost.webp' })
    b.voice.push({ id: 'VO_UNUSED', file: 'assets/audio/vo/x.m4a', speaker: '？', text: '嗯。' })
    const issues = checkIntegrity(b)
    expect(errors(issues)).toEqual([])
    const w = issues.filter(i => i.code === 'unused').map(i => i.where)
    expect(w).toEqual(expect.arrayContaining(['view V_LOST', 'voice VO_UNUSED']))
  })

  it('reports duplicate sequence names across files', () => {
    const d = duplicateSequences({
      '/content/game.json': { sequences: { a: [] } },
      '/content/story/01.json': { triggers: [], sequences: { a: [], b: [] } },
    })
    expect(d).toEqual([{ name: 'a', files: ['content/game.json', 'content/story/01.json'] }])
    const issues = checkIntegrity(fixtureBundle(), undefined, { duplicateSequences: d })
    expect(msgs(issues).some(m => m.includes('duplicate sequence "a"'))).toBe(true)
  })

  it('formats issues grouped by file', () => {
    const out = formatIssues([
      { level: 'error', file: 'content/a.json', where: 'view V', message: 'bad', code: 'ref' },
      { level: 'error', file: 'content/a.json', where: 'view W', message: 'bad', code: 'ref' },
    ], 1)
    expect(out).toContain('content/a.json')
    expect(out).toContain('… and 1 more [ref]')
  })
})

describe('suggest', () => {
  it('suggests near misses only', () => {
    expect(suggest('V_302_BD', new Set(['V_302_BED', 'V_C3_302']))).toBe(' (did you mean "V_302_BED"?)')
    expect(suggest('totally_different', new Set(['V_302_BED']))).toBe('')
  })
})
