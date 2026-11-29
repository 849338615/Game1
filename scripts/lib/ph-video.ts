/**
 * Placeholder clips rendered with ffmpeg from the (placeholder or real) stills:
 *   transition  = push into the "from" still, crossfade to the "to" still (first/last frames = the stills)
 *   interaction = stronger push toward the hotspot, crossfade to the close-up
 *   loop        = gentle zoom ping-pong; first and last frames identical
 *   story/jumpscare = flicker + grain on the related still
 *   derived     = reverse / ping-pong / retime / grade of the source clip file (optionally trimmed first and
 *                 colour-graded after; see derivedFilter)
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import sharp from 'sharp'
import type { ClipGrade, Rect } from '../../src/content/schema'
import { FPS, VIDEO_H, VIDEO_W, cropFilter, regionSize, x264Args } from './ffmpeg'
import { frameSvg, paletteFor } from './ph-images'
import { fileExists } from './paths'
import { probeVideo, run, runOk } from './proc'

/** Placeholder encodes favour speed and size over quality. */
const PH_ENC = () => x264Args({ crf: 24, preset: 'veryfast' })

export const frameCount = (sec: number) => Math.max(2, Math.round((Number.isFinite(sec) && sec > 0 ? sec : 1) * FPS))

/** Write a 2x-resolution (2880x2160) PNG of a still for zoompan input; falls back to a labelled frame. */
export async function prepareFrame(srcFile: string | null, out: string, fallback: { title: string; lines: string[]; role: string }): Promise<void> {
  mkdirSync(dirname(out), { recursive: true })
  const W = VIDEO_W * 2, H = VIDEO_H * 2
  if (srcFile && fileExists(srcFile)) {
    try {
      await sharp(srcFile).rotate().resize(W, H, { fit: 'cover', position: 'centre' }).removeAlpha().png({ compressionLevel: 1 }).toFile(out)
      return
    } catch {
      // unreadable source: fall through to a labelled frame
    }
  }
  const svg = frameSvg({ width: 2048, height: 1536, palette: paletteFor(fallback.role, fallback.title), title: fallback.title, lines: fallback.lines })
  await sharp(Buffer.from(svg)).resize(W, H).removeAlpha().png({ compressionLevel: 1 }).toFile(out)
}

const f = (n: number) => n.toFixed(5)

/** Push (zoom from 1 to 1+za toward focus), then crossfade into the "to" frame settling from 1+zb to 1. */
export async function renderPushCrossfade(opts: {
  fromPng: string; toPng: string; out: string; duration: number; focus: [number, number]; za: number; zb: number
}): Promise<void> {
  const N = frameCount(opts.duration)
  const offFrames = Math.max(1, Math.round(N * 0.45))
  const M = N - offFrames
  const xd = Math.max(1, Math.round(M * 0.6)) / FPS
  const [fx, fy] = opts.focus
  const s = `${VIDEO_W}x${VIDEO_H}`
  const graph = [
    `[0:v]zoompan=z='1+${f(opts.za)}*on/${N - 1}':x='(iw-iw/zoom)*${f(fx)}':y='(ih-ih/zoom)*${f(fy)}':d=${N}:s=${s}:fps=${FPS},format=yuv420p,setsar=1[a]`,
    `[1:v]zoompan=z='1+${f(opts.zb)}*(1-on/${Math.max(1, M - 1)})':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${M}:s=${s}:fps=${FPS},format=yuv420p,setsar=1[b]`,
    `[a][b]xfade=transition=fade:duration=${xd.toFixed(4)}:offset=${(offFrames / FPS).toFixed(4)},format=yuv420p[v]`,
  ].join(';')
  mkdirSync(dirname(opts.out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', opts.fromPng, '-i', opts.toPng, '-filter_complex', graph, '-map', '[v]', '-frames:v', String(N), ...PH_ENC(), opts.out], { timeoutMs: 600000 })
}

/** Seamless zoom ping-pong: z(0) = z(N-1) = 1, so the first and last frames are identical. */
export async function renderLoop(opts: { png: string; out: string; duration: number; region: Rect | null }): Promise<void> {
  const N = frameCount(opts.duration)
  const { w, h } = regionSize(opts.region ?? undefined)
  const pre = opts.region ? `${cropFilter(opts.region)},` : ''
  const phase = `(2*PI*on/${N - 1})`
  const graph = `[0:v]${pre}zoompan=z='1+0.035*(1-cos(${phase}))/2':x='(iw-iw/zoom)*(0.5+0.25*sin(${phase}))':y='(ih-ih/zoom)/2':d=${N}:s=${w}x${h}:fps=${FPS},format=yuv420p,setsar=1[v]`
  mkdirSync(dirname(opts.out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', opts.png, '-filter_complex', graph, '-map', '[v]', '-frames:v', String(N), ...PH_ENC(), opts.out], { timeoutMs: 600000 })
}

/** Flicker + animated grain on the still (story overlays, jump scares). */
export async function renderFlicker(opts: { png: string; out: string; duration: number; region: Rect | null; scare: boolean }): Promise<void> {
  const N = frameCount(opts.duration)
  const { w, h } = regionSize(opts.region ?? undefined)
  const pre = opts.region ? `${cropFilter(opts.region)},` : ''
  const punch = opts.scare ? `1+0.22*min(1,on/5)` : `1+0.02*on/${N - 1}`
  const flick = opts.scare
    ? `-0.35*lt(mod(t*11.3,1),0.3)+0.25*lt(mod(t*3.1,1),0.08)`
    : `-0.22*lt(mod(t*7.3,1),0.16)-0.12*lt(mod(t*2.9+0.4,1),0.1)`
  const tint = opts.scare ? ',colorchannelmixer=rr=1.25:gg=0.75:bb=0.7' : ''
  const graph = `[0:v]${pre}zoompan=z='${punch}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${N}:s=${w}x${h}:fps=${FPS},format=yuv420p,`
    + `noise=alls=${opts.scare ? 30 : 16}:allf=t+u,eq=eval=frame:brightness='${flick}'${tint},format=yuv420p,setsar=1[v]`
  mkdirSync(dirname(opts.out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', opts.png, '-filter_complex', graph, '-map', '[v]', '-frames:v', String(N), ...PH_ENC(), opts.out], { timeoutMs: 600000 })
}

export type DeriveOp = 'reverse' | 'pingpong' | 'retime' | 'grade'

export interface DerivedFilterOptions {
  op: DeriveOp
  /** frames in the source file (at FPS) */
  srcFrames: number
  /** clip.duration of the derived clip (authoritative: the engine schedules cues against it) */
  duration: number
  /** colour grade and fades, applied after the op */
  grade?: ClipGrade
  /** source seconds [start, end], applied before the op */
  trim?: [number, number]
  /** the ffmpeg build has the `exposure` filter (default true); without it eq=brightness approximates the EV */
  exposure?: boolean
  /** the derived clip is a view loop: a trimmed loop gets the same tail → head seam blend as built loops */
  loop?: boolean
}

/** Frames blended across the seam of a trimmed derived loop (the same as build-media's SEAM_FRAMES). */
export const DERIVED_SEAM_FRAMES = 8
/** Above this slow-down factor the fit interpolates frames (a plain fps filter repeats them 2-1-2-1: judder). */
export const SLOWDOWN_BLEND_FACTOR = 1.1

/** compact number for filter strings (no float noise) */
const num = (n: number) => String(Number(n.toFixed(4)))

/**
 * Filter graph for a derived clip (pure; unit-tested):
 *   prefix  trim=start=A:end=B,setpts=PTS-STARTPTS            (derive.trim)
 *   op      reverse | ping-pong (forward + reversed without the repeated turn frame) | retime / grade (pass-through)
 *   suffix  exposure=exposure=E (or eq=brightness), eq=saturation=S, colorchannelmixer=rr=R:gg=G:bb=B,
 *           fade=t=in:st=0:d=FI, fade=t=out:st=(D−FO):d=FO     (derive.grade)
 *   fit     to clip.duration when the result differs by more than two frames (last; the fade times are scaled
 *           into the pre-fit timeline so they land exactly on the final duration)
 */
export function derivedFilter(o: DerivedFilterOptions): { graph: string; frames: number } {
  let S = Math.max(1, Math.round(o.srcFrames))
  let pre = ''
  if (o.trim && o.trim.length === 2 && o.trim[1] > o.trim[0]) {
    const a = Math.max(0, o.trim[0])
    const b = Math.min(o.trim[1], S / FPS)
    if (b > a) {
      pre = `trim=start=${num(a)}:end=${num(b)},setpts=PTS-STARTPTS,`
      S = Math.max(1, Math.round((b - a) * FPS))
    }
  }
  let produced = o.op === 'pingpong' ? 2 * S - 1 : S
  const T = frameCount(o.duration)
  let base: string
  if (o.op === 'reverse') base = `[0:v]${pre}reverse,setpts=PTS-STARTPTS[d]`
  else if (o.op === 'pingpong') base = `[0:v]${pre}split[f][r0];[r0]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[f][r]concat=n=2:v=1:a=0,setpts=N/(${FPS}*TB)[d]`
  else base = `[0:v]${pre}setpts=N/(${FPS}*TB)[d]`
  // a trimmed loop no longer ends where it starts, and a retimed one resamples its seam: blend the last K frames
  // into the first K (as videoGraph does)
  const K = o.loop && (pre || o.op === 'retime') && o.op !== 'pingpong' ? Math.min(DERIVED_SEAM_FRAMES, Math.floor((produced - 1) / 3)) : 0
  if (K >= 2) {
    const P = produced
    base = base.slice(0, -3) + `[d0];[d0]split=3[sa][sb][sc];`
      + `[sa]trim=start_frame=0:end_frame=${K},setpts=PTS-STARTPTS[head];`
      + `[sb]trim=start_frame=${P - K}:end_frame=${P},setpts=PTS-STARTPTS[tail];`
      + `[tail][head]blend=all_expr='A*(1-(N+1)/${K + 1})+B*((N+1)/${K + 1})',split[bl1][bl2];`
      + `[sc]trim=start_frame=${K}:end_frame=${P - K},setpts=PTS-STARTPTS[mid];`
      + `[bl2]trim=end_frame=1,setpts=PTS-STARTPTS[first];`
      + `[bl1][mid][first]concat=n=3:v=1:a=0,setpts=N/(${FPS}*TB)[d]`
    produced = P - K + 1
  }
  const factor = T / produced
  const fit = Math.abs(factor - 1) * produced > 2
  // fade times are given in final (clip.duration) seconds; before the fit the timeline is produced/FPS long
  const D = Number.isFinite(o.duration) && o.duration > 0 ? o.duration : produced / FPS
  const k = fit ? produced / FPS / D : 1
  const g = o.grade
  const steps: string[] = []
  if (g) {
    if (typeof g.exposure === 'number' && g.exposure !== 0) {
      steps.push(o.exposure === false
        ? `eq=brightness=${num(Math.max(-1, Math.min(1, (Math.pow(2, g.exposure) - 1) * 0.5)))}`
        : `exposure=exposure=${num(g.exposure)}`)
    }
    if (typeof g.saturation === 'number' && g.saturation !== 1) steps.push(`eq=saturation=${num(g.saturation)}`)
    if (g.tint && g.tint.length === 3 && g.tint.some(v => v !== 1)) steps.push(`colorchannelmixer=rr=${num(g.tint[0])}:gg=${num(g.tint[1])}:bb=${num(g.tint[2])}`)
    if (typeof g.fadeIn === 'number' && g.fadeIn > 0) steps.push(`fade=t=in:st=0:d=${num(g.fadeIn * k)}`)
    if (typeof g.fadeOut === 'number' && g.fadeOut > 0) steps.push(`fade=t=out:st=${num(Math.max(0, D - g.fadeOut) * k)}:d=${num(g.fadeOut * k)}`)
  }
  if (fit) steps.push(`setpts=PTS*${factor.toFixed(6)}`, factor > SLOWDOWN_BLEND_FACTOR ? `minterpolate=fps=${FPS}:mi_mode=blend,tpad=stop_mode=clone:stop_duration=0.5` : `fps=${FPS}`)
  steps.push('format=yuv420p', 'setsar=1')
  const frames = fit ? Math.max(2, Math.round(produced * factor)) : produced
  return { graph: `${base};[d]${steps.join(',')}[v]`, frames }
}

let exposureProbe: Promise<boolean> | null = null
/** does this ffmpeg build have the `exposure` filter? (cached) */
export function ffmpegHasExposure(): Promise<boolean> {
  exposureProbe ??= run('ffmpeg', ['-hide_banner', '-filters'], { timeoutMs: 30000 }).then(r => r.code === 0 && /\sexposure\s/.test(r.stdout))
  return exposureProbe
}

/**
 * Derived clip from a source file: reverse, ping-pong, retime or grade (identity), optionally trimmed first and
 * colour-graded after. The result is fitted to `duration` when it differs by more than two frames.
 */
export async function renderDerived(opts: {
  op: DeriveOp; src: string; out: string; duration: number; enc?: string[]; grade?: ClipGrade; trim?: [number, number]; loop?: boolean
}): Promise<void> {
  const info = await probeVideo(opts.src)
  if (!info || !info.frames) throw new Error(`cannot read source clip ${opts.src}`)
  const exposure = opts.grade?.exposure ? await ffmpegHasExposure() : true
  const { graph, frames } = derivedFilter({ op: opts.op, srcFrames: info.frames, duration: opts.duration, grade: opts.grade, trim: opts.trim, exposure, loop: opts.loop })
  mkdirSync(dirname(opts.out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', opts.src, '-filter_complex', graph, '-map', '[v]', '-frames:v', String(frames), ...(opts.enc ?? PH_ENC()), opts.out], { timeoutMs: 900000 })
}
