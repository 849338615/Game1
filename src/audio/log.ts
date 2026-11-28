/** Audio-module logging: every distinct problem is reported once (never from a per-tick loop). */
const seen = new Set<string>()
let sink: ((msg: string) => void) | null = null

/** forward first-time warnings somewhere else too (the engine routes them to the bus as `dev:log`) */
export function setWarnSink(fn: ((msg: string) => void) | null): void {
  sink = fn
}

export function warnOnce(key: string, ...msg: unknown[]): void {
  if (seen.has(key)) return
  seen.add(key)
  console.warn('[audio]', ...msg)
  if (sink) {
    try { sink('[audio] ' + msg.map(m => (m instanceof Error ? m.message : String(m))).join(' ')) } catch { /* never throw from logging */ }
  }
}

/** test hook */
export function resetWarnings(): void {
  seen.clear()
}
