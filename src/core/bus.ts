import type { BusEvents, EventBus } from './contracts'

export function createBus(): EventBus {
  const handlers = new Map<keyof BusEvents, Set<(p: any) => void>>()
  return {
    on(type, fn) {
      let set = handlers.get(type)
      if (!set) handlers.set(type, (set = new Set()))
      set.add(fn as (p: any) => void)
      return () => set!.delete(fn as (p: any) => void)
    },
    emit(type, payload) {
      const set = handlers.get(type)
      if (!set) return
      for (const fn of [...set]) {
        try { fn(payload) } catch (e) { console.error(`[bus] ${String(type)} handler failed`, e) }
      }
    },
  }
}
