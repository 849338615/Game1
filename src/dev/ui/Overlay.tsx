/**
 * Hotspot editor overlay: a full-screen canvas over the game that draws the resolved view's hotspots, exits and
 * turn zones plus the editor drafts, and (in edit mode) takes pointer input for drawing and editing.
 * Areas are mapped with the renderer's frameToScreen every frame, so outlines follow parallax and resizes.
 */
import { useRef } from 'preact/hooks'
import { ZONE_BOTTOM, ZONE_SIDE } from '../../core/zones'
import type { DevController } from '../controller'
import type { EditorEnv, EditorState } from '../editor'
import { areaBounds, areaPoints, handlesOf } from '../geometry'
import type { Pt } from '../types'
import { useFrame, useStore } from './hooks'

const COL = {
  hotspot: '#4cc3ff',
  exit: '#ffa53a',
  locked: '#ff6b6b',
  draft: '#5fe08f',
  zone: '#b48cff',
  frame: 'rgba(255,255,255,0.35)',
}

export function coarsePointer(): boolean {
  try { return window.matchMedia('(pointer: coarse)').matches } catch { return false }
}

export function makeEnv(ctl: DevController): EditorEnv {
  const r = ctl.hooks.renderer
  return {
    toFrame: (x, y) => {
      try {
        const f = r.screenToFrame(x, y)
        return f && Number.isFinite(f[0]) && Number.isFinite(f[1]) ? [f[0], f[1]] : null
      } catch { return null }
    },
    toScreen: (fx, fy) => {
      try {
        const s = r.frameToScreen(fx, fy)
        if (s && Number.isFinite(s[0]) && Number.isFinite(s[1])) return [s[0], s[1]]
      } catch { /* fall through */ }
      return [fx * window.innerWidth, fy * window.innerHeight]
    },
    hitRadius: coarsePointer() ? 22 : 10,
    now: () => performance.now(),
  }
}

function surfaceRect(): { left: number; top: number; w: number; h: number } {
  const el = document.getElementById('game')
  const r = el?.getBoundingClientRect()
  if (r && r.width > 0 && r.height > 0) return { left: r.left, top: r.top, w: r.width, h: r.height }
  return { left: 0, top: 0, w: window.innerWidth, h: window.innerHeight }
}

function pathPoints(ctx: CanvasRenderingContext2D, pts: [number, number][], close = true): void {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  if (close) ctx.closePath()
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.font = '11px ui-monospace, Menlo, monospace'
  const w = ctx.measureText(text).width + 8
  ctx.fillStyle = 'rgba(0,0,0,0.72)'
  ctx.fillRect(x, y, w, 15)
  ctx.fillStyle = color
  ctx.fillText(text, x + 4, y + 11)
}

function draw(ctx: CanvasRenderingContext2D, ctl: DevController, s: EditorState, env: EditorEnv, vw: number, vh: number): void {
  ctx.clearRect(0, 0, vw, vh)
  const scr = (p: Pt | [number, number]) => env.toScreen(p[0], p[1])
  const view = (() => { try { return ctl.hooks.view() } catch { return null } })()

  // frame outline (cover fit: parts of the frame can be off screen) and the optional 10 % grid
  const tl = scr([0, 0])
  const br = scr([1, 1])
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = COL.frame
  ctx.strokeRect(tl[0] + 0.5, tl[1] + 0.5, br[0] - tl[0] - 1, br[1] - tl[1] - 1)
  if (s.showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.setLineDash([])
    ctx.beginPath()
    for (let i = 1; i < 10; i++) {
      const a = scr([i / 10, 0]); const b = scr([i / 10, 1])
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1])
      const c = scr([0, i / 10]); const d = scr([1, i / 10])
      ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1])
    }
    ctx.stroke()
  }
  ctx.setLineDash([])

  // turn zones are screen-relative (src/core/zones.ts): left / right 12 %, bottom 10 % = back
  if (s.showZones && view) {
    const r = surfaceRect()
    const zones: { x: number; y: number; w: number; h: number; text: string }[] = []
    const sideH = r.h * (1 - ZONE_BOTTOM)
    if (view.turns.left) zones.push({ x: r.left, y: r.top, w: r.w * ZONE_SIDE, h: sideH, text: `◀ ${view.turns.left}` })
    if (view.turns.right) zones.push({ x: r.left + r.w * (1 - ZONE_SIDE), y: r.top, w: r.w * ZONE_SIDE, h: sideH, text: `${view.turns.right} ▶` })
    const backTo = view.turns.back ?? (view.kind !== 'scene' ? `back${view.back ? ' ' + view.back : ''}` : null)
    if (backTo) zones.push({ x: r.left, y: r.top + sideH, w: r.w, h: r.h * ZONE_BOTTOM, text: `▼ ${backTo}` })
    for (const z of zones) {
      ctx.fillStyle = 'rgba(180,140,255,0.08)'
      ctx.fillRect(z.x, z.y, z.w, z.h)
      ctx.setLineDash([6, 4])
      ctx.strokeStyle = COL.zone
      ctx.strokeRect(z.x + 0.5, z.y + 0.5, z.w - 1, z.h - 1)
      ctx.setLineDash([])
      const isRight = z.text.endsWith('▶')
      ctx.font = '11px ui-monospace, Menlo, monospace'
      const tw = ctx.measureText(z.text).width + 8
      label(ctx, z.text, isRight ? z.x + z.w - tw - 4 : z.x + 4, z.y + (z.h > 60 ? z.h / 2 - 7 : 4), COL.zone)
    }
  }

  // areas of the resolved view
  if (s.showExisting) {
    for (const e of s.existing) {
      if (ctl.editor.isShadowed(e)) continue
      const pts = areaPoints(e.area).map(scr)
      const col = e.type === 'exit' ? (e.blocked ? COL.locked : COL.exit) : COL.hotspot
      pathPoints(ctx, pts)
      ctx.fillStyle = e.type === 'exit' ? 'rgba(255,165,58,0.08)' : 'rgba(76,195,255,0.08)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = col
      ctx.setLineDash(e.blocked || e.needsLight ? [5, 4] : [])
      ctx.stroke()
      ctx.setLineDash([])
      const b = areaBounds(e.area)
      const [lx, ly] = scr([b[0], b[1]])
      const txt = e.type === 'exit' ? `${e.id} → ${e.to ?? '?'}${e.blocked ? ' [locked]' : ''}` : `${e.id}${e.needsLight ? ' [light]' : ''}`
      label(ctx, txt, lx + 2, ly + 2, col)
    }
  }

  // drafts
  for (const d of s.drafts) {
    const sel = d.key === s.selected
    const pts = areaPoints(d.area).map(scr)
    pathPoints(ctx, pts)
    ctx.fillStyle = sel ? 'rgba(95,224,143,0.2)' : 'rgba(95,224,143,0.1)'
    ctx.fill()
    ctx.lineWidth = sel ? 2.5 : 1.5
    ctx.strokeStyle = COL.draft
    ctx.stroke()
    const b = areaBounds(d.area)
    const [lx, ly] = scr([b[0], b[1]])
    const id = typeof d.fields.id === 'string' && d.fields.id ? d.fields.id : '(no id)'
    label(ctx, `${d.type === 'exit' ? 'exit' : 'hs'} ${id}${d.dirty ? '*' : ''}`, lx + 2, ly + 2, COL.draft)
    if (sel) {
      for (const h of handlesOf(d.area)) {
        const [hx, hy] = scr(h.pt)
        const active = h.kind === 'vertex' && h.index === s.activeVertex
        ctx.lineWidth = 1.5
        ctx.strokeStyle = '#0b0d11'
        ctx.fillStyle = active ? '#ffb347' : h.kind === 'mid' ? 'rgba(255,255,255,0.55)' : '#ffffff'
        if (h.kind === 'corner' || h.kind === 'vertex') {
          ctx.fillRect(hx - 6, hy - 6, 12, 12)
          ctx.strokeRect(hx - 6, hy - 6, 12, 12)
        } else {
          ctx.beginPath()
          ctx.arc(hx, hy, h.kind === 'mid' ? 4.5 : 5.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
      }
    }
  }

  // shape being drawn
  if (s.rect) {
    const a = scr(s.rect.a)
    const b = scr(s.rect.b)
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))
    ctx.setLineDash([])
  }
  if (s.poly.length) {
    const pts = s.poly.map(scr)
    pathPoints(ctx, pts, false)
    if (s.hover && s.tool === 'poly') {
      const h = scr(s.hover)
      ctx.lineTo(h[0], h[1])
    }
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#ffffff'
    ctx.setLineDash([5, 4])
    ctx.stroke()
    ctx.setLineDash([])
    pts.forEach(([x, y], i) => {
      ctx.beginPath()
      ctx.arc(x, y, i === 0 && s.poly.length >= 3 ? 9 : 4, 0, Math.PI * 2)
      ctx.fillStyle = i === 0 ? 'rgba(95,224,143,0.35)' : '#ffffff'
      ctx.fill()
      ctx.strokeStyle = '#0b0d11'
      ctx.stroke()
    })
  }

  // coordinate readout
  if (s.capture && s.hover) {
    const [hx, hy] = scr(s.hover)
    const txt = `${s.hover[0].toFixed(3)}, ${s.hover[1].toFixed(3)}`
    label(ctx, txt, Math.min(hx + 14, vw - 110), Math.max(hy - 26, 2), '#ffffff')
  }
}

export function EditorOverlay({ ctl }: { ctl: DevController }) {
  useStore(ctl.editor)
  const canvas = useRef<HTMLCanvasElement>(null)
  const env = useRef<EditorEnv | null>(null)
  const last = useRef('')
  if (!env.current) env.current = makeEnv(ctl)
  const s = ctl.editor.state

  useFrame(() => {
    const c = canvas.current
    const e = env.current
    if (!c || !e) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = Math.round(vw * dpr)
    const H = Math.round(vh * dpr)
    let resized = false
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; resized = true }
    const tl = e.toScreen(0, 0)
    const br = e.toScreen(1, 1)
    const v = (() => { try { return ctl.hooks.view() } catch { return null } })()
    const sig = `${ctl.editor.version}|${tl[0].toFixed(1)},${tl[1].toFixed(1)},${br[0].toFixed(1)},${br[1].toFixed(1)}|${W}x${H}|${v?.id ?? ''}|${v?.turns.left ?? ''}${v?.turns.right ?? ''}${v?.turns.back ?? ''}`
    if (!resized && sig === last.current) return
    last.current = sig
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw(ctx, ctl, ctl.editor.state, e, vw, vh)
  })

  const onDown = (ev: PointerEvent) => {
    if (!env.current) return
    if (ev.pointerType === 'mouse' && ev.button !== 0) return
    if (ctl.editor.pointerDown(ev.clientX, ev.clientY, env.current)) {
      ev.preventDefault()
      ev.stopPropagation()
      try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId) } catch { /* ignore */ }
    }
  }
  const onMove = (ev: PointerEvent) => {
    if (!env.current) return
    ctl.editor.pointerMove(ev.clientX, ev.clientY, env.current)
  }
  const onUp = (ev: PointerEvent) => {
    if (!env.current) return
    ctl.editor.pointerUp(ev.clientX, ev.clientY, env.current)
  }

  return (
    <canvas
      ref={canvas}
      class={`dv-overlay${s.capture ? ' capture' : ''}`}
      data-dev="overlay"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => ctl.editor.pointerCancel()}
      onContextMenu={(e: Event) => e.preventDefault()}
    />
  )
}
