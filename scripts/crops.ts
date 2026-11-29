/**
 * npm run assets:crops [-- --only C_BOARD,C_SLIP] [--strict] [--no-depth]
 *
 * Engine crop close-ups (SHOTLIST §3.7): cuts each rect listed in assets/crops.json out of the 4K raw master
 * assets/src/assets/img/<from>.png and writes assets/src/assets/img/<id>.png, upscaled (Lanczos) to 2048 px
 * wide when the cut is narrower. 0 credits.
 *
 * assets/crops.json, either a bare array or the object form used by scripts/build-crops.ts (ENGINE_ADDITIONS C23):
 *   [{ "id": "C_BOARD", "from": "V_C_WEST", "rect": [x0, y0, x1, y1], "aspect": "4:3" }]
 *   { "crops": [ …the same entries… ] }
 * Entry fields:
 *   rect    fractions of the source frame (0..1), x0 < x1, y0 < y1
 *   aspect  optional "W:H" (default "4:3" for a 4:3 source); the pixel rect is fitted about its centre to match it
 *           exactly (warns when the rect was off by more than 1 %). On a 4:3 source a 4:3 rect has x1-x0 == y1-y0.
 *   dir     optional "img" (default) or "depth": which raw folder the source and output live in
 *   overlay optional id of an RGBA texture (assets/src/assets/img/<id>.png) resized to the crop and composited on top
 *   notes   free text, ignored
 *
 * For every "img" crop, the matching depth map is cut too when assets/src/assets/depth/<from>.png exists
 * (→ assets/src/assets/depth/<id>.png, same rect), so crop close-ups get parallax maps for free; --no-depth skips it.
 *
 * A source that does not exist yet (e.g. a 414 edit not generated) is skipped with a warning; --strict makes
 * that an error. Rects narrower than 0.285 of the frame (< 1,366 px of 4,800, WORLD §0) are warned about.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import sharp from 'sharp'

const ROOT = process.env.DORM7_ROOT ? resolve(process.env.DORM7_ROOT) : resolve(import.meta.dirname, '..')
const LIST = join(ROOT, 'assets', 'crops.json')
const RAW = join(ROOT, 'assets', 'src', 'assets')
const TARGET_W = 2048
const MIN_FRAC_W = 0.285

type Dir = 'img' | 'depth'
interface CropEntry {
  id: string
  from: string
  rect: [number, number, number, number]
  aspect?: string
  dir?: Dir
  overlay?: string
  notes?: string
}

const argv = process.argv.slice(2)
const strict = argv.includes('--strict')
const noDepth = argv.includes('--no-depth')
const onlyArg = argv.find((_, i) => argv[i - 1] === '--only') ?? argv.find(a => a.startsWith('--only='))?.slice(7)
const only = onlyArg ? new Set(onlyArg.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)) : null
const rel = (p: string) => relative(ROOT, p).replace(/\\/g, '/')

function parseAspect(a: string | undefined): number | null {
  if (!a) return null
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(a.trim())
  if (!m) throw new Error(`bad aspect "${a}" (expected "W:H")`)
  return Number(m[1]) / Number(m[2])
}

function validate(e: unknown, i: number): CropEntry {
  const o = e as Partial<CropEntry>
  const where = `crops[${i}]${o && typeof o.id === 'string' ? ` (${o.id})` : ''}`
  if (!o || typeof o !== 'object') throw new Error(`${where}: not an object`)
  if (typeof o.id !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(o.id)) throw new Error(`${where}: id must be an upper-case asset id`)
  if (typeof o.from !== 'string' || !o.from) throw new Error(`${where}: missing "from"`)
  if (o.dir !== undefined && o.dir !== 'img' && o.dir !== 'depth') throw new Error(`${where}: "dir" must be "img" or "depth"`)
  if (o.overlay !== undefined && (typeof o.overlay !== 'string' || !o.overlay)) throw new Error(`${where}: "overlay" must be a texture id`)
  const r = o.rect
  if (!Array.isArray(r) || r.length !== 4 || !r.every(v => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error(`${where}: rect must be [x0, y0, x1, y1]`)
  }
  const [x0, y0, x1, y1] = r
  if (x0 < 0 || y0 < 0 || x1 > 1 || y1 > 1 || x0 >= x1 || y0 >= y1) throw new Error(`${where}: rect out of range ${JSON.stringify(r)}`)
  parseAspect(o.aspect)
  return o as CropEntry
}

/** Pixel rect for a fractional rect, fitted about its centre to the exact aspect and clamped to the frame. */
export function pixelRect(
  rect: [number, number, number, number], W: number, H: number, aspect: number | null,
): { left: number; top: number; width: number; height: number; offBy: number } {
  const [x0, y0, x1, y1] = rect
  let w = (x1 - x0) * W
  let h = (y1 - y0) * H
  const cx = ((x0 + x1) / 2) * W
  const cy = ((y0 + y1) / 2) * H
  let offBy = 0
  if (aspect) {
    offBy = Math.abs(w / h - aspect) / aspect
    // keep the width (the close-up's framing) and fit the height; if that overflows the frame, fit the width instead
    if (w / aspect <= H) h = w / aspect
    else { h = H; w = H * aspect }
  }
  let width = Math.min(Math.round(w), W)
  let height = Math.min(aspect ? Math.round(width / aspect) : Math.round(h), H)
  if (aspect && height === H) width = Math.min(Math.round(H * aspect), W)
  const left = Math.min(Math.max(0, Math.round(cx - width / 2)), W - width)
  const top = Math.min(Math.max(0, Math.round(cy - height / 2)), H - height)
  return { left, top, width, height, offBy }
}

async function cut(e: CropEntry, dir: Dir, src: string, out: string, aspect: number | null): Promise<string> {
  const meta = await sharp(src, { failOn: 'none' }).metadata()
  const W = meta.width ?? 0
  const H = meta.height ?? 0
  if (!W || !H) throw new Error(`${e.id}: cannot read the size of ${rel(src)}`)
  const pr = pixelRect(e.rect, W, H, aspect)
  if (dir === 'img' && aspect && pr.offBy > 0.01) {
    console.warn(`warn  ${e.id}: rect aspect off by ${(pr.offBy * 100).toFixed(1)} %, fitted to ${e.aspect ?? '4:3'}`)
  }
  let buf = await sharp(src, { failOn: 'none' }).extract({ left: pr.left, top: pr.top, width: pr.width, height: pr.height }).png().toBuffer()
  let outW = pr.width
  let outH = pr.height
  if (pr.width < TARGET_W) {
    outW = TARGET_W
    outH = Math.round((pr.height * TARGET_W) / pr.width)
    buf = await sharp(buf).resize(outW, outH, { kernel: dir === 'depth' ? 'cubic' : 'lanczos3' }).png().toBuffer()
  }
  let pipe = sharp(buf)
  if (dir === 'depth') pipe = pipe.greyscale().toColourspace('b-w')
  if (e.overlay && dir === 'img') {
    const ov = join(RAW, 'img', `${e.overlay.toLowerCase()}.png`)
    if (!existsSync(ov)) throw new Error(`${e.id}: overlay texture ${rel(ov)} not found`)
    const overlay = await sharp(ov, { failOn: 'none' }).ensureAlpha().resize(outW, outH, { fit: 'fill' }).png().toBuffer()
    pipe = sharp(await pipe.png().toBuffer()).composite([{ input: overlay, blend: 'over' }])
  }
  mkdirSync(dirname(out), { recursive: true })
  await pipe.png({ compressionLevel: 6 }).toFile(out)
  return `px [${pr.left},${pr.top},${pr.left + pr.width},${pr.top + pr.height}] of ${W}x${H} → ${outW}x${outH}  ${rel(out)}`
}

async function main(): Promise<void> {
  if (!existsSync(LIST)) throw new Error(`missing ${rel(LIST)}`)
  const raw = JSON.parse(readFileSync(LIST, 'utf8')) as unknown
  const list = Array.isArray(raw) ? raw : (raw as { crops?: unknown })?.crops
  if (!Array.isArray(list)) throw new Error('crops.json must be an array of crops or { "crops": [...] }')
  const entries = list.map(validate)
  const seen = new Set<string>()
  for (const e of entries) {
    const key = `${e.dir ?? 'img'}:${e.id}`
    if (seen.has(key)) throw new Error(`duplicate crop ${key}`)
    seen.add(key)
  }

  let made = 0
  let depthMade = 0
  let skipped = 0
  for (const e of entries) {
    if (only && !only.has(e.id)) continue
    const dir: Dir = e.dir ?? 'img'
    const src = join(RAW, dir, `${e.from.toLowerCase()}.png`)
    const out = join(RAW, dir, `${e.id.toLowerCase()}.png`)
    if (!existsSync(src)) {
      const msg = `${e.id}: source ${rel(src)} does not exist yet`
      if (strict) throw new Error(msg)
      console.warn(`skip  ${msg}`)
      skipped++
      continue
    }
    if (e.rect[2] - e.rect[0] < MIN_FRAC_W - 1e-9) {
      console.warn(`warn  ${e.id}: rect is ${((e.rect[2] - e.rect[0]) * 100).toFixed(1)} % of the frame width (< ${MIN_FRAC_W * 100} %): more than a 2x zoom`)
    }
    const aspect = parseAspect(e.aspect ?? '4:3')
    console.log(`crop  ${e.id.padEnd(16)} ← ${e.from.padEnd(14)} ${await cut(e, dir, src, out, aspect)}`)
    made++
    if (dir === 'img' && !noDepth && !seen.has(`depth:${e.id}`)) {
      const dsrc = join(RAW, 'depth', `${e.from.toLowerCase()}.png`)
      if (existsSync(dsrc)) {
        console.log(`depth ${e.id.padEnd(16)} ← ${e.from.padEnd(14)} ${await cut(e, 'depth', dsrc, join(RAW, 'depth', `${e.id.toLowerCase()}.png`), aspect)}`)
        depthMade++
      } else {
        console.warn(`warn  ${e.id}: no depth map ${rel(dsrc)} to cut`)
      }
    }
  }
  console.log(`assets:crops: ${made} crop(s) written, ${depthMade} depth crop(s), ${skipped} skipped (missing source)`)
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
