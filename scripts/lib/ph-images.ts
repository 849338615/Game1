/**
 * Placeholder images: stills (labelled 4:3 frames with a 10% coordinate grid and the view's hotspot/exit
 * outlines), light-only / dark / variant edits, depth maps, ambient masks, documents, avatars, chat images.
 * ASCII text only (rendered by librsvg through sharp with a font available in the container).
 */
import { mkdirSync } from 'node:fs'
import { dirname, posix } from 'node:path'
import sharp from 'sharp'
import type { Area, Exit, Hotspot, View } from '../../src/content/schema'
import { extOf } from './paths'
import { hashUnit } from './proc'
import type { AssetRef } from './refs'

export const STILL_W = 2048
export const STILL_H = 1536
const FONT = `'DejaVu Sans Mono', 'Liberation Mono', 'DejaVu Sans', monospace`
const FONT_SANS = `'DejaVu Sans', 'Liberation Sans', 'FreeSans', sans-serif`

/** Printable ASCII only; runs of anything else collapse into "*". */
export function asciiOnly(s: string | undefined | null): string {
  return String(s ?? '').replace(/[^\x20-\x7e]+/g, '*').replace(/\s+/g, ' ').trim()
}

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const t = (s: string) => xmlEscape(asciiOnly(s))

function hsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360
  s /= 100; l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0')
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`
}

export interface Palette { top: string; bottom: string; ink: string; grid: string }

/** Palette per placeholder role; the hue is nudged per view so neighbouring views look different. */
export function paletteFor(role: string, key: string, viewKind?: string): Palette {
  const jitter = (hashUnit(key) - 0.5) * 36
  switch (role) {
    case 'lightOnly': return { top: hsl(212 + jitter, 18, 62), bottom: hsl(212 + jitter, 16, 38), ink: '#fff6c8', grid: 'rgba(255,255,255,0.28)' }
    case 'dark': return { top: hsl(215 + jitter, 30, 9), bottom: hsl(215 + jitter, 35, 3), ink: '#7f8ea3', grid: 'rgba(160,180,210,0.14)' }
    case 'feed': return { top: hsl(130 + jitter, 14, 24), bottom: hsl(130 + jitter, 18, 8), ink: '#c9f2cf', grid: 'rgba(200,255,210,0.16)' }
    case 'jumpscare': return { top: hsl(358 + jitter / 3, 45, 22), bottom: hsl(0, 50, 5), ink: '#ffd0d0', grid: 'rgba(255,190,190,0.14)' }
    case 'docImage': return { top: hsl(40 + jitter / 2, 28, 72), bottom: hsl(36, 26, 52), ink: '#2a2116', grid: 'rgba(60,40,20,0.22)' }
    case 'chatImage': return { top: hsl(220 + jitter, 10, 34), bottom: hsl(220, 12, 14), ink: '#e6ebf2', grid: 'rgba(255,255,255,0.14)' }
    case 'avatar': return { top: hsl(hashUnit(key) * 360, 30, 46), bottom: hsl(hashUnit(key) * 360 + 30, 34, 24), ink: '#ffffff', grid: 'rgba(255,255,255,0)' }
    default:
      if (viewKind === 'closeup') return { top: hsl(32 + jitter, 26, 24), bottom: hsl(28 + jitter, 30, 8), ink: '#f1dcc0', grid: 'rgba(255,230,200,0.16)' }
      if (viewKind === 'cctv') return { top: hsl(150 + jitter, 12, 22), bottom: hsl(150, 14, 7), ink: '#d4f5e0', grid: 'rgba(210,255,230,0.16)' }
      return { top: hsl(210 + jitter, 18, 26), bottom: hsl(214 + jitter, 26, 8), ink: '#dfe7f2', grid: 'rgba(210,225,245,0.16)' }
  }
}

export interface FrameArea { area: Area; label: string; color: string }

export interface FrameSpec {
  width: number
  height: number
  palette: Palette
  /** large id line */
  title: string
  /** smaller info lines */
  lines: string[]
  /** big coloured marker ("LIGHT", "VARIANT x", "DARK") */
  tag?: { text: string; color: string }
  grid?: boolean
  areas?: FrameArea[]
  /** no background, floor or vignette: an RGBA cut-out (light-only images keep their alpha) */
  transparent?: boolean
}

function areaSvg(a: FrameArea, w: number, h: number, fs: number): string {
  const area = a.area as unknown
  if (!Array.isArray(area) || area.length === 0) return ''
  let pts: [number, number][]
  if (typeof area[0] === 'number') {
    const [x0, y0, x1, y1] = area as number[]
    if (![x0, y0, x1, y1].every(n => Number.isFinite(n))) return ''
    pts = [[x0!, y0!], [x1!, y0!], [x1!, y1!], [x0!, y1!]]
  } else {
    pts = (area as [number, number][]).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    if (pts.length < 3) return ''
  }
  const poly = pts.map(([x, y]) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ')
  const lx = Math.min(...pts.map(p => p[0])) * w + 10
  const ly = Math.min(...pts.map(p => p[1])) * h + fs + 6
  return `<polygon points="${poly}" fill="${a.color}" fill-opacity="0.07" stroke="${a.color}" stroke-opacity="0.75" stroke-width="${Math.max(2, w / 700)}" stroke-dasharray="${w / 110} ${w / 180}"/>`
    + `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-family="${FONT}" font-size="${fs}" fill="${a.color}" fill-opacity="0.9">${t(a.label)}</text>`
}

/** Build the SVG for a labelled frame. */
export function frameSvg(spec: FrameSpec): string {
  const { width: w, height: h, palette: p } = spec
  const u = w / 2048
  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`)
  parts.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.top}"/><stop offset="1" stop-color="${p.bottom}"/></linearGradient>`
    + `<radialGradient id="v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient></defs>`)
  if (!spec.transparent) {
    parts.push(`<rect width="${w}" height="${h}" fill="url(#g)"/>`)
    // a faint perspective "floor" so motion (zoom/pan) is readable in placeholder clips
    parts.push(`<g stroke="${p.grid}" stroke-width="${2 * u}" fill="none" opacity="0.6">`
      + [0.05, 0.2, 0.35, 0.65, 0.8, 0.95].map(x => `<line x1="${w / 2}" y1="${h * 0.55}" x2="${x * w}" y2="${h}"/>`).join('')
      + `<rect x="${w * 0.38}" y="${h * 0.3}" width="${w * 0.24}" height="${h * 0.25}"/></g>`)
  }
  if (spec.grid !== false) {
    const g: string[] = []
    for (let i = 1; i < 10; i++) {
      const x = (w * i) / 10
      const y = (h * i) / 10
      const sw = i === 5 ? 3 * u : 1.5 * u
      g.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke-width="${sw}"/>`, `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke-width="${sw}"/>`)
    }
    parts.push(`<g stroke="${p.grid}">${g.join('')}</g>`)
    const labels: string[] = []
    const small = Math.round(15 * u)
    for (let i = 1; i < 10; i++) {
      for (let j = 1; j < 10; j++) {
        labels.push(`<text x="${(w * i) / 10 + 5 * u}" y="${(h * j) / 10 + small + 3 * u}">.${i},.${j}</text>`)
      }
    }
    parts.push(`<g font-family="${FONT}" font-size="${small}" fill="${p.ink}" fill-opacity="0.45">${labels.join('')}</g>`)
    const edge: string[] = []
    const big = Math.round(24 * u)
    for (let i = 1; i < 10; i++) {
      edge.push(`<text x="${(w * i) / 10 - big * 0.9}" y="${big + 6 * u}">0.${i}</text>`)
      edge.push(`<text x="${6 * u}" y="${(h * i) / 10 - 6 * u}">0.${i}</text>`)
    }
    parts.push(`<g font-family="${FONT}" font-size="${big}" font-weight="bold" fill="${p.ink}" fill-opacity="0.6">${edge.join('')}</g>`)
  }
  const afs = Math.round(26 * u)
  for (const a of spec.areas ?? []) parts.push(areaSvg(a, w, h, afs))
  if (!spec.transparent) parts.push(`<rect width="${w}" height="${h}" fill="url(#v)"/>`)
  // text block
  const titleSize = Math.round(Math.min(118 * u, (w * 0.9) / Math.max(8, asciiOnly(spec.title).length) / 0.62))
  const lineSize = Math.round(40 * u)
  let y = h * 0.42
  if (spec.tag) {
    const tagSize = Math.round(Math.min(150 * u, (w * 0.9) / Math.max(4, asciiOnly(spec.tag.text).length) / 0.62))
    parts.push(`<text x="${w / 2}" y="${h * 0.24}" text-anchor="middle" font-family="${FONT}" font-weight="bold" font-size="${tagSize}" fill="${spec.tag.color}" stroke="#000" stroke-opacity="0.5" stroke-width="${3 * u}">${t(spec.tag.text)}</text>`)
  }
  parts.push(`<text x="${w / 2}" y="${y}" text-anchor="middle" font-family="${FONT}" font-weight="bold" font-size="${titleSize}" fill="${p.ink}" stroke="#000" stroke-opacity="0.35" stroke-width="${2 * u}">${t(spec.title)}</text>`)
  y += titleSize * 0.55 + lineSize
  for (const line of spec.lines) {
    if (!line) continue
    const s = asciiOnly(line)
    const size = Math.round(Math.min(lineSize, (w * 0.92) / Math.max(10, s.length) / 0.6))
    parts.push(`<text x="${w / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SANS}" font-size="${size}" fill="${p.ink}" fill-opacity="0.85">${xmlEscape(s)}</text>`)
    y += size * 1.45
  }
  parts.push('</svg>')
  return parts.join('')
}

/** Encode an image pipeline to the format implied by the target extension. */
export async function writeImage(img: ReturnType<typeof sharp>, out: string, opts: { grey?: boolean; quality?: number } = {}): Promise<void> {
  mkdirSync(dirname(out), { recursive: true })
  let pipe = opts.grey ? img.greyscale().toColourspace('b-w') : img
  const q = opts.quality ?? 80
  switch (extOf(out)) {
    case '.webp': pipe = pipe.webp({ quality: q, effort: 3 }); break
    case '.jpg':
    case '.jpeg': pipe = pipe.jpeg({ quality: q, mozjpeg: true }); break
    case '.avif': pipe = pipe.avif({ quality: Math.round(q * 0.75), effort: 3 }); break
    case '.gif': pipe = pipe.gif(); break
    case '.tif':
    case '.tiff': pipe = pipe.tiff(); break
    default: pipe = pipe.png({ compressionLevel: 9 }); break
  }
  await pipe.toFile(out)
}

/** Areas (exits + hotspots) visible on a view (or one of its variants) for the placeholder overlay. */
export function viewAreas(view: View | undefined, variant?: { hideHotspots?: string[]; hideExits?: string[]; addHotspots?: Hotspot[]; addExits?: Exit[] }): FrameArea[] {
  if (!view) return []
  const hiddenH = new Set(variant?.hideHotspots ?? [])
  const hiddenX = new Set(variant?.hideExits ?? [])
  const exits = [...(view.exits ?? []).filter(x => !hiddenX.has(x.id)), ...(variant?.addExits ?? [])]
  const hotspots = [...(view.hotspots ?? []).filter(x => !hiddenH.has(x.id)), ...(variant?.addHotspots ?? [])]
  return [
    ...exits.map(x => ({ area: x.area, label: `${x.id} > ${x.to}`, color: '#7dffa8' })),
    ...hotspots.map(hs => ({ area: hs.area, label: `${hs.id}${hs.needsLight ? ' (light)' : ''}${hs.closeup ? ` > ${hs.closeup}` : hs.doc ? ` > ${hs.doc}` : ''}`, color: '#ffbe5c' })),
  ]
}

/** Generation inputs for an image placeholder (also hashed into its signature). */
export function imageSpecFor(ref: AssetRef): { kind: 'frame'; spec: FrameSpec; grey: boolean } | { kind: 'depth' } | { kind: 'mask'; seed: string } {
  const base = posix.basename(ref.path)
  const view = ref.view
  const viewKind = view?.kind ?? (view?.id?.startsWith('C_') ? 'closeup' : 'scene')
  const key = view?.id ?? ref.path
  const header = view ? `${ref.location?.id ?? ''} / ${viewKind}${view.yaw !== undefined ? ` / yaw ${view.yaw}` : ''}` : ''
  switch (ref.role) {
    case 'depth': return { kind: 'depth' }
    case 'ambientMask': return { kind: 'mask', seed: ref.path }
    case 'still':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('still', key, viewKind), title: view?.id ?? base, lines: [view?.label ?? '', base, header], areas: viewAreas(view) } }
    case 'variant':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('still', key + '/' + (ref.variant?.id ?? ''), viewKind), title: view?.id ?? base, tag: { text: `VARIANT ${ref.variant?.id ?? ''}`, color: '#ff7ad9' }, lines: [view?.label ?? '', base, header], areas: viewAreas(view, ref.variant) } }
    case 'lightOnly':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('lightOnly', key), title: view?.id ?? base, tag: { text: ref.variant ? `LIGHT ${ref.variant.id}` : 'LIGHT', color: '#fff27a' }, lines: [view?.label ?? '', base, header], areas: viewAreas(view, ref.variant), grid: false, transparent: true } }
    case 'dark':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('dark', key), title: view?.id ?? base, tag: { text: ref.variant ? `DARK ${ref.variant.id}` : 'DARK', color: '#5f7bb0' }, lines: [view?.label ?? '', base, header], areas: viewAreas(view, ref.variant) } }
    case 'feed':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('feed', ref.feed?.id ?? key), title: `CCTV ${ref.feed?.id ?? ''}`, lines: [`feed of ${ref.feed?.view ?? '?'}`, base, `monitor ${view?.id ?? ''}`] } }
    case 'jumpscare':
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('jumpscare', ref.path), title: ref.jumpScareId ?? base, tag: { text: 'JUMPSCARE', color: '#ff4b4b' }, lines: [base, ref.where], grid: false } }
    case 'docImage':
      return { kind: 'frame', grey: false, spec: { width: 1600, height: 1200, palette: paletteFor('docImage', ref.path), title: ref.docId ?? base, tag: { text: 'DOC IMAGE', color: '#5a3a14' }, lines: [base], grid: false } }
    case 'chatImage':
      return { kind: 'frame', grey: false, spec: { width: 1200, height: 900, palette: paletteFor('chatImage', ref.path), title: ref.messageId ?? base, tag: { text: 'CHAT IMAGE', color: '#9fd1ff' }, lines: [base], grid: false } }
    case 'avatar':
      return { kind: 'frame', grey: false, spec: { width: 256, height: 256, palette: paletteFor('avatar', ref.member?.id ?? ref.path), title: (asciiOnly(ref.member?.id).slice(0, 3) || 'ID').toUpperCase(), lines: [], grid: false } }
    default:
      return { kind: 'frame', grey: false, spec: { width: STILL_W, height: STILL_H, palette: paletteFor('still', ref.path), title: base, lines: [ref.where] } }
  }
}

/** Grayscale depth map: near (white) at the bottom and edges, far (dark) at the centre. */
export function depthPixels(w: number, h: number): Buffer {
  const buf = Buffer.alloc(w * h)
  for (let y = 0; y < h; y++) {
    const fy = y / (h - 1)
    for (let x = 0; x < w; x++) {
      const fx = x / (w - 1)
      const dx = (fx - 0.5) * 2
      const dy = (fy - 0.45) * 2
      const radial = Math.min(1, Math.sqrt(dx * dx * 0.55 + dy * dy * 0.45))
      const floor = Math.pow(Math.max(0, (fy - 0.45) / 0.55), 1.3)
      const near = Math.max(radial * 0.8, floor)
      buf[y * w + x] = Math.round(255 * (0.08 + 0.92 * Math.min(1, near)))
    }
  }
  return buf
}

/** Soft ambient-light mask: black with a few blurred bright patches (window, exit sign, monitor glow). */
export function maskSvg(w: number, h: number, seed: string): string {
  const blobs: string[] = []
  for (let i = 0; i < 3; i++) {
    const cx = (0.15 + hashUnit(`${seed}:x${i}`) * 0.7) * w
    const cy = (0.1 + hashUnit(`${seed}:y${i}`) * 0.5) * h
    const rx = (0.05 + hashUnit(`${seed}:r${i}`) * 0.12) * w
    const ry = rx * (0.5 + hashUnit(`${seed}:q${i}`))
    const v = Math.round(140 + hashUnit(`${seed}:v${i}`) * 115)
    blobs.push(`<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="rgb(${v},${v},${v})"/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${(w / 40).toFixed(1)}"/></filter></defs>`
    + `<rect width="${w}" height="${h}" fill="#000"/><g filter="url(#b)">${blobs.join('')}</g></svg>`
}

/** Render one image placeholder to `out`. */
export async function renderImagePlaceholder(ref: AssetRef, out: string): Promise<void> {
  const spec = imageSpecFor(ref)
  if (spec.kind === 'depth') {
    const w = 512, h = 384
    await writeImage(sharp(depthPixels(w, h), { raw: { width: w, height: h, channels: 1 } }).blur(2), out, { grey: true })
    return
  }
  if (spec.kind === 'mask') {
    await writeImage(sharp(Buffer.from(maskSvg(1024, 768, spec.seed))), out, { grey: true })
    return
  }
  await writeImage(sharp(Buffer.from(frameSvg(spec.spec))), out, { grey: spec.grey, quality: 78 })
}
