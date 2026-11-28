/**
 * StoryEngine: conditions, the action sequencer, triggers, dwell timers and the game clock.
 *
 *   const story = createStoryEngine(content, host, bus, { getSettings })
 *
 * Triggers
 * - An event (enterView, hotspot, flag, chapter, …) with an optional target is matched against triggers with the same
 *   `on` and either no `target` or the same target. Candidates run one after another in priority order (desc;
 *   declaration order breaks ties). `when` and `once` are re-checked right before each runs, so an earlier trigger
 *   can disable a later one. `once` defaults to true and is recorded in state.fired when the trigger starts.
 * - `cutscene: true` blocks player input (host.setInputBlocked) while its actions run.
 * - Re-entrancy: events raised while any sequence is running (a flag set inside a trigger, the enterView of a goto,
 *   …) are queued and processed after the running sequences finish, never interleaved with them. emit() resolves
 *   when its event has been processed, or immediately when it was raised while a sequence is executing (so code
 *   called from an action can never deadlock by awaiting it). idle() resolves when nothing is running or queued.
 * - View-bound events go stale: an enterView / enterLocation / dwell event whose view or location is no longer
 *   current when its turn comes is dropped (its triggers stay armed for the next visit).
 *
 * Sequencer
 * - Actions run in order. wait, say, playClip, choice, trace, doc, silence, jumpScare, goto and cctv are awaited
 *   (say / playClip / silence unless `wait: false`); everything else is instant. A failing action is logged and
 *   skipped, it never stops the sequence. reset() / load() abort running sequences at their next await.
 * - set / inc fire 'flag' triggers when the value changes. time / chapter fire 'chapter' and 'minute' triggers.
 *   Moving the clock past a chapter's start minute enters that chapter (beats-mode moves are capped by the Game so
 *   chapters stay story-driven; the realtime clock and explicit `time` actions can cross them).
 * - jumpScare: host.jumpScare() returns false when jump scares are off → the `fallback` actions run instead.
 *
 * Clock and dwell
 * - tick(dt) advances dwell timers (seconds in the current view and location; reset on leave; paused during
 *   cutscenes) and, in realtime mode, the game clock (clockRate = game minutes per real minute).
 * - 'dwell' triggers fire once `after` seconds have passed in their target view or location (no target = any view).
 *   With once: false they fire at most once per visit.
 * - 'minute' triggers fire when the clock reaches `after` (no `after` = on any minute change); their event target is
 *   the current chapter id.
 */
import { HOURS, HOUR_MINUTE, type Action, type Condition, type ContentBundle, type HourId, type Primitive, type Trigger, type TriggerEvent } from '../content/schema'
import type { ActionHost, EventBus, GameState, Settings, StoryEngine } from './contracts'
import { evaluateCondition } from './conditions'
import { chaptersCrossed, nextChapterMinute } from './clock'
import { cloneState, freshState, normalizeState } from './state'

export interface StoryHost extends ActionHost {
  /** cutscene input blocking (forwarded to UI.setInputBlocked and the game surface) */
  setInputBlocked?(blocked: boolean): void
}

export interface StoryOptions {
  /** player settings for { setting } conditions */
  getSettings?: () => Pick<Settings, 'jumpScares' | 'subtitles' | 'hints'>
  /** timer used by { do: 'wait' } (tests pass an instant one) */
  sleep?: (sec: number) => Promise<void>
  /** dev log: triggers fired, actions run */
  log?: (msg: string) => void
  /** problems in content (reported once each) */
  warn?: (msg: string) => void
  /** called whenever the engine becomes idle (nothing running, nothing queued) */
  onIdle?: () => void
}

export interface StoryRuntime extends StoryEngine {
  /** something is running or queued */
  readonly busy: boolean
  /** a cutscene is running */
  readonly inCutscene: boolean
  readonly paused: boolean
  /** increments on reset() / load() */
  readonly epoch: number
  /** resolves when nothing is running or queued */
  idle(): Promise<void>
  /** the player arrived in a view: updates state.view, visited, and resets dwell timers on change */
  setView(viewId: string): void
  markSeen(id: string): void
  /** move the clock forward; with cap, stays below the next chapter's start minute */
  advance(minutes: number, opts?: { cap?: boolean }): void
  /** enter a chapter now (dev jump / 'chapter' action): moves the clock into it and fires chapter triggers */
  setChapter(hour: HourId): void
  /** pause dwell timers and the realtime clock (app hidden, title screen, ending) */
  setPaused(paused: boolean): void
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

const MAX_RUN_DEPTH = 32
const VIEW_BOUND: ReadonlySet<TriggerEvent> = new Set(['enterView', 'enterLocation', 'dwell'])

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

  // dwell
  let lastView: string | undefined
  let lastLoc: string | undefined
  let viewVisit = 0
  let locVisit = 0
  let dwellView = 0
  let dwellLoc = 0
  const doneThisView = new Set<string>()
  const doneThisLoc = new Set<string>()
  let clockAcc = 0

  // ---------------------------------------------------------------- conditions
  const visitedSet = () => state.visited
  function evaluate(c?: Condition): boolean {
    if (c === undefined) return true
    return evaluateCondition(c, {
      getFlag: f => state.flags[f],
      hour: state.hour,
      minute: state.minute,
      visited: visitedSet(),
      seen: state.seen,
      loop: state.loop,
      settings: opts.getSettings?.(),
      warn,
    })
  }

  // ---------------------------------------------------------------- epoch / abort
  function bumpEpoch() {
    epoch++
    abortResolve()
    abortPromise = new Promise<void>(r => { abortResolve = r })
    for (const q of queue.splice(0)) q.done()
    if (cutscenes > 0) {
      cutscenes = 0
      host.setInputBlocked?.(false)
    }
  }

  /** await a host promise, but give up as soon as the epoch changes */
  function guard<T>(p: Promise<T> | T, ep: number): Promise<T | undefined> {
    if (ep !== epoch) return Promise.resolve(undefined)
    return Promise.race([Promise.resolve(p), abortPromise.then(() => undefined)])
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

  function enqueue(item: Omit<QueueItem, 'epoch' | 'done'>): Promise<void> {
    // raised from inside a running sequence (or by code it awaits): never hand out a promise that waits for it
    const reentrant = seqActive > 0
    let done!: () => void
    const p = new Promise<void>(r => { done = r })
    queue.push({ ...item, epoch, done })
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
    const list = (item.only ?? byEvent.get(item.event) ?? []).filter(t => t.target === undefined || t.target === item.target)
    for (const t of list) {
      if (item.epoch !== epoch) return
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

  // ---------------------------------------------------------------- sequencer
  async function exec(actions: readonly Action[] | undefined, ep: number, depth: number): Promise<void> {
    if (!Array.isArray(actions)) return
    for (const a of actions) {
      if (ep !== epoch) return
      try {
        await execOne(a, ep, depth)
      } catch (e) {
        warn(`action ${(a as { do?: string })?.do ?? '?'} failed: ${String(e)}`)
      }
    }
  }

  async function execOne(a: Action, ep: number, depth: number): Promise<void> {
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
      case 'goto': await guard(host.goto(a.view, a.clip, a.style), ep); return
      case 'playClip': {
        const wait = a.wait !== false
        const p = host.playClip(a.clip, a.region, a.layer, wait)
        if (wait) await guard(p, ep)
        else void Promise.resolve(p).catch(e => warn(`playClip ${a.clip}: ${String(e)}`))
        return
      }
      case 'sound': host.sound(a.sound, a.at, a.gain, a.occlusion, a.pa); return
      case 'stopSound': host.stopSound(a.sound, a.fade); return
      case 'say': {
        const wait = a.wait !== false
        const p = host.say(a.line, wait)
        if (wait) await guard(p, ep)
        else void Promise.resolve(p).catch(e => warn(`say ${a.line}: ${String(e)}`))
        return
      }
      case 'subtitle': void Promise.resolve(host.subtitle(a.text, a.dur, a.speaker)).catch(() => {}); return
      case 'chat':
        if (!state.chat.includes(a.message)) {
          state.chat.push(a.message)
          host.chat(a.message)
        }
        return
      case 'notify': host.notify(a.text, a.icon); return
      case 'doc': await guard(host.doc(a.doc), ep); return
      case 'note':
        if (!state.notes.includes(a.note)) {
          state.notes.push(a.note)
          host.note(a.note)
        }
        return
      case 'time':
        if (typeof a.minute === 'number') setMinute(a.minute)
        else if (typeof a.add === 'number') setMinute(state.minute + a.add)
        return
      case 'chapter': setChapter(a.hour); return
      case 'clock':
        state.clockMode = a.mode === 'realtime' ? 'realtime' : 'beats'
        if (typeof a.rate === 'number' && a.rate > 0) state.clockRate = a.rate
        clockAcc = 0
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
        if (wait) await guard(p, ep)
        else void Promise.resolve(p).catch(() => {})
        return
      }
      case 'wait': await guard(sleep(a.sec), ep); return
      case 'choice': {
        const labels = (a.options ?? []).map(o => o.label)
        const idx = await guard(host.choice(a.prompt, labels, a.timeout), ep)
        if (ep !== epoch) return
        const opt = typeof idx === 'number' && idx >= 0 ? a.options[idx] : undefined
        if (opt) await exec(opt.actions, ep, depth + 1)
        else await exec(a.onTimeout, ep, depth + 1)
        return
      }
      case 'trace':
        await guard(host.trace(a.text, a.prompt), ep)
        if (ep === epoch) await exec(a.actions, ep, depth + 1)
        return
      case 'jumpScare': {
        const ok = await guard(host.jumpScare(a.id, a.clip, a.image, a.sound), ep)
        if (ep === epoch && ok !== true) await exec(a.fallback, ep, depth + 1)
        return
      }
      case 'effect': void Promise.resolve(host.effect(a.kind, a.dur, a.strength)).catch(() => {}); return
      case 'flashlight': host.flashlight(a.on, a.flicker, a.disabled); return
      case 'phone': host.phone(a.open, a.app, a.ring); return
      case 'cctv': await guard(host.cctv(a.open, a.feed), ep); return
      case 'ending': await guard(host.ending(a.id), ep); return
      case 'if':
        await exec(evaluate(a.when) ? a.then : a.else, ep, depth + 1)
        return
      case 'run': {
        const seq = sequences[a.seq]
        if (!seq) { warn(`unknown sequence "${a.seq}"`); return }
        if (depth >= MAX_RUN_DEPTH) { warn(`sequence "${a.seq}" nested too deep (recursion?)`); return }
        await exec(seq, ep, depth + 1)
        return
      }
      case 'save': host.save(); return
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
  }

  function setMinute(next: number) {
    if (!Number.isFinite(next)) return
    const m = Math.max(0, Math.round(next))
    const prev = state.minute
    if (m === prev) return
    state.minute = m
    bus.emit('state:minute', { minute: m })
    host.onStateChange('minute')
    if (m > prev) {
      for (const h of chaptersCrossed(state.hour, m)) enterChapter(h)
      const hits = minuteTriggers.filter(t => t.after === undefined || (t.after > prev && t.after <= m))
      if (hits.length) void enqueue({ event: 'minute', target: state.hour, only: hits })
    }
  }

  function enterChapter(h: HourId) {
    if (state.hour === h) return
    state.hour = h
    bus.emit('state:chapter', { hour: h })
    host.onStateChange('chapter', h)
    void enqueue({ event: 'chapter', target: h })
  }

  function setChapter(h: HourId) {
    if (!(HOURS as readonly string[]).includes(h)) { warn(`unknown chapter "${String(h)}"`); return }
    enterChapter(h)
    const start = HOUR_MINUTE[h]
    if (state.minute < start || state.minute >= nextChapterMinute(h)) setMinute(start)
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
  function resetRuntime() {
    fired = new Set(state.fired)
    lastView = undefined
    lastLoc = undefined
    clockAcc = 0
    syncVisit()
  }

  const engine: StoryRuntime = {
    get state() { return state },
    get busy() { return !isIdle() },
    get inCutscene() { return cutscenes > 0 },
    get paused() { return paused },
    get epoch() { return epoch },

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
      if (cutscenes === 0) {
        dwellView += d
        dwellLoc += d
        checkDwell()
      }
      if (state.clockMode === 'realtime') {
        clockAcc += (d * (state.clockRate > 0 ? state.clockRate : 1)) / 60
        if (clockAcc >= 1) {
          const whole = Math.floor(clockAcc)
          clockAcc -= whole
          setMinute(state.minute + whole)
        }
      }
    },

    serialize() { return cloneState(state) },

    load(s: GameState) {
      bumpEpoch()
      state = normalizeState(s, game, id => viewLoc.has(id))
      resetRuntime()
    },

    reset(o?: { keepPersistent?: boolean }) {
      const prev = state
      bumpEpoch()
      state = freshState(game, prev, !!o?.keepPersistent)
      resetRuntime()
    },

    idle() {
      if (isIdle()) return Promise.resolve()
      return new Promise<void>(r => idleWaiters.push(r))
    },

    setView(viewId: string) {
      state.view = viewId
      if (!state.visited.includes(viewId)) state.visited.push(viewId)
      const loc = viewLoc.get(viewId)
      if (loc && !state.visited.includes(loc)) state.visited.push(loc)
      syncVisit()
    },

    markSeen(id: string) {
      if (id && !state.seen.includes(id)) state.seen.push(id)
    },

    advance(minutes: number, o?: { cap?: boolean }) {
      if (!(minutes > 0)) return
      let next = state.minute + minutes
      if (o?.cap) next = Math.min(next, Math.max(state.minute, nextChapterMinute(state.hour) - 1))
      setMinute(next)
    },

    setChapter,

    setPaused(p: boolean) { paused = !!p },

    dwell() { return { view: dwellView, location: dwellLoc } },

    locationOf(viewId: string) { return viewLoc.get(viewId) },
  }
  resetRuntime()
  return engine
}
