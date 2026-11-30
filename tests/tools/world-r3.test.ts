import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { channelMeans, loopGains } from '../../scripts/lib/build-media'
import { checkCrop, cropPaths } from '../../scripts/lib/crops'
import { AUDIO_CUTS, AUDIO_PREROLLS, cutFilter, prerollGraph } from '../../scripts/lib/derived-audio'
import { COMPOSITE_BASE, RETOUCH, applyRetouch, compositeBaseFor } from '../../scripts/lib/retouch'

const ROOT = join(import.meta.dirname, '..', '..')

/** a flat RGB test image as a PNG buffer, with an optional painted rectangle */
async function png(w: number, h: number, rgb: [number, number, number], rect?: { x: number; y: number; w: number; h: number; rgb: [number, number, number] }) {
  const data = Buffer.alloc(w * h * 3)
  for (let i = 0; i < w * h; i++) data.set(rgb, i * 3)
  if (rect) for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) data.set(rect.rgb, (y * w + x) * 3)
  return sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
}
const pixel = async (buf: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const i = (y * info.width + x) * info.channels
  return [data[i]!, data[i + 1]!, data[i + 2]!]
}

describe('polish round 3 asset build (WORLD/ASSET)', () => {
  it('audio cuts: a span with fades; every source raw exists and every span is well formed', () => {
    expect(cutFilter({ src: 'x', start: 1.5, end: 2, fadeOut: 0.1 }, 8)).toBe('atrim=start=1.5:end=2.0000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.005,afade=t=out:st=0.4000:d=0.1')
    expect(cutFilter({ src: 'x', start: 2.8, fadeIn: 0.01 }, 6.99)).toBe('atrim=start=2.8:end=6.9900,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.01')
    expect(cutFilter({ src: 'x', start: 0, fadeIn: 0.001, filter: 'highpass=f=140' }, 14)).toBe('atrim=start=0:end=14.0000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.001,highpass=f=140')
    for (const [web, c] of Object.entries(AUDIO_CUTS)) {
      expect(existsSync(join(ROOT, c.src)), c.src).toBe(true)
      if (c.end !== undefined) expect(c.end, web).toBeGreaterThan(c.start)
    }
    // the engine plays step_<surface> for every surface the locations use
    for (const s of ['tile', 'stairs', 'wet', 'dust', 'snow', 'concrete']) expect(AUDIO_CUTS[`assets/audio/step_${s}.m4a`], s).toBeDefined()
  })

  it('pre-rolls: room tone ping-ponged under the placed spans, then the untouched take', () => {
    const g = prerollGraph({ src: 'x', length: 2, bed: [0.5, 1], events: [{ t: 0.25, span: [0, 0.5], gain: 0.7, speed: 0.95 }] })
    expect(g).toContain('[s1]atrim=start=0.5:end=1,asetpts=PTS-STARTPTS,asplit=2[bf][bb];[bb]areverse[br]')
    expect(g).toContain('[s0]atrim=start=0:end=0.5,asetpts=PTS-STARTPTS,asetrate=45600,aresample=48000,volume=0.7,adelay=250:all=1[e0]')
    expect(g).toContain('amix=inputs=2:normalize=0:duration=first,atrim=end=2')
    expect(g.endsWith('[pre][take]concat=n=2:v=0:a=1[out]')).toBe(true)
    for (const [web, p] of Object.entries(AUDIO_PREROLLS)) {
      expect(existsSync(join(ROOT, p.src)), web).toBe(true)
      for (const e of p.events) expect(e.t + (e.span[1] - e.span[0]) / (e.speed ?? 1), web).toBeLessThanOrEqual(p.length + 1e-9)
    }
  })

  it('loop brightness match: gains only when a channel is off by more than the tolerance, clamped', () => {
    expect(loopGains([100, 100, 100], [101, 100, 99.5])).toBeNull()
    expect(loopGains([100, 100, 100], [107, 107, 105])).toEqual([1.07, 1.07, 1.05])
    expect(loopGains([100, 100, 100], [200, 50, 100])).toEqual([1.25, 0.8, 1])
    const img = Buffer.alloc(20 * 20 * 3, 10)
    for (let y = 2; y < 18; y++) for (let x = 2; x < 18; x++) img.set([100, 50, 25], (y * 20 + x) * 3)
    expect(channelMeans(img, 20, 20, 2)).toEqual([100, 50, 25])
  })

  it('composite stills: every one has its base raw and retouch ops whose sources exist', () => {
    for (const [web, base] of Object.entries(COMPOSITE_BASE)) {
      expect(existsSync(join(ROOT, base)), base).toBe(true)
      expect(RETOUCH[web]?.length, web).toBeGreaterThan(0)
      for (const r of RETOUCH[web]!) if ('src' in r && r.src) expect(existsSync(join(ROOT, r.src)), r.src).toBe(true)
    }
    expect(compositeBaseFor('/assets/img/var_302_door_slip6_nopink.webp')).toBe('assets/src/assets/img/var_302_door_slipdoor.png')
    expect(compositeBaseFor('assets/img/v_302_door.webp')).toBeUndefined()
  })

  it('pasteFrom with an offset clones the same image one step along', async () => {
    const W = 200, H = 150
    const dir = join(ROOT, 'tests', 'tools', 'fixtures')
    const src = await png(W, H, [50, 50, 50], { x: 150, y: 0, w: 50, h: 150, rgb: [200, 10, 10] })
    const file = join(dir, '.r3-offset.png')
    await sharp(src).toFile(file)
    try {
      // the patch at x 0.25–0.5 reads x 0.75–1.0 (the red band)
      const out = await applyRetouch(src, [{ op: 'pasteFrom', src: file, feather: 0, offset: [0.5, 0], poly: [[0.25, 0.2], [0.5, 0.2], [0.5, 0.8], [0.25, 0.8]] }], W, H)
      expect(await pixel(out, 75, 75)).toEqual([200, 10, 10])
      expect(await pixel(out, 20, 75)).toEqual([50, 50, 50])
    } finally {
      await import('node:fs').then(fs => fs.rmSync(file, { force: true }))
    }
  })

  it('relightFrom takes the source objects at this image\'s light level', async () => {
    const W = 160, H = 120
    const dir = join(ROOT, 'tests', 'tools', 'fixtures')
    const lit = await png(W, H, [200, 200, 200], { x: 60, y: 40, w: 40, h: 40, rgb: [200, 40, 40] })
    const file = join(dir, '.r3-lit.png')
    await sharp(lit).toFile(file)
    try {
      const dark = await png(W, H, [60, 60, 60])
      // sigma is px at 2048 width: 1200 → about 94 px on this 160-px image, much wider than the object
      const out = await applyRetouch(dark, [{ op: 'relightFrom', src: file, sigma: 1200, poly: [[0, 0], [1, 0], [1, 1], [0, 1]] }], W, H)
      const wall = await pixel(out, 10, 10)
      for (const c of wall) expect(Math.abs(c - 60)).toBeLessThanOrEqual(12)
      const obj = await pixel(out, 80, 60) // the red object is kept, darkened
      expect(obj[0]!).toBeGreaterThan(obj[1]! * 2)
      expect(obj[0]!).toBeLessThan(200)
    } finally {
      await import('node:fs').then(fs => fs.rmSync(file, { force: true }))
    }
  })

  it('crops.json: depthFrom borrows another view\'s depth map', () => {
    expect(checkCrop({ id: 'C_X', from: 'VAR_A', depthFrom: 'V_A', rect: [0.1, 0.1, 0.5, 0.5] }).errors).toEqual([])
    expect(checkCrop({ id: 'C_X', from: 'VAR_A', depthFrom: 3, rect: [0.1, 0.1, 0.5, 0.5] }).errors[0]).toContain('depthFrom')
    const p = cropPaths('/r', { id: 'C_BED6_NETDOWN', from: 'V_302_RIGHT', rect: [0, 0, 1, 1], dir: 'depth' })
    expect(p.raw).toBe('/r/assets/src/assets/depth/v_302_right.png')
    expect(p.out).toBe('/r/assets/src/assets/depth/c_bed6_netdown.png')
  })
})
