/** Small Preact hooks shared by the dev panels. */
import { useEffect, useRef, useState } from 'preact/hooks'
import type { BusEvents, EventBus } from '../../core/contracts'

interface Subscribable { subscribe(fn: () => void): () => void }

/** re-render whenever the store notifies */
export function useStore(store: Subscribable): void {
  const [, set] = useState(0)
  useEffect(() => store.subscribe(() => set(n => (n + 1) | 0)), [store])
}

/** re-render on any of these bus events (coalesced to one render per frame) */
export function useBusRefresh(bus: EventBus, events: readonly (keyof BusEvents)[]): void {
  const [, set] = useState(0)
  const key = events.join(',')
  useEffect(() => {
    let queued = 0
    const bump = () => {
      if (queued) return
      queued = requestAnimationFrame(() => { queued = 0; set(n => (n + 1) | 0) })
    }
    const offs = events.map(e => bus.on(e, bump))
    return () => {
      for (const off of offs) off()
      if (queued) cancelAnimationFrame(queued)
    }
  }, [bus, key])
}

/** re-render every `ms` while active */
export function useTicker(ms: number, active = true): number {
  const [n, set] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => set(x => (x + 1) | 0), ms)
    return () => clearInterval(id)
  }, [ms, active])
  return n
}

/** call fn on every animation frame while active (fn may change between renders) */
export function useFrame(fn: (now: number) => void, active = true): void {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!active) return
    let id = 0
    const loop = (t: number) => {
      id = requestAnimationFrame(loop)
      try { ref.current(t) } catch (e) {
        cancelAnimationFrame(id)
        console.warn('[dev] frame callback failed; stopped', e)
      }
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [active])
}

/** viewport size, updated on resize / rotation */
export function useViewport(): { w: number; h: number } {
  const read = () => ({ w: window.innerWidth || 1024, h: window.innerHeight || 768 })
  const [vp, set] = useState(read)
  useEffect(() => {
    const on = () => set(read())
    window.addEventListener('resize', on)
    window.addEventListener('orientationchange', on)
    return () => {
      window.removeEventListener('resize', on)
      window.removeEventListener('orientationchange', on)
    }
  }, [])
  return vp
}
