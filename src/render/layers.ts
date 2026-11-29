/**
 * Procedural scene layers (pure, no DOM or GL): per-layer state with in/out ramps, light patterns, rect glides,
 * a light probe for isLit, and the uniform packing the scene shader reads (uLCount / uLRect / uLCol / uLP).
 *
 * Content (SceneLayer, schema §2.7) is resolved by core into ResolvedLayer (`active` = its `when` holds now). The
 * renderer keeps one LayerSet per scene:
 *   - update(list, now, initial) upserts by id. Layers present when a scene is created show at once (initial);
 *     later additions ramp in with `in`, `active` flips ramp with `in` / `out`, and a layer missing from a later
 *     list fades out with its last known `out`, then is dropped.
 *   - arrive(now, maxIn): the scene comes on screen out of a clip (clips draw no layers), so its active layers ramp
 *     in from nothing (at most maxIn seconds) instead of popping in at full strength.
 *   - at most MAX_LAYERS ids are kept; the rest are ignored with a single warning.
 * Times are seconds on one clock (the Director uses performance.now() / 1000).
 * pack() runs per scene per frame and allocates nothing: the draw order is cached until the states change, and a
 * layer definition's colour and rects are parsed once (cached per ResolvedLayer object, which core never mutates).
 */
import type { Rect } from '../content/schema'
import type { ResolvedLayer } from '../core/contracts'
import { warnOnce } from './log'
import { clamp01, easeInOutCubic, hash1, lerp, noise1 } from './math'

export const MAX_LAYERS = 8

export type LayerKind = ResolvedLayer['kind']
export type LayerPattern = NonNullable<ResolvedLayer['pattern']>
export type LayerFrom = NonNullable<ResolvedLayer['from']>

/** defaults from schema §2.7 (seconds, 0..2 strength, Hz) */
export const LAYER_DEFAULTS = {
  in: 0.4,
  out: 0.4,
  strength: 1,
  glow: 0,
  pattern: 'steady' as LayerPattern,
  shape: 'rect' as 'rect' | 'ellipse',
  wind: 0,
  from: 'all' as LayerFrom,
}

/** pattern rate when `rate` is unset (Hz) */
export const DEFAULT_RATE: Record<LayerPattern, number> = { steady: 0, flicker: 9, pulse: 0.6, strobe: 8, dead: 0, hum: 2 }

export const KIND_CODE: Record<LayerKind, number> = { light: 0, snow: 1, steam: 2, dust: 3, frost: 4 }
export const FROM_CODE: Record<LayerFrom, number> = { all: 0, top: 1, bottom: 2, left: 3, right: 4, center: 5 }

/** default tint per kind (linear-ish 0..1 sRGB) */
const KIND_TINT: Record<LayerKind, [number, number, number]> = {
  light: [1, 1, 1],
  snow: [0.93, 0.95, 1],
  steam: [0.86, 0.88, 0.9],
  dust: [1, 0.94, 0.82],
  frost: [1, 1, 1],
}

export interface LayerState {
  id: string
  /** the latest definition (a removed layer keeps its last one, so it fades with its last `out`) */
  layer: ResolvedLayer
  active: boolean
  /** time of the last active / removed flip */
  changedAt: number
  /** alpha at that flip */
  from: number
  /** time the layer last became active (drives the `to` / `dur` glide) */
  activatedAt: number
  /** gone from the view's list: fading out */
  removed: boolean
  /** stable per-id seed for patterns and particles */
  seed: number
  /** position in the latest list */
  order: number
  /** seconds of the current in-ramp when it is not the layer's `in` (arrival after a clip, see LayerSet.arrive) */
  rampIn?: number
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function inSec(l: ResolvedLayer): number {
  return finite(l.in) && l.in >= 0 ? l.in : LAYER_DEFAULTS.in
}

export function outSec(l: ResolvedLayer): number {
  return finite(l.out) && l.out >= 0 ? l.out : LAYER_DEFAULTS.out
}

/** 0..1 visibility from the in/out ramp (linear), given the active flag and the last flip */
export function layerAlpha(st: Pick<LayerState, 'layer' | 'active' | 'changedAt' | 'from' | 'rampIn'>, now: number): number {
  const target = st.active ? 1 : 0
  const dur = st.active ? (finite(st.rampIn) && st.rampIn >= 0 ? st.rampIn : inSec(st.layer)) : outSec(st.layer)
  if (dur <= 0) return target
  const t = clamp01((now - st.changedAt) / dur)
  return clamp01(st.from + (target - st.from) * t)
}

/**
 * Light intensity multiplier at time t (seconds) for a pattern:
 *  steady 1; flicker = a tube with random dropouts (deterministic per seed); pulse = a sine 0..1;
 *  strobe = a square wave 1 / 0; dead = 1 (the shader reads it as the amount to darken).
 */
export function patternIntensity(pattern: LayerPattern | undefined, rate: number | undefined, t: number, seed = 0): number {
  const p = pattern ?? 'steady'
  const hz = finite(rate) && rate > 0 ? rate : DEFAULT_RATE[p] || 1
  switch (p) {
    case 'flicker': {
      const slot = Math.floor(t * hz)
      const h = hash1(slot * 7919 + seed * 104729)
      if (h < 0.3) return 0.05 + 0.3 * hash1(slot * 31 + seed * 17 + 5)
      return clamp01(0.9 + 0.1 * noise1(t * hz * 3, seed))
    }
    case 'hum': {
      // a healthy tube: a faint shimmer, and now and then (1 slot in 20) a short dip at the start of a slot
      const slot = Math.floor(t * hz)
      if (hash1(slot * 7919 + seed * 104729) < 0.05 && t * hz - slot < 0.3) return 0.72
      return 0.96 + 0.04 * noise1(t * 25, seed)
    }
    case 'pulse':
      return 0.5 + 0.5 * Math.sin(2 * Math.PI * hz * t)
    case 'strobe':
      return ((t * hz) % 1 + 1) % 1 < 0.5 ? 1 : 0
    case 'dead':
    case 'steady':
    default:
      return 1
  }
}

/** normalised rect (x0 <= x1, y0 <= y1); full frame when unset */
export function normRect(r: Rect | undefined): Rect {
  if (!Array.isArray(r) || r.length !== 4 || !r.every(finite)) return [0, 0, 1, 1]
  const [a, b, c, d] = r
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]
}

/** the layer's rect `tActive` seconds after activation: rect → to over dur, eased */
export function layerRect(l: Pick<ResolvedLayer, 'rect' | 'to' | 'dur'>, tActive: number): Rect {
  const r = normRect(l.rect)
  if (!l.to || !finite(l.dur) || l.dur <= 0) return r
  const to = normRect(l.to)
  const k = easeInOutCubic(clamp01(tActive / l.dur))
  return [lerp(r[0], to[0], k), lerp(r[1], to[1], k), lerp(r[2], to[2], k), lerp(r[3], to[3], k)]
}

/** '#rgb' / '#rrggbb' / '#rrggbbaa' → [r, g, b] 0..1; null for anything else */
export function parseHexColor(c: string | undefined): [number, number, number] | null {
  if (typeof c !== 'string') return null
  const s = c.trim()
  let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s)
  if (m) return [parseInt(m[1]! + m[1]!, 16) / 255, parseInt(m[2]! + m[2]!, 16) / 255, parseInt(m[3]! + m[3]!, 16) / 255]
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec(s)
  if (m) return [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255]
  return null
}

export function seedOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h >>> 0) % 997
}

function validLayer(l: unknown): l is ResolvedLayer {
  if (!l || typeof l !== 'object') return false
  const o = l as ResolvedLayer
  return typeof o.id === 'string' && !!o.id && Object.prototype.hasOwnProperty.call(KIND_CODE, o.kind)
}

/** true if (fx, fy) is inside the layer's area (rect, or the ellipse inscribed in it) */
export function insideArea(r: Rect, ellipse: boolean, fx: number, fy: number): boolean {
  if (fx < r[0] || fx > r[2] || fy < r[1] || fy > r[3]) return false
  if (!ellipse) return true
  const hx = Math.max(1e-6, (r[2] - r[0]) / 2)
  const hy = Math.max(1e-6, (r[3] - r[1]) / 2)
  const dx = (fx - (r[0] + r[2]) / 2) / hx
  const dy = (fy - (r[1] + r[3]) / 2) / hy
  return dx * dx + dy * dy <= 1
}

/** packed uniforms for the scene shader */
export interface LayerUniforms {
  count: number
  /** vec4 per layer: current rect x0 y0 x1 y1 */
  rect: Float32Array
  /** vec4 per layer: tint rgb, alpha (ramp) */
  col: Float32Array
  /** vec4 per layer: code (kind + 8 * sub), amount, glow | wind, seed */
  p: Float32Array
}

/** a layer definition's parsed constants (tint, normalised rects), cached per ResolvedLayer object */
interface Prepared {
  tint: readonly [number, number, number]
  rect: Rect
  /** glide target, or null when the layer does not glide */
  to: Rect | null
}
const prepCache = new WeakMap<ResolvedLayer, Prepared>()

function prepared(l: ResolvedLayer): Prepared {
  let p = prepCache.get(l)
  if (!p) {
    p = {
      tint: parseHexColor(l.color) ?? KIND_TINT[l.kind],
      rect: normRect(l.rect),
      to: l.to && finite(l.dur) && l.dur > 0 ? normRect(l.to) : null,
    }
    prepCache.set(l, p)
  }
  return p
}

export function emptyUniforms(): LayerUniforms {
  return { count: 0, rect: new Float32Array(MAX_LAYERS * 4), col: new Float32Array(MAX_LAYERS * 4), p: new Float32Array(MAX_LAYERS * 4) }
}

/**
 * Pack the drawable states into shader uniforms.
 *  light: code = 0 + 8 * (ellipse + 2 * dead), amount = intensity * strength, z = glow
 *  snow / dust: amount = density (strength, halved on low quality), z = wind
 *  steam: amount = strength, z = wind
 *  frost: code = 4 + 8 * from, amount = coverage strength (the in-ramp alpha grows it), z = 0
 */
export function packLayers(states: readonly LayerState[], now: number, opts: { low?: boolean } = {}, out: LayerUniforms = emptyUniforms()): LayerUniforms {
  let n = 0
  for (const st of states) {
    if (n >= MAX_LAYERS) break
    const l = st.layer
    const alpha = layerAlpha(st, now)
    if (alpha <= 0.001) continue
    const kind = l.kind
    const strength = finite(l.strength) ? Math.max(0, Math.min(2, l.strength)) : LAYER_DEFAULTS.strength
    const prep = prepared(l)
    const tint = prep.tint
    let code = KIND_CODE[kind]
    let amount = strength
    let z = 0
    if (kind === 'light') {
      const dead = l.pattern === 'dead'
      const ellipse = l.shape === 'ellipse'
      code += 8 * ((ellipse ? 1 : 0) + (dead ? 2 : 0))
      amount = (dead ? 1 : patternIntensity(l.pattern, l.rate, now, st.seed)) * strength
      z = finite(l.glow) ? Math.max(0, Math.min(2, l.glow)) : LAYER_DEFAULTS.glow
    } else if (kind === 'snow' || kind === 'dust') {
      amount = strength * (opts.low ? 0.5 : 1)
      z = finite(l.wind) ? Math.max(-1, Math.min(1, l.wind)) : LAYER_DEFAULTS.wind
    } else if (kind === 'steam') {
      z = finite(l.wind) ? Math.max(-1, Math.min(1, l.wind)) : LAYER_DEFAULTS.wind
    } else if (kind === 'frost') {
      code += 8 * FROM_CODE[l.from ?? 'all']
    }
    const i = n * 4
    // the rect now (rect → to over dur, eased; same as layerRect) written straight into the buffer
    const r = prep.rect
    const to = prep.to
    if (to) {
      const k = easeInOutCubic(clamp01(Math.max(0, now - st.activatedAt) / (l.dur as number)))
      out.rect[i] = lerp(r[0], to[0], k); out.rect[i + 1] = lerp(r[1], to[1], k); out.rect[i + 2] = lerp(r[2], to[2], k); out.rect[i + 3] = lerp(r[3], to[3], k)
    } else {
      out.rect[i] = r[0]; out.rect[i + 1] = r[1]; out.rect[i + 2] = r[2]; out.rect[i + 3] = r[3]
    }
    out.col[i] = tint[0]; out.col[i + 1] = tint[1]; out.col[i + 2] = tint[2]; out.col[i + 3] = alpha
    out.p[i] = code; out.p[i + 1] = amount; out.p[i + 2] = z; out.p[i + 3] = st.seed
    n++
  }
  out.count = n
  return out
}

/** the layers of one scene */
export class LayerSet {
  readonly states = new Map<string, LayerState>()
  private uniforms = emptyUniforms()
  /** every state in draw order (listed first, then fading out), rebuilt only after a change */
  private ordered: LayerState[] | null = null
  /** the first MAX_LAYERS of `ordered` */
  private capped: LayerState[] | null = null

  get size(): number { return this.states.size }

  /**
   * Upsert by id. `initial`: the scene is being created, so layers show at once (no ramp in). Otherwise new
   * layers ramp in, flips ramp, and ids missing from `layers` fade out with their last `out`.
   */
  update(layers: readonly ResolvedLayer[] | undefined, now: number, initial = false): void {
    const seen = new Set<string>()
    let order = 0
    for (const l of Array.isArray(layers) ? layers : []) {
      if (!validLayer(l) || seen.has(l.id)) continue
      if (seen.size >= MAX_LAYERS) {
        warnOnce('layers-max', `more than ${MAX_LAYERS} scene layers in one view; the rest are ignored`)
        break
      }
      seen.add(l.id)
      this.ordered = null
      const active = l.active !== false
      const st = this.states.get(l.id)
      if (!st) {
        this.states.set(l.id, {
          id: l.id, layer: l, active, changedAt: now, from: initial && active ? 1 : 0, activatedAt: now,
          removed: false, seed: seedOf(l.id), order,
        })
      } else {
        if (st.active !== active || st.removed) {
          st.from = layerAlpha(st, now)
          st.changedAt = now
          if (active && (!st.active || st.removed)) st.activatedAt = now
          st.active = active
          st.removed = false
          st.rampIn = undefined
        }
        st.layer = l
        st.order = order
      }
      order++
    }
    for (const st of this.states.values()) {
      if (seen.has(st.id) || st.removed) continue
      st.from = layerAlpha(st, now)
      st.changedAt = now
      st.active = false
      st.removed = true
      st.rampIn = undefined
    }
    this.ordered = null
    this.prune(now)
  }

  /**
   * The scene comes on screen out of a clip, which draws no layers: every active layer ramps in from nothing over its
   * `in`, at most `maxIn` seconds (an `in` of 0 still shows at once), and its glide restarts; layers that are off or
   * fading out are hidden at once. Without this they would pop in at full strength inside the clip's end dissolve.
   */
  arrive(now: number, maxIn: number): void {
    for (const st of this.states.values()) {
      st.from = 0
      st.changedAt = now
      st.rampIn = undefined
      if (st.active && !st.removed) {
        st.activatedAt = now
        st.rampIn = Math.min(inSec(st.layer), Math.max(0, maxIn))
      }
    }
    this.ordered = null
    this.prune(now)
  }

  /** copy another scene's states (same view, new picture): glides, ramps and seeds continue */
  inherit(other: LayerSet | null | undefined, _now: number): void {
    if (!other || other === this) return
    for (const [id, st] of other.states) this.states.set(id, { ...st })
    this.ordered = null
  }

  /** all states in draw order (cached until something changes) */
  private order(): LayerState[] {
    if (!this.ordered) {
      const all = [...this.states.values()]
      all.sort((a, b) => (a.removed === b.removed ? a.order - b.order : a.removed ? 1 : -1))
      this.ordered = all
      this.capped = all.length > MAX_LAYERS ? all.slice(0, MAX_LAYERS) : all
    }
    return this.ordered
  }

  /** drop removed layers whose fade-out has finished */
  prune(now: number): void {
    const all = this.order()
    let dropped = false
    for (let i = 0; i < all.length; i++) {
      const st = all[i]!
      if (st.removed && layerAlpha(st, now) <= 0.0005 && this.states.get(st.id) === st) {
        this.states.delete(st.id)
        dropped = true
      }
    }
    if (dropped) this.ordered = null
  }

  /**
   * states to draw, listed ones first (in list order), then fading-out ones; at most MAX_LAYERS. The array is
   * cached and reused until the states change: do not mutate it.
   */
  drawable(now: number): LayerState[] {
    this.prune(now)
    this.order()
    return this.capped!
  }

  /** uniforms for this frame (the returned object is reused) */
  pack(now: number, opts: { low?: boolean } = {}): LayerUniforms {
    if (!this.states.size) {
      this.uniforms.count = 0
      return this.uniforms
    }
    return packLayers(this.drawable(now), now, opts, this.uniforms)
  }

  /** strongest current intensity of a (not dead) light layer covering the frame point (0 when none) */
  lightAt(fx: number, fy: number, now: number): number {
    let best = 0
    for (const st of this.states.values()) {
      const l = st.layer
      if (l.kind !== 'light' || l.pattern === 'dead') continue
      const a = layerAlpha(st, now)
      if (a <= 0) continue
      const r = layerRect(l, Math.max(0, now - st.activatedAt))
      if (!insideArea(r, l.shape === 'ellipse', fx, fy)) continue
      const strength = finite(l.strength) ? Math.max(0, Math.min(2, l.strength)) : 1
      best = Math.max(best, a * patternIntensity(l.pattern, l.rate, now, st.seed) * strength)
    }
    return best
  }

  clear(): void {
    this.states.clear()
    this.ordered = null
  }
}
