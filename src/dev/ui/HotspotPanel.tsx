/** Hotspot editor panel: tools, the selected draft's form, Copy JSON, and the view's drafts / existing areas. */
import type { ComponentChildren } from 'preact'
import { useMemo, useRef, useState } from 'preact/hooks'
import { copyText, type CopyResult } from '../clipboard'
import type { DevController } from '../controller'
import { formatJson } from '../format'
import { isRectArea, roundArea } from '../geometry'
import { snippetFor, type BuildContext, type Snippet } from '../snippet'
import type { DraftShape, ShapeType, Tool } from '../types'
import { useStore } from './hooks'

const ARROWS = ['', 'forward', 'left', 'right', 'back', 'up', 'down', 'door'] as const

function Field({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <label class="dv-row nowrap">
      <span class="dv-k" style={{ width: '64px', flex: 'none' }}>{label}</span>
      {children}
    </label>
  )
}

export function HotspotPanel({ ctl }: { ctl: DevController }) {
  const ed = ctl.editor
  useStore(ed)
  const s = ed.state
  const sel = ed.selectedDraft
  const [out, setOut] = useState<Snippet | null>(null)
  const [copyState, setCopyState] = useState<CopyResult | 'blocked' | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)

  const lists = useMemo(() => {
    const c = ctl.hooks.content
    const views = (c?.locations ?? []).flatMap(l => l.views.map(v => ({ id: v.id, kind: v.kind ?? 'scene' })))
    return {
      views: views.map(v => v.id),
      closeups: views.filter(v => v.kind === 'closeup').map(v => v.id),
      docs: (c?.docs ?? []).map(d => d.id),
      clips: (c?.clips ?? []).map(cl => cl.id),
    }
  }, [ctl])

  const ctx = (): BuildContext => ({
    takenIds: new Set(s.existing.map(e => e.id)),
    viewIds: new Set(lists.views),
    docIds: new Set(lists.docs),
    clipIds: new Set(lists.clips),
  })

  /** synchronous inside the tap: the clipboard write must stay in the user gesture */
  const copy = (drafts: DraftShape[]) => {
    const snip = snippetFor(drafts, ctx())
    setOut(snip)
    if (!snip.text || snip.errors.length) { setCopyState('blocked'); return }
    ctl.recordCopy(snip.text)
    setCopyState(null)
    void copyText(snip.text).then(r => {
      setCopyState(r)
      if (r === 'manual') {
        const el = ta.current
        if (el) { el.focus(); el.select() }
      }
    })
  }

  const setTool = (t: Tool) => ed.setTool(t)
  const tool = (t: Tool, text: string) => (
    <button class={`dv-b${s.tool === t ? ' on' : ''}`} data-tool={t} onClick={() => setTool(t)}>{text}</button>
  )
  const typeBtn = (t: ShapeType, cur: ShapeType, onPick: (t: ShapeType) => void, attr: string) => (
    <button class={`dv-b sm${cur === t ? ' on' : ''}`} data-type={attr + t} onClick={() => onPick(t)}>{t}</button>
  )
  const field = (k: string): string => (typeof sel?.fields[k] === 'string' ? (sel.fields[k] as string) : '')
  const setField = (k: string, v: unknown) => { if (sel) ed.update(sel.key, { fields: { [k]: v === '' ? undefined : v } }) }

  const others = Object.entries(ed.allDrafts()).filter(([v]) => v !== s.viewId)
  const visibleExisting = s.existing

  return (
    <div data-dev="hotspots">
      <div class="dv-row">
        <label class="dv-check" data-act="capture">
          <input type="checkbox" checked={s.capture} onChange={e => ed.setCapture((e.currentTarget as HTMLInputElement).checked)} />
          <span>{s.capture ? 'Edit mode (overlay takes taps)' : 'Pass-through (game gets taps)'}</span>
        </label>
      </div>
      <div class="dv-row">
        {tool('select', 'Select')}
        {tool('rect', 'Rect')}
        {tool('poly', 'Poly')}
        <span class="dv-k">new:</span>
        {typeBtn('hotspot', s.newType, t => ed.setNewType(t), 'new-')}
        {typeBtn('exit', s.newType, t => ed.setNewType(t), 'new-')}
      </div>
      {s.tool === 'poly' ? (
        <div class="dv-row">
          <span class="dv-k">{s.poly.length} pts</span>
          <button class="dv-b sm" disabled={!s.poly.length} onClick={() => ed.undoPoint()}>Undo pt</button>
          <button class="dv-b sm" data-act="close-poly" disabled={s.poly.length < 3} onClick={() => ed.closePoly()}>Close</button>
          <button class="dv-b sm" disabled={!s.poly.length} onClick={() => ed.cancel()}>Cancel</button>
        </div>
      ) : null}
      <div class="dv-note">
        {s.tool === 'rect' ? 'Drag on the view to draw a rectangle.'
          : s.tool === 'poly' ? 'Tap to add points; double-tap or tap the first point to close.'
            : 'Tap an area to edit it; drag inside to move, drag handles to reshape (polygon midpoints add a vertex).'}
      </div>
      <div class="dv-row">
        <button class={`dv-b sm${s.showExisting ? ' on' : ''}`} onClick={() => ed.toggle('showExisting')}>Existing</button>
        <button class={`dv-b sm${s.showZones ? ' on' : ''}`} onClick={() => ed.toggle('showZones')}>Turn zones</button>
        <button class={`dv-b sm${s.showGrid ? ' on' : ''}`} onClick={() => ed.toggle('showGrid')}>Grid</button>
        <span class="dv-k">{s.hover ? `${s.hover[0].toFixed(3)}, ${s.hover[1].toFixed(3)}` : ''}</span>
      </div>

      {sel ? (
        <div data-dev="draft-form">
          <div class="dv-sec">Selected {sel.origin === 'existing' ? `(copy of ${sel.origId})` : '(new)'}</div>
          <Field label="id">
            <input class="dv-in dv-grow" data-field="id" value={field('id')} autocapitalize="off" autocorrect="off" spellcheck={false}
              onInput={e => setField('id', (e.currentTarget as HTMLInputElement).value)} />
          </Field>
          <Field label="type">
            {typeBtn('hotspot', sel.type, t => ed.update(sel.key, { type: t }), 'sel-')}
            {typeBtn('exit', sel.type, t => ed.update(sel.key, { type: t }), 'sel-')}
          </Field>
          {sel.type === 'exit' ? (
            <>
              <Field label="to">
                <input class="dv-in dv-grow" data-field="to" list="dv-views" value={field('to')} autocapitalize="off" autocorrect="off" spellcheck={false}
                  onInput={e => ed.update(sel.key, { fields: { to: (e.currentTarget as HTMLInputElement).value } })} />
              </Field>
              <Field label="arrow">
                <select class="dv-in dv-grow" value={field('arrow')} onChange={e => setField('arrow', (e.currentTarget as HTMLSelectElement).value)}>
                  {ARROWS.map(a => <option value={a}>{a || '(none)'}</option>)}
                </select>
              </Field>
              <Field label="clip">
                <input class="dv-in dv-grow" list="dv-clips" value={field('clip')} autocapitalize="off" autocorrect="off" spellcheck={false}
                  onInput={e => setField('clip', (e.currentTarget as HTMLInputElement).value)} />
              </Field>
            </>
          ) : (
            <>
              <Field label="closeup">
                <input class="dv-in dv-grow" list="dv-closeups" value={field('closeup')} autocapitalize="off" autocorrect="off" spellcheck={false}
                  onInput={e => setField('closeup', (e.currentTarget as HTMLInputElement).value)} />
              </Field>
              <Field label="doc">
                <input class="dv-in dv-grow" list="dv-docs" value={field('doc')} autocapitalize="off" autocorrect="off" spellcheck={false}
                  onInput={e => setField('doc', (e.currentTarget as HTMLInputElement).value)} />
              </Field>
              <Field label="clip">
                <input class="dv-in dv-grow" list="dv-clips" value={field('clip')} autocapitalize="off" autocorrect="off" spellcheck={false}
                  onInput={e => setField('clip', (e.currentTarget as HTMLInputElement).value)} />
              </Field>
              <label class="dv-check">
                <input type="checkbox" checked={sel.fields.needsLight === true}
                  onChange={e => setField('needsLight', (e.currentTarget as HTMLInputElement).checked ? true : undefined)} />
                <span>needsLight</span>
              </label>
            </>
          )}
          <div class="dv-row">
            <span class="dv-k dv-mono dv-grow" data-dev="area">{formatJson(roundArea(sel.area))}</span>
          </div>
          <div class="dv-row">
            <button class="dv-b sm" onClick={() => ed.convert(sel.key, isRectArea(sel.area) ? 'poly' : 'rect')}>
              {isRectArea(sel.area) ? '→ polygon' : '→ rect (bounds)'}
            </button>
            {!isRectArea(sel.area) && s.activeVertex !== null && sel.area.length > 3 ? (
              <button class="dv-b sm warn" onClick={() => ed.removeVertexAt(sel.key, s.activeVertex!)}>Delete vertex {s.activeVertex}</button>
            ) : null}
            <button class="dv-b sm danger" onClick={() => ed.remove(sel.key)}>Delete draft</button>
            <button class="dv-b sm" onClick={() => ed.select(null)}>Deselect</button>
          </div>
        </div>
      ) : null}

      <div class="dv-row" style={{ marginTop: '10px' }}>
        <button class="dv-b on" data-act="copy" disabled={!sel && !s.drafts.length} onClick={() => copy(sel ? [sel] : s.drafts.filter(d => d.dirty))}>
          Copy JSON{sel ? '' : ' (all)'}
        </button>
        <button class="dv-b" data-act="copy-all" disabled={s.drafts.filter(d => d.dirty).length < 1} onClick={() => copy(s.drafts.filter(d => d.dirty))}>
          Copy all ({s.drafts.filter(d => d.dirty).length})
        </button>
      </div>
      {out ? (
        <div data-dev="snippet">
          {out.errors.map(e => <div class="dv-err">✗ {e}</div>)}
          {out.warnings.map(w => <div class="dv-warn">! {w}</div>)}
          {copyState ? (
            <div class={copyState === 'manual' || copyState === 'blocked' ? 'dv-warn' : 'dv-ok'} data-dev="copy-state">
              {copyState === 'clipboard' ? 'Copied to clipboard.'
                : copyState === 'execCommand' ? 'Copied (fallback).'
                  : copyState === 'blocked' ? 'Not copied: fix the errors above.'
                    : 'Clipboard unavailable: the text below is selected, copy it manually.'}
            </div>
          ) : null}
          <textarea ref={ta} class="dv-in" data-dev="snippet-text" readOnly value={out.text} rows={Math.min(14, out.text.split('\n').length + 1)} />
        </div>
      ) : null}

      <div class="dv-sec">Drafts in {s.viewId ?? '(no view)'}</div>
      {s.drafts.length ? (
        <div class="dv-list">
          {s.drafts.map(d => (
            <div class={`dv-item${d.key === s.selected ? ' sel' : ''}`} data-draft={String(d.fields.id ?? '')} onClick={() => ed.select(d.key)}>
              <span class="dv-tag">{d.type === 'exit' ? 'exit' : 'hs'}</span>
              <span class="dv-grow">{String(d.fields.id || '(no id)')}{d.dirty ? '*' : ''}</span>
              <span class="dv-k">{isRectArea(d.area) ? 'rect' : `poly ${d.area.length}`}</span>
              <button class="dv-b sm" aria-label="delete draft" onClick={e => { e.stopPropagation(); ed.remove(d.key) }}>×</button>
            </div>
          ))}
        </div>
      ) : <div class="dv-note">None yet. Draw with Rect / Poly, or tap an existing area.</div>}
      {s.drafts.length ? (
        <div class="dv-row"><button class="dv-b sm danger" onClick={() => ed.clearView()}>Clear drafts of this view</button></div>
      ) : null}

      <div class="dv-sec">Existing ({visibleExisting.length})</div>
      {visibleExisting.length ? (
        <div class="dv-list">
          {visibleExisting.map(e => (
            <div class="dv-item" data-existing={e.id} onClick={() => ed.editExisting(e)}>
              <span class="dv-tag" style={{ color: e.type === 'exit' ? '#ffa53a' : '#4cc3ff' }}>{e.type === 'exit' ? 'exit' : 'hs'}</span>
              <span class="dv-grow">{e.id}{e.to ? ` → ${e.to}` : ''}</span>
              {e.blocked ? <span class="dv-tag missing">locked</span> : null}
              {e.needsLight ? <span class="dv-tag">light</span> : null}
              <span class="dv-k">edit</span>
            </div>
          ))}
        </div>
      ) : <div class="dv-note">The view has no hotspots or exits.</div>}

      {others.length ? (
        <>
          <div class="dv-sec">Drafts in other views</div>
          <div class="dv-list">
            {others.map(([v, list]) => (
              <div class="dv-item" onClick={() => { void ctl.hooks.jumpToView(v).catch(err => console.warn('[dev] jump failed', err)) }}>
                <span class="dv-grow">{v}</span><span class="dv-k">{list.length} draft{list.length === 1 ? '' : 's'} · go</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <datalist id="dv-views">{lists.views.map(v => <option value={v} />)}</datalist>
      <datalist id="dv-closeups">{lists.closeups.map(v => <option value={v} />)}</datalist>
      <datalist id="dv-docs">{lists.docs.map(v => <option value={v} />)}</datalist>
      <datalist id="dv-clips">{lists.clips.map(v => <option value={v} />)}</datalist>
    </div>
  )
}
