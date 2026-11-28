/** A tiny observable store: the UI controller writes, the Preact tree re-renders. */
import { useLayoutEffect, useReducer } from 'preact/hooks'

export type Listener = () => void

export class Store<S extends object> {
  private state: S
  private listeners = new Set<Listener>()

  constructor(initial: S) {
    this.state = initial
  }

  get(): S {
    return this.state
  }

  set(patch: Partial<S> | ((s: S) => Partial<S>)): void {
    const p = typeof patch === 'function' ? patch(this.state) : patch
    this.state = { ...this.state, ...p }
    for (const l of [...this.listeners]) {
      try { l() } catch (e) { console.error('[ui] store listener failed', e) }
    }
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l)
    return () => { this.listeners.delete(l) }
  }
}

/** subscribe a component to the whole store */
export function useStore<S extends object>(store: Store<S>): S {
  const [, force] = useReducer((x: number) => x + 1, 0)
  useLayoutEffect(() => store.subscribe(() => force(1)), [store])
  return store.get()
}

const warned = new Set<string>()

/** log a degradation once per key (missing asset, unsupported API) */
export function warnOnce(key: string, ...args: unknown[]): void {
  if (warned.has(key)) return
  warned.add(key)
  console.warn('[ui]', ...args)
}

/** test hooks (window.__uiTrace etc.) are published only when a test page turns this on */
export const uiDebug = { enabled: false }
