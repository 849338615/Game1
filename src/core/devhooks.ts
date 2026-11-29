/**
 * DevHooks: the typed surface dev tools (src/dev) use to inspect and drive the game.
 *
 * Installed on window.__dorm7 in dev builds or when the URL has ?dev. With ?dev, src/dev/index.ts (if present) is
 * lazy-loaded and its installDev(hooks) is called; it is a separate chunk that production players never download.
 */
import type { Action, Condition, ContentBundle, Exit, HourId, Hotspot, Primitive } from '../content/schema'
import { MIN_MINUTE, chapterForMinute } from './clock'
import type { AudioEngine, AudioSourceInfo, EventBus, GameState, RenderStats, Renderer, ResolvedView, Settings, UI } from './contracts'
import type { Game, LogEntry } from './game'

export interface DevViewInfo {
  id: string
  locationId: string
  label?: string
  kind: 'scene' | 'closeup' | 'cctv'
}

export interface DevLocationInfo {
  id: string
  name: string
  floor: number
  views: string[]
}

export interface DevHooks {
  readonly content: ContentBundle
  readonly bus: EventBus
  readonly renderer: Renderer
  readonly audio: AudioEngine
  readonly ui: UI
  /** the view on screen, resolved for the current state */
  view(): ResolvedView | null
  /** live game state (mutating it directly bypasses triggers; prefer setFlag) */
  state(): GameState
  settings(): Settings
  evaluate(c?: Condition): boolean
  /** set a flag (fires flag triggers, re-resolves the view, refreshes audio) */
  setFlag(flag: string, value: Primitive): void
  /** enter a chapter now (moves the clock and fires its chapter triggers) */
  jumpToHour(hour: HourId): void
  /**
   * place the clock at game minute `m` (since 23:00; ≥ MIN_MINUTE, negative = before 23:00). Forward moves fire the
   * minute and chapter triggers in between. A backward move within the current chapter fires nothing. A backward
   * move into an earlier chapter enters that chapter first (as jumpToHour does: its chapter triggers fire), then
   * places the minute exactly without firing any minute trigger.
   */
  setMinute?(m: number): void
  /** run actions as the story would (dev presets: game.sequences "dev.*") */
  run?(actions: Action[]): Promise<void>
  /** true when the player may interact right now (no move, cutscene, open document / choice / card in progress) */
  canAct?(): boolean
  /** move to any view (cut) */
  jumpToView(id: string): Promise<void>
  views(): DevViewInfo[]
  locations(): DevLocationInfo[]
  rendererStats(): RenderStats | null
  audioSources(): AudioSourceInfo[]
  /** interactive areas of the current view */
  hotspots(): Hotspot[]
  exits(): (Exit & { blocked?: boolean })[]
  /** free roam: locked exits can be walked through */
  setFreeRoam(on: boolean): void
  readonly freeRoam: boolean
  jumpScareCount(): number
  /** effective tension (story base + dwell) */
  tension(): number
  /** trigger / action log (dev builds only) */
  onLog(fn: (e: LogEntry) => void): () => void
  logHistory(): LogEntry[]
  /** emit a tap at screen px, exactly like a finger */
  tap(x: number, y: number): void
  /** tap a frame point (0..1) */
  tapFrame(fx: number, fy: number): void
}

export function createDevHooks(game: Game): DevHooks {
  return {
    content: game.content,
    bus: game.bus,
    renderer: game.renderer,
    audio: game.audio,
    ui: game.ui,
    view: () => game.current,
    state: () => game.state,
    settings: () => game.settings,
    evaluate: c => game.story.evaluate(c),
    setFlag: (f, v) => game.setFlag(f, v),
    jumpToHour: h => game.jumpToHour(h),
    setMinute: m => {
      if (!Number.isFinite(m) || m < MIN_MINUTE) return
      const target = Math.round(m)
      if (target < game.state.minute) {
        game.jumpToHour(chapterForMinute(target))
        // setChapter may have put the clock at the chapter's start: place the minute without a forward step (which
        // would fire every minute trigger between the chapter start and the target)
        game.story.placeMinute(target)
        return
      }
      if (target > game.state.minute) game.story.advance(target - game.state.minute)
    },
    run: actions => game.story.run(actions),
    canAct: () => game.canAct(),
    jumpToView: id => game.jumpToView(id, 'cut'),
    views: () => [...game.index.views.values()].map(({ view, location }) => ({
      id: view.id, locationId: location.id, kind: view.kind ?? 'scene', ...(view.label ? { label: view.label } : {}),
    })),
    locations: () => [...game.index.locations.values()].map(l => ({ id: l.id, name: l.name, floor: l.floor, views: l.views.map(v => v.id) })),
    rendererStats: () => {
      try { return game.renderer.stats() } catch { return null }
    },
    audioSources: () => {
      try { return game.audio.debugSources() } catch { return [] }
    },
    hotspots: () => [...(game.current?.hotspots ?? [])],
    exits: () => [...(game.current?.exits ?? [])],
    setFreeRoam: on => { game.freeRoam = !!on },
    get freeRoam() { return game.freeRoam },
    jumpScareCount: () => game.jumpScareCount,
    tension: () => game.effectiveTension,
    onLog: fn => game.onLog(fn),
    logHistory: () => game.logHistory(),
    tap: (x, y) => game.bus.emit('input:tap', { x, y }),
    tapFrame: (fx, fy) => {
      const [x, y] = game.renderer.frameToScreen(fx, fy)
      game.bus.emit('input:tap', { x, y })
    },
  }
}

declare global {
  interface Window { __dorm7?: DevHooks }
}

export function devRequested(search = typeof location !== 'undefined' ? location.search : ''): boolean {
  return /[?&]dev(?:[=&]|$)/.test(search)
}

/** install window.__dorm7 (dev builds or ?dev) and lazy-load the dev tools (?dev only) */
export function installDevHooks(game: Game): DevHooks | null {
  const query = devRequested()
  if (!import.meta.env.DEV && !query) return null
  const hooks = createDevHooks(game)
  window.__dorm7 = hooks
  if (query) {
    // glob instead of a plain import(): the build still succeeds while src/dev is absent
    const mods = import.meta.glob<{ installDev?: (h: DevHooks) => void }>('../dev/index.ts')
    const load = mods['../dev/index.ts']
    if (load) {
      load()
        .then(m => {
          if (typeof m.installDev === 'function') m.installDev(hooks)
          else console.warn('[dev] src/dev/index.ts has no installDev export')
        })
        .catch(e => console.warn('[dev] failed to load dev tools', e))
    }
  }
  return hooks
}
