/** Settings panel: volumes (sliders), toggles, quality, fullscreen, back and return-to-title. */
import { useRef } from 'preact/hooks'
import type { Settings as S } from '../../core/contracts'
import type { UIActions } from '../types'
import { fullscreenSupported, isStandalone } from '../platform'
import { IconFullscreen } from '../icons'

interface Props {
  settings: S
  actions: UIActions
  hintsAvailable: boolean
  /** opened from the title screen: no return-to-title */
  fromTitle: boolean
  fullscreen: boolean
}

const VOLUMES = ['master', 'amb', 'sfx', 'voice', 'music'] as const
const QUALITIES = ['auto', 'high', 'medium', 'low'] as const

export function SettingsPanel({ settings, actions, hintsAvailable, fromTitle, fullscreen }: Props) {
  const { t } = actions
  const set = (patch: Partial<S>) => actions.changeSettings({ ...settings, ...patch })
  const showFullscreen = fullscreenSupported() && !isStandalone() && !fullscreen

  const toggles: { key: 'subtitles' | 'jumpScares' | 'hints' | 'motion'; show: boolean }[] = [
    { key: 'subtitles', show: true },
    { key: 'jumpScares', show: true },
    { key: 'hints', show: hintsAvailable },
    { key: 'motion', show: true },
  ]

  return (
    <div class="ui-settings" role="dialog" data-ui="settings" onClick={e => { if (e.target === e.currentTarget) actions.closeSettings() }}>
      <div class="ui-settings-panel">
        <h2 class="ui-settings-title">{t('settings.title')}</h2>
        <div class="ui-settings-body" data-scroll>
          <div class="ui-sgroup">
            {VOLUMES.map(k => (
              <div class="ui-srow" key={k}>
                <span class="ui-slabel">{t(`settings.${k}`)}</span>
                <Slider value={settings[k]} onChange={v => set({ [k]: v } as Partial<S>)} name={k} />
              </div>
            ))}
          </div>
          <div class="ui-sgroup">
            {toggles.filter(x => x.show).map(({ key }) => (
              <div class="ui-srow" key={key}>
                <span class="ui-slabel">{t(`settings.${key}`)}</span>
                <Toggle
                  on={settings[key]}
                  name={key}
                  labels={[t('on'), t('off')]}
                  onChange={v => {
                    // turning parallax on asks iOS for motion access inside this tap
                    if (key === 'motion' && v) actions.requestMotion()
                    set({ [key]: v } as Partial<S>)
                  }}
                />
              </div>
            ))}
            <div class="ui-srow">
              <span class="ui-slabel">{t('settings.quality')}</span>
              <div class="ui-seg" role="radiogroup">
                {QUALITIES.map(q => (
                  <button
                    key={q}
                    class={settings.quality === q ? 'on' : ''}
                    data-ui={`quality-${q}`}
                    role="radio"
                    aria-checked={settings.quality === q}
                    onClick={() => set({ quality: q })}
                  >
                    {t(`settings.quality.${q}`)}
                  </button>
                ))}
              </div>
            </div>
            {showFullscreen ? (
              <div class="ui-srow">
                <button class="ui-chip" data-ui="settings-fullscreen" onClick={() => actions.requestFullscreen()}>
                  <IconFullscreen class="ui-glyph" />{t('settings.fullscreen')}
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <div class="ui-settings-foot">
          {fromTitle ? null : <button class="ui-sbtn quiet" data-ui="settings-quit" onClick={() => actions.quitToTitle()}>{t('settings.quit')}</button>}
          <button class="ui-sbtn" data-ui="settings-back" onClick={() => actions.closeSettings()}>{t('settings.back')}</button>
        </div>
      </div>
    </div>
  )
}

/** a large-track slider: tap anywhere or drag; emits at most every 80 ms while dragging, and on release */
function Slider({ value, onChange, name }: { value: number; onChange: (v: number) => void; name: string }) {
  const track = useRef<HTMLDivElement>(null)
  const st = useRef<{ id: number | null; lastEmit: number; pending: number | null; timer: ReturnType<typeof setTimeout> | null }>({ id: null, lastEmit: 0, pending: null, timer: null })
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

  const valueAt = (x: number) => {
    const el = track.current
    if (!el) return v
    const r = el.getBoundingClientRect()
    return Math.round(Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * 100) / 100
  }
  const show = (nv: number) => {
    const el = track.current
    if (el) el.style.setProperty('--v', String(nv))
  }
  const emit = (nv: number, force = false) => {
    const s = st.current
    const now = performance.now()
    if (force || now - s.lastEmit > 80) {
      if (s.timer) { clearTimeout(s.timer); s.timer = null }
      s.lastEmit = now
      s.pending = null
      onChange(nv)
      return
    }
    s.pending = nv
    if (!s.timer) {
      s.timer = setTimeout(() => {
        s.timer = null
        if (s.pending !== null) emit(s.pending, true)
      }, 90)
    }
  }
  const down = (e: PointerEvent) => {
    if (!e.isPrimary) return
    e.preventDefault()
    st.current.id = e.pointerId
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId) } catch { /* ignore */ }
    const nv = valueAt(e.clientX)
    show(nv)
    emit(nv)
  }
  const move = (e: PointerEvent) => {
    if (st.current.id !== e.pointerId) return
    const nv = valueAt(e.clientX)
    show(nv)
    emit(nv)
  }
  const up = (e: PointerEvent) => {
    if (st.current.id !== e.pointerId) return
    st.current.id = null
    const nv = valueAt(e.clientX)
    show(nv)
    emit(nv, true)
  }
  return (
    <div
      class="ui-slider"
      ref={track}
      data-ui={`slider-${name}`}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      style={{ '--v': String(v) }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <i class="ui-slider-track"><b /></i>
      <i class="ui-slider-thumb" />
    </div>
  )
}

function Toggle({ on, onChange, name, labels }: { on: boolean; onChange: (v: boolean) => void; name: string; labels: [string, string] }) {
  return (
    <button class={`ui-toggle${on ? ' on' : ''}`} data-ui={`toggle-${name}`} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span class="ui-toggle-text">{on ? labels[0] : labels[1]}</span>
      <i><b /></i>
    </button>
  )
}
