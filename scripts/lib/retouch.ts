/**
 * Local clean-up of generated stills and clips at build time (no generation). Ops, applied in order:
 *
 *   clothFill  erase the pale painted strokes of AI pseudo-characters on red cloth while keeping the cloth, its torn
 *              edges and the wall behind the tears:
 *                red    = cloth pixels (clearly red: R − max(G, B) > 8 and max(G, B) < 0.56 R)
 *                stroke = non-red pixels inside the polygon that a morphological closing of the red mask covers (gaps
 *                         narrower than 2 × `close`), or warm (R > B) non-red pixels inside a wider closing (`envelope`);
 *                         the bluish wall seen through real tears stays
 *                fill   = normalized convolution of the red pixels (local cloth colour and shading) plus a little grain,
 *                         blended over the stroke pixels through a 1-px soft mask
 *   strokeFill erase thin pale strokes (a hanging cable): pixels inside the polygon whose luminance exceeds the median
 *              of a `window` neighbourhood by `thresh`, grown by `grow`, replaced by a normalized convolution of the
 *              other pixels (`sigma`) plus grain
 *   pasteFrom  copy another raw of the same framing (`src`) inside a polygon feathered inwards; with `match`, each
 *              channel of the source is first fitted (gain and offset, trimmed least squares) to this image, inside the
 *              polygon (`true`: the part to remove is thin) or on a 24-px ring around it (`'ring'`: the part to remove
 *              fills the polygon), so a lit edit can patch a relit or dark one; with `offset`, the source is read that far
 *              away (a clone of the same image's own floor, one tile along)
 *   blurMix    blur inside a polygon feathered inwards and mix the result toward `src` (default: this image) by `mix`
 *   warpX      a horizontal piecewise-linear warp above a seam row (frame fractions): output column x shows source
 *              column interp(x, xTo → xFrom) for rows above `y0`, blending to no warp by `y1`; a geometry fix that keeps
 *              every pixel generated (bed 5's curtain in V_302_RIGHT drawn at half a bunk's width)
 *   relightFrom replace the whole image by another raw of the same framing (`src`) relit to this one: per channel, in
 *              linear light, src × blur(this) / blur(src) with a Gaussian of `sigma`, so a separately generated dark
 *              edit keeps its light (lamp pools, dark silhouettes) but takes the lit still's objects
 *
 * COMPOSITE_BASE lists built stills that have no raw of their own: they are built from another raw plus their RETOUCH
 * ops (two disjoint patch edits shown together, D-COMBO).
 *
 * Polygons are frame fractions of the built 4:3 still (after the centre cover crop); radii are pixels at 2048 width
 * of the full frame. The raw is edited in memory before it is resized, so the files in assets/src stay untouched.
 * Clips (VIDEO_RETOUCH) are cleaned frame by frame after they are built; their polygons can be keyframed to follow a
 * camera move, and an op is skipped on frames outside its keys.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import sharp from 'sharp'
import { VIDEO_H, VIDEO_W, regionSize, x264Args } from './ffmpeg'
import { ROOT } from './paths'
import { probeVideo } from './proc'

/** Bump when the ops' code changes, so the build re-signs every retouched asset. */
export const RETOUCH_VERSION = 3

export type Poly = [number, number][]

export interface ClothFill {
  op: 'clothFill'
  /** polygon in frame fractions of the built still */
  poly: Poly
  /** closing radius for strokes of any tint (px at 2048 width) */
  close: number
  /** closing radius of the cloth envelope inside which warm-tinted pale pixels count as strokes (px at 2048) */
  envelope: number
  /** blur sigma of the cloth-colour fill (px at 2048) */
  sigma: number
  /** greyscale footage (CCTV): cloth is every pixel darker than this luminance (0..255) instead of the red test, and
   *  only the closing rule marks strokes (without a tint, a stroke and the pale wall in a tear look the same) */
  darkBelow?: number
}

export interface StrokeFill {
  op: 'strokeFill'
  poly: Poly
  /** median window (px at 2048): strokes must be clearly narrower than half of it */
  window: number
  /** luminance excess over the local median that marks a stroke pixel (0..255) */
  thresh: number
  /** growth of the stroke mask over its soft edge and shadow (px at 2048) */
  grow: number
  /** blur sigma of the fill (px at 2048) */
  sigma: number
  /** grain amplitude of the fill (0..255, default 4) */
  grain?: number
  /** 'x': fill along rows only (a horizontal board keeps its vertical shading) */
  axis?: 'x'
  /** sample only pixels within this RGB distance of their row's median inside the polygon (keeps a curtain edge out) */
  similar?: number
}

export interface PasteFrom {
  op: 'pasteFrom'
  /** raw still of the same framing, relative to the repo root (e.g. assets/src/assets/img/v_wr_mirror.png) */
  src: string
  poly: Poly
  /** inward feather (px at 2048) */
  feather: number
  /** first fit each channel of the source to this image (gain and offset, trimmed least squares): `true` over the
   *  polygon (whatever differs, such as a thin cable being removed, falls in the trimmed 30 %), `'ring'` over a 24-px
   *  ring outside it (when the thing being removed fills the polygon); absent = straight copy */
  match?: boolean | 'ring'
  /** read the source shifted by this much (frame fractions): pixel p takes the source's p + offset */
  offset?: [number, number]
}

export interface BlurMix {
  op: 'blurMix'
  poly: Poly
  /** inward feather (px at 2048) */
  feather: number
  /** blur sigma (px at 2048) */
  sigma: number
  /** 0..1: 0 keeps the blurred image, 1 shows `src` (or the unblurred image) */
  mix: number
  src?: string
}

export interface RelightFrom {
  op: 'relightFrom'
  /** raw still of the same framing whose objects replace this image's, relative to the repo root */
  src: string
  /** documentation only: the op always works on the whole frame */
  poly: Poly
  /** blur sigma of the local light ratio (px at 2048) */
  sigma: number
}

export interface WarpX {
  op: 'warpX'
  /** knots, frame x fractions, increasing: output column xTo[i] shows source column xFrom[i] (linear between) */
  xTo: number[]
  xFrom: number[]
  /** rows above y0 (frame fraction) are warped fully, rows below y1 not at all, smoothstep between */
  y0: number
  y1: number
  /** clips: a raw still of the same framing that fills source columns outside the clip's region */
  fill?: string
  /** documentation only */
  poly: Poly
}

export type Retouch = ClothFill | StrokeFill | PasteFrom | BlurMix | RelightFrom | WarpX

/**
 * A keyframe: frame index; one polygon (`poly`, interpolated to the next key when both have the same vertex count) or
 * several (`polys`, used on that frame only; an empty list skips the op); zoom relative to the still (scales the
 * px@2048 radii; default 1).
 */
export interface Key { f: number; poly?: Poly; polys?: Poly[]; scale?: number }

/** A clip op: a still op whose polygon may follow keyframes. */
export type VideoOp = Retouch & { keys?: Key[] }

export interface VideoRetouch {
  /** the clip's region in frame fractions when it is a region crop (default: the full frame) */
  region?: [number, number, number, number]
  ops: VideoOp[]
}

/** The var_4f_west banner: fake glyphs (生藏仑…欧产…) where WORLD wants a torn 苦战一百天 strip; it is left blank. */
const BANNER_4F: Retouch = {
  op: 'clothFill', close: 9.5, envelope: 22, sigma: 9,
  poly: [[0.725, 0.16], [0.80, 0.105], [0.85, 0.025], [0.868, 0.0], [1.0, 0.0], [1.0, 0.09], [0.92, 0.135], [0.80, 0.24], [0.725, 0.30]],
}

/**
 * The same torn banner on the 4F CCTV feed (greyscale infrared), top right: the near piece is mid-grey cloth with white
 * glyphs, the far pieces are dark cloth with grey glyphs, so each gets its own cloth threshold and a tight polygon (the
 * shadowed wall around them is as dark as the far glyphs).
 */
const BANNER_4F_FEED: Retouch[] = [
  { op: 'clothFill', close: 20, envelope: 22, sigma: 9, darkBelow: 100,
    poly: [[0.744, 0.166], [0.808, 0.098], [0.822, 0.098], [0.822, 0.212], [0.744, 0.288]] },
  { op: 'clothFill', close: 20, envelope: 22, sigma: 9, darkBelow: 60,
    poly: [[0.812, 0.11], [0.85, 0.0], [1.0, 0.0], [1.0, 0.11], [0.94, 0.115], [0.905, 0.15], [0.895, 0.19], [0.84, 0.215], [0.812, 0.215]] },
]

/**
 * 302: the phone-charger cable hanging from bed 4's rail in a closed loop (it reads as a noose). Below the rail it hangs
 * in front of the dark bed end (door family) or the shelf compartments (right family). The strands on the bedding stay,
 * so the cable reads as lying on the bed.
 */
/** door family: the strands across the bed's side board, right of the curtain's edge */
const CABLE_DOOR_BOARD: Retouch = {
  op: 'strokeFill', window: 21, thresh: 24, grow: 2, sigma: 8, axis: 'x', similar: 30,
  poly: [[0.2225, 0.4305], [0.266, 0.4305], [0.266, 0.4458], [0.2225, 0.4458]],
}
/** door family: the loop below the board, in front of the dark bed end; the polygon skirts the curtain's corner */
const CABLE_DOOR_LOOP: Retouch = {
  op: 'strokeFill', window: 21, thresh: 22, grow: 2.5, sigma: 5, similar: 45,
  poly: [[0.2205, 0.4445], [0.266, 0.4445], [0.266, 0.523], [0.2112, 0.523], [0.2112, 0.4508], [0.2135, 0.4497], [0.2168, 0.448],
    [0.2198, 0.446]],
}
const CABLE_DOOR = [CABLE_DOOR_BOARD, CABLE_DOOR_LOOP]
/** right family: the strands across the bed's side board, the dark gap and the shelf's top edge */
const CABLE_RIGHT_RAIL: Retouch = {
  op: 'strokeFill', window: 21, thresh: 20, grow: 2, sigma: 8, axis: 'x', similar: 30,
  poly: [[0.727, 0.4438], [0.824, 0.4438], [0.824, 0.4775], [0.727, 0.4775]],
}
/** right family: the loop in front of the compartments, from the bed-4-curtain edit (identical there, no cable) */
const CABLE_RIGHT_SHELF = (match: boolean): Retouch => ({
  op: 'pasteFrom', src: 'assets/src/assets/img/var_302_right_bed4shut.png', feather: 5, ...(match ? { match } : {}),
  poly: [[0.722, 0.4735], [0.828, 0.4735], [0.828, 0.566], [0.722, 0.566]],
})
const CABLE_RIGHT = [CABLE_RIGHT_RAIL, CABLE_RIGHT_SHELF(false)]
const CABLE_RIGHT_RELIT = [CABLE_RIGHT_RAIL, CABLE_RIGHT_SHELF(true)]

/**
 * Bed 6's mosquito net, pasted from var_302_right_net into the edits whose net exists only in L_BED6_NET_PP, so the
 * bed is not bare while the loop is still fading in after a turn (the three stills are identical outside the net).
 */
const BED6_NET: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/var_302_right_net.png', feather: 10,
  poly: [[0.06, 0.06], [0.54, 0.06], [0.54, 0.5421], [0.06, 0.5421]],
}

/**
 * 水房 mirror, VAR_WR_MIRROR_TWO: the full-length pale figure becomes a frosted head-and-shoulders smudge (许静 is never
 * fully shown; DESIGN §13.1 "posture and frost only"). The head is blurred and mostly faded toward the empty mirror;
 * below the shoulders (and the crack and soap dish around the feet) the empty mirror is pasted back.
 */
const MIRROR_HEAD: Retouch = {
  op: 'blurMix', src: 'assets/src/assets/img/v_wr_mirror.png', sigma: 14, mix: 0.5, feather: 10,
  poly: [[0.533, 0.405], [0.603, 0.405], [0.603, 0.49], [0.533, 0.49]],
}
const MIRROR_BODY: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/v_wr_mirror.png', feather: 26,
  poly: [[0.505, 0.452], [0.625, 0.452], [0.662, 0.53], [0.662, 0.676], [0.498, 0.676], [0.498, 0.452]],
}

/**
 * 302 door, erasure ≥ 1 with the sixth pair: 周宁's pink pair (x 0.608–0.660, y 0.899–0.943 in every slipper edit) is
 * replaced by the bare floor of var_302_door_nopink. The floor there is the same in all three edits.
 */
const PINK_GONE: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/var_302_door_nopink.png', feather: 6, match: 'ring',
  poly: [[0.6, 0.885], [0.668, 0.885], [0.668, 0.955], [0.6, 0.955]],
}
/** the same on the turned row (var_302_door_slip6): the black pair ends where the pink one starts (x 0.608), so the
 *  patch starts there with a short feather; that edit's floor is a different render, so the patch's other three edges
 *  are softened */
const PINK_GONE_TURNED: Retouch[] = [
  { op: 'pasteFrom', src: 'assets/src/assets/img/var_302_door_slip6.png', feather: 3, offset: [0.0633, 0.0181],
    poly: [[0.6075, 0.889], [0.6665, 0.889], [0.6665, 0.95], [0.6075, 0.95]] },
]
/** 302 bed-4 side, 03:00: the wet prints on the floor (y 0.84–1.0, x < 0.76), pasted into the bottle and net-down edits */
const PRINTS_FLOOR: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/var_302_right_prints.png', feather: 10,
  poly: [[0.0, 0.83], [0.78, 0.83], [0.78, 1.0], [0.0, 1.0]],
}
/**
 * 302 bed-4 side with the hot-water bottle under bed 6's net: the same red bottle still stands on desk 4 in those
 * edits (it cannot be in two places). The green wall and desk edge behind it are pasted from the ending-2a edit, whose
 * desk 4 is empty in the same framing; `ring` fits that edit's colour to each image around the patch.
 */
const DESK4_BOTTLE_GONE: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/var_302_right_end2a.png', feather: 10, match: 'ring',
  poly: [[0.706, 0.575], [0.762, 0.575], [0.762, 0.684], [0.706, 0.684]],
}
/**
 * The balcony's dark edit was generated separately and hangs other laundry than v_bal, L_BAL_CLOTHES and T_BAL_DOOR.
 * It is rebuilt from v_bal, relit to the dark edit's light (porch lamp pool, black silhouettes).
 */
const BAL_DARK: Retouch = {
  op: 'relightFrom', src: 'assets/src/assets/img/v_bal.png', sigma: 24,
  poly: [[0, 0], [1, 0], [1, 1], [0, 1]],
}

/**
 * V_302_RIGHT: the generated still drew bed 5's green curtain as a narrow booth (x 0.49–0.65, half a bunk) on a deck
 * that runs on from bed 6, while the desks below are equal. Above the deck rail the frame is re-spaced so each bunk
 * stands over its desk: bed 6 x 0.11–0.405 (was 0.11–0.49), bed 5 x 0.405–0.645 (was 0.49–0.645). The seam sits in
 * the deck rail (y 0.4555–0.4585), where the rail runs level across every column.
 */
const BED5_WIDE: WarpX = {
  op: 'warpX', xTo: [0, 0.11, 0.405, 0.645, 1], xFrom: [0, 0.11, 0.4907, 0.6457, 1], y0: 0.4555, y1: 0.4585,
  poly: [[0, 0], [1, 0], [1, 0.4585], [0, 0.4585]],
}
/**
 * Below the deck rail the frame is not re-spaced, so bed 6's net, which sags under the deck to x 0.49, would droop
 * under bed 5: right of a line following the sag's curve, the netless base still is pasted back.
 */
const NET_SAG: Retouch = {
  op: 'pasteFrom', src: 'assets/src/assets/img/v_302_right.png', feather: 12, match: 'ring',
  poly: [[0.403, 0.4585], [0.53, 0.4585], [0.53, 0.56], [0.335, 0.56], [0.35, 0.535], [0.375, 0.512], [0.395, 0.49], [0.402, 0.47]],
}
/** frame x after the BED5_WIDE warp (above the seam): for hotspot areas and layers authored on the old geometry */
export function bed5Wide(x: number): number {
  return interp(x, BED5_WIDE.xFrom, BED5_WIDE.xTo)
}

/** piecewise-linear interpolation through increasing knots xs → ys (clamped). Pure; unit-tested via bed5Wide. */
export function interp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]!) return ys[0]!
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]!) {
      const t = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]! || 1)
      return ys[i - 1]! + t * (ys[i]! - ys[i - 1]!)
    }
  }
  return ys[ys.length - 1]!
}

/** Composite stills (no raw of their own): web path → the raw they are built from; their RETOUCH ops add the rest. */
export const COMPOSITE_BASE: Record<string, string> = {
  'assets/img/var_302_door_slip6_nopink.webp': 'assets/src/assets/img/var_302_door_slipdoor.png',
  'assets/img/var_302_door_slipdoor_nopink.webp': 'assets/src/assets/img/var_302_door_slip6.png',
  'assets/img/var_302_right_bottle_prints.webp': 'assets/src/assets/img/var_302_right_bottle.png',
  'assets/img/var_302_right_netdown_prints.webp': 'assets/src/assets/img/var_302_right_netdown.png',
}

export function compositeBaseFor(webPath: string): string | undefined {
  return COMPOSITE_BASE[webPath.replace(/^\/+/, '')]
}

/** Web path (relative to public/) → clean-ups, applied in order. */
export const RETOUCH: Record<string, Retouch[]> = {
  'assets/img/var_4f_west.webp': [BANNER_4F],
  'assets/img/var_4f_west_torn.webp': [BANNER_4F],
  'assets/img/feed_4f.webp': BANNER_4F_FEED,
  'assets/img/feed_4f_empty.webp': BANNER_4F_FEED,
  'assets/img/drk_bal.webp': [BAL_DARK],
  'assets/img/v_302_door.webp': CABLE_DOOR,
  'assets/img/var_302_door_nopink.webp': CABLE_DOOR,
  'assets/img/var_302_door_slip6.webp': CABLE_DOOR,
  'assets/img/var_302_door_slipdoor.webp': CABLE_DOOR,
  'assets/img/var_302_door_slip6_nopink.webp': [...CABLE_DOOR, PINK_GONE],
  'assets/img/var_302_door_slipdoor_nopink.webp': [...CABLE_DOOR, ...PINK_GONE_TURNED],
  'assets/img/v_302_right.webp': [...CABLE_RIGHT, BED5_WIDE],
  'assets/img/var_302_right_net.webp': [...CABLE_RIGHT, NET_SAG, BED5_WIDE],
  'assets/img/var_302_right_netdown.webp': [...CABLE_RIGHT, BED5_WIDE],
  'assets/img/var_302_right_bottle.webp': [...CABLE_RIGHT, DESK4_BOTTLE_GONE, NET_SAG, BED5_WIDE],
  'assets/img/var_302_right_bottle_prints.webp': [PRINTS_FLOOR, ...CABLE_RIGHT, DESK4_BOTTLE_GONE, NET_SAG, BED5_WIDE],
  'assets/img/var_302_right_netdown_prints.webp': [PRINTS_FLOOR, ...CABLE_RIGHT, BED5_WIDE],
  'assets/img/var_302_right_prints.webp': [BED6_NET, ...CABLE_RIGHT, NET_SAG, BED5_WIDE],
  'assets/img/var_302_right_bed4shut.webp': [BED6_NET, NET_SAG, BED5_WIDE],
  'assets/img/var_302_right_end2a.webp': [BED5_WIDE],
  'assets/img/var_302_right_end2b.webp': [BED5_WIDE],
  'assets/depth/v_302_right.png': [BED5_WIDE],
  'assets/img/var_302_right_dawn.webp': [...CABLE_RIGHT_RELIT, BED5_WIDE],
  'assets/img/var_302_right_dawn_bottle.webp': [...CABLE_RIGHT_RELIT, DESK4_BOTTLE_GONE, BED5_WIDE],
  'assets/img/drk_302_right_sil.webp': [...CABLE_RIGHT_RELIT, NET_SAG, BED5_WIDE],
  'assets/img/var_wr_mirror_two.webp': [MIRROR_HEAD, MIRROR_BODY],
}

export function retouchFor(webPath: string): Retouch[] | undefined {
  return RETOUCH[webPath.replace(/^\/+/, '')]
}

/**
 * Clip web path → frame-by-frame clean-up. The 302 door clips start on V_302_DOOR and pan or dolly away, so the cable
 * polygon follows the camera (keys tracked on the built clips); S_WR_SHAPE gets the mirror ops of its still.
 */
const TRACKS = JSON.parse(readFileSync(join(import.meta.dirname, 'retouch-tracks.json'), 'utf8')) as Record<string, { board: Key[]; loop: Key[] }>
const doorClip = (id: string): VideoRetouch => ({
  ops: [{ ...CABLE_DOOR_BOARD, keys: TRACKS[id]!.board }, { ...CABLE_DOOR_LOOP, keys: TRACKS[id]!.loop }],
})
export const VIDEO_RETOUCH: Record<string, VideoRetouch> = {
  'assets/video/t_door_out.mp4': doorClip('t_door_out'),
  'assets/video/i_locker.mp4': doorClip('i_locker'),
  'assets/video/s_wr_shape.mp4': { region: [0.42, 0.25, 0.72, 0.6518], ops: [MIRROR_HEAD, MIRROR_BODY] },
  // bed 6's net loop and its silhouette sit on V_302_RIGHT: the same bunk re-spacing as the stills
  'assets/video/l_bed6_net.mp4': { region: [0.06, 0.06, 0.54, 0.5421], ops: [NET_SAG, { ...BED5_WIDE, fill: 'assets/src/assets/img/var_302_right_net.png' }] },
  'assets/video/s_net_sil.mp4': { region: [0.06, 0.06, 0.54, 0.5421], ops: [NET_SAG, { ...BED5_WIDE, fill: 'assets/src/assets/img/drk_302_right_sil.png' }] },
}

export function videoRetouchFor(webPath: string): VideoRetouch | undefined {
  return VIDEO_RETOUCH[webPath.replace(/^\/+/, '')]
}

/** Frame fraction of the built outW×outH still → raw pixel, for a centre cover crop of a rawW×rawH image. */
export function frameToRaw(rawW: number, rawH: number, outW: number, outH: number): (p: [number, number]) => [number, number] {
  const s = Math.max(outW / rawW, outH / rawH)
  const cx = (rawW * s - outW) / 2
  const cy = (rawH * s - outH) / 2
  return ([fx, fy]) => [(fx * outW + cx) / s, (fy * outH + cy) / s]
}

/** Is this pixel red cloth? (pure; unit-tested) */
export function isCloth(r: number, g: number, b: number): boolean {
  const m = Math.max(g, b)
  return r - m > 8 && m < 0.56 * r
}

/** Polygons and zoom of a keyframed op at frame f (null outside its keys). Pure; unit-tested. */
export function keyAt(op: VideoOp, f: number): { polys: Poly[]; scale: number } | null {
  const keys = op.keys
  if (!keys?.length) return { polys: [op.poly], scale: 1 }
  const ks = [...keys].sort((a, b) => a.f - b.f)
  if (f < ks[0]!.f || f > ks[ks.length - 1]!.f) return null
  let i = 0
  while (i < ks.length - 1 && ks[i + 1]!.f <= f) i++
  const a = ks[i]!, b = ks[Math.min(i + 1, ks.length - 1)]!
  const sa = a.scale ?? 1
  if (a.f === f || !a.poly || !b.poly || a.poly.length !== b.poly.length || b.f === a.f) {
    return { polys: a.polys ?? (a.poly ? [a.poly] : []), scale: sa }
  }
  const t = (f - a.f) / (b.f - a.f)
  const bp = b.poly
  return {
    polys: [a.poly.map(([x, y], j) => [x + (bp[j]![0] - x) * t, y + (bp[j]![1] - y) * t])],
    scale: sa + ((b.scale ?? 1) - sa) * t,
  }
}

/** Least-squares gain and offset fitting src to dst (trimmed: refit four times on the 70 % best residuals). Pure; unit-tested. */
export function fitGainOffset(src: ArrayLike<number>, dst: ArrayLike<number>): [number, number] {
  const fit = (idx: number[]): [number, number] => {
    let sx = 0, sy = 0, sxx = 0, sxy = 0
    for (const i of idx) { const x = src[i]!, y = dst[i]!; sx += x; sy += y; sxx += x * x; sxy += x * y }
    const n = idx.length
    if (!n) return [1, 0]
    const vx = sxx - (sx * sx) / n
    const a = vx > 1e-6 ? (sxy - (sx * sy) / n) / vx : 1
    const ca = Math.min(4, Math.max(0.05, a))
    return [ca, (sy - ca * sx) / n]
  }
  const all = Array.from({ length: src.length }, (_, i) => i)
  let ab = fit(all)
  for (let pass = 0; pass < 4; pass++) {
    const res = all.map(i => Math.abs(ab[0] * src[i]! + ab[1] - dst[i]!))
    const cut = [...res].sort((p, q) => p - q)[Math.floor(res.length * 0.7)] ?? Infinity
    ab = fit(all.filter(i => res[i]! <= cut))
  }
  return ab
}

const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v))

/** An RGB image in memory (3 bytes per pixel). */
interface Img { data: Buffer; w: number; h: number }

/** Pixel grid of one image: frame fraction → pixel, pixels per px@2048, and how to fetch a source of the same framing. */
interface Grid {
  toPx: (p: [number, number]) => [number, number]
  k: number
  source: (src: string) => Promise<Img>
}

const resolveSrc = (src: string) => (isAbsolute(src) ? src : join(ROOT, src))

async function decodeRgb(input: Buffer | string): Promise<Img> {
  const { data, info } = await sharp(input, { failOn: 'none' }).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height }
}

function extract(img: Img, x0: number, y0: number, w: number, h: number): Buffer {
  const out = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) img.data.copy(out, y * w * 3, ((y0 + y) * img.w + x0) * 3, ((y0 + y) * img.w + x0 + w) * 3)
  return out
}

function put(img: Img, patch: Buffer, x0: number, y0: number, w: number, h: number): void {
  for (let y = 0; y < h; y++) patch.copy(img.data, ((y0 + y) * img.w + x0) * 3, y * w * 3, (y + 1) * w * 3)
}

const grey = (w: number, h: number) => ({ raw: { width: w, height: h, channels: 1 as const } })
// sharp's morphology treats black as the foreground: erode() grows white areas, dilate() shrinks them
const growG = (b: Buffer, w: number, h: number, rad: number) => sharp(b, grey(w, h)).erode(Math.max(1, Math.round(rad))).extractChannel(0).raw().toBuffer()
const shrinkG = (b: Buffer, w: number, h: number, rad: number) => sharp(b, grey(w, h)).dilate(Math.max(1, Math.round(rad))).extractChannel(0).raw().toBuffer()
const blurG = (b: Buffer, w: number, h: number, sig: number) => sharp(b, grey(w, h)).blur(Math.max(0.3, sig)).extractChannel(0).raw().toBuffer()
const blurRgb = (b: Buffer, w: number, h: number, sig: number) => sharp(b, { raw: { width: w, height: h, channels: 3 } }).blur(Math.max(0.3, sig)).raw().toBuffer()
/** horizontal-only Gaussian (normalized kernel) */
function rowKernel(sig: number) {
  const r = Math.min(400, Math.max(1, Math.ceil(sig * 3)))
  const row = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sig * sig)))
  const zero = row.map(() => 0)
  // sharp wants at least 3 rows: the outer two are zero; the scale defaults to the kernel sum
  return { width: 2 * r + 1, height: 3, kernel: [...zero, ...row, ...zero] }
}
const rowBlur = (b: Buffer, w: number, h: number, ch: 1 | 3, sig: number) => {
  const img = sharp(b, { raw: { width: w, height: h, channels: ch } }).convolve(rowKernel(Math.max(0.5, sig)))
  return (ch === 1 ? img.extractChannel(0) : img).raw().toBuffer() // a 1-channel input comes out as 3 channels
}

/** median of a horizontal window of `win` pixels (edges clamped). Pure; unit-tested. */
export function rowMedian(lum: Uint8Array, w: number, h: number, win: number): Buffer {
  const out = Buffer.alloc(w * h)
  const r = win >> 1
  const hist = new Uint16Array(256)
  for (let y = 0; y < h; y++) {
    hist.fill(0)
    const row = y * w
    const at = (x: number) => lum[row + Math.min(w - 1, Math.max(0, x))]!
    for (let x = -r; x <= r; x++) hist[at(x)]!++
    const half = r + 1
    for (let x = 0; x < w; x++) {
      let acc = 0, v = 0
      while (v < 255 && acc + hist[v]! < half) acc += hist[v++]!
      out[row + x] = v
      hist[at(x - r)]!--
      hist[at(x + r + 1)]!++
    }
  }
  return out
}

async function polyMask(pts: [number, number][], x0: number, y0: number, w: number, h: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polygon points="${pts.map(([x, y]) => `${(x - x0).toFixed(1)},${(y - y0).toFixed(1)}`).join(' ')}" fill="#fff"/></svg>`
  return sharp(Buffer.from(svg), { density: 72 }).resize(w, h).extractChannel(0).raw().toBuffer()
}

/** inward-feathered polygon alpha (0..255): ≈ 0 at the polygon edge, 255 a feather inside it */
async function featherMask(inPoly: Buffer, w: number, h: number, feather: number): Promise<Buffer> {
  if (feather <= 0.5) return inPoly
  return blurG(await shrinkG(inPoly, w, h, feather * 0.6), w, h, feather * 0.4)
}

/** Apply one op in place. `poly` overrides op.poly (keyframes). */
async function applyOp(img: Img, grid: Grid, r: Exclude<Retouch, WarpX>, poly: Poly, seed: number): Promise<void> {
  const { k } = grid
  const pts = poly.map(grid.toPx)
  const reach = r.op === 'clothFill' ? Math.max(r.envelope, r.sigma * 3)
    : r.op === 'strokeFill' ? Math.max(r.window, r.sigma * 3 + r.grow)
    : r.op === 'pasteFrom' ? (r.match === 'ring' ? Math.max(r.feather, 24) : r.feather)
    : r.op === 'relightFrom' ? 0
    : r.sigma * 3 + r.feather
  const pad = Math.ceil(reach * k) + 2
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])) - pad))
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])) - pad))
  const x1 = Math.min(img.w, Math.ceil(Math.max(...pts.map(p => p[0])) + pad))
  const y1 = Math.min(img.h, Math.ceil(Math.max(...pts.map(p => p[1])) + pad))
  const w = x1 - x0, h = y1 - y0, n = w * h
  if (w < 3 || h < 3) return
  const rgb = extract(img, x0, y0, w, h)
  const inPoly = await polyMask(pts, x0, y0, w, h)
  const out = Buffer.from(rgb)
  let s = seed
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff

  if (r.op === 'clothFill') {
    const red = Buffer.alloc(n)
    const dark = r.darkBelow
    for (let i = 0; i < n; i++) {
      const R = rgb[3 * i]!, G = rgb[3 * i + 1]!, B = rgb[3 * i + 2]!
      red[i] = (dark !== undefined ? 0.299 * R + 0.587 * G + 0.114 * B < dark : isCloth(R, G, B)) ? 255 : 0
    }
    const closed = await shrinkG(await growG(red, w, h, r.close * k), w, h, r.close * k)
    const envelope = dark !== undefined ? null : await shrinkG(await growG(red, w, h, r.envelope * k), w, h, r.envelope * k)
    const stroke = Buffer.alloc(n)
    for (let i = 0; i < n; i++) {
      if (red[i] || inPoly[i]! <= 127) continue
      const warm = rgb[3 * i]! - rgb[3 * i + 2]! > 5
      if (closed[i] || (envelope && envelope[i] && warm)) stroke[i] = 255
    }
    const soft = await blurG(await growG(stroke, w, h, 1.5 * k), w, h, 1.2 * k)
    // normalized convolution of the cloth colour
    const prod = Buffer.alloc(n * 3)
    for (let i = 0; i < n; i++) if (red[i]) { prod[3 * i] = rgb[3 * i]!; prod[3 * i + 1] = rgb[3 * i + 1]!; prod[3 * i + 2] = rgb[3 * i + 2]! }
    const sig = r.sigma * k
    const bp = await blurRgb(prod, w, h, sig)
    const bm = await blurG(red, w, h, sig)
    for (let i = 0; i < n; i++) {
      let a = soft[i]! / 255
      if (a <= 0) continue
      a *= Math.min(1, Math.max(0, (bm[i]! - 12) / 30)) // only where there is cloth nearby to sample
      if (a <= 0) continue
      const m = Math.max(1, bm[i]!)
      const grain = (rnd() - 0.5) * 6
      for (let c = 0; c < 3; c++) out[3 * i + c] = clamp8(rgb[3 * i + c]! * (1 - a) + clamp8((bp[3 * i + c]! * 255) / m + grain) * a)
    }
  } else if (r.op === 'strokeFill') {
    const lum = Buffer.alloc(n)
    for (let i = 0; i < n; i++) lum[i] = clamp8(0.299 * rgb[3 * i]! + 0.587 * rgb[3 * i + 1]! + 0.114 * rgb[3 * i + 2]!)
    const fit = Math.min(w, h) - 1 - ((Math.min(w, h) - 1) % 2 === 0 ? 1 : 0) // largest odd window inside the patch
    const win = Math.max(3, Math.min(fit, 2 * Math.round((r.window * k) / 2) + 1))
    // along rows for a horizontal board: its own edges match the row median, a cable crossing it does not
    const med = r.axis === 'x' ? rowMedian(lum, w, h, win) : await sharp(lum, grey(w, h)).median(win).extractChannel(0).raw().toBuffer()
    const stroke = Buffer.alloc(n)
    for (let i = 0; i < n; i++) if (inPoly[i]! > 127 && lum[i]! - med[i]! > r.thresh) stroke[i] = 255
    const grown = await growG(stroke, w, h, r.grow * k)
    for (let i = 0; i < n; i++) if (inPoly[i]! <= 127) grown[i] = 0
    const keep = Buffer.alloc(n)
    for (let i = 0; i < n; i++) keep[i] = grown[i]! > 127 ? 0 : 255
    if (r.similar) {
      // the median colour of the unmarked pixels inside the polygon (per row along a board); sample only pixels close
      // to it, so a curtain edge or a board above a dark gap is not smeared into the fill
      const bands = r.axis === 'x' ? Array.from({ length: h }, (_, y) => [y, y + 1]) : [[0, h]]
      const lim = r.similar * r.similar
      for (const [ya, yb] of bands) {
        const cs: number[][] = [[], [], []]
        for (let i = ya! * w; i < yb! * w; i++) if (inPoly[i]! > 127 && keep[i]) for (let c = 0; c < 3; c++) cs[c]!.push(rgb[3 * i + c]!)
        if (!cs[0]!.length) continue
        const med = cs.map(v => v.sort((a, b) => a - b)[v.length >> 1]!)
        for (let i = ya! * w; i < yb! * w; i++) {
          if (!keep[i]) continue
          const d = (rgb[3 * i]! - med[0]!) ** 2 + (rgb[3 * i + 1]! - med[1]!) ** 2 + (rgb[3 * i + 2]! - med[2]!) ** 2
          if (d > lim) keep[i] = 0
        }
      }
    }
    const prod = Buffer.alloc(n * 3)
    for (let i = 0; i < n; i++) if (keep[i]) { prod[3 * i] = rgb[3 * i]!; prod[3 * i + 1] = rgb[3 * i + 1]!; prod[3 * i + 2] = rgb[3 * i + 2]! }
    const bp = r.axis === 'x' ? await rowBlur(prod, w, h, 3, r.sigma * k) : await blurRgb(prod, w, h, r.sigma * k)
    const bm = r.axis === 'x' ? await rowBlur(keep, w, h, 1, r.sigma * k) : await blurG(keep, w, h, r.sigma * k)
    const soft = await blurG(grown, w, h, Math.max(0.6, 0.6 * k))
    const amp = r.grain ?? 4
    for (let i = 0; i < n; i++) {
      const a = Math.min(soft[i]!, inPoly[i]!) / 255
      if (a <= 0) continue
      const m = bm[i]!
      if (m < 3) continue // nothing to sample nearby
      const grain = (rnd() - 0.5) * amp
      for (let c = 0; c < 3; c++) out[3 * i + c] = clamp8(rgb[3 * i + c]! * (1 - a) + clamp8((bp[3 * i + c]! * 255) / m + grain) * a)
    }
  } else if (r.op === 'relightFrom') {
    throw new Error('relightFrom works on the whole image (applyRetouch), not on a patch')
  } else {
    const alpha = await featherMask(inPoly, w, h, r.feather * k)
    let target: Buffer
    if (r.op === 'pasteFrom') {
      const src = await grid.source(r.src)
      if (r.offset) {
        const [ax, ay] = grid.toPx([0, 0]), [bx, by] = grid.toPx(r.offset)
        const ox = Math.round(bx - ax), oy = Math.round(by - ay)
        const sx = Math.min(Math.max(0, x0 + ox), src.w - w), sy = Math.min(Math.max(0, y0 + oy), src.h - h)
        target = extract(src, sx, sy, w, h)
      } else target = extract(src, x0, y0, w, h)
      if (r.match) {
        const idx: number[] = []
        if (r.match === 'ring') { for (let i = 0; i < n; i++) if (inPoly[i]! < 8) idx.push(i) }
        else for (let i = 0; i < n; i++) if (alpha[i]! > 250) idx.push(i)
        for (let c = 0; c < 3; c++) {
          const sv = idx.map(i => target[3 * i + c]!)
          const dv = idx.map(i => rgb[3 * i + c]!)
          const [ga, gb] = fitGainOffset(sv, dv)
          for (let i = 0; i < n; i++) target[3 * i + c] = clamp8(ga * target[3 * i + c]! + gb)
        }
      }
    } else {
      // normalized convolution inside the polygon: nothing from outside it (a door jamb, a lit wall) bleeds in
      const prod = Buffer.alloc(n * 3)
      for (let i = 0; i < n; i++) if (inPoly[i]! > 127) { prod[3 * i] = rgb[3 * i]!; prod[3 * i + 1] = rgb[3 * i + 1]!; prod[3 * i + 2] = rgb[3 * i + 2]! }
      const bp = await blurRgb(prod, w, h, r.sigma * k)
      const bm = await blurG(inPoly, w, h, r.sigma * k)
      const blurred = Buffer.alloc(n * 3)
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) blurred[3 * i + c] = bm[i]! > 2 ? clamp8((bp[3 * i + c]! * 255) / bm[i]!) : rgb[3 * i + c]!
      const toward = r.src ? extract(await grid.source(r.src), x0, y0, w, h) : rgb
      target = Buffer.alloc(n * 3)
      for (let i = 0; i < n * 3; i++) target[i] = clamp8(blurred[i]! * (1 - r.mix) + toward[i]! * r.mix)
    }
    for (let i = 0; i < n; i++) {
      const a = alpha[i]! / 255
      if (a <= 0) continue
      for (let c = 0; c < 3; c++) out[3 * i + c] = clamp8(rgb[3 * i + c]! * (1 - a) + target[3 * i + c]! * a)
    }
  }
  put(img, out, x0, y0, w, h)
}

/**
 * Apply the clean-ups to a raw image and return it as a PNG buffer (same size). outW × outH is the size the still is
 * built at (the polygons are fractions of it).
 */
export async function applyRetouch(raw: Buffer | string, list: Retouch[], outW = 2048, outH = 1536): Promise<Buffer> {
  const img = await decodeRgb(raw)
  const { w: W, h: H } = img
  if (!W || !H) throw new Error('retouch: unreadable image')
  const toPx = frameToRaw(W, H, outW, outH)
  const k = Math.max(W / outW, H / outH) * (outW / 2048) // raw pixels per px at 2048
  const cache = new Map<string, Promise<Img>>()
  const source = (src: string) => {
    let p = cache.get(src)
    if (!p) {
      p = (async () => {
        const s = await decodeRgb(resolveSrc(src))
        if (s.w === W && s.h === H) return s
        // another raw size: cover-crop it to the frame, then place it on this raw's grid
        const [l, t] = toPx([0, 0]), [rr, b] = toPx([1, 1])
        const fw = Math.round(rr - l), fh = Math.round(b - t)
        const framed = await sharp(resolveSrc(src)).removeAlpha().resize(fw, fh, { fit: 'cover', position: 'centre' })
          .extend({ left: Math.round(l), top: Math.round(t), right: Math.max(0, W - fw - Math.round(l)), bottom: Math.max(0, H - fh - Math.round(t)), extendWith: 'copy' })
          .raw().toBuffer({ resolveWithObject: true })
        return decodeRgb(await sharp(framed.data, { raw: { width: framed.info.width, height: framed.info.height, channels: 3 } }).resize(W, H, { fit: 'fill' }).png().toBuffer())
      })()
      cache.set(src, p)
    }
    return p
  }
  const grid: Grid = { toPx, k, source }
  let seed = 7
  for (const r of list) {
    if (r.op === 'relightFrom') await relight(img, await source(r.src), r.sigma * k)
    else if (r.op === 'warpX') warpImg(img, r, ([fx, fy]) => toPx([fx, fy]), p => rawToFrame(W, H, outW, outH, p))
    else await applyOp(img, grid, r, r.poly, seed++)
  }
  return sharp(img.data, { raw: { width: W, height: H, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer()
}

/** raw pixel → frame fraction of the built still (inverse of frameToRaw) */
function rawToFrame(rawW: number, rawH: number, outW: number, outH: number, [px, py]: [number, number]): [number, number] {
  const s = Math.max(outW / rawW, outH / rawH)
  const cx = (rawW * s - outW) / 2
  const cy = (rawH * s - outH) / 2
  return [(px * s - cx) / outW, (py * s - cy) / outH]
}

/** warp weight of a frame row: 1 above y0, 0 below y1, smoothstep between */
export function warpWeight(fy: number, y0: number, y1: number): number {
  if (fy <= y0) return 1
  if (fy >= y1) return 0
  const t = (y1 - fy) / (y1 - y0)
  return t * t * (3 - 2 * t)
}

/**
 * Apply a warpX in place. `toPx` / `fromPx` map frame fractions to this image's pixels and back; a source column outside
 * the image is read from `fill` (a larger frame, in its own pixels) when given, else clamped to the edge.
 */
function warpImg(img: Img, r: WarpX, toPx: (p: [number, number]) => [number, number], fromPx: (p: [number, number]) => [number, number],
  fill?: { img: Img; toPx: (p: [number, number]) => [number, number] }): void {
  const { w, h, data } = img
  const src = Buffer.from(data)
  const sample = (from: Buffer, iw: number, ih: number, x: number, y: number, o: number) => {
    const xx = Math.min(iw - 1, Math.max(0, x))
    const x0 = Math.floor(xx)
    const x1 = Math.min(iw - 1, x0 + 1)
    const fr = xx - x0
    const yy = Math.min(ih - 1, Math.max(0, Math.round(y)))
    const a = (yy * iw + x0) * 3
    const b = (yy * iw + x1) * 3
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(from[a + c]! * (1 - fr) + from[b + c]! * fr)
  }
  for (let y = 0; y < h; y++) {
    const fy = fromPx([0, y + 0.5])[1]
    const wgt = warpWeight(fy, r.y0, r.y1)
    if (wgt <= 0) continue
    for (let x = 0; x < w; x++) {
      const fx = fromPx([x + 0.5, y + 0.5])[0]
      const sfx = fx + wgt * (interp(fx, r.xTo, r.xFrom) - fx)
      if (Math.abs(sfx - fx) < 1e-7) continue
      const sx = toPx([sfx, fy])[0] - 0.5
      const o = (y * w + x) * 3
      if (fill && (sx < 0 || sx > w - 1)) {
        const [qx, qy] = fill.toPx([sfx, fy])
        sample(fill.img.data, fill.img.w, fill.img.h, qx - 0.5, qy - 0.5, o)
      } else sample(src, w, h, sx, y, o)
    }
  }
}

/** separable Gaussian blur of one float plane in place (edges clamped) */
function blurPlane(a: Float32Array, w: number, h: number, sig: number): Float32Array {
  const r = Math.max(1, Math.ceil(sig * 3))
  const ker = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sig * sig)))
  const sum = ker.reduce((p, q) => p + q, 0)
  for (let i = 0; i < ker.length; i++) ker[i]! /= sum
  const tmp = new Float32Array(a.length)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let j = -r; j <= r; j++) v += ker[j + r]! * a[row + Math.min(w - 1, Math.max(0, x + j))]!
      tmp[row + x] = v
    }
  }
  const out = new Float32Array(a.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let j = -r; j <= r; j++) v += ker[j + r]! * tmp[Math.min(h - 1, Math.max(0, y + j)) * w + x]!
      out[y * w + x] = v
    }
  }
  return out
}

/**
 * relightFrom: img ← src × blur(img) / blur(src) per channel in linear light. The ratio is low-frequency, so it is worked
 * out on a quarter-size grid and upsampled bilinearly. Pure apart from the sharp resize; unit-tested through applyRetouch.
 */
async function relight(img: Img, src: Img, sigma: number): Promise<void> {
  const { w: W, h: H } = img
  const toLin = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2)
  const f = 4
  const sw = Math.max(8, Math.round(W / f)), sh = Math.max(8, Math.round(H / f))
  const small = async (m: Img) => (await sharp(m.data, { raw: { width: m.w, height: m.h, channels: 3 } }).resize(sw, sh, { fit: 'fill' }).raw().toBuffer())
  const [a, b] = await Promise.all([small(img), small(src)])
  const ratio: Float32Array[] = []
  for (let c = 0; c < 3; c++) {
    const la = new Float32Array(sw * sh), lb = new Float32Array(sw * sh)
    for (let i = 0; i < sw * sh; i++) { la[i] = toLin[a[3 * i + c]!]!; lb[i] = toLin[b[3 * i + c]!]! }
    const ba = blurPlane(la, sw, sh, Math.max(0.5, sigma / f)), bb = blurPlane(lb, sw, sh, Math.max(0.5, sigma / f))
    const rt = new Float32Array(sw * sh)
    for (let i = 0; i < sw * sh; i++) rt[i] = Math.min(2, ba[i]! / Math.max(1e-4, bb[i]!))
    ratio.push(rt)
  }
  const enc = (v: number) => clamp8(Math.pow(Math.max(0, v), 1 / 2.2) * 255)
  for (let y = 0; y < H; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / f - 0.5))
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < W; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / f - 0.5))
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0
      const i = y * W + x
      for (let c = 0; c < 3; c++) {
        const r = ratio[c]!
        const g = (r[y0 * sw + x0]! * (1 - tx) + r[y0 * sw + x1]! * tx) * (1 - ty) + (r[y1 * sw + x0]! * (1 - tx) + r[y1 * sw + x1]! * tx) * ty
        img.data[3 * i + c] = enc(toLin[src.data[3 * i + c]!]! * g)
      }
    }
  }
}

/** A raw still placed on a clip's pixel grid (centre cover crop to the 4:3 frame, then the clip's region). */
async function stillOnClip(src: string, w: number, h: number, region?: [number, number, number, number]): Promise<Img> {
  if (!region) return decodeRgb(await sharp(resolveSrc(src)).removeAlpha().resize(w, h, { fit: 'cover', position: 'centre' }).png().toBuffer())
  const size = regionSize(region)
  const x = Math.min(VIDEO_W - size.w, Math.max(0, 2 * Math.round((region[0] * VIDEO_W) / 2)))
  const y = Math.min(VIDEO_H - size.h, Math.max(0, 2 * Math.round((region[1] * VIDEO_H) / 2)))
  const full = await sharp(resolveSrc(src)).removeAlpha().resize(VIDEO_W, VIDEO_H, { fit: 'cover', position: 'centre' }).png().toBuffer()
  return decodeRgb(await sharp(full).extract({ left: x, top: y, width: size.w, height: size.h }).resize(w, h, { fit: 'fill' }).png().toBuffer())
}

/**
 * Clean a built clip frame by frame: decode `input` to RGB, apply the ops, encode to `output` (H.264, CRF 18 to keep
 * the second generation close to the first). Frames that no op touches pass through unchanged.
 */
export async function retouchVideo(input: string, output: string, spec: VideoRetouch): Promise<void> {
  const info = await probeVideo(input)
  if (!info) throw new Error('retouch: unreadable clip')
  const { width: w, height: h } = info
  const region = spec.region
  const toPx = region
    ? ([fx, fy]: [number, number]): [number, number] => [((fx - region[0]) / (region[2] - region[0])) * w, ((fy - region[1]) / (region[3] - region[1])) * h]
    : ([fx, fy]: [number, number]): [number, number] => [fx * w, fy * h]
  const k = region ? w / ((region[2] - region[0]) * 2048) : w / 2048
  const cache = new Map<string, Promise<Img>>()
  const source = (src: string) => {
    let p = cache.get(src)
    if (!p) { p = stillOnClip(src, w, h, region); cache.set(src, p) }
    return p
  }
  const grid: Grid = { toPx, k, source }
  const fromPx = region
    ? ([px, py]: [number, number]): [number, number] => [region[0] + (px / w) * (region[2] - region[0]), region[1] + (py / h) * (region[3] - region[1])]
    : ([px, py]: [number, number]): [number, number] => [px / w, py / h]
  // warpX fill: the whole raw still at the clip's pixel density, sampled where the warp reads outside the region
  const fills = new Map<string, Promise<{ img: Img; toPx: (p: [number, number]) => [number, number] }>>()
  const fillFor = (src: string) => {
    let p = fills.get(src)
    if (!p) {
      p = (async () => {
        const fw = Math.round(region ? w / (region[2] - region[0]) : w)
        const fh = Math.round(region ? h / (region[3] - region[1]) : h)
        const img = await decodeRgb(await sharp(resolveSrc(src)).removeAlpha().resize(fw, fh, { fit: 'cover', position: 'centre' }).png().toBuffer())
        return { img, toPx: ([fx, fy]: [number, number]): [number, number] => [fx * fw, fy * fh] }
      })()
      fills.set(src, p)
    }
    return p
  }
  const frameBytes = w * h * 3
  const dec = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', input, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const enc = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-r', '30', '-i', 'pipe:0', ...x264Args({ crf: 18, preset: 'medium' }), output], { stdio: ['pipe', 'ignore', 'pipe'] })
  let errs = ''
  dec.stderr.on('data', d => { errs += d })
  enc.stderr.on('data', d => { errs += d })
  const encDone = new Promise<number>(res => enc.on('close', c => res(c ?? -1)))
  const decDone = new Promise<number>(res => dec.on('close', c => res(c ?? -1)))
  let pending: Buffer = Buffer.alloc(0)
  let f = 0
  const write = (b: Buffer) => new Promise<void>(res => { if (enc.stdin.write(b)) res(); else enc.stdin.once('drain', () => res()) })
  for await (const chunk of dec.stdout as AsyncIterable<Buffer>) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : Buffer.from(chunk)
    while (pending.length >= frameBytes) {
      const img: Img = { data: Buffer.from(pending.subarray(0, frameBytes)), w, h }
      pending = pending.subarray(frameBytes)
      let seed = 7 + f * 13
      for (const op of spec.ops) {
        if (op.op === 'warpX') { warpImg(img, op, toPx, fromPx, op.fill ? await fillFor(op.fill) : undefined); continue }
        const at = keyAt(op, f)
        if (!at) continue
        const g = at.scale === 1 ? grid : { ...grid, k: grid.k * at.scale }
        for (const poly of at.polys) if (poly.length >= 3) await applyOp(img, g, op, poly, seed++)
      }
      await write(img.data)
      f++
    }
  }
  enc.stdin.end()
  const [dc, ec] = await Promise.all([decDone, encDone])
  if (dc !== 0 || ec !== 0 || f === 0) throw new Error(`retouch video failed (${dc}/${ec}, ${f} frames): ${errs.trim().split('\n').slice(-4).join(' | ')}`)
}
