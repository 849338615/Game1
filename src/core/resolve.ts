/**
 * View resolver (pure): applies a view's matching variants (in order) and filters conditional content for the
 * current game state, producing the ResolvedView the renderer draws.
 *
 * Rules:
 * - Defaults: kind 'scene', yaw 0, parallax 1, dark { mode: 'none' }.
 * - Every variant whose `when` holds applies in declaration order (later overrides earlier):
 *   still / depth / dark / overlayClip replace; `loop: null` / `overlayClip: null` remove the loop / overlay, a
 *   LoopRef replaces it; lightOnly, addText and addSounds append; hideHotspots / hideExits remove by id;
 *   addHotspots / addExits add (an added item with an existing id replaces it in place); addLayers upserts by id
 *   (a layer with an existing id is merged field by field over it); addPreload appends; `signal` overrides.
 * - Layers carry `active` = their own `when` holds now. Signal = the last applied variant's `signal` ?? the view's
 *   ?? the location's (undefined = unrestricted). Preload = View.preload + applied addPreload.
 * - Hotspots and text are then filtered by their own `when`. Exits whose `when` is false are dropped, except
 *   exits that have `locked` actions: those stay tappable and are marked `blocked: true` (tapping runs `locked`).
 * - Light-only images and CCTV feeds are filtered by their own `when`.
 * - Sound placements are passed through unfiltered: the audio engine evaluates their `when` itself (and again on
 *   refresh()), so they can switch on and off without a re-resolve.
 * - Clip references that do not exist in clips.json are dropped (reported once through `warn`).
 */
import type { ChatMember, ChatThread, Clip, Condition, Exit, Hotspot, Location, LoopRef, SceneLayer, SoundPlacement, TextOverlay, View } from '../content/schema'
import type { ResolvedClipRef, ResolvedLayer, ResolvedView } from './contracts'

export type ResolvedExit = Exit & { blocked?: boolean }

export interface ResolvedViewEx extends ResolvedView {
  exits: ResolvedExit[]
  /** view-specific sound placements (base + variant addSounds), unfiltered */
  sounds: SoundPlacement[]
  /** ids of the variants that applied, in order */
  variants: string[]
}

export type ClipLookup = ReadonlyMap<string, Clip> | Readonly<Record<string, Clip>>

function lookupClip(clips: ClipLookup, id: string): Clip | undefined {
  if (typeof (clips as ReadonlyMap<string, Clip>).get === 'function') return (clips as ReadonlyMap<string, Clip>).get(id)
  return Object.prototype.hasOwnProperty.call(clips, id) ? (clips as Record<string, Clip>)[id] : undefined
}

export function clipRef(clips: ClipLookup, ref: LoopRef | undefined | null, warn?: (msg: string) => void): ResolvedClipRef | undefined {
  if (!ref || !ref.clip) return undefined
  const c = lookupClip(clips, ref.clip)
  if (!c || !c.file) {
    warn?.(`missing clip "${ref.clip}"`)
    return undefined
  }
  const region = ref.region ?? c.region
  return {
    id: c.id, file: c.file, duration: c.duration > 0 ? c.duration : 0,
    ...(region ? { region: [...region] as typeof region } : {}),
    ...(typeof c.endFade === 'number' && Number.isFinite(c.endFade) ? { endFade: c.endFade } : {}),
    ...(c.dark === true ? { dark: true } : {}),
    ...(typeof c.startZoom === 'number' && Number.isFinite(c.startZoom) && c.startZoom > 0 ? { startZoom: c.startZoom } : {}),
    ...(typeof c.startFade === 'number' && Number.isFinite(c.startFade) && c.startFade >= 0 ? { startFade: c.startFade } : {}),
  }
}

/** endFade (s) for a clip that ends on a different picture than the one it arrives at */
export const REVEAL_END_FADE = 0.6

/**
 * A transition clip ends on the still it was made for (Clip.to). When the arrival resolves to another still (a
 * variant: wet prints, an open roof door, an empty key hook), a short dissolve reads as the picture morphing; hold
 * the clip's last frame and dissolve over REVEAL_END_FADE instead, so the change reads as a reveal. A clip's own
 * longer endFade, or an endFade of 0 (a deliberate hard cut), is kept.
 */
export function revealOnArrival(ref: ResolvedClipRef, endStill: string | undefined, arrivalStill: string | undefined): ResolvedClipRef {
  if (!endStill || !arrivalStill || endStill === arrivalStill || ref.endFade === 0) return ref
  return { ...ref, endFade: Math.max(ref.endFade ?? 0.13, REVEAL_END_FADE) }
}

/** startFade (s) for a clip that starts from a different picture than the one on screen */
export const REVEAL_START_FADE = 0.5

/**
 * A transition clip starts on the still it was made from (Clip.from), and its frame 0 always shows that picture.
 * When the departing view on screen is another still (a variant: the erased pink slippers, the 6th pair, wet
 * prints), the default 150 ms start dissolve pops the variant detail away; dissolve over REVEAL_START_FADE instead.
 * A clip's own longer startFade, or a startFade of 0 (a deliberate hard cut), is kept.
 */
export function revealOnDeparture(ref: ResolvedClipRef, startStill: string | undefined, departStill: string | undefined): ResolvedClipRef {
  if (!startStill || !departStill || startStill === departStill || ref.startFade === 0) return ref
  return { ...ref, startFade: Math.max(ref.startFade ?? 0.15, REVEAL_START_FADE) }
}

function upsert<T extends { id: string }>(list: T[], items: readonly T[] | undefined): void {
  for (const it of items ?? []) {
    if (!it) continue
    const i = list.findIndex(x => x.id === it.id)
    if (i >= 0) list[i] = it
    else list.push(it)
  }
}

export function resolveView(
  view: View,
  location: Location,
  evaluate: (c?: Condition) => boolean,
  clips: ClipLookup,
  warn?: (msg: string) => void,
): ResolvedViewEx {
  let still = view.still
  let depth = view.depth
  let dark = view.dark ?? { mode: 'none' as const }
  let loop: LoopRef | undefined = view.loop
  let overlay: LoopRef | undefined = view.overlayClip
  const lightOnly = [...(view.lightOnly ?? [])]
  const hotspots: Hotspot[] = [...(view.hotspots ?? [])]
  const exits: Exit[] = [...(view.exits ?? [])]
  const sounds: SoundPlacement[] = [...(view.sounds ?? [])]
  const text: TextOverlay[] = [...(view.text ?? [])]
  const layers: SceneLayer[] = [...(view.layers ?? [])]
  const preload: string[] = [...(view.preload ?? [])]
  let variantSignal: number | undefined
  const applied: string[] = []

  for (const v of view.variants ?? []) {
    if (!v || !evaluate(v.when)) continue
    applied.push(v.id)
    if (v.still) still = v.still
    if (v.depth) depth = v.depth
    if (v.dark) dark = v.dark
    if (v.loop === null) loop = undefined
    else if (v.loop) loop = v.loop
    if (v.overlayClip === null) overlay = undefined
    else if (v.overlayClip) overlay = v.overlayClip
    if (v.lightOnly) lightOnly.push(...v.lightOnly)
    if (v.hideHotspots?.length) {
      const hide = new Set(v.hideHotspots)
      for (let i = hotspots.length - 1; i >= 0; i--) if (hide.has(hotspots[i]!.id)) hotspots.splice(i, 1)
    }
    upsert(hotspots, v.addHotspots)
    if (v.hideExits?.length) {
      const hide = new Set(v.hideExits)
      for (let i = exits.length - 1; i >= 0; i--) if (hide.has(exits[i]!.id)) exits.splice(i, 1)
    }
    upsert(exits, v.addExits)
    if (v.addSounds) sounds.push(...v.addSounds)
    upsert(text, v.addText)
    mergeLayers(layers, v.addLayers)
    if (v.addPreload) preload.push(...v.addPreload)
    if (typeof v.signal === 'number') variantSignal = v.signal
  }

  const resolvedExits: ResolvedExit[] = []
  for (const e of exits) {
    if (evaluate(e.when)) resolvedExits.push(e)
    else if (e.locked && e.locked.length) resolvedExits.push({ ...e, blocked: true })
  }

  const loopRef = clipRef(clips, loop, warn)
  const overlayRef = clipRef(clips, overlay, warn)
  const turns: ResolvedView['turns'] = {}
  if (view.turns?.left) turns.left = view.turns.left
  if (view.turns?.right) turns.right = view.turns.right
  if (view.turns?.back) turns.back = view.turns.back

  const out: ResolvedViewEx = {
    id: view.id,
    locationId: location.id,
    kind: view.kind ?? 'scene',
    yaw: typeof view.yaw === 'number' && Number.isFinite(view.yaw) ? view.yaw : 0,
    still,
    dark: { ...dark },
    lightOnly: lightOnly.filter(l => l && l.image && evaluate(l.when)).map(l => l.image),
    parallax: typeof view.parallax === 'number' && Number.isFinite(view.parallax) ? view.parallax : 1,
    turns,
    exits: resolvedExits,
    hotspots: hotspots.filter(h => evaluate(h.when)),
    text: text.filter(t => evaluate(t.when)),
    feeds: (view.feeds ?? []).filter(f => f && evaluate(f.when)),
    sounds,
    variants: applied,
  }
  if (depth) out.depth = depth
  if (loopRef) out.loop = loopRef
  if (overlayRef) out.overlay = overlayRef
  if (view.back) out.back = view.back
  if (view.backClip) out.backClip = view.backClip
  const signal = variantSignal ?? view.signal ?? location.signal
  if (typeof signal === 'number') out.signal = signal
  if (layers.length) out.layers = layers.map((l): ResolvedLayer => ({ ...l, active: evaluate(l.when) }))
  if (preload.length) out.preload = [...new Set(preload)]
  return out
}

/** upsert by id; an existing layer is merged field by field (so a variant can restate only what changes) */
function mergeLayers(list: SceneLayer[], items: readonly SceneLayer[] | undefined): void {
  for (const it of items ?? []) {
    if (!it || typeof it.id !== 'string') continue
    const i = list.findIndex(x => x.id === it.id)
    if (i >= 0) list[i] = { ...list[i]!, ...it }
    else list.push(it)
  }
}

/** key of the scene layers (kind, geometry, pattern and the active flags); a change re-shows the view in place */
export function layersKey(v: ResolvedView): string {
  return JSON.stringify(v.layers ?? [])
}

/**
 * Cross-dissolve seconds for a variant change: the largest `fade` among the variants that switched on or off
 * (the symmetric difference of the applied ids). undefined when none of them sets `fade` (renderer default).
 */
export function variantTransition(view: View, prevIds: readonly string[], nextIds: readonly string[]): number | undefined {
  const a = new Set(prevIds)
  const b = new Set(nextIds)
  let best: number | undefined
  for (const v of view.variants ?? []) {
    if (!v || a.has(v.id) === b.has(v.id)) continue
    if (typeof v.fade === 'number' && Number.isFinite(v.fade) && v.fade >= 0) best = best === undefined ? v.fade : Math.max(best, v.fade)
  }
  return best
}

/**
 * Chat threads for the phone: thread and member `variants` applied in order (every match applies, the later one
 * wins), `count` resolved (variant ?? thread.count; left out when neither sets it), `variants` stripped.
 */
export function resolveThreads(threads: readonly ChatThread[], evaluate: (c?: Condition) => boolean): ChatThread[] {
  return threads.map(t => {
    const { variants, ...rest } = t
    const out: ChatThread = { ...rest, members: (t.members ?? []).map(m => resolveMember(m, evaluate)) }
    for (const v of variants ?? []) {
      if (!v || !evaluate(v.when)) continue
      if (v.name !== undefined) out.name = v.name
      if (v.count !== undefined) out.count = v.count
    }
    return out
  })
}

function resolveMember(m: ChatMember, evaluate: (c?: Condition) => boolean): ChatMember {
  const { variants, ...rest } = m
  const out: ChatMember = { ...rest }
  for (const v of variants ?? []) {
    if (!v || !evaluate(v.when)) continue
    if (v.name !== undefined) out.name = v.name
    if (v.deleted !== undefined) out.deleted = v.deleted
    if (v.avatar !== undefined) out.avatar = v.avatar
    if (v.card !== undefined) out.card = [...v.card]
  }
  return out
}

/** key of everything the renderer draws (picture + text); equal keys = no visible change */
export function visualKey(v: ResolvedView): string {
  return JSON.stringify([
    v.id, v.still, v.depth ?? '', v.dark, v.lightOnly, v.loop ? [v.loop.file, v.loop.region ?? null] : null,
    v.overlay ? [v.overlay.file, v.overlay.region ?? null] : null, v.parallax,
    v.text.map(t => [t.id, t.text, t.quad, t.hand ?? '', t.color ?? '', t.size ?? 0, !!t.lightOnly, t.reveal ?? 0, t.bg ?? '', t.effect ?? '']),
  ])
}

/** key of everything interactive (hotspots, exits, turns, feeds) */
export function interactiveKey(v: ResolvedViewEx): string {
  return JSON.stringify([
    v.hotspots.map(h => [h.id, h.area]), v.exits.map(e => [e.id, e.area, !!e.blocked]), v.turns, v.feeds.map(f => f.id),
  ])
}

export function soundsKey(v: ResolvedViewEx): string {
  return JSON.stringify(v.sounds)
}
