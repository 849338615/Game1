/** small shared helpers for the core module */

/** resolve with the promise's value, or with `fallback` after `ms` (never rejects; logs the reason once) */
export function withTimeout<T>(p: Promise<T> | T, ms: number, fallback: T, label?: string, warn?: (msg: string) => void): Promise<T> {
  return new Promise<T>(resolve => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      if (label) warn?.(`${label} timed out after ${Math.round(ms)} ms`)
      resolve(fallback)
    }, Math.max(0, ms))
    Promise.resolve(p).then(
      v => { if (!done) { done = true; clearTimeout(timer); resolve(v) } },
      e => { if (!done) { done = true; clearTimeout(timer); if (label) warn?.(`${label} failed: ${String(e)}`); resolve(fallback) } },
    )
  })
}

/** a logger that reports each distinct message once */
export function onceLogger(prefix: string, sink: (msg: string) => void = m => console.warn(m)): (msg: string) => void {
  const seen = new Set<string>()
  return (msg: string) => {
    if (seen.has(msg)) return
    seen.add(msg)
    if (seen.size > 500) seen.clear()
    sink(`${prefix} ${msg}`)
  }
}

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** call a possibly-throwing side effect without letting it escape */
export function safely(fn: () => unknown, warn?: (msg: string) => void, label = 'call'): void {
  try {
    const r = fn()
    if (r && typeof (r as Promise<unknown>).then === 'function') (r as Promise<unknown>).catch(e => warn?.(`${label} failed: ${String(e)}`))
  } catch (e) {
    warn?.(`${label} failed: ${String(e)}`)
  }
}
