/** Unit tests for the dev tools' pure logic (src/dev): geometry, formatting, snippets, flags, assets, editor. */
import { describe, expect, it } from 'vitest'
import { Exit, Hotspot, type ContentBundle } from '../../src/content/schema'
import { collectViewAssets, decideStatus, parseManifest, AssetProbe } from '../../src/dev/assets'
import { audioDebug } from '../../src/dev/audio'
import { classifyLog, defaultPosition, LogStore } from '../../src/dev/controller'
import { EditorStore, sanitizeDrafts, type EditorEnv } from '../../src/dev/editor'
import { collectContentFlags, flagRows, parseFlagValue } from '../../src/dev/flags'
import { formatClock, formatJson, matchesQuery } from '../../src/dev/format'
import {
  dotSize, dragHandle, handlesOf, insertVertex, levelToDb, moveArea, normRect, pointInArea, polarToXY,
  radarRadius, removeVertex, round3, roundArea,
} from '../../src/dev/geometry'
import { buildItem, existingItem, nextId, snippetFor, validateSnippetText } from '../../src/dev/snippet'
import type { DraftShape } from '../../src/dev/types'

const draft = (over: Partial<DraftShape>): DraftShape => ({
  key: 'k', type: 'hotspot', area: [0.1, 0.2, 0.3, 0.4], fields: { id: 'h_a' }, origin: 'new', dirty: true, ...over,
})

describe('geometry', () => {
  it('rounds to 3 decimals without -0', () => {
    expect(round3(0.12345)).toBe(0.123)
    expect(round3(0.1235)).toBe(0.124)
    expect(Object.is(round3(-0.0001), 0)).toBe(true)
    expect(round3(NaN)).toBe(0)
  })

  it('normalises and clamps rects', () => {
    expect(normRect([0.5, 0.9], [0.1, -0.2])).toEqual([0.1, 0, 0.5, 0.9])
    expect(roundArea([0.9, 0.8, 0.12345, 1.5])).toEqual([0.123, 0.8, 0.9, 1])
  })

  it('rounds polygons and drops duplicate points', () => {
    expect(roundArea([[0.1, 0.1], [0.10001, 0.1], [0.5, 0.2], [0.3, 0.6]])).toEqual([[0.1, 0.1], [0.5, 0.2], [0.3, 0.6]])
  })

  it('hit-tests rects and polygons', () => {
    expect(pointInArea([0.1, 0.1, 0.3, 0.3], 0.2, 0.2)).toBe(true)
    expect(pointInArea([[0, 0], [1, 0], [0, 1]], 0.2, 0.2)).toBe(true)
    expect(pointInArea([[0, 0], [1, 0], [0, 1]], 0.8, 0.8)).toBe(false)
  })

  it('moves an area but keeps it inside the frame', () => {
    expect(moveArea([0.1, 0.1, 0.3, 0.3], -0.5, 0.1)).toEqual([0, expect.closeTo(0.2), expect.closeTo(0.2), expect.closeTo(0.4)])
    const p = moveArea([[0.8, 0.1], [0.9, 0.1], [0.9, 0.2]], 0.5, 0) as [number, number][]
    expect(Math.max(...p.map(q => q[0]))).toBeCloseTo(1)
  })

  it('drags rect corners / edges and polygon vertices', () => {
    expect(dragHandle([0.1, 0.1, 0.3, 0.3], { kind: 'corner', index: 2 }, [0.5, 0.6])).toEqual([0.1, 0.1, 0.5, 0.6])
    expect(dragHandle([0.1, 0.1, 0.3, 0.3], { kind: 'edge', index: 3 }, [0.05, 0.9])).toEqual([0.05, 0.1, 0.3, 0.3])
    expect(dragHandle([[0, 0], [1, 0], [0, 1]], { kind: 'vertex', index: 1 }, [0.5, 0.5])).toEqual([[0, 0], [0.5, 0.5], [0, 1]])
    expect(handlesOf([0, 0, 1, 1])).toHaveLength(8)
    expect(handlesOf([[0, 0], [1, 0], [0, 1]]).filter(h => h.kind === 'mid')).toHaveLength(3)
  })

  it('inserts and removes polygon vertices (min 3)', () => {
    const r = insertVertex([[0, 0], [1, 0], [0, 1]], 0, [0.5, -0.1])
    expect(r.index).toBe(1)
    expect(r.poly).toEqual([[0, 0], [0.5, 0], [1, 0], [0, 1]])
    expect(removeVertex(r.poly, 1)).toEqual([[0, 0], [1, 0], [0, 1]])
    expect(removeVertex([[0, 0], [1, 0], [0, 1]], 0)).toHaveLength(3)
  })

  it('maps radar distance on a log scale and azimuth clockwise from up', () => {
    expect(radarRadius(0, 100)).toBe(0)
    expect(radarRadius(20, 100)).toBeCloseTo(100)
    expect(radarRadius(100, 100)).toBe(100)
    expect(radarRadius(1, 100)).toBeLessThan(radarRadius(2, 100))
    expect(radarRadius(2, 100) - radarRadius(1, 100)).toBeGreaterThan(radarRadius(16, 100) - radarRadius(15, 100))
    const [x, y] = polarToXY(90, 10)
    expect(x).toBeCloseTo(10)
    expect(y).toBeCloseTo(0)
    expect(polarToXY(0, 10)[1]).toBeCloseTo(-10)
    expect(levelToDb(1)).toBe(0)
    expect(levelToDb(0)).toBe(-96)
    expect(dotSize(1)).toBeGreaterThan(dotSize(0.001))
  })
})

describe('format', () => {
  it('keeps areas on one line', () => {
    const s = formatJson({ id: 'h', area: [0.1, 0.2, 0.3, 0.4], poly: [[0, 1], [2, 3], [4, 5]], skip: undefined })
    expect(s).toContain('"area": [0.1, 0.2, 0.3, 0.4]')
    expect(s).toContain('"poly": [[0, 1], [2, 3], [4, 5]]')
    expect(s).not.toContain('skip')
    expect(JSON.parse(s)).toEqual({ id: 'h', area: [0.1, 0.2, 0.3, 0.4], poly: [[0, 1], [2, 3], [4, 5]] })
  })

  it('prints nested actions as valid JSON', () => {
    const v = { actions: [{ do: 'set', flag: 'a', value: true }], when: { all: [{ flag: 'x' }] }, list: [] }
    expect(JSON.parse(formatJson(v))).toEqual(v)
  })

  it('formats the game clock', () => {
    expect(formatClock(0)).toBe('23:00')
    expect(formatClock(60)).toBe('00:00')
    expect(formatClock(344)).toBe('04:44')
  })

  it('matches every search term', () => {
    expect(matchesQuery('302 bed', 'V_302_BED', 'from the desk')).toBe(true)
    expect(matchesQuery('302 door', 'V_302_BED')).toBe(false)
    expect(matchesQuery('', 'x')).toBe(true)
  })
})

describe('snippets', () => {
  it('builds a schema-valid hotspot with rounded area', () => {
    const b = buildItem(draft({ area: [0.123456, 0.2, 0.5, 0.71111], fields: { id: 'h_box', closeup: 'C_X', needsLight: false, to: 'V' } }))
    expect(b.errors).toEqual([])
    expect(b.value).toEqual({ id: 'h_box', area: [0.123, 0.2, 0.5, 0.711], closeup: 'C_X' })
    expect(Hotspot.safeParse(b.value).success).toBe(true)
  })

  it('orders exit fields like the schema and requires a target', () => {
    const missing = buildItem(draft({ type: 'exit', fields: { id: 'x_a', to: '' } }))
    expect(missing.errors.join()).toMatch(/target/)
    const ok = buildItem(draft({ type: 'exit', fields: { arrow: 'door', id: 'x_a', to: 'V_B', blocked: true } }), { viewIds: new Set(['V_B']) })
    expect(ok.errors).toEqual([])
    expect(Object.keys(ok.value)).toEqual(['id', 'to', 'area', 'arrow'])
    expect(Exit.safeParse(ok.value).success).toBe(true)
  })

  it('warns about duplicate ids and unknown references', () => {
    const b = buildItem(draft({ fields: { id: 'h_dup', doc: 'D_NOPE' } }), { takenIds: new Set(['h_dup']), docIds: new Set(['D_RULES']) })
    expect(b.errors).toEqual([])
    expect(b.warnings.join(' ')).toMatch(/already used/)
    expect(b.warnings.join(' ')).toMatch(/unknown doc/)
  })

  it('groups several drafts and validates the group', () => {
    const s = snippetFor([
      draft({ key: 'a', fields: { id: 'h_1' } }),
      draft({ key: 'b', type: 'exit', area: [[0, 0], [0.5, 0], [0.5, 0.5]], fields: { id: 'x_1', to: 'V' } }),
    ])
    expect(s.errors).toEqual([])
    const v = JSON.parse(s.text)
    expect(v.hotspots).toHaveLength(1)
    expect(v.exits).toHaveLength(1)
    expect(validateSnippetText(s.text)).toEqual({ ok: true, kind: 'group', errors: [] })
  })

  it('flags duplicate ids between drafts', () => {
    const s = snippetFor([draft({ key: 'a', fields: { id: 'h_1' } }), draft({ key: 'b', fields: { id: 'h_1' } })])
    expect(s.warnings.join(' ')).toMatch(/already used/)
  })

  it('validates pasted text', () => {
    expect(validateSnippetText('{"id":"h","area":[0,0,1,1]}').ok).toBe(true)
    expect(validateSnippetText('{"id":"x","to":"V","area":[0,0,1,1],"blocked":true}').ok).toBe(false)
    expect(validateSnippetText('{oops').ok).toBe(false)
  })

  it('copies existing items without runtime fields', () => {
    const it = existingItem('exit', { id: 'x', to: 'V', area: [0, 0, 1, 1], blocked: true, locked: [] })
    expect(it?.raw).toEqual({ id: 'x', to: 'V', area: [0, 0, 1, 1], locked: [] })
    expect(it?.blocked).toBe(true)
    expect(existingItem('hotspot', { area: [0, 0, 1, 1] })).toBeNull()
  })

  it('picks fresh ids', () => {
    expect(nextId('hotspot', new Set(['h_new_1']))).toBe('h_new_2')
    expect(nextId('exit', new Set())).toBe('x_new_1')
  })
})

const content = {
  game: { title: 't', start: { view: 'V_A', hour: '23:00', flags: { started: true } }, hands: [], strings: {}, persistentFlags: ['meta'] },
  locations: [{
    id: 'L', name: 'n', floor: 3, space: 'room',
    ambience: [{ sound: 'amb', when: { flag: 'lights', eq: false } }],
    oneShots: [{ id: 'p', sounds: ['creak'], minGap: 1, maxGap: 2, az: [0, 1], dist: [1, 2], occlusion: { flag: 'door_open', closed: 0.7, open: 0 } }],
    views: [{
      id: 'V_A', still: 'assets/img/a.webp', depth: 'assets/depth/a.png', exits: [{ id: 'x', to: 'V_B', area: [0, 0, 1, 1], clip: 'T_X', when: { flag: 'count', gte: 2 } }],
      hotspots: [{ id: 'h', area: [0, 0, 0.1, 0.1], actions: [{ do: 'set', flag: 'name', value: '许静' }, { do: 'inc', flag: 'count' }] }],
    }],
  }],
  clips: [{ id: 'T_X', kind: 'transition', file: 'assets/video/t_x.mp4', duration: 2, cues: [{ t: 0.1, sound: 'creak' }] }],
  sounds: [{ id: 'amb', files: ['assets/audio/amb.m4a'], bus: 'amb' }, { id: 'creak', files: ['assets/audio/c1.m4a', 'assets/audio/c2.m4a'], bus: 'sfx' }],
  voice: [], triggers: [{ id: 't', on: 'flag', target: 'watched', actions: [] }], docs: [], chat: { threads: [], messages: [] }, notes: [],
} as unknown as ContentBundle

describe('flags', () => {
  it('collects every flag the content mentions, with types', () => {
    const f = Object.fromEntries(collectContentFlags(content).map(x => [x.name, x.types]))
    expect(f.lights).toEqual(['boolean'])
    expect(f.count).toEqual(['number'])
    expect(f.name).toEqual(['string'])
    expect(f.door_open).toEqual(['boolean'])
    expect(f.started).toEqual(['boolean'])
    expect(f.meta).toEqual([])
    expect(f.watched).toEqual([])
  })

  it('parses inline edits', () => {
    expect(parseFlagValue('boolean', 'on')).toBe(true)
    expect(parseFlagValue('number', '2.5')).toBe(2.5)
    expect(parseFlagValue('number', 'x')).toBeNull()
    expect(parseFlagValue('string', ' a ')).toBe(' a ')
  })

  it('lists set flags first, then unset content flags', () => {
    const rows = flagRows({ count: 3, extra: 'x' }, collectContentFlags(content), true)
    expect(rows.slice(0, 2).map(r => r.name)).toEqual(['count', 'extra'])
    expect(rows.find(r => r.name === 'extra')?.known).toBe(false)
    expect(rows.find(r => r.name === 'lights')).toMatchObject({ set: false, type: 'boolean' })
    expect(flagRows({}, collectContentFlags(content), false)).toEqual([])
  })
})

describe('assets', () => {
  it('collects the view files with roles', () => {
    const view = {
      id: 'V_A', locationId: 'L', kind: 'scene', yaw: 0, still: 'assets/img/a.webp', depth: 'assets/depth/a.png',
      dark: { mode: 'shader' }, lightOnly: [], parallax: 1, turns: {}, exits: content.locations[0]!.views[0]!.exits!, hotspots: [], text: [], feeds: [],
      loop: { id: 'L1', file: 'assets/video/l1.mp4', duration: 4 },
    } as never
    const refs = collectViewAssets(view, content)
    const paths = refs.map(r => r.path)
    expect(paths).toEqual(expect.arrayContaining(['assets/img/a.webp', 'assets/depth/a.png', 'assets/video/l1.mp4', 'assets/video/t_x.mp4', 'assets/audio/amb.m4a', 'assets/audio/c1.m4a', 'assets/audio/c2.m4a']))
    expect(refs[0]!.group).toBe('image')
    expect(refs.find(r => r.path === 'assets/audio/c1.m4a')!.role).toMatch(/pool p/)
    expect(refs.find(r => r.path === 'assets/audio/c1.m4a')!.role).toMatch(/cue T_X/)
    expect(collectViewAssets(null, content)).toEqual([])
  })

  it('decides real / placeholder / missing', () => {
    const m = parseManifest({ files: { 'assets/img/a.webp': { size: 100, kind: 'image' } } })!
    const head = (over: object) => ({ ok: true, status: 200, size: 100, html: false, ...over })
    expect(decideStatus('assets/img/a.webp', m.get('assets/img/a.webp'), head({}))).toBe('placeholder')
    expect(decideStatus('assets/img/a.webp', m.get('assets/img/a.webp'), head({ size: 5000 }))).toBe('real')
    expect(decideStatus('assets/img/b.webp', undefined, head({}))).toBe('real')
    expect(decideStatus('assets/img/b.webp', undefined, head({ html: true }))).toBe('missing')
    expect(decideStatus('assets/img/b.webp', undefined, head({ ok: false, status: 404 }))).toBe('missing')
    expect(decideStatus('assets/img/b.webp', undefined, null)).toBe('unknown')
    expect(parseManifest('nope')).toBeNull()
  })

  it('probes with HEAD requests and survives a missing manifest', async () => {
    const calls: string[] = []
    const fake = async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('.placeholders.json')) return new Response('not found', { status: 404 })
      if (url.includes('missing')) return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })
      return new Response(null, { status: 200, headers: { 'content-type': 'image/webp', 'content-length': '10' } })
    }
    const probe = new AssetProbe(p => '/' + p, fake as never)
    const done = new Promise<void>(r => { const off = probe.subscribe(() => { if (probe.status('a.webp') !== 'checking' && probe.status('missing.webp') !== 'checking') { off(); r() } }) })
    expect(probe.status('a.webp')).toBe('checking')
    probe.status('missing.webp')
    await done
    expect(probe.status('a.webp')).toBe('real')
    expect(probe.status('missing.webp')).toBe('missing')
    expect(probe.manifestState).toBe('failed')
    expect(calls.filter(c => c.startsWith('HEAD'))).toHaveLength(2)
  })
})

describe('audio debug detection', () => {
  it('feature-detects and guards the optional debug API', () => {
    const bare = audioDebug({} as never)
    expect(bare.canSolo).toBe(false)
    expect(bare.info()).toBeNull()
    bare.solo('x')
    let soloed: string | null = 'none'
    const full = audioDebug({ debugSolo: (k: string | null) => { soloed = k }, debugInfo: () => { throw new Error('boom') }, debugBuses: () => ({ amb: 0.5, bad: 'x' }) } as never)
    expect(full.canSolo).toBe(true)
    full.solo('k1')
    expect(soloed).toBe('k1')
    expect(full.info()).toBeNull()
    expect(full.buses()).toEqual({ amb: 0.5 })
  })
})

describe('log + layout', () => {
  it('classifies log lines', () => {
    expect(classifyLog('trigger t_start ← start')).toBe('trigger')
    expect(classifyLog('do set flag_a')).toBe('action')
    expect(classifyLog('missing clip "X"')).toBe('warn')
    expect(classifyLog('hello')).toBe('info')
  })

  it('caps the log', () => {
    const log = new LogStore()
    for (let i = 0; i < 1100; i++) log.add(`m${i}`)
    expect(log.lines).toHaveLength(1000)
    expect(log.lines[0]!.msg).toBe('m100')
  })

  it('places panels inside the viewport', () => {
    for (const id of ['hotspots', 'radar', 'jump', 'flags', 'assets'] as const) {
      const p = defaultPosition(id, 1180, 820)
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThan(1180)
      expect(p.y).toBeLessThan(820)
    }
  })
})

/** identity mapping: 1000 x 750 px screen = the 4:3 frame */
const env = (t = { now: 0 }): EditorEnv => ({
  toFrame: (x, y) => [x / 1000, y / 750],
  toScreen: (fx, fy) => [fx * 1000, fy * 750],
  hitRadius: 20,
  now: () => t.now,
})

describe('editor store', () => {
  it('draws a rectangle and selects it', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.setTool('rect')
    const e = env()
    ed.pointerDown(100, 150, e)
    ed.pointerMove(300, 450, e)
    ed.pointerUp(300, 450, e)
    expect(ed.state.drafts).toHaveLength(1)
    expect(ed.state.drafts[0]!.area).toEqual([0.1, 0.2, 0.3, 0.6])
    expect(ed.state.selected).toBe(ed.state.drafts[0]!.key)
    expect(ed.state.tool).toBe('select')
  })

  it('ignores a click without a drag in the rect tool', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.setTool('rect')
    ed.pointerDown(100, 100, env())
    ed.pointerUp(101, 101, env())
    expect(ed.state.drafts).toHaveLength(0)
    expect(ed.state.rect).toBeNull()
  })

  it('builds a polygon closed by a double tap', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.setTool('poly')
    const t = { now: 0 }
    const e = env(t)
    for (const [x, y] of [[100, 100], [500, 100], [500, 500]] as const) { t.now += 1000; ed.pointerDown(x, y, e); ed.pointerUp(x, y, e) }
    t.now += 1000
    ed.pointerDown(100, 500, e)
    t.now += 100
    ed.pointerDown(102, 501, e)
    expect(ed.state.drafts).toHaveLength(1)
    expect(ed.state.drafts[0]!.area).toHaveLength(4)
    expect(ed.state.poly).toEqual([])
  })

  it('closes a polygon by tapping its first point', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.setTool('poly')
    ed.setNewType('exit')
    const t = { now: 0 }
    for (const [x, y] of [[100, 100], [500, 100], [500, 500], [105, 98]] as const) { t.now += 1000; ed.pointerDown(x, y, env(t)) }
    expect(ed.state.drafts).toHaveLength(1)
    expect(ed.state.drafts[0]!.type).toBe('exit')
    expect(ed.state.drafts[0]!.area).toHaveLength(3)
    expect(ed.state.drafts[0]!.fields.to).toBe('')
  })

  it('resizes with handles and moves by dragging inside', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.addDraft('hotspot', [0.1, 0.2, 0.3, 0.6])
    const e = env()
    ed.pointerDown(300, 450, e) // BR corner
    ed.pointerMove(400, 525, e)
    ed.pointerUp(400, 525, e)
    expect(ed.selectedDraft!.area).toEqual([0.1, 0.2, 0.4, 0.7])
    ed.pointerDown(200, 300, e)
    ed.pointerMove(202, 301, e) // under the move threshold
    expect(ed.selectedDraft!.area).toEqual([0.1, 0.2, 0.4, 0.7])
    ed.pointerMove(300, 300, e)
    ed.pointerUp(300, 300, e)
    const a = ed.selectedDraft!.area as number[]
    expect(a[0]).toBeCloseTo(0.2)
    expect(a[2]).toBeCloseTo(0.5)
  })

  it('inserts a polygon vertex from an edge midpoint', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.addDraft('hotspot', [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]])
    const e = env()
    ed.pointerDown(300, 75, e) // midpoint of the first edge
    ed.pointerMove(300, 30, e)
    ed.pointerUp(300, 30, e)
    expect(ed.selectedDraft!.area).toHaveLength(4)
    expect((ed.selectedDraft!.area as number[][])[1]).toEqual([0.3, 0.04])
    expect(ed.state.activeVertex).toBe(1)
    ed.removeVertexAt(ed.selectedDraft!.key, 1)
    expect(ed.selectedDraft!.area).toHaveLength(3)
  })

  it('copies an existing area on tap and drops it again if untouched', () => {
    const ed = new EditorStore()
    ed.setView('V', [{ id: 'h_locker', area: [0.05, 0.25, 0.22, 0.9], closeup: 'C' }], [{ id: 'x', to: 'V2', area: [0.4, 0.15, 0.62, 0.9], blocked: true }])
    const e = env()
    ed.pointerDown(500, 300, e)
    ed.pointerUp(500, 300, e)
    const d = ed.selectedDraft!
    expect(d.origin).toBe('existing')
    expect(d.fields).toEqual({ id: 'x', to: 'V2' })
    expect(ed.isShadowed(ed.state.existing[1]!)).toBe(true)
    ed.select(null)
    expect(ed.state.drafts).toHaveLength(0)
  })

  it('keeps drafts per view and persists them', () => {
    let saved: unknown = null
    const ed = new EditorStore({ load: () => ({}), save: d => { saved = JSON.parse(JSON.stringify(d)) } })
    ed.setView('V1', [], [])
    ed.addDraft('hotspot', [0, 0, 0.5, 0.5])
    ed.setView('V2', [], [])
    expect(ed.state.drafts).toHaveLength(0)
    ed.setView('V1', [], [])
    expect(ed.state.drafts).toHaveLength(1)
    ed.flush()
    expect(Object.keys(saved as object)).toEqual(['V1'])
    const again = new EditorStore({ load: () => saved as never, save: () => {} })
    again.setView('V1', [], [])
    expect(again.state.drafts).toHaveLength(1)
  })

  it('ignores input in pass-through mode and sanitises stored drafts', () => {
    const ed = new EditorStore()
    ed.setView('V', [], [])
    ed.setCapture(false)
    expect(ed.pointerDown(10, 10, env())).toBe(false)
    expect(sanitizeDrafts({ V: [{ key: 'a', type: 'hotspot', area: [0, 0, 1, 1], fields: { id: 'h' } }, { key: 'b', type: 'nope', area: [] }], W: 'x' }))
      .toEqual({ V: [{ key: 'a', type: 'hotspot', area: [0, 0, 1, 1], fields: { id: 'h' }, origin: 'new', dirty: true }] })
  })
})
