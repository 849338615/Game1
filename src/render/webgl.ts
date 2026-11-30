/**
 * WebGL2 backend: scene passes into two FBOs the size of the picture window, one post pass into that window of the
 * canvas. The window is the whole canvas unless the frame has side gutters (phones in landscape, fit.ts): then the
 * gutters are cleared to the gutter colour, and every pass (parallax, dissolves, turns, walk zooms, CCTV, flash images,
 * effects, vignette) works in window coordinates exactly as it does full screen on a 4:3 screen. In-scene text is
 * drawn inside the scene pass from per-scene frame-space text layers (gltext.ts).
 */
import { backingSize, edgeFade, fitUniform, frameWindow, GUTTER_RGB, windowFit, type Fit } from './fit'
import { Program, solidTexture, createTexture, Target } from './gl'
import { ImageStore, type Decoded, type ImageKind } from './images'
import { warnOnce } from './log'
import { OVERSCAN_ZOOM } from './parallax'
import { regionMapping, type Backend, type FrameState, type Scene } from './scene'
import { splitViewport } from './cctv'
import { TextRenderer } from './gltext'
import { POST_FRAG, SCENE_FRAG, VERT } from './shaders'
import type { VideoEntry, VideoPool } from './video'

/** LayerSet.pack options, reused every frame (no per-frame object) */
const PACK_LOW = { low: true } as const
const PACK_HIGH = { low: false } as const

interface GLTex { tex: WebGLTexture; w: number; h: number }
/** a quadrant viewport for split CCTV (GL pixels, bottom-left origin): the scene fills it with no cover crop */
interface SceneViewport { x: number; y: number; w: number; h: number }
interface VidTex { tex: WebGLTexture; serial: number; uploaded: boolean; mediaTime: number; w: number; h: number }

export class GLBackend implements Backend {
  readonly kind = 'webgl2' as const
  readonly drawsText = true
  readonly images: ImageStore<GLTex>
  onLost?: (lost: boolean) => void

  private gl!: WebGL2RenderingContext
  private canvas!: HTMLCanvasElement
  private pool!: VideoPool
  private sceneProg!: Program
  private postProg!: Program
  private vao: WebGLVertexArrayObject | null = null
  private vbo: WebGLBuffer | null = null
  private targets: Target[] = []
  private neutral!: WebGLTexture
  private flatMap!: WebGLTexture
  private clear0!: WebGLTexture
  private text: TextRenderer | null = null
  private hands: Record<string, string> = {}
  private vids = new Map<VideoEntry, VidTex>()
  private maxTex = 4096
  private maxW = 2560
  private lost = false
  private testMode = false
  private bw = 1
  private bh = 1
  private cssW = 1
  private cssH = 1
  /** the picture window in backing px (x0, y0 from the top, w, h) and the fit relative to it (fit.ts windowFit) */
  private win: [number, number, number, number] = [0, 0, 1, 1]
  private winFit: Fit = { w: 1, h: 1, fw: 1, fh: 1, ox: 0, oy: 0 }
  private winKey = ''
  private sweepAt = 0
  private lastProbe: { mean: number; max: number } | null = null
  private listeners: (() => void)[] = []

  constructor() {
    this.images = new ImageStore<GLTex>({
      upload: (img, kind) => this.upload(img, kind),
      destroy: v => { if (!this.lost && this.gl) this.gl.deleteTexture(v.tex) },
      maxSize: () => this.maxTex,
    })
  }

  init(canvas: HTMLCanvasElement, _layer: HTMLElement, pool: VideoPool, opts: { testMode: boolean; hands?: Record<string, string> }): void {
    this.canvas = canvas
    this.pool = pool
    this.testMode = opts.testMode
    this.hands = opts.hands ?? {}
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
      preserveDrawingBuffer: opts.testMode, powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL2 unavailable')
    this.gl = gl
    this.setup()
    const onLost = (e: Event) => {
      e.preventDefault()
      this.lost = true
      warnOnce('ctx-lost', 'WebGL context lost')
      this.onLost?.(true)
    }
    const onRestored = () => {
      this.lost = false
      this.vids.clear()
      this.targets = []
      this.text?.lose()
      this.text = null
      this.images.forgetAll()
      try {
        this.setup()
        this.resize(this.cssW, this.cssH, 0, 0)
        this.onLost?.(false)
      } catch (err) {
        warnOnce('ctx-restore', 'WebGL context restore failed', err)
      }
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    this.listeners.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
    })
  }

  private setup(): void {
    const gl = this.gl
    this.maxTex = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number || 4096)
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null
    this.maxW = Math.min(2560, vp ? vp[0]! : 4096, this.maxTex)
    this.sceneProg = new Program(gl, VERT, SCENE_FRAG)
    this.postProg = new Program(gl, VERT, POST_FRAG)
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    this.vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    this.neutral = solidTexture(gl, [58, 62, 70, 255])
    this.flatMap = solidTexture(gl, [128, 128, 128, 255])
    this.clear0 = solidTexture(gl, [0, 0, 0, 0])
    this.targets = [new Target(gl), new Target(gl)]
    this.text = new TextRenderer(gl)
    this.text.setHands(this.hands)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    const s = this.sceneProg
    s.use()
    const units: [string, number][] = [
      ['uBase', 0], ['uDepth', 1], ['uLoop', 2], ['uOver', 3], ['uDarkImg', 4], ['uAmb', 5], ['uLo0', 6], ['uLo1', 7], ['uLo2', 8], ['uLo3', 9],
      ['uTxtA', 10], ['uTxtE', 11], ['uTxtX', 12], ['uShade', 13],
    ]
    for (const [n, u] of units) s.i1(n, u)
    const p = this.postProg
    p.use()
    p.i1('uA', 0)
    p.i1('uB', 1)
    p.i1('uFlash', 2)
  }

  /** hand id → font family for in-scene text */
  setHands(h: Record<string, string>): void {
    this.hands = h ?? {}
    this.text?.setHands(this.hands)
  }

  /** test / stats: in-scene text layers */
  textStats(): { layers: number; bytes: number; boxes: number; overlays: string[] } | null {
    return this.text ? this.text.stats() : null
  }

  /** max backing width (device px) */
  get maxWidth(): number { return this.maxW }

  resize(cssW: number, cssH: number, dpr: number, scale: number): void {
    if (cssW > 0) this.cssW = cssW
    if (cssH > 0) this.cssH = cssH
    if (dpr > 0 && scale > 0) {
      const [w, h] = backingSize(this.cssW, this.cssH, dpr, scale, this.maxW, this.maxTex)
      this.bw = w
      this.bh = h
    }
    if (this.canvas.width !== this.bw) this.canvas.width = this.bw
    if (this.canvas.height !== this.bh) this.canvas.height = this.bh
    // the targets follow the picture window (sized in draw)
    this.winKey = ''
  }

  /**
   * The picture window of this frame's fit in backing px (rounded to whole pixels), the fit relative to it, and the
   * targets sized to it.
   */
  private updateWindow(fit: Fit): void {
    const key = `${fit.w}|${fit.h}|${fit.fw}|${fit.fh}|${fit.ox}|${fit.oy}|${this.bw}|${this.bh}`
    if (key === this.winKey) return
    this.winKey = key
    const rx = this.bw / Math.max(1e-6, fit.w)
    const ry = this.bh / Math.max(1e-6, fit.h)
    const [cx0, cy0, cx1, cy1] = frameWindow(fit)
    const x0 = Math.min(this.bw - 1, Math.max(0, Math.round(cx0 * rx)))
    const y0 = Math.min(this.bh - 1, Math.max(0, Math.round(cy0 * ry)))
    const x1 = Math.max(x0 + 1, Math.min(this.bw, Math.round(cx1 * rx)))
    const y1 = Math.max(y0 + 1, Math.min(this.bh, Math.round(cy1 * ry)))
    this.win = [x0, y0, x1 - x0, y1 - y0]
    // the exact (rounded) window in CSS px, so the picture lines up with frameToScreen to within a device pixel; a
    // window covering the whole canvas (cover fit: iPad, 4:3) uses the fit itself, bit for bit as before
    const full = x0 === 0 && y0 === 0 && x1 === this.bw && y1 === this.bh
    this.winFit = full ? { ...fit } : windowFit(fit, [x0 / rx, y0 / ry, x1 / rx, y1 / ry])
    if (!this.lost) for (const t of this.targets) t.resize(x1 - x0, y1 - y0)
  }

  /** test / stats: the picture window in backing px [x0, y0 from the top, w, h] */
  windowPx(): [number, number, number, number] { return [...this.win] }

  backing(): [number, number] { return [this.bw, this.bh] }

  private upload(img: Decoded, kind: ImageKind): { value: GLTex; bytes: number } | null {
    if (this.lost) return null
    const gl = this.gl
    const w = (img as ImageBitmap).width || (img as HTMLImageElement).naturalWidth
    const h = (img as ImageBitmap).height || (img as HTMLImageElement).naturalHeight
    if (!w || !h) return null
    const tex = createTexture(gl, gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, kind === 'map' ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL)
    for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { /* clear stale errors */ }
    let bytes = w * h * 4
    if (kind === 'map') {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img)
      bytes = w * h
      if (gl.getError() !== gl.NO_ERROR) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img)
        bytes = w * h * 4
      }
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img)
    }
    if (gl.getError() !== gl.NO_ERROR) {
      gl.deleteTexture(tex)
      return null
    }
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL)
    return { value: { tex, w, h }, bytes }
  }

  private vidTex(e: VideoEntry): VidTex {
    let v = this.vids.get(e)
    if (!v) {
      v = { tex: createTexture(this.gl, this.gl.LINEAR), serial: -1, uploaded: false, mediaTime: 0, w: 0, h: 0 }
      this.vids.set(e, v)
    }
    return v
  }

  private uploadVideo(e: VideoEntry): VidTex {
    const v = this.vidTex(e)
    const el = e.el
    if (e.state === 'error' || el.readyState < 2 || el.videoWidth === 0) return v
    if (v.uploaded && v.serial === e.frameSerial) return v
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, v.tex)
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, el)
      v.uploaded = true
      v.serial = e.frameSerial
      v.mediaTime = e.frameSerial > 0 ? e.mediaTime : el.currentTime
      v.w = el.videoWidth
      v.h = el.videoHeight
    } catch (err) {
      warnOnce('vupload:' + e.path, `video frame upload failed: ${e.path}`, err)
    }
    return v
  }

  videoReady(e: VideoEntry): boolean {
    const v = this.vids.get(e)
    return !!v && v.uploaded
  }

  videoMediaTime(e: VideoEntry): number {
    return this.vids.get(e)?.mediaTime ?? 0
  }

  forget(scene: Scene): void {
    // video textures are swept against the pool; images are owned by the store; text layers are per scene
    if (!this.lost) this.text?.forget(scene)
  }

  draw(f: FrameState): void {
    if (this.lost || !this.gl) return
    const gl = this.gl
    if (gl.isContextLost()) return
    this.updateWindow(f.fit)
    const needB = !!f.b && (f.slide || f.mix > 0.0001)
    const split = f.split && f.a ? f.split : null
    for (const s of [...(split ?? [f.a]), needB ? f.b : null]) {
      if (!s) continue
      for (const e of s.videos()) this.uploadVideo(e)
    }
    gl.bindVertexArray(this.vao)
    // in-scene text layers: (re)built only when a scene's text set changes, re-warped while a reveal plays
    if (this.text && !split) {
      for (const s of [f.a, needB ? f.b : null]) {
        if (!s || s.disposed) continue
        const st = s.still?.value as GLTex | null | undefined
        this.text.prepare(s, s.baseVideo ? null : st ?? null)
      }
    }
    if (split) this.renderSplit(split, this.targets[0]!, f)
    else if (f.a) this.renderScene(f.a, this.targets[0]!, f)
    if (needB && f.b) this.renderScene(f.b, this.targets[1]!, f)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    const [wx, wy, ww, wh] = this.win
    // the gutter colour follows the white flash, fades and the picture's brightness as the picture does
    const fx = f.fx
    const gk = (1 - Math.min(1, Math.max(0, fx.fade)))
    const white = Math.min(1, Math.max(0, fx.white))
    const gut = GUTTER_RGB.map(c => (c * f.bright + (1 - c * f.bright) * white) * gk) as [number, number, number]
    if (ww !== this.bw || wh !== this.bh) {
      gl.disable(gl.SCISSOR_TEST)
      gl.clearColor(gut[0], gut[1], gut[2], 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    // GL window y grows upwards
    gl.viewport(wx, this.bh - wy - wh, ww, wh)
    const p = this.postProg
    p.use()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, f.a ? this.targets[0]!.tex : this.neutral)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, needB ? this.targets[1]!.tex : this.neutral)
    gl.activeTexture(gl.TEXTURE2)
    const flashTex = (f.flash?.img.value as GLTex | null | undefined)?.tex
    gl.bindTexture(gl.TEXTURE_2D, flashTex ?? this.neutral)
    p.f2('uRes', ww, wh)
    p.f1('uAspect', this.winFit.w / this.winFit.h)
    p.i1('uHasA', f.a ? 1 : 0)
    p.i1('uHasB', needB ? 1 : 0)
    p.i1('uSlide', f.slide ? 1 : 0)
    p.f1('uMix', f.mix)
    p.f2('uOffA', f.offA[0], f.offA[1])
    p.f2('uOffB', f.offB[0], f.offB[1])
    p.f1('uZoomA', f.zoomA)
    p.f1('uZoomB', f.zoomB)
    p.f1('uRollA', f.rollA)
    p.f1('uRollB', f.rollB)
    p.f2('uBlur', f.blur[0], f.blur[1])
    p.f1('uRadial', f.radial)
    p.f2('uRadC', f.radialC[0], f.radialC[1])
    p.f1('uBright', f.bright)
    p.f4('uFx1', f.fx.white, f.fx.fade, f.fx.glitch, f.fx.heart)
    p.f4('uFx2', f.fx.shakeX, f.fx.shakeY, f.fx.breath, f.fx.breathT)
    p.f1('uFlashA', flashTex ? (f.flash?.alpha ?? 0) : 0)
    const fu = fitUniform(this.winFit)
    p.f4('uFlashFit', fu[0], fu[1], fu[2], fu[3])
    const ef = edgeFade(f.fit)
    p.f2('uEdge', ef[0], ef[1])
    p.f3('uGutter', gut[0], gut[1], gut[2])
    p.f1('uCctv', f.cctv)
    p.f1('uStatic', f.cctvStatic)
    p.f3('uPost', f.post.grain, f.post.vignette, f.post.chroma)
    p.f1('uTime', f.time)
    p.f1('uFrame', f.frame % 4096)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)

    if (this.testMode) this.lastProbe = this.readProbe()
    if (f.now > this.sweepAt) {
      this.sweepAt = f.now + 1000
      this.text?.sweep()
      for (const [e, v] of this.vids) {
        if (this.pool.get(e.path) !== e) {
          gl.deleteTexture(v.tex)
          this.vids.delete(e)
        }
      }
    }
  }

  /** split CCTV monitor: clear target A to black and draw each feed into its quadrant (4:3, contained) */
  private renderSplit(quads: (Scene | null)[], t: Target, f: FrameState): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo)
    gl.viewport(0, 0, t.w, t.h)
    gl.disable(gl.SCISSOR_TEST)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST)
    const gap = Math.max(2, Math.round(t.h * 0.006))
    for (let i = 0; i < 4; i++) {
      const s = quads[i]
      if (!s) continue
      const [x, yTop, w, h] = splitViewport(i, t.w, t.h, gap)
      // GL window y grows upwards; splitViewport measures from the top
      const vp = { x, y: t.h - yTop - h, w, h }
      gl.scissor(vp.x, vp.y, vp.w, vp.h)
      this.renderScene(s, t, f, vp)
    }
    gl.disable(gl.SCISSOR_TEST)
  }

  private renderScene(s: Scene, t: Target, f: FrameState, vp?: SceneViewport): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo)
    if (vp) gl.viewport(vp.x, vp.y, vp.w, vp.h)
    else gl.viewport(0, 0, t.w, t.h)
    const p = this.sceneProg
    p.use()
    if (vp) {
      p.f4('uFit', 1, 1, 0, 0)
      p.f1('uZoom', 1)
      p.f2('uPar', 0, 0)
    } else {
      const fu = fitUniform(this.winFit)
      p.f4('uFit', fu[0], fu[1], fu[2], fu[3])
      p.f1('uZoom', OVERSCAN_ZOOM)
      const mul = s.spec.parallax
      p.f2('uPar', f.par[0] * mul, f.par[1] * mul)
    }

    // base
    let baseTex: WebGLTexture = this.neutral
    let useDepth = 0
    if (s.baseVideo) {
      const v = this.vids.get(s.baseVideo)
      if (v?.uploaded) baseTex = v.tex
    } else {
      const st = s.still?.value as GLTex | null | undefined
      if (st) baseTex = st.tex
      const d = s.depth?.value as GLTex | null | undefined
      if (d) useDepth = 1
    }
    this.bind(0, baseTex)
    this.bind(1, useDepth ? (s.depth!.value as GLTex).tex : this.flatMap)
    p.i1('uUseDepth', useDepth)

    // loop (masked region)
    let loopA = 0
    if (s.loop && s.spec.loop) {
      const v = this.vids.get(s.loop)
      if (v?.uploaded && s.loopAlpha > 0.001) {
        const m = regionMapping(s.spec.loop.region, v.w, v.h)
        this.bind(2, v.tex)
        p.f4('uLoopRect', m.rect[0], m.rect[1], m.rect[2], m.rect[3])
        p.f4('uLoopMap', m.map[0], m.map[1], m.map[2], m.map[3])
        p.f2('uLoopFeather', m.feather[0], m.feather[1])
        loopA = s.loopAlpha
      }
    }
    if (!loopA) this.bind(2, this.neutral)
    p.f1('uLoopA', loopA)

    // overlay clip
    let overA = 0
    let overDark = 0
    const ov = s.activeOverlay()
    if (ov) {
      const v = this.vids.get(ov.entry)
      if (v?.uploaded && ov.alpha > 0.001) {
        const m = regionMapping(ov.region, v.w, v.h)
        this.bind(3, v.tex)
        p.f4('uOverRect', m.rect[0], m.rect[1], m.rect[2], m.rect[3])
        p.f4('uOverMap', m.map[0], m.map[1], m.map[2], m.map[3])
        p.f2('uOverFeather', m.feather[0], m.feather[1])
        overA = ov.alpha
        overDark = ov.dark ? 1 : 0
      }
    }
    if (!overA) this.bind(3, this.neutral)
    p.f1('uOverA', overA)
    p.i1('uOverDark', overDark)

    // darkness
    const dk = s.darkness()
    p.i1('uDark', dk.mode)
    p.f1('uDarkLevel', dk.level)
    p.f1('uDarkMix', dk.mix)
    p.f1('uGlow', dk.mode !== 0 ? dk.glow : 0)
    const di = dk.mode === 2 ? (s.darkImg?.value as GLTex | null | undefined) : null
    this.bind(4, di ? di.tex : this.neutral)
    const amb = dk.mode !== 0 ? (s.amb?.value as GLTex | null | undefined) : null
    this.bind(5, amb ? amb.tex : this.flatMap)
    p.f1('uHasAmb', amb ? 1 : 0)

    // light-only edits
    let n = 0
    if (!s.baseVideo) {
      for (const h of s.lo) {
        const v = h.value as GLTex | null
        if (!v || n >= 4) continue
        this.bind(6 + n, v.tex)
        n++
      }
    }
    for (let i = n; i < 4; i++) this.bind(6 + i, this.neutral)
    p.i1('uLoCount', n)

    // procedural layers (never on clip scenes or in CCTV mode)
    const L = !s.baseVideo && f.cctv < 0.5 && s.layers.size ? s.layers.pack(f.now / 1000, f.quality === 'low' ? PACK_LOW : PACK_HIGH) : null
    if (L && L.count > 0) {
      p.i1('uLCount', L.count)
      p.f4v('uLRect', L.rect)
      p.f4v('uLCol', L.col)
      p.f4v('uLP', L.p)
    } else {
      p.i1('uLCount', 0)
    }
    p.f1('uNoise', s.noise)

    // in-scene text (none in split CCTV quadrants)
    const tl = !vp && this.text ? this.text.get(s) : null
    if (tl) {
      this.bind(10, tl.albedo!)
      this.bind(11, tl.emissive ?? this.clear0)
      this.bind(12, tl.aux ?? this.clear0)
      this.bind(13, tl.shade ?? this.flatMap)
      p.f4('uTxtRect', tl.rect[0], tl.rect[1], tl.rect[2], tl.rect[3])
      p.f4('uTxtOn', 1, tl.emissive ? 1 : 0, tl.aux ? 1 : 0, tl.shade ? 1 : 0)
      p.f2('uTxtTexel', 1 / tl.w, 1 / tl.h)
    } else {
      this.bind(10, this.clear0)
      this.bind(11, this.clear0)
      this.bind(12, this.clear0)
      this.bind(13, this.flatMap)
      p.f4('uTxtOn', 0, 0, 0, 0)
    }

    const lit = f.cctv > 0.5
    p.f4('uBeam', f.beam.x, f.beam.y, f.beam.radius, lit ? 0 : f.beam.intensity)
    p.f1('uTime', f.time)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private bind(unit: number, tex: WebGLTexture): void {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
  }

  /** mean / max brightness of 7 rows of the picture window (the gutters are not the picture) */
  private readProbe(): { mean: number; max: number } | null {
    const gl = this.gl
    const rows = 7
    const [wx, wy, w, wh] = this.win
    const buf = new Uint8Array(w * 4)
    let sum = 0
    let max = 0
    let count = 0
    for (let r = 0; r < rows; r++) {
      const y = this.bh - wy - wh + Math.floor(((r + 0.5) / rows) * wh)
      gl.readPixels(wx, y, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf)
      for (let i = 0; i < w; i += 4) {
        const v = (buf[i * 4]! + buf[i * 4 + 1]! + buf[i * 4 + 2]!) / 3
        sum += v
        if (v > max) max = v
        count++
      }
    }
    return { mean: count ? sum / count : 0, max }
  }

  probe(): { mean: number; max: number } | null {
    return this.lastProbe
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
    this.images.clear()
    if (!this.gl || this.lost) return
    const gl = this.gl
    for (const v of this.vids.values()) gl.deleteTexture(v.tex)
    this.vids.clear()
    for (const t of this.targets) t.dispose()
    this.text?.dispose()
    this.text = null
    this.sceneProg.dispose()
    this.postProg.dispose()
    if (this.vbo) gl.deleteBuffer(this.vbo)
    if (this.vao) gl.deleteVertexArray(this.vao)
    gl.deleteTexture(this.neutral)
    gl.deleteTexture(this.flatMap)
    gl.deleteTexture(this.clear0)
  }
}
