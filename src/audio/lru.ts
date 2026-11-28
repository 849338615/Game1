/**
 * Byte-budgeted LRU for decoded AudioBuffers (pure). Entries in use by a playing source are pinned and
 * never evicted; eviction runs on insert and when the last pin is released.
 */
interface Entry<V> {
  value: V
  bytes: number
  pins: number
  used: number
}

export class ByteLru<V> {
  private map = new Map<string, Entry<V>>()
  private total = 0
  private clock = 0

  constructor(public budget: number, private onEvict?: (key: string, value: V) => void) {}

  get bytes(): number { return this.total }
  get size(): number { return this.map.size }

  has(key: string): boolean { return this.map.has(key) }

  get(key: string): V | undefined {
    const e = this.map.get(key)
    if (!e) return undefined
    e.used = ++this.clock
    return e.value
  }

  set(key: string, value: V, bytes: number): void {
    const old = this.map.get(key)
    if (old) this.total -= old.bytes
    this.map.set(key, { value, bytes: Math.max(0, bytes), pins: old?.pins ?? 0, used: ++this.clock })
    this.total += Math.max(0, bytes)
    this.trim()
  }

  pin(key: string): void {
    const e = this.map.get(key)
    if (e) { e.pins++; e.used = ++this.clock }
  }

  unpin(key: string): void {
    const e = this.map.get(key)
    if (!e) return
    e.pins = Math.max(0, e.pins - 1)
    e.used = ++this.clock
    if (e.pins === 0) this.trim()
  }

  pins(key: string): number {
    return this.map.get(key)?.pins ?? 0
  }

  delete(key: string): boolean {
    const e = this.map.get(key)
    if (!e) return true
    if (e.pins > 0) return false
    this.map.delete(key)
    this.total -= e.bytes
    this.onEvict?.(key, e.value)
    return true
  }

  keys(): string[] { return [...this.map.keys()] }

  trim(): void {
    if (this.total <= this.budget) return
    const victims = [...this.map.entries()].filter(([, e]) => e.pins === 0).sort((a, b) => a[1].used - b[1].used)
    for (const [k, e] of victims) {
      if (this.total <= this.budget) break
      this.map.delete(k)
      this.total -= e.bytes
      this.onEvict?.(k, e.value)
    }
  }
}
