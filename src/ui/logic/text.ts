/** Text and style helpers shared by the UI components. */

const SERIF_FALLBACK = '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif'
const HAND_FALLBACK = '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Songti SC", serif'
export const UI_FONT = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif'

/** CSS font-family stack for a content hand's font name (as named in game.json hands) */
export function fontStack(font: string | undefined | null): string {
  const name = typeof font === 'string' ? font.replace(/["'\\;{}<>]/g, '').trim() : ''
  if (!name) return SERIF_FALLBACK
  const fallback = /serif|song|ming/i.test(name) ? SERIF_FALLBACK : HAND_FALLBACK
  return `"${name}", ${fallback}`
}

/** allow only plain CSS colour syntaxes from content */
export function safeColor(c: string | undefined | null): string | undefined {
  if (typeof c !== 'string') return undefined
  const s = c.trim()
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s
  if (/^(rgb|rgba|hsl|hsla)\(\s*[-\d.%\s,/]+\)$/i.test(s)) return s
  if (/^[a-z]{3,20}$/i.test(s)) return s
  return undefined
}

/** true when the string contains a Latin letter (players must never see one) */
export function hasLatin(s: string): boolean {
  return /[A-Za-z]/.test(s)
}

/** finite number or fallback, clamped */
export function num(v: unknown, fallback: number, lo = -Infinity, hi = Infinity): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.max(lo, Math.min(hi, n))
}
