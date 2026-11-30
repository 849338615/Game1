/**
 * npm run assets:build [-- --force] [--only image,video,audio] [--no-report] [--report-only] [--jobs N]
 *
 * Processes raw generated files dropped into assets/src/ (mirroring the public/ path, any image / video /
 * audio extension: e.g. assets/src/assets/img/302/v_302_bed.png → public/assets/img/302/v_302_bed.webp)
 * into game-ready files, produces derived clips (reverse / ping-pong / retime / grade, with trim and colour grade)
 * from real sources, removes
 * built paths from public/assets/.placeholders.json, and writes docs/reports/frame-match.md.
 * Rebuilds only what changed (raw file, clip duration/region/kind, or processing version), unless --force.
 */
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative } from 'node:path'
import { clipContexts, deriveOrder, deriveSource } from './lib/clips'
import { loadContent } from './lib/content'
import { x264Args } from './lib/ffmpeg'
import { frameMatch, frameMatchMarkdown } from './lib/framematch'
import { IMAGE_CROP_POSITION, buildAudio, buildCutAudio, buildImage, buildVideo, loudnessTarget, matchLoopToStill } from './lib/build-media'
import { audioCutFor, audioPrerollFor, renderPreroll, resolveCutSrc } from './lib/derived-audio'
import { RETOUCH_VERSION, compositeBaseFor, retouchFor, retouchVideo, videoRetouchFor } from './lib/retouch'
import { isPlaceholder, readManifest, writeManifest } from './lib/manifest'
import { isMono, positionalSoundIds } from './lib/ph-audio'
import { renderDerived } from './lib/ph-video'
import { ASSETS_DIR, RAW_DIR, REPORTS_DIR, ROOT, dirExists, fileStat, mediaTypeOf, normalizeWebPath, publicFile, stripExt } from './lib/paths'
import { createLimiter, defaultConcurrency, hasCommand, signature } from './lib/proc'
import { categoryOf, collectAssetRefs, groupAssetRefs, type AssetGroup } from './lib/refs'

const BUILD_VERSION = 1
/** Bump when the loop brightness match changes, so every loop is rebuilt and matched again. */
const LOOP_MATCH_VERSION = 1
const STATE_FILE = join(RAW_DIR, '.build-state.json')

const argv = process.argv.slice(2)
const has = (f: string) => argv.includes(f)
const force = has('--force')
const reportOnly = has('--report-only')
const noReport = has('--no-report')
const onlyArg = argv.find(a => a.startsWith('--only='))?.slice(7) ?? (argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : undefined)
const only = onlyArg ? new Set(onlyArg.split(',').map(s => s.trim())) : null
const jobsArg = argv.find(a => a.startsWith('--jobs='))?.slice(7) ?? (argv.includes('--jobs') ? argv[argv.indexOf('--jobs') + 1] : undefined)
const jobs = Math.max(1, parseInt(jobsArg ?? '', 10) || defaultConcurrency())

interface StateEntry { raw: string; sig: string; built: string }
type State = Record<string, StateEntry>

/** Clip ids the asset manifest records as region crops (assets/manifest/video.json entries with a non-null region). */
function regionCropIds(): Set<string> {
  try {
    const m = JSON.parse(readFileSync(join(ASSETS_DIR, 'manifest', 'video.json'), 'utf8')) as Record<string, { region?: unknown }>
    return new Set(Object.entries(m).filter(([, v]) => Array.isArray(v?.region)).map(([k]) => k))
  } catch {
    return new Set()
  }
}

function readState(): State {
  try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as State } catch { return {} }
}

function walk(dir: string): string[] {
  let names: string[]
  try { names = readdirSync(dir) } catch { return [] }
  return names.flatMap(n => {
    if (n.startsWith('.')) return []
    const p = join(dir, n)
    try { return statSync(p).isDirectory() ? walk(p) : [p] } catch { return [] }
  })
}

async function main() {
  const t0 = Date.now()
  if (!(await hasCommand('ffmpeg'))) console.warn('warning: ffmpeg not found; videos, audio and the frame-match report are skipped.')
  const ffmpegOk = await hasCommand('ffmpeg')
  const content = loadContent()
  if (content.parseErrors.length || content.schemaErrors.length) console.warn('warning: content has errors (run npm run check:content); building what can be resolved.')
  const { bundle, sources } = content
  const groups = groupAssetRefs(collectAssetRefs(bundle, sources))
  const groupByPath = new Map(groups.map(g => [g.path, g]))
  const manifest = readManifest()
  const state = readState()
  const positional = positionalSoundIds(bundle)
  const contexts = clipContexts(bundle)

  // ---------------------------------------------------------------- index raw files by public path without extension
  const rawIndex = new Map<string, string[]>()
  const rawFiles = dirExists(RAW_DIR) ? walk(RAW_DIR).filter(f => mediaTypeOf(f) !== 'other') : []
  for (const f of rawFiles) {
    const rel = relative(RAW_DIR, f).replace(/\\/g, '/')
    for (const key of [stripExt(rel), 'assets/' + stripExt(rel)]) {
      const list = rawIndex.get(key) ?? []
      list.push(f)
      rawIndex.set(key, list)
    }
  }
  const usedRaw = new Set<string>()
  const findRaw = (g: AssetGroup): string | null => {
    const cat = categoryOf(g.primary.role)
    const cands = (rawIndex.get(stripExt(g.path)) ?? []).filter(f => {
      const t = mediaTypeOf(f)
      return cat === 'video' ? t === 'video' : cat === 'audio' ? t === 'audio' || t === 'video' : t === 'image'
    })
    if (!cands.length) {
      // a composite still (two patch edits shown together) is built from another raw plus its retouch ops
      const base = cat === 'image' ? compositeBaseFor(g.path) : undefined
      const abs = base ? resolveCutSrc(base) : null
      if (abs && fileStat(abs)) { usedRaw.add(abs); return abs }
      return null
    }
    cands.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    usedRaw.add(cands[0]!)
    return cands[0]!
  }

  const stats = { built: { image: 0, video: 0, audio: 0, derived: 0 }, upToDate: 0, failed: [] as string[], warnings: [] as string[] }
  const wanted = (k: 'image' | 'video' | 'audio') => !only || only.has(k)

  /** write via a temp name, then record: drop from the placeholder manifest, update build state */
  const commit = async (webPath: string, raw: string, sig: string, fn: (out: string) => Promise<void>) => {
    const out = publicFile(webPath)
    const ext = extname(out)
    const part = join(dirname(out), `.${basename(out, ext)}.build-${process.pid}${ext}`)
    mkdirSync(dirname(out), { recursive: true })
    try {
      await fn(part)
      renameSync(part, out)
      delete manifest.files[webPath]
      state[webPath] = { raw: relative(ROOT, raw).replace(/\\/g, '/'), sig, built: new Date().toISOString() }
      return true
    } catch (e) {
      try { unlinkSync(part) } catch { /* not created */ }
      stats.failed.push(`${webPath} (from ${relative(ROOT, raw)}): ${(e as Error).message.split('\n').slice(0, 3).join(' | ')}`)
      return false
    }
  }
  const needsBuild = (webPath: string, sig: string) => {
    if (force) return true
    const st = fileStat(publicFile(webPath))
    if (!st || isPlaceholder(manifest, webPath, st)) return true
    if (state[webPath]?.sig !== sig) return true
    stats.upToDate++
    return false
  }
  const rawSig = (raw: string) => { const s = fileStat(raw); return s ? `${s.size}:${s.mtimeMs}` : 'none' }

  const imgLimit = createLimiter(Math.max(2, jobs))
  const limit = createLimiter(jobs)
  const tasks: Promise<unknown>[] = []
  const videoDone = new Map<string, Promise<boolean>>()

  if (!reportOnly) {
    // ---------------------------------------------------------------- images, audio
    for (const g of groups) {
      const cat = categoryOf(g.primary.role)
      if (cat === 'video') continue
      const cut = cat === 'audio' ? audioCutFor(g.path) : undefined
      if (cut) {
        // cut from a longer raw (scripts/lib/derived-audio.ts): footsteps, the trimmed A01
        if (!wanted('audio') || !ffmpegOk) continue
        const src = resolveCutSrc(cut.src)
        if (!fileStat(src)) { stats.warnings.push(`${g.path}: cut source ${cut.src} is missing`); continue }
        usedRaw.add(src)
        const s = g.primary.sound
        const isVoice = g.primary.role === 'voice'
        const mono = isVoice ? true : s ? isMono(s, positional) : true
        const target = loudnessTarget(s?.bus ?? 'voice', isVoice)
        const sig = signature({ v: BUILD_VERSION, raw: rawSig(src), cut, mono, target })
        if (!needsBuild(g.path, sig)) continue
        tasks.push(limit(async () => {
          if (await commit(g.path, src, sig, out => buildCutAudio(cut, out, { target, mono }))) stats.built.audio++
        }))
        continue
      }
      const pre = cat === 'audio' ? audioPrerollFor(g.path) : undefined
      if (pre) {
        // a raw with a built pre-roll (scripts/lib/derived-audio.ts): V17's breath
        if (!wanted('audio') || !ffmpegOk) continue
        const src = resolveCutSrc(pre.src)
        if (!fileStat(src)) { stats.warnings.push(`${g.path}: pre-roll source ${pre.src} is missing`); continue }
        usedRaw.add(src)
        const isVoice = g.primary.role === 'voice'
        const s = g.primary.sound
        const mono = isVoice ? true : s ? isMono(s, positional) : true
        const target = loudnessTarget(s?.bus ?? 'voice', isVoice)
        const sig = signature({ v: BUILD_VERSION, raw: rawSig(src), pre, mono, target })
        if (!needsBuild(g.path, sig)) continue
        tasks.push(limit(async () => {
          if (await commit(g.path, src, sig, async out => {
            const wav = out.replace(/(\.[a-z0-9]+)$/i, '.pre.wav')
            try {
              await renderPreroll(pre, wav)
              await buildAudio(wav, out, { target, mono, loop: false })
            } finally {
              try { unlinkSync(wav) } catch { /* not written */ }
            }
          })) stats.built.audio++
        }))
        continue
      }
      const raw = findRaw(g)
      if (!raw) continue
      if (cat === 'audio') {
        if (!wanted('audio') || !ffmpegOk) continue
        const s = g.primary.sound
        const isVoice = g.primary.role === 'voice'
        const mono = isVoice ? true : s ? isMono(s, positional) : true
        const target = loudnessTarget(s?.bus ?? 'voice', isVoice)
        const loop = !!s?.loop
        const sig = signature({ v: BUILD_VERSION, raw: rawSig(raw), mono, target, loop })
        if (!needsBuild(g.path, sig)) continue
        tasks.push(limit(async () => {
          if (await commit(g.path, raw, sig, out => buildAudio(raw, out, { target, mono, loop }).then(() => undefined))) stats.built.audio++
        }))
      } else {
        if (!wanted('image')) continue
        const retouch = retouchFor(g.path)
        const sig = signature({ v: BUILD_VERSION, raw: rawSig(raw), role: g.primary.role, crop: IMAGE_CROP_POSITION, ...(retouch ? { retouch, rv: RETOUCH_VERSION } : {}) })
        if (!needsBuild(g.path, sig)) continue
        tasks.push(imgLimit(async () => {
          if (await commit(g.path, raw, sig, out => buildImage(raw, out, g.primary.role, retouch))) stats.built.image++
        }))
      }
    }

    // ---------------------------------------------------------------- videos (sources first, then derived)
    // stills first: loops are matched to their built still
    await Promise.all(tasks)
    /** match a built loop's frame 0 to its still (see matchLoopToStill) */
    const matchLoop = async (clipId: string, out: string) => {
      const ctx = contexts.get(clipId)
      const still = ctx?.baseStill ? publicFile(ctx.baseStill) : null
      if (!still || !fileStat(still)) return
      const g = await matchLoopToStill(out, still, ctx!.region)
      if (g) stats.warnings.push(`${clipId}: loop brightness matched to its still (×${g.map(v => v.toFixed(3)).join(' / ')})`)
    }
    if (wanted('video') && ffmpegOk) {
      const { order } = deriveOrder(bundle.clips)
      const regionCrops = regionCropIds()
      const clipById = new Map(bundle.clips.map(c => [c.id, c]))
      const seen = new Set<string>()
      for (const clip of order) {
        const path = normalizeWebPath(clip.file)
        if (!path || seen.has(path)) continue
        seen.add(path)
        const g = groupByPath.get(path)
        const ctx = contexts.get(clip.id)
        if (!g || !ctx) continue
        const raw = findRaw(g)
        if (raw) {
          const rawCrop = regionCrops.has(clip.id)
          const vRetouch = videoRetouchFor(path)
          const sig = signature({ v: BUILD_VERSION, raw: rawSig(raw), dur: clip.duration, region: ctx.region, loop: clip.kind === 'loop', ...(rawCrop ? { rawCrop } : {}), ...(vRetouch ? { retouch: vRetouch, rv: RETOUCH_VERSION } : {}), ...(clip.kind === 'loop' ? { match: LOOP_MATCH_VERSION } : {}) })
          if (!needsBuild(path, sig)) continue
          videoDone.set(path, limit(async () => {
            const ok = await commit(path, raw, sig, async out => {
              const r = await buildVideo(raw, out, { duration: clip.duration, region: ctx.region, loop: clip.kind === 'loop', rawCrop })
              if (Math.abs(r.factor - 1) > 0.25) stats.warnings.push(`${clip.id}: raw clip retimed by ×${r.factor.toFixed(2)} to fit ${clip.duration}s`)
              if (vRetouch) {
                // frame-by-frame clean-up of the built clip (scripts/lib/retouch.ts), then replace it
                const cleaned = out.replace(/(\.[a-z0-9]+)$/i, '.rt$1')
                try {
                  await retouchVideo(out, cleaned, vRetouch)
                  renameSync(cleaned, out)
                } finally {
                  try { unlinkSync(cleaned) } catch { /* renamed */ }
                }
              }
              if (clip.kind === 'loop') await matchLoop(clip.id, out)
            })
            if (ok) stats.built.video++
            return ok
          }))
          continue
        }
        // derived clip without its own raw: build from the real source output
        const d = deriveSource(clip)
        const src = d ? clipById.get(d.source) : undefined
        const srcPath = src ? normalizeWebPath(src.file) : null
        if (!d || !srcPath || srcPath === path) continue
        const pending = videoDone.get(srcPath)
        const srcSt = fileStat(publicFile(srcPath))
        if (!pending && (!srcSt || isPlaceholder(manifest, srcPath, srcSt))) continue // source is still a placeholder
        videoDone.set(path, (async () => {
          if (pending && !(await pending)) return false
          const st = fileStat(publicFile(srcPath))
          if (!st || isPlaceholder(manifest, srcPath, st)) return false
          const grade = clip.derive?.grade
          const trim = clip.derive?.trim
          const loop = clip.kind === 'loop'
          const sig = signature({ v: BUILD_VERSION, src: `${st.size}:${st.mtimeMs}`, op: d.op, dur: clip.duration, ...(grade ? { grade } : {}), ...(trim ? { trim } : {}), ...(loop ? { loop, fit: 3, match: LOOP_MATCH_VERSION } : {}) })
          if (!needsBuild(path, sig)) return true
          return limit(async () => {
            const ok = await commit(path, publicFile(srcPath), sig, async out => {
              await renderDerived({ op: d.op, src: publicFile(srcPath), out, duration: clip.duration, grade, trim, loop, enc: x264Args({ crf: 20, preset: 'medium' }) })
              if (loop) await matchLoop(clip.id, out)
            })
            if (ok) stats.built.derived++
            return ok
          })
        })())
      }
    }
    await Promise.all([...tasks, ...videoDone.values()])

    const unmatched = rawFiles.filter(f => !usedRaw.has(f))
    for (const f of unmatched) stats.warnings.push(`raw file not referenced by content: ${relative(ROOT, f)}`)
    writeManifest(manifest)
    mkdirSync(dirname(STATE_FILE), { recursive: true })
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 1) + '\n')
    const b = stats.built
    console.log(`assets:build: ${rawFiles.length} raw file(s); built ${b.image} images, ${b.video} videos, ${b.derived} derived clips, ${b.audio} audio; ${stats.upToDate} up to date (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
    if (!rawFiles.length) console.log(`  (drop generated files into ${relative(ROOT, RAW_DIR)}/ mirroring their public/ path, e.g. assets/src/assets/img/302/v_302_bed.png)`)
    for (const w of stats.warnings) console.warn('  warning: ' + w)
  }

  // ---------------------------------------------------------------- frame-match report
  if (!noReport && ffmpegOk) {
    const rows = await frameMatch(bundle, manifest, jobs)
    mkdirSync(REPORTS_DIR, { recursive: true })
    const file = join(REPORTS_DIR, 'frame-match.md')
    writeFileSync(file, frameMatchMarkdown(rows))
    const poor = rows.filter(r => r.checks.some(c => c.ssim !== null && (c.label.startsWith('seam') ? c.ssim < 0.9 : c.ssim < 0.8)))
    console.log(`frame-match: ${rows.length} clips checked, ${poor.length} poor → ${relative(ROOT, file)}`)
    for (const r of poor) console.log(`  POOR ${r.clip}: ${r.checks.map(c => `${c.label} ${c.ssim?.toFixed(3) ?? '—'}`).join(', ')}`)
  }

  if (stats.failed.length) {
    console.error(`${stats.failed.length} asset(s) failed:\n` + stats.failed.map(f => '  ' + f).join('\n'))
    process.exitCode = 1
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
