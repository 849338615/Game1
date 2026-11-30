/**
 * Screen-shape helpers for phones in landscape: the short-screen breakpoint, the HUD's use of the renderer's side
 * gutters, and the document reader's phone reading sizes. Pure functions (tested in tests/ui/screen.test.ts).
 *
 * The renderer publishes its layout on <html>: --frame-left / --frame-right (gutter widths, px), --frame-width and
 * dataset.gutter = 'wide' (each gutter ≥ 64 px) | 'narrow' | absent. The UI reads them; it never draws the gutters.
 */

/** viewports this short (CSS px) are phones in landscape: the UI switches to its compact sizes (the CSS uses the same) */
export const SHORT_MAX_H = 500

export function isShortScreen(h: number): boolean {
  return Number.isFinite(h) && h > 0 && h <= SHORT_MAX_H
}

/** a HUD button needs this much free gutter (px between the safe-area inset and the picture): a full tap target */
export const GUTTER_MIN = 44
/** largest HUD button in a gutter */
export const GUTTER_BTN_MAX = 52

export interface GutterInput {
  /** <html data-gutter>: 'wide' | 'narrow' | absent */
  gutter?: string | null
  frameLeft: number
  frameRight: number
  /** safe-area insets (px) */
  sal: number
  sar: number
}

export interface GutterLayout {
  /** the left gutter holds the clock and the close-up back button */
  left: boolean
  /** the right gutter holds the menu, torch and phone buttons */
  right: boolean
  /** free width of each gutter inside the safe area (px, 0 when unused) */
  leftW: number
  rightW: number
}

const px = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)

/**
 * Which side gutters the HUD moves into. Only when the renderer says the gutters are wide, and per side only when
 * the gutter still holds a 44 px button once the safe area (a notch, a camera cut-out) is taken off.
 */
export function gutterLayout(i: GutterInput): GutterLayout {
  const none: GutterLayout = { left: false, right: false, leftW: 0, rightW: 0 }
  if (!i || i.gutter !== 'wide') return none
  const lw = Math.floor(px(i.frameLeft) - px(i.sal))
  const rw = Math.floor(px(i.frameRight) - px(i.sar))
  const left = lw >= GUTTER_MIN
  const right = rw >= GUTTER_MIN
  return { left, right, leftW: left ? lw : 0, rightW: right ? rw : 0 }
}

/** a CSS length in px from a computed custom property ('12px', '12', ''); 0 when absent or not a number */
export function cssPx(v: string | null | undefined): number {
  if (typeof v !== 'string') return 0
  const n = parseFloat(v.trim())
  return Number.isFinite(n) ? n : 0
}

// ================================================================ document reader on a phone

export interface ReadingInput {
  /** the reader's stage (px) */
  stageW: number
  stageH: number
  /** paper width / height */
  aspect: number
  /** largest width for this paper */
  maxW: number
  /** the paper's base font size in hundredths of its width (BASE_FS in DocReader) */
  baseFs: number
  /** the smallest block size multiplier on the document (DocBlock.size, 1 = base) */
  minSize: number
  /** clear space around the paper inside the stage (px, each side) */
  pad?: number
}

export interface ReadingLayout {
  /** the whole page on screen (the reader's iPad fit) */
  page: { w: number; h: number }
  /** the reading size: the text legible at 1x (may be taller, and slightly wider, than the stage: it scrolls) */
  read: { w: number; h: number }
  /** the paper width at which the smallest line reaches MIN_TEXT_PX and the base text BODY_TEXT_PX */
  legibleW: number
}

/** reading-size targets (CSS px) */
export const BODY_TEXT_PX = 13
export const MIN_TEXT_PX = 11
/** the reading size may run this much wider than the stage (a short horizontal pan) to make the smallest line legible */
export const READ_OVER = 1.3
/** ... but when that is at most this much wider, the sheet is fitted to the width instead */
export const READ_SNAP = 1.06
/** the reading size aims this much above the legible minimum (when the screen is wide enough), not the full width:
 * comfortable type with less scrolling on the larger phones */
export const READ_COMFORT = 1.15

/**
 * The document reader's two sizes on a phone. `page` fits the whole sheet (as on the iPad); when that leaves the
 * text too small, `read` is the size that makes it comfortably legible (READ_COMFORT above the legible minimum), at
 * most the stage's width; a sheet whose smallest hand needs more runs up to 1.3x wider than the stage. The player
 * scrolls. When the whole page is already legible both are the same.
 */
export function readingLayout(i: ReadingInput): ReadingLayout {
  const pad = Number.isFinite(i.pad) ? Math.max(0, i.pad as number) : 10
  const aspect = i.aspect > 0 && Number.isFinite(i.aspect) ? i.aspect : 1
  const maxW = i.maxW > 0 && Number.isFinite(i.maxW) ? i.maxW : Infinity
  const availW = Math.max(1, (Number.isFinite(i.stageW) ? i.stageW : 1) - pad * 2)
  const availH = Math.max(1, (Number.isFinite(i.stageH) ? i.stageH : 1) - pad * 2)
  // the whole page
  let pw = Math.min(availW, maxW)
  let ph = pw / aspect
  if (ph > availH) { ph = availH; pw = ph * aspect }
  const page = { w: Math.floor(pw), h: Math.floor(ph) }
  const fs = Math.max(0.1, Number.isFinite(i.baseFs) ? i.baseFs : 3.4) / 100
  const minSize = Math.max(0.3, Math.min(1, Number.isFinite(i.minSize) && i.minSize > 0 ? i.minSize : 1))
  const legibleW = Math.ceil(Math.max(BODY_TEXT_PX / fs, MIN_TEXT_PX / (fs * minSize)))
  if (page.w >= legibleW) return { page, read: page, legibleW }
  const fitW = Math.min(availW, maxW)
  const comfy = legibleW * READ_COMFORT
  let w: number
  if (comfy <= fitW) w = Math.max(comfy, page.w)
  // a sheet only a hair wider than the screen is fitted to it: a few px of sideways panning would cost the page swipe
  else if (legibleW <= fitW * READ_SNAP) w = fitW
  else w = Math.min(legibleW, fitW * READ_OVER)
  w = Math.floor(w)
  return { page, read: { w, h: Math.floor(w / aspect) }, legibleW }
}

/** the reader's zoom range as paper widths: from the whole page to 2.5x the reading size */
export function zoomRange(l: ReadingLayout): { min: number; max: number } {
  return { min: Math.min(l.page.w, l.read.w), max: Math.max(l.read.w * 2.5, l.page.w) }
}

export function clampZoomW(w: number, l: ReadingLayout): number {
  const r = zoomRange(l)
  return Math.round(Math.max(r.min, Math.min(r.max, Number.isFinite(w) ? w : l.read.w)))
}
