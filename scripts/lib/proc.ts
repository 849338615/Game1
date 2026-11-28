/** Child-process helpers (ffmpeg/ffprobe), a small concurrency limiter and hashing utilities. */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'

export interface RunResult { code: number; stdout: string; stderr: string }

export interface RunOptions {
  /** bytes written to stdin (then closed) */
  input?: Buffer | Uint8Array
  timeoutMs?: number
  cwd?: string
}

/** Run a command; resolves with exit code and output (never rejects for a non-zero exit). */
export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise(resolve => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const done = (r: RunResult) => { if (!settled) { settled = true; resolve(r) } }
    let child
    try {
      child = spawn(cmd, args, { cwd: opts.cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (e) {
      done({ code: -1, stdout: '', stderr: String((e as Error).message) })
      return
    }
    const timer = opts.timeoutMs ? setTimeout(() => { child.kill('SIGKILL'); stderr += `\n[timeout after ${opts.timeoutMs} ms]` }, opts.timeoutMs) : null
    child.stdout.on('data', d => { stdout += d; if (stdout.length > 4_000_000) stdout = stdout.slice(-2_000_000) })
    child.stderr.on('data', d => { stderr += d; if (stderr.length > 400_000) stderr = stderr.slice(-200_000) })
    child.on('error', e => { if (timer) clearTimeout(timer); done({ code: -1, stdout, stderr: stderr + String(e.message) }) })
    child.on('close', code => { if (timer) clearTimeout(timer); done({ code: code ?? -1, stdout, stderr }) })
    child.stdin.on('error', () => { /* process exited before reading all input */ })
    if (opts.input) child.stdin.end(opts.input)
    else child.stdin.end()
  })
}

/** Run and throw a readable error (last stderr lines) on failure. */
export async function runOk(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  const r = await run(cmd, args, opts)
  if (r.code !== 0) {
    const tail = r.stderr.trim().split('\n').slice(-8).join('\n')
    throw new Error(`${cmd} exited with ${r.code}: ${tail}`)
  }
  return r
}

export async function hasCommand(cmd: string): Promise<boolean> {
  const r = await run(cmd, ['-version'], { timeoutMs: 15000 })
  return r.code === 0
}

/** ffprobe: duration in seconds (container), or null. */
export async function probeDuration(file: string): Promise<number | null> {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { timeoutMs: 60000 })
  const d = parseFloat(r.stdout.trim())
  return r.code === 0 && Number.isFinite(d) ? d : null
}

export interface VideoInfo { width: number; height: number; frames: number; duration: number; fps: number }

/** ffprobe: first video stream info (exact frame count by decoding). */
export async function probeVideo(file: string): Promise<VideoInfo | null> {
  const r = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=width,height,nb_read_frames,r_frame_rate:format=duration', '-of', 'json', file,
  ], { timeoutMs: 120000 })
  if (r.code !== 0) return null
  try {
    const j = JSON.parse(r.stdout)
    const s = j.streams?.[0]
    if (!s) return null
    const [num, den] = String(s.r_frame_rate ?? '30/1').split('/').map(Number)
    return {
      width: Number(s.width), height: Number(s.height), frames: Number(s.nb_read_frames),
      duration: Number(j.format?.duration ?? 0), fps: den ? num! / den : num!,
    }
  } catch {
    return null
  }
}

export async function probeHasAudio(file: string): Promise<boolean> {
  const r = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { timeoutMs: 60000 })
  return r.code === 0 && r.stdout.trim().length > 0
}

/** Concurrency limiter: limit(fn) runs at most `n` fns at once. */
export function createLimiter(n: number) {
  let active = 0
  const queue: (() => void)[] = []
  const next = () => {
    if (active >= n) return
    const job = queue.shift()
    if (job) { active++; job() }
  }
  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        fn().then(resolve, reject).finally(() => { active--; next() })
      })
      next()
    })
  }
}

export function defaultConcurrency(): number {
  const n = cpus().length || 2
  return Math.max(2, Math.min(6, Math.floor(n * 0.75)))
}

export function sha1(s: string): string {
  return createHash('sha1').update(s).digest('hex')
}

/** Short stable signature of any JSON-able value. */
export function signature(v: unknown): string {
  return sha1(JSON.stringify(v)).slice(0, 16)
}

/** 32-bit FNV-1a hash (deterministic seeds / pitches from ids). */
export function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** hash → [0, 1) */
export function hashUnit(s: string): number {
  return hash32(s) / 4294967296
}

/** Run a command and collect stdout as binary (e.g. ffmpeg decoding to raw PCM on pipe:1). */
export function runBuffer(cmd: string, args: string[], opts: RunOptions = {}): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise(resolve => {
    const chunks: Buffer[] = []
    let stderr = ''
    let child
    try {
      child = spawn(cmd, args, { cwd: opts.cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (e) {
      resolve({ code: -1, stdout: Buffer.alloc(0), stderr: String((e as Error).message) })
      return
    }
    const timer = opts.timeoutMs ? setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs) : null
    child.stdout.on('data', (d: Buffer) => chunks.push(d))
    child.stderr.on('data', d => { stderr += d; if (stderr.length > 400_000) stderr = stderr.slice(-200_000) })
    child.on('error', e => { if (timer) clearTimeout(timer); resolve({ code: -1, stdout: Buffer.concat(chunks), stderr: stderr + e.message }) })
    child.on('close', code => { if (timer) clearTimeout(timer); resolve({ code: code ?? -1, stdout: Buffer.concat(chunks), stderr }) })
    child.stdin.on('error', () => { /* ignore */ })
    if (opts.input) child.stdin.end(opts.input)
    else child.stdin.end()
  })
}

export interface AudioInfo { channels: number; sampleRate: number; duration: number }

export async function probeAudio(file: string): Promise<AudioInfo | null> {
  const r = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels,sample_rate:format=duration', '-of', 'json', file], { timeoutMs: 60000 })
  if (r.code !== 0) return null
  try {
    const j = JSON.parse(r.stdout)
    const s = j.streams?.[0]
    if (!s) return null
    return { channels: Number(s.channels) || 1, sampleRate: Number(s.sample_rate) || 48000, duration: Number(j.format?.duration ?? 0) }
  } catch {
    return null
  }
}
