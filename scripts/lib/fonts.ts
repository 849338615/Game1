/** Font sources (all SIL OFL) and the character set the game needs. */

export interface FontSource {
  /** cached file name under assets/fonts-src/ */
  file: string
  /** direct download URLs, tried in order */
  urls: string[]
  /** npm packages to try if every URL fails (only used if the tarball holds a complete font) */
  npm: { pkg: string; pattern: RegExp }[]
  /** pin variable-font axes (keeps the subset small) */
  axes?: Record<string, number>
  family: string
}

const GF = (path: string) => [
  `https://raw.githubusercontent.com/google/fonts/main/ofl/${path}`,
  `https://github.com/google/fonts/raw/main/ofl/${path}`,
]

/** Keyed by the font name used in content/game.json hands[].font (normalized: lower case, no spaces/dashes). */
export const FONT_SOURCES: Record<string, FontSource> = {
  lxgwwenkai: {
    family: 'LXGW WenKai',
    file: 'LXGWWenKai-Regular.ttf',
    urls: [
      'https://github.com/lxgw/LxgwWenKai/releases/latest/download/LXGWWenKai-Regular.ttf',
      'https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/fonts/TTF/LXGWWenKai-Regular.ttf',
      'https://github.com/lxgw/LxgwWenKai/releases/download/v1.520/LXGWWenKai-Regular.ttf',
    ],
    npm: [{ pkg: 'lxgw-wenkai-webfont', pattern: /lxgwwenkai-regular\.(ttf|woff2?)$/i }, { pkg: 'lxgw-wenkai-screen-webfont', pattern: /regular\.(ttf|woff2?)$/i }],
  },
  mashanzheng: {
    family: 'Ma Shan Zheng',
    file: 'MaShanZheng-Regular.ttf',
    urls: GF('mashanzheng/MaShanZheng-Regular.ttf'),
    npm: [{ pkg: '@fontsource/ma-shan-zheng', pattern: /\.(ttf|woff2?)$/i }],
  },
  zhimangxing: {
    family: 'Zhi Mang Xing',
    file: 'ZhiMangXing-Regular.ttf',
    urls: GF('zhimangxing/ZhiMangXing-Regular.ttf'),
    npm: [{ pkg: '@fontsource/zhi-mang-xing', pattern: /\.(ttf|woff2?)$/i }],
  },
  longcang: {
    family: 'Long Cang',
    file: 'LongCang-Regular.ttf',
    urls: GF('longcang/LongCang-Regular.ttf'),
    npm: [{ pkg: '@fontsource/long-cang', pattern: /\.(ttf|woff2?)$/i }],
  },
  liujianmaocao: {
    family: 'Liu Jian Mao Cao',
    file: 'LiuJianMaoCao-Regular.ttf',
    urls: GF('liujianmaocao/LiuJianMaoCao-Regular.ttf'),
    npm: [{ pkg: '@fontsource/liu-jian-mao-cao', pattern: /\.(ttf|woff2?)$/i }],
  },
  notoserifsc: {
    family: 'Noto Serif SC',
    file: 'NotoSerifSC-VF.ttf',
    urls: GF('notoserifsc/NotoSerifSC%5Bwght%5D.ttf'),
    npm: [{ pkg: '@fontsource/noto-serif-sc', pattern: /400-normal\.(ttf|woff2?)$/i }],
    axes: { wght: 400 },
  },
  /** Xiaolai (小赖字体, lxgw, SIL OFL 1.1): the forum poster's hand (`cheng`, font name "XiaolaiSC"); the complete TTF ships in an npm package */
  xiaolaisc: {
    family: 'Xiaolai SC',
    file: 'XiaolaiSC-Regular.ttf',
    urls: [
      'https://cdn.jsdelivr.net/npm/@proj-airi/font-xiaolai/dist/files/XiaolaiSC-Regular.ttf',
      'https://unpkg.com/@proj-airi/font-xiaolai/dist/files/XiaolaiSC-Regular.ttf',
    ],
    npm: [{ pkg: '@proj-airi/font-xiaolai', pattern: /XiaolaiSC-Regular\.ttf$/i }],
  },
}

export const normalizeFontName = (s: string) => s.toLowerCase().replace(/[\s_\-]/g, '')

export function fontSourceFor(name: string): FontSource | undefined {
  return FONT_SOURCES[normalizeFontName(name)]
}

/** Punctuation that must always be present (Chinese and ASCII), plus digits. */
export const BASE_CHARS = '，。！？“”‘’：；、…—《》（）·「」『』【】〔〕～￥％＃＠＆＊＋－／＝　'
  + ' 0123456789!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'

/**
 * Every character the fonts must cover: all characters of all string values in the content files
 * (ids and paths contribute only ASCII), without ASCII letters (no English in the game) and control chars,
 * plus BASE_CHARS. Returned sorted by code point.
 */
export function contentCharset(values: unknown[]): string {
  const set = new Set<string>()
  const visit = (v: unknown, depth: number) => {
    if (depth > 64) return
    if (typeof v === 'string') { for (const ch of v) set.add(ch); return }
    if (Array.isArray(v)) { for (const x of v) visit(x, depth + 1); return }
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { for (const ch of k) set.add(ch); visit(x, depth + 1) }
  }
  for (const v of values) visit(v, 0)
  for (const ch of BASE_CHARS) set.add(ch)
  const chars = [...set].filter(ch => !/^[A-Za-z]$/.test(ch) && !/^[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]$/.test(ch))
  return chars.sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!).join('')
}
