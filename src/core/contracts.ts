/**
 * Module contracts. Every engine module implements one of these interfaces and talks to the others
 * ONLY through them (plus the event bus). Do not change a contract without updating every implementer.
 */
import type {
  Action, Area, Condition, CctvFeed, Doc, DarkSpec, Exit, HourId, Hotspot, Location, Placement,
  Primitive, Rect, Sound, TextOverlay, TriggerEvent, VoiceLine, ChatMessage, ChatThread, Note, SpaceId,
  SceneLayer,
} from '../content/schema'

// ============================================================== shared runtime types

export type ResolvedLayer = SceneLayer & { active: boolean }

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
  /** phone signal bars here (variant > view > location); undefined = unrestricted */
  signal?: number
  /** view layers + applied variants' addLayers (upsert by id), each with active = its `when` holds now.
   *  A layer missing from a later list fades out with its last known `out`. */
  layers?: ResolvedLayer[]
  /** View.preload + applied Variant.addPreload */
  preload?: string[]
}

export interface ResolvedClipRef {
  id: string
  file: string
  duration: number
  region?: Rect
  /** seconds: final crossfade into the target view (default 0.13) */
  endFade?: number
  /** already-dark footage: an overlay of it on a dark view goes into the dark layer, ungraded (Clip.dark) */
  dark?: boolean
  /** the clip's frame 0 is this much tighter than the start still: the view pushes in to it while dissolving */
  startZoom?: number
  /** seconds: the dissolve from the view into the clip's frame 0 (default 0.15) */
  startFade?: number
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
  subtitles: true, jumpScares: true, hints: true, motion: true, quality: 'auto',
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
  /** beats-advance cap set by the 'hold' action (cleared on chapter change) */
  hold?: number
  /** real-time timers in seconds (advance while the story is not paused); 'chapter' and 'night' are built in */
  timers?: Record<string, number>
  /** ids seen or kept on earlier loop nights (seen ∪ notes, accumulated by the loop ending) */
  memory?: string[]
  /** chat message ids waiting for signal, in arrival order */
  chatQueue?: string[]
  /** chat message id → picked reply index */
  replies?: Record<string, number>
  /** doc block id → sample doc ids compared against it */
  compares?: Record<string, string[]>
  /**
   * condition-edge memory: ids of the `once: false` condition triggers whose `when` was true at the last check
   * (written by StoryRuntime.serialize, restored by load; absent when the content has no such triggers)
   */
  condEdges?: string[]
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
  'game:ending': { id: 'counted' | 'erased' | 'loop'; variant?: string }
  'dev:log': { msg: string }
  /** the settings panel opened / closed during play (not on the title screen) */
  'ui:pause': { paused: boolean }
  /** open a document by id (Notes reread, a chat message with `doc`) */
  'ui:doc': { doc: string }
  /** the player tapped reply chip `index` under chat message `message` */
  'ui:chatReply': { message: string; index: number }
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

export interface CctvFeedView {
  view: ResolvedView
  name: string
  time: string
  /** alternate the label between `time` and `timeAlt` every `altEvery` seconds (both keep ticking) */
  timeAlt?: string
  altEvery?: number
  overlay?: ResolvedClipRef
  /** dead channel: hold heavy static; `time` carries the 无信号 text and does not tick */
  noSignal?: boolean
}

/** one interaction marker (render/hints.ts draws it) */
export interface HintMark {
  area: Area
  kind: 'hotspot' | 'exit' | 'turn'
  glyph?: 'look' | 'read' | 'use' | 'forward' | 'left' | 'right' | 'back' | 'up' | 'down' | 'door' | 'turnLeft' | 'turnRight' | 'turnBack'
  locked?: boolean
  needsLight?: boolean
}

export interface Renderer {
  init(canvas: HTMLCanvasElement, overlayRoot: HTMLElement): Promise<void>
  /** display a view (still + loop + overlay + light-only + text). Resolves when its first frame is on screen.
   *  opts.fadeMs: cross-dissolve length for style 'fade' (default 450). A view whose picture is unchanged but
   *  whose text or layers changed updates in place (no dissolve). */
  showView(view: ResolvedView, style?: 'cut' | 'fade' | 'black', opts?: { fadeMs?: number }): Promise<void>
  /** procedural whip-pan turn to another view of the same location */
  turn(to: ResolvedView, dir: TurnDir, durationMs?: number): Promise<void>
  /**
   * Play a full-frame transition clip starting from the current view and landing on `to`.
   * Must never show a black/empty frame: keep drawing the last good frame until the clip's first frame is decoded,
   * crossfade in (150–250 ms), and crossfade into `to` at the end (100–150 ms).
   * If the clip file fails to load, fall back to a 'walk' style (zoom-blur + fade) so the game never stalls.
   */
  transition(clip: ResolvedClipRef, to: ResolvedView, opts?: ClipPlayOptions): Promise<void>
  /** a non-walk move without a clip: 'walk' = forward zoom-blur into fade; others as named.
   *  opts.focus: frame point the 'walk' zoom heads for (default centre) */
  move(to: ResolvedView, style: 'cut' | 'fade' | 'black' | 'walk', opts?: { focus?: [number, number] }): Promise<void>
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
  /** opts.dur is in MILLISECONDS (Game converts content seconds) */
  effect(kind: EffectKind, opts?: { dur?: number; strength?: number }): Promise<void>
  /** CCTV monitor mode: render `view` through the CCTV look with a label and timestamp; null exits.
   *  `split` (index = channel − 1, null = black quadrant) draws a 4-way monitor; a renderer without split support
   *  ignores it and draws the top-level feed */
  setCctv(feed: (CctvFeedView & { split?: (CctvFeedView | null)[] }) | null): Promise<void>
  /** true when setCctv draws `split`. Game uses split mode only then. */
  readonly cctvSplit?: boolean
  /** -1..1 parallax input (gyro or touch); the renderer smooths and clamps */
  setParallaxInput(x: number, y: number): void
  /** interaction markers: a badge per hotspot / exit saying what a tap does, edge pills for turns */
  /** `clear`: frame areas no badge may cover (the view's scene text) */
  setHints(on: boolean, areas: HintMark[], clear?: Area[]): void
  /** the area of the marker badge under a screen point (a badge may stand just outside its area), or null */
  hintAt?(x: number, y: number): Area | null
  /** 'full': every marker stays visible; 'subtle': hotspot badges only while flashing */
  setHintLevel?(level: 'full' | 'subtle'): void
  /** brighten the markers for `ms` (arrival in a view) */
  hintFlash?(ms: number): void
  /** a ripple where a tap landed (screen px); a miss also flashes the markers */
  hintTap?(x: number, y: number, hit: boolean): void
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

export interface SoundOpts {
  /** reverb send 0..1 (0 = dry); overrides Sound.reverb */ reverb?: number
  /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
  /** seconds */ fadeIn?: number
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
  play(soundId: string, opts?: { at?: Placement; gain?: number; occlusion?: number; pa?: boolean; loop?: boolean; delay?: number } & SoundOpts): SoundHandle | null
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
  /** sound ids AND voice line ids */
  preload(soundIds: string[]): Promise<void>
  /** stop all location-bound sound (ending, loading) */
  stopAll(fade?: number): void
  debugSources(): AudioSourceInfo[]
  readonly space: SpaceId | null
}

// ============================================================== UI (src/ui)

export interface NotesMeta {
  /** section order and titles (Game.noteSections); notes without a known section go last */
  sections?: { id: string; title: string }[]
  /** hand id → font family (Note.hand) */
  fonts?: Record<string, string>
}

export interface PhoneApi {
  open(app?: 'home' | 'chat' | 'notes', thread?: string): void
  close(): void
  isOpen(): boolean
  setClock(minute: number): void
  setThreads(threads: ChatThread[]): void
  pushChat(msg: ChatMessage, opts?: { silent?: boolean }): void
  setNotes(notes: Note[], meta?: NotesMeta): void
  ring(on: boolean, caller?: string): void
  setFlashlight(on: boolean, disabled?: boolean): void
  setBattery(pct: number): void
  setSignal(bars: number): void
  /** replace thread + member metadata (names, counts, avatars, cards) and keep messages and unread counts */
  updateThreads?(threads: ChatThread[]): void
}

export interface CompareSample { id: string; title: string; hand: string }

export interface DocContext {
  evaluate: (c?: Condition) => boolean
  /** returns true if the doc should show light-only blocks (flashlight on in a dark view or lit view) */
  lit: boolean
  marks: Record<string, '真' | '假' | '?'>
  onMark: (blockId: string, mark: '真' | '假' | '?' | null) => void
  hands: Record<string, string>
  /** handwriting samples the player has (docs with `sample`, read or kept), excluding this doc */
  samples?: CompareSample[]
  /** comparisons already made: block id → sample doc ids */
  compares?: Record<string, string[]>
  /** the player compared block `blockId` (hand known to the UI) with sample `sampleId` */
  onCompare?(blockId: string, sampleId: string, same: boolean): void
}

export interface EndingStyledLine { text: string; font?: string; color?: string; write?: boolean }
export interface EndingOpts { heading?: string; /** when present, used instead of `lines` */ styled?: EndingStyledLine[] }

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
  trace(text: string, prompt?: string, opts?: { fade?: boolean }): Promise<void>
  showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[], opts?: EndingOpts): Promise<void>
  readonly phone: PhoneApi
  setSettings(s: Settings): void
  openSettings(): void
  setInputBlocked(blocked: boolean): void
  /** dev/hint helpers */
  setHintsAvailable(on: boolean): void
  /** full-screen hour card; resolves when it has faded out (blocks input while shown) */
  card?(text: string, opts?: { sub?: string; font?: string; dur?: number }): Promise<void>
  /** small on-screen clock (reads the phone clock) */
  setHudClock?(on: boolean): void
  /**
   * close the choice, trace sheet, document or hour card on screen now, as if it timed out / was closed (the story
   * run that opened it has ended). Does nothing when none of that kind is open.
   */
  dismiss?(kind: 'choice' | 'trace' | 'doc' | 'card'): void
}

// ============================================================== story (src/core)

/** what story actions call into; implemented by the Game controller */
export interface ActionHost {
  goto(view: string, clip?: string, style?: 'cut' | 'fade' | 'black'): Promise<void>
  playClip(clipId: string, region?: Rect, layer?: 'base' | 'overlay', wait?: boolean): Promise<void>
  sound(soundId: string, at?: Placement, gain?: number, occlusion?: number, pa?: boolean, opts?: SoundOpts): void
  stopSound(soundId: string, fade?: number): void
  say(lineId: string, wait?: boolean): Promise<void>
  subtitle(text: string, dur?: number, speaker?: string): Promise<void>
  chat(messageId: string, force?: boolean): void
  notify(text: string, icon?: 'chat' | 'battery' | 'signal' | 'clock'): void
  doc(docId: string): Promise<void>
  note(noteId: string): void
  choice(prompt: string | undefined, options: string[], timeout?: number): Promise<number>
  trace(text: string, prompt?: string, opts?: { fade?: boolean }): Promise<void>
  jumpScare(id: string, clip: string | undefined, image: string | undefined, sound: string): Promise<boolean>
  effect(kind: EffectKind, dur?: number, strength?: number): Promise<void>
  flashlight(on?: boolean, flicker?: number, disabled?: boolean): void
  phone(open?: boolean, app?: 'home' | 'chat' | 'notes', ring?: boolean, opts?: { thread?: string; caller?: string }): void
  cctv(open: boolean, feed?: string): Promise<void>
  ending(id: 'counted' | 'erased' | 'loop', variant?: string): Promise<void>
  tension(set?: number, add?: number): void
  silence(dur: number, wait?: boolean): Promise<void>
  save(): void
  onStateChange(kind: 'flag' | 'minute' | 'chapter', key?: string): void
  card?(text: string, opts?: { sub?: string; hand?: string; dur?: number }): Promise<void>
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
