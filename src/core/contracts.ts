/**
 * Module contracts. Every engine module implements one of these interfaces and talks to the others
 * ONLY through them (plus the event bus). Do not change a contract without updating every implementer.
 */
import type {
  Action, Area, Condition, CctvFeed, Doc, DarkSpec, Exit, HourId, Hotspot, Location, Placement,
  Primitive, Rect, Sound, TextOverlay, TriggerEvent, VoiceLine, ChatMessage, ChatThread, Note, SpaceId,
} from '../content/schema'

// ============================================================== shared runtime types

/** A view after its variants have been applied for the current game state. All paths are web paths (not yet base-prefixed). */
export interface ResolvedView {
  id: string
  locationId: string
  kind: 'scene' | 'closeup' | 'cctv'
  yaw: number
  still: string
  depth?: string
  dark: DarkSpec
  /** light-only detail images (shown only inside the flashlight beam) */
  lightOnly: string[]
  loop?: ResolvedClipRef
  overlay?: ResolvedClipRef
  parallax: number
  turns: { left?: string; right?: string; back?: string }
  exits: Exit[]
  hotspots: Hotspot[]
  text: TextOverlay[]
  back?: string
  backClip?: string
  feeds: CctvFeed[]
}

export interface ResolvedClipRef {
  id: string
  file: string
  duration: number
  region?: Rect
}

export type TurnDir = 'left' | 'right' | 'back'
export type EffectKind = 'flash' | 'shake' | 'breath' | 'blackout' | 'glitch' | 'heartbeat' | 'fadeIn' | 'fadeOut'

export interface Settings {
  master: number
  amb: number
  sfx: number
  voice: number
  music: number
  subtitles: boolean
  jumpScares: boolean
  hints: boolean
  motion: boolean
  quality: 'auto' | 'high' | 'medium' | 'low'
}
export const DEFAULT_SETTINGS: Settings = {
  master: 0.9, amb: 0.9, sfx: 0.9, voice: 1, music: 0.8,
  subtitles: true, jumpScares: true, hints: false, motion: true, quality: 'auto',
}

export interface GameState {
  version: number
  view: string
  /** the view a close-up was opened from */
  returnView?: string
  hour: HourId
  /** game minutes since 23:00 */
  minute: number
  clockMode: 'beats' | 'realtime'
  clockRate: number
  flags: Record<string, Primitive>
  visited: string[]
  seen: string[]
  fired: string[]
  chat: string[]
  notes: string[]
  /** pencil marks on markable doc blocks: block id → mark */
  marks: Record<string, '真' | '假' | '?'>
  tension: number
  loop: number
  endingsSeen: string[]
  flashlight: boolean
}

// ============================================================== event bus

export interface BusEvents {
  /** raw tap on the game surface, screen px */
  'input:tap': { x: number; y: number }
  /** flashlight beam drag, screen px */
  'input:drag': { x: number; y: number; phase: 'start' | 'move' | 'end' }
  'ui:flashlight': { on: boolean }
  'ui:phone': { open: boolean; app?: 'home' | 'chat' | 'notes' }
  'ui:chatOpen': { thread: string }
  'ui:settings': Settings
  'ui:back': void
  'ui:menu': void
  'state:flag': { flag: string; value: Primitive }
  'state:minute': { minute: number }
  'state:chapter': { hour: HourId }
  'state:view': { view: ResolvedView; from?: string }
  'state:tension': { tension: number }
  'game:ending': { id: 'counted' | 'erased' | 'loop' }
  'dev:log': { msg: string }
}

export interface EventBus {
  on<K extends keyof BusEvents>(type: K, fn: (payload: BusEvents[K]) => void): () => void
  emit<K extends keyof BusEvents>(type: K, payload: BusEvents[K]): void
}

// ============================================================== renderer (src/render)

export interface RenderStats {
  fps: number
  textures: number
  textureMB: number
  videos: number
  quality: string
  backend: 'webgl2' | 'dom'
}

export interface ClipPlayOptions {
  /** play the clip reversed (uses the pre-rendered reversed file if the caller passes it as `file`) */
  layer?: 'base' | 'overlay'
  /** called with performance.now() when the clip's first frame is actually presented (sync audio cues to this) */
  onStart?: (t0: number) => void
}

export interface Renderer {
  init(canvas: HTMLCanvasElement, overlayRoot: HTMLElement): Promise<void>
  /** display a view (still + loop + overlay + light-only + text). Resolves when its first frame is on screen. */
  showView(view: ResolvedView, style?: 'cut' | 'fade' | 'black'): Promise<void>
  /** procedural whip-pan turn to another view of the same location */
  turn(to: ResolvedView, dir: TurnDir, durationMs?: number): Promise<void>
  /**
   * Play a full-frame transition clip starting from the current view and landing on `to`.
   * Must never show a black/empty frame: keep drawing the last good frame until the clip's first frame is decoded,
   * crossfade in (150–250 ms), and crossfade into `to` at the end (100–150 ms).
   * If the clip file fails to load, fall back to a 'walk' style (zoom-blur + fade) so the game never stalls.
   */
  transition(clip: ResolvedClipRef, to: ResolvedView, opts?: ClipPlayOptions): Promise<void>
  /** a non-walk move without a clip: 'walk' = forward zoom-blur into fade; others as named */
  move(to: ResolvedView, style: 'cut' | 'fade' | 'black' | 'walk'): Promise<void>
  /** play a clip over/as the current view (interaction, story motion, jump scare). Resolves at clip end. */
  playClip(clip: ResolvedClipRef, opts?: ClipPlayOptions): Promise<void>
  /** show a full-frame still briefly (jump-scare image etc.) */
  flashImage(path: string, durationMs: number): Promise<void>
  /** warm caches: stills, depth maps and video files likely needed next */
  preload(paths: string[]): void
  /** drop caches for paths no longer near the player */
  release(paths: string[]): void
  setFlashlight(state: { on: boolean; x?: number; y?: number; flicker?: number }): void
  /** frame coords of the beam centre and radius (fraction of frame width) */
  getFlashlight(): { on: boolean; x: number; y: number; radius: number }
  /** true if the frame point is visible: inside the beam, or the view is lit */
  isLit(fx: number, fy: number): boolean
  effect(kind: EffectKind, opts?: { dur?: number; strength?: number }): Promise<void>
  /** CCTV monitor mode: render `view` through the CCTV look with a label and timestamp; null exits */
  setCctv(feed: { view: ResolvedView; name: string; time: string; overlay?: ResolvedClipRef } | null): Promise<void>
  /** -1..1 parallax input (gyro or touch); the renderer smooths and clamps */
  setParallaxInput(x: number, y: number): void
  /** hint mode: faint outlines of hotspot/exit areas + turn arrows */
  setHints(on: boolean, areas: { area: Area; kind: 'hotspot' | 'exit' | 'turn' }[]): void
  screenToFrame(x: number, y: number): [number, number] | null
  frameToScreen(fx: number, fy: number): [number, number]
  setQuality(q: 'auto' | 'high' | 'medium' | 'low'): void
  stats(): RenderStats
}

// ============================================================== audio (src/audio)

export interface SoundHandle {
  id: string
  stop(fade?: number): void
  setGain(g: number, ramp?: number): void
  readonly ended: Promise<void>
}

export interface AudioSourceInfo {
  key: string
  sound: string
  bus: string
  az: number
  el: number
  dist: number
  occlusion: number
  level: number
}

export interface AudioEngine {
  /** create graph (context may be suspended until unlock) */
  init(): Promise<void>
  /** MUST be called synchronously inside a user gesture handler (touchend/click) */
  unlock(): Promise<void>
  readonly unlocked: boolean
  loadContent(sounds: Sound[], voice: VoiceLine[]): void
  /**
   * Enter a location: crossfade reverb space, start its ambience layers and one-shot pools for the current state.
   * `evaluate` checks conditions (and occlusion flags) against current game state.
   */
  setLocation(loc: Location, evaluate: (c?: Condition) => boolean, getFlag: (f: string) => Primitive | undefined): void
  /** view-specific extra placements (from the resolved view) */
  setViewSounds(placements: import('../content/schema').SoundPlacement[]): void
  /** re-evaluate conditional layers, pools and flag-linked occlusion after state changes */
  refresh(): void
  /** listener orientation: the camera's azimuth in location coordinates; animate over durationMs */
  setYaw(yaw: number, durationMs?: number): void
  play(soundId: string, opts?: { at?: Placement; gain?: number; occlusion?: number; pa?: boolean; loop?: boolean; delay?: number }): SoundHandle | null
  stop(soundId: string, fade?: number): void
  /** voice line with subtitle callbacks; resolves at the end of the line */
  say(lineId: string, onSub?: (text: string | null, speaker?: string) => void): Promise<void>
  /** footstep foley for a move (surface from the location) */
  footsteps(surface: string, steps: number, durationSec: number): void
  /** target tension 0..1 (eased internally) */
  setTension(t: number): void
  /** duck everything except room tone + heartbeat to near silence, hold, then recover */
  silence(durSec: number): Promise<void>
  setVolumes(s: Pick<Settings, 'master' | 'amb' | 'sfx' | 'voice' | 'music'>): void
  preload(soundIds: string[]): Promise<void>
  /** stop all location-bound sound (ending, loading) */
  stopAll(fade?: number): void
  debugSources(): AudioSourceInfo[]
  readonly space: SpaceId | null
}

// ============================================================== UI (src/ui)

export interface PhoneApi {
  open(app?: 'home' | 'chat' | 'notes'): void
  close(): void
  isOpen(): boolean
  setClock(minute: number): void
  setThreads(threads: ChatThread[]): void
  pushChat(msg: ChatMessage, opts?: { silent?: boolean }): void
  setNotes(notes: Note[]): void
  ring(on: boolean): void
  setFlashlight(on: boolean, disabled?: boolean): void
  setBattery(pct: number): void
  setSignal(bars: number): void
}

export interface DocContext {
  evaluate: (c?: Condition) => boolean
  /** returns true if the doc should show light-only blocks (flashlight on in a dark view or lit view) */
  lit: boolean
  marks: Record<string, '真' | '假' | '?'>
  onMark: (blockId: string, mark: '真' | '假' | '?' | null) => void
  hands: Record<string, string>
}

export interface UI {
  mount(root: HTMLElement, bus: EventBus, strings: Record<string, string>): void
  /** title screen; resolves on a user gesture (the caller unlocks audio / motion inside that gesture via onGesture) */
  showTitle(opts: { canContinue: boolean; title: string; subtitle?: string; onGesture: () => void }): Promise<'new' | 'continue'>
  hideTitle(): void
  showLoading(progress: number | null): void
  subtitle(text: string | null, speaker?: string): void
  notify(text: string, icon?: 'chat' | 'battery' | 'signal' | 'clock'): void
  openDoc(doc: Doc, ctx: DocContext): Promise<void>
  /** resolves with the chosen index, or -1 on timeout */
  choice(prompt: string | undefined, options: string[], timeoutSec?: number): Promise<number>
  /** finger-trace the characters of `text` (e.g. writing a name in the roll call book); resolves when done */
  trace(text: string, prompt?: string): Promise<void>
  showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[]): Promise<void>
  readonly phone: PhoneApi
  setSettings(s: Settings): void
  openSettings(): void
  setInputBlocked(blocked: boolean): void
  /** dev/hint helpers */
  setHintsAvailable(on: boolean): void
}

// ============================================================== story (src/core)

/** what story actions call into; implemented by the Game controller */
export interface ActionHost {
  goto(view: string, clip?: string, style?: 'cut' | 'fade' | 'black'): Promise<void>
  playClip(clipId: string, region?: Rect, layer?: 'base' | 'overlay', wait?: boolean): Promise<void>
  sound(soundId: string, at?: Placement, gain?: number, occlusion?: number, pa?: boolean): void
  stopSound(soundId: string, fade?: number): void
  say(lineId: string, wait?: boolean): Promise<void>
  subtitle(text: string, dur?: number, speaker?: string): Promise<void>
  chat(messageId: string): void
  notify(text: string, icon?: 'chat' | 'battery' | 'signal' | 'clock'): void
  doc(docId: string): Promise<void>
  note(noteId: string): void
  choice(prompt: string | undefined, options: string[], timeout?: number): Promise<number>
  trace(text: string, prompt?: string): Promise<void>
  jumpScare(id: string, clip: string | undefined, image: string | undefined, sound: string): Promise<boolean>
  effect(kind: EffectKind, dur?: number, strength?: number): Promise<void>
  flashlight(on?: boolean, flicker?: number, disabled?: boolean): void
  phone(open?: boolean, app?: 'home' | 'chat' | 'notes', ring?: boolean): void
  cctv(open: boolean, feed?: string): Promise<void>
  ending(id: 'counted' | 'erased' | 'loop'): Promise<void>
  tension(set?: number, add?: number): void
  silence(dur: number, wait?: boolean): Promise<void>
  save(): void
  onStateChange(kind: 'flag' | 'minute' | 'chapter', key?: string): void
}

export interface StoryEngine {
  readonly state: GameState
  evaluate(c?: Condition): boolean
  run(actions: Action[]): Promise<void>
  /** dispatch an event to matching triggers (priority order, `once` bookkeeping, cutscene input blocking) */
  emit(event: TriggerEvent, target?: string): Promise<void>
  setFlag(flag: string, value: Primitive): void
  getFlag(flag: string): Primitive | undefined
  /** dwell timers: call every frame with dt seconds */
  tick(dt: number): void
  serialize(): GameState
  load(state: GameState): void
  reset(opts?: { keepPersistent?: boolean }): void
}
