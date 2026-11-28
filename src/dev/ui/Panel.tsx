/** Floating dev window: drag by the title bar (touch or mouse), collapse, close; raised to the front on touch. */
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { PANEL_TITLE, PANEL_WIDTH, defaultPosition, type DevController } from '../controller'
import type { PanelId } from '../types'

interface Props {
  id: PanelId
  ctl: DevController
  z: number
  front: boolean
  vw: number
  vh: number
  children: ComponentChildren
}

/** keep at least the title bar reachable */
export function clampPanel(x: number, y: number, w: number, vw: number, vh: number): { x: number; y: number } {
  const minVisible = Math.min(120, w)
  return {
    x: Math.min(Math.max(x, minVisible - w), vw - minVisible),
    y: Math.min(Math.max(y, 0), Math.max(0, vh - 44)),
  }
}

export function Panel({ id, ctl, z, front, vw, vh, children }: Props) {
  const lay = ctl.layout.panels[id]
  const w = Math.min(PANEL_WIDTH[id], vw - 12)
  const def = defaultPosition(id, vw, vh)
  const pos = clampPanel(lay.x ?? def.x, lay.y ?? def.y, w, vw, vh)
  const el = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pid: number; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null)

  const onDown = (e: PointerEvent) => {
    ctl.focus(id)
    const t = e.target as Element | null
    if (t && t.closest && t.closest('button')) return
    drag.current = { pid: e.pointerId, dx: e.clientX - pos.x, dy: e.clientY - pos.y, x: pos.x, y: pos.y, moved: false }
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* ignore */ }
    e.preventDefault()
  }
  const onMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.pid !== e.pointerId) return
    const p = clampPanel(e.clientX - d.dx, e.clientY - d.dy, w, window.innerWidth, window.innerHeight)
    d.x = p.x
    d.y = p.y
    d.moved = true
    // move the element directly while dragging; commit to the layout on release
    if (el.current) {
      el.current.style.left = `${p.x}px`
      el.current.style.top = `${p.y}px`
    }
  }
  const onUp = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.pid !== e.pointerId) return
    drag.current = null
    if (d.moved) ctl.move(id, d.x, d.y)
  }

  const maxH = Math.max(120, vh - pos.y - 8)
  return (
    <div
      ref={el}
      class={`dv-panel${lay.collapsed ? ' collapsed' : ''}${front ? ' front' : ''}`}
      data-panel={id}
      style={{ left: `${pos.x}px`, top: `${pos.y}px`, width: `${w}px`, maxHeight: `${maxH}px`, zIndex: z }}
      onPointerDown={() => ctl.focus(id)}
    >
      <div class="dv-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <span class="dv-title">{PANEL_TITLE[id]}</span>
        <button class="dv-b" data-act="collapse" aria-label={lay.collapsed ? 'expand' : 'collapse'} onClick={() => ctl.collapse(id)}>
          {lay.collapsed ? '▸' : '▾'}
        </button>
        <button class="dv-b" data-act="close" aria-label="close" onClick={() => ctl.closePanel(id)}>×</button>
      </div>
      <div class="dv-body" data-scroll="">{children}</div>
    </div>
  )
}
