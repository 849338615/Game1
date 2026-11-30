/**
 * In-scene text inside the WebGL compositor. Each view scene that paints text owns a GLTextLayer: frame-space
 * textures covering the bounds of its overlays (at the still's resolution), which the scene pass samples at the
 * same parallaxed frame point as the still, so text takes the surface's light, texture, darkness, beam, depth
 * parallax, dissolves and grain exactly like the photo (shaders.ts `inkOn`).
 *
 * Build (only when the scene's resolved text set changes, never per frame in steady state):
 *  1. each overlay is rasterised into a small box canvas (textraster.ts: R bg, G text, B blurred text),
 *  2. a warp pass maps each box into the layer through the inverse homography of its quad (projective texture
 *     mapping), applying colour, wear and effect into three targets: albedo (premultiplied ink / paint / paper),
 *     emissive (glow) and aux (relief height for emboss / scratch, light-only coverage),
 *  3. a 256-px mipmapped luminance copy of the still ("shade") gives the compositor the local light level.
 * A `reveal` (write-on) keeps the box textures and re-runs only the GPU warp while it plays; then they are freed.
 * The layer's textures are released when the scene is forgotten (view change / gc).
 */
import type { TextOverlay } from '../content/schema'
import { applyHomography, squareToQuad, type Pt } from './fit'
import { Program, createTexture } from './gl'
import { warnOnce } from './log'
import { SHADE_FRAG, TEXT_WARP_FRAG, VERT } from './shaders'
import { revealSec } from './text'
import {
  drawableTexts, fontFamilyOf, fontsReady, layerSize, quadSize, quadToSquare, rasterizeBox, textBounds, textMaterial,
  textSetKey, type BoxRaster, type Mat3, type TextMaterial,
} from './textraster'

/** the still's texel density: text layers are drawn at this many texels per frame width at most */
export const TEXT_DENSITY = 2048
const SHADE_W = 256
const SHADE_H = 192

/** what a scene offers the text renderer */
export interface TextScene {
  /** overlays this picture paints (none for clips and CCTV feeds) */
  texts(): readonly TextOverlay[]
  /** reveal progress 0..1 of an overlay with `reveal` (1 = fully written) */
  textReveal: ((t: TextOverlay) => number) | null
  disposed: boolean
}

interface Box {
  t: TextOverlay
  mat: TextMaterial
  inv: Mat3
  r: BoxRaster
  tex: WebGLTexture | null
  /** layer px scissor x, y, w, h (y from the top row) */
  sc: [number, number, number, number]
  seed: number
  reveal: number
}

export class GLTextLayer {
  /** key of the text set drawn into the textures ('' = none) */
  key = ''
  /** the scene's text array last checked (reference): unchanged → nothing to do */
  src: readonly TextOverlay[] | null = null
  srcHands: Record<string, string> | null = null
  /** key waiting for its fonts, and whether they have arrived */
  fontKey = ''
  fontOk = false
  rect: [number, number, number, number] = [0, 0, 1, 1]
  w = 0
  h = 0
  albedo: WebGLTexture | null = null
  emissive: WebGLTexture | null = null
  aux: WebGLTexture | null = null
  shade: WebGLTexture | null = null
  private fbo: WebGLFramebuffer | null = null
  boxes: Box[] = []
  /** texture bytes held (test / stats) */
  bytes = 0

  constructor(private gl: WebGL2RenderingContext) {}

  get drawable(): boolean { return !!this.albedo && this.key !== '' }

  /** free the box canvases' textures (the layer itself stays) */
  dropBoxes(): void {
    for (const b of this.boxes) if (b.tex) this.gl.deleteTexture(b.tex)
    this.boxes = []
  }

  freeTargets(): void {
    const gl = this.gl
    for (const t of [this.albedo, this.emissive, this.aux]) if (t) gl.deleteTexture(t)
    if (this.fbo) gl.deleteFramebuffer(this.fbo)
    this.albedo = this.emissive = this.aux = null
    this.fbo = null
    this.bytes = this.shade ? SHADE_W * SHADE_H * 1.34 : 0
  }

  dispose(): void {
    this.dropBoxes()
    this.freeTargets()
    if (this.shade) this.gl.deleteTexture(this.shade)
    this.shade = null
    this.bytes = 0
    this.key = ''
  }

  /** (re)allocate the targets: albedo always, emissive / aux only when an overlay needs them */
  alloc(w: number, h: number, emissive: boolean, aux: boolean): boolean {
    const gl = this.gl
    this.freeTargets()
    const mk = () => {
      const t = createTexture(gl, gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      return t
    }
    this.albedo = mk()
    if (emissive) this.emissive = mk()
    if (aux) this.aux = mk()
    this.fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.albedo, 0)
    const bufs: number[] = [gl.COLOR_ATTACHMENT0]
    if (this.emissive) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.emissive, 0); bufs.push(gl.COLOR_ATTACHMENT1) } else bufs.push(gl.NONE)
    if (this.aux) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.aux, 0); bufs.push(gl.COLOR_ATTACHMENT2) } else bufs.push(gl.NONE)
    while (bufs.length && bufs[bufs.length - 1] === gl.NONE) bufs.pop()
    gl.drawBuffers(bufs)
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    if (!ok) { this.freeTargets(); return false }
    this.w = w
    this.h = h
    this.bytes = w * h * 4 * (1 + (emissive ? 1 : 0) + (aux ? 1 : 0)) + (this.shade ? SHADE_W * SHADE_H * 1.34 : 0)
    return true
  }

  get framebuffer(): WebGLFramebuffer | null { return this.fbo }
}

function seedOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return ((h >>> 0) % 997) + 3.7
}

export class TextRenderer {
  private warp: Program
  private shadeProg: Program
  private layers = new Map<TextScene, GLTextLayer>()
  private hands: Record<string, string> = {}
  private shadeFbo: WebGLFramebuffer | null = null

  constructor(private gl: WebGL2RenderingContext) {
    this.warp = new Program(gl, VERT, TEXT_WARP_FRAG)
    this.shadeProg = new Program(gl, VERT, SHADE_FRAG)
    this.warp.use()
    this.warp.i1('uBox', 0)
    this.shadeProg.use()
    this.shadeProg.i1('uSrc', 0)
    this.shadeFbo = gl.createFramebuffer()
  }

  setHands(h: Record<string, string>): void {
    this.hands = h && typeof h === 'object' ? h : {}
  }

  /** the drawable layer of a scene (after prepare), or null */
  get(s: TextScene): GLTextLayer | null {
    const l = this.layers.get(s)
    return l && l.drawable ? l : null
  }

  /** test / stats: layers alive and their bytes */
  stats(): { layers: number; bytes: number; boxes: number; overlays: string[] } {
    let bytes = 0, boxes = 0
    const overlays: string[] = []
    for (const l of this.layers.values()) {
      bytes += l.bytes
      boxes += l.boxes.length
      if (l.drawable) {
        try { for (const e of JSON.parse(l.key) as unknown[][]) overlays.push(String(e[0])) } catch { /* ignore */ }
      }
    }
    return { layers: this.layers.size, bytes, boxes, overlays }
  }

  /**
   * Bring a scene's layer up to date before it is drawn: rebuild when its text set changed (fonts and still
   * permitting), re-warp while a reveal plays. Cheap when nothing changed (a reference check).
   * Leaves the GL state as the scene pass expects it (no blend, no scissor; framebuffer / program / textures
   * are rebound by the caller).
   */
  prepare(s: TextScene, still: { tex: WebGLTexture; w: number; h: number } | null): void {
    const texts = s.texts()
    let l = this.layers.get(s)
    if (!texts.length && !l) return
    if (!l) {
      l = new GLTextLayer(this.gl)
      this.layers.set(s, l)
    }
    if (l.src !== texts || l.srcHands !== this.hands) {
      const list = drawableTexts(texts)
      const key = list.length ? textSetKey(list, this.hands) : ''
      if (key === l.key) {
        l.src = texts
        l.srcHands = this.hands
      } else if (!key) {
        l.dispose()
        l.src = texts
        l.srcHands = this.hands
      } else if (still) {
        if (l.fontKey !== key) {
          l.fontKey = key
          const r = fontsReady(list, this.hands)
          if (r === true) l.fontOk = true
          else {
            l.fontOk = false
            const lay = l
            void r.then(() => { if (lay.fontKey === key) lay.fontOk = true })
          }
        }
        if (l.fontOk) {
          try {
            this.build(l, list, key, still)
          } catch (err) {
            warnOnce('text-build', 'in-scene text build failed', err)
            l.dispose()
            l.key = key
          }
          l.src = texts
          l.srcHands = this.hands
        }
      }
    }
    if (l.boxes.length && l.drawable) this.revealStep(s, l)
  }

  private build(l: GLTextLayer, list: TextOverlay[], key: string, still: { tex: WebGLTexture; w: number; h: number }): void {
    const gl = this.gl
    l.dropBoxes()
    const bounds = textBounds(list)
    if (!bounds) { l.dispose(); return }
    const dens = Math.min(TEXT_DENSITY, Math.max(512, still.w || TEXT_DENSITY))
    const size = layerSize(bounds, dens)
    const mats = list.map(t => textMaterial(t))
    const needE = mats.some(m => m.fx === 4)
    const needX = mats.some(m => m.fx === 1 || m.fx === 2 || m.lightOnly)
    if (!l.alloc(size.w, size.h, needE, needX)) throw new Error('text layer framebuffer incomplete')
    l.rect = bounds
    l.key = key
    const d = size.density
    const toPx = (p: Pt): Pt => [(p[0] - bounds[0]) * d, (p[1] - bounds[1]) * d * 0.75]
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!
      const mat = mats[i]!
      const q = t.quad as Pt[]
      const inv = quadToSquare(q)
      if (!inv) continue
      const [bw, bh] = quadSize(q, d, d * 0.75)
      if (bw < 1 || bh < 1) continue
      const r = rasterizeBox(t, mat, fontFamilyOf(t.hand, this.hands), bw, bh)
      if (!r) continue
      // scissor: the canvas (quad + its pad) projected into the layer
      const ex = r.padX / r.innerW
      const ey = r.padY / r.innerH
      const sq = squareToQuad(q[0]!, q[1]!, q[2]!, q[3]!)
      const corners: Pt[] = ([[-ex, -ey], [1 + ex, -ey], [1 + ex, 1 + ey], [-ex, 1 + ey]] as Pt[]).map(([u, v]) => toPx(applyHomography(sq, u, v)))
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const [x, y] of corners) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) { x0 = 0; y0 = 0; x1 = size.w; y1 = size.h; break }
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      }
      const sx = Math.max(0, Math.floor(x0) - 1), sy = Math.max(0, Math.floor(y0) - 1)
      const sw = Math.min(size.w, Math.ceil(x1) + 1) - sx, sh = Math.min(size.h, Math.ceil(y1) + 1) - sy
      if (sw <= 0 || sh <= 0) continue
      const tex = createTexture(gl, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, r.canvas)
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL)
      gl.generateMipmap(gl.TEXTURE_2D)
      l.boxes.push({ t, mat, inv, r, tex, sc: [sx, sy, sw, sh], seed: seedOf(t.id), reveal: -1 })
    }
    this.buildShade(l, still)
    this.warpAll(l, null)
    if (!l.boxes.some(b => revealSec(b.t) > 0)) l.dropBoxes()
  }

  /** re-warp while a write-on plays; free the boxes once every reveal has finished */
  private revealStep(s: TextScene, l: GLTextLayer): void {
    const rev = s.textReveal
    let changed = false
    let pending = false
    for (const b of l.boxes) {
      if (revealSec(b.t) <= 0) continue
      const p = rev ? rev(b.t) : 1
      if (p !== b.reveal) changed = true
      if (p < 1) pending = true
    }
    if (changed) this.warpAll(l, rev)
    if (!pending) l.dropBoxes()
  }

  private warpAll(l: GLTextLayer, rev: ((t: TextOverlay) => number) | null): void {
    const gl = this.gl
    const fbo = l.framebuffer
    if (!fbo) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, l.w, l.h)
    gl.disable(gl.SCISSOR_TEST)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const p = this.warp
    p.use()
    p.f4('uRect', l.rect[0], l.rect[1], l.rect[2], l.rect[3])
    p.f2('uSize', l.w, l.h)
    gl.activeTexture(gl.TEXTURE0)
    for (const b of l.boxes) {
      if (!b.tex) continue
      const prog = revealSec(b.t) > 0 ? (rev ? rev(b.t) : 1) : 1
      b.reveal = prog
      if (prog <= 0) continue
      const { r, mat } = b
      gl.scissor(b.sc[0], b.sc[1], b.sc[2], b.sc[3])
      gl.bindTexture(gl.TEXTURE_2D, b.tex)
      p.m3('uInv', b.inv)
      p.f4('uBoxMap', r.innerW / r.w, r.innerH / r.h, r.padX / r.w, r.padY / r.h)
      p.f2('uBoxPx', r.w, r.h)
      p.f1('uEm', r.em)
      p.f1('uTexelPx', r.texelPx)
      p.f4('uInk', mat.ink[0], mat.ink[1], mat.ink[2], mat.ink[3])
      p.f4('uBg', mat.bg[0], mat.bg[1], mat.bg[2], mat.bg[3])
      p.f4('uFx', mat.fx, mat.wear, mat.lightOnly ? 1 : 0, prog)
      p.f1('uMaxA', mat.maxAlpha)
      p.f1('uSeed', b.seed)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.disable(gl.BLEND)
    gl.disable(gl.SCISSOR_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  private buildShade(l: GLTextLayer, still: { tex: WebGLTexture }): void {
    if (l.shade) return
    const gl = this.gl
    const tex = createTexture(gl, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SHADE_W, SHADE_H, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.deleteTexture(tex)
      return
    }
    gl.viewport(0, 0, SHADE_W, SHADE_H)
    const p = this.shadeProg
    p.use()
    p.f2('uSize', SHADE_W, SHADE_H)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, still.tex)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    l.shade = tex
    l.bytes += SHADE_W * SHADE_H * 1.34
  }

  /** release a scene's layer (scene forgotten) */
  forget(s: TextScene): void {
    const l = this.layers.get(s)
    if (!l) return
    l.dispose()
    this.layers.delete(s)
  }

  /** drop layers of scenes that were disposed without a forget() */
  sweep(): void {
    for (const s of [...this.layers.keys()]) if (s.disposed) this.forget(s)
  }

  /** the context was lost: every texture is gone already */
  lose(): void {
    this.layers.clear()
  }

  dispose(): void {
    for (const l of this.layers.values()) l.dispose()
    this.layers.clear()
    this.warp.dispose()
    this.shadeProg.dispose()
    if (this.shadeFbo) this.gl.deleteFramebuffer(this.shadeFbo)
    this.shadeFbo = null
  }
}
