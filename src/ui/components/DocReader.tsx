/**
 * Full-screen document reader. Paper is drawn with CSS by type (laminated, lined, ledger, plain, form, old, photo,
 * card, screen); blocks use their hand's font. Markable blocks take pencil marks (真 → 假 → ? → none) in the margin.
 * Swipe or use the side arrows for more pages; close with the button or a tap outside the paper.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { CSSProperties } from 'preact'
import type { Doc, DocBlock } from '../../content/schema'
import { assetUrl } from '../../core/assets'
import type { DocState, UIActions } from '../types'
import { IconBack, IconNext, IconPencil, PencilRing } from '../icons'
import { classifyRelease, fitBox, paperAspect, paperMaxW } from '../logic/layout'
import { isMark, markKey, nextMark, type Mark } from '../logic/marks'
import { fontStack, num, safeColor } from '../logic/text'
import { useViewport } from '../hooks'
import { warnOnce } from '../store'

interface Props {
  state: DocState
  actions: UIActions
}

/** base font size per paper, in hundredths of the paper width */
const BASE_FS: Record<string, number> = {
  laminated: 3.5, lined: 3.4, ledger: 1.95, plain: 3.5, form: 3.1, old: 3.4, photo: 2.6, card: 3.3, screen: 2.7,
}

const MARK_HAND = 'LXGWWenKai'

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

  const lit = !!ctx.lit
  const evaluate = (c?: DocBlock['when']) => (ctx.evaluate ? ctx.evaluate(c) : true)
  const hasMarkable = useMemo(() => pages.some(pg => pg.blocks?.some(b => b.markable)), [doc])
  const multi = pages.length > 1

  // ---------------------------------------------------------------- layout
  const sideRoom = multi ? 76 : 28
  const availW = vp.w - sideRoom * 2
  const availH = vp.h - 64 - 96
  const aspect = paperAspect(doc.paper)
  const { w, h } = fitBox(availW, availH, aspect, paperMaxW(doc.paper))
  // neighbouring pages wait just off-screen and slide in with the swipe
  const gap = Math.round(Math.max(w * 0.14 + 40, (vp.w - w) / 2 + 24))

  const close = () => {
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
    if (!el) return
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
    if (!e.isPrimary || closing) return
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
      if (blockEl?.dataset.mark) { cycle(blockEl.dataset.mark); return }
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

  const pageHasMarkable = pages[page]?.blocks?.some(b => b.markable && visible(b, evaluate, lit))

  const tapBtn = (fn: () => void) => (e: Event) => {
    e.stopPropagation()
    fn()
  }

  return (
    <div
      class={`ui-doc${closing ? ' closing' : ''}`}
      role="dialog"
      aria-label={doc.title}
      data-ui="doc"
      data-paper={doc.paper}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
    >
      <div class="ui-doc-stage">
        <div class="ui-doc-track" ref={track} style={{ width: `${w}px`, height: `${h}px` }}>
          {pages.map((pg, pi) => (
            <div key={pi} class="ui-doc-slot" style={{ left: `${pi * (w + gap)}px`, width: `${w}px`, height: `${h}px` }}>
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
              />
            </div>
          ))}
        </div>
      </div>
      {multi ? (
        <>
          <button class="ui-doc-arrow prev" data-ui="doc-prev" disabled={page === 0} aria-label="" onClick={tapBtn(() => go(-1))}><IconBack /></button>
          <button class="ui-doc-arrow next" data-ui="doc-next" disabled={page === pages.length - 1} aria-label="" onClick={tapBtn(() => go(1))}><IconNext /></button>
        </>
      ) : null}
      <div class="ui-doc-bar">
        <div class="ui-doc-hint">{pageHasMarkable ? <><IconPencil class="ui-glyph" />{t('doc.mark')}</> : null}</div>
        <button class="ui-doc-close" data-ui="doc-close" onClick={tapBtn(close)}>{t('doc.close')}</button>
        <div class="ui-doc-dots">
          {multi ? pages.map((_, i) => <i key={i} class={i === page ? 'on' : ''} />) : null}
        </div>
      </div>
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
}

function Paper(p: PaperProps) {
  const content = useRef<HTMLDivElement>(null)
  const [imgBroken, setImgBroken] = useState(false)
  const paper = p.doc.paper
  const unit = p.w / 100
  const fs = (BASE_FS[paper] ?? 3.4) * unit

  // shrink text that overflows the sheet (down to 70%), then let the rest scroll
  useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    let cancelled = false
    const fit = () => {
      if (cancelled || !content.current) return
      let f = 1
      el.style.setProperty('--fit', '1')
      while (el.scrollHeight > el.clientHeight + 2 && f > 0.7) {
        f = Math.round((f - 0.05) * 100) / 100
        el.style.setProperty('--fit', String(f))
      }
    }
    fit()
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    fonts?.ready?.then(fit).catch(() => {})
    const late = setTimeout(fit, 600)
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
          if (!visible(b, p.evaluate, p.lit)) return null
          const id = blockKey(p.doc, p.pageIndex, i, b)
          return <Block key={id} b={b} id={id} hands={p.hands} mark={b.markable ? p.marks[id] : undefined} markLabel={p.markLabel} paper={paper} />
        })}
      </div>
    </div>
  )
}

function Block({ b, id, hands, mark, markLabel, paper }: {
  b: DocBlock; id: string; hands: Record<string, string>; mark?: Mark; markLabel: (m: Mark) => string; paper: string
}) {
  const size = num(b.size, 1, 0.3, 4)
  const rotate = num(b.rotate, 0, -45, 45)
  const indent = num(b.indent, 0, 0, 20)
  const color = safeColor(b.color)
  const style: CSSProperties = {
    fontFamily: fontStack(hands[b.hand] ?? b.hand),
    fontSize: `calc(var(--fs) * var(--fit, 1) * ${size})`,
    textAlign: b.align ?? 'left',
  }
  if (color) style.color = color
  if (indent) style.paddingLeft = `${indent}em`
  if (rotate) style.transform = `rotate(${rotate}deg)`
  const cls = ['ui-block']
  if (b.strike) cls.push('strike')
  if (b.faded) cls.push('faded')
  if (b.lightOnly) cls.push('light-only')
  if (b.markable) cls.push('markable')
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
    </div>
  )
}
