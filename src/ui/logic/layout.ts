/** Layout helpers for the document reader and other fitted boxes. */
import type { Doc } from '../../content/schema'

export type Paper = Doc['paper']

/** width / height of each paper type */
export const PAPER_ASPECT: Readonly<Record<Paper, number>> = {
  laminated: 0.72,
  lined: 0.74,
  ledger: 1.46,
  plain: 0.72,
  form: 0.72,
  old: 0.76,
  photo: 1.24,
  card: 1.58,
  screen: 1.333,
  /** a torn-off note (the window slip): small and landscape */
  slip: 1.6,
}

/** largest on-screen width per paper (small things stay small) */
export const PAPER_MAX_W: Readonly<Partial<Record<Paper, number>>> = {
  card: 760,
  photo: 920,
  screen: 1000,
  ledger: 1180,
  slip: 620,
}

export function paperMaxW(p: string | undefined): number {
  return (p && (PAPER_MAX_W as Record<string, number>)[p]) || 1180
}

export function paperAspect(p: string | undefined): number {
  return (p && (PAPER_ASPECT as Record<string, number>)[p]) || PAPER_ASPECT.plain
}

/** largest box of the given aspect (w/h) inside avail, capped at maxW */
export function fitBox(availW: number, availH: number, aspect: number, maxW = Infinity): { w: number; h: number } {
  const aw = Math.max(1, Number.isFinite(availW) ? availW : 1)
  const ah = Math.max(1, Number.isFinite(availH) ? availH : 1)
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1
  let w = Math.min(aw, maxW)
  let h = w / a
  if (h > ah) {
    h = ah
    w = h * a
  }
  return { w: Math.floor(w), h: Math.floor(h) }
}

export type Release = 'tap' | 'next' | 'prev' | 'none'

/**
 * Classify the end of a pointer gesture on a paged surface.
 * Swiping left (negative dx) goes to the next page.
 */
export function classifyRelease(dx: number, dy: number, dtMs: number, width: number): Release {
  const adx = Math.abs(dx)
  const ady = Math.abs(dy)
  if (adx < 10 && ady < 10 && dtMs < 700) return 'tap'
  if (adx < ady * 1.2) return 'none'
  const fast = dtMs > 0 && adx / dtMs > 0.45 && adx > 30
  const far = adx > Math.max(60, width * 0.18)
  if (!fast && !far) return 'none'
  return dx < 0 ? 'next' : 'prev'
}

/** pages kept mounted in the document reader: the current page and its neighbours */
export function pageMounted(index: number, page: number, radius = 1): boolean {
  return Math.abs(index - page) <= radius
}

/** absolute placement of a positioned doc block (`at` in page fractions, `width` as a fraction); null = in the flow */
export function absPlacement(b: { at?: [number, number]; width?: number }): { left: string; top: string; width?: string } | null {
  const at = b.at
  if (!Array.isArray(at) || at.length !== 2 || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return null
  const pct = (v: number) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}%`
  const out: { left: string; top: string; width?: string } = { left: pct(at[0]), top: pct(at[1]) }
  if (typeof b.width === 'number' && Number.isFinite(b.width) && b.width > 0) out.width = pct(Math.min(1, b.width))
  return out
}

export const DOC_FX = ['tape', 'smear', 'offset', 'emboss', 'pencil'] as const

/** doc block fx → CSS classes (unknown values dropped) */
export function fxClasses(fx: readonly string[] | undefined): string[] {
  if (!Array.isArray(fx)) return []
  const out: string[] = []
  for (const f of fx) if ((DOC_FX as readonly string[]).includes(f) && !out.includes('fx-' + f)) out.push('fx-' + f)
  return out
}

/** ms a stroke-by-stroke ending line takes to write on: ~110 ms per character */
export function writeMs(text: string, perChar = 110): number {
  return Math.max(perChar, [...(text ?? '').replace(/\s+/g, '')].length * perChar)
}
