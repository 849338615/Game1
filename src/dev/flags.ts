/**
 * Flag helpers for the flag inspector (pure): every flag the content mentions (conditions, set / inc actions,
 * flag-linked occlusion, start flags, persistent flags) with the value types it is used with.
 */
import type { ContentBundle, Primitive } from '../content/schema'

export type FlagType = 'boolean' | 'number' | 'string'

export interface ContentFlag {
  name: string
  types: FlagType[]
}

export function typeOfValue(v: unknown): FlagType | null {
  if (typeof v === 'boolean') return 'boolean'
  if (typeof v === 'number' && Number.isFinite(v)) return 'number'
  if (typeof v === 'string') return 'string'
  return null
}

/** walk the bundle and collect flag names with the value types they are compared with / set to */
export function collectContentFlags(content: ContentBundle | null | undefined): ContentFlag[] {
  const found = new Map<string, Set<FlagType>>()
  const add = (name: unknown, t: FlagType | null) => {
    if (typeof name !== 'string' || !name) return
    let s = found.get(name)
    if (!s) found.set(name, (s = new Set()))
    if (t) s.add(t)
  }
  const seen = new Set<object>()
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 64 || seen.has(v as object)) return
    seen.add(v as object)
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return }
    const o = v as Record<string, unknown>
    if (typeof o.flag === 'string') {
      let t: FlagType | null = null
      if ('value' in o) t = typeOfValue(o.value)
      else if (o.do === 'inc' || 'gt' in o || 'gte' in o || 'lt' in o || 'lte' in o || 'by' in o) t = 'number'
      else if ('eq' in o) t = typeOfValue(o.eq)
      else if ('ne' in o) t = typeOfValue(o.ne)
      else if ('closed' in o && 'open' in o) t = 'boolean'
      else if (!('do' in o)) t = 'boolean'
      add(o.flag, t)
    }
    // flag triggers name their flag in `target`
    if (o.on === 'flag' && typeof o.target === 'string') add(o.target, null)
    for (const x of Object.values(o)) walk(x, depth + 1)
  }
  try {
    walk(content, 0)
    for (const [k, v] of Object.entries(content?.game?.start?.flags ?? {})) add(k, typeOfValue(v))
    for (const k of content?.game?.persistentFlags ?? []) add(k, null)
  } catch {
    // malformed content: return what was found
  }
  return [...found.entries()]
    .map(([name, s]) => ({ name, types: [...s].sort() as FlagType[] }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** parse an inline edit; null = not a valid value of that type */
export function parseFlagValue(type: FlagType, raw: string): Primitive | null {
  if (type === 'boolean') {
    const s = raw.trim().toLowerCase()
    if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true
    if (s === 'false' || s === '0' || s === 'off' || s === 'no' || s === '') return false
    return null
  }
  if (type === 'number') {
    const s = raw.trim()
    if (!s) return null
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  return raw
}

/** the value a new flag of this type starts with */
export function defaultValue(type: FlagType): Primitive {
  return type === 'boolean' ? true : type === 'number' ? 0 : ''
}

export interface FlagRow {
  name: string
  value: Primitive | undefined
  type: FlagType
  /** mentioned by content */
  known: boolean
  set: boolean
}

/** set flags first-class; content flags that are unset follow when `includeUnset` */
export function flagRows(flags: Record<string, Primitive>, known: readonly ContentFlag[], includeUnset: boolean): FlagRow[] {
  const rows: FlagRow[] = []
  const knownMap = new Map(known.map(k => [k.name, k]))
  for (const [name, value] of Object.entries(flags ?? {})) {
    rows.push({ name, value, type: typeOfValue(value) ?? 'string', known: knownMap.has(name), set: true })
  }
  if (includeUnset) {
    for (const k of known) {
      if (Object.prototype.hasOwnProperty.call(flags ?? {}, k.name)) continue
      rows.push({ name: k.name, value: undefined, type: k.types[0] ?? 'boolean', known: true, set: false })
    }
  }
  return rows.sort((a, b) => (a.set === b.set ? a.name.localeCompare(b.name) : a.set ? -1 : 1))
}
