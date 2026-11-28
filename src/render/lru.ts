/** Byte-budgeted LRU (pure). Pinned entries are never evicted; eviction happens on insert and on unpin. */
export interface LruEntry<V> {
  key: string
  value: V
  bytes: number
  pins: number
  lastUsed: number
}

export class ByteLru<V> {
  private map = new Map<string, LruEntry<V>>()
  private total = 0
  private clock = 0

  constructor(public budget: number, private onEvict: (key: string, value: V) => void) {}

  get size(): number { return this.map.size }
  get bytes(): number { return this.total }

  has(key: string): boolean { return this.map.has(key) }

  /** look up and mark as recently used */
  get(key: string): V | undefined {
    const e = this.map.get(key)
    if (!e) return undefined
    e.lastUsed = ++this.clock
    return e.value
  }

  peek(key: string): LruEntry<V> | undefined { return this.map.get(key) }

  set(key: string, value: V, bytes: number, pinned = false): void {
    const old = this.map.get(key)
    if (old) {
      this.total -= old.bytes
      if (old.value !== value) this.onEvict(key, old.value)
    }
    const e: LruEntry<V> = { key, value, bytes, pins: (old?.pins ?? 0) + (pinned ? 1 : 0), lastUsed: ++this.clock }
    this.map.set(key, e)
    this.total += bytes
    this.trim()
  }

  pin(key: string): void {
    const e = this.map.get(key)
    if (e) { e.pins++; e.lastUsed = ++this.clock }
  }

  unpin(key: string): void {
    const e = this.map.get(key)
    if (!e) return
    e.pins = Math.max(0, e.pins - 1)
    e.lastUsed = ++this.clock
    if (e.pins === 0) this.trim()
  }

  /** remove now if unpinned; returns false if pinned (caller may retry later) */
  delete(key: string): boolean {
    const e = this.map.get(key)
    if (!e) return true
    if (e.pins > 0) return false
    this.map.delete(key)
    this.total -= e.bytes
    this.onEvict(key, e.value)
    return true
  }

  /** drop everything without calling onEvict (e.g. after GL context loss) */
  forgetAll(): void {
    this.map.clear()
    this.total = 0
  }

  clear(): void {
    for (const e of [...this.map.values()]) this.onEvict(e.key, e.value)
    this.forgetAll()
  }

  keys(): string[] { return [...this.map.keys()] }

  /** evict least-recently-used unpinned entries until within budget */
  trim(): void {
    if (this.total <= this.budget) return
    const victims = [...this.map.values()].filter(e => e.pins === 0).sort((a, b) => a.lastUsed - b.lastUsed)
    for (const v of victims) {
      if (this.total <= this.budget) break
      this.map.delete(v.key)
      this.total -= v.bytes
      this.onEvict(v.key, v.value)
    }
  }
}
