/**
 * Flag inspector: live flags (inline editing), visited / seen / fired lists, tension and clock, the runtime rows
 * (hold, live timers, chat queue, memory, replies, signal; read-only) and the dev log.
 */
import { Fragment } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Primitive } from '../../content/schema'
import type { GameState } from '../../core/contracts'
import { safeCall, type DevController } from '../controller'
import { fixed, formatClock, formatTime, matchesQuery, showValue } from '../format'
import { defaultValue, flagRows, parseFlagValue, type FlagRow, type FlagType } from '../flags'
import { runtimeRows } from '../presets'
import type { LogLine } from '../types'
import { useBusRefresh, useStore, useTicker } from './hooks'

type Tab = 'flags' | 'state' | 'log'
type LogFilter = 'all' | LogLine['kind']

function convert(v: Primitive | undefined, to: FlagType): Primitive {
  if (to === 'boolean') return v === undefined ? true : typeof v === 'string' ? v !== '' && v !== 'false' && v !== '0' : Boolean(v)
  if (to === 'number') {
    const n = typeof v === 'boolean' ? (v ? 1 : 0) : Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return v === undefined ? '' : String(v)
}

function FlagEditor({ row, onSet }: { row: FlagRow; onSet: (v: Primitive) => void }) {
  const shown = row.value === undefined ? '' : String(row.value)
  const [text, setText] = useState(shown)
  const [editing, setEditing] = useState(false)
  const [bad, setBad] = useState(false)
  useEffect(() => { if (!editing) { setText(shown); setBad(false) } }, [shown, editing])

  if (row.type === 'boolean') {
    return (
      <label class="dv-check">
        <input type="checkbox" checked={row.value === true} data-flag-input={row.name}
          onChange={e => onSet((e.currentTarget as HTMLInputElement).checked)} />
        <span class={row.set ? '' : 'dv-k'}>{row.set ? String(row.value) : 'unset'}</span>
      </label>
    )
  }
  const commit = () => {
    const v = parseFlagValue(row.type, text)
    if (v === null) { setBad(true); return }
    setBad(false)
    if (!row.set || v !== row.value) onSet(v)
  }
  return (
    <input
      class="dv-in" style={{ width: '100%', borderColor: bad ? '#ff6b6b' : undefined }}
      data-flag-input={row.name}
      inputMode={row.type === 'number' ? 'decimal' : 'text'}
      value={text}
      placeholder={row.set ? '' : 'unset'}
      autocapitalize="off" autocorrect="off" spellcheck={false}
      onFocus={() => setEditing(true)}
      onBlur={() => { setEditing(false); commit() }}
      onInput={e => setText((e.currentTarget as HTMLInputElement).value)}
      onKeyDown={e => { if (e.key === 'Enter') { commit(); (e.currentTarget as HTMLInputElement).blur() } }}
    />
  )
}

function Chips({ items, empty = 'none' }: { items: readonly string[]; empty?: string }) {
  if (!items.length) return <div class="dv-note">{empty}</div>
  return <div class="dv-chips">{items.map(i => <span class="dv-chip">{i}</span>)}</div>
}

function Summary({ ctl, st }: { ctl: DevController; st: GameState | null }) {
  const eff = safeCall(() => ctl.hooks.tension(), 0)
  const view = safeCall(() => ctl.hooks.view(), null)
  return (
    <div class="dv-kv" data-dev="summary">
      <span>hour</span><span>{st?.hour ?? '–'}  <span class="dv-k">clock</span> {st ? formatClock(st.minute) : '–'}  <span class="dv-k">min</span> {st?.minute ?? '–'}</span>
      <span>tension</span>
      <span class="dv-row nowrap" style={{ margin: 0 }}>
        <span>{fixed(eff, 2)}</span>
        <span class="dv-meter dv-grow"><i style={{ width: `${Math.min(1, Math.max(0, eff)) * 100}%` }} /></span>
        <span class="dv-k">base {fixed(st?.tension, 2)}</span>
      </span>
      <span>view</span><span>{st?.view ?? '–'}{view && view.kind !== 'scene' ? ` (${view.kind})` : ''}{st?.returnView ? <span class="dv-k"> ← {st.returnView}</span> : null}</span>
      <span>loop</span><span>{st?.loop ?? 0}  <span class="dv-k">flashlight</span> {st?.flashlight ? 'on' : 'off'}  <span class="dv-k">scares</span> {safeCall(() => ctl.hooks.jumpScareCount(), 0)}</span>
    </div>
  )
}

/** read-only rows for the runtime state (refreshed by the panel's 1 s ticker and bus events) */
function Runtime({ st, ctl }: { st: GameState | null; ctl: DevController }) {
  const view = safeCall(() => ctl.hooks.view(), null)
  const rows = runtimeRows(st, view)
  return (
    <div class="dv-kv" data-dev="runtime" style={{ marginTop: '6px' }}>
      {rows.map(r => (
        <Fragment key={r.key}>
          <span data-row={r.key}>{r.key}</span>
          <span class="dv-mono" style={{ wordBreak: 'break-all' }}>{r.value}</span>
        </Fragment>
      ))}
    </div>
  )
}

export function FlagPanel({ ctl }: { ctl: DevController }) {
  const h = ctl.hooks
  useBusRefresh(h.bus, ['state:flag', 'state:minute', 'state:chapter', 'state:view', 'state:tension'])
  useTicker(1000)
  const [tab, setTab] = useState<Tab>('flags')
  const [q, setQ] = useState('')
  const [unset, setUnset] = useState(true)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<FlagType>('boolean')
  const [newVal, setNewVal] = useState('true')
  const [err, setErr] = useState<string | null>(null)
  const st = safeCall(() => h.state(), null)

  const set = (name: string, v: Primitive) => {
    try { h.setFlag(name, v); setErr(null) } catch (e) { setErr(`set ${name} failed: ${String(e)}`) }
  }

  // flags are mutated in place by the story engine: rebuilt on every render
  const rows = flagRows(st?.flags ?? {}, ctl.contentFlags, unset).filter(r => matchesQuery(q, r.name))

  const add = () => {
    const name = newName.trim()
    if (!name) { setErr('flag name required'); return }
    const v = newType === 'string' ? newVal : parseFlagValue(newType, newVal)
    if (v === null) { setErr(`"${newVal}" is not a ${newType}`); return }
    set(name, v)
    setNewName('')
  }

  return (
    <div data-dev="flags">
      <Summary ctl={ctl} st={st} />
      <Runtime ctl={ctl} st={st} />
      <div class="dv-tabs" style={{ marginTop: '8px' }}>
        {(['flags', 'state', 'log'] as Tab[]).map(t => (
          <button class={`dv-b sm${tab === t ? ' on' : ''}`} data-tab={t} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {err ? <div class="dv-err">{err}</div> : null}
      {tab === 'flags' ? (
        <>
          <div class="dv-row nowrap">
            <input class="dv-in dv-grow" type="search" placeholder="filter flags" value={q} autocapitalize="off" autocorrect="off" spellcheck={false}
              onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
            <label class="dv-check"><input type="checkbox" checked={unset} onChange={e => setUnset((e.currentTarget as HTMLInputElement).checked)} /><span>unset</span></label>
          </div>
          <table class="dv-table" data-dev="flag-table">
            <thead><tr><th>flag</th><th>value</th><th>type</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr class={r.set ? '' : 'unset'} data-flag={r.name} key={r.name}>
                  <td style={{ wordBreak: 'break-all' }}>{r.name}{r.known ? '' : <span class="dv-k" title="not referenced by content"> ?</span>}</td>
                  <td style={{ width: '45%' }}><FlagEditor row={r} onSet={v => set(r.name, v)} /></td>
                  <td>
                    <select class="dv-in" value={r.type} style={{ width: '74px' }}
                      onChange={e => set(r.name, convert(r.value, (e.currentTarget as HTMLSelectElement).value as FlagType))}>
                      <option value="boolean">bool</option><option value="number">num</option><option value="string">str</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <div class="dv-note">No flags{q ? ' match' : ''}.</div> : null}
          <div class="dv-sec">Add flag</div>
          <div class="dv-row nowrap">
            <input class="dv-in dv-grow" placeholder="name" value={newName} data-dev="new-flag-name" autocapitalize="off" autocorrect="off" spellcheck={false}
              onInput={e => setNewName((e.currentTarget as HTMLInputElement).value)} />
            <select class="dv-in" value={newType} onChange={e => {
              const t = (e.currentTarget as HTMLSelectElement).value as FlagType
              setNewType(t)
              setNewVal(String(defaultValue(t)))
            }}>
              <option value="boolean">bool</option><option value="number">num</option><option value="string">str</option>
            </select>
          </div>
          <div class="dv-row nowrap">
            <input class="dv-in dv-grow" placeholder="value" value={newVal} data-dev="new-flag-value" autocapitalize="off" autocorrect="off" spellcheck={false}
              onInput={e => setNewVal((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={e => { if (e.key === 'Enter') add() }} />
            <button class="dv-b" data-act="add-flag" onClick={add}>Set</button>
          </div>
        </>
      ) : null}
      {tab === 'state' ? (
        <div data-dev="state-lists">
          <div class="dv-sec">Fired triggers ({st?.fired.length ?? 0})</div>
          <Chips items={st?.fired ?? []} />
          <div class="dv-sec">Visited ({st?.visited.length ?? 0})</div>
          <Chips items={st?.visited ?? []} />
          <div class="dv-sec">Seen ({st?.seen.length ?? 0})</div>
          <Chips items={st?.seen ?? []} />
          <div class="dv-sec">Chat ({st?.chat.length ?? 0})</div>
          <Chips items={st?.chat ?? []} />
          <div class="dv-sec">Notes ({st?.notes.length ?? 0})</div>
          <Chips items={st?.notes ?? []} />
          <div class="dv-sec">Marks</div>
          <Chips items={Object.entries(st?.marks ?? {}).map(([k, v]) => `${k}: ${v}`)} />
          <div class="dv-sec">Endings seen</div>
          <Chips items={st?.endingsSeen ?? []} />
          <div class="dv-sec">Settings</div>
          <div class="dv-mono dv-k">{showValue(safeCall(() => h.settings(), null))}</div>
        </div>
      ) : null}
      {tab === 'log' ? <LogView ctl={ctl} /> : null}
    </div>
  )
}

function LogView({ ctl }: { ctl: DevController }) {
  useStore(ctl.log)
  const [filter, setFilter] = useState<LogFilter>('all')
  const [follow, setFollow] = useState(true)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const lines = ctl.log.lines.filter(l => (filter === 'all' || l.kind === filter) && matchesQuery(q, l.msg)).slice(-400)

  useLayoutEffect(() => {
    const el = box.current
    if (el && follow) el.scrollTop = el.scrollHeight
  })

  return (
    <div data-dev="log">
      <div class="dv-row">
        {(['all', 'trigger', 'action', 'warn', 'info'] as LogFilter[]).map(f => (
          <button class={`dv-b sm${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>
      <div class="dv-row nowrap">
        <input class="dv-in dv-grow" type="search" placeholder="filter log" value={q} autocapitalize="off" autocorrect="off" spellcheck={false}
          onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
        <button class={`dv-b sm${follow ? ' on' : ''}`} onClick={() => setFollow(!follow)}>Follow</button>
        <button class="dv-b sm" onClick={() => ctl.log.clear()}>Clear</button>
      </div>
      <div class="dv-log" ref={box} data-scroll="">
        {lines.length ? lines.map(l => (
          <div class={l.kind}><span class="t">{formatTime(l.t)}</span>{l.msg}</div>
        )) : <div class="dv-k">No log entries{ctl.log.lines.length ? ' match' : ' yet (the game logs triggers and actions in dev mode)'}.</div>}
      </div>
    </div>
  )
}
