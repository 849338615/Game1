/** CCTV label (feed name top-left, ticking digital timestamp bottom-right). */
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

export class CctvLabel {
  private root: HTMLDivElement
  private name: HTMLDivElement
  private time: HTMLDivElement
  private stamp: { secs: number; dated: boolean } | null = null
  private raw = ''
  private t0 = 0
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

  show(name: string, time: string, now: number): void {
    this.name.textContent = ''
    const rec = document.createElement('span')
    rec.className = 'r7-cctv-rec'
    rec.textContent = '●'
    this.name.append(rec, document.createTextNode(name))
    this.raw = time
    this.stamp = parseStamp(time)
    this.t0 = now
    this.shown = ''
    this.root.style.display = ''
    this.update(now, 1)
  }

  hide(): void {
    this.root.style.display = 'none'
    this.stamp = null
  }

  get visible(): boolean { return this.root.style.display !== 'none' }

  update(now: number, opacity: number): void {
    if (!this.visible) return
    const text = this.stamp ? formatStamp(this.stamp.secs + Math.floor((now - this.t0) / 1000), this.stamp.dated) : this.raw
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
