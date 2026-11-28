/**
 * Image cache: fetch → createImageBitmap → backend upload (GL texture / DOM url), LRU by bytes.
 * Two pools: colour stills (RGBA, 160 MB) and single-channel maps (depth / ambient masks, R8, 32 MB).
 * A missing or undecodable file never throws: its handle settles as `failed` (backends draw a neutral dark
 * texture instead) and the problem is logged once.
 */
import { assetUrl } from '../core/assets'
import { gridFromImage, type SampleGrid } from './grid'
import { warnOnce } from './log'
import { ByteLru } from './lru'

export type ImageKind = 'rgba' | 'map'

export const RGBA_BUDGET = 160 * 1024 * 1024
export const MAP_BUDGET = 32 * 1024 * 1024
const RETRY_AFTER_MS = 20000
const MAX_PARALLEL_DECODES = 3

export type Decoded = ImageBitmap | HTMLImageElement

export interface ImageUploader<T> {
  /** turn a decoded image into a backend value; returns null if the backend can't take it */
  upload(img: Decoded, kind: ImageKind, url: string): { value: T; bytes: number } | null
  destroy(value: T): void
  /** largest texture side the backend accepts */
  maxSize(): number
}

export interface ImageHandle<T> {
  readonly path: string
  readonly kind: ImageKind
  value: T | null
  failed: boolean
  grid: SampleGrid | null
  width: number
  height: number
  /** settles when loaded or failed; never rejects */
  readonly ready: Promise<void>
  readonly settled: boolean
}

interface Slot<T> extends ImageHandle<T> {
  settled: boolean
  pins: number
  failedAt: number
  releaseWhenFree: boolean
  resolve: () => void
}

/** the public face of an ImageStore (methods only, so stores of any texture type are interchangeable) */
export interface ImageCache<T = unknown> {
  acquire(path: string, kind: ImageKind): ImageHandle<T>
  unpin(h: ImageHandle<T> | null | undefined): void
  preload(path: string, kind: ImageKind): void
  release(path: string): void
  forgetAll(): void
  clear(): void
  stats(): { count: number; bytes: number }
}

export class ImageStore<T> implements ImageCache<T> {
  private slots = new Map<string, Slot<T>>()
  private rgba: ByteLru<Slot<T>>
  private maps: ByteLru<Slot<T>>
  private active = 0
  private queue: (() => void)[] = []
  private generation = 0

  constructor(private up: ImageUploader<T>, budgets: { rgba?: number; map?: number } = {}) {
    const evict = (key: string, slot: Slot<T>) => {
      if (slot.value != null) this.up.destroy(slot.value)
      slot.value = null
      if (this.slots.get(key) === slot) this.slots.delete(key)
    }
    this.rgba = new ByteLru<Slot<T>>(budgets.rgba ?? RGBA_BUDGET, evict)
    this.maps = new ByteLru<Slot<T>>(budgets.map ?? MAP_BUDGET, evict)
  }

  private lru(kind: ImageKind): ByteLru<Slot<T>> { return kind === 'map' ? this.maps : this.rgba }

  /** get or load an image and pin it (pinned images are never evicted) */
  acquire(path: string, kind: ImageKind): ImageHandle<T> {
    const s = this.load(path, kind)
    s.pins++
    s.releaseWhenFree = false
    this.lru(s.kind).pin(path)
    return s
  }

  unpin(h: ImageHandle<T> | null | undefined): void {
    if (!h) return
    const s = this.slots.get(h.path)
    if (!s || s !== h) return
    s.pins = Math.max(0, s.pins - 1)
    this.lru(s.kind).unpin(h.path)
    if (s.pins === 0 && s.releaseWhenFree) this.drop(s)
  }

  preload(path: string, kind: ImageKind): void {
    const s = this.load(path, kind)
    this.lru(s.kind).get(path)
  }

  release(path: string): void {
    const s = this.slots.get(path)
    if (!s) return
    if (s.pins > 0) { s.releaseWhenFree = true; return }
    this.drop(s)
  }

  /** forget every texture without destroying (GL context lost: they are already gone) */
  forgetAll(): void {
    this.generation++
    for (const s of this.slots.values()) { s.value = null; s.failed = true; if (!s.settled) { s.settled = true; s.resolve() } }
    this.slots.clear()
    this.rgba.forgetAll()
    this.maps.forgetAll()
  }

  clear(): void {
    this.generation++
    this.rgba.clear()
    this.maps.clear()
    for (const s of this.slots.values()) { if (!s.settled) { s.settled = true; s.resolve() } }
    this.slots.clear()
  }

  stats(): { count: number; bytes: number } {
    return { count: this.rgba.size + this.maps.size, bytes: this.rgba.bytes + this.maps.bytes }
  }

  // ---------------------------------------------------------------- internals

  private load(path: string, kind: ImageKind): Slot<T> {
    const existing = this.slots.get(path)
    if (existing) {
      if (existing.failed && existing.settled && existing.pins === 0 && performance.now() - existing.failedAt > RETRY_AFTER_MS) {
        this.drop(existing)
      } else {
        return existing
      }
    }
    let resolve!: () => void
    const ready = new Promise<void>(r => { resolve = r })
    const slot: Slot<T> = {
      path, kind, value: null, failed: false, grid: null, width: 0, height: 0, ready, settled: false,
      pins: 0, failedAt: 0, releaseWhenFree: false, resolve,
    }
    this.slots.set(path, slot)
    // account the slot now (0 bytes) so pin/unpin work before the decode finishes
    this.lru(kind).set(path, slot, 0)
    const gen = this.generation
    this.enqueue(() => this.fetchDecode(slot, gen))
    return slot
  }

  private enqueue(job: () => Promise<void>): void {
    const run = () => {
      this.active++
      job().finally(() => {
        this.active--
        const next = this.queue.shift()
        if (next) next()
      })
    }
    if (this.active < MAX_PARALLEL_DECODES) run()
    else this.queue.push(run)
  }

  private async fetchDecode(slot: Slot<T>, gen: number): Promise<void> {
    const url = assetUrl(slot.path)
    let img: Decoded | null = null
    try {
      if (this.slots.get(slot.path) !== slot) return
      img = await decodeImage(url, slot.kind, this.up.maxSize())
      if (gen !== this.generation || this.slots.get(slot.path) !== slot) return
      const w = (img as ImageBitmap).width || (img as HTMLImageElement).naturalWidth
      const h = (img as ImageBitmap).height || (img as HTMLImageElement).naturalHeight
      if (slot.kind === 'map') slot.grid = gridFromImage(img)
      const r = this.up.upload(img, slot.kind, url)
      if (!r) throw new Error('upload failed')
      slot.value = r.value
      slot.width = w
      slot.height = h
      this.lru(slot.kind).set(slot.path, slot, r.bytes)
    } catch (err) {
      slot.failed = true
      slot.failedAt = performance.now()
      warnOnce('img:' + slot.path, `missing or undecodable image: ${slot.path}`, err instanceof Error ? err.message : err)
    } finally {
      if (img && 'close' in img && typeof img.close === 'function') {
        try { img.close() } catch { /* ignore */ }
      }
      slot.settled = true
      slot.resolve()
    }
  }

  private drop(s: Slot<T>): void {
    const l = this.lru(s.kind)
    if (!l.delete(s.path)) return
    if (this.slots.get(s.path) === s) this.slots.delete(s.path)
  }
}

async function decodeImage(url: string, kind: ImageKind, maxSize: number): Promise<Decoded> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  if (typeof createImageBitmap === 'function') {
    try {
      const opts: ImageBitmapOptions = {
        premultiplyAlpha: 'none',
        colorSpaceConversion: kind === 'map' ? 'none' : 'default',
      }
      let bmp = await createImageBitmap(blob, opts)
      if (bmp.width > maxSize || bmp.height > maxSize) {
        const k = maxSize / Math.max(bmp.width, bmp.height)
        const small = await createImageBitmap(bmp, {
          ...opts, resizeWidth: Math.floor(bmp.width * k), resizeHeight: Math.floor(bmp.height * k), resizeQuality: 'high',
        })
        bmp.close()
        bmp = small
      }
      return bmp
    } catch {
      // fall through to <img> decoding (older Safari, unusual formats)
    }
  }
  const objectUrl = URL.createObjectURL(blob)
  try {
    const el = new Image()
    el.decoding = 'async'
    el.src = objectUrl
    await el.decode()
    return el
  } finally {
    // the decoded pixels stay alive with the element; the blob url is no longer needed after decode
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
  }
}
