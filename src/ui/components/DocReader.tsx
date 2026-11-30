/**
 * Full-screen document reader. Paper is drawn with CSS by type (laminated, lined, ledger, plain, form, old, photo,
 * card, screen); blocks use their hand's font. Markable blocks take pencil marks (真 → 假 → ? → none) in the margin.
 * Swipe or use the side arrows for more pages; close with the button or a tap outside the paper.
 *
 * Only the current page and its neighbours are mounted (long ledgers); each page's text fit is cached. Blocks with
 * `at` are placed absolutely on the sheet (out of the fitted flow) and `fx` adds paper effects (tape, smear, offset
 * print, emboss, pencil). With handwriting samples in hand (ctx.samples), 对照 turns block taps into comparisons:
 * pick a sample, read the verdict under the block (ctx.onCompare reports it).
 *
 * Phones in landscape (short screens) read in a different mode: the whole page would print the text at 6–9 px, so the
 * sheet is laid out at its reading size (logic/screen.ts readingLayout: the smallest hand ≥ 11 px, about the screen's
 * width) in a scroller, one page at a time. Pinch zooms between the whole page and 2.5x; the 整页 / 放大 button switches
 * between the whole page and the reading size; the page arrows and the page count move into the bottom bar. Marks,
 * 对照 and swipes between pages work as on the iPad (a sideways swipe turns the page unless the sheet is wider than
 * the screen, when it pans).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { CSSProperties } from 'preact'
import type { Doc, DocBlock } from '../../content/schema'
import type { CompareSample } from '../../core/contracts'
import { assetUrl } from '../../core/assets'
import type { DocState, UIActions } from '../types'
import { IconBack, IconNext, IconPencil, PencilRing } from '../icons'
import { canCompare, compareVerdict, verdictsFor, type VerdictLine } from '../logic/compare'
import { absPlacement, classifyRelease, fitBox, fxClasses, pageMounted, paperAspect, paperMaxW } from '../logic/layout'
import { isMark, markKey, nextMark, type Mark } from '../logic/marks'
import { clampZoomW, isShortScreen, readingLayout } from '../logic/screen'
import { fontStack, num, safeColor } from '../logic/text'
import { useViewport } from '../hooks'
import { warnOnce } from '../store'

interface Props {
  state: DocState
  actions: UIActions
}

/** base font size per paper, in hundredths of the paper width */
const BASE_FS: Record<string, number> = {
  laminated: 3.5, lined: 3.4, ledger: 1.95, plain: 3.5, form: 3.1, old: 3.4, photo: 2.6, card: 3.3, screen: 2.7, slip: 3.5,
}

const MARK_HAND = 'LXGWWenKai'
/** reading mode (phones): clear space around the sheet inside the scroller (px) */
const READ_PAD = 10

export function blockKey(doc: Doc, page: number, index: number, b: DocBlock): string {
  return b.id ?? `${doc.id}:${page}:${index}`
}

function visible(b: DocBlock, evaluate: (c?: DocBlock['when']) => boolean, lit: boolean): boolean {
  if (b.lightOnly && !lit) return false
  if (b.when === undefined) return true
  try {
    return evaluate(b.when)
  } catch (e) {
    warnOnce(`doc-when:${b.id ?? b.text.slice(0, 8)}`, 'doc block condition failed; showing it', e)
    return true
  }
}

export function DocReader({ state, actions }: Props) {
  const { doc, ctx, key } = state
  const { t } = actions
  const vp = useViewport()
  const pages = doc.pages?.length ? doc.pages : [{ blocks: [] }]
  const [page, setPage] = useState(0)
  const [closing, setClosing] = useState(false)
  const [marks, setMarks] = useState<Record<string, Mark>>(() => {
    const m: Record<string, Mark> = {}
    for (const [k, v] of Object.entries(ctx.marks ?? {})) if (isMark(v)) m[k] = v
    return m
  })
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; t: number; dx: number; horiz: boolean | null; onPaper: boolean; target: EventTarget | null } | null>(null)
  /** text fit per page (key: page|w|h|lit), so a page scrolled back into view mounts at its size */
  const fits = useRef(new Map<string, number>())
  const samples: CompareSample[] = ctx.samples ?? []
  const [comparing, setComparing] = useState(false)
  const sheetDown = useRef(false)
  const [picking, setPicking] = useState<{ blockId: string; hand: string } | null>(null)
  const [made, setMade] = useState<Record<string, string[]>>(() => {
    const m: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(ctx.compares ?? {})) if (Array.isArray(v)) m[k] = v.filter(x => typeof x === 'string')
    return m
  })

  // phone reading mode: the scroller's size, the zoom (paper width; null = the reading size), a pinch in progress
  const reading = isShortScreen(vp.h)
  const scroller = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null)
  const [zoomW, setZoomW] = useState<number | null>(null)
  const pinch = useRef<{ d0: number; w0: number; fx: number; fy: number; mx: number; my: number; s: number } | null>(null)
  /** after a zoom: keep this slot point (px at the new size) under this client point */
  const anchor = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null)

  const lit = !!ctx.lit
  const evaluate = (c?: DocBlock['when']) => (ctx.evaluate ? ctx.evaluate(c) : true)
  const hasMarkable = useMemo(() => pages.some(pg => pg.blocks?.some(b => b.markable)), [doc])
  const multi = pages.length > 1
  /** block id → hand, for verdicts */
  const handOf = useMemo(() => {
    const m = new Map<string, string>()
    pages.forEach((pg, pi) => (pg.blocks ?? []).forEach((b, i) => m.set(blockKey(doc, pi, i, b), b.hand)))
    return m
  }, [doc])

  // ---------------------------------------------------------------- layout
  const aspect = paperAspect(doc.paper)
  /** the smallest block size on the document (the reading size makes it legible) */
  const minSize = useMemo(() => {
    let m = 1
    for (const pg of pages) for (const b of pg.blocks ?? []) m = Math.min(m, num(b.size, 1, 0.3, 4))
    return m
  }, [doc])
  const rl = reading
    ? readingLayout({
      stageW: stage?.w ?? vp.w - 24,
      stageH: stage?.h ?? vp.h - 70,
      aspect,
      maxW: paperMaxW(doc.paper),
      baseFs: BASE_FS[doc.paper] ?? 3.4,
      minSize,
      pad: READ_PAD,
    })
    : null
  let w: number
  let h: number
  if (rl) {
    w = clampZoomW(zoomW ?? rl.read.w, rl)
    h = Math.floor(w / aspect)
  } else {
    const sideRoom = multi ? 76 : 28
    const fitted = fitBox(vp.w - sideRoom * 2, vp.h - 64 - 96, aspect, paperMaxW(doc.paper))
    w = fitted.w
    h = fitted.h
  }
  // neighbouring pages wait just off-screen and slide in with the swipe
  const gap = Math.round(Math.max(w * 0.14 + 40, (vp.w - w) / 2 + 24))
  // reading mode: the scrolled canvas (at least the stage) and the sheet's place on it
  const stageW = stage?.w ?? vp.w
  const stageH = stage?.h ?? vp.h
  const canvasW = Math.max(stageW, w + READ_PAD * 2)
  const canvasH = Math.max(stageH, h + READ_PAD * 2)
  const slotX = Math.round((canvasW - w) / 2)
  const slotY = Math.round(Math.max(READ_PAD, (canvasH - h) / 2))
  /** the sheet is wider than the stage: sideways drags pan instead of turning the page */
  const pans = !!rl && w + READ_PAD * 2 > stageW + 1
  const zoomable = !!rl && rl.page.w < rl.read.w
  const zoomedOut = !!rl && w < rl.read.w * 0.98

  // measure the scroller (reading mode)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!reading || !el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const n = { w: Math.round(r.width), h: Math.round(r.height) }
      setStage(o => (o && o.w === n.w && o.h === n.h ? o : n))
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [reading])

  // after a zoom, keep the pinched point where the fingers were; on a new page start at its top
  useLayoutEffect(() => {
    const el = scroller.current
    const a = anchor.current
    if (!reading || !el || !a) return
    anchor.current = null
    const r = el.getBoundingClientRect()
    el.scrollLeft = Math.max(0, slotX + a.fx - (a.mx - r.left))
    el.scrollTop = Math.max(0, slotY + a.fy - (a.my - r.top))
  }, [w, reading])
  useLayoutEffect(() => {
    const el = scroller.current
    if (!reading || !el) return
    el.scrollTop = 0
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
  }, [page, reading])

  /** 整页 / 放大: the whole page, or back to the reading size (centred on the middle of what is on screen) */
  const toggleZoom = () => {
    if (!rl) return
    const el = scroller.current
    const next = zoomedOut ? rl.read.w : rl.page.w
    if (el) {
      const r = el.getBoundingClientRect()
      const k = next / w
      const cx = el.scrollLeft + el.clientWidth / 2 - slotX
      const cy = zoomedOut ? 0 : el.scrollTop + el.clientHeight / 2 - slotY
      anchor.current = { fx: cx * k, fy: cy * k, mx: r.left + el.clientWidth / 2, my: zoomedOut ? r.top + READ_PAD : r.top + el.clientHeight / 2 }
    }
    setZoomW(next)
  }

  // pinch: scale the sheet with a transform while the fingers move, lay it out at the new size when they lift
  const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const onTouchStart = (e: TouchEvent) => {
    if (!rl || e.touches.length !== 2 || closing) return
    const sl = slot.current
    if (!sl) return
    drag.current = null
    const r = sl.getBoundingClientRect()
    const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2
    const my = (e.touches[0].clientY + e.touches[1].clientY) / 2
    pinch.current = { d0: Math.max(1, dist(e.touches)), w0: w, fx: mx - r.left, fy: my - r.top, mx, my, s: 1 }
    sl.style.transformOrigin = `${mx - r.left}px ${my - r.top}px`
  }
  const onTouchMove = (e: TouchEvent) => {
    const p = pinch.current
    const sl = slot.current
    if (!p || !sl || !rl || e.touches.length < 2) return
    if (e.cancelable) e.preventDefault()
    p.s = clampZoomW(p.w0 * (dist(e.touches) / p.d0), rl) / p.w0
    sl.style.transform = `scale(${p.s})`
  }
  const onTouchEnd = (e: TouchEvent) => {
    const p = pinch.current
    if (!p || e.touches.length >= 2) return
    pinch.current = null
    drag.current = null
    const sl = slot.current
    if (sl) { sl.style.transform = ''; sl.style.transformOrigin = '' }
    if (Math.abs(p.s - 1) < 0.02) return
    const nw = Math.round(p.w0 * p.s)
    const k = nw / p.w0
    anchor.current = { fx: p.fx * k, fy: p.fy * k, mx: p.mx, my: p.my }
    setZoomW(nw)
  }

  const close = () => {
    if (picking) { setPicking(null); return }
    if (closing) return
    setClosing(true)
    setTimeout(() => actions.closeDoc(key), 200)
  }

  const go = (n: number) => setPage(p => Math.max(0, Math.min(pages.length - 1, p + n)))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const placeTrack = (dx: number, animate: boolean) => {
    const el = track.current
    if (!el || reading) return
    el.style.transition = animate ? 'transform .34s cubic-bezier(.2,.8,.2,1)' : 'none'
    el.style.transform = `translate3d(${-page * (w + gap) + dx}px,0,0)`
  }
  useLayoutEffect(() => placeTrack(0, true), [page, w, gap])

  // ---------------------------------------------------------------- marks
  const cycle = (id: string) => {
    const next = nextMark(marks[id])
    setMarks(m => {
      const out = { ...m }
      if (next) out[id] = next
      else delete out[id]
      return out
    })
    actions.markBlock(key, id, next)
  }

  // ---------------------------------------------------------------- pointer: tap / swipe
  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || closing || pinch.current) return
    const target = e.target as Element | null
    if (target?.closest('button')) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, horiz: null, onPaper: !!target?.closest('.ui-paper'), target }
  }
  const onMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.horiz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) d.horiz = Math.abs(dx) > Math.abs(dy)
    if (d.horiz && multi) {
      // rubber-band at the ends
      const atEdge = (page === 0 && dx > 0) || (page === pages.length - 1 && dx < 0)
      d.dx = atEdge ? dx * 0.3 : dx
      placeTrack(d.dx, false)
    }
  }
  const onUp = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    const r = classifyRelease(e.clientX - d.x, e.clientY - d.y, performance.now() - d.t, w)
    if (r === 'tap') {
      placeTrack(0, true)
      const blockEl = (d.target as Element | null)?.closest?.('[data-mark]') as HTMLElement | null
      const id = blockEl?.dataset.mark
      if (id) {
        if (comparing) setPicking({ blockId: id, hand: handOf.get(id) ?? '' })
        else cycle(id)
        return
      }
      if (!d.onPaper) close()
      return
    }
    if (multi && r === 'next' && page < pages.length - 1) { go(1); return }
    if (multi && r === 'prev' && page > 0) { go(-1); return }
    placeTrack(0, true)
  }
  const onCancel = () => {
    drag.current = null
    placeTrack(0, true)
  }

  const pageHasMarkable = !!pages[page]?.blocks?.some(b => b.markable && visible(b, evaluate, lit))
  const showCompare = canCompare(samples, pageHasMarkable)

  const tapBtn = (fn: () => void) => (e: Event) => {
    e.stopPropagation()
    fn()
  }

  const pickSample = (s: CompareSample) => {
    const pk = picking
    if (!pk) return
    setPicking(null)
    const same = compareVerdict(pk.hand, s.hand) === 'same'
    setMade(m => {
      const cur = m[pk.blockId] ?? []
      return cur.includes(s.id) ? m : { ...m, [pk.blockId]: [...cur, s.id] }
    })
    actions.compareBlock(key, pk.blockId, s.id, same)
  }
  const verdictLabel = (v: VerdictLine) => `${v.title}：${t(v.verdict === 'same' ? 'compare.same' : 'compare.diff')}`

  const paperFor = (pg: (typeof pages)[number], pi: number) => (
    <Paper
      doc={doc}
      pageIndex={pi}
      blocks={pg.blocks ?? []}
      image={pg.image}
      w={w}
      h={h}
      lit={lit}
      evaluate={evaluate}
      hands={ctx.hands ?? {}}
      marks={marks}
      margin={hasMarkable}
      markLabel={(m: Mark) => t(markKey(m))}
      active={pi === page}
      fits={fits.current}
      verdicts={(id, hand) => verdictsFor(id, hand, made, samples).map(verdictLabel)}
    />
  )
  const pageArrows = multi ? (
    <>
      <button class="ui-doc-arrow prev" data-ui="doc-prev" disabled={page === 0} aria-label="" onClick={tapBtn(() => go(-1))}><IconBack /></button>
      <button class="ui-doc-arrow next" data-ui="doc-next" disabled={page === pages.length - 1} aria-label="" onClick={tapBtn(() => go(1))}><IconNext /></button>
    </>
  ) : null

  return (
    <div
      class={`ui-doc${closing ? ' closing' : ''}${comparing ? ' comparing' : ''}${reading ? ' reading' : ''}`}
      role="dialog"
      aria-label={doc.title}
      data-ui="doc"
      data-paper={doc.paper}
      data-doc={doc.id}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
    >
      {reading ? (
        <div
          class={`ui-doc-scroll${pans ? ' pans' : ''}`}
          ref={scroller}
          data-scroll
          data-ui="doc-scroll"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
        >
          <div class="ui-doc-canvas" style={{ width: `${canvasW}px`, height: `${canvasH}px` }}>
            <div key={page} ref={slot} class="ui-doc-slot reading" data-page={page} style={{ left: `${slotX}px`, top: `${slotY}px`, width: `${w}px`, height: `${h}px` }}>
              {paperFor(pages[page] ?? { blocks: [] }, page)}
            </div>
          </div>
        </div>
      ) : (
        <div class="ui-doc-stage">
          <div class="ui-doc-track" ref={track} style={{ width: `${w}px`, height: `${h}px` }}>
            {pages.map((pg, pi) => (
              <div key={pi} class="ui-doc-slot" data-page={pi} style={{ left: `${pi * (w + gap)}px`, width: `${w}px`, height: `${h}px` }}>
                {pageMounted(pi, page) ? paperFor(pg, pi) : null}
              </div>
            ))}
          </div>
        </div>
      )}
      {!reading ? pageArrows : null}
      <div class="ui-doc-bar">
        <div class="ui-doc-hint">
          {showCompare ? (
            <button class={`ui-compare-toggle${comparing ? ' on' : ''}`} data-ui="compare-toggle" aria-pressed={comparing}
              onClick={tapBtn(() => { setComparing(c => !c); setPicking(null) })}>{t('compare.toggle')}</button>
          ) : null}
          {zoomable ? (
            <button class="ui-compare-toggle ui-doc-zoom" data-ui="doc-zoom" data-zoom={zoomedOut ? 'page' : 'read'}
              onClick={tapBtn(toggleZoom)}>{t(zoomedOut ? 'doc.zoomIn' : 'doc.wholePage')}</button>
          ) : null}
          {pageHasMarkable && !comparing ? <span class="ui-doc-hint-text"><IconPencil class="ui-glyph" />{t('doc.mark')}</span> : null}
        </div>
        <button class="ui-doc-close" data-ui="doc-close" onClick={tapBtn(close)}>{t('doc.close')}</button>
        {reading ? (
          <div class="ui-doc-pager">
            {pageArrows}
            {multi ? (
              pages.length > 6
                ? <span class="ui-doc-count" data-ui="doc-count">{page + 1} / {pages.length}</span>
                : <span class="ui-doc-dots">{pages.map((_, i) => <i key={i} class={i === page ? 'on' : ''} />)}</span>
            ) : null}
          </div>
        ) : (
          <div class="ui-doc-dots">
            {multi ? pages.map((_, i) => <i key={i} class={i === page ? 'on' : ''} />) : null}
          </div>
        )}
      </div>
      {picking ? (
        <div class="ui-compare-sheet" data-ui="compare-sheet"
          // close only on a tap that starts and ends on the backdrop (the click that follows the opening tap lands here too)
          onPointerDown={e => { e.stopPropagation(); sheetDown.current = e.target === e.currentTarget }}
          onPointerUp={e => { e.stopPropagation(); if (sheetDown.current && e.target === e.currentTarget) setPicking(null); sheetDown.current = false }}
          onClick={e => e.stopPropagation()}>
          <div class="ui-compare-list">
            {samples.map(s => (
              <button key={s.id} class="ui-compare-sample" data-ui="compare-sample" data-sample={s.id} onClick={tapBtn(() => pickSample(s))}>{s.title}</button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

// ================================================================ paper

interface PaperProps {
  doc: Doc
  pageIndex: number
  blocks: DocBlock[]
  image?: string
  w: number
  h: number
  lit: boolean
  evaluate: (c?: DocBlock['when']) => boolean
  hands: Record<string, string>
  marks: Record<string, Mark>
  margin: boolean
  markLabel: (m: Mark) => string
  active: boolean
  /** per-page fit cache shared by the reader */
  fits?: Map<string, number>
  /** verdict lines to show under a block (笔迹对照) */
  verdicts?: (blockId: string, hand: string) => string[]
}

function Paper(p: PaperProps) {
  const content = useRef<HTMLDivElement>(null)
  const [imgBroken, setImgBroken] = useState(false)
  const paper = p.doc.paper
  const unit = p.w / 100
  const fs = (BASE_FS[paper] ?? 3.4) * unit
  const fitKey = `${p.pageIndex}|${p.w}|${p.h}|${p.lit ? 1 : 0}`

  // shrink text that overflows the sheet (down to 70%), then let the rest scroll; a page seen before reuses its fit
  useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    const cached = p.fits?.get(fitKey)
    if (cached !== undefined) {
      el.style.setProperty('--fit', String(cached))
      return
    }
    let cancelled = false
    const fit = (final: boolean) => {
      if (cancelled || !content.current) return
      let f = 1
      el.style.setProperty('--fit', '1')
      while (el.scrollHeight > el.clientHeight + 2 && f > 0.7) {
        f = Math.round((f - 0.05) * 100) / 100
        el.style.setProperty('--fit', String(f))
      }
      // remember the fit once the fonts are in (an earlier measure may use fallback metrics)
      if (final) p.fits?.set(fitKey, f)
    }
    fit(false)
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    fonts?.ready?.then(() => fit(true)).catch(() => {})
    const late = setTimeout(() => fit(true), 600)
    return () => { cancelled = true; clearTimeout(late) }
  }, [p.w, p.h, p.lit, p.blocks])

  const style = {
    width: `${p.w}px`,
    height: `${p.h}px`,
    '--u': `${unit}px`,
    '--fs': `${fs}px`,
  } as CSSProperties

  const img = p.image && !imgBroken ? (
    <div class="ui-paper-image">
      <img
        src={assetUrl(p.image)}
        alt=""
        draggable={false}
        onError={() => { warnOnce(`docimg:${p.image}`, `document image missing: ${p.image}`); setImgBroken(true) }}
      />
    </div>
  ) : paper === 'photo' ? <div class="ui-paper-image empty" /> : null

  return (
    <div class={`ui-paper paper-${paper}${p.margin ? ' has-margin' : ''}`} style={style}>
      {paper === 'laminated' ? <><i class="ui-tape tl" /><i class="ui-tape tr" /><i class="ui-sheen" /></> : null}
      {paper === 'screen' ? <i class="ui-scanlines" /> : null}
      {paper === 'photo' ? img : null}
      <div class="ui-paper-content" ref={content} data-scroll>
        {paper !== 'photo' ? img : null}
        {p.blocks.map((b, i) => {
          if (absPlacement(b) || !visible(b, p.evaluate, p.lit)) return null
          const id = blockKey(p.doc, p.pageIndex, i, b)
          return <Block key={id} b={b} id={id} hands={p.hands} mark={b.markable ? p.marks[id] : undefined} markLabel={p.markLabel} paper={paper} verdicts={p.verdicts?.(id, b.hand)} />
        })}
      </div>
      <div class="ui-paper-abs">
        {p.blocks.map((b, i) => {
          const at = absPlacement(b)
          if (!at || !visible(b, p.evaluate, p.lit)) return null
          const id = blockKey(p.doc, p.pageIndex, i, b)
          return <Block key={id} b={b} id={id} hands={p.hands} mark={b.markable ? p.marks[id] : undefined} markLabel={p.markLabel} paper={paper} at={at} verdicts={p.verdicts?.(id, b.hand)} />
        })}
      </div>
    </div>
  )
}

function Block({ b, id, hands, mark, markLabel, paper, at, verdicts }: {
  b: DocBlock; id: string; hands: Record<string, string>; mark?: Mark; markLabel: (m: Mark) => string; paper: string
  at?: { left: string; top: string; width?: string } | null; verdicts?: string[]
}) {
  const size = num(b.size, 1, 0.3, 4)
  const rotate = num(b.rotate, 0, -45, 45)
  const indent = num(b.indent, 0, 0, 20)
  const color = safeColor(b.color)
  const style: CSSProperties = {
    fontFamily: fontStack(hands[b.hand] ?? b.hand),
    // positioned blocks sit outside the fitted flow: they keep their size
    fontSize: at ? `calc(var(--fs) * ${size})` : `calc(var(--fs) * var(--fit, 1) * ${size})`,
    textAlign: b.align ?? 'left',
  }
  if (color) style.color = color
  if (indent) style.paddingLeft = `${indent}em`
  if (rotate) style.transform = `rotate(${rotate}deg)`
  if (at) {
    style.left = at.left
    style.top = at.top
    if (at.width) style.width = at.width
  }
  const cls = ['ui-block']
  if (at) cls.push(at.width ? 'abs' : 'abs nowidth')
  if (b.strike) cls.push('strike')
  if (b.faded) cls.push('faded')
  if (b.lightOnly) cls.push('light-only')
  if (b.markable) cls.push('markable')
  cls.push(...fxClasses(b.fx))
  // a line with 笔迹对照 verdicts is lifted above its neighbours so the verdicts written under it are not covered
  if (verdicts?.length) cls.push('has-verdict')
  const tabbed = (paper === 'ledger' || paper === 'form') && b.text.includes('\t')
  const text = tabbed
    ? <span class="ui-cols">{b.text.split('\t').map((c, i) => <span key={i} class="ui-col">{c}</span>)}</span>
    : b.text
  return (
    <div class={cls.join(' ')} style={style} data-mark={b.markable ? id : undefined} data-block={id}>
      {b.markable ? (
        <span class={`ui-mark${mark ? ' set' : ''}`} key={mark ?? 'none'} style={{ fontFamily: fontStack(MARK_HAND) }}>
          {mark ? <><PencilRing class="ui-mark-ring" /><span class="ui-mark-char">{markLabel(mark)}</span></> : <i class="ui-mark-dot" />}
        </span>
      ) : null}
      <span class="ui-block-text">{text}</span>
      {verdicts?.length ? (
        <span class="ui-verdicts" data-ui="verdicts">{verdicts.map((v, i) => <span key={i} class="ui-verdict">{v}</span>)}</span>
      ) : null}
    </div>
  )
}
