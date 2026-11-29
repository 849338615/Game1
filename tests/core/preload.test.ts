/** C17: story media, View.preload and CCTV feed stills in the preload plan */
import { describe, expect, it } from 'vitest'
import { indexContent } from '../../src/core/graph'
import { planPreload } from '../../src/core/preload'
import { resolveView } from '../../src/core/resolve'
import { makeContent, view } from './fixture'

describe('planPreload: story media', () => {
  const content = makeContent({
    triggers: [
      { id: 'scare', on: 'enterView', target: 'V_A1', actions: [{ do: 'playClip', clip: 'S_GHOST' }, { do: 'run', seq: 'more' }] },
      { id: 'js', on: 'hotspot', target: 'h_dark', actions: [{ do: 'if', when: true, then: [{ do: 'jumpScare', id: 'JS1', image: 'assets/img/js/js1.webp', sound: 'door', fallback: [] }] }] },
      { id: 'far', on: 'enterView', target: 'V_B2', actions: [{ do: 'jumpScare', id: 'JS2', image: 'assets/img/js/js2.webp', sound: 'door', fallback: [] }] },
    ],
    sequences: { more: [{ do: 'goto', view: 'V_A2', clip: 'L_LOOP' }] },
  })
  content.voice.push({ id: 'D01', file: 'assets/audio/vo/d01.m4a', speaker: '某人', text: '……' })
  const v = content.locations[0]!.views[0]!
  v.preload = ['assets/img/c_glass_palms.webp', 'D01', 'rattle', 'I_BOX_R']
  // a CCTV monitor one hop away with its own feed stills and an overlay clip
  content.locations[0]!.views.push(view('C_MON2', { kind: 'cctv', feeds: [{ id: 'FA', name: '甲', view: 'V_A2', still: 'assets/img/feed_a.webp', overlayClip: { clip: 'S_GHOST' } }, { id: 'FB', name: '乙', view: 'V_A2', still: 'assets/img/feed_b.webp', when: false }] }))
  v.exits!.push({ id: 'x_mon2', to: 'C_MON2', area: [0.9, 0.9, 1, 1] })
  const index = indexContent(content)
  const resolve = (id: string) => {
    const e = index.views.get(id)
    return e ? resolveView(e.view, e.location, c => (typeof c === "boolean" ? c : true), index.clips) : null
  }
  const plan = planPreload(index, resolve('V_A1')!, resolve)

  it('indexes trigger media by target, following run sequences', () => {
    expect(index.storyMedia.get('V_A1')).toEqual({ clips: ['S_GHOST', 'L_LOOP'], images: [], sounds: [] })
    expect(index.storyMedia.get('h_dark')).toEqual({ clips: [], images: ['assets/img/js/js1.webp'], sounds: ['door'] })
  })
  it('includes the clip of an enterView playClip and a hotspot trigger’s jump-scare image', () => {
    expect(plan.preload).toContain('assets/video/s_ghost.mp4')
    expect(plan.preload).toContain('assets/video/l_loop.mp4')
    expect(plan.preload).toContain('assets/img/js/js1.webp')
    expect(plan.preload).not.toContain('assets/img/js/js2.webp')
  })
  it('includes View.preload images, clip ids, sound ids and voice ids', () => {
    expect(plan.preload).toContain('assets/img/c_glass_palms.webp')
    expect(plan.preload).toContain('assets/video/i_box_r.mp4')
    expect(plan.sounds).toEqual(expect.arrayContaining(['D01', 'rattle', 'door']))
  })
  it('includes the active feed stills and overlays of an adjacent CCTV view', () => {
    expect(plan.preload).toContain('assets/img/feed_a.webp')
    expect(plan.preload).not.toContain('assets/img/feed_b.webp')
  })
  it('lists exit clips before story media (video priority)', () => {
    expect(plan.preload.indexOf('assets/video/t_out.mp4')).toBeLessThan(plan.preload.indexOf('assets/video/s_ghost.mp4'))
  })
  it('lists View.preload clips before the automatic story media', () => {
    expect(plan.preload.indexOf('assets/video/i_box_r.mp4')).toBeLessThan(plan.preload.indexOf('assets/video/l_loop.mp4'))
  })
})
