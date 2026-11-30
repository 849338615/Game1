/**
 * Content schema: the single contract between data files (content/**.json) and the engine.
 * Every asset path, every story beat and every line of text lives in data that matches these types.
 *
 * Coordinates: all on-screen areas are fractions (0..1) of the 4:3 frame, origin top-left.
 * Directions: azimuth in degrees, clockwise, relative to the LOCATION's north (0 = location front).
 *   A view's `yaw` is the azimuth its camera faces. Elevation in degrees (+ up). Distance in metres.
 * Time: game minutes since 23:00 (23:00 = 0, 00:00 = 60, ... 04:44 = 344, 05:30 = 390).
 * Negative minutes are before 23:00 (the prologue starts at −10 = 22:50; floor −120). Durations in content are seconds
 * everywhere.
 */
import { z } from 'zod'

// ---------------------------------------------------------------- primitives
export type Primitive = string | number | boolean
export const Primitive = z.union([z.string(), z.number(), z.boolean()])

/** [x0, y0, x1, y1] fractions of the 4:3 frame */
export type Rect = [number, number, number, number]
export const Rect = z.tuple([z.number(), z.number(), z.number(), z.number()])
/** polygon of [x, y] fraction points */
export type Poly = [number, number][]
export const Poly = z.array(z.tuple([z.number(), z.number()])).min(3)
export type Area = Rect | Poly
export const Area = z.union([Rect, Poly])
/** four corners (TL, TR, BR, BL) for perspective-mapped text */
export type Quad = [[number, number], [number, number], [number, number], [number, number]]
export const Quad = z.tuple([
  z.tuple([z.number(), z.number()]),
  z.tuple([z.number(), z.number()]),
  z.tuple([z.number(), z.number()]),
  z.tuple([z.number(), z.number()]),
])

export const HOURS = ['23:00', '00:00', '01:00', '02:00', '03:00', '04:44', '05:30'] as const
export type HourId = (typeof HOURS)[number]
export const HourId = z.enum(HOURS)
export const HOUR_MINUTE: Record<HourId, number> = {
  '23:00': 0, '00:00': 60, '01:00': 120, '02:00': 180, '03:00': 240, '04:44': 344, '05:30': 390,
}

export type Bus = 'amb' | 'sfx' | 'voice' | 'music' | 'ui'
export const Bus = z.enum(['amb', 'sfx', 'voice', 'music', 'ui'])

export type SpaceId = 'room' | 'corridor' | 'washroom' | 'toilet' | 'stairwell' | 'office' | 'balcony' | 'laundry' | 'basement' | 'rooftop' | 'outside' | 'dry'
export const SpaceId = z.enum(['room', 'corridor', 'washroom', 'toilet', 'stairwell', 'office', 'balcony', 'laundry', 'basement', 'rooftop', 'outside', 'dry'])

/** Where a sound sits relative to the location (not the view): the engine rotates by view yaw. */
export interface Placement { az: number; el?: number; dist?: number }
export const Placement = z.object({ az: z.number(), el: z.number().optional(), dist: z.number().optional() })

/**
 * Occlusion: a number 0..1 (0 = open, 1 = fully behind a wall), or linked to a flag so it opens up
 * when e.g. a door opens: { flag: "door_302_open", closed: 0.7, open: 0 }.
 */
export type Occlusion = number | { flag: string; closed: number; open: number }
export const Occlusion = z.union([z.number(), z.object({ flag: z.string(), closed: z.number(), open: z.number() })])

// ---------------------------------------------------------------- conditions
export type Condition =
  | boolean
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { flag: string; eq?: Primitive; ne?: Primitive; gt?: number; gte?: number; lt?: number; lte?: number }
  | { hour: { eq?: HourId; gte?: HourId; lt?: HourId; lte?: HourId; gt?: HourId } }
  | { minute: { gte?: number; lt?: number } }
  | { visited: string }
  | { seen: string }
  | { setting: 'jumpScares' | 'subtitles' | 'hints'; eq: boolean }
  | { loop: { gte?: number; eq?: number } }
  | { at: string }                                   // current view id OR current location id
  | { timer: string; gte?: number; lt?: number }     // real-time timer (seconds); a missing timer is false
  | { remembered: string }                           // id in state.memory (seen/kept on an earlier loop night)
  | { signal: { gte?: number; lt?: number } }        // current phone signal bars (unrestricted = 4)

export const Condition: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.boolean(),
    z.object({ all: z.array(Condition) }).strict(),
    z.object({ any: z.array(Condition) }).strict(),
    z.object({ not: Condition }).strict(),
    z.object({
      flag: z.string(), eq: Primitive.optional(), ne: Primitive.optional(),
      gt: z.number().optional(), gte: z.number().optional(), lt: z.number().optional(), lte: z.number().optional(),
    }).strict(),
    z.object({ hour: z.object({ eq: HourId.optional(), gte: HourId.optional(), lt: HourId.optional(), lte: HourId.optional(), gt: HourId.optional() }).strict() }).strict(),
    z.object({ minute: z.object({ gte: z.number().optional(), lt: z.number().optional() }).strict() }).strict(),
    z.object({ visited: z.string() }).strict(),
    z.object({ seen: z.string() }).strict(),
    z.object({ setting: z.enum(['jumpScares', 'subtitles', 'hints']), eq: z.boolean() }).strict(),
    z.object({ loop: z.object({ gte: z.number().optional(), eq: z.number().optional() }).strict() }).strict(),
    z.object({ at: z.string() }).strict(),
    z.object({ timer: z.string(), gte: z.number().optional(), lt: z.number().optional() }).strict(),
    z.object({ remembered: z.string() }).strict(),
    z.object({ signal: z.object({ gte: z.number().optional(), lt: z.number().optional() }).strict() }).strict(),
  ]),
)

// ---------------------------------------------------------------- actions
/**
 * Actions run in sequence. Most are instant; `wait`, `say`, `playClip`, `choice`, `trace`, `doc`,
 * `silence` and `jumpScare` block until done (the sequencer awaits them).
 */
export type Action =
  | { do: 'set'; flag: string; value: Primitive }
  | { do: 'inc'; flag: string; by?: number }
  | { do: 'goto'; view: string; clip?: string; style?: 'cut' | 'fade' | 'black' }
  | { do: 'playClip'; clip: string; region?: Rect; layer?: 'base' | 'overlay'; wait?: boolean }
  | { do: 'sound'; sound: string; at?: Placement; gain?: number; occlusion?: number; pa?: boolean
      /** reverb send 0..1 (0 = dry); overrides Sound.reverb */ reverb?: number
      /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
      /** seconds of fade-in */ fadeIn?: number }
  | { do: 'stopSound'; sound: string; fade?: number }
  | { do: 'say'; line: string; wait?: boolean }
  | { do: 'subtitle'; text: string; dur?: number; speaker?: string }
  | { do: 'chat'; message: string; /** deliver now regardless of signal */ force?: boolean }
  | { do: 'notify'; text: string; icon?: 'chat' | 'battery' | 'signal' | 'clock' }
  | { do: 'doc'; doc: string }
  | { do: 'note'; note: string }
  | { do: 'time'; minute?: number; add?: number; /** a beats advance: respects the chapter cap and state.hold */ cap?: boolean }
  | { do: 'chapter'; hour: HourId }
  | { do: 'clock'; mode: 'beats' | 'realtime'; rate?: number }
  | { do: 'tension'; set?: number; add?: number }
  | { do: 'silence'; dur: number; wait?: boolean }
  | { do: 'wait'; sec: number }
  | { do: 'choice'; prompt?: string; options: { label: string; actions: Action[] }[]; timeout?: number; onTimeout?: Action[]
      /** while the choice is open, run `actions` every `every` seconds (concurrently) */
      reprompt?: { every: number; actions: Action[] } }
  | { do: 'trace'; text: string; prompt?: string; actions: Action[]; /** the ink blurs away after the last stroke */ fade?: boolean }
  | { do: 'jumpScare'; id: string; clip?: string; image?: string; sound: string; fallback: Action[] }
  | { do: 'effect'; kind: 'flash' | 'shake' | 'breath' | 'blackout' | 'glitch' | 'heartbeat' | 'fadeIn' | 'fadeOut'; dur?: number; strength?: number }
  | { do: 'flashlight'; on?: boolean; flicker?: number; disabled?: boolean }
  | { do: 'phone'; open?: boolean; app?: 'home' | 'chat' | 'notes'; ring?: boolean; /** open this chat thread */ thread?: string; /** incoming-call name */ caller?: string; /** discard messages still waiting for signal */ dropQueued?: boolean }
  | { do: 'cctv'; open: boolean; feed?: string }
  | { do: 'ending'; id: 'counted' | 'erased' | 'loop'; /** looks up Game.endings["<id>.<variant>"] */ variant?: string }
  | { do: 'if'; when: Condition; then: Action[]; else?: Action[] }
  | { do: 'run'; seq: string }
  | { do: 'save' }
  | { do: 'hold'; /** cap beats advances at this minute; omit to release */ minute?: number }
  | { do: 'timer'; id: string; /** (re)start at this many seconds (default 0) */ set?: number; /** delete it */ stop?: boolean }
  | { do: 'card'; text: string; sub?: string; hand?: string; /** total seconds (default 3.5) */ dur?: number }   // blocking
  | { do: 'cancel'; /** id of a running background trigger */ trigger: string }

export const Action: z.ZodType<Action> = z.lazy(() =>
  z.discriminatedUnion('do', [
    z.object({ do: z.literal('set'), flag: z.string(), value: Primitive }).strict(),
    z.object({ do: z.literal('inc'), flag: z.string(), by: z.number().optional() }).strict(),
    z.object({ do: z.literal('goto'), view: z.string(), clip: z.string().optional(), style: z.enum(['cut', 'fade', 'black']).optional() }).strict(),
    z.object({ do: z.literal('playClip'), clip: z.string(), region: Rect.optional(), layer: z.enum(['base', 'overlay']).optional(), wait: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('sound'), sound: z.string(), at: Placement.optional(), gain: z.number().optional(), occlusion: z.number().optional(), pa: z.boolean().optional(),
      reverb: z.number().min(0).max(1).optional(), to: Placement.optional(), move: z.number().min(0).optional(), fadeIn: z.number().min(0).optional() }).strict(),
    z.object({ do: z.literal('stopSound'), sound: z.string(), fade: z.number().optional() }).strict(),
    z.object({ do: z.literal('say'), line: z.string(), wait: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('subtitle'), text: z.string(), dur: z.number().optional(), speaker: z.string().optional() }).strict(),
    z.object({ do: z.literal('chat'), message: z.string(), force: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('notify'), text: z.string(), icon: z.enum(['chat', 'battery', 'signal', 'clock']).optional() }).strict(),
    z.object({ do: z.literal('doc'), doc: z.string() }).strict(),
    z.object({ do: z.literal('note'), note: z.string() }).strict(),
    z.object({ do: z.literal('time'), minute: z.number().optional(), add: z.number().optional(), cap: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('chapter'), hour: HourId }).strict(),
    z.object({ do: z.literal('clock'), mode: z.enum(['beats', 'realtime']), rate: z.number().optional() }).strict(),
    z.object({ do: z.literal('tension'), set: z.number().optional(), add: z.number().optional() }).strict(),
    z.object({ do: z.literal('silence'), dur: z.number(), wait: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('wait'), sec: z.number() }).strict(),
    z.object({
      do: z.literal('choice'), prompt: z.string().optional(),
      options: z.array(z.object({ label: z.string(), actions: z.array(Action) }).strict()).min(1),
      timeout: z.number().optional(), onTimeout: z.array(Action).optional(),
      reprompt: z.object({ every: z.number().positive(), actions: z.array(Action) }).strict().optional(),
    }).strict(),
    z.object({ do: z.literal('trace'), text: z.string(), prompt: z.string().optional(), actions: z.array(Action), fade: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('jumpScare'), id: z.string(), clip: z.string().optional(), image: z.string().optional(), sound: z.string(), fallback: z.array(Action) }).strict(),
    z.object({ do: z.literal('effect'), kind: z.enum(['flash', 'shake', 'breath', 'blackout', 'glitch', 'heartbeat', 'fadeIn', 'fadeOut']), dur: z.number().optional(), strength: z.number().optional() }).strict(),
    z.object({ do: z.literal('flashlight'), on: z.boolean().optional(), flicker: z.number().optional(), disabled: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('phone'), open: z.boolean().optional(), app: z.enum(['home', 'chat', 'notes']).optional(), ring: z.boolean().optional(), thread: z.string().optional(), caller: z.string().optional(), dropQueued: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('cctv'), open: z.boolean(), feed: z.string().optional() }).strict(),
    z.object({ do: z.literal('ending'), id: z.enum(['counted', 'erased', 'loop']), variant: z.string().optional() }).strict(),
    z.object({ do: z.literal('if'), when: Condition, then: z.array(Action), else: z.array(Action).optional() }).strict(),
    z.object({ do: z.literal('run'), seq: z.string() }).strict(),
    z.object({ do: z.literal('save') }).strict(),
    z.object({ do: z.literal('hold'), minute: z.number().int().optional() }).strict(),
    z.object({ do: z.literal('timer'), id: z.string(), set: z.number().min(0).optional(), stop: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('card'), text: z.string(), sub: z.string().optional(), hand: z.string().optional(), dur: z.number().positive().optional() }).strict(),
    z.object({ do: z.literal('cancel'), trigger: z.string() }).strict(),
  ]),
)

// ---------------------------------------------------------------- triggers
export type TriggerEvent =
  | 'enterView' | 'leaveView' | 'enterLocation' | 'leaveLocation' | 'hotspot' | 'exit'
  | 'chapter' | 'flag' | 'dwell' | 'docClosed' | 'clipEnd' | 'phoneOpen' | 'chatOpen' | 'cctvFeed' | 'minute' | 'start'
  | 'condition' | 'compare'
export const TriggerEvent = z.enum(['enterView', 'leaveView', 'enterLocation', 'leaveLocation', 'hotspot', 'exit', 'chapter', 'flag', 'dwell', 'docClosed', 'clipEnd', 'phoneOpen', 'chatOpen', 'cctvFeed', 'minute', 'start', 'condition', 'compare'])

export interface Trigger {
  id: string
  on: TriggerEvent
  /** view / location / hotspot / exit / hour / flag / doc / clip / feed id the event refers to; omit = any */
  target?: string
  /** dwell: seconds in the target view/location; minute: game minute reached */
  after?: number
  when?: Condition
  /** default true: fires at most once per night (every new night, including the loop ending, clears state.fired) */
  once?: boolean
  priority?: number
  /** block player input while the actions run (default false) */
  cutscene?: boolean
  actions: Action[]
  /** run outside the serialized queue, concurrently with everything else (see C6) */
  background?: boolean
}
export const Trigger = z.object({
  id: z.string(), on: TriggerEvent, target: z.string().optional(), after: z.number().optional(),
  when: Condition.optional(), once: z.boolean().optional(), priority: z.number().optional(),
  cutscene: z.boolean().optional(), actions: z.array(Action), background: z.boolean().optional(),
}).strict()

// ---------------------------------------------------------------- media definitions
export interface Cue { t: number; sound: string; at?: Placement; gain?: number }
export const Cue = z.object({ t: z.number(), sound: z.string(), at: Placement.optional(), gain: z.number().optional() }).strict()

export type ClipKind = 'loop' | 'transition' | 'interaction' | 'story' | 'jumpscare'
export interface ClipGrade {
  /** exposure in EV, e.g. -2.4 */ exposure?: number
  /** 1 = unchanged, 0 = grey */ saturation?: number
  /** per-channel gain [r, g, b], 1 = unchanged */ tint?: [number, number, number]
  /** seconds from / to black at the start / end */ fadeIn?: number; fadeOut?: number
}
export const ClipGrade = z.object({
  exposure: z.number().optional(), saturation: z.number().min(0).optional(),
  tint: z.tuple([z.number(), z.number(), z.number()]).optional(),
  fadeIn: z.number().min(0).optional(), fadeOut: z.number().min(0).optional(),
}).strict()
export interface Clip {
  id: string
  kind: ClipKind
  /** web path under public/, e.g. "assets/video/t_dormdoor_out.mp4" */
  file: string
  duration: number
  /** SHOTLIST ids of the first and last frame (documentation + frame-match checks) */
  from?: string
  to?: string
  /** build-time derivations: this file is produced from another clip, costing no credits */
  derive?: { reverseOf?: string; pingpongOf?: string; retimeOf?: string; speed?: number
    /** identity op: the source of a graded copy */ gradeOf?: string
    /** colour grade + fades, applied after the op (works with every op) */ grade?: ClipGrade
    /** source seconds [start, end], applied before the op */ trim?: [number, number] }
  /** region of the frame the clip covers (masked loops / overlays); default full frame */
  region?: Rect
  cues?: Cue[]
  essential?: boolean
  /** default true: Game adds procedural footsteps; false = the clip's cues carry the steps */
  footsteps?: boolean
  /** seconds: final crossfade from the clip's last frame into the target view (default 0.13) */
  endFade?: number
  /** the footage is already dark (cut from a DRK_ edit): as an overlay on a dark view it replaces the dark layer
   *  as it is, instead of being graded again (the beam still shows the lit still) */
  dark?: boolean
  /** frame 0 is this much tighter than the start still (1.02 = 2 % zoomed in): during the start dissolve the view
   *  pushes in to the clip's framing, so the dissolve does not double-expose (0.95..1.1, default 1) */
  startZoom?: number
  /** seconds: the dissolve from the view into the clip's frame 0 (default 0.15; longer for a clip that starts on
   *  black) */
  startFade?: number
}
export const Clip = z.object({
  id: z.string(), kind: z.enum(['loop', 'transition', 'interaction', 'story', 'jumpscare']), file: z.string(),
  duration: z.number(), from: z.string().optional(), to: z.string().optional(),
  derive: z.object({ reverseOf: z.string().optional(), pingpongOf: z.string().optional(), retimeOf: z.string().optional(), speed: z.number().optional(),
    gradeOf: z.string().optional(), grade: ClipGrade.optional(), trim: z.tuple([z.number().min(0), z.number().min(0)]).optional() }).strict().optional(),
  region: Rect.optional(), cues: z.array(Cue).optional(), essential: z.boolean().optional(),
  footsteps: z.boolean().optional(), endFade: z.number().min(0).optional(),
  dark: z.boolean().optional(), startZoom: z.number().min(0.95).max(1.1).optional(), startFade: z.number().min(0).max(2).optional(),
}).strict()

export interface Sound {
  id: string
  /** one or more files; several = random pick without immediate repeats */
  files: string[]
  bus: Bus
  loop?: boolean
  /** stream through a media element instead of decoding (long beds) */
  stream?: boolean
  gain?: number
  /** mono positional source (default true for sfx/voice, false for beds) */
  positional?: boolean
  essential?: boolean
  /** reverb send 0..1 (0 = dry); default: positional 1, else by bus */ reverb?: number
  /** subtitle shown (when subtitles are on) each time this sound plays, e.g. "〔咔哒〕" */ caption?: string
}
export const Sound = z.object({
  id: z.string(), files: z.array(z.string()).min(1), bus: Bus, loop: z.boolean().optional(),
  stream: z.boolean().optional(), gain: z.number().optional(), positional: z.boolean().optional(), essential: z.boolean().optional(),
  reverb: z.number().min(0).max(1).optional(), caption: z.string().optional(),
}).strict()

export interface VoiceLine {
  id: string
  file: string
  speaker: string
  /** full subtitle text (Simplified Chinese) */
  text: string
  /** optional timed subtitle segments; default = whole text for the clip */
  subs?: { t: number; text: string }[]
  /** "pa" = PA chain from the location's speakers; "inner" = in-head, unpositioned */
  at?: Placement | 'pa' | 'inner'
  fx?: 'none' | 'pa' | 'whisper' | 'phone' | 'muffled' | 'glass' | 'curtain' | 'speaker'
  gain?: number
  duration?: number
  /** reverb send 0..1 (default: positional 1, inner 0) */ reverb?: number
  /** 0..1, overrides the fx default (muffled 0.8, glass 0.62, curtain 0.3) */ occlusion?: number
  /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
  /** subtitle label; '' hides it. Default = speaker */ label?: string
}
export const VoiceLine = z.object({
  id: z.string(), file: z.string(), speaker: z.string(), text: z.string(),
  subs: z.array(z.object({ t: z.number(), text: z.string() }).strict()).optional(),
  at: z.union([Placement, z.literal('pa'), z.literal('inner')]).optional(),
  fx: z.enum(['none', 'pa', 'whisper', 'phone', 'muffled', 'glass', 'curtain', 'speaker']).optional(), gain: z.number().optional(), duration: z.number().optional(),
  reverb: z.number().min(0).max(1).optional(), occlusion: z.number().min(0).max(1).optional(),
  to: Placement.optional(), move: z.number().min(0).optional(), label: z.string().optional(),
}).strict()

// ---------------------------------------------------------------- views and locations
export interface SoundPlacement {
  sound: string
  at?: Placement
  gain?: number
  occlusion?: Occlusion
  when?: Condition
  /** audible only inside this tension range [min, max] (0..1); ambience thins out as tension rises */
  tension?: [number, number]
  /** lock the loop's phase and rate to the player's breath loop */ sync?: 'breath'
}
export const SoundPlacement = z.object({
  sound: z.string(), at: Placement.optional(), gain: z.number().optional(), occlusion: Occlusion.optional(),
  when: Condition.optional(), tension: z.tuple([z.number(), z.number()]).optional(), sync: z.literal('breath').optional(),
}).strict()

export interface OneShotPool {
  id: string
  sounds: string[]
  minGap: number
  maxGap: number
  az: [number, number]
  el?: [number, number]
  dist: [number, number]
  /** don't repeat any of the last N picks */
  noRepeat?: number
  gain?: number
  occlusion?: Occlusion
  when?: Condition
}
export const OneShotPool = z.object({
  id: z.string(), sounds: z.array(z.string()).min(1), minGap: z.number(), maxGap: z.number(),
  az: z.tuple([z.number(), z.number()]), el: z.tuple([z.number(), z.number()]).optional(),
  dist: z.tuple([z.number(), z.number()]), noRepeat: z.number().optional(), gain: z.number().optional(),
  occlusion: Occlusion.optional(), when: Condition.optional(),
}).strict()

export interface Exit {
  id: string
  to: string
  area: Area
  clip?: string
  /** how to present the move when there is no clip (or the clip is missing) */
  style?: 'cut' | 'fade' | 'black' | 'walk'
  when?: Condition
  /** run when tapped while `when` is false (e.g. rattle a locked door) */
  locked?: Action[]
  /** run before the move */
  actions?: Action[]
  arrow?: 'forward' | 'left' | 'right' | 'back' | 'up' | 'down' | 'door'
  /** game minutes this move costs in beats mode (overrides Game.clock) */ minutes?: number
}
export const Exit = z.object({
  id: z.string(), to: z.string(), area: Area, clip: z.string().optional(),
  style: z.enum(['cut', 'fade', 'black', 'walk']).optional(), when: Condition.optional(),
  locked: z.array(Action).optional(), actions: z.array(Action).optional(),
  arrow: z.enum(['forward', 'left', 'right', 'back', 'up', 'down', 'door']).optional(),
  minutes: z.number().min(0).optional(),
}).strict()

export interface Hotspot {
  id: string
  area: Area
  when?: Condition
  /** interaction clip played before the close-up/doc opens */
  clip?: string
  /** close-up view id to move into */
  closeup?: string
  doc?: string
  actions?: Action[]
  /** only interactable inside the flashlight beam */
  needsLight?: boolean
}
export const Hotspot = z.object({
  id: z.string(), area: Area, when: Condition.optional(), clip: z.string().optional(),
  closeup: z.string().optional(), doc: z.string().optional(), actions: z.array(Action).optional(),
  needsLight: z.boolean().optional(),
}).strict()

export interface TextOverlay {
  id: string
  quad: Quad
  text: string
  hand?: string
  color?: string
  /** font size relative to quad height (0..1) */
  size?: number
  when?: Condition
  lightOnly?: boolean
  /** seconds: left-to-right write-on the first time it appears in this view */ reveal?: number
  /** CSS colour painted behind the quad (paper strip, banner cloth) */ bg?: string
  /** emboss/scratch = carved; fog = finger in fog; glow = emissive, ignores darkness */
  effect?: 'emboss' | 'scratch' | 'fog' | 'glow'
}
export const TextOverlay = z.object({
  id: z.string(), quad: Quad, text: z.string(), hand: z.string().optional(), color: z.string().optional(),
  size: z.number().optional(), when: Condition.optional(), lightOnly: z.boolean().optional(),
  reveal: z.number().min(0).optional(), bg: z.string().optional(), effect: z.enum(['emboss', 'scratch', 'fog', 'glow']).optional(),
}).strict()

export interface LoopRef { clip: string; region?: Rect }
export const LoopRef = z.object({ clip: z.string(), region: Rect.optional() }).strict()

export interface DarkSpec {
  /** none = the view is lit (lights on); shader = derive dark layer from the lit still; image = use a dark edit */
  mode: 'none' | 'shader' | 'image'
  image?: string
  ambientMask?: string
  /** overall darkness 0..1 for shader mode (default 0.9) */
  level?: number
  /** 0..1: bright saturated sources keep their colour in the dark grade (also during clips) */ glow?: number
}
export const DarkSpec = z.object({
  mode: z.enum(['none', 'shader', 'image']), image: z.string().optional(), ambientMask: z.string().optional(), level: z.number().optional(),
  glow: z.number().min(0).max(1).optional(),
}).strict()

export interface LightOnly { image: string; when?: Condition }
export const LightOnly = z.object({ image: z.string(), when: Condition.optional() }).strict()

/** Procedural scene layer (no image assets). At most 8 per view state. */
export type LayerKind = 'light' | 'snow' | 'steam' | 'dust' | 'frost'
export interface SceneLayer {
  id: string
  kind: LayerKind
  /** default: full frame */ rect?: Rect
  when?: Condition
  /** seconds to ramp in / out when `when` changes (default 0.4 / 0.4) */ in?: number; out?: number
  /** 0..2, default 1 (light intensity, particle density, frost coverage) */ strength?: number
  /** CSS hex tint */ color?: string
  /** light: additive bloom 0..2 (default 0) */ glow?: number
  /** light only; dead = darkens the area, even under the beam; hum = a healthy fluorescent tube (faint shimmer, a
   *  rare short dip), flicker = a failing one */
  pattern?: 'steady' | 'flicker' | 'pulse' | 'strobe' | 'dead' | 'hum'
  /** Hz for flicker / pulse / strobe / hum */ rate?: number
  /** light: rect or ellipse (default rect) */ shape?: 'rect' | 'ellipse'
  /** light: glide rect → to over dur seconds after activation (beam sweep, flare) */ to?: Rect; dur?: number
  /** snow / steam / dust: horizontal drift −1..1 (snow 0 = straight down) */ wind?: number
  /** frost: where it grows from (default all) */ from?: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'all'
}
export const SceneLayer = z.object({
  id: z.string(), kind: z.enum(['light', 'snow', 'steam', 'dust', 'frost']), rect: Rect.optional(), when: Condition.optional(),
  in: z.number().min(0).optional(), out: z.number().min(0).optional(), strength: z.number().min(0).max(2).optional(),
  color: z.string().optional(), glow: z.number().min(0).max(2).optional(),
  pattern: z.enum(['steady', 'flicker', 'pulse', 'strobe', 'dead', 'hum']).optional(), rate: z.number().positive().optional(),
  shape: z.enum(['rect', 'ellipse']).optional(), to: Rect.optional(), dur: z.number().positive().optional(),
  wind: z.number().min(-1).max(1).optional(), from: z.enum(['top', 'bottom', 'left', 'right', 'center', 'all']).optional(),
}).strict()

export interface Variant {
  id: string
  when: Condition
  still?: string
  depth?: string
  /** null removes the loop for this variant */
  loop?: LoopRef | null
  dark?: DarkSpec
  lightOnly?: LightOnly[]
  /** null removes the base view's overlay clip (like loop: null) */ overlayClip?: LoopRef | null
  hideHotspots?: string[]
  addHotspots?: Hotspot[]
  hideExits?: string[]
  addExits?: Exit[]
  addSounds?: SoundPlacement[]
  addText?: TextOverlay[]
  /** seconds: cross-dissolve when this variant switches on or off; 0 = hard cut (default 0.45) */ fade?: number
  signal?: number
  /** upsert by id over the view's layers */ addLayers?: SceneLayer[]
  addPreload?: string[]
}
export const Variant = z.object({
  id: z.string(), when: Condition, still: z.string().optional(), depth: z.string().optional(),
  loop: LoopRef.nullable().optional(), dark: DarkSpec.optional(), lightOnly: z.array(LightOnly).optional(),
  overlayClip: LoopRef.nullable().optional(), hideHotspots: z.array(z.string()).optional(), addHotspots: z.array(Hotspot).optional(),
  hideExits: z.array(z.string()).optional(), addExits: z.array(Exit).optional(), addSounds: z.array(SoundPlacement).optional(),
  addText: z.array(TextOverlay).optional(),
  fade: z.number().min(0).optional(),
  signal: z.number().int().min(0).max(4).optional(), addLayers: z.array(SceneLayer).optional(), addPreload: z.array(z.string()).optional(),
}).strict()

/** CCTV timestamp override */
export interface FeedStamp {
  /** 'YYYY-MM-DD', the evening the night starts (default strings['cctv.date']) */ date?: string
  /** fixed clock start (DVR replay); default = the live game minute */ minute?: number
  /** second date to alternate with, every altEvery seconds */ alt?: string; altEvery?: number
}
export const FeedStamp = z.object({
  date: z.string().regex(/^\d{4}-\d{1,2}-\d{1,2}$/).optional(), minute: z.number().optional(),
  alt: z.string().regex(/^\d{4}-\d{1,2}-\d{1,2}$/).optional(), altEvery: z.number().positive().optional(),
}).strict()

export interface CctvFeed {
  id: string; name: string; view: string; still?: string; when?: Condition; overlayClip?: LoopRef
  /** 1..4: quadrant in a split4 monitor (first active feed of a channel fills it) */ channel?: number
  stamp?: FeedStamp
  /** dead channel: heavy static, label shows strings['cctv.noSignal'] */ noSignal?: boolean
}
export const CctvFeed = z.object({
  id: z.string(), name: z.string(), view: z.string(), still: z.string().optional(), when: Condition.optional(), overlayClip: LoopRef.optional(),
  channel: z.number().int().min(1).max(4).optional(), stamp: FeedStamp.optional(), noSignal: z.boolean().optional(),
}).strict()

export interface View {
  id: string
  /** dev label; never shown to players */
  label?: string
  kind?: 'scene' | 'closeup' | 'cctv'
  /** camera azimuth in location coordinates */
  yaw?: number
  still: string
  depth?: string
  dark?: DarkSpec
  lightOnly?: LightOnly[]
  loop?: LoopRef
  /** an always-on overlay loop (story motion) */
  overlayClip?: LoopRef
  /** parallax strength multiplier (default 1) */
  parallax?: number
  turns?: { left?: string; right?: string; back?: string }
  exits?: Exit[]
  hotspots?: Hotspot[]
  sounds?: SoundPlacement[]
  text?: TextOverlay[]
  /** ordered: every matching variant applies in order (later overrides earlier) */
  variants?: Variant[]
  /** close-ups: where the back gesture returns (default: the view we came from) */
  back?: string
  /** close-ups: interaction clip to play reversed when backing out */
  backClip?: string
  /** CCTV monitor views */
  feeds?: CctvFeed[]
  /** phone signal bars 0..4 (variant > view > location; unset everywhere = unrestricted) */ signal?: number
  layers?: SceneLayer[]
  /** clip ids, sound/voice ids or image paths to warm while this view is current */ preload?: string[]
  /** cctv views: 'split4' opens on a 4-way overview (default single) */ cctvLayout?: 'single' | 'split4'
}
export const View = z.object({
  id: z.string(), label: z.string().optional(), kind: z.enum(['scene', 'closeup', 'cctv']).optional(), yaw: z.number().optional(),
  still: z.string(), depth: z.string().optional(), dark: DarkSpec.optional(), lightOnly: z.array(LightOnly).optional(),
  loop: LoopRef.optional(), overlayClip: LoopRef.optional(), parallax: z.number().optional(),
  turns: z.object({ left: z.string().optional(), right: z.string().optional(), back: z.string().optional() }).strict().optional(),
  exits: z.array(Exit).optional(), hotspots: z.array(Hotspot).optional(), sounds: z.array(SoundPlacement).optional(),
  text: z.array(TextOverlay).optional(), variants: z.array(Variant).optional(), back: z.string().optional(),
  backClip: z.string().optional(), feeds: z.array(CctvFeed).optional(),
  signal: z.number().int().min(0).max(4).optional(), layers: z.array(SceneLayer).optional(),
  preload: z.array(z.string()).optional(), cctvLayout: z.enum(['single', 'split4']).optional(),
}).strict()

export interface Location {
  id: string
  /** Chinese display name (used on CCTV labels, saves) */
  name: string
  floor: number
  space: SpaceId
  views: View[]
  ambience?: SoundPlacement[]
  oneShots?: OneShotPool[]
  /** PA speaker positions for PA-routed voice/music */
  speakers?: Placement[]
  /** footstep surface for walk foley */
  surface?: 'tile' | 'concrete' | 'wood' | 'metal' | 'snow' | 'lino' | 'dust' | 'wet' | 'stairs'
  signal?: number
}
export const Location = z.object({
  id: z.string(), name: z.string(), floor: z.number(), space: SpaceId, views: z.array(View).min(1),
  ambience: z.array(SoundPlacement).optional(), oneShots: z.array(OneShotPool).optional(),
  speakers: z.array(Placement).optional(),
  surface: z.enum(['tile', 'concrete', 'wood', 'metal', 'snow', 'lino', 'dust', 'wet', 'stairs']).optional(),
  signal: z.number().int().min(0).max(4).optional(),
}).strict()

// ---------------------------------------------------------------- documents, chat, notes
export type DocFx = 'tape' | 'smear' | 'offset' | 'emboss' | 'pencil'
export interface DocBlock {
  id?: string
  text: string
  /** handwriting / typeface id from game.hands */
  hand: string
  size?: number
  color?: string
  rotate?: number
  strike?: boolean
  faded?: boolean
  align?: 'left' | 'center' | 'right'
  indent?: number
  /** the player can pencil-mark this block (rules): 真 / 假 / ? */
  markable?: boolean
  when?: Condition
  lightOnly?: boolean
  /** absolute placement: top-left in page fractions (taken out of the text flow) */ at?: [number, number]
  /** width as a page fraction (with `at`) */ width?: number
  fx?: DocFx[]
}
export const DocBlock = z.object({
  id: z.string().optional(), text: z.string(), hand: z.string(), size: z.number().optional(), color: z.string().optional(),
  rotate: z.number().optional(), strike: z.boolean().optional(), faded: z.boolean().optional(),
  align: z.enum(['left', 'center', 'right']).optional(), indent: z.number().optional(), markable: z.boolean().optional(),
  when: Condition.optional(), lightOnly: z.boolean().optional(),
  at: z.tuple([z.number(), z.number()]).optional(), width: z.number().min(0.05).max(1).optional(),
  fx: z.array(z.enum(['tape', 'smear', 'offset', 'emboss', 'pencil'])).optional(),
}).strict()

export interface Doc {
  id: string
  title: string
  paper: 'laminated' | 'lined' | 'ledger' | 'plain' | 'form' | 'old' | 'photo' | 'card' | 'screen' | 'slip'
  pages: { blocks: DocBlock[]; image?: string }[]
  /** add to the notes app when first read */
  keep?: boolean
  /** Notes section id (Game.noteSections) */ section?: string
  /** this document is a handwriting sample of hand `sample` (笔迹对照) */ sample?: string
}
export const Doc = z.object({
  id: z.string(), title: z.string(),
  paper: z.enum(['laminated', 'lined', 'ledger', 'plain', 'form', 'old', 'photo', 'card', 'screen', 'slip']),
  pages: z.array(z.object({ blocks: z.array(DocBlock), image: z.string().optional() }).strict()).min(1),
  keep: z.boolean().optional(),
  section: z.string().optional(), sample: z.string().optional(),
}).strict()

export interface ChatMemberVariant { when: Condition; name?: string; deleted?: boolean; avatar?: string; card?: string[] }
export const ChatMemberVariant = z.object({ when: Condition, name: z.string().optional(), deleted: z.boolean().optional(), avatar: z.string().optional(), card: z.array(z.string()).optional() }).strict()
export interface ChatMember {
  id: string; name: string; avatar?: string; deleted?: boolean; color?: string
  /** profile card lines */ card?: string[]
  /** this member's messages need ≥ this many bars (message.minSignal overrides) */ minSignal?: number
  /** ordered; every match applies (later wins) */ variants?: ChatMemberVariant[]
}
export const ChatMember = z.object({
  id: z.string(), name: z.string(), avatar: z.string().optional(), deleted: z.boolean().optional(), color: z.string().optional(),
  card: z.array(z.string()).optional(), minSignal: z.number().int().min(0).max(4).optional(), variants: z.array(ChatMemberVariant).optional(),
}).strict()
export interface ChatThreadVariant { when: Condition; name?: string; count?: number }
export const ChatThreadVariant = z.object({ when: Condition, name: z.string().optional(), count: z.number().int().min(0).optional() }).strict()
export interface ChatThread {
  id: string; name: string; members: ChatMember[]; history?: string[]
  /** displayed member count (default: members.length) */ count?: number
  variants?: ChatThreadVariant[]
}
export const ChatThread = z.object({
  id: z.string(), name: z.string(), members: z.array(ChatMember), history: z.array(z.string()).optional(),
  count: z.number().int().min(0).optional(), variants: z.array(ChatThreadVariant).optional(),
}).strict()
export interface ChatReply { label: string; /** message id pushed as the player's reply */ message?: string; actions?: Action[] }
export const ChatReply = z.object({ label: z.string(), message: z.string().optional(), actions: z.array(Action).optional() }).strict()
export interface ChatMessage {
  id: string
  thread: string
  from: string
  text?: string
  image?: string
  /** display time "23:41"; default = current game clock */
  time?: string
  system?: boolean
  recalled?: boolean
  /** reply chips under this message (answered once, remembered in state.replies) */ replies?: ChatReply[]
  /** shown as recalled while this holds (re-evaluated live) */ recalledWhen?: Condition
  /** tapping the message opens this document */ doc?: string
  minSignal?: number
}
export const ChatMessage = z.object({
  id: z.string(), thread: z.string(), from: z.string(), text: z.string().optional(), image: z.string().optional(),
  time: z.string().optional(), system: z.boolean().optional(), recalled: z.boolean().optional(),
  replies: z.array(ChatReply).min(1).optional(), recalledWhen: Condition.optional(), doc: z.string().optional(),
  minSignal: z.number().int().min(0).max(4).optional(),
}).strict()

export interface Note {
  id: string; title: string; text: string
  section?: string
  /** hand id: the note is shown in this handwriting */ hand?: string
}
export const Note = z.object({ id: z.string(), title: z.string(), text: z.string(), section: z.string().optional(), hand: z.string().optional() }).strict()

// ---------------------------------------------------------------- game
export interface Hand { id: string; font: string; label?: string }
export const Hand = z.object({ id: z.string(), font: z.string(), label: z.string().optional() }).strict()

export interface ClockConfig {
  /** minutes per clip transition (default 2) */ exit?: number
  /** minutes per clipless move (default 1) */ pushStep?: number
  /** minutes per close-up or hotspot document (default 0) */ closeup?: number
  /** beats mode: +1 minute per this many real seconds without a minute change (default off) */ idleSec?: number
  /** beats advances stop this many minutes before the next chapter (default 1 = :59; 2 = :58) */ holdBefore?: number
}
export const ClockConfig = z.object({
  exit: z.number().min(0).optional(), pushStep: z.number().min(0).optional(), closeup: z.number().min(0).optional(),
  idleSec: z.number().positive().optional(), holdBefore: z.number().int().min(1).max(10).optional(),
}).strict()

export type EndingLine = string | { text: string; hand?: string; color?: string; /** stroke-by-stroke write-on */ write?: boolean }
export const EndingLine = z.union([z.string(), z.object({ text: z.string(), hand: z.string().optional(), color: z.string().optional(), write: z.boolean().optional() }).strict()])
export interface EndingSpec {
  heading?: string
  lines: EndingLine[]
  /** default true (never for 'loop') */ credits?: boolean
  /** voice line played over the card, voiceAt seconds after it appears */ voice?: string; voiceAt?: number
}
export const EndingSpec = z.object({ heading: z.string().optional(), lines: z.array(EndingLine), credits: z.boolean().optional(), voice: z.string().optional(), voiceAt: z.number().min(0).optional() }).strict()

export interface Game {
  title: string
  subtitle?: string
  start: { view: string; hour: HourId; flags?: Record<string, Primitive>; /** first chapter only: start minute, e.g. -10 = 22:50 */ minute?: number }
  hands: Hand[]
  /** flags that survive the loop ending (meta progress) */
  persistentFlags?: string[]
  /** UI strings (Simplified Chinese) */
  strings: Record<string, string>
  /** named action sequences callable with { do: "run" } */
  sequences?: Record<string, Action[]>
  credits?: string[]
  clock?: ClockConfig
  /** what survives the loop ending besides persistentFlags */ carryOver?: ('notes' | 'marks')[]
  /** cosmetic battery % at the night's start and at 05:30 */ battery?: [number, number]
  /** Notes sections in display order */ noteSections?: { id: string; title: string }[]
  /** keyed "<id>" or "<id>.<variant>" */ endings?: Record<string, EndingSpec>
}
export const Game = z.object({
  title: z.string(), subtitle: z.string().optional(),
  start: z.object({ view: z.string(), hour: HourId, flags: z.record(z.string(), Primitive).optional(), minute: z.number().int().min(-120).optional() }).strict(),
  hands: z.array(Hand), persistentFlags: z.array(z.string()).optional(), strings: z.record(z.string(), z.string()),
  sequences: z.record(z.string(), z.array(Action)).optional(), credits: z.array(z.string()).optional(),
  clock: ClockConfig.optional(), carryOver: z.array(z.enum(['notes', 'marks'])).optional(),
  battery: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]).optional(),
  noteSections: z.array(z.object({ id: z.string(), title: z.string() }).strict()).optional(),
  endings: z.record(z.string(), EndingSpec).optional(),
}).strict()

/** Everything the engine loads, assembled from content/ by the loader. */
export interface ContentBundle {
  game: Game
  locations: Location[]
  clips: Clip[]
  sounds: Sound[]
  voice: VoiceLine[]
  triggers: Trigger[]
  docs: Doc[]
  chat: { threads: ChatThread[]; messages: ChatMessage[] }
  notes: Note[]
}
export const ContentBundle = z.object({
  game: Game, locations: z.array(Location), clips: z.array(Clip), sounds: z.array(Sound), voice: z.array(VoiceLine),
  triggers: z.array(Trigger), docs: z.array(Doc),
  chat: z.object({ threads: z.array(ChatThread), messages: z.array(ChatMessage) }), notes: z.array(Note),
}).strict()
