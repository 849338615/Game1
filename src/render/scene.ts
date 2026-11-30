/**
 * Backend-agnostic scene model. A Scene is one drawable "view state": a still (or a full-frame video for clips),
 * its depth map, darkness, light-only edits, a masked loop and an overlay clip. Backends turn a Scene plus the
 * per-frame FrameState into pixels.
 */
import type { DarkSpec, Rect, TextOverlay } from '../content/schema'
import type { ResolvedClipRef, ResolvedLayer, ResolvedView } from '../core/contracts'
import type { Fit, ParallaxMap } from './fit'
import type { Beam } from './flashlight'
import type { FxUniforms } from './effects'
import type { ImageCache, ImageHandle } from './images'
import { LayerSet } from './layers'
import type { QualityLevel } from './quality'
import type { VideoEntry, VideoPool } from './video'
import { OVERSCAN_ZOOM } from './parallax'

export const MAX_LIGHT_ONLY = 4

export interface SceneSpec {
  /** view id (or a synthetic key for clips) */
  key: string
  still?: string
  depth?: string
  dark: DarkSpec
  lightOnly: string[]
  parallax: number
  loop?: ResolvedClipRef
  overlay?: ResolvedClipRef
  /** procedural layers (not part of the signature: a layer-only change updates in place) */
  layers?: ResolvedLayer[]
}

export function specFromView(v: ResolvedView): SceneSpec {
  return {
    key: v.id,
    still: v.still,
    depth: v.depth,
    dark: v.dark ?? { mode: 'none' },
    lightOnly: (v.lightOnly ?? []).slice(0, MAX_LIGHT_ONLY),
    parallax: Number.isFinite(v.parallax) ? v.parallax : 1,
    loop: v.loop,
    overlay: v.overlay,
    layers: Array.isArray(v.layers) ? v.layers : undefined,
  }
}

/**
 * CCTV feeds show the camera's lit image (no darkness, no flashlight, no parallax, no layers).
 * `allowOverlay` false drops the animated overlay (split monitors play at most two).
 */
export function specForCctv(v: ResolvedView, overlay?: ResolvedClipRef, allowOverlay = true): SceneSpec {
  return {
    key: 'cctv:' + v.id,
    still: v.still,
    dark: { mode: 'none' },
    lightOnly: [],
    parallax: 0,
    loop: v.loop,
    overlay: allowOverlay ? overlay ?? v.overlay : undefined,
  }
}

export function specSignature(s: SceneSpec): string {
  return JSON.stringify([s.still, s.depth, s.dark, s.lightOnly, s.loop?.file, s.loop?.region, s.overlay?.file, s.overlay?.region, s.parallax])
}

/** darkness for clip scenes: interpolated between the views on either side */
export interface DarkRamp {
  fromMix: number
  toMix: number
  fromLevel: number
  toLevel: number
  /** DarkSpec.glow on either side (0 when unset) */
  fromGlow: number
  toGlow: number
}

/** DarkSpec.glow clamped to 0..1 (0 when unset) */
export function glowOf(spec: DarkSpec | undefined): number {
  const g = spec?.glow
  return typeof g === 'number' && Number.isFinite(g) ? Math.max(0, Math.min(1, g)) : 0
}

export function darkOf(spec: DarkSpec | undefined): { mix: number; level: number; glow: number } {
  if (!spec || spec.mode === 'none') return { mix: 0, level: 0.9, glow: 0 }
  return { mix: 1, level: Number.isFinite(spec.level) ? (spec.level as number) : 0.9, glow: glowOf(spec) }
}

/** darkness of a clip scene at progress t (0..1) through the clip: mix, level and glow ramp between the views */
export function rampDarkness(r: DarkRamp | null, t: number): { mode: 0 | 1; level: number; mix: number; glow: number } {
  if (!r) return { mode: 0, level: 0.9, mix: 0, glow: 0 }
  const k = Math.min(1, Math.max(0, t))
  const mix = r.fromMix + (r.toMix - r.fromMix) * k
  const level = r.fromLevel + (r.toLevel - r.fromLevel) * k
  const glow = r.fromGlow + (r.toGlow - r.fromGlow) * k
  return mix <= 0.001 ? { mode: 0, level, mix: 0, glow } : { mode: 1, level, mix, glow }
}

let sceneIds = 1
const NO_TEXT: readonly TextOverlay[] = Object.freeze([])

export class Scene {
  readonly id = sceneIds++
  readonly sig: string
  view: ResolvedView | null
  still: ImageHandle<unknown> | null = null
  depth: ImageHandle<unknown> | null = null
  darkImg: ImageHandle<unknown> | null = null
  amb: ImageHandle<unknown> | null = null
  lo: ImageHandle<unknown>[] = []
  /** full-frame video base (transition / interaction clips) */
  baseVideo: VideoEntry | null = null
  baseRamp: DarkRamp | null = null
  /** 0..1 progress through the base clip (drives the dark ramp) */
  baseProgress = 0
  loop: VideoEntry | null = null
  loopAlpha = 0
  overlay: VideoEntry | null = null
  overlayRegion: Rect | undefined
  overlayAlpha = 0
  /** temporary overlay from playClip(layer 'overlay') */
  overlayOverride: { entry: VideoEntry; region?: Rect; fade: number; dark?: boolean } | null = null
  /** procedural layers (light, snow, steam, dust, frost) */
  readonly layers = new LayerSet()
  /** heavy static over this scene (a dead channel in a split CCTV monitor), 0..1 */
  noise = 0
  ready: Promise<void> = Promise.resolve()
  disposed = false
  /** reveal progress 0..1 of a write-on overlay (set by the Director for view scenes; null = all written) */
  textReveal: ((t: TextOverlay) => number) | null = null
  private store: ImageCache<unknown> | null = null

  constructor(readonly spec: SceneSpec, view: ResolvedView | null, private pool: VideoPool) {
    this.sig = specSignature(spec)
    this.view = view
  }

  /** acquire images from a store (again after a backend swap / context restore) */
  bind(store: ImageCache<unknown>): void {
    this.unbindImages()
    this.store = store
    const s = this.spec
    this.still = s.still ? store.acquire(s.still, 'rgba') : null
    this.depth = s.depth ? store.acquire(s.depth, 'map') : null
    this.darkImg = s.dark.mode === 'image' && s.dark.image ? store.acquire(s.dark.image, 'rgba') : null
    this.amb = s.dark.mode !== 'none' && s.dark.ambientMask ? store.acquire(s.dark.ambientMask, 'map') : null
    this.lo = s.lightOnly.map(p => store.acquire(p, 'rgba'))
    const all = [this.still, this.depth, this.darkImg, this.amb, ...this.lo].filter(Boolean) as ImageHandle<unknown>[]
    this.ready = Promise.all(all.map(h => h.ready)).then(() => undefined)
  }

  /** acquire loop/overlay videos (loop pre-seeked to frame 0, paused) */
  bindVideos(): void {
    if (this.spec.loop && !this.loop) {
      this.loop = this.pool.acquire(this.spec.loop.file, { loop: true })
      // pre-seek to frame 0 unless another scene is already showing this loop
      if (this.loop && !this.loop.wantPlay) this.pool.rewind(this.loop)
    }
    if (this.spec.overlay && !this.overlay) {
      this.overlay = this.pool.acquire(this.spec.overlay.file, { loop: true })
      this.overlayRegion = this.spec.overlay.region
      if (this.overlay && !this.overlay.wantPlay) this.pool.rewind(this.overlay)
    }
  }

  videos(): VideoEntry[] {
    const v: VideoEntry[] = []
    if (this.baseVideo) v.push(this.baseVideo)
    if (this.loop) v.push(this.loop)
    if (this.overlayOverride) v.push(this.overlayOverride.entry)
    else if (this.overlay) v.push(this.overlay)
    return v
  }

  /** the overlay actually drawn: a playClip override wins over the view's own overlay */
  activeOverlay(): { entry: VideoEntry; region?: Rect; alpha: number; dark?: boolean } | null {
    const o = this.overlayOverride
    if (o) return { entry: o.entry, region: o.region, alpha: this.overlayAlpha * o.fade, ...(o.dark ? { dark: true } : {}) }
    if (this.overlay) return { entry: this.overlay, region: this.overlayRegion, alpha: this.overlayAlpha, ...(this.spec.overlay?.dark ? { dark: true } : {}) }
    return null
  }

  /** the in-scene text this picture paints: a view's overlays; none on clips and CCTV feeds */
  texts(): readonly TextOverlay[] {
    if (this.baseVideo || !this.view || this.spec.key.startsWith('cctv:')) return NO_TEXT
    return Array.isArray(this.view.text) ? this.view.text : NO_TEXT
  }

  /** CPU parallax mapping matching the shader */
  parallaxMap(px: number, py: number): ParallaxMap {
    const mul = this.spec.parallax
    const useDepth = !this.baseVideo && !!this.depth && !this.depth.failed && !!this.depth.grid
    return { zoom: OVERSCAN_ZOOM, ox: px * mul, oy: py * mul, depth: useDepth ? this.depth!.grid : null, global: !useDepth }
  }

  /** current darkness (clips ramp between the views on either side); glow = DarkSpec.glow */
  darkness(): { mode: 0 | 1 | 2; level: number; mix: number; glow: number } {
    if (this.baseVideo) return rampDarkness(this.baseRamp, this.baseProgress)
    const d = this.spec.dark
    if (d.mode === 'none') return { mode: 0, level: 0.9, mix: 0, glow: 0 }
    const level = Number.isFinite(d.level) ? (d.level as number) : 0.9
    const glow = glowOf(d)
    if (d.mode === 'image' && this.darkImg && !this.darkImg.failed && this.darkImg.value != null) return { mode: 2, level, mix: 1, glow }
    return { mode: 1, level, mix: 1, glow }
  }

  private unbindImages(): void {
    if (!this.store) return
    for (const h of [this.still, this.depth, this.darkImg, this.amb, ...this.lo]) this.store.unpin(h)
    this.still = this.depth = this.darkImg = this.amb = null
    this.lo = []
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.unbindImages()
    this.store = null
    this.pool.unpin(this.baseVideo)
    this.pool.unpin(this.loop)
    this.pool.unpin(this.overlay)
    if (this.overlayOverride) this.pool.unpin(this.overlayOverride.entry)
    this.baseVideo = this.loop = this.overlay = null
    this.overlayOverride = null
  }
}

/**
 * Where a region video goes: feathered rect (extended past frame edges it touches) and the sampling map.
 * A region video is normally cropped to its region; a full-frame (4:3) video with a non-4:3 region is
 * sampled in frame coordinates instead.
 */
export interface RegionMapping {
  rect: [number, number, number, number]
  map: [number, number, number, number]
  feather: [number, number]
  full: boolean
}

export function regionMapping(region: Rect | undefined, vw: number, vh: number): RegionMapping {
  let [x0, y0, x1, y1] = region ?? [0, 0, 1, 1]
  if (x1 < x0) [x0, x1] = [x1, x0]
  if (y1 < y0) [y0, y1] = [y1, y0]
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1)
  const w = Math.max(1e-4, x1 - x0)
  const h = Math.max(1e-4, y1 - y0)
  const regionAspect = (w * 4) / (h * 3)
  const videoAspect = vw > 0 && vh > 0 ? vw / vh : 0
  const nearlyFull = w > 0.985 && h > 0.985
  const full = nearlyFull || (videoAspect > 0 && Math.abs(videoAspect - 4 / 3) < 0.03 && Math.abs(regionAspect - 4 / 3) > 0.06)
  const fx = Math.max(0.002, Math.min(0.035, w * 0.2))
  const fy = Math.max(0.002, Math.min(0.035 * (4 / 3), h * 0.2))
  const e = 0.01
  const rect: [number, number, number, number] = [
    x0 <= 0.002 ? -fx - e : x0,
    y0 <= 0.002 ? -fy - e : y0,
    x1 >= 0.998 ? 1 + fx + e : x1,
    y1 >= 0.998 ? 1 + fy + e : y1,
  ]
  return { rect, map: full ? [0, 0, 1, 1] : [x0, y0, w, h], feather: [fx, fy], full }
}

export interface DisplayState {
  a: Scene | null
  b: Scene | null
  slide: boolean
  mix: number
  offA: [number, number]
  offB: [number, number]
  zoomA: number
  zoomB: number
  rollA: number
  rollB: number
  blur: [number, number]
  radial: number
  /** screen uv the radial (walk) blur centres on */
  radialC: [number, number]
  bright: number
}

export interface FrameState extends DisplayState {
  now: number
  /** seconds since renderer start */
  time: number
  frame: number
  fit: Fit
  /** global parallax offset (frame units); scenes multiply by their own strength */
  par: [number, number]
  beam: Beam
  fx: FxUniforms
  flash: { img: ImageHandle<unknown>; alpha: number } | null
  cctv: number
  cctvStatic: number
  /** split CCTV monitor: up to 4 feed scenes drawn into the quadrants instead of `a` (index = channel − 1) */
  split: (Scene | null)[] | null
  quality: QualityLevel
  post: { grain: number; vignette: number; chroma: number }
}

export interface Backend {
  readonly kind: 'webgl2' | 'dom'
  readonly images: ImageCache<unknown>
  /** throws if the backend can't run here; `hands` = hand id → font family (in-scene text drawn by the backend) */
  init(canvas: HTMLCanvasElement, layer: HTMLElement, pool: VideoPool, opts: { testMode: boolean; hands?: Record<string, string> }): void
  /** true when the backend draws in-scene text itself (WebGL); false = the Director's DOM text layer draws it */
  readonly drawsText?: boolean
  resize(cssW: number, cssH: number, dpr: number, qualityScale: number): void
  draw(f: FrameState): void
  /** a frame of this video has reached the screen-side texture */
  videoReady(e: VideoEntry): boolean
  /** media time of the frame currently shown for this video */
  videoMediaTime(e: VideoEntry): number
  /** called when a scene is disposed (free per-scene resources) */
  forget(scene: Scene): void
  /** GL context lost → restored / gone (Director swaps to DOM when gone) */
  onLost?: (lost: boolean) => void
  /** test hook: RGB average and max channel of the presented frame (null if unsupported) */
  probe?(): { mean: number; max: number } | null
  dispose(): void
}
