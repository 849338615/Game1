/**
 * Assembles the ContentBundle from content/**.json (bundled at build time by Vite).
 * Layout:
 *   content/game.json                Game
 *   content/locations/*.json         Location (one per file)
 *   content/clips.json               Clip[]
 *   content/sounds.json              Sound[]
 *   content/voice.json               VoiceLine[]
 *   content/story/*.json             { triggers: Trigger[], sequences?: Record<string, Action[]> }
 *   content/docs/*.json              Doc or Doc[]
 *   content/chat.json                { threads, messages }
 *   content/notes.json               Note[]
 */
import { ContentBundle, type ContentBundle as Bundle, type Doc, type Trigger, type Action, type Location } from './schema'

type Json = Record<string, any>

export function assembleContent(files: Record<string, Json>): Bundle {
  const pick = (suffix: string) => Object.entries(files).filter(([k]) => k.includes(suffix)).sort(([a], [b]) => a.localeCompare(b))
  const one = (name: string) => {
    const hit = Object.entries(files).find(([k]) => k.endsWith('/content/' + name) || k === 'content/' + name || k.endsWith('/' + name))
    return hit ? unwrap(hit[1]) : undefined
  }
  const game = one('game.json')
  const locations: Location[] = pick('/locations/').map(([, v]) => unwrap(v))
  const triggers: Trigger[] = []
  const sequences: Record<string, Action[]> = { ...(game?.sequences ?? {}) }
  for (const [, v] of pick('/story/')) {
    const s = unwrap(v)
    triggers.push(...(s.triggers ?? []))
    Object.assign(sequences, s.sequences ?? {})
  }
  const docs: Doc[] = pick('/docs/').flatMap(([, v]) => {
    const d = unwrap(v)
    return Array.isArray(d) ? d : [d]
  })
  const bundle = {
    game: { ...game, sequences },
    locations,
    clips: one('clips.json') ?? [],
    sounds: one('sounds.json') ?? [],
    voice: one('voice.json') ?? [],
    triggers,
    docs,
    chat: one('chat.json') ?? { threads: [], messages: [] },
    notes: one('notes.json') ?? [],
  }
  return bundle as Bundle
}

function unwrap(v: any) {
  return v && typeof v === 'object' && 'default' in v && Object.keys(v).length === 1 ? v.default : v
}

/** Validate with zod; returns readable error strings (empty = valid). */
export function validateContent(bundle: unknown): string[] {
  const r = ContentBundle.safeParse(bundle)
  if (r.success) return []
  return r.error.issues.slice(0, 50).map(i => `${i.path.join('.')}: ${i.message}`)
}

/** Load the bundle in the browser (eager JSON import via Vite). */
export function loadBundledContent(): Bundle {
  // import: 'default' yields the parsed JSON itself, whatever Vite's json.namedExports setting is
  const files = import.meta.glob('/content/**/*.json', { eager: true, import: 'default' }) as Record<string, Json>
  return assembleContent(files)
}
