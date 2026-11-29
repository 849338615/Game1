/**
 * Content index and view graph (pure): id lookups, neighbours over exits / turns / close-ups, BFS distances for
 * preloading, and reachability for tests.
 */
import type {
  Action, ChatMessage, ChatThread, Clip, ContentBundle, Doc, Exit, Hotspot, Location, Note, Sound, View, VoiceLine,
} from '../content/schema'

export interface ViewEntry { view: View; location: Location }

export interface ContentIndex {
  content: ContentBundle
  views: Map<string, ViewEntry>
  locations: Map<string, Location>
  clips: Map<string, Clip>
  /** clip id → the clip whose derive.reverseOf is that id (pre-rendered reversed file) */
  reversed: Map<string, Clip>
  docs: Map<string, Doc>
  messages: Map<string, ChatMessage>
  threads: Map<string, ChatThread>
  notes: Map<string, Note>
  sounds: Map<string, Sound>
  voice: Map<string, VoiceLine>
  /**
   * trigger target (view / location / hotspot / exit / … id) → the media its triggers' actions play: playClip,
   * goto and jumpScare clips, jumpScare images and sounds (warmed by planPreload while the target is near)
   */
  storyMedia: Map<string, StoryMedia>
}

export interface StoryMedia { clips: string[]; images: string[]; sounds: string[] }

function byId<T extends { id: string }>(list: readonly T[] | undefined): Map<string, T> {
  const m = new Map<string, T>()
  for (const x of list ?? []) if (x && typeof x.id === 'string' && !m.has(x.id)) m.set(x.id, x)
  return m
}

export function indexContent(content: ContentBundle): ContentIndex {
  const views = new Map<string, ViewEntry>()
  const locations = new Map<string, Location>()
  for (const loc of content.locations ?? []) {
    if (!loc || locations.has(loc.id)) continue
    locations.set(loc.id, loc)
    for (const v of loc.views ?? []) if (v && !views.has(v.id)) views.set(v.id, { view: v, location: loc })
  }
  const clips = byId(content.clips)
  const reversed = new Map<string, Clip>()
  for (const c of content.clips ?? []) {
    const of = c?.derive?.reverseOf
    if (of && !reversed.has(of)) reversed.set(of, c)
  }
  const storyMedia = new Map<string, StoryMedia>()
  for (const t of content.triggers ?? []) {
    if (!t || typeof t.target !== 'string' || !t.target) continue
    let m = storyMedia.get(t.target)
    const push = (list: keyof StoryMedia, v: string | undefined) => {
      if (!v) return
      if (!m) storyMedia.set(t.target!, (m = { clips: [], images: [], sounds: [] }))
      if (!m[list].includes(v)) m[list].push(v)
    }
    const seqs = new Set<string>()
    const visit = (a: Action) => {
      if (a.do === 'playClip' || a.do === 'goto') push('clips', a.clip)
      else if (a.do === 'jumpScare') { push('clips', a.clip); push('images', a.image); push('sounds', a.sound) }
      else if (a.do === 'run' && !seqs.has(a.seq)) {
        // follow named sequences (once each)
        seqs.add(a.seq)
        walkActions(content.game?.sequences?.[a.seq], visit)
      }
    }
    walkActions(t.actions, visit)
  }
  return {
    content, views, locations, clips, reversed, storyMedia,
    docs: byId(content.docs),
    messages: byId(content.chat?.messages),
    threads: byId(content.chat?.threads),
    notes: byId(content.notes),
    sounds: byId(content.sounds),
    voice: byId(content.voice),
  }
}

export type EdgeKind = 'exit' | 'turn' | 'closeup' | 'back' | 'feed'
export interface Edge { to: string; kind: EdgeKind; exit?: Exit; hotspot?: Hotspot }

/** every exit / hotspot a view can ever have (base + all variants), ignoring conditions */
export function allExits(view: View): Exit[] {
  const out = [...(view.exits ?? [])]
  for (const v of view.variants ?? []) out.push(...(v.addExits ?? []))
  return out
}
export function allHotspots(view: View): Hotspot[] {
  const out = [...(view.hotspots ?? [])]
  for (const v of view.variants ?? []) out.push(...(v.addHotspots ?? []))
  return out
}

/** neighbours of a view ignoring conditions */
export function viewEdges(view: View, opts: { feeds?: boolean; back?: boolean } = {}): Edge[] {
  const out: Edge[] = []
  for (const e of allExits(view)) if (e?.to) out.push({ to: e.to, kind: 'exit', exit: e })
  const t = view.turns ?? {}
  for (const dir of ['left', 'right', 'back'] as const) {
    const to = t[dir]
    if (to) out.push({ to, kind: 'turn' })
  }
  for (const h of allHotspots(view)) if (h?.closeup) out.push({ to: h.closeup, kind: 'closeup', hotspot: h })
  if (opts.back !== false && view.back) out.push({ to: view.back, kind: 'back' })
  if (opts.feeds) for (const f of view.feeds ?? []) if (f?.view) out.push({ to: f.view, kind: 'feed' })
  return out
}

/** BFS hop distances from `start` (inclusive, distance 0) up to maxDepth */
export function bfs(index: ContentIndex, start: string, maxDepth: number, opts: { feeds?: boolean } = {}): Map<string, number> {
  const dist = new Map<string, number>()
  if (!index.views.has(start)) return dist
  dist.set(start, 0)
  let frontier = [start]
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const next: string[] = []
    for (const id of frontier) {
      const e = index.views.get(id)
      if (!e) continue
      for (const edge of viewEdges(e.view, { feeds: opts.feeds })) {
        if (dist.has(edge.to) || !index.views.has(edge.to)) continue
        dist.set(edge.to, d)
        next.push(edge.to)
      }
    }
    frontier = next
  }
  return dist
}

/** depth-first walk over an action list and every nested list (if / choice options, onTimeout and reprompt / trace / jumpScare fallback) */
export function walkActions(actions: readonly Action[] | undefined, fn: (a: Action) => void, depth = 0): void {
  if (!Array.isArray(actions) || depth > 64) return
  for (const a of actions) {
    if (!a || typeof a !== 'object') continue
    fn(a)
    switch (a.do) {
      case 'if': walkActions(a.then, fn, depth + 1); walkActions(a.else, fn, depth + 1); break
      case 'choice':
        for (const o of a.options ?? []) walkActions(o.actions, fn, depth + 1)
        walkActions(a.onTimeout, fn, depth + 1)
        walkActions(a.reprompt?.actions, fn, depth + 1)
        break
      case 'trace': walkActions(a.actions, fn, depth + 1); break
      case 'jumpScare': walkActions(a.fallback, fn, depth + 1); break
      default: break
    }
  }
}

/** every action list in the content (triggers, sequences, exit/locked actions, hotspot actions, chat replies) */
export function allActionLists(content: ContentBundle): Action[][] {
  const lists: Action[][] = []
  for (const m of content.chat?.messages ?? []) for (const r of m.replies ?? []) lists.push(r.actions ?? [])
  for (const t of content.triggers ?? []) lists.push(t.actions ?? [])
  for (const s of Object.values(content.game?.sequences ?? {})) lists.push(s ?? [])
  for (const loc of content.locations ?? []) {
    for (const v of loc.views ?? []) {
      for (const e of allExits(v)) { lists.push(e.actions ?? []); lists.push(e.locked ?? []) }
      for (const h of allHotspots(v)) lists.push(h.actions ?? [])
    }
  }
  return lists
}

/** views the story can move the player to directly with { do: "goto" } */
export function storyGotoTargets(content: ContentBundle): Set<string> {
  const out = new Set<string>()
  for (const list of allActionLists(content)) walkActions(list, a => { if (a.do === 'goto' && a.view) out.add(a.view) })
  return out
}

/** views reachable from `starts` over exits / turns / close-ups / back / CCTV feeds, ignoring conditions */
export function reachableViews(index: ContentIndex, starts: Iterable<string>): Set<string> {
  const seen = new Set<string>()
  const stack: string[] = []
  for (const s of starts) if (index.views.has(s) && !seen.has(s)) { seen.add(s); stack.push(s) }
  while (stack.length) {
    const id = stack.pop()!
    const e = index.views.get(id)
    if (!e) continue
    for (const edge of viewEdges(e.view, { feeds: true })) {
      if (seen.has(edge.to) || !index.views.has(edge.to)) continue
      seen.add(edge.to)
      stack.push(edge.to)
    }
  }
  return seen
}
