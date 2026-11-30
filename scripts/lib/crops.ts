/**
 * Engine crop close-ups (assets/crops.json → raw PNGs in assets/src/assets/<dir>/), used by scripts/build-crops.ts.
 *
 * crops.json is either a list or { "crops": [...] } of entries:
 *   { "id": "C_BOARD", "from": "V_C_WEST", "rect": [0.10, 0.20, 0.40, 0.50], "dir": "img", "overlay": "TX_CURTAIN", "aspect": "4:3", "notes": "…" }
 * - `rect` is [x0, y0, x1, y1] in fractions of the 4:3 source frame.
 * - Without `aspect` the crop must itself be 4:3 in pixels: its width and height as frame fractions must be equal
 *   (within 1 %), anything else is an error. With `aspect` ("W:H") the pixel rect is fitted about its centre to that
 *   exact aspect (a warning when it was off by more than 1 %).
 * - A crop narrower than 0.43 of the frame is upscaled for the 2048-px game still (warning); narrower than 0.285 is
 *   more than a 2× zoom of the 4,800-px raw (WORLD §0 minimum; warning).
 * - `dir` "img" (default) or "depth" (masks and depth maps).
 * - `overlay`: id of an RGBA texture at assets/src/assets/img/<id lower>.png, resized to the crop and composited on top.
 */
import { join } from 'node:path'

export interface CropEntry {
  id: string
  from: string
  rect: [number, number, number, number]
  dir?: 'img' | 'depth'
  overlay?: string
  /** "W:H": fit the pixel rect to exactly this aspect */
  aspect?: string
  /** view or variant whose depth map the matching depth crop is cut from (default `from`): an edit without its own depth
   *  map (VAR_302_RIGHT_NETDOWN) borrows its base view's */
  depthFrom?: string
  notes?: string
}

export interface CropCheck { errors: string[]; warnings: string[] }

/** the crop width below which the 4,800-px raw is upscaled for a 2048-wide still */
export const UPSCALE_WIDTH = 0.43
/** the narrowest crop WORLD §0 allows (≥ 1,366 px of the 4,800-px raw) */
export const MIN_WIDTH = 0.285
/** crops narrower than this many pixels are upscaled (Lanczos) to it */
export const TARGET_W = 2048

/** the entries of a crops.json file (a list, or { crops: [...] }); null when the shape is wrong */
export function cropList(file: unknown): unknown[] | null {
  if (Array.isArray(file)) return file
  if (file && typeof file === 'object' && Array.isArray((file as { crops?: unknown }).crops)) return (file as { crops: unknown[] }).crops
  return null
}

/** "4:3" → 1.333…; undefined → null; malformed → NaN */
export function parseAspect(a: string | undefined): number | null {
  if (a === undefined) return null
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(String(a).trim())
  return m && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : NaN
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** validate one crops.json entry (pure) */
export function checkCrop(c: unknown): CropCheck {
  const errors: string[] = []
  const warnings: string[] = []
  const e = c as Partial<CropEntry> | null
  if (!e || typeof e !== 'object' || Array.isArray(e)) return { errors: ['entry is not an object'], warnings }
  if (typeof e.id !== 'string' || !e.id) errors.push('missing "id"')
  if (typeof e.from !== 'string' || !e.from) errors.push('missing "from"')
  if (e.dir !== undefined && e.dir !== 'img' && e.dir !== 'depth') errors.push(`"dir" must be "img" or "depth" (got ${JSON.stringify(e.dir)})`)
  if (e.overlay !== undefined && (typeof e.overlay !== 'string' || !e.overlay)) errors.push('"overlay" must be a texture id')
  if (e.depthFrom !== undefined && (typeof e.depthFrom !== 'string' || !e.depthFrom)) errors.push('"depthFrom" must be a view id')
  const aspect = parseAspect(e.aspect)
  if (aspect !== null && !(aspect > 0)) errors.push(`bad "aspect" ${JSON.stringify(e.aspect)} (expected "W:H")`)
  const r = e.rect
  if (!Array.isArray(r) || r.length !== 4 || !r.every(n => typeof n === 'number' && Number.isFinite(n))) {
    errors.push('"rect" must be [x0, y0, x1, y1] fractions')
    return { errors, warnings }
  }
  const [x0, y0, x1, y1] = r
  if (x0 < 0 || y0 < 0 || x1 > 1 || y1 > 1 || x1 <= x0 || y1 <= y0) {
    errors.push(`rect [${r.join(', ')}] is not inside the frame`)
    return { errors, warnings }
  }
  const w = x1 - x0
  const h = y1 - y0
  const off = Math.abs(w - h) / Math.max(w, h)
  if (aspect === null && off > 0.01) {
    errors.push(`rect [${r.join(', ')}] is not 4:3 in pixels: its width (${round(w)}) and height (${round(h)}) as frame fractions must be equal (or give an "aspect")`)
  }
  if (w < MIN_WIDTH - 1e-9) warnings.push(`rect width ${round(w)} < ${MIN_WIDTH} of the frame: more than a 2× zoom of the raw`)
  else if (w < UPSCALE_WIDTH - 1e-9) warnings.push(`rect width ${round(w)} < ${UPSCALE_WIDTH}: the crop is upscaled to ${TARGET_W} px (soft)`)
  return { errors, warnings }
}

/**
 * Pixel box for a fractional rect in a W × H source (pure). With an aspect the box keeps its centre and width and is
 * fitted to the aspect (or fitted to the frame height when that would overflow); `offBy` is how far the rect's own
 * pixel aspect was from it.
 */
export function cropBox(rect: [number, number, number, number], W: number, H: number, aspect: number | null = null): { left: number; top: number; width: number; height: number; offBy: number } {
  const [x0, y0, x1, y1] = rect
  let w = (x1 - x0) * W
  let h = (y1 - y0) * H
  const cx = ((x0 + x1) / 2) * W
  const cy = ((y0 + y1) / 2) * H
  let offBy = 0
  if (aspect && aspect > 0) {
    offBy = Math.abs(w / h - aspect) / aspect
    const hFit = w / aspect
    if (hFit <= H) h = hFit
    else { h = H; w = H * aspect }
  }
  let width = Math.max(1, Math.min(W, Math.round(w)))
  let height = Math.max(1, Math.min(H, aspect && aspect > 0 ? Math.round(width / aspect) : Math.round(h)))
  if (height > H) { height = H; width = Math.max(1, Math.min(W, Math.round(H * (aspect ?? width / height)))) }
  const left = Math.min(Math.max(0, Math.round(cx - width / 2)), W - width)
  const top = Math.min(Math.max(0, Math.round(cy - height / 2)), H - height)
  return { left, top, width, height, offBy }
}

/** where a crop reads its source and writes its output (absolute, under `root`) */
export function cropPaths(root: string, c: CropEntry): { raw: string; built: string[]; out: string; overlay: string | null } {
  const dir = c.dir ?? 'img'
  const from = c.from.toLowerCase()
  return {
    raw: join(root, 'assets', 'src', 'assets', dir, `${from}.png`),
    built: [join(root, 'public', 'assets', dir, `${from}.webp`), join(root, 'public', 'assets', dir, `${from}.png`)],
    out: join(root, 'assets', 'src', 'assets', dir, `${c.id.toLowerCase()}.png`),
    overlay: c.overlay ? join(root, 'assets', 'src', 'assets', 'img', `${c.overlay.toLowerCase()}.png`) : null,
  }
}
