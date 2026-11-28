/** Shared ffmpeg argument helpers. */

export const FPS = 30
export const VIDEO_W = 1440
export const VIDEO_H = 1080

/** H.264 High yuv420p, no audio, faststart. `crf` 20 for real assets, higher for placeholders. */
export function x264Args(opts: { crf?: number; preset?: string } = {}): string[] {
  return [
    '-an', '-c:v', 'libx264', '-preset', opts.preset ?? 'medium', '-crf', String(opts.crf ?? 20),
    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS), '-bf', '2',
    '-movflags', '+faststart', '-map_metadata', '-1',
  ]
}

/** Even pixel size for a region of the 1440x1080 frame (yuv420p needs even dimensions). */
export function regionSize(region: readonly number[] | undefined, w = VIDEO_W, h = VIDEO_H): { w: number; h: number } {
  if (!isRegion(region)) return { w, h }
  const [x0, y0, x1, y1] = region
  const even = (n: number) => Math.max(16, 2 * Math.round(n / 2))
  return { w: even(Math.abs(x1 - x0) * w), h: even(Math.abs(y1 - y0) * h) }
}

export function isRegion(r: readonly number[] | undefined | null): r is [number, number, number, number] {
  return Array.isArray(r) && r.length === 4 && r.every(n => typeof n === 'number' && Number.isFinite(n))
    && r[2]! > r[0]! && r[3]! > r[1]! && r[0]! >= 0 && r[1]! >= 0 && r[2]! <= 1 && r[3]! <= 1
    && !(r[0] === 0 && r[1] === 0 && r[2] === 1 && r[3] === 1)
}

/** ffmpeg crop filter for a fractional region (applied to the input's own size). */
export function cropFilter(r: [number, number, number, number]): string {
  const [x0, y0, x1, y1] = r
  return `crop=w='trunc(iw*${(x1 - x0).toFixed(5)}/2)*2':h='trunc(ih*${(y1 - y0).toFixed(5)}/2)*2':x='iw*${x0.toFixed(5)}':y='ih*${y0.toFixed(5)}'`
}

/** Audio encoder args by target extension (AAC .m4a by default). */
export function audioEncodeArgs(ext: string, channels: number): string[] {
  switch (ext) {
    case '.mp3': return ['-c:a', 'libmp3lame', '-q:a', '3']
    case '.wav': return ['-c:a', 'pcm_s16le']
    case '.ogg':
    case '.oga': return ['-c:a', 'libvorbis', '-q:a', '5']
    case '.opus': return ['-c:a', 'libopus', '-b:a', channels > 1 ? '128k' : '96k']
    case '.flac': return ['-c:a', 'flac']
    case '.aac': return ['-c:a', 'aac', '-b:a', channels > 1 ? '160k' : '96k', '-f', 'adts']
    default: return ['-c:a', 'aac', '-b:a', channels > 1 ? '160k' : '96k', '-movflags', '+faststart']
  }
}

/** Parse "All:0.9123" from ffmpeg's ssim filter output. */
export function parseSsim(stderr: string): number | null {
  const m = /SSIM[^\n]*All:([0-9.]+)/.exec(stderr)
  if (!m) return null
  const v = parseFloat(m[1]!)
  return Number.isFinite(v) ? v : null
}
