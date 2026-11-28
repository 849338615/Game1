/**
 * Headless playthroughs over the real content (content/**.json) plus graph checks.
 * Playthrough scripts live in tests/playthroughs/*.json (format: tests/core/runner.ts). A script may list ids it
 * `requires` (views, docs, hotspots …); it is skipped when the current content doesn't have them.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { indexContent, reachableViews, storyGotoTargets, viewEdges } from '../../src/core/graph'
import { HeadlessRunner, ROOT, loadContentFromDisk, runPlaythrough, type Playthrough } from './runner'
import { makeContent } from './fixture'

const { bundle, errors } = loadContentFromDisk()
const index = indexContent(bundle)

const dir = join(ROOT, 'tests', 'playthroughs')
let files: string[] = []
try { files = readdirSync(dir).filter(f => f.endsWith('.json')).sort() } catch { files = [] }

function knownIds(): Set<string> {
  const ids = new Set<string>([...index.views.keys(), ...index.locations.keys(), ...index.docs.keys(), ...index.clips.keys(), ...index.messages.keys()])
  for (const { view } of index.views.values()) {
    for (const h of view.hotspots ?? []) ids.add(h.id)
    for (const e of view.exits ?? []) ids.add(e.id)
    for (const v of view.variants ?? []) { for (const h of v.addHotspots ?? []) ids.add(h.id); for (const e of v.addExits ?? []) ids.add(e.id) }
  }
  return ids
}

describe('real content', () => {
  it('loads and validates', () => {
    expect(errors).toEqual([])
    expect(index.views.has(bundle.game.start.view)).toBe(true)
  })

  it('every view is reachable from the start (exits / turns / close-ups, ignoring conditions)', () => {
    const goto = storyGotoTargets(bundle)
    const walkable = reachableViews(index, [bundle.game.start.view])
    const withStory = reachableViews(index, [bundle.game.start.view, ...goto])
    const unreachable = [...index.views.keys()].filter(id => !withStory.has(id))
    expect(unreachable, `unreachable views: ${unreachable.join(', ')}`).toEqual([])
    const storyOnly = [...withStory].filter(id => !walkable.has(id))
    if (storyOnly.length) console.info(`[runner] views reachable only through story goto: ${storyOnly.join(', ')}`)
  })

  it('every exit / turn / close-up points at an existing view', () => {
    const broken: string[] = []
    for (const { view } of index.views.values()) {
      for (const e of viewEdges(view, { feeds: true })) if (!index.views.has(e.to)) broken.push(`${view.id} → ${e.to} (${e.kind})`)
    }
    expect(broken).toEqual([])
  })

  it('the night starts without problems', async () => {
    const r = new HeadlessRunner(bundle)
    await r.start()
    expect(r.current?.id).toBe(bundle.game.start.view)
    expect(r.problems).toEqual([])
  })
})

describe('playthroughs', () => {
  const ids = knownIds()
  for (const f of files) {
    const script = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Playthrough & { requires?: string[] }
    const missing = (script.requires ?? []).filter(id => !ids.has(id))
    const run = missing.length ? it.skip : it
    run(`${f}: ${script.name ?? ''}${missing.length ? ` (skipped: content lacks ${missing.join(', ')})` : ''}`, async () => {
      const r = await runPlaythrough(bundle, script)
      expect(r.problems).toEqual([])
    })
  }
})

describe('runner mechanics (synthetic content)', () => {
  it('drives choices, endings and the loop', async () => {
    const content = makeContent({
      persistentFlags: ['knows'],
      triggers: [
        { id: 'q', on: 'hotspot', target: 'h_dark', actions: [{ do: 'choice', options: [{ label: '开门', actions: [{ do: 'set', flag: 'opened', value: true }, { do: 'ending', id: 'erased' }] }, { label: '不开', actions: [{ do: 'set', flag: 'knows', value: true }, { do: 'ending', id: 'loop' }] }] }] },
      ],
    })
    const r = await runPlaythrough(content, {
      steps: [
        { hotspot: 'h_dark' },
        { choose: 1, expectEnding: 'loop', expectFlag: { knows: true, opened: null }, expectView: 'V_A1' },
        { exit: 'x_locked', expectBlocked: true, expectView: 'V_A1' },
        { hotspot: 'h_dark' },
        { choose: 0, expectEnding: 'erased' },
      ],
    })
    expect(r.endings).toEqual(['loop', 'erased'])
    expect(r.state.loop).toBe(0)
  })

  it('reports a failing step clearly', async () => {
    await expect(runPlaythrough(makeContent(), { name: 'bad', steps: [{ hotspot: 'h_nope' }] })).rejects.toThrow(/bad: step 1 .*hotspot "h_nope" is not available/)
  })
})
