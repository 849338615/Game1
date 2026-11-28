/**
 * npm run assets:check [-- --verbose] [--strict] [--release]
 *
 * Reports every asset the content references as real / placeholder / missing, cross-checks the ids in
 * assets/SHOTLIST.md, VIDEOLIST.md and AUDIOLIST.md against the content in both directions, lists files
 * under public/assets that nothing references, and writes docs/reports/assets.md.
 *   --strict   exit 1 if any referenced asset is missing
 *   --release  exit 1 if any referenced asset is missing or still a placeholder
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, posix, relative } from 'node:path'
import { loadContent } from './lib/content'
import { assetStatus, readManifest, type AssetStatus } from './lib/manifest'
import { crossCheckList, parseListTables, type CrossCheck, type ListItem } from './lib/lists'
import { ASSETS_DIR, PUBLIC_DIR, REPORTS_DIR, ROOT, fileStat, publicFile } from './lib/paths'
import { categoryOf, collectAssetRefs, groupAssetRefs, type AssetCategory, type AssetGroup } from './lib/refs'

const argv = process.argv.slice(2)
const verbose = argv.includes('--verbose') || argv.includes('-v')
const strict = argv.includes('--strict')
const release = argv.includes('--release')

const content = loadContent()
if (content.parseErrors.length || content.schemaErrors.length) {
  console.warn('warning: content has errors (run npm run check:content); the report covers what could be read.')
}
const { bundle, sources } = content
const groups = groupAssetRefs(collectAssetRefs(bundle, sources))
const manifest = readManifest()

interface Row { group: AssetGroup; category: AssetCategory; status: AssetStatus; size: number }
const rows: Row[] = groups.map(group => {
  const st = fileStat(publicFile(group.path))
  return { group, category: categoryOf(group.primary.role), status: assetStatus(manifest, group.path, st), size: st?.size ?? 0 }
})

const CATS: AssetCategory[] = ['image', 'depth', 'mask', 'video', 'audio']
const STATUSES: AssetStatus[] = ['real', 'placeholder', 'missing']
const count = (cat: AssetCategory | null, status: AssetStatus | null) => rows.filter(r => (!cat || r.category === cat) && (!status || r.status === status)).length

// ------------------------------------------------------------------ asset lists
const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])
const pathOf = (p: string | undefined) => (p ? p.replace(/^\/+/, '') : '')

function shotItems(): ListItem[] {
  const items: ListItem[] = []
  const seen = new Set<string>()
  for (const loc of bundle.locations) {
    for (const v of arr(loc.views)) {
      items.push({ id: v.id, paths: [pathOf(v.still)], kind: 'view' })
      seen.add(pathOf(v.still))
      for (const vr of arr(v.variants)) {
        if (vr.still) { items.push({ id: vr.id, paths: [pathOf(vr.still)], kind: 'variant' }); seen.add(pathOf(vr.still)) }
      }
      for (const f of arr(v.feeds)) if (f.still) { items.push({ id: f.id, paths: [pathOf(f.still)], kind: 'feed' }); seen.add(pathOf(f.still)) }
    }
  }
  for (const r of rows) {
    if (seen.has(r.group.path) || r.category === 'video' || r.category === 'audio') continue
    seen.add(r.group.path)
    items.push({ id: posix.basename(r.group.path).replace(/\.[^.]+$/, ''), paths: [r.group.path], kind: r.group.primary.role, optional: r.category === 'depth' || r.category === 'mask' })
  }
  return items
}
const videoItems = (): ListItem[] => bundle.clips.map(c => ({ id: c.id, paths: [pathOf(c.file)], kind: c.kind, optional: !!c.derive }))
const audioItems = (): ListItem[] => [
  ...bundle.sounds.map(s => ({ id: s.id, paths: arr(s.files).map(pathOf), kind: `sound/${s.bus}` })),
  ...bundle.voice.map(v => ({ id: v.id, paths: [pathOf(v.file)], kind: 'voice' })),
]

interface ListResult { name: string; present: boolean; entries: number; check?: CrossCheck }
const lists: ListResult[] = ([['SHOTLIST.md', shotItems], ['VIDEOLIST.md', videoItems], ['AUDIOLIST.md', audioItems]] as const).map(([name, items]) => {
  const file = join(ASSETS_DIR, name)
  if (!existsSync(file)) return { name, present: false, entries: 0 }
  const entries = parseListTables(readFileSync(file, 'utf8'))
  return { name, present: true, entries: entries.length, check: crossCheckList(entries, items()) }
})

// ------------------------------------------------------------------ orphans under public/assets
function walk(dir: string): string[] {
  let names: string[]
  try { names = readdirSync(dir) } catch { return [] }
  return names.flatMap(n => {
    if (n.startsWith('.')) return []
    const p = join(dir, n)
    try { return statSync(p).isDirectory() ? walk(p) : [p] } catch { return [] }
  })
}
const referenced = new Set(groups.map(g => g.path))
const orphans = walk(join(PUBLIC_DIR, 'assets')).map(p => relative(PUBLIC_DIR, p).replace(/\\/g, '/')).filter(p => !referenced.has(p)).sort()

// ------------------------------------------------------------------ console
const pad = (s: string | number, n: number) => String(s).padStart(n)
console.log(`assets: ${rows.length} referenced — ${count(null, 'real')} real, ${count(null, 'placeholder')} placeholder, ${count(null, 'missing')} missing`)
for (const c of CATS) {
  const n = count(c, null)
  if (n) console.log(`  ${c.padEnd(6)} ${pad(n, 4)}  real ${pad(count(c, 'real'), 4)}  placeholder ${pad(count(c, 'placeholder'), 4)}  missing ${pad(count(c, 'missing'), 4)}`)
}
const missing = rows.filter(r => r.status === 'missing')
if (missing.length) console.log('missing:\n' + missing.map(r => `  ${r.group.path}  (${r.group.primary.where})`).join('\n'))
if (verbose) {
  const ph = rows.filter(r => r.status === 'placeholder')
  if (ph.length) console.log('placeholders:\n' + ph.map(r => `  ${r.group.path}`).join('\n'))
  const real = rows.filter(r => r.status === 'real')
  if (real.length) console.log('real:\n' + real.map(r => `  ${r.group.path}`).join('\n'))
}
for (const l of lists) {
  if (!l.present) { console.log(`${l.name}: not present (skipped)`); continue }
  const c = l.check!
  console.log(`${l.name}: ${l.entries} entries, ${c.matched} content items listed, ${c.missingFromList.length} missing from the list, ${c.unknownInList.length} unknown ids in the list`)
  if (c.missingFromList.length) console.log('  not in list: ' + c.missingFromList.map(i => i.id).join(', '))
  if (c.unknownInList.length) console.log('  not in content: ' + c.unknownInList.map(e => `${e.id} (line ${e.line})`).join(', '))
}
if (orphans.length) console.log(`${orphans.length} file(s) under public/assets are not referenced by the content${verbose ? ':\n' + orphans.map(o => '  ' + o).join('\n') : ' (--verbose to list)'}`)

// ------------------------------------------------------------------ report
const mb = (b: number) => (b / 1048576).toFixed(1)
const md: string[] = []
md.push('# Asset report', '', `Generated by \`npm run assets:check\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Do not edit by hand.`, '')
md.push('## Summary', '', '| Type | Referenced | Real | Placeholder | Missing | Size on disk (MB) |', '|---|---:|---:|---:|---:|---:|')
for (const c of CATS) {
  const n = count(c, null)
  if (n) md.push(`| ${c} | ${n} | ${count(c, 'real')} | ${count(c, 'placeholder')} | ${count(c, 'missing')} | ${mb(rows.filter(r => r.category === c).reduce((s, r) => s + r.size, 0))} |`)
}
md.push(`| **total** | **${rows.length}** | **${count(null, 'real')}** | **${count(null, 'placeholder')}** | **${count(null, 'missing')}** | **${mb(rows.reduce((s, r) => s + r.size, 0))}** |`, '')
md.push('## Asset lists', '')
for (const l of lists) {
  if (!l.present) { md.push(`- \`assets/${l.name}\`: not present yet.`); continue }
  const c = l.check!
  md.push(`- \`assets/${l.name}\`: ${l.entries} entries; ${c.matched} content items listed; ${c.missingFromList.length} content items missing from the list; ${c.unknownInList.length} list ids not in the content.`)
}
md.push('')
for (const l of lists) {
  if (!l.present || (!l.check!.missingFromList.length && !l.check!.unknownInList.length)) continue
  md.push(`### ${l.name}`, '')
  if (l.check!.missingFromList.length) {
    md.push('In the content but not in the list:', '')
    for (const i of l.check!.missingFromList) md.push(`- \`${i.id}\` (${i.kind}) ${i.paths.map(p => `\`${p}\``).join(', ')}`)
    md.push('')
  }
  if (l.check!.unknownInList.length) {
    md.push('In the list but not in the content:', '')
    for (const e of l.check!.unknownInList) md.push(`- \`${e.id}\` (line ${e.line})`)
    md.push('')
  }
}
for (const status of ['missing', 'placeholder', 'real'] as const) {
  const list = rows.filter(r => r.status === status)
  md.push(`## ${status[0]!.toUpperCase() + status.slice(1)} (${list.length})`, '')
  if (!list.length) { md.push('None.', ''); continue }
  md.push('| File | Type | Used by |', '|---|---|---|')
  for (const r of list) {
    const uses = r.group.refs.slice(0, 3).map(x => x.where).join('; ') + (r.group.refs.length > 3 ? `; +${r.group.refs.length - 3} more` : '')
    md.push(`| \`${r.group.path}\` | ${r.category} | ${uses.replace(/\|/g, '\\|')} |`)
  }
  md.push('')
}
md.push(`## Unreferenced files under public/assets (${orphans.length})`, '')
md.push(orphans.length ? orphans.map(o => `- \`${o}\``).join('\n') : 'None.', '')
if (existsSync(join(REPORTS_DIR, 'frame-match.md'))) md.push('See also [frame-match.md](frame-match.md).', '')
mkdirSync(REPORTS_DIR, { recursive: true })
const reportFile = join(REPORTS_DIR, 'assets.md')
writeFileSync(reportFile, md.join('\n'))
console.log(`report: ${relative(ROOT, reportFile)}`)

if ((strict || release) && missing.length) process.exit(1)
if (release && count(null, 'placeholder')) process.exit(1)
