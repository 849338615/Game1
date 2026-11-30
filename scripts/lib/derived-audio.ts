/**
 * Audio files cut from existing raws at build time (no generation): a span of a raw, with short fades, then the normal
 * audio build (loudness, mono, AAC). npm run assets:build reproduces them from assets/src.
 *
 *   step_<surface>  one footstep out of the generated 6–8 s step sequences (D-STEPS); the engine plays
 *                   `step_<surface>` for turns, clipless walks and exit clips. Spans picked at an onset with a quiet
 *                   lead-in and the step's whole decay before the next one (onset analysis of each raw).
 *   vo/a01          the radio forecast starts at 后半夜 (the dropped 今天夜间到明天白天，晴 contradicted the snow);
 *                   cut in the 70 ms of silence before 后's aspiration.
 */
import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { ROOT } from './paths'
import { runOk } from './proc'

export interface AudioCut {
  /** raw file relative to the repo root */
  src: string
  /** span start in source seconds */
  start: number
  /** span end in source seconds (default: the end of the raw) */
  end?: number
  /** fade-in seconds (default 0.005) */
  fadeIn?: number
  /** fade-out seconds at the end of the span (default 0: none) */
  fadeOut?: number
  /** extra ffmpeg audio filters applied after the trim and fades (clean-up EQ, de-essing, compression) */
  filter?: string
}

const A = 'assets/src/assets/audio/'
const BREATH_CLEAN = 'highpass=f=140,adeclick=w=40:o=75,lowpass=f=4200,lowpass=f=5200,lowpass=f=6500,deesser=i=0.5:m=0.5:f=0.5,acompressor=threshold=-26dB:ratio=2.5:attack=20:release=300:makeup=2.4'

/** Web path (relative to public/) → the cut it is built from. */
export const AUDIO_CUTS: Record<string, AudioCut> = {
  'assets/audio/step_tile.m4a': { src: A + 'fs_slipper_tile.wav', start: 5.9, end: 6.5, fadeOut: 0.08 },
  'assets/audio/step_stairs.m4a': { src: A + 'fs_stairs_up.wav', start: 1.55, end: 2.1, fadeOut: 0.08 },
  'assets/audio/step_wet.m4a': { src: A + 'fs_wet_tile.wav', start: 0.07, end: 0.6, fadeOut: 0.08 },
  'assets/audio/step_dust.m4a': { src: A + 'fs_dust_step.wav', start: 2.7, end: 3.3, fadeOut: 0.1 },
  'assets/audio/step_snow.m4a': { src: A + 'fs_snow_crunch.wav', start: 1.69, end: 2.2, fadeOut: 0.08 },
  'assets/audio/step_concrete.m4a': { src: A + 'fs_stairs_down.wav', start: 4.64, end: 5.12, fadeOut: 0.08 },
  'assets/audio/vo/a01.m4a': { src: A + 'vo/a01.wav', start: 2.8, fadeIn: 0.01 },
  // the player's breathing (tension layer): the close-miked generated takes had mouth clicks, hiss and a harsh
  // 5–8 kHz edge that made the loop tiring. Whole take (the loop stays seamless), cleaned: low cut, high cut,
  // de-essed, de-clicked, gently compressed so peaks no longer jump out.
  'assets/audio/br_player_tense.m4a': { src: A + 'br_player_tense.wav', start: 0, fadeIn: 0.001, filter: BREATH_CLEAN },
  'assets/audio/br_player_calm.m4a': { src: A + 'br_player_calm.wav', start: 0, fadeIn: 0.001, filter: BREATH_CLEAN },
}

export function audioCutFor(webPath: string): AudioCut | undefined {
  return AUDIO_CUTS[webPath.replace(/^\/+/, '')]
}

export const resolveCutSrc = (src: string) => (isAbsolute(src) ? src : join(ROOT, src))

/** ffmpeg audio filter for a cut (pure; unit-tested). */
export function cutFilter(c: AudioCut, srcDuration: number): string {
  const end = Math.min(c.end ?? srcDuration, srcDuration)
  const len = Math.max(0.01, end - c.start)
  const f = [`atrim=start=${c.start}:end=${end.toFixed(4)}`, 'asetpts=PTS-STARTPTS', `afade=t=in:st=0:d=${c.fadeIn ?? 0.005}`]
  if (c.fadeOut) f.push(`afade=t=out:st=${Math.max(0, len - c.fadeOut).toFixed(4)}:d=${c.fadeOut}`)
  if (c.filter) f.push(c.filter)
  return f.join(',')
}

/** Write the cut as 48 kHz float WAV (lossless input for the normal audio build). */
export async function renderCut(c: AudioCut, srcDuration: number, outWav: string): Promise<void> {
  mkdirSync(dirname(outWav), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', resolveCutSrc(c.src), '-vn', '-af', cutFilter(c, srcDuration), '-ar', '48000', '-c:a', 'pcm_f32le', outWav], { timeoutMs: 300000 })
}

/** One sound placed in a built pre-roll: a span of the raw, its gain and playback speed, at time `t`. */
export interface PrerollEvent { t: number; span: [number, number]; gain: number; speed?: number }

/**
 * A raw with a built pre-roll in front of it: `length` seconds of the raw's own room tone (`bed`, ping-ponged so the
 * loop has no seam) with spans of the raw placed over it, then the untouched take.
 */
export interface AudioPreroll { src: string; length: number; bed: [number, number]; events: PrerollEvent[] }

/** Web path → pre-roll recipe. */
export const AUDIO_PREROLLS: Record<string, AudioPreroll> = {
  // V17 (endings 1 and 2b): 韩's breath over the PA before 「……六号床。」, made from the take's two breaths
  // (A = 0–0.5 s, B = 4.25–4.85 s) over its room tone (0.55–1.55 s); 六号床 starts at 6.0 + 1.9 s (STORY round 3)
  'assets/audio/vo/v17.m4a': {
    src: A + 'vo/v17.wav', length: 6.0, bed: [0.55, 1.55],
    events: [
      { t: 0.35, span: [0, 0.5], gain: 0.7 },
      { t: 1.95, span: [4.25, 4.85], gain: 0.4 },
      { t: 3.25, span: [0, 0.5], gain: 0.8, speed: 0.95 },
      { t: 4.55, span: [0, 0.5], gain: 0.6, speed: 1.04 },
      { t: 5.3, span: [4.25, 4.85], gain: 0.22, speed: 0.97 },
    ],
  },
}

export function audioPrerollFor(webPath: string): AudioPreroll | undefined {
  return AUDIO_PREROLLS[webPath.replace(/^\/+/, '')]
}

/** ffmpeg filter graph for a pre-roll (input 0 = the raw, mono 48 kHz; output [out]). Pure; unit-tested. */
export function prerollGraph(p: AudioPreroll, sr = 48000): string {
  const [b0, b1] = p.bed
  const reps = Math.ceil(p.length / (2 * (b1 - b0))) + 1
  const parts: string[] = []
  const n = p.events.length
  parts.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=${sr}:channel_layouts=mono,asplit=${n + 2}[take]${Array.from({ length: n + 1 }, (_, i) => `[s${i}]`).join('')}`)
  parts.push(`[s${n}]atrim=start=${b0}:end=${b1},asetpts=PTS-STARTPTS,asplit=2[bf][bb];[bb]areverse[br];[bf][br]concat=n=2:v=0:a=1,aloop=loop=${reps}:size=${Math.round(2 * (b1 - b0) * sr)},atrim=end=${p.length},asetpts=PTS-STARTPTS[bed]`)
  p.events.forEach((e, i) => {
    const sp = e.speed && e.speed !== 1 ? `,asetrate=${Math.round(sr * e.speed)},aresample=${sr}` : ''
    const ms = Math.round(e.t * 1000)
    parts.push(`[s${i}]atrim=start=${e.span[0]}:end=${e.span[1]},asetpts=PTS-STARTPTS${sp},volume=${e.gain},adelay=${ms}:all=1[e${i}]`)
  })
  parts.push(`[bed]${p.events.map((_, i) => `[e${i}]`).join('')}amix=inputs=${n + 1}:normalize=0:duration=first,atrim=end=${p.length},asetpts=PTS-STARTPTS[pre]`)
  parts.push('[pre][take]concat=n=2:v=0:a=1[out]')
  return parts.join(';')
}

/** Write the raw with its pre-roll as 48 kHz float WAV (then the normal audio build normalizes and encodes it). */
export async function renderPreroll(p: AudioPreroll, outWav: string): Promise<void> {
  mkdirSync(dirname(outWav), { recursive: true })
  await runOk('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', resolveCutSrc(p.src), '-filter_complex', prerollGraph(p), '-map', '[out]', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_f32le', outWav], { timeoutMs: 300000 })
}
