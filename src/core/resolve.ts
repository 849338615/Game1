/**
 * View resolver (pure): applies a view's matching variants (in order) and filters conditional content for the
 * current game state, producing the ResolvedView the renderer draws.
 *
 * Rules:
 * - Defaults: kind 'scene', yaw 0, parallax 1, dark { mode: 'none' }.
 * - Every variant whose `when` holds applies in declaration order (later overrides earlier):
 *   still / depth / dark / overlayClip replace; `loop: null` removes the loop, a LoopRef replaces it;
 *   lightOnly, addText and addSounds append; hideHotspots / hideExits remove by id; addHotspots / addExits add
 *   (an added item with an existing id replaces it in place).
 * - Hotspots and text are then filtered by their own `when`. Exits whose `when` is false are dropped, except
 *   exits that have `locked` actions: those stay tappable and are marked `blocked: true` (tapping runs `locked`).
 * - Light-only images and CCTV feeds are filtered by their own `when`.
 * - Sound placements are passed through unfiltered: the audio engine evaluates their `when` itself (and again on
 *   refresh()), so they can switch on and off without a re-resolve.
 * - Clip references that do not exist in clips.json are dropped (reported once through `warn`).
 */
import type { Clip, Condition, Exit, Hotspot, Location, LoopRef, SoundPlacement, TextOverlay, View } from '../content/schema'
import type { ResolvedClipRef, ResolvedView } from './contracts'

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
  return { id: c.id, file: c.file, duration: c.duration > 0 ? c.duration : 0, ...(region ? { region: [...region] as typeof region } : {}) }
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
  const applied: string[] = []

  for (const v of view.variants ?? []) {
    if (!v || !evaluate(v.when)) continue
    applied.push(v.id)
    if (v.still) still = v.still
    if (v.depth) depth = v.depth
    if (v.dark) dark = v.dark
    if (v.loop === null) loop = undefined
    else if (v.loop) loop = v.loop
    if (v.overlayClip) overlay = v.overlayClip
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
  return out
}

/** key of everything the renderer draws (picture + text); equal keys = no visible change */
export function visualKey(v: ResolvedView): string {
  return JSON.stringify([
    v.id, v.still, v.depth ?? '', v.dark, v.lightOnly, v.loop ? [v.loop.file, v.loop.region ?? null] : null,
    v.overlay ? [v.overlay.file, v.overlay.region ?? null] : null, v.parallax,
    v.text.map(t => [t.id, t.text, t.quad, t.hand ?? '', t.color ?? '', t.size ?? 0, !!t.lightOnly]),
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
