/**
 * Corner controls: menu (top-right), phone + flashlight quick toggle (bottom-right), back on close-ups.
 * HudClock: the small real-time clock (top-left), rendered separately so it can sit above choices, the trace sheet
 * and the phone.
 */
import { useEffect, useState } from 'preact/hooks'
import type { UIActions, UIState } from '../types'
import { IconBack, IconFlashlight, IconMenu, IconPhone } from '../icons'
import { totalUnread } from '../logic/chat'
import { formatClock } from '../logic/clock'

interface Props {
  state: UIState
  actions: UIActions
}

/** a modal overlay is up: corner controls step aside */
export function overlayOpen(s: UIState): boolean {
  return !!(s.title || s.ending || s.doc || s.choice || s.trace || s.settingsOpen || s.loading || s.phone.open || s.card)
}

/** the HUD clock shows when switched on, except under the title, the ending, the document reader and the hour card */
export function hudClockVisible(s: Pick<UIState, 'hudClock' | 'mounted' | 'title' | 'ending' | 'doc' | 'card'>): boolean {
  return !!s.hudClock && !!s.mounted && !s.title && !s.ending && !s.doc && !s.card
}

export function HudClock({ state }: { state: UIState }) {
  const show = hudClockVisible(state)
  return (
    <div class={`ui-hudclock${show ? '' : ' gone'}`} data-ui="hud-clock" aria-hidden={!show}>
      {formatClock(state.phone.minute)}
    </div>
  )
}

export function Hud({ state, actions }: Props) {
  const p = state.phone
  const [buzzing, setBuzzing] = useState(false)

  useEffect(() => {
    if (!p.buzz) return
    setBuzzing(true)
    const id = setTimeout(() => setBuzzing(false), 950)
    return () => clearTimeout(id)
  }, [p.buzz])

  const hidden = !state.mounted || overlayOpen(state)
  const blocked = state.inputBlocked
  // a ringing phone stays visible during cutscenes so the call is seen, but can't be tapped
  const showPhone = !hidden && (!blocked || p.ringing)
  const showRest = !hidden && !blocked
  const unread = totalUnread(p.unread)
  const showBack = showRest && (state.viewKind === 'closeup' || state.viewKind === 'cctv')

  const tap = (fn: () => void) => (e: Event) => {
    e.stopPropagation()
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    fn()
  }

  return (
    <div class="ui-hud">
      <button
        class={`ui-hbtn ui-menu${showRest ? '' : ' gone'}`}
        data-ui="menu"
        aria-label={actions.t('settings.title')}
        onTouchEnd={tap(() => actions.openSettings())}
        onClick={tap(() => actions.openSettings())}
      >
        <IconMenu />
        <span class="ui-hlabel">{actions.t('hud.menu')}</span>
      </button>
      <div class="ui-hud-br">
        <button
          class={`ui-hbtn ui-flash${p.flashlight ? ' on' : ''}${p.flashlightDisabled ? ' disabled' : ''}${showRest ? '' : ' gone'}`}
          data-ui="flash-quick"
          aria-label={actions.t('phone.flashlight')}
          aria-pressed={p.flashlight}
          onTouchEnd={tap(() => actions.toggleFlashlight())}
          onClick={tap(() => actions.toggleFlashlight())}
        >
          <IconFlashlight />
          <span class="ui-hlabel">{actions.t('hud.flash')}</span>
        </button>
        <button
          class={`ui-hbtn ui-phonebtn${buzzing ? ' buzz' : ''}${p.ringing ? ' ringing' : ''}${showPhone ? '' : ' gone'}${blocked ? ' inert' : ''}`}
          data-ui="phone"
          aria-label={actions.t('phone.open')}
          onTouchEnd={tap(() => { if (!blocked) actions.openPhone() })}
          onClick={tap(() => { if (!blocked) actions.openPhone() })}
        >
          <span class="ui-ring-pulse" />
          <IconPhone />
          <span class="ui-hlabel">{actions.t('hud.phone')}</span>
          {unread > 0 ? <span class="ui-dot" /> : null}
        </button>
      </div>
      <button
        class={`ui-hbtn ui-back${showBack ? '' : ' gone'}`}
        data-ui="back"
        aria-label={actions.t('phone.back')}
        onTouchEnd={tap(() => actions.back())}
        onClick={tap(() => actions.back())}
      >
        <IconBack />
        <span class="ui-hlabel">{actions.t('phone.back')}</span>
      </button>
    </div>
  )
}
