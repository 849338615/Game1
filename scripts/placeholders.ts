/**
 * npm run placeholders [-- --force] [--prune] [--dry] [--only image,video,audio] [--jobs N]
 *
 * Generates a stand-in file for every asset the content references that does not exist under public/,
 * and records it in public/assets/.placeholders.json. Real files (anything not tracked there, or a tracked
 * file whose size/mtime changed) are never touched.
 *   --force   regenerate every tracked placeholder (real files are still never touched)
 *   --prune   delete tracked placeholders that the content no longer references
 *   --dry     only print the plan
 *   --only    limit to some categories (image = stills, depth maps and masks)
 *   --jobs    parallel ffmpeg jobs (default ≈ 0.75 × CPU cores)
 * Placeholders are regenerated automatically when their inputs change (view label/hotspots, clip duration,
 * the stills a clip is built from, …), so re-running after content edits keeps everything consistent.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import type { Clip, ClipGrade } from '../src/content/schema'
import { clipContexts, deriveOrder, deriveSource, type ClipContext } from './lib/clips'
import { loadContent } from './lib/content'
import { fileHash, isPlaceholder, readManifest, writeManifest, type PlaceholderManifest } from './lib/manifest'
import { audioPlanFor, positionalSoundIds, renderAudioPlaceholder } from './lib/ph-audio'
import { imageSpecFor, renderImagePlaceholder } from './lib/ph-images'
import { prepareFrame, renderDerived, renderFlicker, renderLoop, renderPushCrossfade } from './lib/ph-video'
import { PLACEHOLDER_MANIFEST, PUBLIC_DIR, fileStat, normalizeWebPath, publicFile } from './lib/paths'
import { createLimiter, defaultConcurrency, hasCommand, signature } from './lib/proc'
import { categoryOf, collectAssetRefs, conflictingCategories, groupAssetRefs, type AssetCategory, type AssetGroup } from './lib/refs'

/** Bump to regenerate every placeholder after a visual/encoding change in the generator. */
const GEN_VERSION = 3

interface Args { force: boolean; prune: boolean; dry: boolean; only: Set<string> | null; jobs: number }

function parseArgs(argv: string[]): Args {
  const a: Args = { force: false, prune: false, dry: false, only: null, jobs: defaultConcurrency() }
  for (let i = 0; i < argv.length; i++) {
    const s = argv[i]!
    if (s === '--force') a.force = true
    else if (s === '--prune') a.prune = true
    else if (s === '--dry' || s === '--dry-run') a.dry = true
    else if (s === '--only') a.only = new Set((argv[++i] ?? '').split(',').map(x => x.trim()).filter(Boolean))
    else if (s.startsWith('--only=')) a.only = new Set(s.slice(7).split(',').map(x => x.trim()).filter(Boolean))
    else if (s === '--jobs') a.jobs = Math.max(1, parseInt(argv[++i] ?? '', 10) || a.jobs)
    else if (s.startsWith('--jobs=')) a.jobs = Math.max(1, parseInt(s.slice(7), 10) || a.jobs)
    else if (s === '--help' || s === '-h') {
      console.log('usage: npm run placeholders [-- --force] [--prune] [--dry] [--only image,video,audio] [--jobs N]')
      process.exit(0)
    }
  }
  return a
}

type Group = 'image' | 'video' | 'audio'
const groupOf = (c: AssetCategory): Group => (c === 'video' ? 'video' : c === 'audio' ? 'audio' : 'image')

interface Job {
  path: string
  category: AssetCategory
  sig: string
  reason: 'missing' | 'changed' | 'force' | 'deleted'
  run: (out: string) => Promise<void>
}

const LOCK = join(dirname(PLACEHOLDER_MANIFEST), '.placeholders.lock')
let haveLock = false
function releaseLock() {
  if (haveLock) { try { unlinkSync(LOCK) } catch { /* gone */ } haveLock = false }
}
/** One generator at a time per project (several agents share the tree). Stale locks are taken over. */
function acquireLock(): boolean {
  mkdirSync(dirname(LOCK), { recursive: true })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(LOCK, String(process.pid), { flag: 'wx' })
      haveLock = true
      return true
    } catch {
      const pid = parseInt(readFileSync(LOCK, 'utf8'), 10)
      let alive = false
      try { if (pid > 0) { process.kill(pid, 0); alive = true } } catch { alive = false }
      if (alive) { console.error(`another placeholder run (pid ${pid}) is in progress; try again when it finishes.`); return false }
      try { unlinkSync(LOCK) } catch { /* raced */ }
    }
  }
  return false
}

/** Remove temp files left by a killed run (".name.part-<pid>.ext" whose process is gone). */
function cleanStaleParts(dir: string) {
  let names: string[]
  try { names = readdirSync(dir) } catch { return }
  for (const n of names) {
    const p = join(dir, n)
    let isDir = false
    try { isDir = statSync(p).isDirectory() } catch { continue }
    if (isDir) { cleanStaleParts(p); continue }
    const m = /^\..*\.(?:part|build)-(\d+)\.[^.]+$/.exec(n)
    if (!m) continue
    try { process.kill(Number(m[1]), 0) } catch { try { unlinkSync(p) } catch { /* ignore */ } }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const t0 = Date.now()
  if (!args.dry && !acquireLock()) { process.exitCode = 1; return }
  cleanStaleParts(join(PUBLIC_DIR, 'assets'))
  const content = loadContent()
  for (const e of content.parseErrors) console.error('content: ' + e)
  if (content.schemaErrors.length) {
    console.warn(`warning: content has ${content.schemaErrors.length} schema error(s); generating placeholders for what can be read (run npm run check:content).`)
  }
  const { bundle, sources } = content
  const groups = groupAssetRefs(collectAssetRefs(bundle, sources))
  for (const c of conflictingCategories(groups)) console.warn(`warning: ${c.path} is referenced as ${c.categories.join(' and ')}; using ${categoryOf(groups.find(g => g.path === c.path)!.primary.role)}`)

  const manifest = readManifest()
  const referenced = new Set(groups.map(g => g.path))
  // forget entries whose files were replaced by real assets
  for (const [p, e] of Object.entries(manifest.files)) {
    const st = fileStat(publicFile(p))
    if (st && !isPlaceholder(manifest, p, st)) {
      console.log(`real file replaced placeholder: ${p}`)
      delete manifest.files[p]
    } else if (!st && !referenced.has(p)) {
      delete manifest.files[p]
    } else if (e.sig === '') delete manifest.files[p]
    else if (st && !e.hash) e.hash = fileHash(publicFile(p))
  }

  const ffmpegOk = await hasCommand('ffmpeg')
  if (!ffmpegOk) console.warn('warning: ffmpeg not found; video and audio placeholders are skipped.')
  const wanted = (g: Group) => (!args.only || args.only.has(g)) && (g === 'image' || ffmpegOk)

  const stats = { generated: { image: 0, video: 0, audio: 0 }, real: 0, upToDate: 0, failed: [] as string[] }
  const tmp = mkdtempSync(join(tmpdir(), 'dorm7-ph-'))
  const onExit = () => {
    try { rmSync(tmp, { recursive: true, force: true }) } catch { /* ignore */ }
    releaseLock()
  }
  process.on('exit', onExit)
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { console.error(`\ninterrupted; ${stats.generated.image + stats.generated.video + stats.generated.audio} placeholder(s) recorded`); process.exit(130) })

  /** Decide whether `path` needs (re)generation for signature `sig`. */
  const plan = (g: AssetGroup, sig: string, category: AssetCategory, run: (out: string) => Promise<void>): Job | null => {
    const st = fileStat(publicFile(g.path))
    const tracked = manifest.files[g.path]
    if (st && !tracked) { stats.real++; return null }
    if (st && tracked && !isPlaceholder(manifest, g.path, st)) { stats.real++; return null }
    let reason: Job['reason'] | null = null
    if (!st) reason = tracked ? 'deleted' : 'missing'
    else if (args.force) reason = 'force'
    else if (tracked!.sig !== sig) reason = 'changed'
    if (!reason) { stats.upToDate++; return null }
    return { path: g.path, category, sig, reason, run }
  }

  const finish = (job: Job) => {
    const st = fileStat(publicFile(job.path))
    manifest.files[job.path] = { kind: job.category, sig: job.sig, generated: new Date().toISOString(), ...(st ? { size: st.size, mtime: st.mtimeMs, hash: fileHash(publicFile(job.path)) } : {}) }
    stats.generated[groupOf(job.category)]++
    // persist right away: an interrupted run must never leave generated files untracked (they would look real)
    writeManifest(manifest)
  }

  /** Run a job writing to a temp name next to the target, then rename (a crash never leaves a "real"-looking file). */
  const execute = async (job: Job) => {
    const out = publicFile(job.path)
    const ext = extname(out)
    const part = join(dirname(out), `.${basename(out, ext)}.part-${process.pid}${ext}`)
    try {
      await job.run(part)
      renameSync(part, out)
      finish(job)
    } catch (e) {
      try { unlinkSync(part) } catch { /* not created */ }
      stats.failed.push(`${job.path}: ${(e as Error).message.split('\n').slice(0, 4).join(' | ')}`)
    }
  }

  // ------------------------------------------------------------- phase 1: images (stills, depth, masks)
  const imageGroups = groups.filter(g => groupOf(categoryOf(g.primary.role)) === 'image')
  const imageJobs: Job[] = []
  if (wanted('image')) {
    for (const g of imageGroups) {
      const spec = imageSpecFor(g.primary)
      const sig = signature({ v: GEN_VERSION, spec, path: g.path })
      const job = plan(g, sig, categoryOf(g.primary.role), out => renderImagePlaceholder(g.primary, out))
      if (job) imageJobs.push(job)
    }
  }

  // signatures of stills as they will be after phase 1 (videos depend on them)
  const plannedSig = new Map<string, string>(imageJobs.map(j => [j.path, j.sig]))
  const srcSig = (webPath: string | null): string => {
    if (!webPath) return 'none'
    const planned = plannedSig.get(webPath)
    if (planned) return 'ph:' + planned
    const st = fileStat(publicFile(webPath))
    if (!st) return 'missing'
    const e = manifest.files[webPath]
    return isPlaceholder(manifest, webPath, st) && e ? 'ph:' + e.sig : `real:${st.size}:${st.mtimeMs}`
  }

  // ------------------------------------------------------------- phase 2 plan: videos (sources before derived)
  const contexts = clipContexts(bundle)
  const clipByPath = new Map<string, Clip>()
  for (const g of groups) if (g.primary.clip && !clipByPath.has(g.path)) clipByPath.set(g.path, g.primary.clip)
  const clipById = new Map(bundle.clips.map(c => [c.id, c]))
  const groupByPath = new Map(groups.map(g => [g.path, g]))
  const { order, cycles } = deriveOrder(bundle.clips)
  for (const c of cycles) console.warn(`warning: derive cycle ${c}; rendering those clips directly`)
  const videoJobs = new Map<string, Job>()
  const frames = new Map<string, Promise<string>>()
  let frameN = 0
  const frame = (still: string | null, title: string, role: string): Promise<string> => {
    const key = still ?? `gen:${title}`
    let p = frames.get(key)
    if (!p) {
      const out = join(tmp, `f${frameN++}.png`)
      p = prepareFrame(still ? publicFile(still) : null, out, { title, lines: [still ? `missing still ${still}` : 'no still resolved'], role }).then(() => out)
      frames.set(key, p)
    }
    return p
  }
  const done = new Map<string, Promise<void>>()

  if (wanted('video')) {
    for (const clip of order) {
      const path = normalizeWebPath(clip.file)
      if (!path || clipByPath.get(path) !== clip || videoJobs.has(path)) continue
      const g = groupByPath.get(path)
      if (!g) continue
      const ctx = contexts.get(clip.id)
      if (!ctx) continue
      const d = deriveSource(clip)
      const srcClip = d ? clipById.get(d.source) : undefined
      const srcPath = srcClip ? normalizeWebPath(srcClip.file) : null
      const derived = d && srcPath && srcPath !== path && !cycles.some(c => c.includes(clip.id)) ? { op: d.op, srcPath, grade: clip.derive?.grade, trim: clip.derive?.trim } : null
      const videoSig = (p: string | null) => (p && videoJobs.has(p) ? 'ph:' + videoJobs.get(p)!.sig : srcSig(p))
      const sig = signature({
        v: GEN_VERSION, kind: clip.kind, dur: clip.duration, region: ctx.region, focus: ctx.focus,
        from: srcSig(ctx.fromStill), to: srcSig(ctx.toStill), base: srcSig(ctx.baseStill),
        derive: derived ? { op: derived.op, src: videoSig(derived.srcPath), ...(derived.grade ? { grade: derived.grade } : {}), ...(derived.trim ? { trim: derived.trim } : {}) } : null,
      })
      const job = plan(g, sig, 'video', out => renderClip(ctx, out, derived))
      if (job) videoJobs.set(path, job)
    }
  }

  async function renderClip(ctx: ClipContext, out: string, derived: { op: 'reverse' | 'pingpong' | 'retime' | 'grade'; srcPath: string; grade?: ClipGrade; trim?: [number, number] } | null) {
    const clip = ctx.clip
    if (derived) {
      await done.get(derived.srcPath)?.catch(() => undefined)
      const src = publicFile(derived.srcPath)
      if (fileStat(src)) {
        await renderDerived({ op: derived.op, src, out, duration: clip.duration, grade: derived.grade, trim: derived.trim })
        return
      }
      // source unavailable: render this clip on its own so the game still has a file
    }
    const dur = clip.duration
    if (clip.kind === 'transition' || clip.kind === 'interaction') {
      const fromStill = ctx.fromStill ?? ctx.baseStill
      const toStill = ctx.toStill ?? fromStill
      const [a, b] = await Promise.all([
        frame(fromStill, clip.from ?? `${clip.id} FROM`, 'still'),
        frame(toStill, clip.to ?? `${clip.id} TO`, 'still'),
      ])
      await renderPushCrossfade({ fromPng: a, toPng: b, out, duration: dur, focus: ctx.focus, za: clip.kind === 'interaction' ? 0.55 : 0.32, zb: 0.12 })
    } else if (clip.kind === 'loop') {
      await renderLoop({ png: await frame(ctx.baseStill, clip.from ?? clip.id, 'still'), out, duration: dur, region: ctx.region })
    } else {
      await renderFlicker({ png: await frame(ctx.baseStill, clip.from ?? clip.id, clip.kind === 'jumpscare' ? 'jumpscare' : 'still'), out, duration: dur, region: ctx.region, scare: clip.kind === 'jumpscare' })
    }
  }

  // ------------------------------------------------------------- audio plan
  const audioJobs: Job[] = []
  if (wanted('audio')) {
    const positional = positionalSoundIds(bundle)
    for (const g of groups.filter(x => categoryOf(x.primary.role) === 'audio')) {
      const p = audioPlanFor(g.primary, positional)
      if (!p) continue
      const sig = signature({ v: GEN_VERSION, path: g.path, kind: p.kind, sec: Number(p.seconds.toFixed(3)), ch: p.channels, id: g.primary.sound?.id ?? g.primary.voice?.id, text: g.primary.voice?.text, spk: g.primary.voice?.speaker })
      const job = plan(g, sig, 'audio', out => renderAudioPlaceholder(p, out))
      if (job) audioJobs.push(job)
    }
  }

  // ------------------------------------------------------------- stale placeholders
  const stale = Object.keys(manifest.files).filter(p => !referenced.has(p))
  const all = [...imageJobs, ...videoJobs.values(), ...audioJobs]
  const byReason = all.reduce<Record<string, number>>((m, j) => ((m[j.reason] = (m[j.reason] ?? 0) + 1), m), {})
  console.log(`placeholders: ${groups.length} referenced assets; ${stats.real} real, ${stats.upToDate} placeholders up to date; `
    + `to generate: ${imageJobs.length} images, ${videoJobs.size} videos, ${audioJobs.length} audio `
    + `(${Object.entries(byReason).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing'})`)
  if (args.dry) {
    for (const j of all) console.log(`  ${j.reason.padEnd(8)} ${j.path}`)
    for (const s of stale) console.log(`  stale    ${s}${args.prune ? ' (would delete)' : ''}`)
    return
  }

  const imgLimit = createLimiter(Math.max(2, args.jobs))
  await Promise.all(imageJobs.map(j => imgLimit(() => execute(j))))
  if (imageJobs.length) console.log(`  images done (${stats.generated.image}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`)

  const limit = createLimiter(args.jobs)
  for (const job of videoJobs.values()) done.set(job.path, limit(() => execute(job)))
  const audioDone = audioJobs.map(j => limit(() => execute(j)))
  await Promise.all([...done.values(), ...audioDone])

  if (stale.length) {
    if (args.prune) {
      for (const p of stale) {
        try { unlinkSync(publicFile(p)) } catch { /* already gone */ }
        delete manifest.files[p]
      }
      console.log(`  pruned ${stale.length} unreferenced placeholder(s)`)
    } else {
      console.log(`  ${stale.length} tracked placeholder(s) are no longer referenced (run with --prune to delete)`)
    }
  }
  writeManifest(manifest as PlaceholderManifest)
  const g = stats.generated
  console.log(`placeholders: generated ${g.image} images, ${g.video} videos, ${g.audio} audio in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${Object.keys(manifest.files).length} tracked`)
  if (stats.failed.length) {
    console.error(`${stats.failed.length} placeholder(s) failed:\n` + stats.failed.map(f => '  ' + f).join('\n'))
    process.exitCode = 1
  }
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
