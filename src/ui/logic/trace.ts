/**
 * Finger-trace scoring. The glyph and the player's ink are rasterised onto small offscreen canvases of the same
 * size; a character counts as written when the ink covers enough of the glyph's pixels.
 */

/** fraction of glyph pixels that must be inked */
export const ACCEPT_COVERAGE = 0.55
/**
 * never soft-lock: after this many strokes on one character a lower coverage is accepted (well past the stroke
 * count of any common character, so careful tracing is still what normally completes it)
 */
export const LENIENT_STROKES = 32
export const LENIENT_COVERAGE = 0.4
/** below this many glyph pixels the glyph didn't render (missing font / tofu): any stroke is accepted */
export const MIN_GLYPH_PIXELS = 24

/** RGBA pixel data → 0/1 mask from the alpha channel */
export function alphaMask(rgba: ArrayLike<number>, threshold = 96): Uint8Array {
  const n = Math.floor(rgba.length / 4)
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = rgba[i * 4 + 3] > threshold ? 1 : 0
  return out
}

export function maskCount(mask: ArrayLike<number>): number {
  let c = 0
  for (let i = 0; i < mask.length; i++) if (mask[i]) c++
  return c
}

/** share of glyph pixels that also have ink (0 when the glyph is empty) */
export function coverage(glyph: ArrayLike<number>, ink: ArrayLike<number>): number {
  const n = Math.min(glyph.length, ink.length)
  let total = 0
  let hit = 0
  for (let i = 0; i < n; i++) {
    if (!glyph[i]) continue
    total++
    if (ink[i]) hit++
  }
  return total ? hit / total : 0
}

export function shouldAccept(cov: number, strokes: number, glyphPixels: number): boolean {
  if (strokes <= 0) return false
  if (glyphPixels < MIN_GLYPH_PIXELS) return true
  if (cov >= ACCEPT_COVERAGE) return true
  return strokes >= LENIENT_STROKES && cov >= LENIENT_COVERAGE
}

/** the characters a player has to write (whitespace skipped) */
export function traceChars(text: string | undefined | null): string[] {
  if (typeof text !== 'string') return []
  return [...text].filter(c => c.trim() !== '')
}

/** indices of glyph pixels, optionally thinned to every `step`-th one (for test hooks / debug overlays) */
export function maskPoints(mask: ArrayLike<number>, width: number, step = 1): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const x = i % width
    const y = Math.floor(i / width)
    if (x % step === 0 && y % step === 0) out.push([x, y])
  }
  return out
}
