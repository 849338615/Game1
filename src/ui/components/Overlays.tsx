/** Small overlays: subtitles, notification banners, choice, the hour card, loading, rotate prompt. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { CSSProperties } from 'preact'
import type { Banner, CardState, ChoiceState, UIActions, UIState } from '../types'
import { IconRotate, NotifyGlyph } from '../icons'
import { fontStack } from '../logic/text'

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

/**
 * The open choice panel's height (px) goes to `--choice-h` on .ui-layers, where `.ui-choice ~ .ui-subs` (ui.css)
 * reads it to lift a voice line's subtitle above the panel instead of printing it over the lower button.
 */
function usePanelHeight(ref: { current: HTMLElement | null }): void {
  useLayoutEffect(() => {
    const el = ref.current
    const host = el?.closest('.ui-layers') as HTMLElement | null
    if (!el || !host) return
    const write = () => {
      const h = el.getBoundingClientRect().height
      if (h > 0) host.style.setProperty('--choice-h', `${Math.ceil(h)}px`)
    }
    write()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(write) : null
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      host.style.removeProperty('--choice-h')
    }
  }, [])
}

export function Choice({ state, actions }: { state: ChoiceState; actions: UIActions }) {
  const done = useRef(false)
  const inner = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const { t } = actions
  const timed = !!state.timeoutSec && state.timeoutSec > 0
  usePanelHeight(inner)

  const pick = (i: number) => (e: Event) => {
    e.stopPropagation()
    if (done.current) return
    done.current = true
    setLeaving(true)
    setTimeout(() => actions.pickChoice(state.key, i), 260)
  }

  return (
    <div class={`ui-choice${leaving ? ' leaving' : ''}`} role="dialog" data-ui="choice">
      <div class="ui-choice-inner" ref={inner}>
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

// ================================================================ hour card

/** fade time of the hour card (s): 0.8, shortened for very short cards */
export function cardFade(dur: number): number {
  return Math.max(0.05, Math.min(0.8, dur / 2))
}

/**
 * The full-screen hour card: black, the hour in its hand, an optional second line; fades in, holds, fades out.
 * The controller resolves the promise after `dur`; the card swallows every tap meanwhile.
 */
export function HourCard({ state, onSkip }: { state: CardState; onSkip?: () => void }) {
  const fade = cardFade(state.dur)
  const style = { '--card-dur': `${state.dur}s`, '--card-fade': `${fade}s` } as CSSProperties
  // a tap never reaches the game below; after the first second it moves on to the next card (prologue, hour cards)
  const swallow = (e: Event) => {
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
    if (e.type === 'click' || e.type === 'touchend') onSkip?.()
  }
  return (
    <div class="ui-card" role="dialog" data-ui="hour-card" style={style} onClick={swallow} onTouchEnd={swallow} onPointerDown={swallow}>
      <div class="ui-card-inner">
        <p class="ui-card-text" data-ui="hour-card-text" style={state.font ? { fontFamily: fontStack(state.font) } : undefined}>{state.text}</p>
        {state.sub ? <p class="ui-card-sub">{state.sub}</p> : null}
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
