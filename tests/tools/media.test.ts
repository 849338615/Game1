import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { rawIsRegionCrop, videoGraph, parseLoudnorm, loudnessTarget, imageTarget, SEAM_FRAMES, IMAGE_CROP_POSITION } from '../../scripts/lib/build-media'
import { frameToRaw, isCloth, retouchFor } from '../../scripts/lib/retouch'
import { cmapCodepoints, isFontFile, isSfnt } from '../../scripts/lib/cmap'
import { areaCenter, clipContexts, deriveOrder, deriveSource } from '../../scripts/lib/clips'
import { cropFilter, isRegion, parseSsim, regionSize } from '../../scripts/lib/ffmpeg'
import { contentCharset, fontSourceFor } from '../../scripts/lib/fonts'
import { crossCheckList, idFromCell, parseListTables } from '../../scripts/lib/lists'
import { assetStatus, isPlaceholder, type PlaceholderManifest } from '../../scripts/lib/manifest'
import { isMono, positionalSoundIds, audioPlanFor } from '../../scripts/lib/ph-audio'
import { asciiOnly, depthPixels, frameSvg, imageSpecFor, paletteFor } from '../../scripts/lib/ph-images'
import { collectAssetRefs, groupAssetRefs } from '../../scripts/lib/refs'
import { SR, bed, bedKindFor, countCjk, oneShot, seamless, shotKindFor, voice, voiceDuration } from '../../scripts/lib/synth'
import type { Clip } from '../../src/content/schema'
import { fixture } from './helpers'

describe('synth', () => {
  it('makes noise loops seamless at the wrap point', () => {
    const s = bed('amb_test', 'amb', 4, true)
    expect(s.channels).toHaveLength(2)
    for (const c of s.channels) {
      expect(c.length).toBe(4 * SR)
      // the jump across the loop point is no larger than typical neighbouring-sample steps
      let maxStep = 0
      for (let i = 1; i < c.length; i++) maxStep = Math.max(maxStep, Math.abs(c[i]! - c[i - 1]!))
      expect(Math.abs(c[0]! - c[c.length - 1]!)).toBeLessThanOrEqual(maxStep + 1e-6)
      expect(Math.max(...c.slice(0, 1000).map(Math.abs))).toBeLessThanOrEqual(1)
    }
  })
  it('seamless() crossfades the tail into the head', () => {
    const buf = new Float32Array(12).map((_, i) => i)
    const out = seamless(buf, 10, 2)
    expect(out.length).toBe(10)
    expect(out[0]).toBeCloseTo(10) // starts as the tail (sample 10) so sample 9 flows into it
    expect(out[5]).toBe(5)
  })
  it('picks bed flavours and one-shot kinds from ids', () => {
    expect(bedKindFor('tube_buzz', 'amb')).toBe('hum')
    expect(bedKindFor('radiator_tick', 'amb')).toBe('radiator')
    expect(bedKindFor('heartbeat', 'sfx')).toBe('heartbeat')
    expect(bedKindFor('breath_roommate_1', 'amb')).toBe('breath')
    expect(bedKindFor('exercise', 'music')).toBe('music')
    expect(bedKindFor('amb_room_night', 'amb')).toBe('noise')
    expect(shotKindFor('step_tile', 'sfx')).toBe('thud')
    expect(shotKindFor('ui_phone', 'ui')).toBe('blip')
    expect(shotKindFor('sfx_door_creak', 'sfx')).toBe('creak')
  })
  it('keeps one-shots within 0.2–1.2 s, deterministic per key', () => {
    for (const id of ['sfx_a', 'sfx_door_creak', 'step_tile', 'ui_x', 'pa_crackle']) {
      const a = oneShot(id, id + ':0', 'sfx')
      const len = a.channels[0]!.length / SR
      expect(len).toBeGreaterThanOrEqual(0.2)
      expect(len).toBeLessThanOrEqual(1.2)
      expect(a.channels).toHaveLength(1)
      expect(oneShot(id, id + ':0', 'sfx').channels[0]).toEqual(a.channels[0])
    }
  })
  it('sizes voice lines by Chinese characters', () => {
    expect(countCjk('三零二，点名。')).toBe(5)
    expect(voiceDuration('嗯。')).toBe(1)
    expect(voiceDuration('一二三四五六七八九十')).toBeCloseTo(2.45)
    expect(voiceDuration('嗯', 3.2)).toBe(3.2)
    expect(voice('VO', '宿管', '三零二，点名。', 'pa').channels[0]!.length).toBe(Math.round(voiceDuration('三零二，点名。') * SR))
  })
})

describe('placeholder images', () => {
  it('keeps text ASCII and XML-safe', () => {
    expect(asciiOnly("from 周宁's desk")).toBe("from *'s desk")
    const svg = frameSvg({ width: 400, height: 300, palette: paletteFor('still', 'x'), title: 'A<B>&"', lines: ['宿舍'] })
    expect(svg).toContain('A&lt;B&gt;&amp;&quot;')
    expect(/[^\x00-\x7f]/.test(svg)).toBe(false)
  })
  it('depth maps are near at the bottom and far at the centre', () => {
    const w = 64, h = 48
    const d = depthPixels(w, h)
    expect(d[(h - 1) * w + w / 2]!).toBeGreaterThan(d[Math.round(h * 0.45) * w + w / 2]! + 100)
  })
  it('chooses specs per role (variant tag, light marker, close-up hue)', () => {
    const groups = groupAssetRefs(collectAssetRefs(fixture().bundle))
    const spec = (p: string) => imageSpecFor(groups.find(g => g.path === p)!.primary)
    const variant = spec('assets/img/a/v_a.late.webp')
    expect(variant.kind === 'frame' && variant.spec.tag?.text).toBe('VARIANT var_late')
    const light = spec('assets/img/a/v_a.light.webp')
    expect(light.kind === 'frame' && light.spec.tag?.text).toBe('LIGHT')
    const close = spec('assets/img/a/c_box.webp')
    const scene = spec('assets/img/a/v_a.webp')
    expect(close.kind === 'frame' && scene.kind === 'frame' && close.spec.palette.top !== scene.spec.palette.top).toBe(true)
    expect(spec('assets/depth/v_a.png').kind).toBe('depth')
    expect(spec('assets/img/a/v_a.amb.png').kind).toBe('mask')
    // the variant hides h_box, so its outline is not drawn
    expect(variant.kind === 'frame' && variant.spec.areas!.some(a => a.label.startsWith('h_box'))).toBe(false)
  })
})

describe('audio plans', () => {
  const { bundle } = fixture()
  const positional = positionalSoundIds(bundle)
  it('knows which sounds are placed', () => {
    expect(positional.has('tube_buzz')).toBe(true) // placed with `at`
    expect(positional.has('sfx_creak')).toBe(true) // one-shot pool / cue
    expect(positional.has('amb_corridor')).toBe(false)
  })
  it('mono when positional, stereo for unplaced beds', () => {
    const s = (id: string) => bundle.sounds.find(x => x.id === id)!
    expect(isMono(s('amb_corridor'), positional)).toBe(false)
    expect(isMono(s('tube_buzz'), positional)).toBe(true)
    expect(isMono(s('sfx_hit'), positional)).toBe(true)
    const groups = groupAssetRefs(collectAssetRefs(bundle))
    const plan = (p: string) => audioPlanFor(groups.find(g => g.path === p)!.primary, positional)!
    expect(plan('assets/audio/amb_corridor.m4a')).toMatchObject({ kind: 'bed:noise', seconds: 20, channels: 2 })
    expect(plan('assets/audio/music_exercise.m4a')).toMatchObject({ kind: 'bed:music', seconds: 30 })
    expect(plan('assets/audio/sfx_hit.m4a')).toMatchObject({ kind: 'oneshot', channels: 1 })
    expect(plan('assets/audio/vo/vo_pa.m4a')).toMatchObject({ kind: 'voice:pa', channels: 1 })
  })
})

describe('clips', () => {
  const { bundle } = fixture()
  const ctx = clipContexts(bundle)
  it('resolves first/last stills and the push focus', () => {
    expect(ctx.get('T_AB')).toMatchObject({ fromStill: 'assets/img/a/v_a.webp', toStill: 'assets/img/a/v_b.webp', focus: [0.5, 0.55] })
    expect(ctx.get('I_BOX')).toMatchObject({ fromStill: 'assets/img/a/v_a.webp', toStill: 'assets/img/a/c_box.webp' })
    expect(ctx.get('I_BOX')!.focus[0]).toBeCloseTo(0.125)
    expect(ctx.get('L_A')).toMatchObject({ baseStill: 'assets/img/a/v_a.webp', region: [0.25, 0.1, 0.75, 0.6] })
    expect(ctx.get('S_FIGURE')).toMatchObject({ baseStill: 'assets/img/a/v_b.webp', region: [0.6, 0.2, 0.9, 0.8] })
  })
  it('derived clips inherit from their source (reverse swaps ends)', () => {
    const b = structuredClone(bundle)
    const tba = b.clips.find(c => c.id === 'T_BA')!
    delete tba.from
    delete tba.to
    b.locations[0]!.views[1]!.exits = []
    const c = clipContexts(b).get('T_BA')!
    expect(c.fromStill).toBe('assets/img/a/v_b.webp')
    expect(c.toStill).toBe('assets/img/a/v_a.webp')
  })
  it('orders sources before derived clips and reports cycles', () => {
    const order = deriveOrder(bundle.clips).order.map(c => c.id)
    expect(order.indexOf('T_AB')).toBeLessThan(order.indexOf('T_BA'))
    expect(order.indexOf('L_A')).toBeLessThan(order.indexOf('L_A_PP'))
    const cyc: Clip[] = [
      { id: 'a', kind: 'loop', file: 'a.mp4', duration: 1, derive: { reverseOf: 'b' } },
      { id: 'b', kind: 'loop', file: 'b.mp4', duration: 1, derive: { reverseOf: 'a' } },
    ]
    expect(deriveOrder(cyc).cycles.length).toBeGreaterThan(0)
    expect(deriveSource(cyc[0]!)).toEqual({ op: 'reverse', source: 'b' })
  })
  it('computes area centres for rects and polygons', () => {
    expect(areaCenter([0, 0, 0.5, 1])).toEqual([0.25, 0.5])
    expect(areaCenter([[0, 0], [1, 0], [1, 1], [0, 1]])).toEqual([0.5, 0.5])
    expect(areaCenter(undefined)).toBeNull()
  })
})

describe('video graph', () => {
  it('renders exact frame counts, with N + K − 1 frames before the loop seam blend', () => {
    const g = videoGraph({ rawW: 1920, rawH: 1080, rawDuration: 5, duration: 4, region: null, loop: true })
    expect(g.frames).toBe(120)
    expect(g.graph).toContain(`trim=end_frame=${120 + SEAM_FRAMES - 1}`)
    expect(g.graph).toContain('blend=')
    expect(g.graph).toContain('concat=n=3')
    expect(g.factor).toBeCloseTo((120 + SEAM_FRAMES - 1) / 30 / 5)
    const t = videoGraph({ rawW: 1440, rawH: 1080, rawDuration: 2.4, duration: 2.4, region: null, loop: false })
    expect(t.frames).toBe(72)
    expect(t.graph).not.toContain('blend')
    expect(t.factor).toBeCloseTo(1)
  })
  it('crops full frames to the region, or scales region-only raws', () => {
    const region: [number, number, number, number] = [0.3, 0.05, 0.75, 0.6]
    const full = videoGraph({ rawW: 1024, rawH: 768, rawDuration: 4, duration: 4, region, loop: false })
    expect(full.size).toEqual({ w: 648, h: 594 })
    expect(full.graph).toContain('crop=648:594:432:54')
    expect(rawIsRegionCrop(648, 594, region)).toBe(true)
    expect(rawIsRegionCrop(1440, 1080, region)).toBe(false)
  })
  it('trusts the manifest for 4:3 region crops (bed 6 net: region [0.06,0.06,0.54,0.5421], raw 1112×834)', () => {
    const net: [number, number, number, number] = [0.06, 0.06, 0.54, 0.5421]
    expect(rawIsRegionCrop(1112, 834, net)).toBe(false) // the aspect guess cannot tell a 4:3 crop from a full frame
    expect(rawIsRegionCrop(1112, 834, net, true)).toBe(true)
    expect(rawIsRegionCrop(1668, 1244, [0.3, 0.05, 0.75, 0.6], true)).toBe(false) // aspect does not match the region
    const g = videoGraph({ rawW: 1112, rawH: 834, rawDuration: 4, duration: 4, region: net, loop: true, rawCrop: true })
    expect(g.size).toEqual({ w: 692, h: 520 })
    expect(g.graph).toContain('scale=692:520:force_original_aspect_ratio=increase')
    expect(g.graph).not.toContain('scale=1440:1080')
    const twice = videoGraph({ rawW: 1112, rawH: 834, rawDuration: 4, duration: 4, region: net, loop: true })
    expect(twice.graph).toContain('scale=1440:1080')
  })
  it('region helpers', () => {
    expect(isRegion([0, 0, 1, 1])).toBe(false)
    expect(isRegion([0.1, 0.1, 0.5, 0.5])).toBe(true)
    expect(isRegion([0.5, 0.1, 0.4, 0.5])).toBe(false)
    expect(regionSize([0.25, 0.1, 0.75, 0.6])).toEqual({ w: 720, h: 540 })
    expect(regionSize(undefined)).toEqual({ w: 1440, h: 1080 })
    expect(cropFilter([0.25, 0.1, 0.75, 0.6])).toContain("x='iw*0.25000'")
  })
  it('parses ffmpeg measurements', () => {
    expect(parseSsim('[Parsed_ssim_4 @ 0x1] SSIM Y:0.9 (10) U:0.9 V:0.9 All:0.912345 (10.5)')).toBeCloseTo(0.912345)
    expect(parseSsim('nothing')).toBeNull()
    const ln = parseLoudnorm('junk\n{\n "input_i" : "-27.61",\n "input_tp" : "-4.47",\n "input_lra" : "18.06",\n "input_thresh" : "-39.20",\n "output_i" : "-16.58",\n "target_offset" : "0.58"\n}\n')
    expect(ln?.input_i).toBe('-27.61')
    expect(parseLoudnorm('{ "input_i" : "-inf", "input_tp" : "-inf" }')).toBeNull()
  })
  it('loudness and image targets', () => {
    expect(loudnessTarget('amb', false)).toBe(-23)
    expect(loudnessTarget('sfx', false)).toBe(-18)
    expect(loudnessTarget('amb', true)).toBe(-16)
    expect(imageTarget('still')).toMatchObject({ w: 2048, h: 1536, fit: 'cover' })
    expect(imageTarget('depth')).toMatchObject({ w: 1024, h: 768, grey: true })
    expect(IMAGE_CROP_POSITION).toBe('centre')
  })
  it('retouch: frame fractions map through the centre cover crop; the cloth classifier keeps strokes and wall out', () => {
    const toRaw = frameToRaw(4800, 3584, 2048, 1536)
    const [x0, y0] = toRaw([0, 0])
    const [x1, y1] = toRaw([1, 1])
    expect(x0).toBeCloseTo(10.67, 1) // (4800 × 0.4286 − 2048) / 2 / 0.4286
    expect(y0).toBeCloseTo(0, 5)
    expect(x1).toBeCloseTo(4789.33, 1)
    expect(y1).toBeCloseTo(3584, 3)
    expect(isCloth(105, 36, 41)).toBe(true) // lit banner cloth
    expect(isCloth(30, 6, 8)).toBe(true) // the same cloth in shadow
    expect(isCloth(133, 113, 113)).toBe(false) // a pale painted stroke
    expect(isCloth(153, 150, 155)).toBe(false) // the wall
    expect(retouchFor('assets/img/var_4f_west.webp')?.[0]?.op).toBe('clothFill')
    expect(retouchFor('assets/img/v_302_door.webp')?.map(r => r.op)).toEqual(['strokeFill', 'strokeFill']) // the hanging cable
    expect(retouchFor('assets/img/v_302_left.webp')).toBeUndefined()
  })
})

describe('asset lists', () => {
  const md = [
    '# Shot list', '', '| ID | File | Prompt |', '|---|---|---|',
    '| `V_A` | `assets/img/a/v_a.webp` | corridor |',
    '| **V_B** | assets/img/a/v_b.webp | end |',
    '| V_GHOST | assets/img/x/ghost.webp | not in content |', '',
    '## Totals', '', '| Type | Count |', '|---|---:|', '| Stills | 3 |', '',
    '| # | Filename |', '|---|---|', '| 1 | assets/img/a/c_box.webp |',
  ].join('\n')
  it('parses id and file columns and skips tables without them', () => {
    const e = parseListTables(md)
    expect(e.map(x => x.id)).toEqual(['V_A', 'V_B', 'V_GHOST', 'assets/img/a/c_box.webp'])
    expect(e[0]!.files).toEqual(['assets/img/a/v_a.webp'])
    expect(idFromCell('**V_302_BED** (dark)')).toBe('V_302_BED')
    expect(idFromCell('12')).toBeNull()
  })
  it('cross-checks both directions by id, path or basename', () => {
    const items = [
      { id: 'V_A', paths: ['assets/img/a/v_a.webp'], kind: 'view' },
      { id: 'V_B', paths: ['assets/img/a/v_b.webp'], kind: 'view' },
      { id: 'C_BOX', paths: ['assets/img/a/c_box.webp'], kind: 'view' },
      { id: 'V_CCTV', paths: ['assets/img/a/v_cctv.webp'], kind: 'view' },
      { id: 'v_a', paths: ['assets/depth/v_a.png'], kind: 'depth', optional: true },
    ]
    const r = crossCheckList(parseListTables(md), items)
    expect(r.missingFromList.map(i => i.id)).toEqual(['V_CCTV'])
    expect(r.unknownInList.map(e => e.id)).toEqual(['V_GHOST'])
  })
})

describe('placeholder manifest', () => {
  const m: PlaceholderManifest = { version: 1, note: '', files: { 'a.webp': { kind: 'image', sig: 'x', generated: '', size: 10, mtime: 5 }, 'old.webp': { kind: 'image', sig: 'x', generated: '' } } }
  it('treats changed files as real', () => {
    expect(isPlaceholder(m, 'a.webp', { size: 10, mtimeMs: 5 })).toBe(true)
    expect(isPlaceholder(m, 'a.webp', { size: 11, mtimeMs: 5 })).toBe(false)
    expect(isPlaceholder(m, 'old.webp', { size: 1, mtimeMs: 1 })).toBe(true)
    expect(assetStatus(m, 'a.webp', null)).toBe('missing')
    expect(assetStatus(m, 'b.webp', { size: 1, mtimeMs: 1 })).toBe('real')
    expect(assetStatus(m, 'a.webp', { size: 10, mtimeMs: 5 })).toBe('placeholder')
  })
})

describe('fonts', () => {
  it('builds the character set without ASCII letters', () => {
    const cs = contentCharset([{ id: 'V_A', text: '宿舍守则：不要回头！', n: 3 }, ['许静']])
    for (const ch of '宿舍守则不要回头许静：！，。0123456789') expect(cs).toContain(ch)
    expect(/[A-Za-z]/.test(cs)).toBe(false)
    expect([...cs].length).toBe(new Set(cs).size)
  })
  it('knows the hand fonts', () => {
    for (const n of ['NotoSerifSC', 'LXGWWenKai', 'ZhiMangXing', 'LongCang', 'MaShanZheng', 'Ma Shan Zheng']) expect(fontSourceFor(n)).toBeDefined()
    expect(fontSourceFor('Comic Sans')).toBeUndefined()
  })
  const dejavu = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
  it.skipIf(!existsSync(dejavu))('reads cmap coverage from a TrueType font', () => {
    const buf = readFileSync(dejavu)
    expect(isSfnt(buf)).toBe(true)
    expect(isFontFile(buf)).toBe(true)
    const cps = cmapCodepoints(buf)
    expect(cps.has('A'.codePointAt(0)!)).toBe(true)
    expect(cps.has('宿'.codePointAt(0)!)).toBe(false)
    expect(isFontFile(Buffer.from('not a font at all'))).toBe(false)
  })
})
