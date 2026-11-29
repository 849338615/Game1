/**
 * Web fonts for handwriting / print hands. Each game.hands entry names a font family; its file is the subset WOFF2
 * the font script writes to public/fonts/<font>.woff2. The @font-face rules are generated from content, so adding
 * a hand needs no code change. Fonts are warmed at boot so documents never flash a fallback face (font-display: block
 * keeps text invisible for the short load instead of swapping faces mid-read). This is the only place @font-face rules
 * are defined; the UI's stylesheets only reference the families.
 */
import type { Hand } from '../content/schema'
import { assetUrl } from './assets'

/**
 * Characters a hand's font draws wrongly, taken from another bundled hand font under the same family name: a later
 * @font-face whose unicode-range covers a character is tried first (CSS Fonts §4.5). LongCang draws 时 as 時, 韩 as 韓
 * and 敏 malformed; Ma Shan Zheng is the closest brush hand among the bundled fonts (scaled to LongCang's size). The
 * fix applies only when the replacement font is itself a hand's font, so its subset file exists.
 */
export const GLYPH_FIXES: Readonly<Record<string, readonly { font: string; chars: string; sizeAdjust?: number }[]>> = {
  LongCang: [{ font: 'MaShanZheng', chars: '时韩敏', sizeAdjust: 90 }],
}

function unicodeRange(chars: string): string {
  return [...new Set(chars)].map(c => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join(',')
}

export function fontFaceCss(hands: readonly Hand[]): string {
  const seen = new Set<string>()
  const rules: string[] = []
  const safe = (f: unknown): f is string => typeof f === 'string' && /^[\w -]+$/.test(f)
  const fonts = new Set(hands.map(h => h?.font).filter(safe))
  for (const h of hands) {
    const font = h?.font
    if (!safe(font) || seen.has(font)) continue
    seen.add(font)
    rules.push(`@font-face{font-family:"${font}";src:url("${assetUrl(`fonts/${font}.woff2`)}") format("woff2");font-display:block;}`)
    for (const fix of GLYPH_FIXES[font] ?? []) {
      if (!fonts.has(fix.font) || !safe(fix.font) || !fix.chars) continue
      const size = fix.sizeAdjust && fix.sizeAdjust > 0 ? `size-adjust:${fix.sizeAdjust}%;` : ''
      rules.push(`@font-face{font-family:"${font}";src:url("${assetUrl(`fonts/${fix.font}.woff2`)}") format("woff2");unicode-range:${unicodeRange(fix.chars)};${size}font-display:block;}`)
    }
  }
  return rules.join('\n')
}

export function installFonts(hands: readonly Hand[]): void {
  if (typeof document === 'undefined') return
  const css = fontFaceCss(hands)
  if (!css) return
  const style = document.createElement('style')
  style.dataset.dorm7 = 'fonts'
  style.textContent = css
  document.head.appendChild(style)
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (!fonts?.load) return
  for (const h of hands) {
    if (!h?.font) continue
    fonts.load(`1em "${h.font}"`).catch(() => console.warn(`[fonts] could not load ${h.font}`))
    // the glyph-fix faces load only for their own characters
    for (const fix of GLYPH_FIXES[h.font] ?? []) fonts.load(`1em "${h.font}"`, fix.chars).catch(() => {})
  }
}
