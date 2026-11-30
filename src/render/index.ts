/**
 * Renderer module entry.
 *
 *   const renderer = createRenderer(bus, { hands: { hand_a: 'LXGWWenKai', ... } })
 *   await renderer.init(canvas, overlayRoot)
 *
 * - One WebGL2 canvas (DOM fallback when WebGL2 is unavailable or the context is lost for good). The 4:3
 *   frame is COVER-fitted while that crops at most MAX_CROP (fit.ts) of its height; wider screens (phones in
 *   landscape) keep that crop and show side gutters. screenToFrame / frameToScreen include the fit and the live
 *   parallax offset; screenToFrame is null in the gutters. The layout is published as CSS custom properties on
 *   <html> (--frame-left / --frame-right / --frame-width / --frame-crop-top / --frame-crop-bottom, data-gutter).
 * - `hands` maps a TextOverlay `hand` id to its CSS font-family (= the font name in game.json hands).
 * - The renderer listens on the bus for `input:drag` (moves the flashlight beam, screen px) and
 *   `ui:settings` (quality). It never turns the flashlight on or off by itself: call setFlashlight.
 *
 * Behaviour notes for callers:
 * - showView / turn / transition / move / playClip(base) / setCctv are serialized: each starts after the
 *   previous one finished. effect, flashImage and playClip(overlay) run concurrently.
 * - showView with the same view id and the same picture (still, loop, overlay, darkness, light-only)
 *   only updates text; a changed picture cross-dissolves with the given style ('cut' by default).
 * - playClip(layer 'base') keeps the clip's last frame on screen until the next showView / turn / move /
 *   transition (call showView(view, 'fade') to return to the still). Text and hints hide meanwhile.
 * - transition never shows a black frame: the current picture stays until the clip's first frame is
 *   decoded; onStart(t0) gets the performance.now() time at which clip time 0 was on screen.
 *   If the clip can't start within 1.5 s (or errors) it falls back to move(to, 'walk').
 * - effect('fadeOut') holds black until effect('fadeIn') or a showView / move with style 'black'.
 * - Turn targets are not known to the renderer: preload their stills (renderer.preload) with the exits.
 * - All promises resolve (never reject); missing files are logged once and degrade (neutral dark
 *   texture, skipped clip, walk fallback).
 *
 * Engine additions (docs/ENGINE_ADDITIONS.md P1–P6):
 * - showView(view, 'fade', { fadeMs }) sets the dissolve length (default 450 ms; 0 = cut). A same-picture update
 *   (only text, layers or interactive data changed) applies in place, without a dissolve.
 * - ResolvedView.layers: procedural light / snow / steam / dust / frost layers (src/render/layers.ts), at most 8;
 *   in/out ramps, light patterns, `to`/`dur` glides. A new picture of the same view inherits the running layer
 *   states. Not drawn on clip scenes or in CCTV; the DOM fallback ignores them. isLit is also true inside an
 *   active light layer brighter than 0.5.
 * - TextOverlay `reveal` (write-on once per view and overlay id), `bg`, `effect` (r7-fx-* classes; 'glow' text
 *   skips the dark mask). DarkSpec.glow keeps bright saturated sources coloured in the dark grade, also through
 *   transition clips (ramped between the views like `level`).
 * - setCctv: `timeAlt` / `altEvery` alternate two ticking stamps; `noSignal` holds heavy static and a fixed label;
 *   `split` draws a 4-way monitor (cctvSplit is true on WebGL2; at most 2 animated overlays; one label per
 *   quadrant; a null entry is a black quadrant). playClip while CCTV is on plays on the monitor as an overlay.
 * - transition uses clip.endFade (s) for the final crossfade (default 0.13); move(to, 'walk', { focus }) zooms
 *   toward a frame point.
 */
import type { EventBus, Renderer } from '../core/contracts'
import { Director } from './director'
import { DomBackend } from './dom'
import { GLBackend } from './webgl'

export interface RendererOptions {
  /** hand id → CSS font family */
  hands?: Record<string, string>
  /** keeps the drawing buffer and samples presented frames (tests only) */
  testMode?: boolean
  /** force the DOM fallback (also `?render=dom` in the URL) */
  forceDom?: boolean
}

export interface RendererDebug {
  debug(): ReturnType<Director['debug']>
  dispose(): void
}

export function createRenderer(bus: EventBus, opts: RendererOptions = {}): Renderer {
  return createRendererWithDebug(bus, opts)
}

/** same as createRenderer, typed with the test/dev extras */
export function createRendererWithDebug(bus: EventBus, opts: RendererOptions = {}): Renderer & RendererDebug {
  const testMode = !!opts.testMode || (typeof location !== 'undefined' && /[?&]rendertest\b/.test(location.search))
  return new Director(bus, {
    hands: { ...(opts.hands ?? {}) },
    testMode,
    preferDom: !!opts.forceDom,
    createBackend: kind => (kind === 'webgl2' ? new GLBackend() : new DomBackend()),
  })
}

export type { Director }
