/** Jump to an hour (chapter + clock), jump to any view (searchable, grouped by location), free roam. */
import { useMemo, useState } from 'preact/hooks'
import { HOUR_MINUTE, HOURS, type HourId } from '../../content/schema'
import { safeCall, type DevController } from '../controller'
import { formatClock, matchesQuery } from '../format'
import { useBusRefresh } from './hooks'

/** the next chapter's start minute (the clock stays below it inside a chapter) */
export function chapterEnd(hour: HourId): number {
  const i = HOURS.indexOf(hour)
  const next = HOURS[i + 1]
  return next ? HOUR_MINUTE[next] : 24 * 60
}

interface OptionalHooks { setMinute?: (m: number) => void }

export function JumpPanel({ ctl }: { ctl: DevController }) {
  const h = ctl.hooks
  useBusRefresh(h.bus, ['state:view', 'state:chapter', 'state:minute'])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [minuteText, setMinuteText] = useState('')
  const [, bump] = useState(0)

  const state = safeCall(() => h.state(), null)
  const cur = safeCall(() => h.view(), null)
  const hour = state?.hour

  const groups = useMemo(() => {
    const views = safeCall(() => h.views(), [])
    const locs = safeCall(() => h.locations(), [])
    const byLoc = new Map(locs.map(l => [l.id, l]))
    const out = new Map<string, { id: string; name: string; floor: number; views: typeof views }>()
    for (const v of views) {
      const l = byLoc.get(v.locationId)
      let g = out.get(v.locationId)
      if (!g) out.set(v.locationId, (g = { id: v.locationId, name: l?.name ?? '', floor: l?.floor ?? 0, views: [] }))
      g.views.push(v)
    }
    return [...out.values()].sort((a, b) => a.floor - b.floor || a.id.localeCompare(b.id))
  }, [h])

  const jump = (id: string) => {
    setBusy(id)
    setErr(null)
    Promise.resolve()
      .then(() => h.jumpToView(id))
      .catch(e => setErr(`jump to ${id} failed: ${String(e)}`))
      .finally(() => setBusy(null))
  }

  const jumpHour = (hr: HourId) => {
    try { h.jumpToHour(hr) } catch (e) { setErr(`jump to ${hr} failed: ${String(e)}`) }
  }

  const setMinute = () => {
    const st = safeCall(() => h.state(), null)
    const m = Math.round(Number(minuteText))
    if (!st || !Number.isFinite(m) || m < 0) { setErr('minute: enter a number of game minutes since 23:00'); return }
    setErr(null)
    const opt = h as unknown as OptionalHooks
    if (typeof opt.setMinute === 'function') { opt.setMinute(m); return }
    // no setMinute hook: enter the chapter that contains m, then place the clock directly (minute triggers don't fire)
    const target = [...HOURS].reverse().find(x => HOUR_MINUTE[x] <= m) ?? HOURS[0]
    if (st.hour !== target) h.jumpToHour(target)
    const live = h.state()
    live.minute = Math.min(m, chapterEnd(live.hour) - 1)
    h.bus.emit('state:minute', { minute: live.minute })
    try { h.ui.phone.setClock(live.minute) } catch { /* UI may not be mounted */ }
  }

  const freeRoamSupported = typeof h.setFreeRoam === 'function'
  const free = safeCall(() => h.freeRoam, false)

  return (
    <div data-dev="jump">
      <div class="dv-sec">Hour</div>
      <div class="dv-row">
        {HOURS.map(hr => (
          <button class={`dv-b sm${hr === hour ? ' on' : ''}`} data-hour={hr} onClick={() => jumpHour(hr)}>{hr}</button>
        ))}
      </div>
      <div class="dv-row nowrap">
        <span class="dv-k">clock</span>
        <span data-dev="clock">{state ? `${formatClock(state.minute)} (min ${state.minute}, ${state.clockMode})` : '–'}</span>
      </div>
      <div class="dv-row nowrap">
        <input class="dv-in dv-grow" inputMode="numeric" placeholder="game minute (0 = 23:00)" value={minuteText}
          onInput={e => setMinuteText((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={e => { if (e.key === 'Enter') setMinute() }} />
        <button class="dv-b" onClick={setMinute}>Set minute</button>
      </div>
      {typeof (h as unknown as OptionalHooks).setMinute !== 'function' ? (
        <div class="dv-note">Set minute enters the hour that contains it, then moves the clock directly (minute triggers in between don't fire).</div>
      ) : null}

      <div class="dv-sec">Navigation</div>
      <div class="dv-row">
        <label class="dv-check" data-act="freeroam">
          <input type="checkbox" checked={free} disabled={!freeRoamSupported}
            onChange={e => {
              try { h.setFreeRoam((e.currentTarget as HTMLInputElement).checked) } catch (x) { setErr(String(x)) }
              bump(n => n + 1)
            }} />
          <span>Free roam (locked exits open)</span>
        </label>
      </div>
      <div class="dv-row">
        <button class="dv-b sm" disabled={!cur} onClick={() => cur && jump(cur.id)}>Re-enter view</button>
        <span class="dv-k">now: <span class="dv-v" data-dev="cur-view">{cur?.id ?? '–'}</span></span>
      </div>
      {err ? <div class="dv-err">{err}</div> : null}

      <div class="dv-sec">Views</div>
      <input class="dv-in" style={{ width: '100%' }} type="search" placeholder="search id, label, location" value={q} data-dev="view-search"
        autocapitalize="off" autocorrect="off" spellcheck={false}
        onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
      {groups.map(g => {
        const views = g.views.filter(v => matchesQuery(q, v.id, v.label, g.id, g.name, v.kind))
        if (!views.length) return null
        const isClosed = !q && closed[g.id]
        return (
          <div key={g.id}>
            <div class="dv-group" onClick={() => setClosed({ ...closed, [g.id]: !closed[g.id] })}>
              <span>{isClosed ? '▸' : '▾'}</span>
              <span>{g.id}</span>
              <span class="dv-k">{g.name} · {g.floor}F · {views.length}</span>
            </div>
            {isClosed ? null : (
              <div class="dv-list">
                {views.map(v => (
                  <div class={`dv-item${v.id === cur?.id ? ' cur' : ''}`} data-view={v.id} onClick={() => jump(v.id)}>
                    <span class="dv-grow">{v.id}{v.label ? <span class="dv-k"> · {v.label}</span> : null}</span>
                    {v.kind !== 'scene' ? <span class="dv-tag">{v.kind}</span> : null}
                    {busy === v.id ? <span class="dv-k">…</span> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
