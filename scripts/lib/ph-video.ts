/**
 * Placeholder clips rendered with ffmpeg from the (placeholder or real) stills:
 *   transition  = push into the "from" still, crossfade to the "to" still (first/last frames = the stills)
 *   interaction = stronger push toward the hotspot, crossfade to the close-up
 *   loop        = gentle zoom ping-pong; first and last frames identical
 *   story/jumpscare = flicker + grain on the related still
 *   derived     = reverse / ping-pong / retime of the source clip file
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import sharp from 'sharp'
import type { Rect } from '../../src/content/schema'
import { FPS, VIDEO_H, VIDEO_W, cropFilter, regionSize, x264Args } from './ffmpeg'
import { frameSvg, paletteFor } from './ph-images'
import { fileExists } from './paths'
import { probeVideo, runOk } from './proc'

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

/**
 * Derived clip from a source file: reverse, ping-pong (forward + reversed without the repeated turn frame)
 * or retime. The result is fitted to `duration` when it differs by more than two frames.
 */
export async function renderDerived(opts: {
  op: 'reverse' | 'pingpong' | 'retime'; src: string; out: string; duration: number; enc?: string[]
}): Promise<void> {
  const info = await probeVideo(opts.src)
  if (!info || !info.frames) throw new Error(`cannot read source clip ${opts.src}`)
  const S = info.frames
  const produced = opts.op === 'pingpong' ? 2 * S - 1 : S
  const T = frameCount(opts.duration)
  let base: string
  if (opts.op === 'reverse') base = `[0:v]reverse,setpts=PTS-STARTPTS[d]`
  else if (opts.op === 'pingpong') base = `[0:v]split[f][r0];[r0]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[f][r]concat=n=2:v=1:a=0,setpts=N/(${FPS}*TB)[d]`
  else base = `[0:v]setpts=N/(${FPS}*TB)[d]`
  // clip.duration is authoritative (the engine schedules cues against it); derive.speed is informational
  const factor = T / produced
  const fit = Math.abs(factor - 1) * produced > 2
  const graph = fit
    ? `${base};[d]setpts=PTS*${factor.toFixed(6)},fps=${FPS},format=yuv420p,setsar=1[v]`
    : `${base};[d]format=yuv420p,setsar=1[v]`
  const frames = fit ? Math.max(2, Math.round(produced * factor)) : produced
  mkdirSync(dirname(opts.out), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', opts.src, '-filter_complex', graph, '-map', '[v]', '-frames:v', String(frames), ...(opts.enc ?? PH_ENC()), opts.out], { timeoutMs: 900000 })
}
