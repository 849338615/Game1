/** Asset overlay: the current view's files with real / placeholder / missing status, renderer and audio stats. */
import { useEffect, useMemo } from 'preact/hooks'
import type { RenderStats } from '../../core/contracts'
import { collectViewAssets, type AssetGroup, type AssetStatus } from '../assets'
import { safeCall, type DevController } from '../controller'
import { fixed, formatBytes } from '../format'
import { useBusRefresh, useStore, useTicker } from './hooks'

/** TECH_PLAN memory budget */
const TEXTURE_BUDGET_MB = 160
const VIDEO_ELEMENTS = 6

function Meter({ value, max }: { value: number; max: number }) {
  const f = max > 0 ? value / max : 0
  return (
    <span class={`dv-meter dv-grow${f > 1 ? ' over' : f > 0.8 ? ' hot' : ''}`} style={{ display: 'block' }}>
      <i style={{ width: `${Math.min(1, Math.max(0, f)) * 100}%` }} />
    </span>
  )
}

const GROUP_TITLE: Record<AssetGroup, string> = { image: 'Images', video: 'Video', audio: 'Audio' }

export function AssetPanel({ ctl }: { ctl: DevController }) {
  const h = ctl.hooks
  useBusRefresh(h.bus, ['state:view'])
  useStore(ctl.probe)
  useTicker(500)
  useEffect(() => { void ctl.probe.loadManifest() }, [ctl])

  const view = safeCall(() => h.view(), null)
  const refs = useMemo(() => collectViewAssets(view, h.content), [view, h.content])
  const statuses = refs.map(r => ctl.probe.status(r.path))
  const counts: Record<AssetStatus, number> = { real: 0, placeholder: 0, missing: 0, checking: 0, unknown: 0 }
  for (const s of statuses) counts[s]++

  const rs: RenderStats | null = safeCall(() => h.rendererStats(), null)
  const ai = ctl.audio.info()
  const srcCount = safeCall(() => h.audioSources().length, 0)

  let lastGroup: AssetGroup | null = null
  return (
    <div data-dev="assets">
      <div class="dv-row">
        <span class="dv-grow">
          <span class="dv-k">view</span> {view?.id ?? '–'}
          {(view as { variants?: string[] } | null)?.variants?.length ? <span class="dv-k"> · variants {(view as { variants?: string[] }).variants!.join(', ')}</span> : null}
        </span>
        <button class="dv-b sm" onClick={() => ctl.probe.refresh()}>Recheck</button>
      </div>
      <div class="dv-row" data-dev="asset-counts">
        <span class="dv-tag real">real {counts.real}</span>
        <span class="dv-tag placeholder">placeholder {counts.placeholder}</span>
        <span class="dv-tag missing">missing {counts.missing}</span>
        {counts.checking ? <span class="dv-tag checking">checking {counts.checking}</span> : null}
        {counts.unknown ? <span class="dv-tag unknown">unknown {counts.unknown}</span> : null}
      </div>
      <div class="dv-note">
        Manifest: {ctl.probe.manifestState === 'ok' ? `${ctl.probe.placeholderCount} placeholder files tracked`
          : ctl.probe.manifestState === 'failed' ? 'public/assets/.placeholders.json unavailable (status from HEAD only)' : 'loading…'}
      </div>
      {refs.length ? (
        <table class="dv-table" data-dev="asset-table">
          <tbody>
            {refs.map((r, i) => {
              const head = r.group !== lastGroup ? <tr><td colSpan={2} class="dv-sec" style={{ borderTop: 0 }}>{GROUP_TITLE[r.group]}</td></tr> : null
              lastGroup = r.group
              const st = statuses[i]!
              return (
                <>
                  {head}
                  <tr data-asset={r.path} data-status={st}>
                    <td style={{ width: '76px' }}><span class={`dv-tag ${st}`}>{st}</span></td>
                    <td>
                      <div style={{ wordBreak: 'break-all' }}>{r.path}</div>
                      <div class="dv-k" style={{ fontSize: '10px' }}>{r.role}</div>
                    </td>
                  </tr>
                </>
              )
            })}
          </tbody>
        </table>
      ) : <div class="dv-note">No view on screen.</div>}

      <div class="dv-sec">Renderer</div>
      {rs ? (
        <div class="dv-kv" data-dev="render-stats">
          <span>backend</span><span>{rs.backend} · quality {rs.quality}</span>
          <span>fps</span><span>{fixed(rs.fps, 0)}</span>
          <span>textures</span><span>{rs.textures}</span>
          <span>texture MB</span>
          <span class="dv-row nowrap" style={{ margin: 0 }}>
            <span style={{ width: '92px' }}>{fixed(rs.textureMB, 1)} / {TEXTURE_BUDGET_MB}</span><Meter value={rs.textureMB} max={TEXTURE_BUDGET_MB} />
          </span>
          <span>videos</span>
          <span class="dv-row nowrap" style={{ margin: 0 }}>
            <span style={{ width: '92px' }}>{rs.videos} / {VIDEO_ELEMENTS}</span><Meter value={rs.videos} max={VIDEO_ELEMENTS} />
          </span>
        </div>
      ) : <div class="dv-note">Renderer stats unavailable.</div>}

      <div class="dv-sec">Audio</div>
      <div class="dv-kv" data-dev="audio-stats">
        <span>context</span><span>{ai?.state ?? '–'} · {safeCall(() => h.audio.unlocked, false) ? 'unlocked' : 'locked'}</span>
        <span>space</span><span>{ai?.space ?? safeCall(() => h.audio.space, null) ?? '–'}{ai?.location ? ` · ${ai.location}` : ''}</span>
        <span>sources</span><span>{ai?.sources ?? srcCount}{typeof ai?.streams === 'number' ? ` · streams ${ai.streams}` : ''}{typeof ai?.pools === 'number' ? ` · pools ${ai.pools}` : ''}</span>
        {ai?.media ? <><span>media els</span><span>{ai.media.busy} busy · {ai.media.playing} playing · {ai.media.total} pool</span></> : null}
        {ai?.buffers ? (
          <>
            <span>buffers</span>
            <span class="dv-row nowrap" style={{ margin: 0 }}>
              <span style={{ width: '128px' }}>{formatBytes(ai.buffers.bytes)} / {formatBytes(ai.buffers.budget)}</span>
              <Meter value={ai.buffers.bytes} max={ai.buffers.budget} />
            </span>
            <span>decoded</span><span>{ai.buffers.count} · pending {ai.buffers.pending} · failed {ai.buffers.failed}</span>
          </>
        ) : null}
        {ai?.tension ? <><span>tension</span><span>{fixed(ai.tension.value, 2)} → {fixed(ai.tension.target, 2)} · ♥ {fixed(ai.tension.bpm, 0)} bpm{ai.tension.drone ? ' · drone' : ''}</span></> : null}
        {ai?.sampleRate ? <><span>rate</span><span>{ai.sampleRate} Hz</span></> : null}
      </div>
    </div>
  )
}
