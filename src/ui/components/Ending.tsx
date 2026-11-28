/**
 * Ending screen: the ending's name, then its lines fading in slowly one by one, then the credits, then a button
 * (back to the title, or continue for the loop ending). A tap hurries the sequence along.
 */
import { useEffect, useRef, useState } from 'preact/hooks'
import type { EndingState, UIActions } from '../types'

type Phase = 'heading' | 'lines' | 'credits' | 'done'

const HEADING_MS = 4200
const LINE_GAP_MS = 2700
const HOLD_MS = 3600
const CREDIT_GAP_MS = 1500

export function Ending({ state, actions }: { state: EndingState; actions: UIActions }) {
  const { t } = actions
  const heading = t(`ending.${state.id}`)
  const lines = state.lines ?? []
  const credits = state.credits ?? []
  const [phase, setPhase] = useState<Phase>(heading ? 'heading' : 'lines')
  const [shown, setShown] = useState(0)
  const [creditsShown, setCreditsShown] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const done = useRef(false)

  const afterLines = () => {
    if (credits.length) setPhase('credits')
    else setPhase('done')
  }

  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined
    if (phase === 'heading') id = setTimeout(() => setPhase('lines'), HEADING_MS)
    else if (phase === 'lines') {
      if (shown < lines.length) id = setTimeout(() => setShown(n => n + 1), shown === 0 ? 700 : LINE_GAP_MS)
      else id = setTimeout(afterLines, lines.length ? HOLD_MS : 300)
    } else if (phase === 'credits') {
      if (creditsShown < credits.length) id = setTimeout(() => setCreditsShown(n => n + 1), creditsShown === 0 ? 1100 : CREDIT_GAP_MS)
      else id = setTimeout(() => setPhase('done'), 2400)
    }
    return () => { if (id) clearTimeout(id) }
  }, [phase, shown, creditsShown])

  const hurry = () => {
    if (phase === 'heading') setPhase('lines')
    else if (phase === 'lines') {
      if (shown < lines.length) setShown(lines.length)
      else afterLines()
    } else if (phase === 'credits') {
      if (creditsShown < credits.length) setCreditsShown(credits.length)
      else setPhase('done')
    }
  }

  const finish = (e: Event) => {
    e.stopPropagation()
    if (done.current) return
    done.current = true
    setLeaving(true)
    setTimeout(() => actions.finishEnding(state.key), 900)
  }

  const label = state.id === 'loop' && !credits.length ? (t('ending.continue') || t('title.continue')) : t('ending.return')

  return (
    <div class={`ui-ending ending-${state.id}${leaving ? ' leaving' : ''}`} role="dialog" data-ui="ending" data-phase={phase} onClick={hurry}>
      <div class="ui-grain" />
      {heading ? <h2 class={`ui-ending-heading${phase === 'heading' ? ' on' : ''}`}>{heading}</h2> : null}
      <div class={`ui-ending-lines${phase === 'lines' || (phase === 'done' && !credits.length) ? ' on' : ''}`}>
        {lines.map((l, i) => <p key={i} class={i < shown ? 'on' : ''}>{l}</p>)}
      </div>
      {credits.length ? (
        <div class={`ui-ending-credits${phase === 'credits' || phase === 'done' ? ' on' : ''}`}>
          {credits.map((c, i) => <p key={i} class={i < creditsShown || phase === 'done' ? 'on' : ''}>{c}</p>)}
        </div>
      ) : null}
      <button class={`ui-ending-btn${phase === 'done' ? ' on' : ''}`} data-ui="ending-return" disabled={phase !== 'done'} onClick={finish}>
        {label}
      </button>
    </div>
  )
}
