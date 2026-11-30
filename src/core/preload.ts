/**
 * Preload planning (pure): which files to warm for the current view and which can be released.
 *
 * - The current view: still, depth, dark edit, ambient mask, light-only images, loop and overlay.
 * - Its exits' transition clips, hotspot interaction clips and the reversed back clip.
 * - View.preload / Variant.addPreload entries (a clip id → its file and cue sounds; a sound or voice id → audio;
 *   anything else → an image path), then the current view's active CCTV feeds (stills and overlay clips).
 * - Story media: the clips, images and sounds of the triggers that target the current view, its location, its
 *   current hotspots and its current exits (index.storyMedia; static, every hour's triggers, so speculative).
 * - CCTV views one hop away: their active feed stills and overlay clips.
 * Videos are listed most-needed first: the renderer keeps up to 6 video elements and its preload pass keeps the head
 * of the list, skipping a tail that does not fit (VideoPool.preloadList) instead of evicting the exit clips.
 * - Neighbours one hop away (exits, turns, close-ups, back, CCTV feeds): still, depth, dark edit, ambient mask.
 * - Last, the loops of the views a turn reaches (they only get the video slots left over).
 * - Views two hops away are kept (not released) but not actively loaded. Everything else may be released.
 * - Sounds: cue sounds of those clips, plus the ambience / one-shots / view sounds of neighbouring locations
 *   (voice line ids are included: the audio engine preloads both).
 */
import type { CctvFeed, Clip, Location } from '../content/schema'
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

  // explicit View.preload / Variant.addPreload (the author asked for these: before the automatic story media)
  for (const p of current.preload ?? []) {
    if (index.clips.has(p)) addClip(index.clips.get(p))
    else if (index.sounds.has(p) || index.voice.has(p)) sounds.add(p)
    else add(p)
  }
  // CCTV feeds shown here
  const addFeeds = (feeds: readonly CctvFeed[]) => {
    for (const f of feeds) {
      add(f.still)
      if (f.overlayClip) add(clipFile(f.overlayClip.clip)?.file)
    }
  }
  addFeeds(current.feeds)
  // story media of the triggers around here
  const story = (id: string | undefined) => {
    const m = id ? index.storyMedia?.get(id) : undefined
    if (!m) return
    for (const c of m.clips) addClip(clipFile(c))
    for (const p of m.images) add(p)
    for (const s of m.sounds) sounds.add(s)
  }
  story(current.id)
  story(current.locationId)
  for (const h of current.hotspots) story(h.id)
  for (const e of current.exits) story(e.id)

  const dist = bfs(index, current.id, 2, { feeds: true })
  const curLoc = current.locationId
  const twoHop: string[] = []
  for (const [id, d] of dist) {
    if (d === 0) continue
    if (d === 2) { twoHop.push(id); continue }
    const v = resolve(id)
    if (!v) continue
    for (const p of imagesOf(v)) add(p)
    if (v.kind === 'cctv') addFeeds(v.feeds)
    if (v.locationId !== curLoc) {
      const loc = index.locations.get(v.locationId)
      if (loc) for (const s of locationSounds(loc)) sounds.add(s)
      for (const s of v.sounds) sounds.add(s.sound)
    }
  }
  // the loops of the views a turn reaches, last: they take only the video slots left over (a turn has no clip to
  // cover the loop's first frame, so a cold loop fades in after the picture lands)
  for (const id of [current.turns.left, current.turns.right, current.turns.back]) {
    const v = id && id !== current.id ? resolve(id) : null
    if (v?.loop) add(v.loop.file)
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
  return { preload: ordered, keep, sounds: [...sounds].filter(s => index.sounds.has(s) || index.voice.has(s)) }
}
