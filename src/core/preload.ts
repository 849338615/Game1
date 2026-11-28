/**
 * Preload planning (pure): which files to warm for the current view and which can be released.
 *
 * - The current view: still, depth, dark edit, ambient mask, light-only images, loop and overlay.
 * - Its exits' transition clips, hotspot interaction clips and the reversed back clip (the renderer keeps up to
 *   6 video elements; videos are listed most-needed first).
 * - Neighbours one hop away (exits, turns, close-ups, back, CCTV feeds): still, depth, dark edit, ambient mask.
 * - Views two hops away are kept (not released) but not actively loaded. Everything else may be released.
 * - Sounds: cue sounds of those clips, plus the ambience / one-shots / view sounds of neighbouring locations.
 */
import type { Clip, Location } from '../content/schema'
import type { ResolvedView } from './contracts'
import { bfs, type ContentIndex } from './graph'
import type { ResolvedViewEx } from './resolve'

export interface PreloadPlan {
  /** files to warm, most important first */
  preload: string[]
  /** files that must not be released (preload ∪ two-hop neighbourhood) */
  keep: Set<string>
  sounds: string[]
}

function imagesOf(v: ResolvedView): string[] {
  const out = [v.still]
  if (v.depth) out.push(v.depth)
  if (v.dark?.image) out.push(v.dark.image)
  if (v.dark?.ambientMask) out.push(v.dark.ambientMask)
  out.push(...v.lightOnly)
  return out.filter(Boolean)
}

function locationSounds(loc: Location): string[] {
  const out: string[] = []
  for (const a of loc.ambience ?? []) out.push(a.sound)
  for (const p of loc.oneShots ?? []) out.push(...p.sounds)
  return out
}

export function planPreload(index: ContentIndex, current: ResolvedViewEx, resolve: (id: string) => ResolvedViewEx | null): PreloadPlan {
  const ordered: string[] = []
  const keep = new Set<string>()
  const sounds = new Set<string>()
  const add = (p: string | undefined) => {
    if (!p || keep.has(p)) return
    keep.add(p)
    ordered.push(p)
  }
  const clipFile = (id: string | undefined): Clip | undefined => (id ? index.clips.get(id) : undefined)
  const addClip = (c: Clip | undefined) => {
    if (!c) return
    add(c.file)
    for (const cue of c.cues ?? []) sounds.add(cue.sound)
  }

  // current view first
  for (const p of imagesOf(current)) add(p)
  if (current.loop) add(current.loop.file)
  if (current.overlay) add(current.overlay.file)
  for (const e of current.exits) if (!e.blocked) addClip(clipFile(e.clip))
  for (const h of current.hotspots) addClip(clipFile(h.clip))
  if (current.backClip) addClip(index.reversed.get(current.backClip))
  for (const s of current.sounds) sounds.add(s.sound)

  const dist = bfs(index, current.id, 2, { feeds: true })
  const curLoc = current.locationId
  const twoHop: string[] = []
  for (const [id, d] of dist) {
    if (d === 0) continue
    if (d === 2) { twoHop.push(id); continue }
    const v = resolve(id)
    if (!v) continue
    for (const p of imagesOf(v)) add(p)
    if (v.locationId !== curLoc) {
      const loc = index.locations.get(v.locationId)
      if (loc) for (const s of locationSounds(loc)) sounds.add(s)
      for (const s of v.sounds) sounds.add(s.sound)
    }
  }
  // two hops: keep whatever is cached, but don't fetch
  for (const id of twoHop) {
    const e = index.views.get(id)
    if (!e) continue
    const v = e.view
    keep.add(v.still)
    if (v.depth) keep.add(v.depth)
    if (v.dark?.image) keep.add(v.dark.image)
    if (v.dark?.ambientMask) keep.add(v.dark.ambientMask)
    for (const variant of v.variants ?? []) {
      if (variant.still) keep.add(variant.still)
      if (variant.depth) keep.add(variant.depth)
    }
  }
  return { preload: ordered, keep, sounds: [...sounds].filter(s => index.sounds.has(s)) }
}
