/**
 * Parses the asset lists (assets/SHOTLIST.md, VIDEOLIST.md, AUDIOLIST.md): markdown tables with an id
 * column (header containing "id" / "编号") and optionally a file column ("file", "filename", "path", "文件").
 * Tables with neither column (totals, legends) are ignored.
 */
export interface ListEntry {
  id: string
  /** referenced file paths found in the file column */
  files: string[]
  /** 1-based line number in the markdown */
  line: number
}

function cells(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  return s.split(/(?<!\\)\|/).map(c => c.trim())
}

const isSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)

/** Strip markdown emphasis, code ticks and links from a cell. */
export function plainCell(c: string): string {
  // underscores are kept: they are part of ids (V_302_BED), not emphasis
  return c.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*~]+/g, '').replace(/<[^>]+>/g, ' ').trim()
}

const ID_TOKEN = /[A-Za-z0-9][A-Za-z0-9_.\-]*/

function headerKind(h: string): 'id' | 'file' | null {
  const s = plainCell(h).toLowerCase()
  if (/(^|\s|_)(id|ids)$|^id(\s|$)|编号|^(shot|clip|sound|voice|asset|line)\s*id/.test(s)) return 'id'
  if (/file|filename|path|文件|路径/.test(s)) return 'file'
  return null
}

/** Extract a cell's first id-like token, preferring `code` spans. */
export function idFromCell(cell: string): string | null {
  const code = /`([^`]+)`/.exec(cell)
  const src = code ? code[1]! : plainCell(cell)
  const m = ID_TOKEN.exec(src)
  if (!m) return null
  const id = m[0].replace(/[.\-]+$/, '')
  if (!id || /^\d+$/.test(id)) return null
  return id
}

export function filesFromCell(cell: string): string[] {
  const out = new Set<string>()
  const s = cell.replace(/`/g, ' ')
  for (const m of s.matchAll(/[A-Za-z0-9_.\-/]+\.[A-Za-z0-9]{2,5}\b/g)) out.add(m[0].replace(/^\/+/, '').replace(/^public\//, ''))
  return [...out]
}

export function parseListTables(md: string): ListEntry[] {
  const lines = md.split(/\r?\n/)
  const out: ListEntry[] = []
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i]!.includes('|') || !isSeparator(lines[i + 1]!)) continue
    const header = cells(lines[i]!)
    const kinds = header.map(headerKind)
    const idCol = kinds.indexOf('id')
    const fileCol = kinds.indexOf('file')
    let j = i + 2
    for (; j < lines.length && lines[j]!.includes('|') && lines[j]!.trim() !== ''; j++) {
      if (idCol < 0 && fileCol < 0) continue
      const row = cells(lines[j]!)
      const id = idCol >= 0 ? idFromCell(row[idCol] ?? '') : null
      const files = fileCol >= 0 ? filesFromCell(row[fileCol] ?? '') : []
      if (!id && !files.length) continue
      out.push({ id: id ?? files[0]!, files, line: j + 1 })
    }
    i = j - 1
  }
  return out
}

export interface ListItem {
  /** content id (view, variant, clip, sound, voice line …) or the file basename for path-only assets */
  id: string
  /** web paths of the files this item needs */
  paths: string[]
  /** listing it is optional (derived clips, depth maps, masks) */
  optional?: boolean
  kind: string
}

export interface CrossCheck {
  /** content items with no list entry */
  missingFromList: ListItem[]
  /** list entries that match nothing in the content */
  unknownInList: ListEntry[]
  matched: number
}

const stem = (p: string) => (p.split('/').pop() ?? p).replace(/\.[^.]+$/, '').toLowerCase()

/** Match list entries against content items by id, file path or file basename (case-insensitive). */
export function crossCheckList(entries: ListEntry[], items: ListItem[]): CrossCheck {
  const entryKeys = new Set<string>()
  for (const e of entries) {
    entryKeys.add('id:' + e.id.toLowerCase())
    entryKeys.add('stem:' + stem(e.id))
    for (const f of e.files) { entryKeys.add('path:' + f.toLowerCase()); entryKeys.add('stem:' + stem(f)) }
  }
  const itemKeys = new Set<string>()
  for (const it of items) {
    itemKeys.add('id:' + it.id.toLowerCase())
    for (const p of it.paths) { itemKeys.add('path:' + p.toLowerCase()); itemKeys.add('stem:' + stem(p)) }
  }
  const missingFromList: ListItem[] = []
  let matched = 0
  for (const it of items) {
    const hit = entryKeys.has('id:' + it.id.toLowerCase()) || it.paths.some(p => entryKeys.has('path:' + p.toLowerCase()) || entryKeys.has('stem:' + stem(p)))
    if (hit) matched++
    else if (!it.optional) missingFromList.push(it)
  }
  const unknownInList = entries.filter(e =>
    !itemKeys.has('id:' + e.id.toLowerCase()) && !itemKeys.has('stem:' + stem(e.id))
    && !e.files.some(f => itemKeys.has('path:' + f.toLowerCase()) || itemKeys.has('stem:' + stem(f))))
  return { missingFromList, unknownInList, matched }
}
