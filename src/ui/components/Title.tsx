/** Title screen: name, subtitle, headphone notice, start / continue / settings, motion and fullscreen helpers. */
import { useEffect, useRef, useState } from 'preact/hooks'
import type { TitleState, UIActions } from '../types'
import { IconFullscreen, IconHeadphones, IconMotion } from '../icons'
import { fullscreenSupported, isIOS, isStandalone, motionPermissionRequired, motionPermissionState } from '../platform'

interface Props {
  state: TitleState
  actions: UIActions
  fullscreen: boolean
  settingsOpen: boolean
}

export function Title({ state, actions, fullscreen, settingsOpen }: Props) {
  const { t } = actions
  const picked = useRef(false)
  const [confirmNew, setConfirmNew] = useState(false)
  const [motion, setMotion] = useState(motionPermissionState())
  const showMotion = motionPermissionRequired() && motion !== 'granted'
  const standalone = isStandalone()
  const showFullscreen = fullscreenSupported() && !standalone && !fullscreen
  const showHomeHint = isIOS() && !standalone

  useEffect(() => {
    if (!confirmNew) return
    const id = setTimeout(() => setConfirmNew(false), 4000)
    return () => clearTimeout(id)
  }, [confirmNew])

  /** handlers run on touchend and click; the first one wins and calls onGesture synchronously */
  const pick = (choice: 'new' | 'continue') => (e: Event) => {
    if (picked.current || state.leaving || settingsOpen) return
    if (choice === 'new' && state.canContinue && !confirmNew) {
      // starting over erases the save: ask for a second tap
      if (e.type === 'touchend' && e.cancelable) e.preventDefault()
      setConfirmNew(true)
      return
    }
    picked.current = true
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    actions.pickTitle(choice)
  }

  const onMotion = (e: Event) => {
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    actions.requestMotion()
    // the permission prompt resolves asynchronously; reflect the result
    const poll = (n: number) => {
      const s = motionPermissionState()
      if (s) setMotion(s)
      else if (n > 0) setTimeout(() => poll(n - 1), 250)
    }
    poll(40)
  }

  const onFullscreen = (e: Event) => {
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    actions.requestFullscreen()
  }

  const onSettings = (e: Event) => {
    if (e.type === 'touchend' && e.cancelable) e.preventDefault()
    actions.openSettings()
  }

  const startLabel = confirmNew ? t('title.confirmNew') : t('title.start')

  return (
    <div class={`ui-title${state.leaving ? ' leaving' : ''}`} role="dialog">
      <div class="ui-grain" />
      <div class="ui-title-main">
        <h1 class="ui-title-name">{state.title}</h1>
        {state.subtitle ? <p class="ui-title-sub">{state.subtitle}</p> : null}
        <div class="ui-title-buttons">
          {state.canContinue ? (
            <button class="ui-tbtn primary" data-ui="continue" onTouchEnd={pick('continue')} onClick={pick('continue')}>
              {t('title.continue')}
            </button>
          ) : null}
          <button
            class={`ui-tbtn${state.canContinue ? '' : ' primary'}${confirmNew ? ' confirm' : ''}`}
            data-ui="start"
            onTouchEnd={pick('new')}
            onClick={pick('new')}
          >
            {startLabel}
          </button>
          <button class="ui-tbtn" data-ui="title-settings" onTouchEnd={onSettings} onClick={onSettings}>
            {t('title.settings')}
          </button>
        </div>
      </div>
      <div class="ui-title-foot">
        <p class="ui-title-phones"><IconHeadphones class="ui-glyph" />{t('title.headphones')}</p>
        {showMotion || showFullscreen ? (
          <div class="ui-title-extras">
            {showMotion ? (
              <button class="ui-chip" data-ui="motion" onTouchEnd={onMotion} onClick={onMotion}>
                <IconMotion class="ui-glyph" />{t('title.motion')}
              </button>
            ) : null}
            {showFullscreen ? (
              <button class="ui-chip" data-ui="fullscreen" onTouchEnd={onFullscreen} onClick={onFullscreen}>
                <IconFullscreen class="ui-glyph" />{t('title.fullscreen')}
              </button>
            ) : null}
          </div>
        ) : null}
        {motion === 'granted' && motionPermissionRequired() ? <p class="ui-title-note">{t('title.motionOn')}</p> : null}
        {showHomeHint ? <p class="ui-title-note">{t('title.homescreen')}</p> : null}
      </div>
    </div>
  )
}
