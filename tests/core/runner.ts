/**
 * Headless story runner: drives the real StoryEngine over real content with a fake host that simulates navigation
 * (no renderer / audio / UI), and executes playthrough scripts.
 *
 * Playthrough format (tests/playthroughs/*.json):
 *   {
 *     "name": "…",
 *     "settings": { "jumpScares": false },          // optional
 *     "steps": [
 *       { "enter": "V_302_BED" },                      // teleport (leave/enter events fire)
 *       { "hotspot": "h_locker" },                     // tap a hotspot of the current view (needsLight counts as lit)
 *       { "exit": "x_302_door" },                      // take an exit (locked exits run `locked`)
 *       { "turn": "left" }, { "back": true },          // turn / back out of a close-up
 *       { "choose": 1 }, { "timeout": true },          // answer the pending choice
 *       { "trace": true },                             // finish the pending trace
 *       { "doc": "D_RULES" },                          // read a document (opens and closes it)
 *       { "advance": 30 }, { "dwell": 20 },            // game minutes pass / seconds spent in place
 *       { "set": { "flag": true } },                   // force flags (setup)
 *       { "expectFlag": { "read_rules": true } },      // asserts (may sit on any step, checked after it)
 *       { "expectView": "…", "expectHour": "01:00", "expectSeen": ["…"], "expectChat": ["…"],
 *         "expectEnding": "counted", "expectBlocked": true }
 *     ]
 *   }
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { assembleContent, validateContent } from '../../src/content/loader'
import type { ContentBundle, HourId, Hotspot, Placement, Primitive, Rect } from '../../src/content/schema'
import { createBus } from '../../src/core/bus'
import { DEFAULT_SETTINGS, type EffectKind, type Settings, type TurnDir } from '../../src/core/contracts'
import { indexContent, type ContentIndex } from '../../src/core/graph'
import { resolveView, type ResolvedExit, type ResolvedViewEx } from '../../src/core/resolve'
import { createStoryEngine, type StoryHost, type StoryRuntime } from '../../src/core/story'

export const ROOT = join(import.meta.dirname, '..', '..')

function walk(dir: string): string[] {
  let names: string[] = []
  try { names = readdirSync(dir) } catch { return [] }
  return names.sort().flatMap(n => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.json') ? [p] : []
  })
}

/** read content/**.json the way the browser bundle does */
export function loadContentFromDisk(root = ROOT): { bundle: ContentBundle; errors: string[] } {
  const files: Record<string, Record<string, unknown>> = {}
  const errors: string[] = []
  for (const p of walk(join(root, 'content'))) {
    const key = '/' + relative(root, p).replace(/\\/g, '/')
    try { files[key] = JSON.parse(readFileSync(p, 'utf8')) } catch (e) { errors.push(`${key}: ${(e as Error).message}`) }
  }
  const bundle = assembleContent(files)
  errors.push(...validateContent(bundle))
  return { bundle, errors }
}

export interface PlaythroughStep {
  enter?: string
  hotspot?: string
  exit?: string
  turn?: TurnDir
  back?: boolean
  choose?: number
  timeout?: boolean
  trace?: boolean
  doc?: string
  advance?: number
  dwell?: number
  set?: Record<string, Primitive>
  expectFlag?: Record<string, Primitive | null>
  expectView?: string
  expectHour?: HourId
  expectSeen?: string[]
  expectChat?: string[]
  expectEnding?: 'counted' | 'erased' | 'loop'
  expectBlocked?: boolean
}

export interface Playthrough {
  name?: string
  /** ids the script depends on; the test is skipped when the content lacks any of them */
  requires?: string[]
  settings?: Partial<Settings>
  steps: PlaythroughStep[]
}

interface Pending { kind: 'choice' | 'trace'; options: string[]; resolve: (n: number) => void }

export class HeadlessRunner implements StoryHost {
  readonly index: ContentIndex
  readonly story: StoryRuntime
  readonly problems: string[] = []
  readonly endings: string[] = []
  readonly log: string[] = []
  settings: Settings
  current: ResolvedViewEx | null = null
  pending: Pending | null = null
  blocked = false
  lastBlocked = false
  private returnStack: string[] = []
  private warned = new Set<string>()

  constructor(readonly content: ContentBundle, settings: Partial<Settings> = {}) {
    this.index = indexContent(content)
    this.settings = { ...DEFAULT_SETTINGS, ...settings }
    this.story = createStoryEngine(content, this, createBus(), {
      getSettings: () => this.settings,
      sleep: async () => {},
      warn: m => this.problem(`story: ${m}`),
      log: m => this.log.push(m),
    })
  }

  private problem(msg: string): void {
    if (this.warned.has(msg)) return
    this.warned.add(msg)
    this.problems.push(msg)
  }

  get state() { return this.story.state }

  resolve(id: string): ResolvedViewEx | null {
    const e = this.index.views.get(id)
    if (!e) return null
    return resolveView(e.view, e.location, c => this.story.evaluate(c), this.index.clips, m => this.problem(`resolve ${id}: ${m}`))
  }

  async start(): Promise<void> {
    this.story.reset()
    this.returnStack = []
    this.current = null
    this.enter(this.content.game.start.view, () => { void this.story.emit('start') })
    await this.settle()
  }

  /** arrive in a view (synchronous presentation) */
  enter(id: string, beforeEvents?: () => void): boolean {
    const to = this.resolve(id)
    if (!to) { this.problem(`missing view "${id}"`); return false }
    const prev = this.current
    this.story.setView(id)
    this.current = to
    beforeEvents?.()
    if (prev && prev.id !== id) void this.story.emit('leaveView', prev.id)
    if (prev && prev.locationId !== to.locationId) void this.story.emit('leaveLocation', prev.locationId)
    void this.story.emit('enterView', id)
    if (!prev || prev.locationId !== to.locationId) void this.story.emit('enterLocation', to.locationId)
    return true
  }

  /** wait until the story is idle or waiting for the player (choice / trace) */
  async settle(): Promise<void> {
    for (let i = 0; i < 5000; i++) {
      await new Promise<void>(r => setTimeout(r, 0))
      if (this.pending) return
      if (!this.story.busy) {
        this.refresh()
        return
      }
    }
    throw new Error('story did not settle (stuck sequence?)')
  }

  private refresh(): void {
    if (this.current) this.current = this.resolve(this.current.id) ?? this.current
  }

  requireIdle(what: string): void {
    if (this.pending) throw new Error(`${what}: a ${this.pending.kind} is waiting for an answer (${this.pending.options.join(' / ')})`)
    if (!this.current) throw new Error(`${what}: no current view (the night has ended)`)
  }

  async hotspot(id: string): Promise<void> {
    this.requireIdle(`hotspot ${id}`)
    this.refresh()
    const h = this.current!.hotspots.find(x => x.id === id)
    if (!h) throw new Error(`hotspot "${id}" is not available in ${this.current!.id} (have: ${this.current!.hotspots.map(x => x.id).join(', ') || 'none'})`)
    await this.useHotspot(h)
  }

  private async useHotspot(h: Hotspot): Promise<void> {
    const from = this.current!.id
    this.story.markSeen(h.id)
    if (h.clip) {
      if (!this.index.clips.has(h.clip)) this.problem(`hotspot ${h.id}: missing clip "${h.clip}"`)
      else void this.story.emit('clipEnd', h.clip)
    }
    if (h.closeup) {
      if (this.index.views.has(h.closeup)) {
        this.returnStack.push(from)
        this.enter(h.closeup)
      } else this.problem(`hotspot ${h.id}: missing close-up "${h.closeup}"`)
    } else if (h.doc) {
      await this.doc(h.doc)
    }
    await this.settle()
    if (h.actions?.length) await this.story.run(h.actions)
    void this.story.emit('hotspot', h.id)
    await this.settle()
  }

  async exit(id: string): Promise<void> {
    this.requireIdle(`exit ${id}`)
    this.refresh()
    const e: ResolvedExit | undefined = this.current!.exits.find(x => x.id === id)
    if (!e) throw new Error(`exit "${id}" is not available in ${this.current!.id} (have: ${this.current!.exits.map(x => x.id).join(', ') || 'none'})`)
    this.lastBlocked = !!e.blocked
    if (e.blocked) {
      await this.story.run(e.locked ?? [])
      await this.settle()
      return
    }
    const from = this.current!.id
    const ep = this.story.epoch
    if (e.actions?.length) await this.story.run(e.actions)
    if (this.story.epoch !== ep || this.current?.id !== from) { await this.settle(); return }
    if (e.clip && !this.index.clips.has(e.clip)) this.problem(`exit ${e.id}: missing clip "${e.clip}"`)
    void this.story.emit('exit', e.id)
    const kind = this.index.views.get(e.to)?.view.kind ?? 'scene'
    if (kind === 'scene') this.returnStack = []
    else this.returnStack.push(from)
    if (this.enter(e.to) && this.state.clockMode === 'beats') this.story.advance(1, { cap: true })
    await this.settle()
  }

  async turn(dir: TurnDir): Promise<void> {
    this.requireIdle(`turn ${dir}`)
    const to = this.current!.turns[dir]
    if (!to) throw new Error(`no ${dir} turn in ${this.current!.id}`)
    this.enter(to)
    await this.settle()
  }

  async back(): Promise<void> {
    this.requireIdle('back')
    const cur = this.current!
    if (cur.kind === 'scene') {
      if (!cur.turns.back) throw new Error(`back: ${cur.id} is a scene without a back turn`)
      return this.turn('back')
    }
    const target = cur.back ?? this.returnStack.pop()
    if (!target) throw new Error(`back: nowhere to go from ${cur.id}`)
    if (cur.backClip && !this.index.clips.has(cur.backClip)) this.problem(`${cur.id}: missing backClip "${cur.backClip}"`)
    this.enter(target)
    await this.settle()
  }

  answer(n: number): void {
    const p = this.pending
    if (!p || p.kind !== 'choice') throw new Error(`no choice is pending (wanted to answer ${n})`)
    if (n >= p.options.length) throw new Error(`choice has ${p.options.length} options; ${n} is out of range`)
    this.pending = null
    p.resolve(n)
  }

  finishTrace(): void {
    const p = this.pending
    if (!p || p.kind !== 'trace') throw new Error('no trace is pending')
    this.pending = null
    p.resolve(0)
  }

  // ------------------------------------------------------------ ActionHost
  setInputBlocked(b: boolean): void { this.blocked = b }
  async goto(view: string): Promise<void> {
    const kind = this.index.views.get(view)?.view.kind ?? 'scene'
    if (kind === 'scene') this.returnStack = []
    else if (this.current) this.returnStack.push(this.current.id)
    this.enter(view)
  }
  async playClip(clip: string, _r?: Rect): Promise<void> {
    if (!this.index.clips.has(clip)) this.problem(`missing clip "${clip}"`)
    void this.story.emit('clipEnd', clip)
  }
  sound(id: string, _at?: Placement): void { if (!this.index.sounds.has(id)) this.problem(`missing sound "${id}"`) }
  stopSound(_id: string): void {}
  async say(id: string): Promise<void> { if (!this.index.voice.has(id)) this.problem(`missing voice line "${id}"`) }
  async subtitle(_t: string): Promise<void> {}
  chat(id: string): void { if (!this.index.messages.has(id)) this.problem(`missing chat message "${id}"`) }
  notify(_t: string): void {}
  async doc(id: string): Promise<void> {
    const d = this.index.docs.get(id)
    if (!d) { this.problem(`missing doc "${id}"`); return }
    this.story.markSeen(id)
    if (d.keep && !this.state.notes.includes(id)) this.state.notes.push(id)
    void this.story.emit('docClosed', id)
  }
  note(id: string): void { if (!this.index.notes.has(id) && !this.index.docs.has(id)) this.problem(`missing note "${id}"`) }
  choice(_prompt: string | undefined, options: string[]): Promise<number> {
    return new Promise(resolve => { this.pending = { kind: 'choice', options, resolve } })
  }
  trace(text: string): Promise<void> {
    return new Promise(resolve => { this.pending = { kind: 'trace', options: [text], resolve: () => resolve() } })
  }
  async jumpScare(id: string): Promise<boolean> {
    if (!this.settings.jumpScares) return false
    this.story.markSeen(id)
    return true
  }
  async effect(_k: EffectKind): Promise<void> {}
  flashlight(on?: boolean): void { if (on !== undefined) this.state.flashlight = on }
  phone(): void {}
  async cctv(open: boolean, feed?: string): Promise<void> {
    if (open && feed) void this.story.emit('cctvFeed', feed)
  }
  async ending(id: 'counted' | 'erased' | 'loop'): Promise<void> {
    this.endings.push(id)
    if (!this.state.endingsSeen.includes(id)) this.state.endingsSeen.push(id)
    if (id === 'loop') {
      const seen = [...this.state.endingsSeen]
      this.story.reset({ keepPersistent: true })
      this.state.endingsSeen = seen
      this.returnStack = []
      this.current = null
      this.enter(this.content.game.start.view, () => { void this.story.emit('start') })
    } else {
      this.story.reset()
      this.current = null
    }
  }
  tension(): void {}
  async silence(): Promise<void> {}
  save(): void {}
  onStateChange(): void {}
}

function eqPrimitive(a: Primitive | undefined, b: Primitive | null): boolean {
  if (b === null) return a === undefined
  return a === b
}

/** run a playthrough; throws with the failing step on the first problem */
export async function runPlaythrough(content: ContentBundle, script: Playthrough): Promise<HeadlessRunner> {
  const r = new HeadlessRunner(content, script.settings)
  await r.start()
  let i = 0
  for (const step of script.steps) {
    i++
    const where = `step ${i} ${JSON.stringify(step)}`
    try {
      if (step.set) for (const [k, v] of Object.entries(step.set)) r.story.setFlag(k, v)
      if (step.enter !== undefined) { if (!r.enter(step.enter)) throw new Error(`no view "${step.enter}"`) }
      if (step.hotspot !== undefined) await r.hotspot(step.hotspot)
      if (step.exit !== undefined) await r.exit(step.exit)
      if (step.turn !== undefined) await r.turn(step.turn)
      if (step.back) await r.back()
      if (step.choose !== undefined) r.answer(step.choose)
      if (step.timeout) {
        if (!r.pending || r.pending.kind !== 'choice') throw new Error('no choice is pending (timeout)')
        const p = r.pending
        r.pending = null
        p.resolve(-1)
      }
      if (step.trace) r.finishTrace()
      if (step.doc !== undefined) { r.requireIdle(`doc ${step.doc}`); await r.doc(step.doc) }
      if (step.advance !== undefined) r.story.advance(step.advance)
      if (step.dwell !== undefined) { for (let s = 0; s < step.dwell; s++) { r.story.tick(1); await r.settle() } }
      await r.settle()
      check(r, step)
    } catch (e) {
      throw new Error(`${script.name ?? 'playthrough'}: ${where}: ${(e as Error).message}`)
    }
  }
  return r
}

function check(r: HeadlessRunner, step: PlaythroughStep): void {
  const s = r.state
  if (step.expectFlag) {
    for (const [k, v] of Object.entries(step.expectFlag)) {
      if (!eqPrimitive(s.flags[k], v)) throw new Error(`flag ${k} = ${JSON.stringify(s.flags[k])}, expected ${JSON.stringify(v)}`)
    }
  }
  if (step.expectView !== undefined && r.current?.id !== step.expectView) throw new Error(`view is ${r.current?.id ?? 'none'}, expected ${step.expectView}`)
  if (step.expectHour !== undefined && s.hour !== step.expectHour) throw new Error(`hour is ${s.hour}, expected ${step.expectHour}`)
  for (const id of step.expectSeen ?? []) if (!s.seen.includes(id)) throw new Error(`"${id}" not seen (seen: ${s.seen.join(', ')})`)
  for (const id of step.expectChat ?? []) if (!s.chat.includes(id)) throw new Error(`chat "${id}" not delivered (have: ${s.chat.join(', ')})`)
  if (step.expectEnding !== undefined && r.endings[r.endings.length - 1] !== step.expectEnding) throw new Error(`last ending is ${r.endings[r.endings.length - 1] ?? 'none'}, expected ${step.expectEnding}`)
  if (step.expectBlocked !== undefined && r.lastBlocked !== step.expectBlocked) throw new Error(`last exit blocked = ${r.lastBlocked}, expected ${step.expectBlocked}`)
}
