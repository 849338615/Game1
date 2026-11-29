import { describe, expect, it } from 'vitest'
import { collectVisibleStrings, findLatin, lintLatin } from '../../scripts/lib/lint'
import { fixture, fixtureBundle } from './helpers'

describe('findLatin', () => {
  it('accepts Chinese, digits and punctuation', () => {
    expect(findLatin('三零二，点名。')).toEqual([])
    expect(findLatin('监控 03')).toEqual([])
    expect(findLatin('23:41 —— 100%！？（）《》……')).toEqual([])
    expect(findLatin('?')).toEqual([])
  })
  it('flags ASCII, full-width and accented Latin letters', () => {
    expect(findLatin('CAM 03')).toEqual(['CAM'])
    expect(findLatin('打开WiFi和4G')).toEqual(['WiFi', 'G'])
    expect(findLatin('ＯＫ')).toEqual(['ＯＫ'])
    expect(findLatin('café')).toEqual(['café'])
  })
  it('does not flag × or ÷', () => {
    expect(findLatin('3×4÷2')).toEqual([])
  })
  it('handles non-strings', () => {
    expect(findLatin(undefined)).toEqual([])
    expect(findLatin(42)).toEqual([])
  })
})

describe('collectVisibleStrings', () => {
  it('collects every player-visible string kind and no dev-only fields', () => {
    const { bundle, sources } = fixture()
    const where = collectVisibleStrings(bundle, sources).map(s => s.where)
    const has = (p: string) => expect(where.some(w => w.startsWith(p) || w.includes(p))).toBe(true)
    has('game.title')
    has('game.subtitle')
    has('game.strings["title.start"]')
    has('game.credits[0]')
    has('location L_A › name')
    has('feed F1 › name')
    has('doc D_NOTE › title')
    has('doc D_NOTE › page 1 › block N1')
    has('chat thread G1 › name')
    has('chat thread G1 › member xj › name')
    has('chat message M1 › text')
    has('voice VO_PA › text')
    has('voice VO_PA › speaker')
    has('voice VO_WHISPER › subs[1]')
    has('note N_FIRST › title')
    has('#1 subtitle › text')
    has('choice › prompt')
    has('option 2 › label')
    has('fallback › #1 subtitle › text')
    // dev-only: labels, ids, paths
    const texts = collectVisibleStrings(bundle, sources).map(s => s.text)
    expect(texts).not.toContain('corridor start')
    expect(texts.some(t => t.includes('assets/'))).toBe(false)
  })
})

describe('lintLatin', () => {
  it('passes the fixture', () => {
    const { bundle, sources } = fixture()
    expect(lintLatin(bundle, sources)).toEqual([])
  })

  it('reports Latin letters with file and location', () => {
    const b = fixtureBundle()
    const { sources } = fixture()
    b.locations[0]!.views[3]!.feeds![0]!.name = 'CAM 01'
    b.game.strings['title.start'] = 'Start'
    b.docs[0]!.pages[0]!.blocks[0]!.text = '不要回头 OK'
    b.triggers[0]!.actions[0] = { do: 'subtitle', text: '熄灯了 lights out' }
    b.triggers.push({ id: 't_t', on: 'start', actions: [{ do: 'trace', text: '许静', prompt: 'write', actions: [] }, { do: 'notify', text: '电量 low' }] })
    b.chat.threads[0]!.members[1]!.name = 'Xu Jing'
    b.voice[0]!.subs = [{ t: 0, text: 'roll call' }]
    b.game.credits = ['Made by']
    b.locations[0]!.name = 'Corridor'
    b.notes[0]!.text = 'note'
    const issues = lintLatin(b, sources)
    const where = issues.map(i => i.where)
    expect(issues.every(i => i.level === 'error' && i.code === 'latin')).toBe(true)
    expect(where).toEqual(expect.arrayContaining([
      'view V_CCTV › feed F1 › name', 'game.strings["title.start"]', 'doc D_NOTE › page 1 › block N1',
      'trigger t_start › #1 subtitle › text', 'trigger t_t › #1 trace › prompt', 'trigger t_t › #2 notify › text',
      'chat thread G1 › member xj › name', 'voice VO_PA › subs[0]', 'game.credits[0]', 'location L_A › name', 'note N_FIRST › text',
    ]))
    const feed = issues.find(i => i.where === 'view V_CCTV › feed F1 › name')!
    expect(feed.file).toBe('content/locations/a.json')
    expect(feed.message).toContain('"CAM"')
  })

  it('skips the UI placeholders in game.strings templates only (§8.11 chat.members 群成员（{n}）)', () => {
    const b = fixtureBundle()
    b.game.strings['chat.members'] = '群成员（{n}）'
    expect(lintLatin(b)).toEqual([])
    // an unknown placeholder would show literally, and the same text outside game.strings is shown as written
    b.game.strings['chat.members'] = '群成员（{name}）'
    b.notes[0]!.text = '共{n}人'
    expect(lintLatin(b).map(i => i.where).sort()).toEqual(['game.strings["chat.members"]', `note ${b.notes[0]!.id} › text`])
  })

  it('ignores Latin letters in ids, paths and dev labels', () => {
    const b = fixtureBundle()
    b.locations[0]!.views[0]!.label = 'Dev label in English'
    b.game.hands[0]!.label = 'Print'
    expect(lintLatin(b)).toEqual([])
  })
})
