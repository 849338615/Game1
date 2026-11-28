/**
 * Streaming long beds through HTMLAudioElement -> MediaElementAudioSourceNode.
 *
 * iOS Safari only lets a media element play programmatically after it has been played once inside a user
 * gesture, so the engine keeps a pool of elements and "blesses" them all (a silent clip) inside the unlock
 * gesture; later streams reuse blessed elements by swapping `src`. A play() refused by autoplay policy is
 * retried on the next touch. Each element gets exactly one MediaElementAudioSourceNode for its lifetime.
 *
 * Media `loop` is not gapless, so looping streams crossfade between two elements near the end.
 */
import { warnOnce } from './log'
import { silentWavDataUri } from './procedural'

export interface MediaSlot {
  el: HTMLAudioElement
  node: MediaElementAudioSourceNode
  out: GainNode
  busy: boolean
  blessed: boolean
  blocked: boolean
  /** paused by the engine (page hidden), resume on return */
  held: boolean
}

let silentUri: string | null = null
function silent(): string {
  return (silentUri ??= silentWavDataUri())
}

function isNotAllowed(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { name?: string }).name === 'NotAllowedError'
}

export class MediaPool {
  private slots: MediaSlot[] = []
  private unsupported = false

  constructor(private ctx: AudioContext, initial = 8, private max = 14) {
    for (let i = 0; i < initial; i++) if (!this.create()) break
  }

  get supported(): boolean { return !this.unsupported }
  get busyCount(): number { return this.slots.filter(s => s.busy).length }
  get total(): number { return this.slots.length }
  /** elements currently playing audio (not paused) */
  get playingCount(): number { return this.slots.filter(s => s.busy && !s.el.paused).length }

  private create(): MediaSlot | null {
    if (this.unsupported || this.slots.length >= this.max) return null
    if (typeof Audio !== 'function' || typeof this.ctx.createMediaElementSource !== 'function') {
      this.unsupported = true
      return null
    }
    try {
      const el = new Audio()
      el.preload = 'auto'
      el.crossOrigin = 'anonymous'
      el.setAttribute('playsinline', '')
      el.setAttribute('webkit-playsinline', '')
      const node = this.ctx.createMediaElementSource(el)
      const out = this.ctx.createGain()
      node.connect(out)
      const slot: MediaSlot = { el, node, out, busy: false, blessed: false, blocked: false, held: false }
      this.slots.push(slot)
      return slot
    } catch (e) {
      this.unsupported = true
      warnOnce('media-unsupported', 'media element streaming unavailable; long sounds will be decoded instead', e)
      return null
    }
  }

  /** MUST run synchronously inside a user gesture: play a silent clip on every idle element once */
  bless(): void {
    for (const slot of this.slots) {
      if (slot.blessed || slot.busy) continue
      slot.blessed = true
      const el = slot.el
      try {
        el.src = silent()
        const p = el.play()
        const done = () => {
          if (slot.busy) return
          try { el.pause(); el.removeAttribute('src'); el.load() } catch { /* ignore */ }
        }
        // an AbortError (src swapped by a stream meanwhile) still counts: play() ran inside the gesture
        if (p && typeof p.then === 'function') p.then(done, e => { if (isNotAllowed(e)) slot.blessed = false; done() })
        else done()
      } catch {
        slot.blessed = false
      }
    }
  }

  /** inside a gesture: retry every play() that autoplay policy refused */
  retryBlocked(): void {
    for (const slot of this.slots) {
      if (!slot.busy || !slot.blocked || slot.held) continue
      slot.blocked = false
      playSlot(slot)
    }
  }

  acquire(): MediaSlot | null {
    let slot = this.slots.find(s => !s.busy && s.blessed) ?? this.slots.find(s => !s.busy) ?? this.create()
    if (!slot) return null
    slot.busy = true
    slot.blocked = false
    slot.held = false
    const now = this.ctx.currentTime
    slot.out.gain.cancelScheduledValues(now)
    slot.out.gain.setValueAtTime(1, now)
    return slot
  }

  release(slot: MediaSlot): void {
    if (!slot.busy) return
    slot.busy = false
    slot.blocked = false
    slot.held = false
    const el = slot.el
    el.onended = null
    el.onerror = null
    el.onloadedmetadata = null
    el.onplaying = null
    try { el.pause() } catch { /* ignore */ }
    try { el.removeAttribute('src'); el.load() } catch { /* ignore */ }
    try { slot.out.disconnect() } catch { /* ignore */ }
  }

  /** page hidden: pause every playing element */
  holdAll(): void {
    for (const s of this.slots) {
      if (!s.busy || s.el.paused) continue
      s.held = true
      try { s.el.pause() } catch { /* ignore */ }
    }
  }

  /** page visible again */
  resumeHeld(): void {
    for (const s of this.slots) {
      if (!s.busy || !s.held) continue
      s.held = false
      playSlot(s)
    }
  }
}

/** play() with autoplay-refusal bookkeeping */
export function playSlot(slot: MediaSlot): void {
  try {
    const p = slot.el.play()
    if (p && typeof p.then === 'function') {
      p.then(() => { slot.blocked = false }, e => {
        if (isNotAllowed(e)) slot.blocked = true
      })
    }
  } catch (e) {
    if (isNotAllowed(e)) slot.blocked = true
  }
}

export type StreamState = 'loading' | 'playing' | 'stopped' | 'failed'

/** equal-power crossfade curves */
function fadeCurve(up: boolean, n = 32): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1)
    c[i] = up ? Math.sin(p * Math.PI * 0.5) : Math.cos(p * Math.PI * 0.5)
  }
  return c
}

/** One streamed sound (optionally looping with an element crossfade). Output goes into `dest`. */
export class StreamPlayer {
  state: StreamState = 'loading'
  readonly ended: Promise<void>
  private resolveEnded!: () => void
  private cur: MediaSlot | null = null
  private next: MediaSlot | null = null
  private xfading = false
  private manualLoop = false
  private lastKick = 0

  constructor(
    private ctx: AudioContext,
    private pool: MediaPool,
    readonly url: string,
    readonly loop: boolean,
    private dest: AudioNode,
    private label: string,
    private xfade = 1.6,
    private rate = 1,
  ) {
    this.ended = new Promise<void>(r => (this.resolveEnded = r))
  }

  /** false if no media element is available (caller falls back to decoding) */
  start(): boolean {
    const slot = this.pool.acquire()
    if (!slot) return false
    this.cur = slot
    this.arm(slot, true)
    playSlot(slot)
    return true
  }

  private arm(slot: MediaSlot, primary: boolean): void {
    const el = slot.el
    el.loop = false
    el.src = this.url
    try { el.playbackRate = this.rate } catch { /* ignore */ }
    try { slot.out.connect(this.dest) } catch { /* ignore */ }
    el.onerror = () => this.fail(slot)
    el.onplaying = () => { if (slot === this.cur) this.state = 'playing' }
    el.onloadedmetadata = () => {
      if (!primary || slot !== this.cur || !this.loop) return
      const d = el.duration
      // short or unknown-length loops: let the element loop natively
      if (!Number.isFinite(d) || d < this.xfade * 3 + 1) { el.loop = true; this.manualLoop = false } else this.manualLoop = true
    }
    el.onended = () => {
      if (slot !== this.cur) return
      if (this.loop) {
        // crossfade couldn't happen in time: restart (small gap beats silence)
        try { el.currentTime = 0 } catch { /* ignore */ }
        playSlot(slot)
      } else {
        this.finish()
      }
    }
  }

  private fail(slot: MediaSlot): void {
    if (this.state === 'stopped') return
    warnOnce('stream:' + this.url, `streamed sound failed to play: ${this.label} (${this.url})`)
    if (slot === this.next) {
      this.pool.release(slot)
      this.next = null
      this.xfading = false
      return
    }
    this.state = 'failed'
    this.releaseAll()
    this.resolveEnded()
  }

  /** called by the engine every ~100 ms */
  tick(ctxRunning: boolean): void {
    const slot = this.cur
    if (!slot || this.state === 'stopped' || this.state === 'failed') return
    const el = slot.el
    // watchdog: route changes (headphones unplugged) or interruptions pause media elements
    if (ctxRunning && el.paused && !el.ended && !slot.held && !slot.blocked && el.currentSrc) {
      const now = Date.now()
      if (now - this.lastKick > 2000) { this.lastKick = now; playSlot(slot) }
    }
    if (!this.loop || !this.manualLoop || this.xfading) return
    const d = el.duration
    if (!Number.isFinite(d)) return
    const remain = (d - el.currentTime) / Math.max(0.1, this.rate)
    if (remain > this.xfade + 0.6 || el.paused) return
    const nx = this.pool.acquire()
    if (!nx) {
      // no free element: fall back to the element's own (non-gapless) loop
      el.loop = true
      this.manualLoop = false
      return
    }
    this.xfading = true
    this.next = nx
    nx.out.gain.setValueAtTime(0, this.ctx.currentTime)
    this.arm(nx, false)
    nx.el.onplaying = () => this.crossfade(slot, nx)
    playSlot(nx)
    // the second element never started (refused / stalled): give it back and loop the first natively
    setTimeout(() => {
      if (this.next !== nx) return
      this.pool.release(nx)
      this.next = null
      this.xfading = false
      this.manualLoop = false
      if (this.cur) this.cur.el.loop = true
    }, 3000)
  }

  private crossfade(from: MediaSlot, to: MediaSlot): void {
    if (this.next !== to || this.state === 'stopped') return
    to.el.onplaying = null
    const t = this.ctx.currentTime + 0.01
    const remain = Number.isFinite(from.el.duration) ? (from.el.duration - from.el.currentTime) / Math.max(0.1, this.rate) : this.xfade
    const dur = Math.max(0.15, Math.min(this.xfade, remain - 0.05))
    try {
      to.out.gain.cancelScheduledValues(t)
      to.out.gain.setValueCurveAtTime(fadeCurve(true), t, dur)
      from.out.gain.cancelScheduledValues(t)
      from.out.gain.setValueCurveAtTime(fadeCurve(false), t, dur)
    } catch {
      to.out.gain.setValueAtTime(1, t)
      from.out.gain.setValueAtTime(0, t)
    }
    this.cur = to
    this.next = null
    to.el.onended = () => {
      if (to !== this.cur) return
      try { to.el.currentTime = 0 } catch { /* ignore */ }
      playSlot(to)
    }
    setTimeout(() => {
      this.pool.release(from)
      this.xfading = false
    }, dur * 1000 + 80)
  }

  setRate(rate: number): void {
    this.rate = rate
    for (const s of [this.cur, this.next]) if (s) try { s.el.playbackRate = rate } catch { /* ignore */ }
  }

  /** stop now (the caller fades the chain first) */
  stop(): void {
    if (this.state === 'stopped') return
    this.state = 'stopped'
    this.releaseAll()
    this.resolveEnded()
  }

  private finish(): void {
    this.state = 'stopped'
    this.releaseAll()
    this.resolveEnded()
  }

  private releaseAll(): void {
    if (this.cur) this.pool.release(this.cur)
    if (this.next) this.pool.release(this.next)
    this.cur = null
    this.next = null
  }

  /** debug: element position */
  position(): number {
    return this.cur?.el.currentTime ?? 0
  }
}
