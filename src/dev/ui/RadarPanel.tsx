/**
 * Sound radar: top-down view around the listener (centre, facing up = the current view's yaw). Every active source
 * from audio.debugSources() is a dot at its azimuth (relative to the listener) and log-scaled distance, coloured by
 * bus, hollow when occluded, sized by level. Non-positional beds show as a ring around the listener.
 */
import { useRef, useState } from 'preact/hooks'
import type { AudioSourceInfo } from '../../core/contracts'
import { busColor, BUS_COLORS, type AudioInfoLite } from '../audio'
import { safeCall, type DevController } from '../controller'
import { fixed } from '../format'
import { dotSize, levelToDb, meterFill, polarToXY, radarRadius, RADAR_RINGS, RADAR_SCALE } from '../geometry'
import { useFrame } from './hooks'

interface Dot { key: string; x: number; y: number }

const OCCLUDED = 0.02

function drawRadar(
  ctx: CanvasRenderingContext2D, size: number, sources: AudioSourceInfo[], yaw: number,
  sel: string | null, solo: string | null, muted: ReadonlySet<string>, labels: boolean,
): Dot[] {
  const c = size / 2
  const R = c - 16
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#090c10'
  ctx.beginPath(); ctx.arc(c, c, R + 10, 0, Math.PI * 2); ctx.fill()

  // listener cone (facing up)
  ctx.fillStyle = 'rgba(95,224,143,0.07)'
  ctx.beginPath()
  ctx.moveTo(c, c)
  ctx.arc(c, c, R, -Math.PI / 2 - Math.PI / 6, -Math.PI / 2 + Math.PI / 6)
  ctx.closePath()
  ctx.fill()

  // distance rings (log scale)
  ctx.font = '9px ui-monospace, Menlo, monospace'
  ctx.lineWidth = 1
  for (const d of RADAR_RINGS) {
    const r = radarRadius(d, R)
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.fillText(`${d}m`, c + 3, c - r + 10)
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'
  ctx.beginPath(); ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R); ctx.stroke()

  // location north (az 0 of the location) relative to the listener
  const [nx, ny] = polarToXY(-yaw, R + 8)
  ctx.fillStyle = '#56c4ff'
  ctx.font = 'bold 10px ui-monospace, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('N', c + nx, c + ny)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // non-positional beds: a ring around the listener
  let bedLevel = 0
  for (const s of sources) if (!(s.dist > 0)) bedLevel = Math.max(bedLevel, s.level)
  if (bedLevel > 0) {
    ctx.strokeStyle = 'rgba(63,208,201,0.6)'
    ctx.lineWidth = 1 + 5 * meterFill(bedLevel)
    ctx.beginPath(); ctx.arc(c, c, 13, 0, Math.PI * 2); ctx.stroke()
  }

  // listener
  ctx.fillStyle = '#5fe08f'
  ctx.beginPath(); ctx.moveTo(c, c - 7); ctx.lineTo(c + 5, c + 5); ctx.lineTo(c - 5, c + 5); ctx.closePath(); ctx.fill()

  const dots: Dot[] = []
  for (const s of sources) {
    if (!(s.dist > 0)) continue
    const [dx, dy] = polarToXY(Number.isFinite(s.az) ? s.az : 0, radarRadius(s.dist, R, RADAR_SCALE))
    const x = c + dx
    const y = c + dy
    const r = dotSize(s.level)
    const dim = (solo !== null && solo !== s.key) || muted.has(s.key)
    const col = busColor(s.bus)
    ctx.globalAlpha = dim ? 0.25 : 1
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2)
    if (s.occlusion > OCCLUDED) {
      ctx.lineWidth = 2
      ctx.strokeStyle = col
      ctx.stroke()
    } else {
      ctx.fillStyle = col
      ctx.fill()
    }
    if (s.key === sel) {
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#ffffff'
      ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke()
    }
    if (labels) {
      ctx.font = '9px ui-monospace, Menlo, monospace'
      ctx.fillStyle = 'rgba(230,236,242,0.85)'
      ctx.fillText(s.sound, x + r + 3, y + 3)
    }
    ctx.globalAlpha = 1
    dots.push({ key: s.key, x, y })
  }
  return dots
}

export function RadarPanel({ ctl }: { ctl: DevController }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const dots = useRef<Dot[]>([])
  const lastDraw = useRef(0)
  const lastList = useRef(0)
  const [sources, setSources] = useState<AudioSourceInfo[]>([])
  const [info, setInfo] = useState<AudioInfoLite | null>(null)
  const [buses, setBuses] = useState<Record<string, number> | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [labels, setLabels] = useState(true)
  const selRef = useRef(sel)
  selRef.current = sel
  const labelsRef = useRef(labels)
  labelsRef.current = labels
  const size = 284

  // polls ~12 Hz while the panel is expanded
  useFrame(now => {
    if (now - lastDraw.current < 80) return
    lastDraw.current = now
    const list = safeCall(() => ctl.hooks.audioSources(), [] as AudioSourceInfo[])
    const inf = ctl.audio.info()
    const view = safeCall(() => ctl.hooks.view(), null)
    const yaw = typeof inf?.yaw === 'number' ? inf.yaw : view?.yaw ?? 0
    const c = canvas.current
    if (c) {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = Math.round(size * dpr)
      if (c.width !== W) { c.width = W; c.height = W }
      const ctx = c.getContext('2d')
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        dots.current = drawRadar(ctx, size, list, yaw, selRef.current, ctl.solo, ctl.muted, labelsRef.current)
      }
    }
    if (now - lastList.current > 250) {
      lastList.current = now
      setSources(list)
      setInfo(inf)
      setBuses(ctl.audio.buses())
      ctl.pruneAudio(new Set(list.map(s => s.key)))
    }
  }, !ctl.layout.panels.radar.collapsed)

  const onCanvasDown = (e: PointerEvent) => {
    const c = canvas.current
    if (!c) return
    const r = c.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * size
    const y = ((e.clientY - r.top) / r.height) * size
    let best: string | null = null
    let bd = 18 * 18
    for (const d of dots.current) {
      const dd = (d.x - x) ** 2 + (d.y - y) ** 2
      if (dd <= bd) { bd = dd; best = d.key }
    }
    setSel(best)
  }

  const sorted = [...sources].sort((a, b) => (a.bus === b.bus ? a.key.localeCompare(b.key) : a.bus.localeCompare(b.bus)))
  const view = safeCall(() => ctl.hooks.view(), null)
  const yaw = typeof info?.yaw === 'number' ? info.yaw : view?.yaw ?? 0
  const unlocked = safeCall(() => ctl.hooks.audio.unlocked, false)
  const space = info?.space ?? safeCall(() => ctl.hooks.audio.space, null)

  return (
    <div data-dev="radar">
      <canvas ref={canvas} class="dv-radar" style={{ width: `${size}px`, height: `${size}px` }} onPointerDown={onCanvasDown} />
      <div class="dv-row" style={{ justifyContent: 'center' }}>
        {Object.entries(BUS_COLORS).map(([b, col]) => (
          <span class="dv-k"><span class="dv-swatch" style={{ background: col }} /> {b}</span>
        ))}
        <span class="dv-k">○ occluded</span>
      </div>
      <div class="dv-kv">
        <span>yaw</span><span>{fixed(yaw, 0)}°</span>
        <span>space</span><span>{space ?? '–'}</span>
        <span>context</span><span>{info?.state ?? (unlocked ? 'unlocked' : 'locked')}{unlocked ? '' : ' (tap the game to unlock)'}</span>
        <span>sources</span><span>{sources.length}</span>
      </div>
      {buses ? (
        <>
          <div class="dv-sec">Buses</div>
          {Object.entries(buses).map(([b, lv]) => (
            <div class="dv-row nowrap">
              <span style={{ width: '52px', color: b === 'master' ? '#d6dce3' : busColor(b) }}>{b}</span>
              <div class={`dv-meter dv-grow${lv > 0.7 ? ' over' : lv > 0.35 ? ' hot' : ''}`}><i style={{ width: `${meterFill(lv) * 100}%` }} /></div>
              <span class="dv-k" style={{ width: '48px', textAlign: 'right' }}>{fixed(levelToDb(lv), 0)} dB</span>
            </div>
          ))}
        </>
      ) : null}
      <div class="dv-row">
        <span class="dv-sec dv-grow" style={{ margin: 0 }}>Sources</span>
        <button class={`dv-b sm${labels ? ' on' : ''}`} onClick={() => setLabels(!labels)}>Labels</button>
        {ctl.audio.canSolo && ctl.solo ? <button class="dv-b sm warn" onClick={() => ctl.setSolo(null)}>Unsolo</button> : null}
      </div>
      {sorted.length ? (
        <table class="dv-table" data-dev="sources">
          <thead>
            <tr><th /><th>sound</th><th>az · dist</th><th>level</th>{ctl.audio.canSolo ? <th /> : null}{ctl.audio.canMute ? <th /> : null}</tr>
          </thead>
          <tbody>
            {sorted.map(s => (
              <tr style={{ background: s.key === sel ? 'rgba(255,255,255,0.06)' : undefined }} onClick={() => setSel(s.key)}>
                <td><span class="dv-swatch" style={{ background: s.occlusion > OCCLUDED ? 'transparent' : busColor(s.bus), border: `2px solid ${busColor(s.bus)}` }} /></td>
                <td title={`${s.key} · occlusion ${fixed(s.occlusion, 2)} · el ${fixed(s.el, 0)}°`} style={{ maxWidth: '104px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.sound}</td>
                <td class="num" style={{ whiteSpace: 'nowrap' }}>{s.dist > 0 ? `${fixed(s.az, 0)}° ${fixed(s.dist, 1)}m` : 'bed'}{s.occlusion > OCCLUDED ? <span class="dv-k"> o{fixed(s.occlusion, 1)}</span> : null}</td>
                <td style={{ width: '44px' }}><div class="dv-meter"><i style={{ width: `${meterFill(s.level) * 100}%` }} /></div></td>
                {ctl.audio.canSolo ? (
                  <td><button class={`dv-b sm${ctl.solo === s.key ? ' on' : ''}`} onClick={e => { e.stopPropagation(); ctl.setSolo(ctl.solo === s.key ? null : s.key) }}>S</button></td>
                ) : null}
                {ctl.audio.canMute ? (
                  <td><button class={`dv-b sm${ctl.muted.has(s.key) ? ' warn' : ''}`} onClick={e => { e.stopPropagation(); ctl.setMuted(s.key, !ctl.muted.has(s.key)) }}>M</button></td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div class="dv-note">No active sources{unlocked ? '.' : ' (audio is locked until the first tap).'}</div>
      )}
      {!ctl.audio.canSolo && !ctl.audio.canMute ? <div class="dv-note">This audio engine has no solo / mute debug API.</div> : null}
    </div>
  )
}
