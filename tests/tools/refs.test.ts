import { describe, expect, it } from 'vitest'
import { categoryOf, collectAssetRefs, conflictingCategories, groupAssetRefs, resolveShotStill } from '../../scripts/lib/refs'
import { normalizeWebPath } from '../../scripts/lib/paths'
import { allActions, walkActions } from '../../scripts/lib/walk'
import type { Action, ContentBundle } from '../../src/content/schema'
import { fixture, fixtureBundle } from './helpers'

describe('normalizeWebPath', () => {
  it('cleans leading slashes and ./', () => {
    expect(normalizeWebPath('/assets/img/a.webp')).toBe('assets/img/a.webp')
    expect(normalizeWebPath('./assets//img/a.webp')).toBe('assets/img/a.webp')
    expect(normalizeWebPath('assets\\img\\a.webp')).toBe('assets/img/a.webp')
  })
  it('ignores remote, inline, empty and escaping paths', () => {
    expect(normalizeWebPath('https://x.test/a.webp')).toBeNull()
    expect(normalizeWebPath('data:image/png;base64,AAAA')).toBeNull()
    expect(normalizeWebPath('')).toBeNull()
    expect(normalizeWebPath('../secret.png')).toBeNull()
    expect(normalizeWebPath(undefined)).toBeNull()
  })
})

describe('collectAssetRefs', () => {
  const { bundle, sources } = fixture()
  const refs = collectAssetRefs(bundle, sources)
  const groups = groupAssetRefs(refs)
  const byPath = new Map(groups.map(g => [g.path, g]))

  it('finds every referenced asset of the fixture', () => {
    expect(groups.map(g => g.path).sort()).toEqual([
      'assets/audio/amb_corridor.m4a', 'assets/audio/music_exercise.m4a', 'assets/audio/sfx_creak_01.m4a', 'assets/audio/sfx_creak_02.m4a',
      'assets/audio/sfx_hit.m4a', 'assets/audio/step_tile.m4a', 'assets/audio/tube_buzz.m4a', 'assets/audio/ui_tap.m4a', 'assets/audio/vo/vo_pa.m4a', 'assets/audio/vo/vo_whisper.m4a',
      'assets/depth/v_a.late.png', 'assets/depth/v_a.png',
      'assets/img/a/c_box.webp', 'assets/img/a/feed_1.webp', 'assets/img/a/v_a.amb.png', 'assets/img/a/v_a.dark.webp', 'assets/img/a/v_a.late.dark.webp',
      'assets/img/a/v_a.late.light.webp', 'assets/img/a/v_a.late.webp', 'assets/img/a/v_a.light.webp', 'assets/img/a/v_a.webp', 'assets/img/a/v_b.webp',
      'assets/img/a/v_cctv.webp', 'assets/img/chat/m2.webp', 'assets/img/chat/xj.webp', 'assets/img/doc/d_note.webp', 'assets/img/js/js_mirror.webp',
      'assets/video/i_box.mp4', 'assets/video/j_scare.mp4', 'assets/video/l_a.mp4', 'assets/video/l_a_pp.mp4', 'assets/video/s_figure.mp4',
      'assets/video/t_ab.mp4', 'assets/video/t_ab_slow.mp4', 'assets/video/t_ba.mp4',
    ])
  })

  it('assigns roles with context', () => {
    expect(byPath.get('assets/img/a/v_a.webp')!.primary).toMatchObject({ role: 'still', view: { id: 'V_A' }, file: 'content/locations/a.json' })
    expect(byPath.get('assets/img/a/v_a.late.webp')!.primary).toMatchObject({ role: 'variant', variant: { id: 'var_late' } })
    expect(byPath.get('assets/img/a/v_a.late.light.webp')!.primary).toMatchObject({ role: 'lightOnly', variant: { id: 'var_late' } })
    expect(byPath.get('assets/img/a/v_a.dark.webp')!.primary.role).toBe('dark')
    expect(byPath.get('assets/img/a/v_a.amb.png')!.primary.role).toBe('ambientMask')
    expect(byPath.get('assets/depth/v_a.late.png')!.primary).toMatchObject({ role: 'depth', variant: { id: 'var_late' } })
    expect(byPath.get('assets/img/a/feed_1.webp')!.primary).toMatchObject({ role: 'feed', feed: { id: 'F1' } })
    expect(byPath.get('assets/img/doc/d_note.webp')!.primary).toMatchObject({ role: 'docImage', docId: 'D_NOTE' })
    expect(byPath.get('assets/img/chat/xj.webp')!.primary).toMatchObject({ role: 'avatar', member: { id: 'xj' } })
    expect(byPath.get('assets/img/chat/m2.webp')!.primary).toMatchObject({ role: 'chatImage', messageId: 'M2' })
    expect(byPath.get('assets/img/js/js_mirror.webp')!.primary).toMatchObject({ role: 'jumpscare', jumpScareId: 'js_mirror', file: 'content/game.json' })
    expect(byPath.get('assets/video/t_ba.mp4')!.primary).toMatchObject({ role: 'clip', clip: { id: 'T_BA' } })
    expect(byPath.get('assets/audio/sfx_creak_02.m4a')!.primary).toMatchObject({ role: 'sound', soundFileIndex: 1 })
    expect(byPath.get('assets/audio/vo/vo_pa.m4a')!.primary).toMatchObject({ role: 'voice', voice: { id: 'VO_PA' } })
  })

  it('maps roles to categories', () => {
    expect(categoryOf('still')).toBe('image')
    expect(categoryOf('depth')).toBe('depth')
    expect(categoryOf('ambientMask')).toBe('mask')
    expect(categoryOf('clip')).toBe('video')
    expect(categoryOf('voice')).toBe('audio')
  })

  it('groups shared paths and keeps the most specific usage as primary', () => {
    const b = fixtureBundle()
    b.locations[0]!.views[1]!.feeds = [{ id: 'F2', name: '监控', view: 'V_A', still: 'assets/img/a/v_a.webp' }]
    const g = groupAssetRefs(collectAssetRefs(b)).find(x => x.path === 'assets/img/a/v_a.webp')!
    expect(g.refs.map(r => r.role).sort()).toEqual(['feed', 'still'])
    expect(g.primary.role).toBe('still')
  })

  it('finds jump-scare images nested in exits, choices, if/else and fallbacks', () => {
    const b = fixtureBundle()
    const scare = (image: string): Action => ({ do: 'jumpScare', id: image, image: `assets/img/js/${image}.webp`, sound: 'sfx_hit', fallback: [] })
    b.locations[0]!.views[0]!.exits![0]!.locked = [{ do: 'if', when: true, then: [scare('in_then')], else: [scare('in_else')] }]
    b.triggers.push({ id: 't_x', on: 'start', actions: [{ do: 'trace', text: '许静', actions: [{ do: 'choice', options: [{ label: '是', actions: [scare('in_choice')] }], onTimeout: [scare('in_timeout')] }] }] })
    b.game.sequences = { s: [{ do: 'jumpScare', id: 'outer', sound: 'sfx_hit', fallback: [scare('in_fallback')] }] }
    const paths = collectAssetRefs(b).filter(r => r.role === 'jumpscare').map(r => r.path)
    for (const n of ['in_then', 'in_else', 'in_choice', 'in_timeout', 'in_fallback']) expect(paths).toContain(`assets/img/js/${n}.webp`)
  })

  it('flags paths used with conflicting categories', () => {
    const b = fixtureBundle()
    b.clips[0]!.file = 'assets/img/a/v_a.webp'
    expect(conflictingCategories(groupAssetRefs(collectAssetRefs(b)))).toEqual([{ path: 'assets/img/a/v_a.webp', categories: ['image', 'video'] }])
  })

  it('survives incomplete content', () => {
    const partial = { game: { hands: [], strings: {} }, locations: [{ id: 'L', views: [{ id: 'V' }] }], clips: [], sounds: [{ id: 's' }], voice: [], triggers: [{ id: 't', actions: [{ do: 'jumpScare' }] }], docs: [{ id: 'd' }], chat: { threads: [{ id: 'g' }], messages: [] }, notes: [] }
    expect(() => collectAssetRefs(partial as unknown as ContentBundle)).not.toThrow()
  })
})

describe('resolveShotStill', () => {
  const { bundle } = fixture()
  it('resolves view ids and variant ids to stills', () => {
    expect(resolveShotStill(bundle, 'V_B')).toBe('assets/img/a/v_b.webp')
    expect(resolveShotStill(bundle, 'var_late')).toBe('assets/img/a/v_a.late.webp')
    expect(resolveShotStill(bundle, 'var_pp')).toBe('assets/img/a/v_a.webp')
    expect(resolveShotStill(bundle, 'NOPE')).toBeNull()
  })
})

describe('walkActions', () => {
  it('visits nested actions with readable paths', () => {
    const seen: string[] = []
    walkActions([{ do: 'if', when: true, then: [{ do: 'wait', sec: 1 }], else: [{ do: 'save' }] }], (a, w) => seen.push(`${a.do}@${w}`))
    expect(seen).toEqual(['if@#1 if', 'wait@#1 if › then › #1 wait', 'save@#1 if › else › #1 save'])
  })
  it('covers triggers, sequences, exits, hotspots and variants', () => {
    const { bundle, sources } = fixture()
    const kinds = new Set(allActions(bundle, sources).map(v => v.action.do))
    for (const k of ['subtitle', 'note', 'chat', 'choice', 'run', 'jumpScare', 'say', 'sound', 'goto']) expect(kinds).toContain(k)
  })
})
