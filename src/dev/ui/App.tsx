/** Dev tools root: DEV button, dock, floating panels, hotspot editor overlay. */
import type { ComponentChildren } from 'preact'
import { PANEL_TITLE, safeCall, type DevController } from '../controller'
import { fixed, formatClock } from '../format'
import { PANEL_IDS, type PanelId } from '../types'
import { AssetPanel } from './AssetPanel'
import { FlagPanel } from './FlagPanel'
import { useBusRefresh, useStore, useTicker, useViewport } from './hooks'
import { HotspotPanel } from './HotspotPanel'
import { JumpPanel } from './JumpPanel'
import { EditorOverlay } from './Overlay'
import { Panel } from './Panel'
import { RadarPanel } from './RadarPanel'

const SHORT: Record<PanelId, string> = { hotspots: 'Hotspots', radar: 'Radar', jump: 'Jump', flags: 'Flags', assets: 'Assets' }

function body(id: PanelId, ctl: DevController): ComponentChildren {
  switch (id) {
    case 'hotspots': return <HotspotPanel ctl={ctl} />
    case 'radar': return <RadarPanel ctl={ctl} />
    case 'jump': return <JumpPanel ctl={ctl} />
    case 'flags': return <FlagPanel ctl={ctl} />
    case 'assets': return <AssetPanel ctl={ctl} />
  }
}

function Status({ ctl }: { ctl: DevController }) {
  useBusRefresh(ctl.hooks.bus, ['state:view', 'state:minute', 'state:chapter'])
  useTicker(1000)
  const st = safeCall(() => ctl.hooks.state(), null)
  const fps = safeCall(() => ctl.hooks.rendererStats()?.fps ?? null, null)
  return (
    <span class="dv-status" data-dev="status">
      {st ? `${st.view} · ${formatClock(st.minute)} (ch ${st.hour})` : 'no game state'}
      {typeof fps === 'number' ? ` · ${fixed(fps, 0)} fps` : ''}
      {safeCall(() => ctl.hooks.freeRoam, false) ? ' · FREE ROAM' : ''}
    </span>
  )
}

export function App({ ctl }: { ctl: DevController }) {
  useStore(ctl)
  const vp = useViewport()
  const L = ctl.layout
  const front = L.order.filter(id => L.panels[id].open).slice(-1)[0]
  return (
    <div class="dv-root">
      {L.visible && L.panels.hotspots.open ? <EditorOverlay ctl={ctl} /> : null}
      {L.visible ? L.order.filter(id => L.panels[id].open).map((id, i) => (
        <Panel key={id} id={id} ctl={ctl} z={10 + i} front={id === front} vw={vp.w} vh={vp.h}>{body(id, ctl)}</Panel>
      )) : null}
      {L.visible ? (
        <div class="dv-dock" data-dev="dock" style={{ zIndex: 100 }}>
          {PANEL_IDS.map(id => (
            <button class={`dv-b${L.panels[id].open ? ' on' : ''}`} data-open={id} title={PANEL_TITLE[id]} onClick={() => ctl.togglePanel(id)}>
              {SHORT[id]}
            </button>
          ))}
          <button class="dv-b sm" title="reset panel positions" onClick={() => ctl.resetLayout()}>⟲</button>
          <Status ctl={ctl} />
        </div>
      ) : null}
      <button class={`dv-dev${L.visible ? ' on' : ''}`} data-dev="toggle" style={{ zIndex: 101 }} aria-label="toggle dev tools"
        onClick={() => ctl.toggleVisible()}>
        DEV
      </button>
    </div>
  )
}
