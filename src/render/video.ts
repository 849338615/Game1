/**
 * Video element pool (shared by both backends).
 *
 * iPad Safari rules: at most MAX_VIDEOS elements hold a `src` at once; every element is `muted playsinline
 * preload="auto"` and lives IN the DOM behind the (opaque) canvas, because WebKit may pause videos it
 * considers invisible; released elements get `removeAttribute('src'); load()` so the decoder is freed.
 * New frames are detected with requestVideoFrameCallback, falling back to polling `currentTime`.
 */
import { assetUrl } from '../core/assets'
import { warnOnce } from './log'

export const MAX_VIDEOS = 6

type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number; presentedFrames?: number }) => void) => number
  cancelVideoFrameCallback?: (h: number) => void
}

export interface VideoEntry {
  readonly id: number
  readonly path: string
  readonly el: HTMLVideoElement
  state: 'loading' | 'ready' | 'error'
  pins: number
  lastUsed: number
  /** bumps whenever a new frame is available for upload */
  frameSerial: number
  /** media time of the newest frame */
  mediaTime: number
  /** the pool keeps this playing (re-plays it if the system paused it) */
  wantPlay: boolean
  ended: boolean
  loop: boolean
  /** release as soon as the last pin goes */
  releasing: boolean
  /** rVFC never delivered for this element: poll currentTime instead */
  poll: boolean
}

interface InternalEntry extends VideoEntry {
  rvfc: number | null
  lastPoll: number
  lastRvfcAt: number
  lastPlayTry: number
  waiters: Set<() => void>
  off: () => void
}

let nextId = 1

export class VideoPool {
  private entries = new Map<string, InternalEntry>()
  private free: HTMLVideoElement[] = []
  private clock = 0
  private rvfcSupported: boolean
  /** a play() was refused (Low Power Mode / no gesture yet): callers shorten their waits */
  playBlocked = false
  private disposed = false

  constructor(private holder: HTMLElement, readonly max = MAX_VIDEOS) {
    this.rvfcSupported = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype
  }

  /** elements currently holding a src */
  get count(): number { return this.entries.size }

  list(): VideoEntry[] { return [...this.entries.values()] }

  get(path: string): VideoEntry | undefined { return this.entries.get(path) }

  /** get (or start loading) a video and pin it. Returns null if every slot is pinned. */
  acquire(path: string, opts: { loop?: boolean } = {}): VideoEntry | null {
    let e = this.entries.get(path) ?? null
    if (!e) e = this.create(path)
    if (!e) {
      warnOnce('pool-full:' + path, `video pool full (${this.max} pinned); cannot play ${path}`)
      return null
    }
    e.pins++
    e.releasing = false
    e.lastUsed = ++this.clock
    this.setLoop(e, !!opts.loop)
    return e
  }

  unpin(entry: VideoEntry | null | undefined): void {
    if (!entry) return
    const e = this.entries.get(entry.path)
    if (!e || e !== entry) return
    e.pins = Math.max(0, e.pins - 1)
    e.lastUsed = ++this.clock
    if (e.pins > 0) return
    e.wantPlay = false
    try { e.el.pause() } catch { /* ignore */ }
    if (e.releasing) { this.drop(e); return }
    // pre-seek to frame 0 so the next use starts instantly
    this.rewind(e)
  }

  /** warm a video file (no pin). Skipped when every slot is pinned. */
  preload(path: string, opts: { loop?: boolean } = {}): void {
    const e = this.entries.get(path)
    if (e) {
      e.lastUsed = ++this.clock
      e.releasing = false
      if (e.state === 'error' && e.pins === 0) {
        // retry a failed file on an explicit preload
        this.drop(e)
        this.create(path, opts.loop)
      }
      return
    }
    this.create(path, opts.loop)
  }

  /**
   * Warm a list of video files, most needed first (no pins). Files already held are kept warm. A new file takes a
   * free slot, or evicts an unpinned entry this pass has not reached yet (never a file listed earlier): the least
   * recently used one that is not listed at all, else the one listed last. When there is none, it is skipped. A
   * list longer than the free slots therefore keeps its head and drops its tail, and running the same list again
   * loads nothing.
   */
  preloadList(paths: readonly string[]): void {
    const rank = new Map<string, number>()
    paths.forEach((p, i) => { if (typeof p === 'string' && !rank.has(p)) rank.set(p, i) })
    const mark = this.clock
    for (const path of paths) {
      if (this.disposed) return
      if (typeof path !== 'string' || !path) continue
      if (this.entries.has(path)) { this.preload(path); continue }
      if (this.entries.size >= this.max) {
        let stale: InternalEntry | null = null
        let tail: InternalEntry | null = null
        for (const x of this.entries.values()) {
          if (x.pins > 0 || x.lastUsed > mark) continue
          const r = rank.get(x.path)
          if (r === undefined) { if (!stale || x.lastUsed < stale.lastUsed) stale = x }
          else if (!tail || r > rank.get(tail.path)!) tail = x
        }
        const victim = stale ?? tail
        if (!victim) continue
        this.drop(victim)
      }
      this.create(path)
    }
  }

  /** free a file's element now, or as soon as it is unpinned */
  release(path: string): void {
    const e = this.entries.get(path)
    if (!e) return
    if (e.pins > 0) { e.releasing = true; return }
    this.drop(e)
  }

  setLoop(entry: VideoEntry, loop: boolean): void {
    entry.loop = loop
    entry.el.loop = loop
    if (loop) entry.el.setAttribute('loop', '')
    else entry.el.removeAttribute('loop')
  }

  rewind(entry: VideoEntry): void {
    entry.ended = false
    try {
      if (entry.el.readyState >= 1 && entry.el.currentTime !== 0) entry.el.currentTime = 0
    } catch { /* not seekable yet */ }
  }

  /** true once a frame can be uploaded */
  hasFrame(entry: VideoEntry): boolean {
    return entry.state !== 'error' && entry.el.readyState >= 2 && entry.el.videoWidth > 0
  }

  /** resolves true once the element has decoded data (readyState >= 2), false on error/timeout */
  whenLoaded(entry: VideoEntry, timeoutMs: number): Promise<boolean> {
    if (this.hasFrame(entry)) return Promise.resolve(true)
    if (entry.state === 'error') return Promise.resolve(false)
    const e = entry as InternalEntry
    return new Promise(resolve => {
      const t0 = performance.now()
      const check = () => {
        if (this.hasFrame(e)) done(true)
        else if (e.state === 'error' || !this.entries.has(e.path)) done(false)
        else if (performance.now() - t0 > timeoutMs) done(false)
      }
      const timer = setTimeout(() => done(this.hasFrame(e)), timeoutMs)
      const done = (v: boolean) => {
        clearTimeout(timer)
        e.waiters.delete(check)
        resolve(v)
      }
      e.waiters.add(check)
    })
  }

  /** start playback (never throws). Resolves false if the browser refused. */
  play(entry: VideoEntry): Promise<boolean> {
    const e = entry as InternalEntry
    e.wantPlay = true
    e.ended = false
    e.lastPlayTry = performance.now()
    if (e.state === 'error') return Promise.resolve(false)
    let p: Promise<void> | undefined
    try {
      p = e.el.play()
    } catch (err) {
      return Promise.resolve(false)
    }
    if (!p || typeof p.then !== 'function') return Promise.resolve(true)
    return p.then(
      () => { this.playBlocked = false; return true },
      (err: unknown) => {
        const name = (err as { name?: string })?.name
        if (name === 'NotAllowedError') {
          this.playBlocked = true
          warnOnce('play-blocked', 'video playback refused by the browser (Low Power Mode or no user gesture yet)')
        } else if (name !== 'AbortError') {
          warnOnce('play-fail:' + e.path, `video play failed: ${e.path}`, err)
        }
        return false
      },
    )
  }

  pause(entry: VideoEntry): void {
    entry.wantPlay = false
    try { entry.el.pause() } catch { /* ignore */ }
  }

  /**
   * Resolves with the media time of the first frame presented after `sinceSerial` while playing,
   * or null on error / timeout.
   */
  nextFrame(entry: VideoEntry, sinceSerial: number, timeoutMs: number): Promise<number | null> {
    const e = entry as InternalEntry
    return new Promise(resolve => {
      const check = () => {
        if (e.state === 'error' || !this.entries.has(e.path)) done(null)
        else if (e.frameSerial > sinceSerial && this.hasFrame(e)) done(e.mediaTime)
      }
      const timer = setTimeout(() => done(null), timeoutMs)
      let settled = false
      const done = (v: number | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        e.waiters.delete(check)
        resolve(v)
      }
      e.waiters.add(check)
      check()
    })
  }

  /** resolves when the clip ends (or errors / stalls / times out). */
  whenEnded(entry: VideoEntry, maxMs: number): Promise<'ended' | 'error' | 'timeout'> {
    // without a time to reach, 'time' never comes
    return this.whenPlayback(entry, maxMs, null) as Promise<'ended' | 'error' | 'timeout'>
  }

  /**
   * Resolves once playback reaches media time `t` seconds ('time'), or when the clip ends first, errors, stalls or
   * times out (as whenEnded).
   */
  whenTime(entry: VideoEntry, t: number, maxMs: number): Promise<'time' | 'ended' | 'error' | 'timeout'> {
    return this.whenPlayback(entry, maxMs, Number.isFinite(t) ? t : null)
  }

  private whenPlayback(entry: VideoEntry, maxMs: number, at: number | null): Promise<'time' | 'ended' | 'error' | 'timeout'> {
    const e = entry as InternalEntry
    return new Promise(resolve => {
      let lastSerial = e.frameSerial
      let lastProgress = performance.now()
      const check = () => {
        const now = performance.now()
        if (e.state === 'error' || !this.entries.has(e.path)) return done('error')
        const d = e.el.duration
        if (e.ended || e.el.ended || (Number.isFinite(d) && d > 0 && e.el.currentTime >= d - 0.03 && e.el.paused)) return done('ended')
        if (at != null && e.el.currentTime >= at) return done('time')
        if (e.frameSerial !== lastSerial) { lastSerial = e.frameSerial; lastProgress = now }
        else if (now - lastProgress > 2500 && !e.el.seeking) {
          warnOnce('stall:' + e.path, `video stalled: ${e.path}`)
          return done('timeout')
        }
      }
      const timer = setTimeout(() => done('timeout'), maxMs)
      let settled = false
      const done = (v: 'time' | 'ended' | 'error' | 'timeout') => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        clearInterval(iv)
        e.waiters.delete(check)
        resolve(v)
      }
      // also check on a timer so it settles even when no frames are being drawn
      const iv = setInterval(check, 100)
      e.waiters.add(check)
    })
  }

  /** per-frame: polling fallback, keep-alive and waiter checks */
  tick(now: number): void {
    for (const e of this.entries.values()) {
      const el = e.el
      if (e.poll || !this.rvfcSupported) {
        if (el.readyState >= 2 && el.currentTime !== e.lastPoll) {
          e.lastPoll = el.currentTime
          e.frameSerial++
          e.mediaTime = el.currentTime
        }
      } else if (!el.paused && el.readyState >= 2 && el.currentTime > 0.25 && now - e.lastRvfcAt > 400 && e.frameSerial === 0) {
        // rVFC silently not firing on this element: switch it to polling
        e.poll = true
      }
      if (e.wantPlay && el.paused && !el.ended && e.state !== 'error' && now - e.lastPlayTry > 1200) {
        // the system paused it (backgrounding, interruptions): resume
        void this.play(e)
      }
      if (e.waiters.size) for (const w of [...e.waiters]) w()
    }
  }

  /** inside a user gesture: let every loaded element play once so later play() calls are allowed */
  bless(): void {
    for (const e of this.entries.values()) {
      if (e.wantPlay || e.pins > 0 || e.state === 'error') continue
      const el = e.el
      try {
        const p = el.play()
        if (p && typeof p.then === 'function') {
          p.then(() => { if (!e.wantPlay) { el.pause(); this.rewind(e) } }, () => { /* ignore */ })
        }
      } catch { /* ignore */ }
    }
  }

  /** put an element back into the hidden holder (DOM backend moves displayed elements around) */
  park(entry: VideoEntry): void {
    if (entry.el.parentNode !== this.holder) {
      this.holder.appendChild(entry.el)
      if (entry.wantPlay) void this.play(entry)
    }
    entry.el.removeAttribute('style')
  }

  dispose(): void {
    this.disposed = true
    for (const e of [...this.entries.values()]) this.drop(e)
    for (const el of this.free) el.remove()
    this.free = []
  }

  // ---------------------------------------------------------------- internals

  private create(path: string, loop = false): InternalEntry | null {
    if (this.disposed) return null
    if (this.entries.size >= this.max) {
      const victim = [...this.entries.values()].filter(e => e.pins === 0).sort((a, b) => a.lastUsed - b.lastUsed)[0]
      if (!victim) return null
      this.drop(victim)
    }
    const el = this.free.pop() ?? this.makeElement()
    const url = assetUrl(path)
    const e: InternalEntry = {
      id: nextId++, path, el, state: 'loading', pins: 0, lastUsed: ++this.clock, frameSerial: 0, mediaTime: 0,
      wantPlay: false, ended: false, loop, releasing: false, poll: false,
      rvfc: null, lastPoll: -1, lastRvfcAt: 0, lastPlayTry: 0, waiters: new Set(), off: () => {},
    }
    const onLoaded = () => {
      if (e.state !== 'error') e.state = 'ready'
    }
    const onError = () => {
      e.state = 'error'
      warnOnce('video-error:' + path, `missing or undecodable video: ${path}`)
      for (const w of [...e.waiters]) w()
    }
    const onEnded = () => { e.ended = true; for (const w of [...e.waiters]) w() }
    // a finished seek presents a new frame even while paused: make sure it gets uploaded
    const onSeeked = () => {
      e.frameSerial++
      e.mediaTime = el.currentTime
      for (const w of [...e.waiters]) w()
    }
    el.addEventListener('seeked', onSeeked)
    el.addEventListener('loadeddata', onLoaded)
    el.addEventListener('canplay', onLoaded)
    el.addEventListener('error', onError)
    el.addEventListener('ended', onEnded)
    e.off = () => {
      el.removeEventListener('loadeddata', onLoaded)
      el.removeEventListener('canplay', onLoaded)
      el.removeEventListener('error', onError)
      el.removeEventListener('ended', onEnded)
      el.removeEventListener('seeked', onSeeked)
    }
    this.setLoop(e, loop)
    if (/^https?:/i.test(url)) {
      try {
        if (new URL(url).origin !== location.origin) el.crossOrigin = 'anonymous'
      } catch { /* ignore */ }
    }
    el.src = url
    try { el.load() } catch { /* ignore */ }
    this.entries.set(path, e)
    this.watchFrames(e)
    return e
  }

  private watchFrames(e: InternalEntry): void {
    if (!this.rvfcSupported) return
    const el = e.el as RvfcVideo
    const cb = (_now: number, meta: { mediaTime: number }) => {
      if (this.entries.get(e.path) !== e) return
      e.frameSerial++
      e.mediaTime = meta.mediaTime
      e.lastRvfcAt = performance.now()
      if (e.waiters.size) for (const w of [...e.waiters]) w()
      e.rvfc = el.requestVideoFrameCallback!(cb)
    }
    try {
      e.rvfc = el.requestVideoFrameCallback!(cb)
    } catch {
      e.poll = true
    }
  }

  private makeElement(): HTMLVideoElement {
    const el = document.createElement('video')
    el.muted = true
    el.defaultMuted = true
    el.setAttribute('muted', '')
    el.playsInline = true
    el.setAttribute('playsinline', '')
    el.setAttribute('webkit-playsinline', '')
    el.preload = 'auto'
    el.setAttribute('preload', 'auto')
    el.controls = false
    el.disablePictureInPicture = true
    ;(el as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true
    el.setAttribute('aria-hidden', 'true')
    el.tabIndex = -1
    this.holder.appendChild(el)
    return el
  }

  private drop(e: InternalEntry): void {
    if (this.entries.get(e.path) === e) this.entries.delete(e.path)
    e.off()
    const el = e.el as RvfcVideo
    if (e.rvfc != null && el.cancelVideoFrameCallback) {
      try { el.cancelVideoFrameCallback(e.rvfc) } catch { /* ignore */ }
    }
    e.rvfc = null
    e.wantPlay = false
    try { el.pause() } catch { /* ignore */ }
    el.removeAttribute('src')
    try { el.load() } catch { /* ignore */ }
    for (const w of [...e.waiters]) w()
    e.waiters.clear()
    if (el.parentNode !== this.holder) this.holder.appendChild(el)
    el.removeAttribute('style')
    if (this.free.length < this.max && !this.disposed) this.free.push(el)
    else el.remove()
  }
}

export function isVideoPath(p: string): boolean {
  return /\.(mp4|m4v|mov|webm)(\?|#|$)/i.test(p)
}

export function isImagePath(p: string): boolean {
  return /\.(webp|png|jpe?g|avif|gif)(\?|#|$)/i.test(p)
}

/** depth maps and masks: single-channel textures */
export function isMapPath(p: string): boolean {
  return /(^|[/._-])(depth|amb|ambient|mask)([/._-]|$)/i.test(p)
}
