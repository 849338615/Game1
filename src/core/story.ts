/**
 * StoryEngine: conditions, the action sequencer, triggers, dwell timers, real-time timers and the game clock.
 *
 *   const story = createStoryEngine(content, host, bus, { getSettings })
 *
 * Triggers
 * - An event (enterView, hotspot, flag, chapter, …) with an optional target is matched against triggers with the same
 *   `on` and either no `target` or the same target. Candidates run one after another in priority order (desc;
 *   declaration order breaks ties). `when` and `once` are re-checked right before each runs, so an earlier trigger
 *   can disable a later one. `once` defaults to true: the trigger fires at most once per night (recorded in
 *   state.fired when it starts; every new night, including the loop ending, starts with an empty state.fired).
 * - `cutscene: true` blocks player input (host.setInputBlocked) while its actions run.
 * - Re-entrancy: events raised while any sequence is running (a flag set inside a trigger, the enterView of a goto,
 *   …) are queued and processed after the running sequences finish, never interleaved with them. emit() resolves
 *   when its event has been processed, or immediately when it was raised while a sequence is executing (so code
 *   called from an action can never deadlock by awaiting it). idle() resolves when nothing is running or queued.
 * - View-bound events go stale: an enterView / enterLocation / dwell event whose view or location is no longer
 *   current when its turn comes is dropped (its triggers stay armed for the next visit).
 * - Background triggers (`background: true`) do not wait in the queue: they are dispatched the moment their event is
 *   raised (after the same staleness, once and when checks) and run concurrently with everything else. They never
 *   count as busy (idle(), autosave and the queue ignore them), a running one is never started twice (the second
 *   dispatch is ignored and logged), `{ do: 'cancel', trigger }` stops one before its next action, and reset() /
 *   load() / halt() stop them all. Events raised inside a background run are queued normally. A save can capture a
 *   background run halfway: background triggers are for presentation and timed beats, so put story-critical state
 *   in their first, instant actions.
 * - A run that ends early (epoch change, cancel) gives up the choice, trace, document or hour card it is waiting on:
 *   the host gets a `cancel` promise with those calls (StoryHost) and drops its UI when it resolves.
 * - Condition triggers (`on: 'condition'`, `when` required, `target` ignored) fire on a false → true edge of their
 *   `when`. Conditions are checked at 4 Hz by tick() and once (in a microtask) after anything a condition can read
 *   changes: flags, the minute, the chapter, the view, signal, holds, timers, seen ids. A `once: false` condition
 *   trigger fires again after its condition falls and rises. serialize() stores the edge memory of `once: false`
 *   triggers (state.condEdges) and load() restores it, so nothing re-fires on 继续 and a rise that was not checked
 *   yet when the save was taken still fires (an old save without it seeds them with their current value). reset()
 *   seeds `once: false` triggers with their current value; unfired once-triggers always start from false, so one
 *   whose condition already holds fires at the first check. No checks run while the engine is paused (they resume,
 *   edge-detected against the last checked values, when it is unpaused).
 *
 * Sequencer
 * - Actions run in order. wait, say, playClip, choice, trace, doc, silence, jumpScare, goto, card and cctv are
 *   awaited (say / playClip / silence unless `wait: false`); everything else is instant. A failing action is logged
 *   and skipped, it never stops the sequence. reset() / load() / halt() abort running sequences at their next
 *   await.
 * - set / inc fire 'flag' triggers when the value changes. time / chapter fire 'chapter' and 'minute' triggers.
 *   Moving the clock past a chapter's start minute enters that chapter (beats-mode moves are capped so chapters stay
 *   story-driven; the realtime clock and explicit `time` actions without `cap` can cross them).
 * - choice with `reprompt` runs the reprompt actions every `every` seconds, concurrently, while the choice is open.
 * - jumpScare: host.jumpScare() returns false when jump scares are off → the `fallback` actions run instead.
 *
 * Clock, holds and timers
 * - Minutes count from 23:00; negative minutes are before it (floor MIN_MINUTE = −120). Backward moves fire nothing.
 * - A capped (beats) advance — exits, close-ups, idle time, `{ do: 'time', add, cap: true }` — stops at
 *   capMinute() = min(next chapter's minute − game.clock.holdBefore (default 1), state.hold). The 'hold' action
 *   sets / releases state.hold; a chapter change clears it. Explicit `time` without cap, `chapter` and the realtime
 *   clock ignore the cap and holds.
 * - Beats mode with game.clock.idleSec: +1 capped minute per idleSec real seconds without a minute change (not while
 *   paused or in a cutscene).
 * - Timers (state.timers, seconds) advance in tick() while the engine is not paused (cutscenes, choices and open
 *   documents included). 'chapter' (reset on every chapter change) and 'night' are built in; the 'timer' action
 *   starts, restarts or stops others.
 *
 * Dwell
 * - tick(dt) advances dwell timers (seconds in the current view and location; reset on leave or on a revisit;
 *   paused during cutscenes) and, in realtime mode, the game clock (clockRate = game minutes per real minute).
 * - 'dwell' triggers fire once `after` seconds have passed in their target view or location (no target = any view),
 *   checked at 4 Hz. With once: false they fire at most once per visit.
 * - 'minute' triggers fire when the clock reaches `after` (no `after` = on any minute change); their event target is
 *   the current chapter id.
 */
import { HOURS, HOUR_MINUTE, type Action, type Condition, type ContentBundle, type HourId, type Primitive, type Trigger, type TriggerEvent } from '../content/schema'
import type { ActionHost, EventBus, GameState, Settings, SoundOpts, StoryEngine } from './contracts'
import { evaluateCondition, type ConditionContext } from './conditions'
import { MIN_MINUTE, chaptersCrossed, nextChapterMinute } from './clock'
import { cloneState, freshState, normalizeState } from './state'

/** passed with the host calls that put UI on screen and wait for the player */
export interface HostCallOpts {
  /** resolves when the story run that made the call ends early (epoch change, `cancel`): drop the UI it opened */
  cancel?: Promise<void>
}

export interface StoryHost extends ActionHost {
  /** cutscene input blocking (forwarded to UI.setInputBlocked and the game surface) */
  setInputBlocked?(blocked: boolean): void
  // the blocking UI calls also get a cancel signal (extra optional parameter; ActionHost implementations still fit)
  choice(prompt: string | undefined, options: string[], timeout?: number, ctl?: HostCallOpts): Promise<number>
  trace(text: string, prompt?: string, opts?: { fade?: boolean }, ctl?: HostCallOpts): Promise<void>
  doc(docId: string, ctl?: HostCallOpts): Promise<void>
  card?(text: string, opts?: { sub?: string; hand?: string; dur?: number }, ctl?: HostCallOpts): Promise<void>
}

export interface StoryOptions {
  /** player settings for { setting } conditions */
  getSettings?: () => Pick<Settings, 'jumpScares' | 'subtitles' | 'hints'>
  /** timer used by { do: 'wait' } and choice reprompts (tests pass an instant one) */
  sleep?: (sec: number) => Promise<void>
  /** dev log: triggers fired, actions run */
  log?: (msg: string) => void
  /** problems in content (reported once each) */
  warn?: (msg: string) => void
  /** called whenever the engine becomes idle (nothing running, nothing queued) */
  onIdle?: () => void
}

export interface StoryRuntime extends StoryEngine {
  /** something is running or queued (background triggers do not count) */
  readonly busy: boolean
  /** a cutscene is running */
  readonly inCutscene: boolean
  readonly paused: boolean
  /** increments on reset() / load() / halt() */
  readonly epoch: number
  /** current phone signal bars as set by setSignal (undefined = unrestricted) */
  readonly signal: number | undefined
  /** resolves when nothing is running or queued (background triggers are not waited for) */
  idle(): Promise<void>
  /**
   * the player arrived in a view: updates state.view, visited, and resets dwell timers on change.
   * `revisit` forces a new visit of the same view (dwell restarts, once-per-visit dwell triggers re-arm).
   */
  setView(viewId: string, opts?: { revisit?: boolean }): void
  markSeen(id: string): void
  /** move the clock forward; with cap, stays at or below capMinute() (next chapter − holdBefore, and state.hold) */
  advance(minutes: number, opts?: { cap?: boolean }): void
  /** the minute capped advances stop at */
  capMinute(): number
  /** enter a chapter now (dev jump / 'chapter' action): moves the clock into it and fires chapter triggers */
  setChapter(hour: HourId): void
  /**
   * put the clock at minute `m` without firing anything: no minute or chapter triggers, no chapter change (dev
   * placement after setChapter). The phone clock and condition checks still see the new minute.
   */
  placeMinute(m: number): void
  /**
   * stop everything that is running: foreground and background sequences and choice reprompts end at their next
   * await, queued events are dropped and cutscene blocking is lifted. The state is kept; the epoch increments.
   * (Endings and the title screen call it so nothing keeps playing behind them.)
   */
  halt(): void
  /** pause dwell, timers, idle advances, condition checks and the realtime clock (app hidden, settings, title, ending) */
  setPaused(paused: boolean): void
  /**
   * current phone signal bars (undefined = unrestricted, reads as 4 in conditions). `silent`: the edge memory of
   * `once: false` triggers whose value the signal change flips follows it without an edge (use before the first
   * check after load, so a restored signal value does not look like an edge).
   */
  setSignal(bars: number | undefined, opts?: { silent?: boolean }): void
  /** ids of the background triggers running now */
  backgroundRuns(): string[]
  dwell(): { view: number; location: number }
  locationOf(viewId: string): string | undefined
}

interface QueueItem {
  event: TriggerEvent
  target?: string
  only?: Trigger[]
  epoch: number
  /** dwell: the visit the event belongs to */
  visit?: number
  locationScope?: boolean
  done: () => void
}

/** cancellation token of a background run (and of a choice's reprompt loop) */
interface RunCtx {
  readonly cancelled: boolean
  /** resolves when the run is cancelled */
  readonly cancel: Promise<void>
}
interface OwnedCtx extends RunCtx { stop(): void }

function makeCtx(parent?: RunCtx): OwnedCtx {
  let resolve!: () => void
  let own = false
  const p = new Promise<void>(r => { resolve = r })
  return {
    get cancelled() { return own || !!parent?.cancelled },
    cancel: parent ? Promise.race([p, parent.cancel]) : p,
    stop() { own = true; resolve() },
  }
}

const MAX_RUN_DEPTH = 32
const VIEW_BOUND: ReadonlySet<TriggerEvent> = new Set(['enterView', 'enterLocation', 'dwell'])
/** condition and dwell scan period (seconds) */
const SCAN_SEC = 0.25
const macrotask = () => new Promise<void>(r => setTimeout(r, 0))

export function createStoryEngine(content: ContentBundle, host: StoryHost, bus: EventBus, opts: StoryOptions = {}): StoryRuntime {
  const game = content.game
  const warned = new Set<string>()
  const warn = (msg: string) => {
    if (warned.has(msg)) return
    warned.add(msg)
    if (opts.warn) opts.warn(msg)
    else console.warn('[story] ' + msg)
  }
  const log = opts.log
  const sleep = opts.sleep ?? ((sec: number) => new Promise<void>(r => setTimeout(r, Math.max(0, sec) * 1000)))
  const clockCfg = game?.clock ?? {}
  const holdBefore = typeof clockCfg.holdBefore === 'number' && clockCfg.holdBefore >= 1 ? clockCfg.holdBefore : 1
  const idleSec = typeof clockCfg.idleSec === 'number' && clockCfg.idleSec > 0 ? clockCfg.idleSec : 0

  // ---------------------------------------------------------------- content indexes
  const viewLoc = new Map<string, string>()
  const locationIds = new Set<string>()
  for (const loc of content.locations ?? []) {
    locationIds.add(loc.id)
    for (const v of loc.views ?? []) if (!viewLoc.has(v.id)) viewLoc.set(v.id, loc.id)
  }
  const byEvent = new Map<TriggerEvent, Trigger[]>()
  const triggerIds = new Set<string>()
  for (const t of content.triggers ?? []) {
    if (!t || typeof t.id !== 'string') continue
    if (triggerIds.has(t.id)) warn(`duplicate trigger id "${t.id}" (once-bookkeeping is shared)`)
    triggerIds.add(t.id)
    let list = byEvent.get(t.on)
    if (!list) byEvent.set(t.on, (list = []))
    list.push(t)
  }
  for (const list of byEvent.values()) {
    // stable: declaration order breaks ties
    list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
  }
  const dwellTriggers = byEvent.get('dwell') ?? []
  const minuteTriggers = byEvent.get('minute') ?? []
  const condTriggers = byEvent.get('condition') ?? []
  const sequences = game?.sequences ?? {}

  // ---------------------------------------------------------------- state
  let state: GameState = freshState(game)
  let fired = new Set<string>()
  let epoch = 0
  let abortResolve: () => void = () => {}
  let abortPromise = new Promise<void>(r => { abortResolve = r })

  const queue: QueueItem[] = []
  let draining = false
  let drainScheduled = false
  let direct = 0
  /** sequences executing right now (direct runs + the trigger the drainer is running) */
  let seqActive = 0
  let cutscenes = 0
  let paused = false
  const idleWaiters: (() => void)[] = []
  /** running background triggers */
  const bgRuns = new Map<string, OwnedCtx>()

  // dwell, clock accumulators, condition edges
  let lastView: string | undefined
  let lastLoc: string | undefined
  let viewVisit = 0
  let locVisit = 0
  let dwellView = 0
  let dwellLoc = 0
  const doneThisView = new Set<string>()
  const doneThisLoc = new Set<string>()
  let clockAcc = 0
  let idleAcc = 0
  let scanAcc = 0
  let signal: number | undefined
  const condLast = new Map<string, boolean>()
  let condQueued = false

  // ---------------------------------------------------------------- conditions
  /** one reusable context (evaluation is synchronous and never re-entrant) */
  const ctx: ConditionContext = {
    getFlag: f => state.flags[f],
    hour: state.hour,
    minute: state.minute,
    visited: state.visited,
    seen: state.seen,
    loop: state.loop,
    warn,
  }
  function evaluate(c?: Condition): boolean {
    if (c === undefined) return true
    ctx.hour = state.hour
    ctx.minute = state.minute
    ctx.visited = state.visited
    ctx.seen = state.seen
    ctx.loop = state.loop
    ctx.settings = opts.getSettings?.()
    ctx.view = state.view
    ctx.location = viewLoc.get(state.view)
    ctx.timers = state.timers
    ctx.memory = state.memory
    ctx.signal = signal
    return evaluateCondition(c, ctx)
  }

  /** check condition triggers once, soon (coalesced into one microtask) */
  function markCondDirty() {
    if (condQueued || !condTriggers.length) return
    condQueued = true
    queueMicrotask(() => {
      condQueued = false
      checkConditions()
    })
  }

  function checkConditions() {
    if (paused) return
    for (const t of condTriggers) {
      if (t.once !== false && fired.has(t.id)) continue
      const v = evaluate(t.when)
      const prev = condLast.get(t.id) ?? false
      condLast.set(t.id, v)
      if (v && !prev) void enqueue({ event: 'condition', target: t.id, only: [t] })
    }
  }

  /** `edges`: the saved edge memory of `once: false` triggers (ids last checked true); else their current value */
  function seedConditions(edges?: readonly string[]) {
    for (const t of condTriggers) {
      if (t.once === false) condLast.set(t.id, edges ? edges.includes(t.id) : evaluate(t.when))
      else condLast.set(t.id, false)
    }
  }

  /** the edge memory of `once: false` condition triggers, for the save (undefined when there are none) */
  function condEdges(): string[] | undefined {
    if (!condTriggers.some(t => t.once === false)) return undefined
    return condTriggers.filter(t => t.once === false && condLast.get(t.id) === true).map(t => t.id)
  }

  // ---------------------------------------------------------------- epoch / abort
  function bumpEpoch() {
    epoch++
    abortResolve()
    abortPromise = new Promise<void>(r => { abortResolve = r })
    for (const q of queue.splice(0)) q.done()
    for (const r of bgRuns.values()) r.stop()
    bgRuns.clear()
    if (cutscenes > 0) {
      cutscenes = 0
      host.setInputBlocked?.(false)
    }
  }

  /** await a host promise, but give up as soon as the epoch changes (or the run is cancelled) */
  function guard<T>(p: Promise<T> | T, ep: number, rc?: RunCtx): Promise<T | undefined> {
    if (ep !== epoch || rc?.cancelled) return Promise.resolve(undefined)
    const racers: Promise<T | undefined>[] = [Promise.resolve(p), abortPromise.then(() => undefined)]
    if (rc) racers.push(rc.cancel.then(() => undefined))
    return Promise.race(racers)
  }

  const live = (ep: number, rc?: RunCtx) => ep === epoch && !rc?.cancelled

  /** host call options whose `cancel` resolves when epoch `ep` ends or the run is cancelled */
  function hostCtl(ep: number, rc?: RunCtx): HostCallOpts {
    if (!live(ep, rc)) return { cancel: Promise.resolve() }
    return { cancel: rc ? Promise.race([abortPromise, rc.cancel]) : abortPromise }
  }

  // ---------------------------------------------------------------- queue
  function isIdle() {
    return !draining && !drainScheduled && direct === 0 && queue.length === 0
  }
  function notifyIdle() {
    if (!isIdle()) return
    for (const w of idleWaiters.splice(0)) w()
    opts.onIdle?.()
  }

  function candidates(item: Pick<QueueItem, 'event' | 'target' | 'only'>): Trigger[] {
    // condition triggers are addressed by id (item.target); their own `target` is meaningless
    if (item.event === 'condition') return item.only ?? (byEvent.get('condition') ?? []).filter(t => t.id === item.target)
    const list = item.only ?? byEvent.get(item.event) ?? []
    return list.filter(t => t.target === undefined || t.target === item.target)
  }

  function enqueue(item: Omit<QueueItem, 'epoch' | 'done'>): Promise<void> {
    // raised from inside a running sequence (or by code it awaits): never hand out a promise that waits for it
    const reentrant = seqActive > 0
    let only = item.only
    const all = candidates(item)
    if (all.some(t => t.background)) {
      if (stale({ ...item, epoch, done: () => {} })) log?.(`skip stale ${item.event} ${item.target ?? ''} (background)`)
      else for (const t of all) if (t.background) dispatchBackground(t, item)
      only = all.filter(t => !t.background)
      if (!only.length) return Promise.resolve()
    }
    let done!: () => void
    const p = new Promise<void>(r => { done = r })
    queue.push({ ...item, ...(only ? { only } : {}), epoch, done })
    kick()
    return reentrant ? Promise.resolve() : p
  }

  function kick() {
    if (draining || drainScheduled || direct > 0 || queue.length === 0) return
    drainScheduled = true
    queueMicrotask(() => {
      drainScheduled = false
      void drain()
    })
  }

  async function drain() {
    if (draining) return
    draining = true
    try {
      while (queue.length && direct === 0) {
        const item = queue.shift()!
        try {
          if (item.epoch === epoch) await processItem(item)
        } catch (e) {
          warn(`event ${item.event} failed: ${String(e)}`)
        } finally {
          item.done()
        }
      }
    } finally {
      draining = false
      if (queue.length && direct === 0) kick()
      else notifyIdle()
    }
  }

  function stale(item: QueueItem): boolean {
    if (!VIEW_BOUND.has(item.event)) return false
    if (item.event === 'enterView') return item.target !== undefined && item.target !== state.view
    if (item.event === 'enterLocation') return item.target !== undefined && item.target !== viewLoc.get(state.view)
    // dwell
    syncVisit()
    return item.visit !== (item.locationScope ? locVisit : viewVisit)
  }

  async function processItem(item: QueueItem) {
    if (stale(item)) {
      log?.(`skip stale ${item.event} ${item.target ?? ''}`)
      return
    }
    for (const t of candidates(item)) {
      if (item.epoch !== epoch) return
      if (t.background) continue
      const once = t.once !== false
      if (once && fired.has(t.id)) continue
      if (!evaluate(t.when)) continue
      if (once) {
        fired.add(t.id)
        state.fired.push(t.id)
      }
      log?.(`trigger ${t.id} ← ${item.event}${item.target !== undefined ? ' ' + item.target : ''}`)
      await runTrigger(t, item.epoch)
    }
  }

  async function runTrigger(t: Trigger, ep: number) {
    const cut = !!t.cutscene
    if (cut && cutscenes++ === 0) host.setInputBlocked?.(true)
    seqActive++
    try {
      await exec(t.actions, ep, 0)
    } finally {
      seqActive--
      if (cut && ep === epoch && cutscenes > 0 && --cutscenes === 0) host.setInputBlocked?.(false)
    }
  }

  // ---------------------------------------------------------------- background triggers
  function dispatchBackground(t: Trigger, item: Pick<QueueItem, 'event' | 'target'>) {
    const once = t.once !== false
    if (once && fired.has(t.id)) return
    if (!evaluate(t.when)) return
    if (bgRuns.has(t.id)) {
      log?.(`background trigger ${t.id} is still running; ${item.event} ignored`)
      return
    }
    if (once) {
      fired.add(t.id)
      state.fired.push(t.id)
    }
    log?.(`trigger ${t.id} (background) ← ${item.event}${item.target !== undefined ? ' ' + item.target : ''}`)
    runBackground(t, epoch)
  }

  function runBackground(t: Trigger, ep: number) {
    const rc = makeCtx()
    bgRuns.set(t.id, rc)
    const cut = !!t.cutscene
    if (cut && cutscenes++ === 0) host.setInputBlocked?.(true)
    // start on a microtask: the code that raised the event finishes first
    void Promise.resolve()
      .then(() => exec(t.actions, ep, 0, rc))
      .catch(e => warn(`background trigger ${t.id} failed: ${String(e)}`))
      .finally(() => {
        if (bgRuns.get(t.id) === rc) bgRuns.delete(t.id)
        if (cut && ep === epoch && cutscenes > 0 && --cutscenes === 0) host.setInputBlocked?.(false)
      })
  }

  // ---------------------------------------------------------------- sequencer
  async function exec(actions: readonly Action[] | undefined, ep: number, depth: number, rc?: RunCtx): Promise<void> {
    if (!Array.isArray(actions)) return
    for (const a of actions) {
      if (!live(ep, rc)) return
      try {
        await execOne(a, ep, depth, rc)
      } catch (e) {
        warn(`action ${(a as { do?: string })?.do ?? '?'} failed: ${String(e)}`)
      }
    }
  }

  async function execOne(a: Action, ep: number, depth: number, rc?: RunCtx): Promise<void> {
    if (!a || typeof a !== 'object') return
    log?.(`do ${a.do}${'flag' in a ? ' ' + a.flag : ''}${'view' in a ? ' ' + a.view : ''}`)
    switch (a.do) {
      case 'set': setFlag(a.flag, a.value); return
      case 'inc': {
        const cur = state.flags[a.flag]
        const n = typeof cur === 'number' ? cur : Number(cur ?? 0) || 0
        setFlag(a.flag, n + (a.by ?? 1))
        return
      }
      case 'goto': await guard(host.goto(a.view, a.clip, a.style), ep, rc); return
      case 'playClip': {
        const wait = a.wait !== false
        const p = host.playClip(a.clip, a.region, a.layer, wait)
        if (wait) await guard(p, ep, rc)
        else void Promise.resolve(p).catch(e => warn(`playClip ${a.clip}: ${String(e)}`))
        return
      }
      case 'sound': {
        const so: SoundOpts = {}
        if (a.reverb !== undefined) so.reverb = a.reverb
        if (a.to !== undefined) so.to = a.to
        if (a.move !== undefined) so.move = a.move
        if (a.fadeIn !== undefined) so.fadeIn = a.fadeIn
        if (Object.keys(so).length) host.sound(a.sound, a.at, a.gain, a.occlusion, a.pa, so)
        else host.sound(a.sound, a.at, a.gain, a.occlusion, a.pa)
        return
      }
      case 'stopSound': host.stopSound(a.sound, a.fade); return
      case 'say': {
        const wait = a.wait !== false
        const p = host.say(a.line, wait)
        if (wait) await guard(p, ep, rc)
        else void Promise.resolve(p).catch(e => warn(`say ${a.line}: ${String(e)}`))
        return
      }
      case 'subtitle': void Promise.resolve(host.subtitle(a.text, a.dur, a.speaker)).catch(() => {}); return
      case 'chat':
        if (!state.chat.includes(a.message)) {
          state.chat.push(a.message)
          if (a.force) host.chat(a.message, true)
          else host.chat(a.message)
        } else if (a.force && state.chatQueue?.includes(a.message)) {
          // queued for lack of signal earlier: push it through now
          host.chat(a.message, true)
        }
        return
      case 'notify': host.notify(a.text, a.icon); return
      case 'doc': await guard(host.doc(a.doc, hostCtl(ep, rc)), ep, rc); return
      case 'note':
        if (!state.notes.includes(a.note)) {
          state.notes.push(a.note)
          host.note(a.note)
        }
        return
      case 'time':
        if (typeof a.minute === 'number') {
          let target = a.minute
          if (a.cap && target > state.minute) target = Math.min(target, Math.max(state.minute, capMinute()))
          setMinute(target)
        } else if (typeof a.add === 'number') {
          if (a.cap && a.add > 0) advance(a.add, { cap: true })
          else setMinute(state.minute + a.add)
        }
        return
      case 'chapter': setChapter(a.hour); return
      case 'clock':
        state.clockMode = a.mode === 'realtime' ? 'realtime' : 'beats'
        if (typeof a.rate === 'number' && a.rate > 0) state.clockRate = a.rate
        clockAcc = 0
        idleAcc = 0
        host.onStateChange('minute')
        return
      case 'tension': {
        const next = typeof a.set === 'number' ? a.set : state.tension + (a.add ?? 0)
        state.tension = Math.min(1, Math.max(0, Number.isFinite(next) ? next : 0))
        host.tension(state.tension)
        return
      }
      case 'silence': {
        const wait = a.wait !== false
        const p = host.silence(a.dur, wait)
        if (wait) await guard(p, ep, rc)
        else void Promise.resolve(p).catch(() => {})
        return
      }
      case 'wait': await guard(sleep(a.sec), ep, rc); return
      case 'choice': {
        const labels = (a.options ?? []).map(o => o.label)
        const r = a.reprompt
        const reprompt = r && typeof r.every === 'number' && r.every > 0 && Array.isArray(r.actions) ? makeCtx(rc) : undefined
        if (reprompt) {
          void (async () => {
            while (live(ep, reprompt)) {
              await guard(sleep(r!.every), ep, reprompt)
              // always yield a macrotask, so an instant test sleep cannot starve the host's choice
              await macrotask()
              if (!live(ep, reprompt)) break
              await exec(r!.actions, ep, depth + 1, reprompt)
            }
          })().catch(e => warn(`choice reprompt failed: ${String(e)}`))
        }
        let idx: number | undefined
        try {
          idx = await guard(host.choice(a.prompt, labels, a.timeout, hostCtl(ep, rc)), ep, rc)
        } finally {
          reprompt?.stop()
        }
        if (!live(ep, rc)) return
        const opt = typeof idx === 'number' && idx >= 0 ? a.options[idx] : undefined
        if (opt) await exec(opt.actions, ep, depth + 1, rc)
        else await exec(a.onTimeout, ep, depth + 1, rc)
        return
      }
      case 'trace':
        await guard(host.trace(a.text, a.prompt, a.fade !== undefined ? { fade: a.fade } : undefined, hostCtl(ep, rc)), ep, rc)
        if (live(ep, rc)) await exec(a.actions, ep, depth + 1, rc)
        return
      case 'jumpScare': {
        const ok = await guard(host.jumpScare(a.id, a.clip, a.image, a.sound), ep, rc)
        if (live(ep, rc) && ok !== true) await exec(a.fallback, ep, depth + 1, rc)
        return
      }
      case 'effect': void Promise.resolve(host.effect(a.kind, a.dur, a.strength)).catch(() => {}); return
      case 'flashlight': host.flashlight(a.on, a.flicker, a.disabled); return
      case 'phone':
        // dropQueued: messages still waiting for signal are discarded (an ending must not flush stale 04:44 chatter)
        if (a.dropQueued && state.chatQueue?.length) state.chatQueue.length = 0
        if (a.open === undefined && a.app === undefined && a.ring === undefined && a.thread === undefined && a.caller === undefined) return
        if (a.thread !== undefined || a.caller !== undefined) {
          host.phone(a.open, a.app, a.ring, { ...(a.thread !== undefined ? { thread: a.thread } : {}), ...(a.caller !== undefined ? { caller: a.caller } : {}) })
        } else host.phone(a.open, a.app, a.ring)
        return
      case 'cctv': await guard(host.cctv(a.open, a.feed), ep, rc); return
      case 'ending': await guard(a.variant !== undefined ? host.ending(a.id, a.variant) : host.ending(a.id), ep, rc); return
      case 'if':
        await exec(evaluate(a.when) ? a.then : a.else, ep, depth + 1, rc)
        return
      case 'run': {
        const seq = sequences[a.seq]
        if (!seq) { warn(`unknown sequence "${a.seq}"`); return }
        if (depth >= MAX_RUN_DEPTH) { warn(`sequence "${a.seq}" nested too deep (recursion?)`); return }
        await exec(seq, ep, depth + 1, rc)
        return
      }
      case 'save': host.save(); return
      case 'hold':
        if (typeof a.minute === 'number' && Number.isFinite(a.minute)) state.hold = Math.round(a.minute)
        else delete state.hold
        markCondDirty()
        return
      case 'timer': {
        if (typeof a.id !== 'string' || !a.id) return
        const timers = (state.timers ??= { chapter: 0, night: 0 })
        if (a.stop) {
          if (a.id === 'chapter' || a.id === 'night') warn(`timer "${a.id}" is built in and cannot be stopped`)
          else delete timers[a.id]
        } else {
          timers[a.id] = typeof a.set === 'number' && Number.isFinite(a.set) && a.set >= 0 ? a.set : 0
        }
        markCondDirty()
        return
      }
      case 'card': {
        const o: { sub?: string; hand?: string; dur?: number } = {}
        if (a.sub !== undefined) o.sub = a.sub
        if (a.hand !== undefined) o.hand = a.hand
        if (a.dur !== undefined) o.dur = a.dur
        await guard(host.card ? host.card(a.text, o, hostCtl(ep, rc)) : host.subtitle(a.text, a.dur), ep, rc)
        return
      }
      case 'cancel': {
        const run = bgRuns.get(a.trigger)
        if (run) {
          bgRuns.delete(a.trigger)
          run.stop()
          log?.(`cancel background trigger ${a.trigger}`)
        }
        return
      }
      default:
        warn(`unknown action ${JSON.stringify(a).slice(0, 80)}`)
    }
  }

  // ---------------------------------------------------------------- flags, clock, chapters
  function setFlag(flag: string, value: Primitive) {
    if (typeof flag !== 'string' || !flag) return
    if (!(typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))) {
      warn(`bad value for flag "${flag}"`)
      return
    }
    if (state.flags[flag] === value) return
    state.flags[flag] = value
    bus.emit('state:flag', { flag, value })
    host.onStateChange('flag', flag)
    void enqueue({ event: 'flag', target: flag })
    markCondDirty()
  }

  function setMinute(next: number) {
    if (!Number.isFinite(next)) return
    const m = Math.max(MIN_MINUTE, Math.round(next))
    const prev = state.minute
    if (m === prev) return
    state.minute = m
    idleAcc = 0
    bus.emit('state:minute', { minute: m })
    host.onStateChange('minute')
    if (m > prev) {
      for (const h of chaptersCrossed(state.hour, m)) enterChapter(h)
      const hits = minuteTriggers.filter(t => t.after === undefined || (t.after > prev && t.after <= m))
      if (hits.length) void enqueue({ event: 'minute', target: state.hour, only: hits })
    }
    markCondDirty()
  }

  function placeMinute(next: number) {
    if (!Number.isFinite(next)) return
    const m = Math.max(MIN_MINUTE, Math.round(next))
    if (m === state.minute) return
    state.minute = m
    idleAcc = 0
    bus.emit('state:minute', { minute: m })
    host.onStateChange('minute')
    markCondDirty()
  }

  function enterChapter(h: HourId) {
    if (state.hour === h) return
    state.hour = h
    delete state.hold
    const timers = (state.timers ??= { chapter: 0, night: 0 })
    timers.chapter = 0
    bus.emit('state:chapter', { hour: h })
    host.onStateChange('chapter', h)
    void enqueue({ event: 'chapter', target: h })
    markCondDirty()
  }

  function setChapter(h: HourId) {
    if (!(HOURS as readonly string[]).includes(h)) { warn(`unknown chapter "${String(h)}"`); return }
    enterChapter(h)
    const start = HOUR_MINUTE[h]
    // the first chapter also owns the prologue minutes before 23:00
    const lo = h === HOURS[0] ? MIN_MINUTE : start
    if (state.minute < lo || state.minute >= nextChapterMinute(h)) setMinute(start)
  }

  function capMinute(): number {
    const hold = typeof state.hold === 'number' && Number.isFinite(state.hold) ? state.hold : Number.POSITIVE_INFINITY
    return Math.min(nextChapterMinute(state.hour) - holdBefore, hold)
  }

  function advance(minutes: number, o?: { cap?: boolean }) {
    if (!(minutes > 0)) return
    let next = state.minute + minutes
    if (o?.cap) {
      const c = capMinute()
      if (state.minute >= c) return
      next = Math.min(next, c)
    }
    setMinute(next)
  }

  // ---------------------------------------------------------------- dwell
  function syncVisit() {
    const v = state.view
    if (v === lastView) return
    lastView = v
    viewVisit++
    dwellView = 0
    doneThisView.clear()
    const loc = viewLoc.get(v)
    if (loc !== lastLoc) {
      lastLoc = loc
      locVisit++
      dwellLoc = 0
      doneThisLoc.clear()
    }
  }

  function checkDwell() {
    if (!dwellTriggers.length) return
    const curLoc = viewLoc.get(state.view)
    for (const t of dwellTriggers) {
      const locScope = t.target !== undefined && locationIds.has(t.target) && !viewLoc.has(t.target)
      if (t.target !== undefined && (locScope ? t.target !== curLoc : t.target !== state.view)) continue
      const time = locScope ? dwellLoc : dwellView
      if (time < (t.after ?? 0)) continue
      if (t.once !== false && fired.has(t.id)) continue
      const done = locScope ? doneThisLoc : doneThisView
      if (done.has(t.id)) continue
      if (!evaluate(t.when)) continue
      done.add(t.id)
      void enqueue({ event: 'dwell', target: t.target, only: [t], visit: locScope ? locVisit : viewVisit, locationScope: locScope })
    }
  }

  // ---------------------------------------------------------------- reset / load
  function resetRuntime(edges?: readonly string[]) {
    fired = new Set(state.fired)
    lastView = undefined
    lastLoc = undefined
    clockAcc = 0
    idleAcc = 0
    scanAcc = 0
    signal = undefined
    syncVisit()
    condLast.clear()
    seedConditions(edges)
  }

  const engine: StoryRuntime = {
    get state() { return state },
    get busy() { return !isIdle() },
    get inCutscene() { return cutscenes > 0 },
    get paused() { return paused },
    get epoch() { return epoch },
    get signal() { return signal },

    evaluate,

    async run(actions: Action[]): Promise<void> {
      direct++
      seqActive++
      const ep = epoch
      try {
        await exec(actions, ep, 0)
      } finally {
        direct--
        seqActive--
        if (direct === 0) {
          if (queue.length) kick()
          else notifyIdle()
        }
      }
    },

    emit(event: TriggerEvent, target?: string): Promise<void> {
      return enqueue({ event, target })
    },

    setFlag,
    getFlag(flag: string) { return state.flags[flag] },

    tick(dt: number) {
      if (!(dt > 0) || paused) return
      const d = Math.min(dt, 1)
      syncVisit()
      const timers = (state.timers ??= { chapter: 0, night: 0 })
      for (const k in timers) timers[k] = (timers[k] ?? 0) + d
      if (cutscenes === 0) {
        dwellView += d
        dwellLoc += d
      }
      if (state.clockMode === 'realtime') {
        clockAcc += (d * (state.clockRate > 0 ? state.clockRate : 1)) / 60
        if (clockAcc >= 1) {
          const whole = Math.floor(clockAcc)
          clockAcc -= whole
          setMinute(state.minute + whole)
        }
      } else if (idleSec && cutscenes === 0) {
        idleAcc += d
        if (idleAcc >= idleSec - 1e-9) {
          idleAcc = 0
          advance(1, { cap: true })
        }
      }
      scanAcc += d
      if (scanAcc >= SCAN_SEC - 1e-9) {
        scanAcc = 0
        if (cutscenes === 0) checkDwell()
        checkConditions()
      }
    },

    serialize() {
      const out = cloneState(state)
      const edges = condEdges()
      if (edges) out.condEdges = edges
      else delete out.condEdges
      return out
    },

    load(s: GameState) {
      bumpEpoch()
      state = normalizeState(s, game, id => viewLoc.has(id))
      const edges = state.condEdges
      delete state.condEdges
      resetRuntime(edges)
      markCondDirty()
    },

    reset(o?: { keepPersistent?: boolean }) {
      const prev = state
      bumpEpoch()
      state = freshState(game, prev, !!o?.keepPersistent)
      resetRuntime()
      markCondDirty()
    },

    idle() {
      if (isIdle()) return Promise.resolve()
      return new Promise<void>(r => idleWaiters.push(r))
    },

    setView(viewId: string, o?: { revisit?: boolean }) {
      state.view = viewId
      if (!state.visited.includes(viewId)) state.visited.push(viewId)
      const loc = viewLoc.get(viewId)
      if (loc && !state.visited.includes(loc)) state.visited.push(loc)
      if (o?.revisit && viewId === lastView) lastView = undefined
      syncVisit()
      markCondDirty()
    },

    markSeen(id: string) {
      if (id && !state.seen.includes(id)) {
        state.seen.push(id)
        markCondDirty()
      }
    },

    advance,
    capMinute,
    setChapter,
    placeMinute,

    halt() { bumpEpoch() },

    setPaused(p: boolean) {
      const was = paused
      paused = !!p
      if (was && !paused) markCondDirty()
    },

    setSignal(bars: number | undefined, o?: { silent?: boolean }) {
      const next = typeof bars === 'number' && Number.isFinite(bars) ? bars : undefined
      const changed = next !== signal
      if (o?.silent && changed) {
        // the signal moves without an edge: once: false triggers it flips take the new value (others keep theirs)
        const repeating = condTriggers.filter(t => t.once === false)
        const before = repeating.map(t => evaluate(t.when))
        signal = next
        repeating.forEach((t, i) => {
          const v = evaluate(t.when)
          if (v !== before[i]) condLast.set(t.id, v)
        })
        return
      }
      signal = next
      if (changed && !o?.silent) markCondDirty()
    },

    backgroundRuns() { return [...bgRuns.keys()] },

    dwell() { return { view: dwellView, location: dwellLoc } },

    locationOf(viewId: string) { return viewLoc.get(viewId) },
  }
  resetRuntime()
  return engine
}
