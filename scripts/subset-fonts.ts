/**
 * npm run fonts [-- --force] [--all]
 *
 * Downloads the full open-licensed fonts once into assets/fonts-src/ (git-ignored), then subsets each one
 * to every character used by the content (+ digits and punctuation) and writes
 * public/fonts/<HandFont>.woff2 for every font named in content/game.json hands[].font.
 *   --force  re-subset even if the character set did not change
 *   --all    also build the known fonts that no hand uses yet
 * Sources: GitHub (LXGW WenKai releases, google/fonts); npm tarballs are tried when GitHub is blocked.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import subsetFont from 'subset-font'
import { cmapCodepoints, isFontFile, isSfnt } from './lib/cmap'
import { loadContent } from './lib/content'
import { FONT_SOURCES, contentCharset, fontSourceFor, normalizeFontName, type FontSource } from './lib/fonts'
import { ASSETS_DIR, PUBLIC_DIR, ROOT } from './lib/paths'
import { run, sha1 } from './lib/proc'

const argv = process.argv.slice(2)
const force = argv.includes('--force')
const buildAll = argv.includes('--all')
const SRC_DIR = join(ASSETS_DIR, 'fonts-src')
const OUT_DIR = join(PUBLIC_DIR, 'fonts')
const STAMP = join(OUT_DIR, '.subset.json')

interface Stamp { chars: string; count: number; source: string; bytes: number; missing: string }

async function curl(url: string, out: string): Promise<boolean> {
  const r = await run('curl', ['-fsSL', '--retry', '2', '--connect-timeout', '20', '--max-time', '600', '-o', out, url], { timeoutMs: 660000 })
  if (r.code === -1 && /ENOENT/.test(r.stderr)) {
    // no curl: Node fetch (respects HTTPS_PROXY only when NODE_USE_ENV_PROXY is set)
    try {
      const res = await fetch(url, { redirect: 'follow' })
      if (!res.ok) return false
      writeFileSync(out, Buffer.from(await res.arrayBuffer()))
      return true
    } catch {
      return false
    }
  }
  return r.code === 0
}

async function probe(url: string): Promise<string> {
  const r = await run('curl', ['-sS', '-o', '/dev/null', '-I', '-L', '--max-time', '15', '-w', '%{http_code}', url], { timeoutMs: 20000 })
  return r.stdout.trim() || `error ${r.stderr.trim().split('\n').pop() ?? ''}`
}

/** sfnt bytes for any font container (woff/woff2 are converted through harfbuzz). */
async function toSfnt(buf: Buffer): Promise<Buffer | null> {
  if (isSfnt(buf)) return buf
  try { return await subsetFont(buf, null, { keepAllGlyphs: true, targetFormat: 'sfnt' }) } catch { return null }
}

function coverage(sfnt: Buffer, chars: string): { covered: number; missing: string[] } {
  const cps = cmapCodepoints(sfnt)
  const missing: string[] = []
  let covered = 0
  for (const ch of chars) {
    if (ch === ' ' || ch === '　') { covered++; continue }
    if (cps.has(ch.codePointAt(0)!)) covered++
    else missing.push(ch)
  }
  return { covered, missing }
}

/** Fetch the full font into assets/fonts-src/ (once). Returns the cached path or null. */
async function fetchSource(name: string, src: FontSource, chars: string): Promise<string | null> {
  mkdirSync(SRC_DIR, { recursive: true })
  const dest = join(SRC_DIR, src.file)
  if (existsSync(dest) && statSync(dest).size > 1000 && isFontFile(readFileSync(dest))) return dest
  const part = dest + '.part'
  for (const url of src.urls) {
    process.stdout.write(`  ${name}: downloading ${url} … `)
    if (await curl(url, part) && existsSync(part) && isFontFile(readFileSync(part))) {
      renameSync(part, dest)
      console.log(`${(statSync(dest).size / 1048576).toFixed(1)} MB`)
      return dest
    }
    console.log('failed')
  }
  // npm fallback: only usable when the tarball contains a complete font (split unicode-range chunks are rejected)
  for (const { pkg, pattern } of src.npm) {
    const tmp = mkdtempSync(join(tmpdir(), 'dorm7-font-'))
    try {
      process.stdout.write(`  ${name}: trying npm ${pkg} … `)
      const meta = await run('curl', ['-fsSL', '--max-time', '30', `https://registry.npmjs.org/${pkg.replace('/', '%2f')}/latest`], { timeoutMs: 40000 })
      const tarball = meta.code === 0 ? (JSON.parse(meta.stdout).dist?.tarball as string | undefined) : undefined
      if (!tarball || !(await curl(tarball, join(tmp, 'pkg.tgz')))) { console.log('unavailable'); continue }
      const x = await run('tar', ['-xzf', join(tmp, 'pkg.tgz'), '-C', tmp], { timeoutMs: 300000 })
      if (x.code !== 0) { console.log('cannot extract'); continue }
      const files = walk(tmp).filter(f => pattern.test(f))
      let best: { file: string; covered: number; sfnt: Buffer } | null = null
      for (const f of files) {
        const sfnt = await toSfnt(readFileSync(f))
        if (!sfnt) continue
        const c = coverage(sfnt, chars)
        if (!best || c.covered > best.covered) best = { file: f, covered: c.covered, sfnt }
      }
      const total = [...chars].length
      if (best && best.covered / total >= 0.9) {
        writeFileSync(dest, best.sfnt)
        console.log(`using ${relative(tmp, best.file)} (${best.covered}/${total} characters)`)
        return dest
      }
      console.log(best ? `only split files (best covers ${best.covered}/${total} characters)` : 'no font files')
    } catch (e) {
      console.log(`failed (${(e as Error).message})`)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  return null
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

function readStamp(): Record<string, Stamp> {
  try { return JSON.parse(readFileSync(STAMP, 'utf8')) as Record<string, Stamp> } catch { return {} }
}

async function main() {
  const content = loadContent()
  if (content.parseErrors.length) console.warn('warning: some content files are invalid JSON; their characters are not included')
  const chars = contentCharset([...Object.values(content.files), content.bundle.game?.strings ?? {}])
  const charsHash = sha1(chars).slice(0, 16)
  const hands = Array.isArray(content.bundle.game?.hands) ? content.bundle.game.hands : []
  const wanted = new Map<string, string>() // output name → normalized key
  for (const h of hands) if (h && typeof h.font === 'string' && h.font) wanted.set(h.font, normalizeFontName(h.font))
  if (buildAll) {
    const canonical: Record<string, string> = { lxgwwenkai: 'LXGWWenKai', mashanzheng: 'MaShanZheng', zhimangxing: 'ZhiMangXing', longcang: 'LongCang', liujianmaocao: 'LiuJianMaoCao', notoserifsc: 'NotoSerifSC', xiaolaisc: 'XiaolaiSC' }
    for (const k of Object.keys(FONT_SOURCES)) if (![...wanted.values()].includes(k)) wanted.set(canonical[k] ?? k, k)
  }
  console.log(`fonts: ${[...chars].length} characters from content; ${wanted.size} font(s): ${[...wanted.keys()].join(', ')}`)

  // network check (informational): which hosts answer
  const needDownload = [...wanted.values()].some(k => { const s = FONT_SOURCES[k]; return s && !existsSync(join(SRC_DIR, s.file)) })
  if (needDownload) {
    const hosts = ['https://raw.githubusercontent.com/google/fonts/main/README.md', 'https://github.com/lxgw/LxgwWenKai', 'https://registry.npmjs.org/subset-font/latest']
    const results = await Promise.all(hosts.map(async h => `${new URL(h).host} ${await probe(h)}`))
    console.log(`  network: ${results.join(', ')}`)
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const stamp = readStamp()
  const failures: string[] = []
  for (const [outName, key] of wanted) {
    const src = fontSourceFor(key)
    const out = join(OUT_DIR, `${outName}.woff2`)
    if (!src) {
      failures.push(`${outName}: no known source (add it to FONT_SOURCES in scripts/lib/fonts.ts)`)
      continue
    }
    const prev = stamp[outName]
    if (!force && prev && prev.chars === charsHash && existsSync(out)) {
      console.log(`  ${outName}: up to date (${(statSync(out).size / 1024).toFixed(0)} KB)`)
      continue
    }
    const file = await fetchSource(outName, src, chars)
    if (!file) {
      failures.push(`${outName}: could not download ${src.family}${existsSync(out) ? ' (kept the existing subset)' : ''}`)
      continue
    }
    const buf = readFileSync(file)
    const sfnt = await toSfnt(buf)
    const cov = sfnt ? coverage(sfnt, chars) : { covered: 0, missing: [] }
    let woff2: Buffer
    try {
      woff2 = await subsetFont(buf, chars, { targetFormat: 'woff2', ...(src.axes ? { variationAxes: src.axes } : {}) })
    } catch {
      woff2 = await subsetFont(buf, chars, { targetFormat: 'woff2' })
    }
    const tmp = out + '.part'
    writeFileSync(tmp, woff2)
    renameSync(tmp, out)
    stamp[outName] = { chars: charsHash, count: [...chars].length, source: src.file, bytes: woff2.length, missing: cov.missing.join('') }
    console.log(`  ${outName}: ${relative(ROOT, out)} ${(woff2.length / 1024).toFixed(0)} KB${cov.missing.length ? `; ${cov.missing.length} character(s) not in the font (system fallback): ${cov.missing.slice(0, 40).join('')}` : ''}`)
  }
  writeFileSync(STAMP, JSON.stringify(stamp, null, 1) + '\n')
  if (failures.length) {
    console.error('font errors:\n' + failures.map(f => '  ' + f).join('\n'))
    process.exitCode = 1
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
