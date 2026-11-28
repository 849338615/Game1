/**
 * Reads content/**.json from disk the same way the browser bundle does (assembleContent), and keeps an
 * index of which file every top-level item came from so tool errors can name the file.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { assembleContent, validateContent } from '../../src/content/loader'
import type { ContentBundle } from '../../src/content/schema'
import { ROOT } from './paths'

export interface SourceIndex {
  location: Map<string, string>
  view: Map<string, string>
  trigger: Map<string, string>
  sequence: Map<string, string>
  doc: Map<string, string>
  /** single-file kinds */
  game: string
  clips: string
  sounds: string
  voice: string
  chat: string
  notes: string
}

export interface LoadedContent {
  bundle: ContentBundle
  /** raw parsed files keyed like Vite's import.meta.glob: "/content/locations/302.json" */
  files: Record<string, unknown>
  sources: SourceIndex
  /** JSON parse failures (file → message) */
  parseErrors: string[]
  /** zod schema errors (empty = valid) */
  schemaErrors: string[]
}

function walkJson(dir: string): string[] {
  let names: string[]
  try { names = readdirSync(dir) } catch { return [] }
  return names.sort().flatMap(f => {
    const p = join(dir, f)
    let st
    try { st = statSync(p) } catch { return [] }
    return st.isDirectory() ? walkJson(p) : p.endsWith('.json') ? [p] : []
  })
}

/** Read every content JSON file. Keys are "/content/…" (same shape as Vite's glob keys). */
export function readContentFiles(root = ROOT): { files: Record<string, unknown>; parseErrors: string[] } {
  const files: Record<string, unknown> = {}
  const parseErrors: string[] = []
  for (const p of walkJson(join(root, 'content'))) {
    const key = '/' + relative(root, p).replace(/\\/g, '/')
    try {
      files[key] = JSON.parse(readFileSync(p, 'utf8'))
    } catch (e) {
      parseErrors.push(`${key.slice(1)}: invalid JSON (${(e as Error).message})`)
    }
  }
  return { files, parseErrors }
}

const asArray = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const unwrap = (v: any) => (v && typeof v === 'object' && 'default' in v && Object.keys(v).length === 1 ? v.default : v)

/** Build the item → file index from the raw files (mirrors the loader's layout rules). */
export function buildSourceIndex(files: Record<string, unknown>): SourceIndex {
  const idx: SourceIndex = {
    location: new Map(), view: new Map(), trigger: new Map(), sequence: new Map(), doc: new Map(),
    game: 'content/game.json', clips: 'content/clips.json', sounds: 'content/sounds.json',
    voice: 'content/voice.json', chat: 'content/chat.json', notes: 'content/notes.json',
  }
  for (const [key, raw] of Object.entries(files)) {
    const file = key.replace(/^\//, '')
    const v = unwrap(raw)
    if (key.includes('/locations/') && v && typeof v === 'object') {
      if (typeof v.id === 'string' && !idx.location.has(v.id)) idx.location.set(v.id, file)
      for (const view of asArray(v.views)) if (typeof view?.id === 'string' && !idx.view.has(view.id)) idx.view.set(view.id, file)
    } else if (key.includes('/story/') && v && typeof v === 'object') {
      for (const t of asArray(v.triggers)) if (typeof t?.id === 'string' && !idx.trigger.has(t.id)) idx.trigger.set(t.id, file)
      for (const name of Object.keys(v.sequences ?? {})) if (!idx.sequence.has(name)) idx.sequence.set(name, file)
    } else if (key.includes('/docs/')) {
      for (const d of Array.isArray(v) ? v : [v]) if (typeof d?.id === 'string' && !idx.doc.has(d.id)) idx.doc.set(d.id, file)
    } else if (key.endsWith('/game.json')) {
      idx.game = file
      for (const name of Object.keys(v?.sequences ?? {})) if (!idx.sequence.has(name)) idx.sequence.set(name, file)
    } else if (key.endsWith('/clips.json')) idx.clips = file
    else if (key.endsWith('/sounds.json')) idx.sounds = file
    else if (key.endsWith('/voice.json')) idx.voice = file
    else if (key.endsWith('/chat.json')) idx.chat = file
    else if (key.endsWith('/notes.json')) idx.notes = file
  }
  return idx
}

/** Load, assemble and validate content from disk. Never throws for bad content; check the error arrays. */
export function loadContent(root = ROOT): LoadedContent {
  const { files, parseErrors } = readContentFiles(root)
  const bundle = normalizeBundle(assembleContent(files as Record<string, any>))
  const schemaErrors = validateContent(bundle)
  return { bundle, files, sources: buildSourceIndex(files), parseErrors, schemaErrors }
}

/**
 * Make a bundle safe to walk even when content is incomplete (missing files / fields): every collection
 * becomes an array so the tools can still report useful things about partially-written content.
 */
export function normalizeBundle(b: any): ContentBundle {
  const game = b?.game && typeof b.game === 'object' ? b.game : {}
  return {
    ...b,
    game: { ...game, hands: asArray(game.hands), strings: game.strings && typeof game.strings === 'object' ? game.strings : {}, sequences: game.sequences ?? {} },
    locations: asArray(b?.locations).filter(l => l && typeof l === 'object').map((l: any) => ({ ...l, views: asArray(l.views).filter(v => v && typeof v === 'object') })),
    clips: asArray(b?.clips).filter(c => c && typeof c === 'object'),
    sounds: asArray(b?.sounds).filter(s => s && typeof s === 'object'),
    voice: asArray(b?.voice).filter(v => v && typeof v === 'object'),
    triggers: asArray(b?.triggers).filter(t => t && typeof t === 'object'),
    docs: asArray(b?.docs).filter(d => d && typeof d === 'object'),
    chat: { threads: asArray(b?.chat?.threads), messages: asArray(b?.chat?.messages) },
    notes: asArray(b?.notes),
  } as ContentBundle
}

/** All views of all locations with their location. */
export function allViews(bundle: ContentBundle) {
  return bundle.locations.flatMap(loc => asArray(loc.views).map(view => ({ loc, view })))
}

/** Sequence names defined in more than one file (the loader keeps only the last definition). */
export function duplicateSequences(files: Record<string, unknown>): { name: string; files: string[] }[] {
  const owners = new Map<string, string[]>()
  const keys = Object.keys(files).sort((a, b) => a.localeCompare(b))
  for (const key of keys) {
    if (!key.includes('/story/') && !key.endsWith('/game.json')) continue
    const v = unwrap(files[key])
    for (const name of Object.keys(v?.sequences ?? {})) {
      const l = owners.get(name) ?? []
      l.push(key.replace(/^\//, ''))
      owners.set(name, l)
    }
  }
  return [...owners.entries()].filter(([, f]) => f.length > 1).map(([name, f]) => ({ name, files: f }))
}
