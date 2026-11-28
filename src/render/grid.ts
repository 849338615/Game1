/**
 * Small CPU copy of a single-channel map (depth / ambient mask) for hit tests and text parallax.
 * Built once per map by drawing the decoded image into a tiny 2D canvas.
 */
import type { DepthSampler } from './fit'

export class SampleGrid implements DepthSampler {
  constructor(readonly w: number, readonly h: number, readonly data: Float32Array) {}

  /** bilinear sample at frame coords (clamped) */
  sample(x: number, y: number): number {
    const { w, h, data } = this
    const fx = Math.min(Math.max(x, 0), 1) * (w - 1)
    const fy = Math.min(Math.max(y, 0), 1) * (h - 1)
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const x1 = Math.min(x0 + 1, w - 1)
    const y1 = Math.min(y0 + 1, h - 1)
    const tx = fx - x0
    const ty = fy - y0
    const a = data[y0 * w + x0]! + (data[y0 * w + x1]! - data[y0 * w + x0]!) * tx
    const b = data[y1 * w + x0]! + (data[y1 * w + x1]! - data[y1 * w + x0]!) * tx
    return a + (b - a) * ty
  }
}

/** red channel of an RGBA byte array → grid */
export function gridFromRgba(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): SampleGrid {
  const out = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) out[i] = rgba[i * 4]! / 255
  return new SampleGrid(w, h, out)
}

export function gridFromImage(img: CanvasImageSource, gw = 96, gh = 72): SampleGrid | null {
  try {
    let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null
    if (typeof OffscreenCanvas !== 'undefined') {
      ctx = new OffscreenCanvas(gw, gh).getContext('2d', { willReadFrequently: true })
    }
    if (!ctx && typeof document !== 'undefined') {
      const c = document.createElement('canvas')
      c.width = gw
      c.height = gh
      ctx = c.getContext('2d', { willReadFrequently: true })
    }
    if (!ctx) return null
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(img, 0, 0, gw, gh)
    const d = ctx.getImageData(0, 0, gw, gh).data
    return gridFromRgba(d, gw, gh)
  } catch {
    return null
  }
}
