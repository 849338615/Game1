/**
 * Real-asset processing used by scripts/build-assets.ts:
 *   images → 2048x1536 WebP q82 (cover crop to 4:3); depth / masks → 1024x768 grayscale PNG; CCTV feed stills →
 *            1024x768; light-only images keep their alpha channel (cut-outs drawn over the still)
 *   video  → 1440x1080 (or region size) 30 fps H.264 High CRF 20, retimed to clip.duration, loop seam fix
 *   audio  → AAC 48 kHz, two-pass EBU R128 loudness normalization, mono when positional, loop crossfade
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import sharp from 'sharp'
import type { Rect } from '../../src/content/schema'
import { FPS, VIDEO_H, VIDEO_W, audioEncodeArgs, isRegion, regionSize, x264Args } from './ffmpeg'
import { writeImage } from './ph-images'
import { applyRetouch, type Retouch } from './retouch'
import { extOf } from './paths'
import { probeAudio, probeDuration, probeVideo, run, runBuffer, runOk } from './proc'
import type { AssetRole } from './refs'
import { SR, seamless } from './synth'

// ------------------------------------------------------------------ images

export function imageTarget(role: AssetRole): { w: number; h: number; fit: 'cover' | 'inside'; grey: boolean; alpha: boolean } {
  switch (role) {
    case 'depth':
    case 'ambientMask': return { w: 1024, h: 768, fit: 'cover', grey: true, alpha: false }
    case 'avatar': return { w: 256, h: 256, fit: 'cover', grey: false, alpha: false }
    case 'docImage':
    case 'chatImage': return { w: 2048, h: 2048, fit: 'inside', grey: false, alpha: false }
    case 'feed': return { w: 1024, h: 768, fit: 'cover', grey: false, alpha: false }
    case 'lightOnly': return { w: 2048, h: 1536, fit: 'cover', grey: false, alpha: true }
    default: return { w: 2048, h: 1536, fit: 'cover', grey: false, alpha: false }
  }
}

/** Cover-crop anchor for every role. Always the centre: a base still, its variants, dark edits, light-only cut-outs,
 *  depth maps, feeds and the loops cut from the same raw framing must stay registered (an image-dependent anchor
 *  such as sharp's 'attention' crops each raw at a different x offset, up to 9 px apart at 2048). */
export const IMAGE_CROP_POSITION = 'centre'

export async function buildImage(raw: string, out: string, role: AssetRole, retouch?: Retouch[]): Promise<void> {
  const t = imageTarget(role)
  const src = retouch?.length && !t.alpha && !t.grey ? await applyRetouch(raw, retouch, t.w, t.h) : raw
  const img = sharp(src, { failOn: 'none' }).rotate().resize(t.w, t.h, { fit: t.fit, position: IMAGE_CROP_POSITION, withoutEnlargement: t.fit === 'inside' })
  await writeImage(t.grey ? img : t.alpha ? img.ensureAlpha() : img.removeAlpha(), out, { grey: t.grey, quality: 82 })
}

// ------------------------------------------------------------------ video

/** Frames blended across the loop seam. */
export const SEAM_FRAMES = 8

/**
 * Is the raw video already cropped to the region? `known` is the asset manifest's word for it (an
 * assets/manifest/video.json entry with a non-null `region` was generated as a region crop): then any raw whose
 * aspect matches the region within 4 % is a crop, even a 4:3 region such as bed 6's net. Without it, guess: the
 * aspect matches the region and is not 4:3.
 */
export function rawIsRegionCrop(w: number, h: number, region: Rect | null, known?: boolean): boolean {
  if (!region || !w || !h) return false
  const rawAspect = w / h
  const full = 4 / 3
  const reg = ((region[2] - region[0]) * VIDEO_W) / ((region[3] - region[1]) * VIDEO_H)
  const matches = Math.abs(rawAspect - reg) / reg < 0.04
  if (known) return matches
  return Math.abs(rawAspect - full) / full > 0.03 && matches
}

/**
 * Build the filter graph for a normalized clip. Pure (unit-tested).
 *   N = output frames (clip.duration × 30); loops render N + K − 1 frames, blend the last K into the first K
 *   and append a copy of the first frame, so frame 0 == frame N−1 and the frame before last flows into frame 0.
 */
export function videoGraph(o: {
  rawW: number; rawH: number; rawDuration: number; duration: number; region: Rect | null; loop: boolean
  /** the asset manifest records the raw as a region crop (see rawIsRegionCrop) */
  rawCrop?: boolean
}): { graph: string; frames: number; size: { w: number; h: number }; factor: number } {
  const N = Math.max(2, Math.round(o.duration * FPS))
  const K = o.loop ? Math.min(SEAM_FRAMES, Math.floor((N - 1) / 3)) : 0
  const total = o.loop && K >= 2 ? N + K - 1 : N
  const region = o.region && isRegion(o.region) ? o.region : null
  const size = regionSize(region ?? undefined)
  const steps: string[] = ['fps=' + FPS]
  if (region && rawIsRegionCrop(o.rawW, o.rawH, region, o.rawCrop)) {
    steps.push(`scale=${size.w}:${size.h}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${size.w}:${size.h}`)
  } else {
    steps.push(`scale=${VIDEO_W}:${VIDEO_H}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${VIDEO_W}:${VIDEO_H}`)
    if (region) {
      const x = Math.min(VIDEO_W - size.w, Math.max(0, 2 * Math.round((region[0] * VIDEO_W) / 2)))
      const y = Math.min(VIDEO_H - size.h, Math.max(0, 2 * Math.round((region[1] * VIDEO_H) / 2)))
      steps.push(`crop=${size.w}:${size.h}:${x}:${y}`)
    }
  }
  const factor = o.rawDuration > 0 ? total / FPS / o.rawDuration : 1
  steps.push(`setpts=(PTS-STARTPTS)*${factor.toFixed(6)}`, `fps=${FPS}`, `tpad=stop_mode=clone:stop_duration=2`, `trim=end_frame=${total}`, 'setpts=PTS-STARTPTS', 'format=yuv420p', 'setsar=1')
  let graph = `[0:v]${steps.join(',')}`
  if (o.loop && K >= 2) {
    graph += `,split=3[a][b][c];`
      + `[a]trim=start_frame=0:end_frame=${K},setpts=PTS-STARTPTS[head];`
      + `[b]trim=start_frame=${total - K}:end_frame=${total},setpts=PTS-STARTPTS[tail];`
      + `[tail][head]blend=all_expr='A*(1-(N+1)/${K + 1})+B*((N+1)/${K + 1})',split[bl1][bl2];`
      + `[c]trim=start_frame=${K}:end_frame=${total - K},setpts=PTS-STARTPTS[mid];`
      + `[bl2]trim=end_frame=1,setpts=PTS-STARTPTS[first];`
      + `[bl1][mid][first]concat=n=3:v=1:a=0,setpts=N/(${FPS}*TB),format=yuv420p[v]`
  } else {
    graph += '[v]'
  }
  return { graph, frames: N, size, factor }
}

export async function buildVideo(raw: string, out: string, opts: { duration: number; region: Rect | null; loop: boolean; rawCrop?: boolean }): Promise<{ factor: number }> {
  const info = await probeVideo(raw)
  if (!info) throw new Error('not a readable video')
  const rawDuration = info.duration > 0 ? info.duration : info.frames / (info.fps || FPS)
  const g = videoGraph({ rawW: info.width, rawH: info.height, rawDuration, duration: opts.duration, region: opts.region, loop: opts.loop, rawCrop: opts.rawCrop })
  mkdirSync(dirname(out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-filter_complex', g.graph, '-map', '[v]', '-frames:v', String(g.frames), ...x264Args({ crf: 20, preset: 'medium' }), out], { timeoutMs: 1800000 })
  return { factor: g.factor }
}

// ------------------------------------------------------------------ audio

export function loudnessTarget(bus: string, isVoice: boolean): number {
  if (isVoice || bus === 'voice') return -16
  if (bus === 'sfx' || bus === 'ui') return -18
  return -23
}

interface Loudnorm { input_i: string; input_tp: string; input_lra: string; input_thresh: string; target_offset: string }

/** Parse the JSON block ffmpeg's loudnorm prints in pass 1. */
export function parseLoudnorm(stderr: string): Loudnorm | null {
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(stderr)
  if (!m) return null
  try {
    const j = JSON.parse(m[0]) as Loudnorm
    return Number.isFinite(parseFloat(j.input_i)) && Number.isFinite(parseFloat(j.input_tp)) ? j : null
  } catch {
    return null
  }
}

export async function buildAudio(raw: string, out: string, opts: { target: number; mono: boolean; loop: boolean }): Promise<{ lufs: number | null }> {
  const info = await probeAudio(raw)
  if (!info) throw new Error('no audio stream')
  const channels = opts.mono ? 1 : Math.min(2, info.channels)
  const dur = info.duration > 0 ? info.duration : (await probeDuration(raw)) ?? 0
  // pass 1: measure
  let filter: string
  let lufs: number | null = null
  const p1 = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', raw, '-vn', '-ac', String(channels), '-af', `loudnorm=I=${opts.target}:TP=-1.5:LRA=11:print_format=json`, '-f', 'null', '-'], { timeoutMs: 600000 })
  const m = dur >= 1 ? parseLoudnorm(p1.stderr) : null
  if (m && parseFloat(m.input_i) > -70) {
    lufs = parseFloat(m.input_i)
    filter = `loudnorm=I=${opts.target}:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
  } else {
    // too short / too quiet for integrated loudness: peak-normalize instead
    const vd = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', raw, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { timeoutMs: 300000 })
    const peak = parseFloat(/max_volume:\s*(-?[0-9.]+) dB/.exec(vd.stderr)?.[1] ?? 'NaN')
    const goal = opts.target <= -23 ? -9 : opts.target <= -18 ? -4 : -3
    filter = Number.isFinite(peak) ? `volume=${(goal - peak).toFixed(2)}dB` : 'anull'
  }
  mkdirSync(dirname(out), { recursive: true })
  const ext = extOf(out)
  if (opts.loop && dur >= 2) {
    // decode normalized PCM, crossfade the tail into the head so the loop point is seamless, encode
    const dec = await runBuffer('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', raw, '-vn', '-af', filter, '-ar', String(SR), '-ac', String(channels), '-f', 'f32le', 'pipe:1'], { timeoutMs: 600000 })
    if (dec.code !== 0) throw new Error(`decode failed: ${dec.stderr.trim().split('\n').pop()}`)
    const total = Math.floor(dec.stdout.length / 4 / channels)
    const fade = Math.round(Math.min(0.5, (total / SR) / 8) * SR)
    const n = total - fade
    const chans = Array.from({ length: channels }, (_, c) => {
      const x = new Float32Array(total)
      for (let i = 0; i < total; i++) x[i] = dec.stdout.readFloatLE((i * channels + c) * 4)
      return seamless(x, n, fade)
    })
    const pcm = Buffer.alloc(n * channels * 4)
    for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) pcm.writeFloatLE(chans[c]![i]!, (i * channels + c) * 4)
    await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(channels), '-i', 'pipe:0', ...audioEncodeArgs(ext, channels), out], { input: pcm, timeoutMs: 600000 })
  } else {
    await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-vn', '-af', filter, '-ar', String(SR), '-ac', String(channels), ...audioEncodeArgs(ext, channels), out], { timeoutMs: 600000 })
  }
  return { lufs }
}
