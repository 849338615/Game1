/** Validates content/**.json against the schema. (Extended later with reference + language checks.) */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { assembleContent, validateContent } from '../src/content/loader'

const root = join(import.meta.dirname, '..')
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.json') ? [p] : []
  })
}
const files: Record<string, any> = {}
for (const p of walk(join(root, 'content'))) files['/' + relative(root, p).replace(/\\/g, '/')] = JSON.parse(readFileSync(p, 'utf8'))
const bundle = assembleContent(files)
const errors = validateContent(bundle)
if (errors.length) {
  console.error('Content schema errors:\n' + errors.map(e => '  ' + e).join('\n'))
  process.exit(1)
}
console.log(`content ok: ${bundle.locations.length} locations, ${bundle.locations.reduce((n, l) => n + l.views.length, 0)} views, ${bundle.triggers.length} triggers`)
