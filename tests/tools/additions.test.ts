/** C21 lint, C22 derived-clip filters, C23 image targets and crops (pure parts). */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { imageTarget } from '../../scripts/lib/build-media'
import { checkCrop, cropBox, cropList, cropPaths, parseAspect } from '../../scripts/lib/crops'
import { deriveSource } from '../../scripts/lib/clips'
import { collectVisibleStrings, lintLatin } from '../../scripts/lib/lint'
import { allActions } from '../../scripts/lib/walk'
import { derivedFilter, renderDerived } from '../../scripts/lib/ph-video'
import { fixture, fixtureBundle } from './helpers'

describe('lint: new visible strings (C21)', () => {
  it('flags Latin letters in a reply label, card text and an ending line; collects the other new strings', () => {
    const b = fixtureBundle()
    b.chat.messages[0]!.replies = [{ label: 'OK', actions: [{ do: 'card', text: '零点', sub: 'Sub' }] }]
    b.triggers.push({ id: 't_card', on: 'start', actions: [{ do: 'card', text: 'One AM' }, { do: 'phone', ring: true, caller: '孙婷' }] })
    b.game.endings = { counted: { heading: '应到六人', lines: [{ text: 'The end', hand: 'print' }, '现在记下了。'] } }
    b.game.noteSections = [{ id: 'rules', title: '守则' }]
    b.chat.threads[0]!.variants = [{ when: true, name: '班群' }]
    b.chat.threads[0]!.members[0]!.card = ['加入时间']
    b.chat.threads[0]!.members[0]!.variants = [{ when: true, name: '周□', card: ['注销'] }]
    b.voice[0]!.label = '广播'
    b.sounds[0]!.caption = '〔咔哒〕'
    const latin = lintLatin(b).map(i => i.message)
    expect(latin.some(m => m.includes('"OK"'))).toBe(true)
    expect(latin.some(m => m.includes('"Sub"'))).toBe(true)
    expect(latin.some(m => m.includes('"One"') && m.includes('"AM"'))).toBe(true)
    expect(latin.some(m => m.includes('"The"') && m.includes('"end"'))).toBe(true)
    const texts = collectVisibleStrings(b).map(s => s.text)
    for (const t of ['孙婷', '应到六人', '现在记下了。', '守则', '班群', '加入时间', '周□', '注销', '广播', '〔咔哒〕', '零点']) expect(texts).toContain(t)
  })
  it('walks choice reprompts and chat reply actions', () => {
    const b = fixtureBundle()
    b.chat.messages[0]!.replies = [{ label: '在', actions: [{ do: 'notify', text: '回了' }] }]
    b.triggers.push({ id: 't_rp', on: 'start', actions: [{ do: 'choice', options: [{ label: '答到', actions: [] }], reprompt: { every: 8, actions: [{ do: 'say', line: 'VO_PA' }] } }] })
    const where = allActions(b, fixture().sources).map(v => v.where)
    expect(where).toContain('chat message M1 › reply 1 › #1 notify')
    expect(where).toContain('trigger t_rp › #1 choice › reprompt › #1 say')
  })
})

describe('derived clips: grade / trim (C22)', () => {
  it('gradeOf is an identity op', () => {
    expect(deriveSource({ id: 'G', kind: 'transition', file: 'g.mp4', duration: 2, derive: { gradeOf: 'T' } })).toEqual({ op: 'grade', source: 'T' })
  })
  it('builds the prefix trim, op and grade suffix', () => {
    const f = derivedFilter({ op: 'grade', srcFrames: 72, duration: 2.4, grade: { exposure: -2.4, saturation: 0.35, tint: [0.85, 0.95, 1.15], fadeIn: 0.2, fadeOut: 0.6 } })
    expect(f.graph).toBe('[0:v]setpts=N/(30*TB)[d];[d]exposure=exposure=-2.4,eq=saturation=0.35,colorchannelmixer=rr=0.85:gg=0.95:bb=1.15,fade=t=in:st=0:d=0.2,fade=t=out:st=1.8:d=0.6,format=yuv420p,setsar=1[v]')
    expect(f.frames).toBe(72)
  })
  it('trims before the op and fits to the duration last (fade times scaled into the pre-fit timeline)', () => {
    const f = derivedFilter({ op: 'retime', srcFrames: 90, duration: 3.2, trim: [0, 1.6], grade: { fadeOut: 0.8 } })
    // 1.6 s = 48 frames, fitted to 96: fade-out 2.4–3.2 s after the fit = 1.2–1.6 s before it
    expect(f.graph).toBe('[0:v]trim=start=0:end=1.6,setpts=PTS-STARTPTS,setpts=N/(30*TB)[d];[d]fade=t=out:st=1.2:d=0.4,setpts=PTS*2.000000,minterpolate=fps=30:mi_mode=blend,tpad=stop_mode=clone:stop_duration=0.5,format=yuv420p,setsar=1[v]')
    expect(f.frames).toBe(96)
    const r = derivedFilter({ op: 'reverse', srcFrames: 60, duration: 1, trim: [0.5, 1.5] })
    expect(r.graph).toBe('[0:v]trim=start=0.5:end=1.5,setpts=PTS-STARTPTS,reverse,setpts=PTS-STARTPTS[d];[d]format=yuv420p,setsar=1[v]')
    expect(r.frames).toBe(30)
  })
  it('falls back to eq=brightness without the exposure filter; identity grades add nothing', () => {
    expect(derivedFilter({ op: 'grade', srcFrames: 30, duration: 1, grade: { exposure: -1 }, exposure: false }).graph).toContain('eq=brightness=-0.25,')
    expect(derivedFilter({ op: 'grade', srcFrames: 30, duration: 1, grade: { exposure: 0, saturation: 1, tint: [1, 1, 1] } }).graph).toBe('[0:v]setpts=N/(30*TB)[d];[d]format=yuv420p,setsar=1[v]')
  })
  it('gives trimmed derived loops a tail → head seam blend, and interpolates slow-downs (polish round 1)', () => {
    // L_WR_TAPRUN_LOOP: 120 source frames, trim [1, 4] = 90 frames, seam K = 8 → 83 frames, fitted to 90
    const t = derivedFilter({ op: 'retime', srcFrames: 120, duration: 3, trim: [1, 4], loop: true })
    expect(t.graph).toContain('blend=all_expr=')
    expect(t.graph).toContain('trim=start_frame=82:end_frame=90')
    expect(t.graph).toContain('concat=n=3')
    expect(t.frames).toBe(90)
    // a retimed loop gets the seam blend too; a 1.5× slow-down interpolates instead of repeating frames
    const slow = derivedFilter({ op: 'retime', srcFrames: 120, duration: 6, loop: true })
    expect(slow.graph).toContain('blend=all_expr')
    expect(slow.graph).toContain('minterpolate=fps=30:mi_mode=blend')
    expect(slow.frames).toBe(180)
    // a graded copy of a loop keeps the source's own seam, and a non-loop retime never blends
    expect(derivedFilter({ op: 'grade', srcFrames: 120, duration: 4, loop: true }).graph).not.toContain('blend=all_expr')
    expect(derivedFilter({ op: 'retime', srcFrames: 120, duration: 6 }).graph).not.toContain('blend=all_expr')
    // speed-ups keep the plain fps filter
    expect(derivedFilter({ op: 'retime', srcFrames: 84, duration: 2.2 }).graph).toContain(',fps=30,')
  })
  it('keeps the existing reverse / ping-pong / retime graphs', () => {
    expect(derivedFilter({ op: 'pingpong', srcFrames: 60, duration: 3.967 }).frames).toBe(119)
    expect(derivedFilter({ op: 'retime', srcFrames: 45, duration: 2.5 }).graph).toBe('[0:v]setpts=N/(30*TB)[d];[d]setpts=PTS*1.666667,minterpolate=fps=30:mi_mode=blend,tpad=stop_mode=clone:stop_duration=0.5,format=yuv420p,setsar=1[v]')
  })
})

describe('image targets (C23)', () => {
  it('light-only images keep their alpha; feed stills are 1024×768', () => {
    expect(imageTarget('lightOnly')).toMatchObject({ w: 2048, h: 1536, alpha: true })
    expect(imageTarget('still').alpha).toBe(false)
    expect(imageTarget('feed')).toMatchObject({ w: 1024, h: 768, alpha: false })
  })
})

describe('crops (C23)', () => {
  it('accepts a list or { crops }', () => {
    expect(cropList([1])).toEqual([1])
    expect(cropList({ crops: [2] })).toEqual([2])
    expect(cropList({})).toBeNull()
  })
  it('requires a 4:3 pixel rect unless an aspect is given; warns about upscaling', () => {
    expect(checkCrop({ id: 'C_BOARD', from: 'V_C_WEST', rect: [0.1, 0.2, 0.6, 0.7] })).toEqual({ errors: [], warnings: [] })
    expect(checkCrop({ id: 'C_X', from: 'V', rect: [0.1, 0.2, 0.6, 0.6] }).errors[0]).toContain('not 4:3 in pixels')
    expect(checkCrop({ id: 'C_X', from: 'V', rect: [0.1, 0.2, 0.6, 0.6], aspect: '4:3' }).errors).toEqual([])
    expect(checkCrop({ id: 'C_X', from: 'V', rect: [0.1, 0.1, 0.4, 0.4] }).warnings[0]).toContain('upscaled')
    expect(checkCrop({ id: 'C_X', from: 'V', rect: [0.1, 0.1, 0.3, 0.3] }).warnings[0]).toContain('2× zoom')
    expect(checkCrop({ id: 'C_X', from: 'V', rect: [0.5, 0.2, 0.4, 0.7] }).errors[0]).toContain('not inside the frame')
    expect(checkCrop({ from: 'V', rect: [0, 0, 1, 1], dir: 'nope', overlay: '' }).errors).toEqual(['missing "id"', '"dir" must be "img" or "depth" (got "nope")', '"overlay" must be a texture id'])
    expect(parseAspect('16:9')).toBeCloseTo(16 / 9)
    expect(parseAspect('x')).toBeNaN()
  })
  it('computes pixel boxes, fitting an aspect about the centre', () => {
    expect(cropBox([0.1, 0.2, 0.6, 0.7], 4800, 3600)).toEqual({ left: 480, top: 720, width: 2400, height: 1800, offBy: 0 })
    const b = cropBox([0.1, 0.2, 0.6, 0.6], 4800, 3600, 4 / 3)
    expect([b.width, b.height, b.left, b.top]).toEqual([2400, 1800, 480, 540])
    expect(b.offBy).toBeGreaterThan(0.01)
  })
  it('reads raw / built sources and writes into the raw tree', () => {
    const p = cropPaths('/r', { id: 'C_LYING', from: 'V_302_WINDOW', rect: [0, 0, 1, 1], dir: 'depth', overlay: 'TX_CURTAIN' })
    expect(p).toEqual({
      raw: '/r/assets/src/assets/depth/v_302_window.png',
      built: ['/r/public/assets/depth/v_302_window.webp', '/r/public/assets/depth/v_302_window.png'],
      out: '/r/assets/src/assets/depth/c_lying.png',
      overlay: '/r/assets/src/assets/img/tx_curtain.png',
    })
  })
})

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0
describe.skipIf(!hasFfmpeg)('derived clips render with ffmpeg (C22)', () => {
  it('graded + trimmed + reversed clips come out at the clip duration, darker than the source', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dorm7-derive-'))
    try {
      const src = join(dir, 'src.mp4')
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src])
      const frames = (f: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim())
      const luma = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'select=eq(n\\,15),scale=1:1,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-'])[0]!
      const graded = join(dir, 'g.mp4')
      await renderDerived({ op: 'grade', src, out: graded, duration: 1.2, trim: [0.2, 1.4], grade: { exposure: -2, saturation: 0.3, tint: [0.9, 1, 1.1], fadeIn: 0.1, fadeOut: 0.3 } })
      expect(frames(graded)).toBe(36)
      expect(luma(graded)).toBeLessThan(luma(src))
      const rev = join(dir, 'r.mp4')
      await renderDerived({ op: 'reverse', src, out: rev, duration: 2, trim: [0, 1], grade: { fadeOut: 0.5 } })
      expect(frames(rev)).toBe(60)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 120000)
})
