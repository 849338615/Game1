/**
 * Web fonts for handwriting / print hands. Each game.hands entry names a font family; its file is the subset WOFF2
 * the font script writes to public/fonts/<font>.woff2. The @font-face rules are generated from content, so adding
 * a hand needs no code change. Fonts are warmed at boot so documents never flash a fallback face (font-display: block
 * keeps text invisible for the short load instead of swapping faces mid-read). This is the only place @font-face rules
 * are defined; the UI's stylesheets only reference the families.
 */
import type { Hand } from '../content/schema'
import { assetUrl } from './assets'

export function fontFaceCss(hands: readonly Hand[]): string {
  const seen = new Set<string>()
  const rules: string[] = []
  for (const h of hands) {
    const font = h?.font
    if (!font || seen.has(font) || !/^[\w -]+$/.test(font)) continue
    seen.add(font)
    rules.push(`@font-face{font-family:"${font}";src:url("${assetUrl(`fonts/${font}.woff2`)}") format("woff2");font-display:block;}`)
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
  }
}
