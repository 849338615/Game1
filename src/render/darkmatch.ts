/**
 * Shader-level equivalent of an image-mode view's dark picture, for clip darkness ramps.
 *
 * A clip into or out of a dark view is graded by the shader's darkGrade at a level that ramps between the views on
 * either side (Scene.baseRamp). For `dark.mode: "image"` the view's `level` only grades the loop / overlay delta over
 * its DRK_ still, so it says nothing about how dark the view looks: 0.3 grades a clip to about 70 % brightness while
 * the DRK_ still sits near 10 %. The level a clip needs is the one whose grade of the lit still has the DRK_ still's
 * mean luminance; it is measured once per (still, dark image) pair from small thumbnails of both files.
 */
import { assetUrl } from '../core/assets'
import { warnOnce } from './log'

/** used until the measurement is in (and when it fails): the shader level of the indoor DRK_ stills */
export const IMAGE_DARK_FALLBACK = 0.9
/** darkGrade's floor: beyond this level the grade no longer darkens */
const LEVEL_MAX = 0.9 + 0.88 / 6.5

const THUMB_W = 48
const THUMB_H = 36

/** CPU twin of the scene shader's darkGrade (shaders.ts), returning the Rec. 601 luminance (0..1) of the result */
export function darkGradeLum(r: number, g: number, b: number, level: number): number {
  const lr = r * r, lg = g * g, lb = b * b
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
  let k = 1 + (0.085 - 1) * Math.min(1, Math.max(0, level / 0.9))
  k *= Math.min(1, Math.max(0.12, 1 - Math.max(level - 0.9, 0) * 6.5))
  const ch = (l: number, tint: number, add: number) => {
    let d = (y + (l - y) * 0.32) * k
    d = (d * d) / (d + 0.012)
    return Math.sqrt(Math.max(d * tint, 0)) + add
  }
  return 0.299 * ch(lr, 0.66, 0.002) + 0.587 * ch(lg, 0.84, 0.003) + 0.114 * ch(lb, 1.25, 0.006)
}

/** mean Rec. 601 luminance (0..1) of RGBA bytes */
export function meanLum(rgba: ArrayLike<number>): number {
  let s = 0
  const n = Math.floor(rgba.length / 4)
  for (let i = 0; i < n; i++) s += 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!
  return n ? s / n / 255 : 0
}

/** mean darkGrade luminance of RGBA bytes at a level */
function gradedMean(rgba: ArrayLike<number>, level: number): number {
  let s = 0
  const n = Math.floor(rgba.length / 4)
  for (let i = 0; i < n; i++) s += darkGradeLum(rgba[i * 4]! / 255, rgba[i * 4 + 1]! / 255, rgba[i * 4 + 2]! / 255, level)
  return n ? s / n : 0
}

/**
 * The shader level (0..≈1.035) whose darkGrade of `lit` has the mean luminance of `dark` (both RGBA bytes of the
 * same small size). The grade darkens monotonically with the level, so this is a bisection.
 */
export function equivalentDarkLevel(lit: ArrayLike<number>, dark: ArrayLike<number>): number {
  const target = meanLum(dark)
  if (target >= gradedMean(lit, 0)) return 0
  if (target <= gradedMean(lit, LEVEL_MAX)) return LEVEL_MAX
  let lo = 0
  let hi = LEVEL_MAX
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2
    if (gradedMean(lit, mid) > target) lo = mid
    else hi = mid
  }
  return Math.round(((lo + hi) / 2) * 1000) / 1000
}

async function thumb(path: string): Promise<Uint8ClampedArray> {
  const res = await fetch(assetUrl(path))
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(blob, { resizeWidth: THUMB_W, resizeHeight: THUMB_H, resizeQuality: 'medium' })
  } catch {
    bmp = await createImageBitmap(blob)
  }
  try {
    let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null
    if (typeof OffscreenCanvas !== 'undefined') ctx = new OffscreenCanvas(THUMB_W, THUMB_H).getContext('2d', { willReadFrequently: true })
    if (!ctx && typeof document !== 'undefined') {
      const c = document.createElement('canvas')
      c.width = THUMB_W
      c.height = THUMB_H
      ctx = c.getContext('2d', { willReadFrequently: true })
    }
    if (!ctx) throw new Error('no 2d canvas')
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(bmp, 0, 0, THUMB_W, THUMB_H)
    return ctx.getImageData(0, 0, THUMB_W, THUMB_H).data
  } finally {
    bmp.close()
  }
}

const levels = new Map<string, number | null>()
const pending = new Map<string, Promise<number | null>>()

/**
 * The equivalent level for a lit still and its DRK_ picture: the cached number, or null while it is being measured
 * (the first call starts the measurement; `then` gets the result once, or null when it cannot be measured).
 */
export function imageDarkLevel(still: string, dark: string, then?: (level: number | null) => void): number | null {
  const key = still + '|' + dark
  if (levels.has(key)) return levels.get(key) ?? null
  let p = pending.get(key)
  if (!p) {
    if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') {
      levels.set(key, null)
      return null
    }
    p = Promise.all([thumb(still), thumb(dark)])
      .then(([a, b]) => equivalentDarkLevel(a, b))
      .catch(err => {
        warnOnce('darkmatch:' + key, `cannot measure the dark picture ${dark}`, err instanceof Error ? err.message : err)
        return null
      })
      .then(level => {
        levels.set(key, level)
        pending.delete(key)
        return level
      })
    pending.set(key, p)
  }
  if (then) void p.then(then)
  return null
}
