/**
 * Frame-match report: SSIM between each transition / interaction clip's first and last frames and the stills
 * it must hand off from/to, plus the seam (first vs last frame) of every loop. Written to
 * docs/reports/frame-match.md so clips that will not hand off cleanly are caught before they reach the game.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ContentBundle } from '../../src/content/schema'
import { clipContexts, type ClipContext } from './clips'
import { cropFilter, parseSsim } from './ffmpeg'
import { assetStatus, type PlaceholderManifest } from './manifest'
import { fileStat, normalizeWebPath, publicFile } from './paths'
import { createLimiter, probeDuration, run } from './proc'

const CW = 720, CH = 540

export interface MatchRow {
  clip: string
  kind: string
  status: string
  checks: { label: string; still?: string; ssim: number | null; note?: string }[]
}

async function extractFrame(file: string, which: 'first' | 'last', out: string): Promise<boolean> {
  if (which === 'first') {
    const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-frames:v', '1', out], { timeoutMs: 120000 })
    return r.code === 0
  }
  const d = (await probeDuration(file)) ?? 1
  const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-sseof', (-Math.min(0.6, Math.max(0.05, d * 0.9))).toFixed(3), '-i', file, '-update', '1', out], { timeoutMs: 120000 })
  return r.code === 0
}

/** SSIM (luma) between a frame and a still (still cover-cropped to 4:3, optionally cropped to a region). */
async function ssim(frame: string, still: string, region: ClipContext['region'], stillIsFrame = false): Promise<number | null> {
  const s = stillIsFrame
    ? `scale=${CW}:${CH}`
    : `scale=1440:1080:force_original_aspect_ratio=increase,crop=1440:1080${region ? ',' + cropFilter(region) : ''},scale=${CW}:${CH}`
  const r = await run('ffmpeg', ['-hide_banner', '-i', frame, '-i', still, '-lavfi', `[0:v]scale=${CW}:${CH},format=gray[a];[1:v]${s},format=gray[b];[a][b]ssim`, '-f', 'null', '-'], { timeoutMs: 120000 })
  return r.code === 0 ? parseSsim(r.stderr) : null
}

export function grade(v: number | null, kind: 'still' | 'seam'): string {
  if (v === null) return 'n/a'
  const [ok, check] = kind === 'seam' ? [0.97, 0.9] : [0.9, 0.8]
  return v >= ok ? 'ok' : v >= check ? 'check' : 'POOR'
}

export async function frameMatch(bundle: ContentBundle, manifest: PlaceholderManifest, jobs = 3): Promise<MatchRow[]> {
  const contexts = clipContexts(bundle)
  const tmp = mkdtempSync(join(tmpdir(), 'dorm7-fm-'))
  const limit = createLimiter(jobs)
  let n = 0
  try {
    const rows = await Promise.all([...contexts.values()].filter(c => ['transition', 'interaction', 'loop'].includes(c.clip.kind)).map(ctx => limit(async (): Promise<MatchRow | null> => {
      const path = normalizeWebPath(ctx.clip.file)
      if (!path) return null
      const file = publicFile(path)
      const st = fileStat(file)
      const status = assetStatus(manifest, path, st)
      const row: MatchRow = { clip: ctx.clip.id, kind: ctx.clip.kind, status, checks: [] }
      if (!st) { row.checks.push({ label: 'file', ssim: null, note: 'missing' }); return row }
      const id = n++
      const first = join(tmp, `${id}-first.png`)
      const last = join(tmp, `${id}-last.png`)
      const okFirst = await extractFrame(file, 'first', first)
      const okLast = await extractFrame(file, 'last', last)
      if (!okFirst || !okLast) { row.checks.push({ label: 'decode', ssim: null, note: 'could not decode frames' }); return row }
      const stillCheck = async (label: string, frame: string, still: string | null, region: ClipContext['region']) => {
        if (!still) { row.checks.push({ label, ssim: null, note: 'no still resolved' }); return }
        const sf = publicFile(still)
        const sst = fileStat(sf)
        if (!sst) { row.checks.push({ label, still, ssim: null, note: 'still missing' }); return }
        row.checks.push({ label, still: `${still} (${assetStatus(manifest, still, sst)})`, ssim: await ssim(frame, sf, region) })
      }
      if (ctx.clip.kind === 'loop') {
        row.checks.push({ label: 'seam first↔last', ssim: await ssim(first, last, null, true) })
        await stillCheck('first↔still', first, ctx.baseStill, ctx.region)
      } else if (ctx.clip.derive) {
        row.checks.push({ label: 'derived', ssim: null, note: `from ${ctx.clip.derive.reverseOf ?? ctx.clip.derive.pingpongOf ?? ctx.clip.derive.retimeOf ?? ctx.clip.derive.gradeOf}` })
        await stillCheck('first↔from', first, ctx.fromStill, null)
        await stillCheck('last↔to', last, ctx.toStill, null)
      } else {
        await stillCheck('first↔from', first, ctx.fromStill, null)
        await stillCheck('last↔to', last, ctx.toStill, null)
      }
      return row
    })))
    return rows.filter((r): r is MatchRow => r !== null)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export function frameMatchMarkdown(rows: MatchRow[]): string {
  const md: string[] = []
  const poor = rows.filter(r => r.checks.some(c => grade(c.ssim, c.label.startsWith('seam') ? 'seam' : 'still') === 'POOR'))
  md.push('# Frame-match report', '', `Generated by \`npm run assets:build\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Do not edit by hand.`, '')
  md.push('SSIM (luma, 720×540) between clip frames and the stills they hand off to. Stills: ok ≥ 0.90, check ≥ 0.80. Loop seams: ok ≥ 0.97, check ≥ 0.90. The engine crossfades 100–250 ms at both ends, so "check" usually still looks clean; "POOR" needs a regenerated clip or a colour-match pass.', '')
  md.push(`${rows.length} clips checked; ${poor.length} with a POOR match.`, '')
  md.push('| Clip | Kind | File | Check | Still | SSIM | Grade |', '|---|---|---|---|---|---:|---|')
  for (const r of rows) {
    for (const c of r.checks) {
      md.push(`| \`${r.clip}\` | ${r.kind} | ${r.status} | ${c.label} | ${c.still ? `\`${c.still}\`` : c.note ?? ''} | ${c.ssim === null ? '—' : c.ssim.toFixed(3)} | ${c.ssim === null ? (c.note ?? 'n/a') : grade(c.ssim, c.label.startsWith('seam') ? 'seam' : 'still')} |`)
    }
  }
  md.push('')
  return md.join('\n')
}
