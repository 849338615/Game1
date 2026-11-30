/**
 * DOM fallback backend (no WebGL2): stills and videos as layered elements, darkness as a cold multiply layer
 * with a CSS-mask hole for the flashlight, light-only edits masked to the beam, no parallax. It reads the
 * same FrameState as the WebGL backend, so every Director feature (turns, transitions, CCTV, effects) works,
 * in a simplified look. The stage covers the picture window (fit.ts frameWindow): with side gutters (phones) the
 * gutters show a backdrop in the gutter colour and the picture's edges fade into it, as in the WebGL backend.
 */
import { assetUrl } from '../core/assets'
import { edgeFade, frameWindow, GUTTER_RGB, windowFit, type Fit } from './fit'
import { ImageStore } from './images'
import { regionMapping, type Backend, type FrameState, type Scene } from './scene'
import { setMask } from './styles'
import type { VideoEntry, VideoPool } from './video'

interface SceneDom {
  root: HTMLDivElement
  frame: HTMLDivElement
  still: HTMLImageElement
  darkImg: HTMLImageElement
  dark: HTMLDivElement
  lo: HTMLImageElement[]
  glow: HTMLDivElement
  baseBox: HTMLDivElement
  loopBox: HTMLDivElement
  overBox: HTMLDivElement
  keys: Record<string, string>
}

const px = (v: number) => `${v.toFixed(1)}px`

export class DomBackend implements Backend {
  readonly kind = 'dom' as const
  readonly images: ImageStore<string>
  private stage!: HTMLDivElement
  private shade!: HTMLDivElement
  private white!: HTMLDivElement
  private vignette!: HTMLDivElement
  private breath!: HTMLDivElement
  private scan!: HTMLDivElement
  private flashImg!: HTMLImageElement
  private grain!: HTMLCanvasElement
  private grainCtx: CanvasRenderingContext2D | null = null
  private grainData: ImageData | null = null
  /** the gutter colour behind the stage, and the picture's side-edge fades into it */
  private backdrop!: HTMLDivElement
  private edgeL!: HTMLDivElement
  private edgeR!: HTMLDivElement
  private pool!: VideoPool
  private doms = new Map<Scene, SceneDom>()
  private order: SceneDom[] = []
  private cssW = 1
  private cssH = 1
  private last: Record<string, string> = {}
  /** this frame's fit relative to the picture window (the stage) */
  private wfit: Fit = { w: 1, h: 1, fw: 1, fh: 1, ox: 0, oy: 0 }

  constructor() {
    this.images = new ImageStore<string>({
      upload: (img, _kind, url) => {
        const w = (img as ImageBitmap).width || (img as HTMLImageElement).naturalWidth || 1
        const h = (img as ImageBitmap).height || (img as HTMLImageElement).naturalHeight || 1
        return { value: url, bytes: w * h * 4 }
      },
      destroy: () => {},
      maxSize: () => 16384,
    })
  }

  init(canvas: HTMLCanvasElement, _layer: HTMLElement, pool: VideoPool): void {
    this.pool = pool
    this.stage = document.createElement('div')
    this.stage.className = 'r7-stage'
    const parent = canvas.parentNode ?? document.body
    this.backdrop = document.createElement('div')
    this.backdrop.className = 'r7-gutter'
    parent.insertBefore(this.backdrop, canvas.parentNode ? canvas : null)
    parent.insertBefore(this.stage, canvas.parentNode ? canvas : null)
    const overlay = (bg: string, extra = '') => {
      const d = document.createElement('div')
      d.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${bg};opacity:0;${extra}`
      return d
    }
    this.scan = overlay('repeating-linear-gradient(0deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 1px, transparent 1px, transparent 3px)')
    this.breath = overlay('radial-gradient(closest-side, rgba(190,205,220,0.5), rgba(190,205,220,0))', 'inset:auto;left:30%;width:40%;height:40%;top:70%;filter:blur(18px);')
    this.flashImg = document.createElement('img')
    this.flashImg.alt = ''
    this.flashImg.style.cssText = 'position:absolute;opacity:0;pointer-events:none;display:none'
    this.vignette = overlay('radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.85) 100%)')
    this.grain = document.createElement('canvas')
    this.grain.width = 320
    this.grain.height = 240
    this.grain.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:overlay;opacity:0.07;image-rendering:auto'
    this.grainCtx = this.grain.getContext('2d')
    this.white = overlay('#fff')
    this.shade = overlay('#000')
    const g = GUTTER_RGB.map(c => Math.round(c * 255)).join(',')
    this.edgeL = overlay(`linear-gradient(to right, rgb(${g}), rgba(${g},0))`, 'inset:0 auto 0 0;width:0')
    this.edgeR = overlay(`linear-gradient(to left, rgb(${g}), rgba(${g},0))`, 'inset:0 0 0 auto;width:0')
    this.stage.append(this.scan, this.breath, this.flashImg, this.vignette, this.grain, this.edgeL, this.edgeR, this.white, this.shade)
  }

  resize(cssW: number, cssH: number): void {
    this.cssW = Math.max(1, cssW)
    this.cssH = Math.max(1, cssH)
  }

  videoReady(e: VideoEntry): boolean {
    return e.state !== 'error' && e.el.readyState >= 2 && e.el.videoWidth > 0
  }

  videoMediaTime(e: VideoEntry): number {
    return e.el.currentTime || 0
  }

  forget(scene: Scene): void {
    const d = this.doms.get(scene)
    if (!d) return
    for (const box of [d.baseBox, d.loopBox, d.overBox]) {
      for (const v of [...box.querySelectorAll('video')]) {
        const entry = this.pool.list().find(e => e.el === v)
        if (entry) this.pool.park(entry)
        else v.remove()
      }
    }
    d.root.remove()
    this.doms.delete(scene)
    this.order = this.order.filter(x => x !== d)
  }

  draw(f: FrameState): void {
    // everything is laid out in the picture window (the stage); fit is relative to it
    const fit = windowFit(f.fit)
    this.wfit = fit
    this.layoutStage(f)
    const needB = !!f.b && (f.slide || f.mix > 0.0001)
    const shown: SceneDom[] = []
    if (f.a) shown.push(this.sceneDom(f.a))
    if (needB && f.b) shown.push(this.sceneDom(f.b))
    // stacking: A below B, everything else hidden
    if (shown.length !== this.order.length || shown.some((d, i) => d !== this.order[i])) {
      for (const d of this.order) if (!shown.includes(d)) d.root.style.display = 'none'
      for (const d of shown) {
        d.root.style.display = ''
        this.stage.insertBefore(d.root, this.scan)
      }
      this.order = shown
    }
    const blurPx = Math.abs(f.blur[0]) * fit.w * 0.22 + Math.abs(f.blur[1]) * fit.h * 0.22 + f.radial * fit.w * 0.12
    if (f.a) this.drawScene(f.a, this.doms.get(f.a)!, f, f.offA, f.zoomA, f.rollA, 1, blurPx)
    if (needB && f.b) this.drawScene(f.b, this.doms.get(f.b)!, f, f.offB, f.zoomB, f.rollB, f.slide ? 1 : f.mix, blurPx)

    const fx = f.fx
    this.set(this.shade, 'opacity', (1 - f.bright * (1 - fx.fade)).toFixed(3))
    this.set(this.white, 'opacity', fx.white.toFixed(3))
    this.set(this.vignette, 'opacity', Math.min(1, f.post.vignette + fx.heart * 0.6).toFixed(3))
    let st = ''
    if (fx.shakeX || fx.shakeY || fx.glitch) {
      const gx = fx.glitch ? (Math.random() - 0.5) * 0.03 * fx.glitch : 0
      st = `translate(${px((fx.shakeX + gx) * fit.w)},${px(fx.shakeY * fit.h)})`
    }
    this.set(this.stage, 'transform', st)
    const cctv = f.cctv > 0.5
    this.set(this.stage, 'filter', cctv ? 'grayscale(1) sepia(0.35) hue-rotate(65deg) saturate(0.7) contrast(1.2) brightness(0.92)' : fx.glitch > 0.3 ? 'hue-rotate(90deg) saturate(1.6)' : '')
    this.set(this.scan, 'opacity', cctv ? '1' : '0')
    // breath puff rising from the bottom
    if (fx.breath > 0.001) {
      const t = fx.breathT
      this.set(this.breath, 'opacity', fx.breath.toFixed(3))
      this.set(this.breath, 'transform', `translateY(${px(-t * fit.h * 0.55)}) scale(${(0.8 + t * 1.2).toFixed(3)})`)
    } else this.set(this.breath, 'opacity', '0')
    // flash image (cover)
    const fl = f.flash?.img.value as string | null | undefined
    if (fl && f.flash) {
      if (this.flashImg.getAttribute('src') !== fl) this.flashImg.src = fl
      this.place(this.flashImg, fit)
      this.flashImg.style.display = ''
      this.set(this.flashImg, 'opacity', f.flash.alpha.toFixed(3))
    } else if (this.flashImg.style.display !== 'none') {
      this.flashImg.style.display = 'none'
    }
    // grain (and CCTV static)
    this.set(this.grain, 'opacity', Math.min(1, (cctv ? 0.22 : 0.07) + f.cctvStatic * 0.8).toFixed(3))
    if (f.frame % 2 === 0) this.noise()
  }

  /** the stage over the picture window, the gutter backdrop and the edge fades */
  private layoutStage(f: FrameState): void {
    const [x0, y0, x1, y1] = frameWindow(f.fit)
    const key = `${x0}|${y0}|${x1}|${y1}|${f.fit.fw}`
    if (this.last['stage'] !== key) {
      this.last['stage'] = key
      Object.assign(this.stage.style, { left: px(x0), top: px(y0), width: px(x1 - x0), height: px(y1 - y0), right: 'auto', bottom: 'auto' })
      const [ew, strength] = edgeFade(f.fit)
      const w = px(ew * (x1 - x0))
      for (const e of [this.edgeL, this.edgeR]) {
        e.style.width = w
        e.style.opacity = strength.toFixed(3)
        e.style.display = strength > 0 ? '' : 'none'
      }
    }
    // the gutters follow the white flash, fades and the picture's brightness as the picture does
    const fx = f.fx
    const k = 1 - Math.min(1, Math.max(0, fx.fade))
    const white = Math.min(1, Math.max(0, fx.white))
    const bg = `rgb(${GUTTER_RGB.map(c => Math.round((c * f.bright + (1 - c * f.bright) * white) * k * 255)).join(',')})`
    if (this.last['gutter'] !== bg) {
      this.last['gutter'] = bg
      this.backdrop.style.background = bg
    }
  }

  private drawScene(s: Scene, d: SceneDom, f: FrameState, off: [number, number], zoom: number, roll: number, opacity: number, blurPx: number): void {
    const fit = this.wfit
    const tr = `translate(${px(off[0] * fit.w)},${px(off[1] * fit.h)}) rotate(${roll.toFixed(4)}rad) scale(${zoom.toFixed(4)})`
    this.key(d, 'tr', tr, () => { d.root.style.transform = tr })
    this.key(d, 'op', opacity.toFixed(3), () => { d.root.style.opacity = opacity.toFixed(3) })
    const filter = blurPx > 0.4 ? `blur(${blurPx.toFixed(1)}px)` : ''
    this.key(d, 'filter', filter, () => { d.root.style.filter = filter })
    const fk = `${fit.fw}|${fit.fh}|${fit.ox}|${fit.oy}`
    this.key(d, 'fit', fk, () => {
      Object.assign(d.frame.style, { left: px(fit.ox), top: px(fit.oy), width: px(fit.fw), height: px(fit.fh) })
    })

    // base: still or full-frame clip
    if (s.baseVideo) {
      this.mount(s.baseVideo, d.baseBox, 'fill')
      d.still.style.display = 'none'
    } else {
      const url = (s.still?.value as string | null | undefined) ?? ''
      this.key(d, 'still', url, () => {
        if (url) { d.still.src = url; d.still.style.display = '' } else d.still.style.display = 'none'
      })
    }
    // loop / overlay boxes
    this.region(d.loopBox, s.loop, s.spec.loop?.region, s.loopAlpha, fit, d, 'loop')
    const ov = s.activeOverlay()
    this.region(d.overBox, ov?.entry ?? null, ov?.region, ov?.alpha ?? 0, fit, d, 'over')

    // darkness + flashlight
    const dk = s.darkness()
    const beam = f.cctv > 0.5 ? 0 : f.beam.intensity
    const bx = f.beam.x * fit.fw
    const by = f.beam.y * fit.fh
    const R = Math.max(1, f.beam.radius * fit.fw)
    const at = `circle ${px(R)} at ${px(bx)} ${px(by)}`
    const hole = beam > 0.01 ? `radial-gradient(${at}, rgba(0,0,0,${(1 - beam).toFixed(3)}) ${px(R * 0.18)}, #000 ${px(R)})` : 'none'
    if (dk.mode === 0) {
      d.dark.style.display = 'none'
      d.darkImg.style.display = 'none'
    } else {
      const k = Math.min(1, Math.max(0, dk.level / 0.9)) * dk.mix
      const c = (lo: number) => Math.round(255 + (lo - 255) * k)
      const bg = `rgb(${c(22)},${c(30)},${c(46)})`
      if (dk.mode === 2 && s.darkImg?.value) {
        d.dark.style.display = 'none'
        const u = s.darkImg.value as string
        if (d.darkImg.getAttribute('src') !== u) d.darkImg.src = u
        d.darkImg.style.display = ''
        this.key(d, 'dmask', hole, () => setMask(d.darkImg, hole))
      } else {
        d.darkImg.style.display = 'none'
        d.dark.style.display = ''
        this.key(d, 'dbg', bg, () => { d.dark.style.background = bg })
        this.key(d, 'dmask', hole, () => setMask(d.dark, hole))
      }
    }
    // light-only edits, revealed inside the beam
    const reveal = beam > 0.01 ? `radial-gradient(${at}, rgba(0,0,0,${beam.toFixed(3)}) ${px(R * 0.18)}, rgba(0,0,0,0) ${px(R)})` : ''
    const urls = s.baseVideo ? [] : s.lo.map(h => h.value as string | null).filter(Boolean) as string[]
    while (d.lo.length < urls.length) {
      const img = document.createElement('img')
      img.alt = ''
      img.style.cssText = 'left:0;top:0;width:100%;height:100%'
      d.frame.insertBefore(img, d.dark)
      d.lo.push(img)
    }
    d.lo.forEach((img, i) => {
      const u = urls[i]
      if (!u || !reveal) { img.style.display = 'none'; return }
      if (img.getAttribute('src') !== u) img.src = u
      img.style.display = ''
      setMask(img, reveal)
    })
    // warm pool of light
    if (beam > 0.01 && dk.mode !== 0) {
      d.glow.style.display = ''
      d.glow.style.background = `radial-gradient(${at}, rgba(255,236,205,${(0.16 * beam).toFixed(3)}), rgba(255,236,205,0))`
    } else d.glow.style.display = 'none'
  }

  private region(box: HTMLDivElement, entry: VideoEntry | null, region: [number, number, number, number] | undefined, alpha: number, fit: Fit, d: SceneDom, k: string): void {
    if (!entry || alpha <= 0.001 || !this.videoReady(entry)) {
      box.style.display = 'none'
      return
    }
    const m = regionMapping(region, entry.el.videoWidth, entry.el.videoHeight)
    const x0 = Math.max(0, m.rect[0]); const y0 = Math.max(0, m.rect[1])
    const x1 = Math.min(1, m.rect[2]); const y1 = Math.min(1, m.rect[3])
    const key = `${m.rect.join(',')}|${fit.fw}|${fit.fh}|${m.full}`
    this.key(d, k + 'box', key, () => {
      Object.assign(box.style, { left: px(x0 * fit.fw), top: px(y0 * fit.fh), width: px((x1 - x0) * fit.fw), height: px((y1 - y0) * fit.fh) })
      const fx = m.rect[0] < 0 ? 0 : (m.feather[0] / (x1 - x0)) * 100
      const fx2 = m.rect[2] > 1 ? 0 : (m.feather[0] / (x1 - x0)) * 100
      const fy = m.rect[1] < 0 ? 0 : (m.feather[1] / (y1 - y0)) * 100
      const fy2 = m.rect[3] > 1 ? 0 : (m.feather[1] / (y1 - y0)) * 100
      const mask = `linear-gradient(to right, transparent 0%, #000 ${fx}%, #000 ${100 - fx2}%, transparent 100%), linear-gradient(to bottom, transparent 0%, #000 ${fy}%, #000 ${100 - fy2}%, transparent 100%)`
      setMask(box, mask)
      const st = box.style as CSSStyleDeclaration & { webkitMaskComposite?: string; maskComposite?: string }
      st.webkitMaskComposite = 'source-in'
      st.maskComposite = 'intersect'
    })
    box.style.display = ''
    box.style.opacity = alpha.toFixed(3)
    this.mount(entry, box, m.full ? 'full' : 'fill', fit)
  }

  /** move a pooled video element into a scene box */
  private mount(entry: VideoEntry, box: HTMLDivElement, mode: 'fill' | 'full', fit?: Fit): void {
    const el = entry.el
    if (el.parentNode !== box) {
      box.appendChild(el)
      if (entry.wantPlay && el.paused) void this.pool.play(entry)
    }
    box.style.display = ''
    let css: string
    if (mode === 'full' && fit) {
      // a full-frame video inside a region box: place the whole frame so the box shows its region
      const boxLeft = parseFloat(box.style.left) || 0
      const boxTop = parseFloat(box.style.top) || 0
      css = `left:${px(-boxLeft)};top:${px(-boxTop)};width:${px(fit.fw)};height:${px(fit.fh)};object-fit:fill`
    } else {
      css = 'left:0;top:0;width:100%;height:100%;object-fit:fill'
    }
    if (el.getAttribute('style') !== css) el.setAttribute('style', css)
  }

  private place(img: HTMLImageElement, fit: Fit): void {
    const key = `${fit.fw}|${fit.fh}|${fit.ox}|${fit.oy}`
    if (this.last['flashfit'] === key) return
    this.last['flashfit'] = key
    Object.assign(img.style, { left: px(fit.ox), top: px(fit.oy), width: px(fit.fw), height: px(fit.fh) })
  }

  private sceneDom(s: Scene): SceneDom {
    let d = this.doms.get(s)
    if (d) return d
    const root = document.createElement('div')
    root.className = 'r7-scene'
    root.style.isolation = 'isolate'
    const frame = document.createElement('div')
    frame.className = 'r7-frame'
    const img = (cls: string) => {
      const i = document.createElement('img')
      i.alt = ''
      i.decoding = 'async'
      i.className = cls
      i.style.cssText = 'left:0;top:0;width:100%;height:100%;display:none'
      return i
    }
    const box = () => {
      const b = document.createElement('div')
      b.style.cssText = 'position:absolute;overflow:hidden;display:none'
      return b
    }
    const still = img('r7-still')
    const baseBox = box()
    baseBox.style.cssText = 'position:absolute;inset:0;overflow:hidden'
    const loopBox = box()
    const overBox = box()
    const darkImg = img('r7-dark-img')
    const dark = document.createElement('div')
    dark.style.cssText = 'position:absolute;inset:0;mix-blend-mode:multiply;display:none'
    const glow = document.createElement('div')
    glow.style.cssText = 'position:absolute;inset:0;mix-blend-mode:screen;display:none'
    frame.append(still, baseBox, loopBox, overBox, darkImg, dark, glow)
    root.appendChild(frame)
    root.style.display = 'none'
    this.stage.insertBefore(root, this.scan)
    d = { root, frame, still, darkImg, dark, lo: [], glow, baseBox, loopBox, overBox, keys: {} }
    this.doms.set(s, d)
    // a missing still shows the neutral dark tone of the frame background
    frame.style.background = '#14161a'
    if (s.spec.still && !s.still?.value) {
      // the store is still loading: point straight at the file so the browser's cache can serve it
      still.src = assetUrl(s.spec.still)
    }
    return d
  }

  private key(d: SceneDom, k: string, v: string, apply: () => void): void {
    if (d.keys[k] === v) return
    d.keys[k] = v
    apply()
  }

  private styleCache = new WeakMap<HTMLElement, Record<string, string>>()

  /** set a style property only when it changed */
  private set(el: HTMLElement, prop: 'opacity' | 'transform' | 'filter', v: string): void {
    let c = this.styleCache.get(el)
    if (!c) this.styleCache.set(el, (c = {}))
    if (c[prop] === v) return
    c[prop] = v
    el.style[prop] = v
  }

  private noise(): void {
    const ctx = this.grainCtx
    if (!ctx) return
    if (!this.grainData) this.grainData = ctx.createImageData(this.grain.width, this.grain.height)
    const data = this.grainData.data
    for (let i = 0; i < data.length; i += 4) {
      const v = (Math.random() * 255) | 0
      data[i] = v
      data[i + 1] = v
      data[i + 2] = v
      data[i + 3] = 255
    }
    ctx.putImageData(this.grainData, 0, 0)
  }

  dispose(): void {
    for (const s of [...this.doms.keys()]) this.forget(s)
    this.stage?.remove()
    this.backdrop?.remove()
    this.images.clear()
  }
}
