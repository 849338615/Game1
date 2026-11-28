/**
 * Minimal stand-ins for Renderer, AudioEngine, UI and ActionHost so the core can be tested without a browser.
 * Each records its calls in `calls` as [method, ...args].
 */
import type {
  ActionHost, AudioEngine, AudioSourceInfo, ClipPlayOptions, DocContext, EffectKind, PhoneApi, RenderStats, Renderer,
  ResolvedClipRef, ResolvedView, Settings, SoundHandle, TurnDir, UI, EventBus,
} from '../../src/core/contracts'
import type { Area, ChatMessage, ChatThread, Condition, Doc, Location, Note, Placement, Primitive, Rect, Sound, SoundPlacement, SpaceId, VoiceLine } from '../../src/content/schema'

export type Call = [string, ...unknown[]]

const tick = () => new Promise<void>(r => setTimeout(r, 0))

export const SCREEN = { w: 1180, h: 820 }

export class StubRenderer implements Renderer {
  calls: Call[] = []
  view: ResolvedView | null = null
  flash = { on: false, x: 0.5, y: 0.5, radius: 0.18 }
  lit = false
  hints: { on: boolean; areas: { area: Area; kind: string }[] } = { on: false, areas: [] }
  cctv: { view: ResolvedView; name: string; time: string } | null = null
  preloaded = new Set<string>()
  failClip = false
  async init(): Promise<void> { this.calls.push(['init']) }
  async showView(view: ResolvedView, style?: string): Promise<void> { this.calls.push(['showView', view.id, style]); this.view = view; await tick() }
  async turn(to: ResolvedView, dir: TurnDir, ms?: number): Promise<void> { this.calls.push(['turn', to.id, dir, ms]); this.view = to; await tick() }
  async transition(clip: ResolvedClipRef, to: ResolvedView, opts?: ClipPlayOptions): Promise<void> {
    this.calls.push(['transition', clip.id, to.id])
    if (!this.failClip) opts?.onStart?.(performance.now())
    await tick()
    this.view = to
  }
  async move(to: ResolvedView, style: string): Promise<void> { this.calls.push(['move', to.id, style]); this.view = to; await tick() }
  async playClip(clip: ResolvedClipRef, opts?: ClipPlayOptions): Promise<void> {
    this.calls.push(['playClip', clip.id, opts?.layer ?? 'base'])
    if (!this.failClip) opts?.onStart?.(performance.now())
    await tick()
  }
  async flashImage(path: string, ms: number): Promise<void> { this.calls.push(['flashImage', path, ms]) }
  preload(paths: string[]): void { this.calls.push(['preload', paths.length]); for (const p of paths) this.preloaded.add(p) }
  release(paths: string[]): void { this.calls.push(['release', paths.length]); for (const p of paths) this.preloaded.delete(p) }
  setFlashlight(s: { on: boolean; x?: number; y?: number; flicker?: number }): void { this.calls.push(['setFlashlight', s.on]); this.flash.on = s.on }
  getFlashlight() { return { ...this.flash } }
  isLit(): boolean { return this.lit || (this.view?.dark.mode ?? 'none') === 'none' }
  async effect(kind: EffectKind): Promise<void> { this.calls.push(['effect', kind]) }
  async setCctv(feed: { view: ResolvedView; name: string; time: string } | null): Promise<void> { this.calls.push(['setCctv', feed ? feed.name : null]); this.cctv = feed; await tick() }
  setParallaxInput(x: number, y: number): void { this.calls.push(['parallax', x, y]) }
  setHints(on: boolean, areas: { area: Area; kind: 'hotspot' | 'exit' | 'turn' }[]): void { this.hints = { on, areas } }
  screenToFrame(x: number, y: number): [number, number] | null { return [x / SCREEN.w, y / SCREEN.h] }
  frameToScreen(fx: number, fy: number): [number, number] { return [fx * SCREEN.w, fy * SCREEN.h] }
  setQuality(q: string): void { this.calls.push(['setQuality', q]) }
  stats(): RenderStats { return { fps: 60, textures: 0, textureMB: 0, videos: 0, quality: 'high', backend: 'dom' } }
  count(name: string): number { return this.calls.filter(c => c[0] === name).length }
}

export class StubAudio implements AudioEngine {
  calls: Call[] = []
  unlocked = false
  space: SpaceId | null = null
  tension = 0
  location: string | null = null
  async init(): Promise<void> {}
  async unlock(): Promise<void> { this.unlocked = true }
  loadContent(_s: Sound[], _v: VoiceLine[]): void {}
  setLocation(loc: Location, _e: (c?: Condition) => boolean, _g: (f: string) => Primitive | undefined): void { this.calls.push(['setLocation', loc.id]); this.location = loc.id; this.space = loc.space }
  setViewSounds(p: SoundPlacement[]): void { this.calls.push(['setViewSounds', p.length]) }
  refresh(): void { this.calls.push(['refresh']) }
  setYaw(yaw: number, ms?: number): void { this.calls.push(['setYaw', yaw, ms]) }
  play(id: string, opts?: { at?: Placement; gain?: number; delay?: number; pa?: boolean }): SoundHandle | null {
    this.calls.push(['play', id, opts?.delay ?? 0])
    return { id, stop() {}, setGain() {}, ended: Promise.resolve() }
  }
  stop(id: string): void { this.calls.push(['stop', id]) }
  async say(id: string, onSub?: (t: string | null, s?: string) => void): Promise<void> {
    this.calls.push(['say', id])
    onSub?.('…', '某人')
    await tick()
    onSub?.(null)
  }
  footsteps(surface: string, steps: number): void { this.calls.push(['footsteps', surface, steps]) }
  setTension(t: number): void { this.tension = t; this.calls.push(['setTension', t]) }
  async silence(d: number): Promise<void> { this.calls.push(['silence', d]) }
  setVolumes(_s: Pick<Settings, 'master' | 'amb' | 'sfx' | 'voice' | 'music'>): void { this.calls.push(['setVolumes']) }
  async preload(ids: string[]): Promise<void> { this.calls.push(['preloadSounds', ids.length]) }
  stopAll(): void { this.calls.push(['stopAll']) }
  debugSources(): AudioSourceInfo[] { return [] }
  count(name: string): number { return this.calls.filter(c => c[0] === name).length }
}

export class StubPhone implements PhoneApi {
  calls: Call[] = []
  chats: ChatMessage[] = []
  notes: Note[] = []
  threads: ChatThread[] = []
  clock = 0
  opened = false
  flash = false
  open(app?: string): void { this.opened = true; this.calls.push(['open', app]) }
  close(): void { this.opened = false; this.calls.push(['close']) }
  isOpen(): boolean { return this.opened }
  setClock(m: number): void { this.clock = m }
  setThreads(t: ChatThread[]): void { this.threads = t; this.chats = [] }
  pushChat(m: ChatMessage, o?: { silent?: boolean }): void { this.chats.push(m); this.calls.push(['pushChat', m.id, !!o?.silent]) }
  setNotes(n: Note[]): void { this.notes = n }
  ring(on: boolean): void { this.calls.push(['ring', on]) }
  setFlashlight(on: boolean): void { this.flash = on }
  setBattery(): void {}
  setSignal(): void {}
}

export class StubUI implements UI {
  calls: Call[] = []
  phone = new StubPhone()
  /** answers for choice() in order; undefined → 0; -1 → timeout */
  choices: number[] = []
  /** marks to apply when a doc opens: blockId → mark */
  docMarks: Record<string, '真' | '假' | '?'> = {}
  lastDocCtx: DocContext | null = null
  settings: Settings | null = null
  blocked = false
  subtitles: (string | null)[] = []
  notifications: string[] = []
  endings: { id: string; lines: string[] }[] = []
  titleAnswer: 'new' | 'continue' = 'new'
  mount(_root: HTMLElement, _bus: EventBus, _s: Record<string, string>): void {}
  async showTitle(o: { onGesture: () => void }): Promise<'new' | 'continue'> { o.onGesture(); return this.titleAnswer }
  hideTitle(): void {}
  showLoading(): void {}
  subtitle(t: string | null): void { this.subtitles.push(t) }
  notify(t: string): void { this.notifications.push(t) }
  async openDoc(doc: Doc, ctx: DocContext): Promise<void> {
    this.calls.push(['openDoc', doc.id])
    this.lastDocCtx = ctx
    for (const [b, m] of Object.entries(this.docMarks)) ctx.onMark(b, m)
    await tick()
  }
  async choice(prompt: string | undefined, options: string[]): Promise<number> {
    this.calls.push(['choice', prompt, options])
    const a = this.choices.shift()
    return a === undefined ? 0 : a
  }
  async trace(text: string): Promise<void> { this.calls.push(['trace', text]); await tick() }
  async showEnding(id: 'counted' | 'erased' | 'loop', lines: string[]): Promise<void> { this.endings.push({ id, lines }); await tick() }
  setSettings(s: Settings): void { this.settings = s }
  openSettings(): void {}
  setInputBlocked(b: boolean): void { this.blocked = b; this.calls.push(['setInputBlocked', b]) }
  setHintsAvailable(): void {}
}

/** ActionHost that records calls and resolves everything quickly; choice answers are scripted */
export class FakeHost implements ActionHost {
  calls: Call[] = []
  choices: number[] = []
  jumpScaresOn = true
  blocked: boolean[] = []
  /** pending resolvers for gated actions (tests can hold a sequence at a blocking action) */
  gate: Record<string, () => void> = {}
  holdOn = new Set<string>()
  private hold(name: string): Promise<void> {
    if (!this.holdOn.has(name)) return Promise.resolve()
    return new Promise(r => { this.gate[name] = r })
  }
  async goto(view: string, clip?: string): Promise<void> { this.calls.push(['goto', view, clip]); await this.hold('goto') }
  async playClip(clip: string, _r?: Rect, layer?: string, wait?: boolean): Promise<void> { this.calls.push(['playClip', clip, layer, wait]); await this.hold('playClip') }
  sound(id: string): void { this.calls.push(['sound', id]) }
  stopSound(id: string): void { this.calls.push(['stopSound', id]) }
  async say(id: string): Promise<void> { this.calls.push(['say', id]); await this.hold('say') }
  async subtitle(text: string): Promise<void> { this.calls.push(['subtitle', text]) }
  chat(id: string): void { this.calls.push(['chat', id]) }
  notify(text: string): void { this.calls.push(['notify', text]) }
  async doc(id: string): Promise<void> { this.calls.push(['doc', id]); await this.hold('doc') }
  note(id: string): void { this.calls.push(['note', id]) }
  async choice(_p: string | undefined, options: string[]): Promise<number> { this.calls.push(['choice', options.length]); await this.hold('choice'); const a = this.choices.shift(); return a === undefined ? 0 : a }
  async trace(text: string): Promise<void> { this.calls.push(['trace', text]) }
  async jumpScare(id: string): Promise<boolean> { this.calls.push(['jumpScare', id]); return this.jumpScaresOn }
  async effect(kind: EffectKind): Promise<void> { this.calls.push(['effect', kind]) }
  flashlight(on?: boolean): void { this.calls.push(['flashlight', on]) }
  phone(open?: boolean): void { this.calls.push(['phone', open]) }
  async cctv(open: boolean, feed?: string): Promise<void> { this.calls.push(['cctv', open, feed]) }
  async ending(id: string): Promise<void> { this.calls.push(['ending', id]) }
  tension(set?: number): void { this.calls.push(['tension', set]) }
  async silence(d: number): Promise<void> { this.calls.push(['silence', d]) }
  save(): void { this.calls.push(['save']) }
  onStateChange(kind: string, key?: string): void { this.calls.push(['change', kind, key]) }
  setInputBlocked(b: boolean): void { this.blocked.push(b) }
  names(): string[] { return this.calls.filter(c => c[0] !== 'change').map(c => c[0]) }
  count(name: string): number { return this.calls.filter(c => c[0] === name).length }
}

export const flush = async (n = 5) => { for (let i = 0; i < n; i++) await tick() }
