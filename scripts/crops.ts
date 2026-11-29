/**
 * npm run assets:crops [-- --only C_BOARD,C_SLIP] [--strict]
 *
 * Engine crop close-ups (SHOTLIST §3.7): cuts each rect listed in assets/crops.json out of the 4K raw master
 * assets/src/assets/img/<from>.png and writes assets/src/assets/img/<id>.png, upscaled (Lanczos) to 2048 px
 * wide when the cut is narrower. 0 credits.
 *
 * assets/crops.json: [{ "id": "C_BOARD", "from": "V_C_WEST", "rect": [x0, y0, x1, y1], "aspect": "4:3", "notes"?: "…" }]
 *   rect   fractions of the source frame (0..1), x0 < x1, y0 < y1
 *   aspect optional "W:H"; the pixel rect is trimmed or grown about its centre to match it exactly (warns when
 *          the rect was off by more than 1 %)
 *
 * A source that does not exist yet (e.g. a 414 edit not generated) is skipped with a warning; --strict makes
 * that an error. Rects narrower than 0.285 of the frame (< 1,366 px of 4,800, WORLD §0) are warned about.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import sharp from 'sharp'

const ROOT = process.env.DORM7_ROOT ? resolve(process.env.DORM7_ROOT) : resolve(import.meta.dirname, '..')
const LIST = join(ROOT, 'assets', 'crops.json')
const IMG_DIR = join(ROOT, 'assets', 'src', 'assets', 'img')
const TARGET_W = 2048
const MIN_FRAC_W = 0.285

interface CropEntry {
  id: string
  from: string
  rect: [number, number, number, number]
  aspect?: string
  notes?: string
}

const argv = process.argv.slice(2)
const strict = argv.includes('--strict')
const onlyArg = argv.find((a, i) => argv[i - 1] === '--only') ?? argv.find(a => a.startsWith('--only='))?.slice(7)
const only = onlyArg ? new Set(onlyArg.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)) : null

function parseAspect(a: string | undefined): number | null {
  if (!a) return null
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(a.trim())
  if (!m) throw new Error(`bad aspect "${a}" (expected "W:H")`)
  return Number(m[1]) / Number(m[2])
}

function validate(e: unknown, i: number): CropEntry {
  const o = e as Partial<CropEntry>
  const where = `crops.json[${i}]${o && typeof o.id === 'string' ? ` (${o.id})` : ''}`
  if (!o || typeof o !== 'object') throw new Error(`${where}: not an object`)
  if (typeof o.id !== 'string' || !/^C_[A-Z0-9_]+$/.test(o.id)) throw new Error(`${where}: id must look like C_NAME`)
  if (typeof o.from !== 'string' || !o.from) throw new Error(`${where}: missing "from"`)
  const r = o.rect
  if (!Array.isArray(r) || r.length !== 4 || !r.every(v => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error(`${where}: rect must be [x0, y0, x1, y1]`)
  }
  const [x0, y0, x1, y1] = r
  if (x0 < 0 || y0 < 0 || x1 > 1 || y1 > 1 || x0 >= x1 || y0 >= y1) throw new Error(`${where}: rect out of range ${JSON.stringify(r)}`)
  parseAspect(o.aspect)
  return o as CropEntry
}

/** Pixel rect for a fractional rect, adjusted about its centre to the exact aspect and clamped to the frame. */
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
    // keep the width (the close-up's framing), fit the height; if that overflows the frame, fit the width instead
    const hFit = w / aspect
    if (hFit <= H) h = hFit
    else { h = H; w = H * aspect }
  }
  let width = Math.round(w)
  let height = Math.round(h)
  if (aspect) height = Math.round(width / aspect)
  width = Math.min(width, W)
  height = Math.min(height, H)
  const left = Math.min(Math.max(0, Math.round(cx - width / 2)), W - width)
  const top = Math.min(Math.max(0, Math.round(cy - height / 2)), H - height)
  return { left, top, width, height, offBy }
}

async function main(): Promise<void> {
  if (!existsSync(LIST)) throw new Error(`missing ${relative(ROOT, LIST)}`)
  const raw = JSON.parse(readFileSync(LIST, 'utf8')) as unknown
  if (!Array.isArray(raw)) throw new Error('crops.json must be an array')
  const entries = raw.map(validate)
  const seen = new Set<string>()
  for (const e of entries) {
    if (seen.has(e.id)) throw new Error(`duplicate id ${e.id}`)
    seen.add(e.id)
  }

  let made = 0
  let skipped = 0
  for (const e of entries) {
    if (only && !only.has(e.id)) continue
    const src = join(IMG_DIR, `${e.from.toLowerCase()}.png`)
    const out = join(IMG_DIR, `${e.id.toLowerCase()}.png`)
    if (!existsSync(src)) {
      const msg = `${e.id}: source ${relative(ROOT, src)} does not exist yet`
      if (strict) throw new Error(msg)
      console.warn(`skip  ${msg}`)
      skipped++
      continue
    }
    const meta = await sharp(src, { failOn: 'none' }).metadata()
    const W = meta.width ?? 0
    const H = meta.height ?? 0
    if (!W || !H) throw new Error(`${e.id}: cannot read the size of ${relative(ROOT, src)}`)
    const aspect = parseAspect(e.aspect)
    const pr = pixelRect(e.rect, W, H, aspect)
    if (aspect && pr.offBy > 0.01) {
      console.warn(`warn  ${e.id}: rect aspect off by ${(pr.offBy * 100).toFixed(1)} %, height adjusted to ${e.aspect}`)
    }
    if (e.rect[2] - e.rect[0] < MIN_FRAC_W - 1e-9) {
      console.warn(`warn  ${e.id}: rect is ${((e.rect[2] - e.rect[0]) * 100).toFixed(1)} % of the frame width (< ${MIN_FRAC_W * 100} %): more than a 2x zoom`)
    }
    let img = sharp(src, { failOn: 'none' }).extract({ left: pr.left, top: pr.top, width: pr.width, height: pr.height })
    let outW = pr.width
    let outH = pr.height
    if (pr.width < TARGET_W) {
      outW = TARGET_W
      outH = Math.round((pr.height * TARGET_W) / pr.width)
      img = sharp(await img.png().toBuffer()).resize(outW, outH, { kernel: 'lanczos3' })
    }
    mkdirSync(dirname(out), { recursive: true })
    await img.png({ compressionLevel: 6 }).toFile(out)
    console.log(`crop  ${e.id.padEnd(16)} ← ${e.from.padEnd(14)} px [${pr.left},${pr.top},${pr.left + pr.width},${pr.top + pr.height}] → ${outW}x${outH}  ${relative(ROOT, out)}`)
    made++
  }
  console.log(`assets:crops: ${made} written, ${skipped} skipped (missing source)`)
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
