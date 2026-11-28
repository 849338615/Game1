/** Small overlays: subtitles, notification banners, choice, loading, rotate prompt. */
import { useRef, useState } from 'preact/hooks'
import type { Banner, ChoiceState, UIActions, UIState } from '../types'
import { IconRotate, NotifyGlyph } from '../icons'

// ================================================================ subtitles

export function Subtitles({ sub }: { sub: UIState['subtitle'] }) {
  if (!sub) return null
  return (
    <div class="ui-subs" aria-live="polite">
      <p key={sub.key} class={`ui-sub${sub.leaving ? ' leaving' : ''}`} data-ui="subtitle">
        {sub.speaker ? <span class="ui-sub-speaker">{sub.speaker}</span> : null}
        <span class="ui-sub-text">{sub.text}</span>
      </p>
    </div>
  )
}

// ================================================================ notifications

export function Banners({ banners, actions }: { banners: Banner[]; actions: UIActions }) {
  return (
    <div class="ui-banners">
      {banners.map(b => (
        <button
          key={b.id}
          class={`ui-banner${b.leaving ? ' leaving' : ''}`}
          data-ui="banner"
          data-icon={b.icon ?? ''}
          onClick={e => { e.stopPropagation(); actions.tapBanner(b.id) }}
        >
          <span class={`ui-banner-icon ${b.icon ?? 'none'}`}><NotifyGlyph icon={b.icon} /></span>
          <span class="ui-banner-text">{b.text}</span>
        </button>
      ))}
    </div>
  )
}

// ================================================================ choice

export function Choice({ state, actions }: { state: ChoiceState; actions: UIActions }) {
  const done = useRef(false)
  const [leaving, setLeaving] = useState(false)
  const { t } = actions
  const timed = !!state.timeoutSec && state.timeoutSec > 0

  const pick = (i: number) => (e: Event) => {
    e.stopPropagation()
    if (done.current) return
    done.current = true
    setLeaving(true)
    setTimeout(() => actions.pickChoice(state.key, i), 260)
  }

  return (
    <div class={`ui-choice${leaving ? ' leaving' : ''}`} role="dialog" data-ui="choice">
      <div class="ui-choice-inner">
        <p class="ui-choice-prompt">{state.prompt ?? t('choice.wait')}</p>
        {timed ? <div class="ui-choice-timer"><i style={{ animationDuration: `${state.timeoutSec}s` }} /></div> : null}
        <div class="ui-choice-options">
          {state.options.map((o, i) => (
            <button key={i} class="ui-choice-opt" data-ui="choice-opt" data-index={i} onClick={pick(i)}>{o}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ================================================================ loading

export function Loading({ state, label }: { state: { progress: number | null }; label: string }) {
  const p = state.progress
  const determinate = typeof p === 'number' && p >= 0
  return (
    <div class="ui-loading" data-ui="loading" role="status">
      <div class="ui-loading-inner">
        <span class="ui-loading-label">{label}</span>
        <div class={`ui-loading-bar${determinate ? '' : ' indeterminate'}`}>
          <i style={determinate ? { transform: `scaleX(${Math.max(0, Math.min(1, p as number))})` } : undefined} />
        </div>
      </div>
    </div>
  )
}

// ================================================================ rotate

export function Rotate({ label }: { label: string }) {
  return (
    <div class="ui-rotate" data-ui="rotate" role="alert">
      <IconRotate class="ui-rotate-glyph" />
      <p>{label}</p>
    </div>
  )
}
