/**
 * Finger-writing on ledger paper: each character of the text is shown large as a faint handwriting outline
 * (LXGWWenKai) in a 田字格 box; the player traces it with a finger in ballpoint blue-black. A character is accepted
 * when the ink covers ≥ 55% of the glyph's pixels (both rasterised on small offscreen canvases); then the next.
 * With `fade` (writing from memory), the ink blurs and fades away over 2.4 s after the last character, then resolves.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { TraceState, UIActions } from '../types'
import { fitBox } from '../logic/layout'
import { isShortScreen } from '../logic/screen'
import { fontStack } from '../logic/text'
import { alphaMask, coverage, maskCount, maskPoints, shouldAccept, traceChars } from '../logic/trace'
import { readSafeAreas, useViewport } from '../hooks'
import { uiDebug, warnOnce } from '../store'

interface Props {
  state: TraceState
  actions: UIActions
}

const GUIDE_FONT = 'LXGWWenKai'
/** offscreen scoring resolution */
const N = 96
/** glyph size relative to the box */
const GLYPH = 0.8
/** the scoring pen is fatter than the visible ink so tracing a stroke's centre covers its width */
const SCORE_PEN = 0.095
const INK = 'rgba(24,32,62,0.93)'
/** how long the ink takes to blur away with `fade` (ms) */
export const TRACE_FADE_MS = 2400

/** draw `ch` centred in a size×size box on ctx */
function drawGlyph(ctx: CanvasRenderingContext2D, ch: string, size: number, mode: 'fill' | 'guide'): void {
  const px = size * GLYPH
  ctx.font = `${px}px ${fontStack(GUIDE_FONT)}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(ch)
  const left = m.actualBoundingBoxLeft ?? 0
  const right = m.actualBoundingBoxRight ?? m.width
  const asc = m.actualBoundingBoxAscent ?? px * 0.8
  const desc = m.actualBoundingBoxDescent ?? px * 0.1
  const x = size / 2 - (right - left) / 2 + left
  const y = size / 2 + (asc - desc) / 2
  if (mode === 'fill') {
    ctx.fillStyle = '#000'
    ctx.fillText(ch, x, y)
    return
  }
  ctx.fillStyle = 'rgba(28,36,70,0.075)'
  ctx.fillText(ch, x, y)
  ctx.lineWidth = Math.max(1, size * 0.0045)
  ctx.strokeStyle = 'rgba(28,36,70,0.32)'
  ctx.strokeText(ch, x, y)
}

function canvas2d(c: HTMLCanvasElement | OffscreenCanvas | null, opts?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D | null {
  if (!c) return null
  try {
    return (c as HTMLCanvasElement).getContext('2d', opts) as CanvasRenderingContext2D | null
  } catch {
    return null
  }
}

function waitFonts(text: string): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (!fonts?.load) return Promise.resolve()
  const load = fonts.load(`64px "${GUIDE_FONT}"`, text).then(() => undefined, () => {
    warnOnce('trace-font', `trace font ${GUIDE_FONT} unavailable, using a fallback`)
  })
  return Promise.race([load, new Promise<void>(r => setTimeout(r, 2000))])
}

export function Trace({ state, actions }: Props) {
  const { t } = actions
  const chars = useRef(traceChars(state.text)).current
  const vp = useViewport()
  const [idx, setIdx] = useState(0)
  const [written, setWritten] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [fading, setFading] = useState(false)
  const guideRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const sc = useRef<{
    glyph: Uint8Array
    glyphCount: number
    ink: HTMLCanvasElement
    strokes: number
    pointer: number | null
    last: [number, number] | null
    lastT: number
    width: number
    busy: boolean
  } | null>(null)

  const dpr = Math.min(2, Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1))
  // phones in landscape: the sheet takes the whole screen below the prompt, so the writing box is as big as a finger
  // needs (about 250 px); the ledger bands keep the iPad's proportions (--u from the shorter side)
  const short = isShortScreen(vp.h)
  const sheet = useMemo(() => {
    if (!short) return fitBox(vp.w - 56, vp.h - 150, 1.46, 1100)
    const sa = readSafeAreas()
    const side = Math.max(12, sa.left, sa.right)
    return { w: Math.floor(Math.min(1100, vp.w - side * 2)), h: Math.floor(vp.h - 46 - Math.max(8, sa.top) - Math.max(8, sa.bottom)) }
  }, [vp.w, vp.h, short])
  const unit = short ? Math.min(sheet.w, sheet.h * 1.46) / 100 : sheet.w / 100
  const box = Math.floor(short ? Math.min(sheet.h * 0.8, sheet.w * 0.48) : Math.min(sheet.h * 0.74, sheet.w * 0.47))

  // nothing to write: finish at once
  useEffect(() => {
    if (chars.length === 0) actions.finishTrace(state.key)
  }, [])

  useEffect(() => {
    let alive = true
    void waitFonts(chars.join('')).then(() => { if (alive) setReady(true) })
    return () => { alive = false }
  }, [])

  // prepare the guide and the scoring masks for the current character
  useLayoutEffect(() => {
    if (!ready || idx >= chars.length) return
    const ch = chars[idx]
    const guide = guideRef.current
    const ink = inkRef.current
    if (!guide || !ink) return
    const size = Math.round(box * dpr)
    for (const c of [guide, ink]) {
      c.width = size
      c.height = size
    }
    const g = canvas2d(guide)
    if (g) {
      g.clearRect(0, 0, size, size)
      drawGlyph(g, ch, size, 'guide')
    }
    canvas2d(ink)?.clearRect(0, 0, size, size)
    // offscreen masks
    const gm = document.createElement('canvas')
    gm.width = N
    gm.height = N
    const gctx = canvas2d(gm, { willReadFrequently: true })
    let glyph: Uint8Array = new Uint8Array(N * N)
    if (gctx) {
      drawGlyph(gctx, ch, N, 'fill')
      try { glyph = alphaMask(gctx.getImageData(0, 0, N, N).data) } catch (e) { warnOnce('trace-read', 'trace glyph read failed', e) }
    }
    const inkSmall = document.createElement('canvas')
    inkSmall.width = N
    inkSmall.height = N
    sc.current = { glyph, glyphCount: maskCount(glyph), ink: inkSmall, strokes: 0, pointer: null, last: null, lastT: 0, width: size, busy: false }
    setAccepted(false)
    if (uiDebug.enabled) publishDebug()
  }, [ready, idx, box, dpr])

  /** test hook: glyph pixels of the current character in client coordinates */
  const publishDebug = () => {
    const w = window as Window & { __uiTrace?: unknown }
    w.__uiTrace = {
      index: () => idx,
      samples: (step = 3): [number, number][] => {
        const s = sc.current
        const el = inkRef.current
        if (!s || !el) return []
        const r = el.getBoundingClientRect()
        return maskPoints(s.glyph, N, step).map(([x, y]) => [r.left + ((x + 0.5) / N) * r.width, r.top + ((y + 0.5) / N) * r.height])
      },
    }
  }

  const local = (e: PointerEvent): [number, number] => {
    const el = inkRef.current!
    const r = el.getBoundingClientRect()
    return [(e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height)]
  }

  const segment = (a: [number, number], b: [number, number], speed: number) => {
    const s = sc.current
    const el = inkRef.current
    if (!s || !el) return
    const ctx = canvas2d(el)
    if (ctx) {
      const W = s.width
      // a ballpoint barely varies: slightly thinner when fast
      const width = W * 0.026 * Math.max(0.72, Math.min(1.12, 1.12 - speed * 0.18))
      ctx.strokeStyle = INK
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(a[0] * W, a[1] * W)
      ctx.lineTo(b[0] * W, b[1] * W)
      ctx.stroke()
    }
    const sctx = canvas2d(s.ink)
    if (sctx) {
      sctx.strokeStyle = '#000'
      sctx.lineCap = 'round'
      sctx.lineJoin = 'round'
      sctx.lineWidth = N * SCORE_PEN
      sctx.beginPath()
      sctx.moveTo(a[0] * N, a[1] * N)
      sctx.lineTo(b[0] * N, b[1] * N)
      sctx.stroke()
    }
  }

  const onDown = (e: PointerEvent) => {
    const s = sc.current
    if (!s || s.busy || accepted || s.pointer !== null) return
    e.preventDefault()
    s.pointer = e.pointerId
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId) } catch { /* ignore */ }
    const p = local(e)
    s.last = p
    s.lastT = performance.now()
    segment(p, [p[0] + 0.0005, p[1] + 0.0005], 0)
  }

  const onMove = (e: PointerEvent) => {
    const s = sc.current
    if (!s || s.pointer !== e.pointerId || !s.last) return
    e.preventDefault()
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
    const list = evs.length ? evs : [e]
    for (const ev of list) {
      const p = local(ev)
      const now = performance.now()
      const dist = Math.hypot(p[0] - s.last[0], p[1] - s.last[1]) * box
      const speed = dist / Math.max(1, now - s.lastT)
      segment(s.last, p, speed)
      s.last = p
      s.lastT = now
    }
  }

  const onUp = (e: PointerEvent) => {
    const s = sc.current
    if (!s || s.pointer !== e.pointerId) return
    s.pointer = null
    s.last = null
    s.strokes++
    let cov = 0
    const sctx = canvas2d(s.ink, { willReadFrequently: true })
    if (sctx) {
      try { cov = coverage(s.glyph, alphaMask(sctx.getImageData(0, 0, N, N).data, 10)) } catch (err) { warnOnce('trace-ink', 'trace ink read failed', err) }
    }
    const ok = shouldAccept(cov, s.strokes, s.glyphCount)
    if (uiDebug.enabled) {
      const w = window as Window & { __uiTraceCoverage?: number; __uiTraceLog?: { index: number; cov: number; strokes: number }[] }
      w.__uiTraceCoverage = cov
      if (ok) (w.__uiTraceLog ??= []).push({ index: idx, cov, strokes: s.strokes })
    }
    if (ok) accept()
  }

  const accept = () => {
    const s = sc.current
    if (!s || s.busy) return
    s.busy = true
    let snap = ''
    try { snap = inkRef.current?.toDataURL('image/png') ?? '' } catch { /* tainted or unsupported: keep an empty cell */ }
    setAccepted(true)
    setWritten(w => { const out = w.slice(); out[idx] = snap; return out })
    const last = idx >= chars.length - 1
    const leave = () => {
      setLeaving(true)
      setTimeout(() => actions.finishTrace(state.key), 700)
    }
    setTimeout(() => {
      if (!last) setIdx(i => i + 1)
      else if (state.fade) {
        // the ink blurs away, then the sheet leaves
        setFading(true)
        setTimeout(leave, TRACE_FADE_MS)
      } else leave()
    }, last ? 900 : 560)
  }

  const clear = (e: Event) => {
    e.stopPropagation()
    const s = sc.current
    if (!s || s.busy) return
    s.strokes = 0
    const el = inkRef.current
    if (el) canvas2d(el)?.clearRect(0, 0, el.width, el.height)
    canvas2d(s.ink)?.clearRect(0, 0, N, N)
  }

  const cell = Math.max(28, Math.min(sheet.h * 0.12, (sheet.w * 0.36) / Math.max(4, chars.length)))

  return (
    <div class={`ui-trace${leaving ? ' leaving' : ''}${fading ? ' fading' : ''}`} role="dialog" data-ui="trace" data-fading={fading ? '1' : undefined}>
      <p class="ui-trace-prompt">{state.prompt ?? t('trace.prompt')}</p>
      <div class="ui-trace-sheet" style={{ width: `${sheet.w}px`, height: `${sheet.h}px`, '--u': `${unit}px` }}>
        <div class="ui-trace-ledger">
          <div class="ui-trace-head" />
          <div class="ui-trace-rows" />
          <div class="ui-trace-cells" style={{ '--cell': `${cell}px` }}>
            {chars.map((_, i) => (
              <span key={i} class={`ui-trace-cell${i === idx && !leaving ? ' current' : ''}${written[i] ? ' done' : ''}`} data-ui="trace-cell">
                {written[i] ? <img src={written[i]} alt="" draggable={false} /> : null}
              </span>
            ))}
          </div>
        </div>
        <div class={`ui-trace-box${accepted ? ' accepted' : ''}`} style={{ width: `${box}px`, height: `${box}px` }}>
          <i class="ui-tzg" />
          <canvas class="ui-trace-guide" ref={guideRef} />
          <canvas
            class="ui-trace-ink"
            data-ui="trace-canvas"
            ref={inkRef}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </div>
        <button class="ui-trace-clear" data-ui="trace-clear" onClick={clear}>{t('trace.clear')}</button>
      </div>
    </div>
  )
}
