/**
 * npm run assets:crops [-- --only C_BOARD,C_SLIP] [--strict] [--force] [--no-depth]
 *
 * Engine crop close-ups (SHOTLIST §3.7, ENGINE_ADDITIONS C23): cuts each rect listed in assets/crops.json (a list,
 * or { "crops": [...] }; fields in scripts/lib/crops.ts) out of a raw still:
 *   source  assets/src/assets/<dir>/<from lower>.png   (else the built public/assets/<dir>/<from lower>.(webp|png), warned)
 *   output  assets/src/assets/<dir>/<id lower>.png      (then `npm run assets:build` converts it like any raw still)
 * Cuts narrower than 2048 px are upscaled (Lanczos; cubic for depth) to 2048 wide. An `overlay` texture (RGBA, e.g.
 * TX_CURTAIN) is resized to an "img" crop and composited on top. For every "img" crop the matching depth map is cut
 * too when assets/src/assets/depth/<from lower>.png exists (→ assets/src/assets/depth/<id lower>.png, same rect,
 * greyscale), so crop close-ups get parallax maps for free; --no-depth skips that. A crop is skipped while its outputs
 * are up to date with its sources, its overlay and its crops.json entry (assets/src/.crops-state.json), unless --force.
 * A missing source is skipped with a warning (--strict: an error). Exits 1 on errors (bad entries, unreadable files).
 * Supersedes scripts/crops.ts (same input format and flags, plus dir / overlay / fallback / up-to-date checks).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import sharp from 'sharp'
import { TARGET_W, checkCrop, cropBox, cropList, cropPaths, parseAspect, type CropEntry } from './lib/crops'
import { ASSETS_DIR, RAW_DIR, ROOT, fileStat } from './lib/paths'
import { signature } from './lib/proc'

const STATE_FILE = join(RAW_DIR, '.crops-state.json')
const CROPS_FILE = join(ASSETS_DIR, 'crops.json')
const argv = process.argv.slice(2)
const force = argv.includes('--force')
const noDepth = argv.includes('--no-depth')
const strict = argv.includes('--strict')
const onlyArg = argv.find((a, i) => argv[i - 1] === '--only') ?? argv.find(a => a.startsWith('--only='))?.slice(7)
const only = onlyArg ? new Set(onlyArg.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)) : null

function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(readFileSync(file, 'utf8')) as T } catch { return fallback }
}

/** cut one rect out of `src` into `out` (upscaled to TARGET_W when narrower; depth maps greyscale) */
async function cut(c: CropEntry, src: string, out: string, dir: 'img' | 'depth', aspect: number | null, overlay: string | null, warn?: (w: string) => void): Promise<string> {
  const meta = await sharp(src, { failOn: 'none' }).metadata()
  const W = meta.width ?? 0
  const H = meta.height ?? 0
  if (!W || !H) throw new Error(`cannot read the size of ${relative(ROOT, src)}`)
  const box = cropBox(c.rect, W, H, aspect)
  if (warn && aspect && box.offBy > 0.01) warn(`rect aspect off by ${(box.offBy * 100).toFixed(1)} %, fitted to ${c.aspect}`)
  let buf = await sharp(src, { failOn: 'none' }).extract({ left: box.left, top: box.top, width: box.width, height: box.height }).png().toBuffer()
  let outW = box.width
  let outH = box.height
  if (outW < TARGET_W) {
    outW = TARGET_W
    outH = Math.round((box.height * TARGET_W) / box.width)
    buf = await sharp(buf).resize(outW, outH, { kernel: dir === 'depth' ? 'cubic' : 'lanczos3' }).png().toBuffer()
  }
  let pipe = sharp(buf)
  if (dir === 'depth') pipe = pipe.greyscale().toColourspace('b-w')
  if (overlay) {
    const ov = await sharp(overlay, { failOn: 'none' }).ensureAlpha().resize(outW, outH, { fit: 'fill' }).png().toBuffer()
    pipe = sharp(await pipe.png().toBuffer()).composite([{ input: ov, blend: 'over' }])
  }
  mkdirSync(dirname(out), { recursive: true })
  await pipe.png({ compressionLevel: 6 }).toFile(out)
  return `px [${box.left},${box.top},${box.left + box.width},${box.top + box.height}] of ${W}x${H} → ${outW}x${outH}  ${relative(ROOT, out).replace(/\\/g, '/')}`
}

async function main() {
  const rel = (p: string) => relative(ROOT, p).replace(/\\/g, '/')
  if (!fileStat(CROPS_FILE)) {
    console.log(`assets:crops: no ${rel(CROPS_FILE)} (nothing to do)`)
    return
  }
  const entries = cropList(readJson<unknown>(CROPS_FILE, null))
  if (!entries) {
    console.error(`${rel(CROPS_FILE)} must be a list of crops or { "crops": [...] }`)
    process.exitCode = 1
    return
  }
  const state = readJson<Record<string, string>>(STATE_FILE, {})
  const errors: string[] = []
  const warnings: string[] = []
  let built = 0
  let upToDate = 0
  let skipped = 0
  const seen = new Set<string>()
  for (const [i, raw] of entries.entries()) {
    const id = raw && typeof (raw as CropEntry).id === 'string' ? (raw as CropEntry).id : ''
    const where = `crops[${i}]${id ? ` ${id}` : ''}`
    const check = checkCrop(raw)
    if (id && seen.has(id)) check.errors.push(`duplicate crop id "${id}"`)
    if (id) seen.add(id)
    if (only && !only.has(id.toUpperCase())) continue
    for (const w of check.warnings) warnings.push(`${where}: ${w}`)
    if (check.errors.length) { for (const e of check.errors) errors.push(`${where}: ${e}`); continue }
    const c = raw as CropEntry
    const p = cropPaths(ROOT, c)
    let src: string | null = fileStat(p.raw) ? p.raw : null
    if (!src) {
      src = p.built.find(f => fileStat(f)) ?? null
      if (src) warnings.push(`${where}: no raw ${rel(p.raw)}; cropping the built ${rel(src)} instead (lower resolution)`)
    }
    if (!src) {
      const msg = `${where}: source ${rel(p.raw)} does not exist yet`
      if (strict) errors.push(msg)
      else { warnings.push(msg + ' (skipped)'); skipped++ }
      continue
    }
    const dir = c.dir ?? 'img'
    const ov = dir === 'img' ? p.overlay : null
    if (ov && !fileStat(ov)) { errors.push(`${where}: overlay texture not found (${rel(ov)})`); continue }
    // the matching depth map of an image crop
    const depth = dir === 'img' && !noDepth ? cropPaths(ROOT, { ...c, from: c.depthFrom ?? c.from, dir: 'depth' }) : null
    const depthSrc = depth && fileStat(depth.raw) ? depth.raw : null
    const st = (f: string | null) => { const s = f ? fileStat(f) : null; return s ? `${s.size}:${s.mtimeMs}` : '' }
    const sig = signature({ v: 2, entry: c, src: rel(src), srcStat: st(src), overlay: st(ov), depth: st(depthSrc) })
    if (!force && state[c.id] === sig && fileStat(p.out) && (!depthSrc || fileStat(depth!.out))) { upToDate++; continue }
    try {
      const aspect = parseAspect(c.aspect)
      const info = await cut(c, src, p.out, dir, aspect, ov, w => warnings.push(`${where}: ${w}`))
      console.log(`crop  ${c.id.padEnd(16)} ← ${c.from.padEnd(14)} ${info}${ov ? ` + ${c.overlay}` : ''}`)
      if (depthSrc) console.log(`depth ${c.id.padEnd(16)} ← ${(c.depthFrom ?? c.from).padEnd(14)} ${await cut(c, depthSrc, depth!.out, 'depth', aspect, null)}`)
      state[c.id] = sig
      built++
    } catch (e) {
      errors.push(`${where}: ${(e as Error).message}`)
    }
  }
  mkdirSync(dirname(STATE_FILE), { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1) + '\n')
  console.log(`assets:crops: ${entries.length} crop(s); built ${built}, ${upToDate} up to date, ${skipped} skipped (missing source)`)
  for (const w of warnings) console.warn('  warning: ' + w)
  if (errors.length) {
    console.error(`${errors.length} crop error(s):\n` + errors.map(e => '  ' + e).join('\n'))
    process.exitCode = 1
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
