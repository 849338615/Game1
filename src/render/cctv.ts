/**
 * CCTV labels: feed name top-left and a ticking digital timestamp bottom-right. A label can alternate between two
 * ticking stamps (the 1999 / 2019 flicker), or hold a fixed text for a dead channel. A split monitor shows one small
 * label per quadrant. The labels cover the picture window (place(): the screen minus any side gutters), so they stay
 * on the monitor picture on phones. The clock maths (StampClock, splitViewport) is pure.
 */
const STAMP = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T]+(\d{1,2}):(\d{2}):(\d{2})$/
const CLOCK = /^(\d{1,2}):(\d{2}):(\d{2})$/

/** parse "2019-01-19 02:13:44" or "02:13:44" to a seconds counter; null if it isn't a timestamp */
export function parseStamp(s: string): { secs: number; dated: boolean } | null {
  const t = s.trim()
  let m = STAMP.exec(t)
  if (m) {
    const ms = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!)
    return Number.isFinite(ms) ? { secs: Math.floor(ms / 1000), dated: true } : null
  }
  m = CLOCK.exec(t)
  if (m) return { secs: +m[1]! * 3600 + +m[2]! * 60 + +m[3]!, dated: false }
  return null
}

const p2 = (n: number) => String(n).padStart(2, '0')

export function formatStamp(secs: number, dated: boolean): string {
  if (!dated) {
    const s = ((secs % 86400) + 86400) % 86400
    return `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`
  }
  const d = new Date(secs * 1000)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`
}

export interface StampOptions {
  /** second stamp; the label alternates between `time` and this every `altEvery` seconds (both keep ticking) */
  timeAlt?: string
  altEvery?: number
  /** dead channel: `time` is shown as is and never ticks */
  noSignal?: boolean
}

/** the text a label shows at a given time (ms clock): ticking stamp(s) or a fixed string */
export class StampClock {
  private a: { secs: number; dated: boolean } | null
  private b: { secs: number; dated: boolean } | null
  private every: number
  /** the text only changes once a second (or on a phase flip): labels call text() every frame, so cache it */
  private cacheKey = Number.NaN
  private cacheText = ''

  constructor(readonly time: string, readonly t0: number, readonly opts: StampOptions = {}) {
    const fixed = !!opts.noSignal
    this.a = fixed ? null : parseStamp(time ?? '')
    const alt = !fixed && typeof opts.timeAlt === 'string' ? opts.timeAlt : ''
    this.b = alt ? parseStamp(alt) : null
    const e = opts.altEvery
    this.every = typeof e === 'number' && Number.isFinite(e) && e > 0 ? e : 1
  }

  /** which stamp shows at `now`: 0 = time, 1 = timeAlt */
  phase(now: number): 0 | 1 {
    if (!this.opts.timeAlt || this.opts.noSignal) return 0
    const k = Math.floor(Math.max(0, now - this.t0) / 1000 / this.every)
    return (k % 2) as 0 | 1
  }

  text(now: number): string {
    const elapsed = Math.floor(Math.max(0, now - this.t0) / 1000)
    const phase = this.phase(now)
    const key = elapsed * 2 + phase
    if (key === this.cacheKey) return this.cacheText
    let out: string
    if (phase === 1) out = this.b ? formatStamp(this.b.secs + elapsed, this.b.dated) : this.opts.timeAlt ?? ''
    else out = this.a ? formatStamp(this.a.secs + elapsed, this.a.dated) : this.time ?? ''
    this.cacheKey = key
    this.cacheText = out
    return out
  }
}

/**
 * Quadrant `i` (0 TL, 1 TR, 2 BL, 3 BR) of a split monitor in a w×h target: the largest 4:3 box inside the
 * quadrant (less a gap), centred. Returns [x, yFromTop, width, height] in pixels.
 */
export function splitViewport(i: number, w: number, h: number, gap = 2): [number, number, number, number] {
  const qw = w / 2
  const qh = h / 2
  const aw = Math.max(1, qw - gap)
  const ah = Math.max(1, qh - gap)
  let vw = aw
  let vh = aw * 0.75
  if (vh > ah) {
    vh = ah
    vw = ah * (4 / 3)
  }
  const col = i % 2
  const row = Math.floor(i / 2) % 2
  const x = Math.round(col * qw + (qw - vw) / 2)
  const y = Math.round(row * qh + (qh - vh) / 2)
  return [x, y, Math.max(1, Math.round(vw)), Math.max(1, Math.round(vh))]
}

export interface LabelFeed extends StampOptions {
  name: string
  time: string
}

/** put a label root over the picture window (CSS px rect x0, y0, x1, y1 in the layer); --r7-win-w sizes the font */
function placeRoot(root: HTMLElement, win: [number, number, number, number]): void {
  const [x0, y0, x1, y1] = win
  const w = Math.max(0, x1 - x0)
  Object.assign(root.style, { left: `${x0.toFixed(1)}px`, top: `${y0.toFixed(1)}px`, width: `${w.toFixed(1)}px`, height: `${Math.max(0, y1 - y0).toFixed(1)}px`, right: 'auto', bottom: 'auto' })
  root.style.setProperty('--r7-win-w', `${w.toFixed(1)}px`)
}

function setName(el: HTMLElement, name: string): void {
  el.textContent = ''
  const rec = document.createElement('span')
  rec.className = 'r7-cctv-rec'
  rec.textContent = '●'
  el.append(rec, document.createTextNode(name))
}

export class CctvLabel {
  private root: HTMLDivElement
  private name: HTMLDivElement
  private time: HTMLDivElement
  private clock: StampClock | null = null
  private shown = ''
  private opacity = -1

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div')
    this.root.className = 'r7-cctv'
    this.root.style.display = 'none'
    this.name = document.createElement('div')
    this.name.className = 'r7-cctv-name'
    this.time = document.createElement('div')
    this.time.className = 'r7-cctv-time'
    this.root.append(this.name, this.time)
    parent.appendChild(this.root)
  }

  /** timeAlt / altEvery: alternate between two ticking stamps; noSignal: show `time` without ticking */
  show(name: string, time: string, now: number, timeAlt?: string, altEvery?: number, noSignal?: boolean): void {
    setName(this.name, name)
    this.clock = new StampClock(time, now, { timeAlt, altEvery, noSignal })
    this.root.classList.toggle('r7-nosignal', !!noSignal)
    this.shown = ''
    this.root.style.display = ''
    this.update(now, 1)
  }

  hide(): void {
    this.root.style.display = 'none'
    this.clock = null
  }

  get visible(): boolean { return this.root.style.display !== 'none' }

  /** cover the picture window (CSS px) */
  place(win: [number, number, number, number]): void { placeRoot(this.root, win) }

  update(now: number, opacity: number): void {
    if (!this.visible || !this.clock) return
    const text = this.clock.text(now)
    if (text !== this.shown) {
      this.shown = text
      this.time.textContent = text
    }
    const o = Math.round(opacity * 100) / 100
    if (o !== this.opacity) {
      this.opacity = o
      this.root.style.opacity = String(o)
    }
  }

  dispose(): void { this.root.remove() }
}

/** one small label per quadrant of a split monitor */
export class CctvSplitLabels {
  private root: HTMLDivElement
  private cells: { box: HTMLDivElement; name: HTMLDivElement; time: HTMLDivElement; clock: StampClock | null; shown: string }[] = []
  private opacity = -1
  private on = false

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div')
    this.root.className = 'r7-cctv r7-cctv-split'
    this.root.style.display = 'none'
    for (let i = 0; i < 4; i++) {
      const box = document.createElement('div')
      box.className = 'r7-cctv-q'
      box.style.left = `${(i % 2) * 50}%`
      box.style.top = `${Math.floor(i / 2) * 50}%`
      const name = document.createElement('div')
      name.className = 'r7-cctv-name'
      const time = document.createElement('div')
      time.className = 'r7-cctv-time'
      box.append(name, time)
      this.root.appendChild(box)
      this.cells.push({ box, name, time, clock: null, shown: '' })
    }
    parent.appendChild(this.root)
  }

  get visible(): boolean { return this.on }

  /** cover the picture window (CSS px) */
  place(win: [number, number, number, number]): void { placeRoot(this.root, win) }

  /** feeds[i] = quadrant i (null = black, no label) */
  show(feeds: (LabelFeed | null)[], now: number): void {
    this.cells.forEach((c, i) => {
      const f = feeds[i]
      if (!f) {
        c.box.style.display = 'none'
        c.clock = null
        return
      }
      c.box.style.display = ''
      setName(c.name, f.name ?? '')
      c.clock = new StampClock(f.time ?? '', now, f)
      c.box.classList.toggle('r7-nosignal', !!f.noSignal)
      c.shown = ''
    })
    this.on = true
    this.root.style.display = ''
    this.update(now, 1)
  }

  hide(): void {
    this.on = false
    this.root.style.display = 'none'
    for (const c of this.cells) c.clock = null
  }

  /** current texts (tests) */
  texts(now: number): (string | null)[] {
    return this.cells.map(c => (c.clock ? c.clock.text(now) : null))
  }

  update(now: number, opacity: number): void {
    if (!this.on) return
    for (const c of this.cells) {
      if (!c.clock) continue
      const text = c.clock.text(now)
      if (text !== c.shown) {
        c.shown = text
        c.time.textContent = text
      }
    }
    const o = Math.round(opacity * 100) / 100
    if (o !== this.opacity) {
      this.opacity = o
      this.root.style.opacity = String(o)
    }
  }

  dispose(): void { this.root.remove() }
}
