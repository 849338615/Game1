/** Render-module logging: every distinct problem is reported once, never in a per-frame loop. */
const seen = new Set<string>()

export function warnOnce(key: string, ...msg: unknown[]): void {
  if (seen.has(key)) return
  seen.add(key)
  console.warn('[render]', ...msg)
}

export function info(...msg: unknown[]): void {
  if (import.meta.env?.DEV) console.info('[render]', ...msg)
}

/** test hook */
export function resetWarnings(): void {
  seen.clear()
}
