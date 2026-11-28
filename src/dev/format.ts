/** Pure formatting helpers for the dev tools. */

function isPrimitive(v: unknown): boolean {
  return v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
}

/** an array printed on one line: primitives, or a list of short primitive tuples (polygon points) */
function isInlineArray(v: unknown[]): boolean {
  return v.every(x => isPrimitive(x) || (Array.isArray(x) && x.length <= 4 && x.every(isPrimitive)))
}

function scalar(v: unknown): string {
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null'
  return JSON.stringify(v) ?? 'null'
}

/**
 * JSON like JSON.stringify(v, null, indent), but arrays of numbers / points stay on one line so areas read as
 * `"area": [0.1, 0.2, 0.3, 0.4]`. Undefined object values are skipped (like JSON.stringify).
 */
export function formatJson(value: unknown, indent = 2): string {
  const pad = (d: number) => ' '.repeat(d * indent)
  const fmt = (v: unknown, d: number): string => {
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol') return 'null'
    if (isPrimitive(v)) return scalar(v)
    if (Array.isArray(v)) {
      if (v.length === 0) return '[]'
      if (isInlineArray(v)) return '[' + v.map(x => (Array.isArray(x) ? '[' + x.map(scalar).join(', ') + ']' : scalar(x))).join(', ') + ']'
      return '[\n' + v.map(x => pad(d + 1) + fmt(x, d + 1)).join(',\n') + '\n' + pad(d) + ']'
    }
    const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && typeof x !== 'function')
    if (entries.length === 0) return '{}'
    return '{\n' + entries.map(([k, x]) => pad(d + 1) + JSON.stringify(k) + ': ' + fmt(x, d + 1)).join(',\n') + '\n' + pad(d) + '}'
  }
  return fmt(value, 0)
}

/** game minutes since 23:00 → "HH:MM" */
export function formatClock(minute: number): string {
  if (!Number.isFinite(minute)) return '--:--'
  const total = (((23 * 60 + Math.floor(minute)) % 1440) + 1440) % 1440
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** wall-clock time of a log entry: "HH:MM:SS.mmm" */
export function formatTime(t: number): string {
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return '--:--:--'
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '?'
  if (n < 1024) return `${Math.round(n)} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function fixed(n: number | undefined | null, digits = 2): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : '–'
}

/** compact display of a flag value */
export function showValue(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v)
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v === undefined) return 'unset'
  return JSON.stringify(v) ?? String(v)
}

/** case-insensitive match of every whitespace-separated term against any of the fields */
export function matchesQuery(query: string, ...fields: (string | undefined)[]): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const hay = fields.filter(Boolean).join(' ').toLowerCase()
  return terms.every(t => hay.includes(t))
}
