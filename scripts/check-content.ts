/**
 * npm run check:content [-- --all-warnings | --quiet]
 *
 * 1. Schema validation (zod, src/content/schema.ts)
 * 2. Reference integrity: every view / clip / sound / voice / doc / chat message / note / sequence / hand id
 *    referenced anywhere exists; exits, turns, close-ups and back targets exist; no duplicate ids per kind
 * 3. Latin-letter lint on every player-visible string (no English in the game)
 * Exits 1 on any error. Warnings (unused content, near-duplicates) never fail the check.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { duplicateSequences, loadContent } from './lib/content'
import { checkIntegrity } from './lib/integrity'
import { formatIssues, type Issue } from './lib/issues'
import { lintLatin } from './lib/lint'
import { parseListTables } from './lib/lists'
import { ASSETS_DIR } from './lib/paths'

const argv = process.argv.slice(2)
const allWarnings = argv.includes('--all-warnings') || argv.includes('-v')
const quiet = argv.includes('--quiet') || argv.includes('-q')

const content = loadContent()
const { bundle, sources } = content
let failed = false

if (content.parseErrors.length) {
  console.error('Content JSON errors:\n' + content.parseErrors.map(e => '  ' + e).join('\n'))
  failed = true
}
if (content.schemaErrors.length) {
  console.error('Content schema errors:\n' + content.schemaErrors.map(e => '  ' + e).join('\n'))
  failed = true
}

// SHOTLIST ids are valid clip.from / clip.to values
const shotIds = new Set<string>()
const shotlist = join(ASSETS_DIR, 'SHOTLIST.md')
if (existsSync(shotlist)) {
  try { for (const e of parseListTables(readFileSync(shotlist, 'utf8'))) shotIds.add(e.id) } catch { /* unreadable list: ignore */ }
}

let issues: Issue[] = []
try {
  issues = [
    ...checkIntegrity(bundle, sources, { shotIds, duplicateSequences: duplicateSequences(content.files) }),
    ...lintLatin(bundle, sources),
  ]
} catch (e) {
  // only reachable with schema-invalid content; the schema errors above explain it
  console.error(`reference checks could not complete: ${(e as Error).message}`)
  failed = true
}

const errors = issues.filter(i => i.level === 'error')
const warnings = issues.filter(i => i.level === 'warning')
if (errors.length) {
  const latin = errors.filter(e => e.code === 'latin').length
  console.error(`Content errors (${errors.length}${latin ? `, ${latin} Latin-letter` : ''}):\n` + formatIssues(errors))
  failed = true
}
if (warnings.length && !quiet) {
  console.warn(`Content warnings (${warnings.length}):\n` + formatIssues(warnings, allWarnings ? Infinity : 8) + (allWarnings ? '' : '\n  (use --all-warnings to list every warning)'))
}

const views = bundle.locations.reduce((n, l) => n + (Array.isArray(l.views) ? l.views.length : 0), 0)
const summary = `${bundle.locations.length} locations, ${views} views, ${bundle.clips.length} clips, ${bundle.sounds.length} sounds, `
  + `${bundle.voice.length} voice lines, ${bundle.triggers.length} triggers, ${bundle.docs.length} docs, ${bundle.chat.messages.length} chat messages`
if (failed) {
  console.error(`content check FAILED (${summary})`)
  process.exit(1)
}
console.log(`content ok: ${summary}${warnings.length ? `; ${warnings.length} warning(s)` : ''}`)
