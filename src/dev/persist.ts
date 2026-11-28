/** localStorage for dev-tool preferences (panel layout, editor drafts); every access is guarded. */
const PREFIX = 'dorm7.dev.'

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage
    return s && typeof s.getItem === 'function' ? s : null
  } catch {
    return null
  }
}

export function loadPref<T>(key: string, fallback: T, accept: (v: unknown) => v is T): T {
  try {
    const raw = storage()?.getItem(PREFIX + key)
    if (!raw) return fallback
    const v: unknown = JSON.parse(raw)
    return accept(v) ? v : fallback
  } catch {
    return fallback
  }
}

export function savePref(key: string, value: unknown): void {
  try {
    storage()?.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // quota or blocked storage: preferences are optional
  }
}
