/**
 * Resolves what a clip shows: its first/last still (transitions, interactions), the still it animates
 * (loops, story, jump scares), the frame region it covers and where the camera moves toward.
 */
import type { Area, Clip, ContentBundle, Rect } from '../../src/content/schema'
import { isRegion } from './ffmpeg'
import { normalizeWebPath } from './paths'
import { indexViews, resolveShotStill } from './refs'
import { allActions } from './walk'

export interface ClipContext {
  clip: Clip
  /** first-frame still (web path) */
  fromStill: string | null
  /** last-frame still (web path) */
  toStill: string | null
  /** the still a loop / story / jump-scare clip animates */
  baseStill: string | null
  /** frame region the file covers (cropped clips) */
  region: Rect | null
  /** camera push target in frame fractions */
  focus: [number, number]
  /** related view id (for labels) */
  viewId?: string
}

interface Usage {
  fromView?: string
  toView?: string
  view?: string
  /** still to use instead of the view's base still (variant loops) */
  still?: string
  area?: Area
  region?: Rect
}

const arr = <T>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : [])

export function areaCenter(a: Area | undefined): [number, number] | null {
  if (!Array.isArray(a) || a.length === 0) return null
  if (typeof a[0] === 'number') {
    const [x0, y0, x1, y1] = a as number[]
    if ([x0, y0, x1, y1].every(n => Number.isFinite(n))) return [clamp01((x0! + x1!) / 2), clamp01((y0! + y1!) / 2)]
    return null
  }
  const pts = (a as [number, number][]).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  if (!pts.length) return null
  return [clamp01(pts.reduce((s, p) => s + p[0], 0) / pts.length), clamp01(pts.reduce((s, p) => s + p[1], 0) / pts.length)]
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

/** Map clip id → every place it is used. */
export function clipUsages(bundle: ContentBundle): Map<string, Usage[]> {
  const map = new Map<string, Usage[]>()
  const add = (id: string | undefined, u: Usage) => {
    if (!id) return
    const list = map.get(id)
    if (list) list.push(u)
    else map.set(id, [u])
  }
  for (const loc of arr(bundle.locations)) {
    for (const v of arr(loc.views)) {
      for (const x of arr(v.exits)) add(x.clip, { fromView: v.id, toView: x.to, area: x.area })
      for (const h of arr(v.hotspots)) add(h.clip, { fromView: v.id, toView: h.closeup, area: h.area })
      if (v.loop) add(v.loop.clip, { view: v.id, region: v.loop.region })
      if (v.overlayClip) add(v.overlayClip.clip, { view: v.id, region: v.overlayClip.region })
      if (v.backClip) add(v.backClip, { fromView: v.id, toView: v.back, view: v.id })
      for (const f of arr(v.feeds)) if (f.overlayClip) add(f.overlayClip.clip, { view: f.view, still: f.still, region: f.overlayClip.region })
      for (const vr of arr(v.variants)) {
        const still = normalizeWebPath(vr.still) ?? undefined
        for (const x of arr(vr.addExits)) add(x.clip, { fromView: v.id, toView: x.to, area: x.area, still })
        for (const h of arr(vr.addHotspots)) add(h.clip, { fromView: v.id, toView: h.closeup, area: h.area, still })
        if (vr.loop) add(vr.loop.clip, { view: v.id, still, region: vr.loop.region })
        if (vr.overlayClip) add(vr.overlayClip.clip, { view: v.id, still, region: vr.overlayClip.region })
      }
    }
  }
  for (const visit of allActions(bundle)) {
    const a = visit.action
    if (a.do === 'goto' && a.clip) add(a.clip, { fromView: visit.viewId, toView: a.view })
    else if (a.do === 'playClip') add(a.clip, { view: visit.viewId, region: a.region })
    else if (a.do === 'jumpScare' && a.clip) add(a.clip, { view: visit.viewId })
  }
  return map
}

/** Resolve every clip's context. Derived clips get the context of their own data (used for labels only). */
export function clipContexts(bundle: ContentBundle): Map<string, ClipContext> {
  const idx = indexViews(bundle)
  const usages = clipUsages(bundle)
  const still = (id?: string) => resolveShotStill(bundle, id, idx)
  const out = new Map<string, ClipContext>()
  for (const clip of arr(bundle.clips)) {
    const us = usages.get(clip.id) ?? []
    const moveUse = us.find(u => u.fromView || u.toView)
    const viewUse = us.find(u => u.view)
    const fromStill = still(clip.from) ?? (moveUse ? moveUse.still ?? still(moveUse.fromView) : null)
    const toStill = still(clip.to) ?? (moveUse ? still(moveUse.toView) : null)
    const base = viewUse ? viewUse.still ?? still(viewUse.view) : null
    const baseStill = clip.kind === 'loop'
      ? still(clip.from) ?? base ?? still(clip.to) ?? fromStill
      : still(clip.from) ?? base ?? still(clip.to) ?? fromStill ?? toStill
    const usageRegion = us.find(u => isRegion(u.region))?.region ?? null
    const region = isRegion(clip.region) ? clip.region : usageRegion
    const focus = areaCenter(moveUse?.area) ?? [0.5, 0.5]
    out.set(clip.id, {
      clip, fromStill, toStill, baseStill,
      region: region && isRegion(region) ? region : null,
      focus,
      viewId: clip.from ?? moveUse?.fromView ?? viewUse?.view,
    })
  }
  // derived clips inherit what they do not define from their source (a reversed clip swaps from/to)
  const { order } = deriveOrder(arr(bundle.clips))
  for (const clip of order) {
    const d = deriveSource(clip)
    const ctx = out.get(clip.id)
    const src = d ? out.get(d.source) : undefined
    if (!d || !ctx || !src || src === ctx) continue
    const rev = d.op === 'reverse'
    ctx.region ??= src.region
    ctx.fromStill ??= rev ? src.toStill : src.fromStill
    ctx.toStill ??= rev ? src.fromStill : d.op === 'pingpong' ? src.fromStill : src.toStill
    ctx.baseStill ??= src.baseStill
  }
  return out
}

/** The source clip of a derived clip (reverse / ping-pong / retime / grade), if any. */
export function deriveSource(clip: Clip): { op: 'reverse' | 'pingpong' | 'retime' | 'grade'; source: string } | null {
  const d = clip.derive
  if (!d) return null
  if (d.reverseOf) return { op: 'reverse', source: d.reverseOf }
  if (d.pingpongOf) return { op: 'pingpong', source: d.pingpongOf }
  if (d.retimeOf) return { op: 'retime', source: d.retimeOf }
  if (d.gradeOf) return { op: 'grade', source: d.gradeOf }
  return null
}

/** Topological order of derived clips (sources first); cycles are reported. */
export function deriveOrder(clips: Clip[]): { order: Clip[]; cycles: string[] } {
  const byId = new Map(clips.map(c => [c.id, c]))
  const state = new Map<string, 1 | 2>()
  const order: Clip[] = []
  const cycles: string[] = []
  const visit = (c: Clip, stack: string[]) => {
    const s = state.get(c.id)
    if (s === 2) return
    if (s === 1) { cycles.push([...stack, c.id].join(' > ')); return }
    state.set(c.id, 1)
    const src = deriveSource(c)
    const parent = src ? byId.get(src.source) : undefined
    if (parent) visit(parent, [...stack, c.id])
    state.set(c.id, 2)
    order.push(c)
  }
  for (const c of clips) visit(c, [])
  return { order, cycles }
}
