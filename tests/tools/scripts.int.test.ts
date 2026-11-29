/**
 * End-to-end: run the tool scripts against a copy of the fixture project (DORM7_ROOT) and check the results.
 * Requires ffmpeg for video/audio; skipped when it is missing.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FIXTURE_ROOT } from './helpers'

const REPO = join(import.meta.dirname, '..', '..')
const TSX = join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

function tool(root: string, script: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [TSX, join(REPO, 'scripts', script), ...args], { env: { ...process.env, DORM7_ROOT: root }, encoding: 'utf8', timeout: 240000 })
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') }
}

describe.skipIf(!hasFfmpeg)('tool scripts on the fixture project', () => {
  let root: string
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'dorm7-tools-'))
    cpSync(join(FIXTURE_ROOT, 'content'), join(root, 'content'), { recursive: true })
    // a "real" asset already in place must never be touched
    mkdirSync(join(root, 'public', 'assets', 'img', 'a'), { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x48', '-frames:v', '1', join(root, 'public', 'assets', 'img', 'a', 'v_b.webp')])
  })
  afterAll(() => { if (root) rmSync(root, { recursive: true, force: true }) })

  it('check:content passes the fixture and fails on Latin text', () => {
    expect(tool(root, 'check-content.ts').code).toBe(0)
    const game = JSON.parse(readFileSync(join(root, 'content', 'game.json'), 'utf8'))
    game.strings['title.start'] = 'Start'
    writeFileSync(join(root, 'content', 'game.json'), JSON.stringify(game))
    const bad = tool(root, 'check-content.ts')
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('content/game.json')
    expect(bad.out).toContain('"Start"')
    game.strings['title.start'] = '开始'
    writeFileSync(join(root, 'content', 'game.json'), JSON.stringify(game))
  })

  it('placeholders generates every missing asset, idempotently, without touching real files', () => {
    const realBefore = statSync(join(root, 'public', 'assets', 'img', 'a', 'v_b.webp'))
    const r = tool(root, 'placeholders.ts', '--jobs', '4')
    expect(r.code, r.out).toBe(0)
    const manifest = JSON.parse(readFileSync(join(root, 'public', 'assets', '.placeholders.json'), 'utf8'))
    expect(Object.keys(manifest.files)).toHaveLength(34)
    expect(manifest.files['assets/img/a/v_b.webp']).toBeUndefined()
    for (const p of ['assets/video/t_ba.mp4', 'assets/video/l_a_pp.mp4', 'assets/audio/vo/vo_whisper.m4a', 'assets/img/js/js_mirror.webp', 'assets/depth/v_a.png']) {
      expect(existsSync(join(root, 'public', p)), p).toBe(true)
    }
    const again = tool(root, 'placeholders.ts')
    expect(again.out).toContain('generated 0 images, 0 videos, 0 audio')
    const forced = tool(root, 'placeholders.ts', '--force', '--only', 'image')
    expect(forced.out).toContain('generated 16 images')
    const realAfter = statSync(join(root, 'public', 'assets', 'img', 'a', 'v_b.webp'))
    expect(realAfter.size).toBe(realBefore.size)
    expect(realAfter.mtimeMs).toBe(realBefore.mtimeMs)
  }, 240000)

  it('assets:check reports statuses and writes the report', () => {
    // a placeholder whose mtime changed (e.g. git checkout) but whose bytes did not is still a placeholder
    const touched = join(root, 'public', 'assets', 'audio', 'sfx_hit.m4a')
    utimesSync(touched, new Date(), new Date(Date.now() + 60000))
    const r = tool(root, 'check-assets.ts')
    expect(r.code).toBe(0)
    expect(r.out).toContain('35 referenced — 1 real, 34 placeholder, 0 missing')
    const report = readFileSync(join(root, 'docs', 'reports', 'assets.md'), 'utf8')
    expect(report).toContain('| **total** | **35** | **1** | **34** | **0** |')
    expect(tool(root, 'check-assets.ts', '--release').code).toBe(1)
  })

  it('assets:build turns a raw file into a real asset and drops it from the placeholder manifest', () => {
    const raw = join(root, 'assets', 'src', 'assets', 'img', 'a')
    mkdirSync(raw, { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1600x900', '-frames:v', '1', join(raw, 'c_box.png')])
    const r = tool(root, 'build-assets.ts')
    expect(r.code, r.out).toBe(0)
    expect(r.out).toContain('built 1 images')
    const manifest = JSON.parse(readFileSync(join(root, 'public', 'assets', '.placeholders.json'), 'utf8'))
    expect(manifest.files['assets/img/a/c_box.webp']).toBeUndefined()
    expect(existsSync(join(root, 'docs', 'reports', 'frame-match.md'))).toBe(true)
    expect(tool(root, 'build-assets.ts', '--no-report').out).toContain('1 up to date')
  }, 240000)

  it('assets:build normalizes a loop: region crop, exact duration, matching first and last frames', () => {
    const raw = join(root, 'assets', 'src', 'assets', 'video')
    mkdirSync(raw, { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(raw, 'l_a.mov')])
    const r = tool(root, 'build-assets.ts')
    expect(r.code, r.out).toBe(0)
    expect(r.out).toMatch(/built 0 images, 1 videos, 1 derived clips/)
    const out = join(root, 'public', 'assets', 'video', 'l_a.mp4')
    const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames,profile', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim()
    expect(probe).toBe('High,720,540,60')
    const ssim = spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-i', out, '-lavfi', '[0:v]select=eq(n\\,0)[a];[1:v]select=eq(n\\,59)[b];[a][b]ssim', '-f', 'null', '-'], { encoding: 'utf8' })
    const all = parseFloat(/All:([0-9.]+)/.exec(ssim.stderr)?.[1] ?? '0')
    expect(all).toBeGreaterThan(0.97)
    const manifest = JSON.parse(readFileSync(join(root, 'public', 'assets', '.placeholders.json'), 'utf8'))
    expect(manifest.files['assets/video/l_a.mp4']).toBeUndefined()
    expect(manifest.files['assets/video/l_a_pp.mp4']).toBeUndefined() // derived from the real loop
  }, 240000)

  it('assets:crops cuts a 4:3 close-up with an overlay, skips it when up to date and reports a bad aspect', async () => {
    const img = join(root, 'assets', 'src', 'assets', 'img')
    mkdirSync(img, { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1200x900', '-frames:v', '1', join(img, 'v_src.png')])
    // an RGBA texture: a half-transparent red square
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=64x64,format=rgba', '-frames:v', '1', join(img, 'tx_curtain.png')])
    writeFileSync(join(root, 'assets', 'crops.json'), JSON.stringify({ crops: [
      { id: 'C_CUT', from: 'V_SRC', rect: [0.25, 0.25, 0.75, 0.75], overlay: 'TX_CURTAIN' },
      { id: 'C_BAD', from: 'V_SRC', rect: [0.1, 0.1, 0.6, 0.4] },
      { id: 'C_LATER', from: 'V_NOT_YET', rect: [0, 0, 0.5, 0.5] },
    ] }))
    const r = tool(root, 'build-crops.ts')
    expect(r.code).toBe(1)
    expect(r.out).toContain('crops[1] C_BAD: rect [0.1, 0.1, 0.6, 0.4] is not 4:3 in pixels')
    expect(r.out).toContain('C_LATER: source assets/src/assets/img/v_not_yet.png does not exist yet (skipped)')
    expect(r.out).toContain('built 1, 0 up to date, 1 skipped')
    const out = join(img, 'c_cut.png')
    const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim()
    expect(probe).toBe('2048,1536')
    // the overlay tinted the cut toward red
    const px = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(px[0]!).toBeGreaterThan(px[2]!)
    writeFileSync(join(root, 'assets', 'crops.json'), JSON.stringify([{ id: 'C_CUT', from: 'V_SRC', rect: [0.25, 0.25, 0.75, 0.75], overlay: 'TX_CURTAIN' }]))
    const again = tool(root, 'build-crops.ts')
    expect(again.code, again.out).toBe(0)
    expect(again.out).toContain('built 0, 1 up to date')
    // a depth map for the source appears: the crop is rebuilt and its depth map cut with the same rect (greyscale)
    const depthDir = join(root, 'assets', 'src', 'assets', 'depth')
    mkdirSync(depthDir, { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=600x450', '-frames:v', '1', join(depthDir, 'v_src.png')])
    const withDepth = tool(root, 'build-crops.ts')
    expect(withDepth.code, withDepth.out).toBe(0)
    expect(withDepth.out).toContain('depth C_CUT')
    const dprobe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,pix_fmt', '-of', 'csv=p=0', join(depthDir, 'c_cut.png')], { encoding: 'utf8' }).trim()
    expect(dprobe).toMatch(/^2048,1536,(gray|ya8|gray16be)/)
    expect(tool(root, 'build-crops.ts', '--no-depth').out).toContain('built 1')
  }, 240000)
})
