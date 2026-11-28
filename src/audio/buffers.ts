/**
 * Fetch + decode short sounds into AudioBuffers, kept in a byte-budgeted LRU (40 MB by default).
 * A missing or undecodable file is warned about once and resolves to null (callers skip the sound).
 * Network errors and timeouts may be retried after a cool-down; 404s and decode errors are not.
 */
import { assetUrl } from '../core/assets'
import { warnOnce } from './log'
import { ByteLru } from './lru'
import { findLoopBounds } from './procedural'

export const DEFAULT_BUFFER_BUDGET = 40 * 1024 * 1024
const LOAD_TIMEOUT_MS = 20000
const RETRY_AFTER_MS = 30000

/** decodeAudioData that works with both the promise and the legacy callback form (old Safari) */
export function decodeAudio(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false
    const ok = (b: AudioBuffer) => { if (!settled) { settled = true; resolve(b) } }
    const fail = (e?: unknown) => { if (!settled) { settled = true; reject(e instanceof Error ? e : new Error('decode failed')) } }
    try {
      const p = ctx.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined
      if (p && typeof p.then === 'function') p.then(ok, fail)
    } catch (e) {
      fail(e)
    }
  })
}

export function bufferBytes(b: AudioBuffer): number {
  return b.length * b.numberOfChannels * 4
}

export class BufferStore {
  private lru: ByteLru<AudioBuffer>
  private pending = new Map<string, Promise<AudioBuffer | null>>()
  /** path -> permanent failure (true) or retry-after timestamp */
  private failed = new Map<string, true | number>()
  private bounds = new Map<string, { start: number; end: number }>()

  constructor(
    private ctx: BaseAudioContext,
    budget = DEFAULT_BUFFER_BUDGET,
    private resolve: (path: string) => string = assetUrl,
  ) {
    this.lru = new ByteLru<AudioBuffer>(budget, key => this.bounds.delete(key))
  }

  /** decoded and cached (marks it recently used) */
  peek(path: string): AudioBuffer | undefined {
    return this.lru.get(path)
  }

  isFailed(path: string): boolean {
    const f = this.failed.get(path)
    if (f === undefined) return false
    if (f === true) return true
    if (Date.now() >= f) { this.failed.delete(path); return false }
    return true
  }

  load(path: string): Promise<AudioBuffer | null> {
    const hit = this.lru.get(path)
    if (hit) return Promise.resolve(hit)
    if (this.isFailed(path)) return Promise.resolve(null)
    const p = this.pending.get(path)
    if (p) return p
    const job = this.fetchDecode(path).finally(() => this.pending.delete(path))
    this.pending.set(path, job)
    return job
  }

  pin(path: string): void { this.lru.pin(path) }
  unpin(path: string): void { this.lru.unpin(path) }

  /** loop points (seconds) that skip encoder priming/padding silence */
  loopBounds(path: string, buf: AudioBuffer): { start: number; end: number } {
    let b = this.bounds.get(path)
    if (!b) {
      const chans: Float32Array[] = []
      for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c))
      const s = findLoopBounds(chans)
      b = { start: s.start / buf.sampleRate, end: s.end / buf.sampleRate }
      this.bounds.set(path, b)
    }
    return b
  }

  stats(): { bytes: number; count: number; budget: number; pending: number; failed: number } {
    return { bytes: this.lru.bytes, count: this.lru.size, budget: this.lru.budget, pending: this.pending.size, failed: this.failed.size }
  }

  private async fetchDecode(path: string): Promise<AudioBuffer | null> {
    const url = this.resolve(path)
    const ac = typeof AbortController === 'function' ? new AbortController() : null
    const timer = setTimeout(() => ac?.abort(), LOAD_TIMEOUT_MS)
    let data: ArrayBuffer
    try {
      const res = await fetch(url, ac ? { signal: ac.signal } : undefined)
      if (!res.ok) {
        this.failed.set(path, res.status === 404 || res.status === 410 ? true : Date.now() + RETRY_AFTER_MS)
        warnOnce('http:' + path, `sound file unavailable (${res.status}): ${path}`)
        return null
      }
      data = await res.arrayBuffer()
    } catch (e) {
      this.failed.set(path, Date.now() + RETRY_AFTER_MS)
      warnOnce('net:' + path, `sound file failed to load: ${path}`, e)
      return null
    } finally {
      clearTimeout(timer)
    }
    try {
      if (data.byteLength === 0) throw new Error('empty file')
      const buf = await decodeAudio(this.ctx, data)
      this.lru.set(path, buf, bufferBytes(buf))
      return buf
    } catch (e) {
      this.failed.set(path, true)
      warnOnce('decode:' + path, `sound file could not be decoded: ${path}`, e)
      return null
    }
  }
}
