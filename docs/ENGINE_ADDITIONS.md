# Engine additions for the full content

This plan merges the two gap analyses (story/state/phone/UI and presentation) into one set of decisions. Two agents
implement it in parallel: **WP-CORE** and **WP-PRES**. Content authors use the last section, §8, which also feeds
the authoring guide.

*Sections 1–9 and the implementation notes record the additions phase as it was planned and built. The engine changes
of the polish rounds (new `Clip` fields, the `hum` light pattern, new dissolve rules) are summarised in the last
section, "Polish-round engine changes". Where the excerpts below differ from `src/content/schema.ts`, the schema and
docs/CONTENT_GUIDE.md describe the engine as it now is.*

**Rules (from the lead):**
- Additive changes only: new optional fields, new enum or union members, new optional methods or parameters, and
  new trigger events.
- Never rename or remove anything.
- `content/` (the sample) must stay valid and behave as it does today, except where a bug fix changes it, as noted.
- Variant patches are composited into full-frame stills at asset time. The engine gets no patch or decal support.
  Graded dark reuses of clips are built as derived clips.

**Units (binding):**
- Everything in content JSON is in **seconds**: `dur`, `sec`, `timeout`, `every`, `fade`, `in`, `out`, `move`,
  `fadeIn`, `idleSec`, `voiceAt`, `reveal`, `endFade`, `grade.fadeIn/fadeOut` and `trim`.
- Engine-internal renderer APIs take **milliseconds**: `Renderer.effect` `opts.dur`, `showView` `opts.fadeMs` and
  `turn` `durationMs`.
- Game minutes count from 23:00. 22:50 is −10, and the floor is −120. DESIGN's `clock_min` counts from 22:50, so the
  engine minute is DESIGN's value minus 10.
- Tension runs 0..1. DESIGN's 0–10 scale is divided by 10.

---

## 1. Decisions

Legend:
- **A** = accept as specified here (often simplified from the analyst's version).
- **C** = content-only: already supported, or a clean content pattern.
- **R** = rejected or deferred, with the workaround given in §7.
- **P1** = blocks story content. **P2** = should. **P3** = nice (has a workaround).

| # | Gap (merged) | Decision | Item | Prio |
|---|---|---|---|---|
| 1 | Prologue from 22:50 (negative minutes) | A: `Game.start.minute`; `MIN_MINUTE = -120` | C1 | P1 |
| 2 | Beats advances: +2 per transition, +1 per close-up or push-step, +1 per 45 s idle; random 1–2 is non-deterministic | A: `Game.clock`, `Exit.minutes`, `time.cap`; deterministic defaults | C2 | P1 |
| 3 | Hold points (:58, 23:28, 01:09) | A: `hold` action + `state.hold`; `clock.holdBefore` | C3 | P1 |
| 4 | Condition on the current view or location | A: `{ at }` condition | C4 | P1 |
| 5 | Real-time timers (`hour_t`, `stuck_t`) and edge-triggered conditions | A: `timer` action, `{ timer }` condition, `'condition'` trigger event | C5 | P1 |
| 6 | Hour gates, floors and the 14-minute soft cap | C (on top of #5) | §8.2 | – |
| 7 | Nudge tiers 240/480/720 s | C (on top of #5); `Game.progressFlags` rejected | §8.2 | – |
| 8 | Hour-change ritual and hour card | A: `card` action + `UI.card` | C8, P8 | P1 |
| 9 | "The night ate an hour" (03:3x → 04:44) | C; guard minute triggers with `hour` | §8.2 | – |
| 10 | Real time from 04:44, 05:25 cut-off, 05:30 | C | §8.2 | – |
| 11 | On-screen clock from 04:44 | A: `UI.setHudClock`, derived from `clockMode` | C9, P8 | P1 |
| 12 | Real-time clock pauses only in Settings | A: bus `ui:pause`; Game pause reasons | C9, P8 | P2 |
| 13 | State model §5 (enums, ints, sets, tension) | C | §8.10 | – |
| 14 | Erasure counter and world feedback | C | §8.10 | – |
| 15 | Persistent flags across loops | C | §8.5 | – |
| 16 | Loop carries Notes, pencil marks and memory | A: `Game.carryOver`, `state.memory`, `{ remembered }` | C10 | P1 |
| 17 | Read documents open as 记得 | C (on top of #16) | §8.5 | – |
| 18 | "躺下，等到下一个整点" skip | C | §8.5 | – |
| 19 | Loop-only changes (pencil lines, net, echoes) | C | §8.5 | – |
| 20 | Timed 答到 / 不出声 book calls, cut mid-word | C (`stopSound` on a voice id works) | §8.3 | – |
| 21 | Waiting choice that repeats V09 every 8 s | A: `choice.reprompt` | C7 | P1 |
| 22 | Chat reply chips in the thread | A: `ChatMessage.replies`, bus `ui:chatReply` | C12, P9 | P2 |
| 23 | In-world chips (嗯，三〇二的 …) | C | §8.3 | – |
| 24 | Trace for 照着写 | C | §8.3 | – |
| 25 | Writing from memory: the ink fades | A: `trace.fade` | C18, P11 | P3 |
| 26 | Group and private threads | C | §8.6 | – |
| 27 | Deleted account (avatar, 1999 stamps, the 到 burst) | C (`chat.deleted: ''`) | §8.6 | – |
| 28 | Member count 48→49→48, 周□, profile card | A (simplified): thread and member `variants`, `count`, `card`; `PhoneApi.updateThreads` | C12, P9 | P2 |
| 29 | Recalling delivered messages at erasure 2 | A: `ChatMessage.recalledWhen` | C12 | P2 |
| 30 | Forum screenshot opens a document; stale Notes rereads | A: `ChatMessage.doc`; bus `ui:doc` routes every reread through `Game.openDoc` | C12, P9 | P1 (bug) |
| 31 | Signal bars, gated and queued messages, forced pushes | A (simplified): `signal` on Location/View/Variant, `minSignal`, `chat.force`, `{ signal }` condition, `state.chatQueue` | C11, P9 | P1 |
| 32 | Lock-screen date changes at midnight | A: string `phone.date.next` | P9 | P2 |
| 33 | Battery 64 % → 41 % | A: `Game.battery` | C18 | P3 |
| 34 | Flashlight with no battery; flicker only in JS3 | C | – | – |
| 35 | 相册 auto-photos | C: a Notes section `album` + `notify` | §8.6 | – |
| 36 | Notes sections, 周宁's hand | A: `Note.section/hand`, `Doc.section`, `Game.noteSections` | C13, P9 | P2 |
| 37 | 守则 photo-diff toggle | R: two documents | §7 | – |
| 38 | Ringing phone with a caller name | A: `phone.caller` | C18, P9 | P3 |
| 39 | 守则 sheet: five hands, lines by hour, marks | C | §8.7 | – |
| 40 | Positioned blocks, tape, smear, offset, the diagonal stamp | A: `DocBlock.at/width/fx` | P10 | P2 |
| 41 | 笔迹对照 (compare a rule line with a sample) | A (simplified): `Doc.sample`, `'compare'` event, `state.compares` | C13, P10 | P2 |
| 42 | Ledger columns, red notebook, 学籍卡 | C; long documents need lazy page mounting (bug) | P10 | P1 (perf) |
| 43 | Speaker labels only on real roll calls | A: `VoiceLine.label` | C15 | P2 |
| 44 | Audio-cue tags 〔咔哒〕; `subtitle()` ignores the subtitle setting | Fix the bug; A: `Sound.caption` | C15 | P1 / P3 |
| 45 | Endings 1, 2a, 2b, 3: written text, whisper over the card | A: `Game.endings`, `ending.variant`, voice after `stopAll` | C14, P11 | P1 |
| 46 | Ending evaluation and staging | C | §8.8 | – |
| 47 | Autosave points | C | – | – |
| 48 | Dev mode: negative minutes, presets, new state visible | A | C20, P12 | P2 |
| 49 | Same-view self-exits re-resolve too early; dwell does not re-arm | A: defer refresh during exit actions; `setView` revisit. `Variant.turns` rejected (use per-floor views) | C16 | P1 (bug) |
| 50 | Serialized trigger queue vs overlapping timed beats | A: `Trigger.background` + `cancel` action (one concurrency primitive) | C6 | P1 |
| 51 | 23:30 check and lying in bed | C | §8.3 | – |
| 52 | Bed-6 states, slipper rows (composites) | C (ordered variants, full-frame composites) | §8.9 | – |
| 53 | Door card fades and □□ | C (`addText` upsert, rgba colour) | §8.9 | – |
| 54 | Per-variant cross-dissolve time or hard cut | A: `Variant.fade` (s), `showView` `opts.fadeMs` | C16, P1 | P1 |
| 55 | Floor numbers on shared stair stills; compressed descents | C (per-floor view entries, retimed clips) | §8.9 | – |
| 56 | Banners, notice boards | C (engine text) + `TextOverlay.bg` | P3 | P2 |
| 57 | Mirror fog word written as you leave | C + `TextOverlay.reveal` | P3 | P2 |
| 58 | Text effects: emboss, scratch, fog, emissive | A: `TextOverlay.effect` | P3 | P2 |
| 59 | Exit-sign lit/flicker/dead, tube flicker, coloured glows, moving beam, flare, strobe | A: `SceneLayer` kind `light` | P2 | P1 |
| 60 | Snow (wind before 01:00, straight after) | A: `SceneLayer` kind `snow` | P2 | P1 |
| 61 | Steam, dust motes, frost creep and glass frost | A: `SceneLayer` kinds `steam`, `dust`, `frost` | P2 | P2 |
| 62 | Breath fog puffs | C: a periodic background condition trigger + `effect breath`. The `breath` layer kind is rejected | §8.9 | – |
| 63 | Decals (palm prints, snow footprints, frost hand, TX_CURTAIN) | R per the lead's rule: composites + `Variant.fade`; TX_CURTAIN through the crop tool | §7 | – |
| 64 | Ambient glow lost during dark transition clips | A: `DarkSpec.glow` | P4 | P2 |
| 65 | Masked loops, overlays, interaction clips | C. A: `Variant.overlayClip: null` removes a base overlay | C16 | P3 |
| 66 | Graded dark reuse of clips, trimmed laps | A: `derive.gradeOf/grade/trim` | C22 | P1 |
| 67 | Darkness handoff (final crossfade length) | A: `Clip.endFade` | C18, P6 | P3 |
| 68 | Story turns with a clip; loop laps | C (`addExits` over turn zones; self-exit fix) | §8.9 | – |
| 69 | Preloading story media (scares, feed stills) | A: `View.preload`, `Variant.addPreload`, trigger-media scan, feed stills. The `preload` action is rejected | C17 | P1 |
| 70 | Events timed inside a clip | R: `Clip.timeline` | §7 | – |
| 71 | Double footsteps; surfaces dust, wet, stairs | A: `Clip.footsteps`, surface enum | C18 | P2 |
| 72 | MV_CLOTH_TURN on turns | A: optional content sound `turn` | C15 | P3 |
| 73 | Push-step zoom origin | A: `Renderer.move` `opts.focus` | C18, P6 | P3 |
| 74 | Crop close-ups (`assets:crops` documented but missing) | A: `scripts/build-crops.ts` + `assets/crops.json`. Runtime `crop`/`cropOf` rejected | C23 | P1 |
| 75 | Jump scares, effects (the duration-unit bug) | Fix the bug in core | C15 | P1 (bug) |
| 76 | Localized shake | R | §7 | – |
| 77 | CCTV 4-way split with channel names | A: `View.cctvLayout`, `CctvFeed.channel`, `Renderer.cctvSplit`; graceful fallback | C19, P5 | P3 |
| 78 | Per-feed stills and variants | C; feed stills built at 1024×768 | C23 | P2 |
| 79 | CCTV timestamp 1999/2019 flips; DVR 回放 | A: `CctvFeed.stamp` | C19, P5 | P1 |
| 80 | Channel 4 无信号 | A: `CctvFeed.noSignal` | C19, P5 | P3 |
| 81 | 1999 re-enactment on 通道1; `playClip` in CCTV is broken | C (feed overlay + background trigger); fix the bug | P5 | P2 |
| 82 | Dry, echo-less 1999 sounds; close unfiltered voices | A: `reverb` on Sound, VoiceLine and the `sound` action. The `with` companion sound is rejected | P7 | P1 |
| 83 | Voices through glass, a curtain, a speaker | A: `VoiceLine.occlusion`, fx `glass`/`curtain`/`speaker` | P7 | P2 |
| 84 | Moving sources (knocks, overhead steps, the swell) | A: `sound.to/move/fadeIn`, `VoiceLine.to/move`. Pool `sweep` rejected | P7 | P2 |
| 85 | The sixth breath syncing with the player's | A: `SoundPlacement.sync: 'breath'` | P7 | P2 |
| 86 | Tense-breath file, drone samples | A: optional `player_breath_tense` (P3). Drone samples rejected | P7 | P3 |
| 87 | Space variants (hall = stairwell at 70 %, …) | R: `Location.reverb` | §7 | – |
| 88 | Texture and video budgets | C (rules in §8.11) + feed target size | C23 | – |

---

## 2. Additions to `src/content/schema.ts` (WP-CORE, landed first)

Insert each item at the place shown. Every zod object keeps `.strict()`. The TS interface and the zod schema must
match field for field.

### 2.1 Header comment
Append to the file header:
> Negative minutes are before 23:00 (the prologue starts at −10 = 22:50; floor −120). Durations in content are seconds
> everywhere.

### 2.2 Conditions
```ts
// TS union: append
  | { at: string }                                   // current view id OR current location id
  | { timer: string; gte?: number; lt?: number }     // real-time timer (seconds); a missing timer is false
  | { remembered: string }                           // id in state.memory (seen/kept on an earlier loop night)
  | { signal: { gte?: number; lt?: number } }        // current phone signal bars (unrestricted = 4)
// zod: append inside z.union([...])
    z.object({ at: z.string() }).strict(),
    z.object({ timer: z.string(), gte: z.number().optional(), lt: z.number().optional() }).strict(),
    z.object({ remembered: z.string() }).strict(),
    z.object({ signal: z.object({ gte: z.number().optional(), lt: z.number().optional() }).strict() }).strict(),
```

### 2.3 Actions
Changed members (new optional fields only):
```ts
  | { do: 'sound'; sound: string; at?: Placement; gain?: number; occlusion?: number; pa?: boolean
      /** reverb send 0..1 (0 = dry); overrides Sound.reverb */ reverb?: number
      /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
      /** seconds of fade-in */ fadeIn?: number }
  | { do: 'chat'; message: string; /** deliver now regardless of signal */ force?: boolean }
  | { do: 'time'; minute?: number; add?: number; /** a beats advance: respects the chapter cap and state.hold */ cap?: boolean }
  | { do: 'choice'; prompt?: string; options: { label: string; actions: Action[] }[]; timeout?: number; onTimeout?: Action[]
      /** while the choice is open, run `actions` every `every` seconds (concurrently) */
      reprompt?: { every: number; actions: Action[] } }
  | { do: 'trace'; text: string; prompt?: string; actions: Action[]; /** the ink blurs away after the last stroke */ fade?: boolean }
  | { do: 'phone'; open?: boolean; app?: 'home' | 'chat' | 'notes'; ring?: boolean; /** open this chat thread */ thread?: string; /** incoming-call name */ caller?: string }
  | { do: 'ending'; id: 'counted' | 'erased' | 'loop'; /** looks up Game.endings["<id>.<variant>"] */ variant?: string }
```
New members:
```ts
  | { do: 'hold'; /** cap beats advances at this minute; omit to release */ minute?: number }
  | { do: 'timer'; id: string; /** (re)start at this many seconds (default 0) */ set?: number; /** delete it */ stop?: boolean }
  | { do: 'card'; text: string; sub?: string; hand?: string; /** total seconds (default 3.5) */ dur?: number }   // blocking
  | { do: 'cancel'; /** id of a running background trigger */ trigger: string }
```
zod (edit the matching entries and append the new ones):
```ts
    z.object({ do: z.literal('sound'), sound: z.string(), at: Placement.optional(), gain: z.number().optional(), occlusion: z.number().optional(), pa: z.boolean().optional(),
      reverb: z.number().min(0).max(1).optional(), to: Placement.optional(), move: z.number().min(0).optional(), fadeIn: z.number().min(0).optional() }).strict(),
    z.object({ do: z.literal('chat'), message: z.string(), force: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('time'), minute: z.number().optional(), add: z.number().optional(), cap: z.boolean().optional() }).strict(),
    // choice: add inside its object
      reprompt: z.object({ every: z.number().positive(), actions: z.array(Action) }).strict().optional(),
    // trace: add   fade: z.boolean().optional()
    // phone: add   thread: z.string().optional(), caller: z.string().optional()
    // ending: add  variant: z.string().optional()
    z.object({ do: z.literal('hold'), minute: z.number().int().optional() }).strict(),
    z.object({ do: z.literal('timer'), id: z.string(), set: z.number().min(0).optional(), stop: z.boolean().optional() }).strict(),
    z.object({ do: z.literal('card'), text: z.string(), sub: z.string().optional(), hand: z.string().optional(), dur: z.number().positive().optional() }).strict(),
    z.object({ do: z.literal('cancel'), trigger: z.string() }).strict(),
```

### 2.4 Triggers
```ts
export type TriggerEvent = /* existing */ | 'condition' | 'compare'
// zod enum: append 'condition', 'compare'
export interface Trigger {
  // …existing…
  /** default true: fires at most once per night (every new night, including the loop ending, clears state.fired) */
  once?: boolean
  /** run outside the serialized queue, concurrently with everything else (see C6) */
  background?: boolean
}
// zod: background: z.boolean().optional()
```
Also fix the `once` comment: it currently says "unless `persist`", but there is no such field.

### 2.5 Clips
```ts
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
// Clip: TS
  derive?: { reverseOf?: string; pingpongOf?: string; retimeOf?: string; speed?: number
    /** identity op: the source of a graded copy */ gradeOf?: string
    /** colour grade + fades, applied after the op (works with every op) */ grade?: ClipGrade
    /** source seconds [start, end], applied before the op */ trim?: [number, number] }
  /** default true: Game adds procedural footsteps; false = the clip's cues carry the steps */
  footsteps?: boolean
  /** seconds: final crossfade from the clip's last frame into the target view (default 0.13) */
  endFade?: number
// zod: in the derive object add
  gradeOf: z.string().optional(), grade: ClipGrade.optional(), trim: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
// on Clip add
  footsteps: z.boolean().optional(), endFade: z.number().min(0).optional(),
```

### 2.6 Sounds and voice
```ts
// Sound
  /** reverb send 0..1 (0 = dry); default: positional 1, else by bus */ reverb?: number
  /** subtitle shown (when subtitles are on) each time this sound plays, e.g. "〔咔哒〕" */ caption?: string
// zod: reverb: z.number().min(0).max(1).optional(), caption: z.string().optional()

// VoiceLine
  fx?: 'none' | 'pa' | 'whisper' | 'phone' | 'muffled' | 'glass' | 'curtain' | 'speaker'
  /** reverb send 0..1 (default: positional 1, inner 0) */ reverb?: number
  /** 0..1, overrides the fx default (muffled 0.8, glass 0.62, curtain 0.3) */ occlusion?: number
  /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
  /** subtitle label; '' hides it. Default = speaker */ label?: string
// zod: fx: z.enum(['none', 'pa', 'whisper', 'phone', 'muffled', 'glass', 'curtain', 'speaker']).optional(),
//      reverb: z.number().min(0).max(1).optional(), occlusion: z.number().min(0).max(1).optional(),
//      to: Placement.optional(), move: z.number().min(0).optional(), label: z.string().optional()

// SoundPlacement
  /** lock the loop's phase and rate to the player's breath loop */ sync?: 'breath'
// zod: sync: z.literal('breath').optional()
```

### 2.7 Views, locations and variants
```ts
// Exit
  /** game minutes this move costs in beats mode (overrides Game.clock) */ minutes?: number
// zod: minutes: z.number().min(0).optional()

// TextOverlay
  /** seconds: left-to-right write-on the first time it appears in this view */ reveal?: number
  /** CSS colour painted behind the quad (paper strip, banner cloth) */ bg?: string
  /** emboss/scratch = carved; fog = finger in fog; glow = emissive, ignores darkness */
  effect?: 'emboss' | 'scratch' | 'fog' | 'glow'
// zod: reveal: z.number().min(0).optional(), bg: z.string().optional(), effect: z.enum(['emboss', 'scratch', 'fog', 'glow']).optional()

// DarkSpec
  /** 0..1: bright saturated sources keep their colour in the dark grade (also during clips) */ glow?: number
// zod: glow: z.number().min(0).max(1).optional()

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
  /** light only; dead = darkens the area, even under the beam */
  pattern?: 'steady' | 'flicker' | 'pulse' | 'strobe' | 'dead'
  /** Hz for flicker / pulse / strobe */ rate?: number
  /** light: rect or ellipse (default rect) */ shape?: 'rect' | 'ellipse'
  /** light: glide rect → to over dur seconds after activation (beam sweep, flare) */ to?: Rect; dur?: number
  /** snow / steam / dust: horizontal drift −1..1 (snow 0 = straight down) */ wind?: number
  /** frost: where it grows from (default all) */ from?: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'all'
}
export const SceneLayer = z.object({
  id: z.string(), kind: z.enum(['light', 'snow', 'steam', 'dust', 'frost']), rect: Rect.optional(), when: Condition.optional(),
  in: z.number().min(0).optional(), out: z.number().min(0).optional(), strength: z.number().min(0).max(2).optional(),
  color: z.string().optional(), glow: z.number().min(0).max(2).optional(),
  pattern: z.enum(['steady', 'flicker', 'pulse', 'strobe', 'dead']).optional(), rate: z.number().positive().optional(),
  shape: z.enum(['rect', 'ellipse']).optional(), to: Rect.optional(), dur: z.number().positive().optional(),
  wind: z.number().min(-1).max(1).optional(), from: z.enum(['top', 'bottom', 'left', 'right', 'center', 'all']).optional(),
}).strict()

// Variant
  /** null removes the base view's overlay clip (like loop: null) */ overlayClip?: LoopRef | null
  /** seconds: cross-dissolve when this variant switches on or off; 0 = hard cut (default 0.45) */ fade?: number
  signal?: number
  /** upsert by id over the view's layers */ addLayers?: SceneLayer[]
  addPreload?: string[]
// zod: overlayClip: LoopRef.nullable().optional(), fade: z.number().min(0).optional(),
//      signal: z.number().int().min(0).max(4).optional(), addLayers: z.array(SceneLayer).optional(), addPreload: z.array(z.string()).optional()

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
// CctvFeed
  /** 1..4: quadrant in a split4 monitor (first active feed of a channel fills it) */ channel?: number
  stamp?: FeedStamp
  /** dead channel: heavy static, label shows strings['cctv.noSignal'] */ noSignal?: boolean
// zod: channel: z.number().int().min(1).max(4).optional(), stamp: FeedStamp.optional(), noSignal: z.boolean().optional()

// View
  /** phone signal bars 0..4 (variant > view > location; unset everywhere = unrestricted) */ signal?: number
  layers?: SceneLayer[]
  /** clip ids, sound/voice ids or image paths to warm while this view is current */ preload?: string[]
  /** cctv views: 'split4' opens on a 4-way overview (default single) */ cctvLayout?: 'single' | 'split4'
// zod: signal: z.number().int().min(0).max(4).optional(), layers: z.array(SceneLayer).optional(),
//      preload: z.array(z.string()).optional(), cctvLayout: z.enum(['single', 'split4']).optional()

// Location
  signal?: number
  surface?: 'tile' | 'concrete' | 'wood' | 'metal' | 'snow' | 'lino' | 'dust' | 'wet' | 'stairs'
// zod: signal: z.number().int().min(0).max(4).optional(),
//      surface: z.enum(['tile', 'concrete', 'wood', 'metal', 'snow', 'lino', 'dust', 'wet', 'stairs']).optional()
```

### 2.8 Documents, chat and notes
```ts
export type DocFx = 'tape' | 'smear' | 'offset' | 'emboss' | 'pencil'
// DocBlock
  /** absolute placement: top-left in page fractions (taken out of the text flow) */ at?: [number, number]
  /** width as a page fraction (with `at`) */ width?: number
  fx?: DocFx[]
// zod: at: z.tuple([z.number(), z.number()]).optional(), width: z.number().min(0.05).max(1).optional(),
//      fx: z.array(z.enum(['tape', 'smear', 'offset', 'emboss', 'pencil'])).optional()

// Doc
  /** Notes section id (Game.noteSections) */ section?: string
  /** this document is a handwriting sample of hand `sample` (笔迹对照) */ sample?: string
// zod: section: z.string().optional(), sample: z.string().optional()

export interface ChatMemberVariant { when: Condition; name?: string; deleted?: boolean; avatar?: string; card?: string[] }
export const ChatMemberVariant = z.object({ when: Condition, name: z.string().optional(), deleted: z.boolean().optional(), avatar: z.string().optional(), card: z.array(z.string()).optional() }).strict()
// ChatMember
  /** profile card lines */ card?: string[]
  /** this member's messages need ≥ this many bars (message.minSignal overrides) */ minSignal?: number
  /** ordered; every match applies (later wins) */ variants?: ChatMemberVariant[]
// zod: card: z.array(z.string()).optional(), minSignal: z.number().int().min(0).max(4).optional(), variants: z.array(ChatMemberVariant).optional()

export interface ChatThreadVariant { when: Condition; name?: string; count?: number }
export const ChatThreadVariant = z.object({ when: Condition, name: z.string().optional(), count: z.number().int().min(0).optional() }).strict()
// ChatThread
  /** displayed member count (default: members.length) */ count?: number
  variants?: ChatThreadVariant[]
// zod: count: z.number().int().min(0).optional(), variants: z.array(ChatThreadVariant).optional()

export interface ChatReply { label: string; /** message id pushed as the player's reply */ message?: string; actions?: Action[] }
export const ChatReply = z.object({ label: z.string(), message: z.string().optional(), actions: z.array(Action).optional() }).strict()
// ChatMessage
  /** reply chips under this message (answered once, remembered in state.replies) */ replies?: ChatReply[]
  /** shown as recalled while this holds (re-evaluated live) */ recalledWhen?: Condition
  /** tapping the message opens this document */ doc?: string
  minSignal?: number
// zod: replies: z.array(ChatReply).min(1).optional(), recalledWhen: Condition.optional(), doc: z.string().optional(),
//      minSignal: z.number().int().min(0).max(4).optional()

// Note
  section?: string
  /** hand id: the note is shown in this handwriting */ hand?: string
// zod: section: z.string().optional(), hand: z.string().optional()
```

### 2.9 Game
```ts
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

// Game
  start: { view: string; hour: HourId; flags?: Record<string, Primitive>; /** first chapter only: start minute, e.g. -10 = 22:50 */ minute?: number }
  clock?: ClockConfig
  /** what survives the loop ending besides persistentFlags */ carryOver?: ('notes' | 'marks')[]
  /** cosmetic battery % at the night's start and at 05:30 */ battery?: [number, number]
  /** Notes sections in display order */ noteSections?: { id: string; title: string }[]
  /** keyed "<id>" or "<id>.<variant>" */ endings?: Record<string, EndingSpec>
// zod: start: add minute: z.number().int().min(-120).optional()
//      clock: ClockConfig.optional(), carryOver: z.array(z.enum(['notes', 'marks'])).optional(),
//      battery: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]).optional(),
//      noteSections: z.array(z.object({ id: z.string(), title: z.string() }).strict()).optional(),
//      endings: z.record(z.string(), EndingSpec).optional()
```

---

## 3. Additions to `src/core/contracts.ts` (WP-CORE, landed first)

These signatures are final, and WP-PRES codes against them. If the WP-CORE commit is not there yet, WP-PRES may paste
the identical text into its working tree. It must never write a different version.

```ts
import type { /* existing */, SceneLayer } from '../content/schema'

// ---- shared runtime types
export type ResolvedLayer = SceneLayer & { active: boolean }

export interface ResolvedView {
  // …existing…
  /** phone signal bars here (variant > view > location); undefined = unrestricted */
  signal?: number
  /** view layers + applied variants' addLayers (upsert by id), each with active = its `when` holds now.
   *  A layer missing from a later list fades out with its last known `out`. */
  layers?: ResolvedLayer[]
  /** View.preload + applied Variant.addPreload */
  preload?: string[]
}

export interface ResolvedClipRef {
  // …existing…
  /** seconds: final crossfade into the target view (default 0.13) */
  endFade?: number
}

export interface GameState {
  // …existing…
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
}

// ---- bus
export interface BusEvents {
  // …existing…
  /** the settings panel opened / closed during play (not on the title screen) */
  'ui:pause': { paused: boolean }
  /** open a document by id (Notes reread, a chat message with `doc`) */
  'ui:doc': { doc: string }
  /** the player tapped reply chip `index` under chat message `message` */
  'ui:chatReply': { message: string; index: number }
  'game:ending': { id: 'counted' | 'erased' | 'loop'; variant?: string }   // variant added
}

// ---- renderer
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

export interface Renderer {
  // …existing…
  /** opts.fadeMs: cross-dissolve length for style 'fade' (default 450). A view whose picture is unchanged but
   *  whose text or layers changed updates in place (no dissolve). */
  showView(view: ResolvedView, style?: 'cut' | 'fade' | 'black', opts?: { fadeMs?: number }): Promise<void>
  /** opts.focus: frame point the 'walk' zoom heads for (default centre) */
  move(to: ResolvedView, style: 'cut' | 'fade' | 'black' | 'walk', opts?: { focus?: [number, number] }): Promise<void>
  /** opts.dur is in MILLISECONDS (Game converts content seconds) */
  effect(kind: EffectKind, opts?: { dur?: number; strength?: number }): Promise<void>
  /** `split` (index = channel − 1, null = black quadrant) draws a 4-way monitor; a renderer without split support
   *  ignores it and draws the top-level feed */
  setCctv(feed: (CctvFeedView & { split?: (CctvFeedView | null)[] }) | null): Promise<void>
  /** true when setCctv draws `split`. Game uses split mode only then. */
  readonly cctvSplit?: boolean
}

// ---- audio
export interface SoundOpts {
  /** reverb send 0..1 (0 = dry); overrides Sound.reverb */ reverb?: number
  /** glide from `at` to `to` over `move` seconds */ to?: Placement; move?: number
  /** seconds */ fadeIn?: number
}
export interface AudioEngine {
  // …existing…
  play(soundId: string, opts?: { at?: Placement; gain?: number; occlusion?: number; pa?: boolean; loop?: boolean; delay?: number } & SoundOpts): SoundHandle | null
  /** sound ids AND voice line ids */
  preload(soundIds: string[]): Promise<void>
}

// ---- UI
export interface NotesMeta {
  /** section order and titles (Game.noteSections); notes without a known section go last */
  sections?: { id: string; title: string }[]
  /** hand id → font family (Note.hand) */
  fonts?: Record<string, string>
}
export interface PhoneApi {
  // …existing…
  open(app?: 'home' | 'chat' | 'notes', thread?: string): void
  setNotes(notes: Note[], meta?: NotesMeta): void
  ring(on: boolean, caller?: string): void
  /** replace thread + member metadata (names, counts, avatars, cards) and keep messages and unread counts */
  updateThreads?(threads: ChatThread[]): void
}

export interface CompareSample { id: string; title: string; hand: string }
export interface DocContext {
  // …existing…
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
  // …existing…
  trace(text: string, prompt?: string, opts?: { fade?: boolean }): Promise<void>
  showEnding(id: 'counted' | 'erased' | 'loop', lines: string[], credits?: string[], opts?: EndingOpts): Promise<void>
  /** full-screen hour card; resolves when it has faded out (blocks input while shown) */
  card?(text: string, opts?: { sub?: string; font?: string; dur?: number }): Promise<void>
  /** small on-screen clock (reads the phone clock) */
  setHudClock?(on: boolean): void
}

// ---- story host
export interface ActionHost {
  // …existing…
  sound(soundId: string, at?: Placement, gain?: number, occlusion?: number, pa?: boolean, opts?: SoundOpts): void
  chat(messageId: string, force?: boolean): void
  trace(text: string, prompt?: string, opts?: { fade?: boolean }): Promise<void>
  phone(open?: boolean, app?: 'home' | 'chat' | 'notes', ring?: boolean, opts?: { thread?: string; caller?: string }): void
  ending(id: 'counted' | 'erased' | 'loop', variant?: string): Promise<void>
  card?(text: string, opts?: { sub?: string; hand?: string; dur?: number }): Promise<void>
}
```
`StoryEngine` is unchanged. Core-internal additions go into `StoryRuntime` (story.ts) and `DevHooks` (devhooks.ts),
listed under C3, C5, C11, C16 and C20.

---

## 4. WP-CORE

**Owns:**
- `src/core/**`, including contracts.ts and devhooks.ts
- `src/content/schema.ts`
- `scripts/**` and `package.json` scripts
- `tests/core/**`, `tests/tools/**`, `tests/e2e/**` and `tests/playthroughs/**`
- `docs/ARCHITECTURE.md` and `scripts/README.md`
- its report, `docs/reports/engine-additions-core.md`

**Order:** C0 first, as one commit. Then P1 items in the order listed, then P2, then P3.

### C0. Land the schema and contracts (P1)
- Apply §2 and §3 verbatim.
- Update `tests/core/stubs.ts` and the runner's fake host so they type-check (no-op implementations of the new optional
  host methods).
- **Done when:** `npm run typecheck`, `npm test` and `npm run check:content` pass on the sample.
- **Tests:** a zod round-trip test with one example of every new field (tests/core/schema.test.ts). The sample content
  validates unchanged.

### C1. Prologue: negative minutes (P1)
- `src/core/clock.ts`:
  - `export const MIN_MINUTE = -120`.
  - `formatClock`: `total = (((23*60 + Math.floor(m)) % 1440) + 1440) % 1440`, with no `max(0)`.
  - `cctvStamp`: drop `max(0)`.
- `state.ts freshState`: `minute = typeof game.start.minute === 'number' ? clamp(round(m), startHour === HOURS[0] ? MIN_MINUTE : HOUR_MINUTE[startHour], nextChapterMinute(startHour) - 1) : HOUR_MINUTE[startHour]`.
- Clamp the minute to `MIN_MINUTE` instead of 0 in two places:
  - `normalizeState`;
  - `story.ts setMinute`.
- **Tests (helpers or state):**
  - `formatClock(-10) === '22:50'`;
  - `cctvStamp(-10, 0, '2019-01-20') === '2019-01-20 22:50:00'`;
  - `start.minute -10` gives minute −10 and hour 23:00;
  - normalize keeps −10 and clamps −500 to −120;
  - the sample starts at 0.
- **Tests (story):** a trigger with `after: -2` fires when the clock goes from −10 to −1.

### C2. Beats clock (P1, also fixes the random advance)
- **`Game.takeExit`:**
  - after a successful arrive in beats mode: `add = exit.minutes ?? (clip ? cfg.exit ?? 2 : cfg.pushStep ?? 1)`, then
    `story.advance(add, { cap: true })`;
  - `cfg = game.clock ?? {}`;
  - deterministic: no `Math.random`.
- **`Game.useHotspot`:** after a close-up arrive, or after a hotspot `doc` closes, call
  `story.advance(cfg.closeup ?? 0, { cap: true })` (beats mode only). Turns and back-outs add nothing.
- **story.ts:**
  - `time` with `cap: true` → `advance(add, { cap: true })`. With `minute`, a forward move is clamped to the cap.
  - The idle accumulator works like this:
    - in beats mode, when not paused, with no cutscene and with `cfg.idleSec` set, `idleAcc += d`;
    - at `idleSec` it calls `advance(1, { cap: true })`;
    - every minute change resets `idleAcc`.
  - The cap is `capMinute() = Math.min(nextChapterMinute(hour) - (game.clock?.holdBefore ?? 1), state.hold ?? Infinity)`.
    `advance` with `cap` does nothing when `minute >= capMinute()`.
- **Tests (game):**
  - with `game.clock {exit:2, pushStep:1, closeup:1}`, a clip exit adds 2, a clipless exit 1, a close-up 1 and a turn 0;
  - `Exit.minutes` overrides;
  - without `game.clock`, a clip exit adds 2 and a clipless exit 1 (the existing 1..2 assertion still passes).
- **Tests (story):**
  - `tick` 44.9 s adds nothing; 45 s adds 1;
  - an exit advance resets idle;
  - `holdBefore: 2` caps at 58, 118, 178 and 238;
  - realtime mode has no idle advance.

### C3. Holds (P1)
- **story.ts:**
  - `case 'hold'`: a finite `minute` sets `state.hold = minute`; otherwise `delete state.hold`. Then
    `markCondDirty()` (see C5).
  - `enterChapter` deletes `state.hold`.
  - Holds limit only capped advances. An explicit `time` without `cap`, `chapter` and realtime ticking ignore them.
- `normalizeState` keeps a finite `hold`.
- **Tests (story):**
  - a hold caps exit and idle advances at the hold minute;
  - releasing resumes;
  - a chapter change clears the hold;
  - `time` without cap passes it;
  - save/load round-trips the hold.

### C4. `{ at }` condition (P1)
- `conditions.ts`:
  - `ConditionContext` gains `view?: string; location?: string`;
  - `at` is true iff `id === ctx.view || id === ctx.location`.
- `story.ts evaluate()` passes `view: state.view, location: viewLoc.get(state.view)`.
- **Tests (conditions):** view match, location match, unknown id false.
- **Tests (story):** evaluate after `setView`.

### C5. Timers, condition triggers and the 4 Hz scan (P1; also fixes the 60 Hz dwell scan)
- **State:**
  - `freshState` sets `timers: { chapter: 0, night: 0 }`;
  - `normalizeState` keeps finite values ≥ 0 and adds `chapter` and `night` if they are missing.
- **Ticking:**
  - `tick(d)`, when not paused (cutscenes, choices and docs included), adds `d` to every timer;
  - `enterChapter` sets `timers.chapter = 0`.
- **The `timer` action:** `stop` deletes the timer; otherwise it sets `timers[id] = set ?? 0`. Then `markCondDirty()`.
- **The `{ timer }` condition:**
  - a missing timer is false;
  - `gte` and `lt` both apply;
  - `ConditionContext` gains `timers?: Readonly<Record<string, number>>`.
- **Condition triggers (`on: 'condition'`):**
  - `condLast: Map<id, boolean>`. `checkConditions()` evaluates each condition trigger that is not `once` and already
    fired;
  - on a false→true edge it dispatches `{ event: 'condition', target: t.id, only: [t] }`. A background trigger runs at
    once (C6); otherwise the event is enqueued, and `processItem` re-checks `when` as it already does.
  - `resetRuntime()` (after `load` and `reset`) seeds `condLast` with the current value for `once: false` triggers and
    with `false` for unfired `once: true` triggers. So nothing re-fires on 继续, and a condition that is already true
    fires an unfired once-trigger right away.
- **Scan cadence:**
  - `scanAcc += d`; at ≥ 0.25 s, run `checkDwell()` and `checkConditions()` and reset `scanAcc`;
  - `markCondDirty()` (from `setFlag`, `setMinute`, `enterChapter`, `setView`, `setSignal`, hold and timer) queues a
    single microtask `checkConditions()`;
  - reuse one mutable `ConditionContext` object instead of allocating one per `evaluate`.
- **Tests (conditions):** gte, lt, missing timer.
- **Tests (story):**
  - timers advance only while unpaused;
  - `chapter` resets on a chapter change;
  - set and stop;
  - an edge fires once;
  - `once: false` fires again after the condition falls and rises;
  - nothing fires on `load` when an already-fired or `once: false` condition is true;
  - an unfired once-trigger fires after `load` if true;
  - dwell still fires within 0.25 s of `after`.
- **Tests (runner):** a `{ "real": seconds }` step ticks in 0.25 s slices.

### C6. Background triggers and `cancel` (P1)
This is the single concurrency primitive. It replaces the analysts' "background triggers", "detached `run`" and
"detached choreography" proposals.

**Dispatch:**
- `enqueue(item)` splits its candidate list. A trigger with `background: true` is dispatched immediately, after the
  same staleness, `once` (recorded at start) and `when` checks;
- the remaining triggers are queued as today, and `processItem` skips background triggers.

**Running a background trigger (`runBackground(t, ep)`):**
- each run gets a `RunCtx { cancelled: boolean; cancel: Promise<void> }`, registered in `bgRuns: Map<triggerId, RunCtx>`;
- `exec`, `execOne` and `guard` take an optional RunCtx. `guard` also races `ctx.cancel`, and `exec` stops when
  `ctx.cancelled` is set;
- background runs do not count toward `direct`, `seqActive` or `busy`, so they never block the drainer, `idle()` or
  autosave;
- `cutscene: true` still blocks input;
- a background trigger never runs twice at once: a dispatch while it is running is ignored and logged;
- events raised inside a background run are queued normally.

**Cancelling and ending runs:**
- `{ do: 'cancel', trigger }` resolves that run's cancel promise; if the trigger isn't running, it's a no-op;
- `bumpEpoch()` cancels all runs.

**Saves:** a save may capture a background run halfway. Document this in the story.ts header: background triggers are
for presentation and timed beats, and story-critical state belongs in their first instant actions.

**Tests (story):**
- a background trigger runs while a foreground `wait` is pending and while a direct `run` is active;
- `once` bookkeeping holds;
- it is not re-entered while running;
- `cancel` stops it before its next action;
- `reset` aborts it;
- `idle()` does not wait for it.

### C7. Choice reprompt and choice serialization (P1; fixes the overlapping-choice bug)
**story.ts `case 'choice'`:** when `reprompt` is set, start a concurrent loop:
```ts
let open = true
void (async () => {
  while (open && ep === epoch) {
    await guard(sleep(r.every), ep)
    if (!open || ep !== epoch) break
    await exec(r.actions, ep, depth + 1)
  }
})()
// after host.choice resolves (or guard aborts): open = false
```
- The chosen option runs at once.
- Content stops an in-flight line with `stopSound`.

**Game.choice:** chain on `this.choiceChain`, so a second choice waits until the first has been answered instead of
resolving the first as −1.
- If the story epoch changed while the choice was waiting, it resolves −1 without being shown.
- `modal++` covers the wait.

**Tests (story):** with a controllable sleep, the reprompt runs k times, stops after the answer and on `reset()`, and
the option actions run.

**Tests (game):**
- two overlapping choices are shown in order, and neither resolves the other;
- a queued choice from an old epoch is dropped.

### C8. Hour card (P1)
- **story.ts `case 'card'`:** `await guard(host.card ? host.card(a.text, { sub, hand, dur }) : host.subtitle(a.text, a.dur), ep)`.
- **Game.card:**
  - `modal++`;
  - `font = hands[hand]`;
  - await `ui.card?.(text, { sub, font, dur })`, with a timeout of `(dur ?? 3.5) + 5` s;
  - without `ui.card`, fall back to `subtitle(text, dur)`.
- **Tests:**
  - story: the card is awaited, and with no `host.card` the subtitle fallback runs;
  - lint covers `text` and `sub` (C21).

### C9. HUD clock and the Settings pause (P1 / P2)
**HUD clock:**
- story.ts `case 'clock'` also calls `host.onStateChange('minute')`;
- `Game.onStateChange('minute')` and `syncPhone()` call `ui.setHudClock?.(state.clockMode === 'realtime')`, so 继续
  restores it.

**Pause reasons:** `Game` keeps `pauseReasons: Set<'hidden' | 'settings'>` and calls
`story.setPaused(pauseReasons.size > 0)` whenever the set changes.
- `ui:pause` adds or removes `'settings'`.
- `visibilitychange` adds or removes `'hidden'`; it no longer unpauses unconditionally.
- Endings and `quitToTitle` still pause directly.
- `beginSession` clears the reasons.

**Tests (game):**
- a `clock realtime` action calls `setHudClock(true)` and beats calls `false`;
- with `ui:pause {paused:true}`, the realtime minute and timers freeze, and they resume on false;
- with both hidden and settings, it stays paused until both clear.

### C10. Loop carry-over and memory (P1)
- `freshState(game, prev, keepPersistent)` with `prev`:
  - `memory = unique([...(prev.memory ?? []), ...prev.seen, ...prev.notes])`;
  - when `game.carryOver` includes `'notes'`, copy `prev.notes`; when it includes `'marks'`, copy `prev.marks`.
  - A non-loop reset (no `keepPersistent`) leaves memory empty.
- `normalizeState` keeps `memory` as a string array.
- The `{ remembered: id }` condition tests membership in `state.memory`.
- **Tests:**
  - state: a loop carries notes, marks and memory; a plain reset clears them; normalize round-trips;
  - conditions: `remembered`;
  - game: a loop ending keeps Notes and marks and resets the record flags.

### C11. Signal and the chat queue (P1)
- **resolve.ts:** `signal` = the last applied variant's `signal` ?? `view.signal` ?? `location.signal`, set on
  `ResolvedView.signal`.
- **StoryRuntime:**
  - `setSignal(bars: number | undefined): void` stores the value (`undefined` = unrestricted) and calls
    `markCondDirty()`;
  - `ConditionContext.signal` = bars ?? 4.
- **Game, after `arrive` and `reresolve`:**
  - when `to.signal` changed, call `story.setSignal`;
  - when it is defined, also `ui.phone.setSignal(bars)`. The UI is never touched when signal is undefined everywhere,
    so the sample keeps its status bar;
  - when the bars rose, call `flushChatQueue()`.
- **`Game.chat(id, force)`:**
  - the requirement is `msg.minSignal ?? member(msg.from).minSignal ?? 0`;
  - without `force`, with bars defined and below the requirement: add the id to `state.chatQueue` once, with no UI push
    and no banner;
  - otherwise deliver it, and remove it from the queue if it was there.
- **`flushChatQueue()`:** delivers queued ids whose requirement is ≤ bars, in order, 0.6 s apart. It stops if the epoch
  changes or the game stops running. The time is `msg.time` or the clock at delivery.
- `syncPhone` skips queued ids. The ids are already in `state.chat`, so dedupe still works.
- `story.ts case 'chat'` passes `a.force` through.
- **Tests (game):**
  - a message is queued at 0 bars;
  - on the balcony the queue bursts in order;
  - `force` bypasses the queue;
  - save/load keeps the queue;
  - `{signal:{gte:1}}` evaluates;
  - a condition trigger fires on a signal edge;
  - the sample never calls `setSignal`.

### C12. Chat: replies, recall, document messages, `ui:doc`, thread and member variants (P1 / P2)
**Replies (P2):** `ui:chatReply {message, index}` is accepted when the game is running, the message has `replies`,
and `state.replies?.[message]` is undefined. Then Game:
1. records the index;
2. re-pushes the message without `replies` (silent upsert);
3. runs `story.run([...(r.message ? [{do:'chat', message:r.message}] : []), ...(r.actions ?? [])])`.

`syncPhone` and `chat()` strip `replies` from answered messages.

**Recall (P2):**
- `chat()` and `syncPhone` push `recalled: msg.recalled || evaluate(msg.recalledWhen)`;
- `queueRefresh` re-evaluates every delivered message that has `recalledWhen` (it keeps the last value per id) and
  silently re-pushes the ones that changed.

**`ui:doc` (P1, fixes the stale Notes reread):** when the game is running and no ending is active, and the doc id is
in `state.notes` or `state.seen` or is the `doc` of a delivered message, run `void this.openDoc(id)`.
- A fresh `DocContext` is built, with the current `lit`, marks, samples and compares.
- `docClosed` still fires.

**Thread and member variants (P2):**
- new pure `resolveThreads(threads, evaluate)` in resolve.ts. It applies thread and member `variants` in order (the
  later one wins), sets the resolved `count` and strips `variants` from its output.
- `syncPhone` calls `setThreads(resolveThreads(...))`.
- `queueRefresh` compares a JSON key and calls `ui.phone.updateThreads?.(resolved)` on change.
- Banner names use the resolved member name.

**Tests (game):**
- a reply pushes its message and runs its actions once; it is not offered again after save/load;
- flipping erasure re-pushes recalled versions silently, and a reload keeps them recalled;
- `ui:doc` opens a kept doc with the current `lit` and emits `docClosed`;
- `ui:doc` for an unknown or unseen doc is ignored;
- thread `count` and member name variants resolve; `updateThreads` is called once per change.

### C13. Notes sections and handwriting comparison (P2)
**Notes:**
- `notesList()` puts `section` on each note: `note.section`, or `doc.section` for kept docs. Notes keep their `hand`.
- `refreshNotes()` calls `ui.phone.setNotes(list, { sections: game.noteSections, fonts: this.hands })`.

**Compare:** `openDoc` builds `ctx.samples` from docs that have `sample`, are in `state.notes` or `state.seen`, and are
not this doc: `{ id, title, hand: doc.sample }`. It passes `ctx.compares = state.compares ?? {}`.

`onCompare(blockId, sampleId, same)`:
1. appends `sampleId` to `state.compares[blockId]` (deduped);
2. `scheduleSave()`;
3. `story.emit('compare', blockId + '|' + sampleId)`.

**Tests (game):**
- notes reach the UI with sections, and with the fonts map;
- `onCompare` records, persists and fires a trigger with target `r_xu1|D_ESSAY`.

### C14. Endings (P1)
`Game.ending(id, variant)`:
- **Spec lookup:** `endings[id + '.' + variant] ?? endings[id]`.
- **Lines:** with a spec, the lines are its text. Styled lines are mapped as `{ text, font: hands[hand], color, write }`
  and passed as `opts.styled`, with `opts.heading`.
- **Fallback strings:** `ending.<id>.<variant>.text`, then `ending.<id>.text`.
- **Credits:** shown when `spec.credits !== false && id !== 'loop'`.
- **Voice:** after `audio.stopAll`, if `spec.voice` is set, schedule `this.say(spec.voice)` `voiceAt` seconds after the
  card is shown. `stopAll` doesn't block later voices, so no audio change is needed.
- `bus.emit('game:ending', { id, variant })`.
- story.ts passes `a.variant`.

**Tests (game):**
- variant lookup and both fallbacks;
- the voice is played after `stopAll`;
- the `styled`/`heading` opts are passed;
- the sample is unchanged.

### C15. Small Game fixes (P1 bugs, P2–P3 features)
- **P1 bug (effect units):** `Game.effect`, `jumpScare` and `ending` pass milliseconds:
  - `effect`: `dur * 1000`;
  - jump-scare shake 600 and flash 300;
  - loop glitch 900;
  - the content `effect.dur` stays in seconds.
- **P1 bug (subtitles setting):** `Game.subtitle()` returns at once (still resolving after `dur`) when
  `settings.subtitles` is false.
- **P2: `VoiceLine.label`.** In `say`, the label shown is `line.label !== undefined ? line.label : speaker`.
- **P3: `Sound.caption`.** `Game.sound()` and `scheduleCues()` show the caption when subtitles are on and no voice
  subtitle owns the line (`subOwner === 0`), for 1.5 s.
- **P3: turn sound.** `Game.turn` plays the content sound `turn` when it is defined.
- **Tests (game):**
  - the renderer receives `{dur: 2000}` for content `dur: 2`, and the jump-scare shake 600;
  - `subtitle` with subtitles off never calls `ui.subtitle`;
  - the label overrides;
  - the caption is shown and does not replace a voice;
  - the `turn` sound plays.

### C16. Resolve and refresh (P1; fixes the self-exit bug)
**resolve.ts:**
- `Variant.overlayClip === null` removes the overlay.
- `layers`: the view's layers, then each applied variant's `addLayers` upserted by id. Each layer gets
  `active = evaluate(when)`.
- `preload` = `[...view.preload, ...applied addPreload]`.
- `signal` (C11).
- `visualKey` gains `t.reveal ?? 0`, `t.bg ?? ''` and `t.effect ?? ''` per text item, and `dark.glow`.
- New `layersKey(v) = JSON.stringify(v.layers ?? [])`.
- New pure `variantTransition(view, prevIds, nextIds): number | undefined` returns the max `fade` over the variants in
  the symmetric difference.

**Game.reresolve:**
- `vChanged || layersKey changed` → `renderer.showView(next, sec === 0 ? 'cut' : 'fade', sec ? { fadeMs: sec * 1000 } : undefined)`,
  where `sec = variantTransition(...)`.

**Self-exit fix:**
- `takeExit` wraps `story.run(exit.actions)` in `navCount++`/`--`, so flag changes there are re-resolved on the
  arrival, not on the departure view.
- `StoryRuntime.setView(viewId, opts?: { revisit?: boolean })`: `revisit` forces a new visit (dwell resets and
  `doneThisView` clears).
- `arrive` passes `revisit` when `prev?.id === id`.

**Tests (resolve):**
- the overlay null case;
- layers merge, upsert and `active`;
- a layer-only change keeps `visualKey`;
- signal precedence;
- preload concatenation;
- `variantTransition` (symmetric difference, max, undefined when unset).

**Tests (game):**
- the stub renderer gets `'cut'` for `fade: 0` and `{fadeMs: 6000}` for 6;
- the departure view is not re-resolved before the transition;
- a self-arrival emits `enterView` and re-arms dwell.

### C17. Preloading story media (P1)
**graph.ts:** `indexContent` builds `storyMedia: Map<string, { clips: string[]; images: string[]; sounds: string[] }>`
from every trigger that has a `target`. It walks the actions recursively and collects:
- `playClip.clip`, `goto.clip` and `jumpScare.clip`;
- `jumpScare.image`;
- `jumpScare.sound`.

**planPreload:**
1. after the exit, hotspot and back clips, add the media of `storyMedia` for `current.id`, `current.locationId`, each
   current hotspot id and each current exit id;
2. add each `current.preload` entry: a clip id → its file and cue sounds; a sound or voice id → sounds; anything else →
   an image path;
3. add `f.still` and the overlay file of each active feed of the current view and of one-hop cctv views.

Video files keep the existing priority (exits first).

**Game.preload** passes voice ids to `audio.preload` (WP-PRES makes it accept them, P7).

**Tests (core, preload):** the plan includes:
- a clip used by an `enterView` trigger's `playClip`;
- a jump-scare image;
- a `View.preload` image and voice id;
- the feed stills of an adjacent CCTV view.

### C18. Pass-throughs and small options (P2–P3)
- **Footsteps (P2):** `takeExit` calls `audio.footsteps` only when `clip.footsteps !== false`. The new surface values
  just reach `step_<surface>`.
- **Battery (P3):** with `game.battery = [a, b]`, `pct = a + (b − a) · clamp01((minute − startMinute) / (390 − startMinute))`.
  `startMinute` is the fresh-state start minute. Without `game.battery`, the old formula stays.
- **Sound options (P2):** `story.ts case 'sound'` passes `{ reverb, to, move, fadeIn }`, and `Game.sound` forwards
  them to `audio.play`.
- **Trace (P3):** `trace` passes `{ fade }`.
- **Phone (P3):** `phone` passes `{ thread, caller }` to `ui.phone.open(app, thread)` and `ui.phone.ring(on, caller)`.
- **Clip end fade (P3):** `clipRef()` copies `clip.endFade`.
- **Move focus (P3):** `takeExit` without a clip calls `renderer.move(to, style, { focus })`, where `focus` is the
  centre of the exit's area (rect centre or polygon bounding-box centre). Use a small core helper in zones.ts, because
  `areaCenter` lives in scripts/lib/clips.ts.
- **Tests (game):**
  - no footsteps call when the clip has `footsteps: false`;
  - battery at the start and at 05:30;
  - the stub audio receives `reverb/to/move/fadeIn`;
  - the stub UI receives thread, caller and fade;
  - `ResolvedClipRef.endFade`;
  - the move focus.

### C19. CCTV in core (P1 stamp; P3 split and noSignal)
**Stamp (P1):** `showFeed` computes:
- `time = cctvStamp(f.stamp?.minute ?? state.minute, secs, f.stamp?.date ?? strings['cctv.date'])`;
- `timeAlt` from `f.stamp.alt`, with `altEvery`.

`refreshCctv`'s key includes the stamp.

**noSignal (P3):** sends `time: strings['cctv.noSignal'] ?? ''` with `noSignal: true`.

**Split (P3):** only when `renderer.cctvSplit === true` and `view.cctvLayout === 'split4'`.
- `CctvState` gains `zoom: number | null` (a channel).
- The overview builds `split[ch − 1]` from the first active feed per channel. The top-level feed is channel 1, as the
  fallback.
- A tap in a quadrant zooms to that channel. Left and right then cycle that channel's active feeds, including replay
  feeds.
- Back goes from zoom to the overview, and from the overview it leaves.
- Without split support, the existing cycling runs unchanged.

**Tests (game):**
- a `'1999-01-20'` date gives `'1999-01-21 01:10:ss'` at minute 130;
- the replay minute is fixed;
- `timeAlt` and `noSignal` are passed;
- the split state machine works with a stub renderer that has `cctvSplit: true`;
- cycling works when `cctvSplit` is false.

### C20. Dev hooks (P2)
`devhooks.ts`:
- **`setMinute(m)`:**
  - accepts `m >= MIN_MINUTE`;
  - backward moves set the chapter to `chapterForMinute(m)` (as today) and then place the minute exactly with
    `story.run([{do:'time', minute: m}])`. Backward moves fire nothing;
    - *(as built, after review)* a backward move within the chapter fires nothing. One into an earlier chapter is a
      chapter jump first (that chapter's `chapter` triggers fire, as with `jumpToHour`), and then the minute is placed
      with `StoryRuntime.placeMinute`, which fires no minute trigger (the planned `time` action stepped forward from the
      chapter start and fired every minute trigger on the way);
  - forward moves keep `advance`.
- **New optional `run?(actions: Action[]): Promise<void>`**, which calls `game.story.run`.
- **Tests:** new file `tests/core/devhooks.test.ts`:
  - a negative minute is accepted;
  - `run` executes.

### C21. Tools: walk, lint and integrity (P1)
**walk.ts:**
- `walkActions` recurses into `choice.reprompt.actions`.
- `collectActionSites` adds each chat message's `replies[i].actions`, as `chat message <id> › reply <i>`.

**lint.ts `collectVisibleStrings` adds:**
- `card.text` and `card.sub`;
- `phone.caller`;
- reply labels;
- thread variant names, member variant names, member `card` lines and member variant `card` lines;
- the `noteSections` titles;
- endings: headings and line texts;
- `VoiceLine.label`;
- `Sound.caption`;
- `TextOverlay` text in layers (none: layers carry no text).

The font subsetter already scans every string in the content files, so it needs no change. New UI string keys must
still be defined in `game.strings` (see §8.11).

**integrity.ts, errors:**
- a `condition` trigger without `when`;
- an unknown `at` id (neither a view nor a location);
- unknown ids in: reply `message`; `ChatMessage.doc`; `ending.variant` with neither a spec nor a string (warn instead);
  `card.hand`; `Note.hand`; `EndingLine.hand`; `Doc.sample` (must be a hand id); `endings.*.voice`;
  `derive.gradeOf`;
- `trim` outside the source duration;
- `grade.fadeIn + fadeOut > duration`;
- duplicate layer ids within a view or its variants;
- `CctvFeed.channel` on a view without `cctvLayout: 'split4'` (warn instead);
- `start.minute` outside the start chapter.

**integrity.ts, warnings:**
- a timer read but never started (`chapter` and `night` are built in);
- a `cancel` of a non-background trigger;
- more than 8 distinct layer ids in a view (base + variants);
- a section id not in `noteSections`;
- a `View.preload` or `addPreload` entry that is neither a clip, sound or voice id nor an image path referenced
  elsewhere;
- a location with more than 3 `stream: true` ambience beds;
- a location `surface` X without a `step_X` sound;
- a `remembered` id that matches no doc, note, hotspot, feed or jump-scare id.

**Other integrity changes:**
- sequences named `dev.*` are exempt from unused-sequence checks;
- `ENGINE_SOUND` gains `turn` and `player_breath_tense`.

**Tests:**
- integrity: one case per new error and warning;
- lint: a Latin letter in a reply label, card text and ending line is flagged.

### C22. Tools: graded and trimmed derived clips (P1)
- **clips.ts `deriveSource`:** `if (d.gradeOf) return { op: 'grade', source: d.gradeOf }` (the op union gains
  `'grade'`).
- **ph-video.ts `renderDerived`** takes `{ grade?, trim? }`:
  - **prefix:** `trim=start=A:end=B,setpts=PTS-STARTPTS`;
  - **op:** `grade` passes frames through unchanged;
  - **suffix:** `exposure=exposure=E` (or `eq=brightness` when the ffmpeg build lacks `exposure`),
    `eq=saturation=S`, `colorchannelmixer=rr=R:gg=G:bb=B`, `fade=t=in:st=0:d=FI` and
    `fade=t=out:st=(D-FO):d=FO`;
  - fitting to `duration` stays last.
- Export the filter builder as a pure function, `derivedFilter(opts)`, so it can be unit-tested.
- **Placeholders** get the same treatment.
- **build-assets.ts:** the derived signature includes `grade` and `trim`.
- **game.ts `cuesOf`:** `gradeOf` inherits the source cues, shifted by `−trim[0]`; cues outside the trim are dropped.
  This also applies to `retimeOf` with `trim`.
- **Tests:**
  - media: the filter strings;
  - integrity: covered in C21;
  - game: `cuesOf` with `gradeOf` and `trim`.

### C23. Tools: images and crops (P1 / P2)
**P1 bug (alpha):** `build-media.ts imageTarget(role)` gains `alpha: boolean`, true for `lightOnly`. `buildImage` keeps
the alpha channel then: WebP with alpha, no `removeAlpha`. The placeholders for `lightOnly` are RGBA.

**P2 (feed size):** `imageTarget('feed')` becomes 1024×768.

**P1 (crop script):** `scripts/build-crops.ts` + `npm run assets:crops`, as documented in ASSET_CONVENTIONS.
- **Input:** `assets/crops.json`, `{ "crops": [{ "id", "from", "rect", "dir"?: "img" | "depth", "overlay"? }] }`.
- **Source:**
  1. the raw `assets/src/assets/<dir>/<from lower>.png`;
  2. otherwise the built `assets/<dir>/<from lower>.(webp|png)`, with a warning.
- **Rect:**
  - it must be 4:3 in pixels, so `(x1−x0)` must equal `(y1−y0)` within 1 %; anything else is an error;
  - a width below 0.43 warns that the result is upscaled.
- **`overlay`:** the id of an RGBA texture (e.g. `TX_CURTAIN`) at `assets/src/assets/img/<id lower>.png`. It is resized
  to the crop's size and composited on top.
- **Output:** `assets/src/assets/<dir>/<id lower>.png`, which `assets:build` then converts.
- **Up-to-date check:** a crop is skipped when its output is newer than the source, the overlay and the crops.json
  entry, using a stamp file.

**P3 (optional font):** add the Xiaolai font (hand `cheng`) to `FONT_SOURCES` if the source can be downloaded.
Otherwise document a substitute.

**Tests:**
- media: `imageTarget` alpha and feed size;
- `scripts.int.test.ts`: a crop with an overlay produces a 4:3 PNG, and a bad aspect is reported.

### C24. Test infrastructure (P1)
The `tests/core/runner.ts` steps gain:
- `{ "real": seconds }`;
- `{ "reply": { "message": "PL_0016a", "index": 0 } }`;
- `{ "compare": { "block": "r_xu1", "sample": "D_ESSAY" } }`;
- `{ "signal": 2 }` (forces the bars);
- `{ "expectMinute": n }`;
- `{ "expectTimer": { "stuck": [lo, hi] } }`;
- `{ "expectQueued": ["…"] }`.

The fake host implements `card`, chat `force`, the chat queue (simplified) and sound options.

**Tests:** extend `tests/playthroughs/00_sample.json` with a `real` step. A new fixture playthrough
(tests/core/fixture.ts content) covers a hold, its release, a condition trigger and a background trigger.

### C25. Docs and comments (P2)
- **story.ts header:** condition triggers, background triggers, holds, timers and the scan cadence. Also remove
  "unless persist".
- **ARCHITECTURE.md runtime flow:**
  - clock rules;
  - exit actions no longer re-render the departure view;
  - `ui:doc`, `ui:pause` and `ui:chatReply`.
- **scripts/README.md:** `assets:crops`, the derive grade and trim, and the alpha roles.

---

## 5. WP-PRES

**Owns:**
- `src/render/**`, `src/ui/**`, `src/audio/**` and `src/dev/**`
- `tests/render/**`, `tests/ui/**`, `tests/audio/**`, `tests/dev/**` and `tests/pages/**`
- its report, `docs/reports/engine-additions-pres.md`

It must not edit schema.ts or contracts.ts, except to paste §2–§3 text verbatim if C0 hasn't landed yet. Every new
behaviour must also work when its field is absent (the sample content).

### P1. Variant fade timing (render, P1)
- `director.showView(view, style, opts)` passes `opts?.fadeMs ?? 450` to `swapTo` for `'fade'`.
- The same-picture path also applies `view.layers` (P2) and re-runs text.
- `dom.ts` honours `fadeMs`.
- **Tests:**
  - render e2e: with `fadeMs` 3000, the display mix is about 0.5 at 1.5 s;
  - a `'cut'` makes no dissolve.

### P2. Scene layers (render, P1 for `light` and `snow`, P2 for `steam`, `dust` and `frost`)
**New pure module, `src/render/layers.ts`:**
- `layerAlpha(st, now)` gives the in/out ramps, using the active flag and the timestamps of the last change;
- `patternIntensity(pattern, rate, t, seed)`:
  - steady = 1;
  - flicker = noise dropouts;
  - pulse = a sine;
  - strobe = a square wave;
  - dead = a constant darken;
- `layerRect(l, tActive)` lerps `rect` to `to` over `dur` with easing;
- defaults are in §2.7.

**Scene and shader:**
- `scene.ts`: `SceneSpec.layers`, and per-layer state keyed by id. `specSignature` ignores layers. A layer that leaves
  the list fades with its last `out`.
- `shaders.ts SCENE_FRAG` gets `uniform int uLCount; uniform vec4 uLRect[8]; uniform vec4 uLCol[8]; uniform vec4 uLP[8]`.
- **Kinds:**
  - **light:** in the dark layer, `dk = mix(dk, ambientGrade(lit)*tint, I*m)`, then `col += rgb*glow*I*m` after the
    beam mix. With `dead`, `lit *= 1.0 − 0.7*I*m` before grading, so the beam shows the dead sign too. `ellipse` gives
    a soft-edged mask.
  - **snow:** falling hash particles inside the rect; `wind` drifts them; `strength` sets the density.
  - **steam:** rising fbm wisps.
  - **dust:** motes multiplied by the beam (visible mostly in the light).
  - **frost:** an fbm mask that grows from `from` with intensity, whitish blue, applied before grading.

**Limits and fallbacks:**
- at most 8 layers per scene; the rest are ignored with a single warning;
- low quality halves the particle density;
- layers are not drawn during clip scenes or in CCTV mode;
- the DOM fallback ignores layers.

**Interaction:** `isLit()` is also true inside an active `light` whose current intensity is above 0.5.

**Tests:**
- render.test: deterministic patterns, in/out alpha, the rect lerp;
- render e2e pixel probes:
  - a light rect is brighter in a dark scene;
  - a strobe differs between frames;
  - snow pixels change over time inside the rect and not outside it;
  - a layer-only update does not cross-dissolve.

### P3. Text overlays: `reveal`, `bg` and `effect` (render, P2)
- `text.ts set()`:
  - `bg` sets `el.style.background`;
  - `effect` adds the class `r7-fx-<effect>`, with text-shadow and filter presets in `styles.ts`;
  - `glow` items go in a separate DOM group that skips the dark mask.
- **`reveal`:** `clip-path: inset(0 100% 0 0)`, then a transition to `inset(0)` over `reveal` seconds. It plays once per
  (view id, overlay id) for the session.
- **Tests (render.test):** the DOM style, class and clip-path for each field, and no replay on a second `set`.

### P4. `DarkSpec.glow` (render, P2)
- `darkGrade` gets `uniform float uGlow`:
  `dk = mix(dk, ambientGrade(c), uGlow * smoothstep(0.5, 0.85, maxc(c)) * (0.4 + 0.6*sat(c)))`.
- `scene.darkness()` returns `glow`, and `makeClipScene` ramps `glow` between the from and to views, like `level`.
- **Tests (render e2e):** a bright green patch keeps its hue during a dark transition clip when `glow` is 0.6, and
  loses it at 0.

### P5. CCTV (render, P1 stamp; P2 bug; P3 split and noSignal)
- **P1:** `CctvLabel.show(name, time, now, timeAlt?, altEvery?)` alternates between the two ticking stamps.
- **P2 bug:** fix `playClip` and `playOverlay` while CCTV is on. Target `this.cctvScene ?? this.current`, play base
  clips as a full-frame overlay on the cctv scene, and keep `frameState.cctv`.
- **P3 noSignal:** hold `cctvStatic` at about 0.9 and show `time` without ticking.
- **P3 split:**
  - `readonly cctvSplit = true`;
  - `setCctv` with `split` builds up to 4 `specForCctv` scenes;
  - `webgl.ts` renders each into a quadrant of target A (viewport, scissor and a 4:3 fit), and the POST CCTV look is
    unchanged;
  - one label per quadrant;
  - at most 2 animated overlays (the first two channels that have one).
- **Tests:**
  - render.test: label alternation;
  - render e2e: CCTV stays on after a `playClip`; 4 non-black quadrants; the noSignal static.

### P6. Clip `endFade` and move `focus` (render, P3)
- `director.transition` uses `clip.endFade * 1000` (default 130) for the final crossfade.
- `swapTo('walk')` zooms toward `opts.focus`.
- **Tests (render e2e):** the mix timing for `endFade` 0.6.

### P7. Audio (P1 reverb; P2 occlusion, glides, sync, voice preload; P3 tense breath)
- **P1 reverb:** `spawn` uses `sendLevel = pa ? 0 : opts.reverb ?? sound.reverb ?? default`. `spawnVoice` uses
  `line.reverb ?? fx default`.
- **P2 occlusion and fx:** `spawnVoice` uses `occlusion = line.occlusion ?? (muffled 0.8 | glass 0.62 | curtain 0.3 | 0)`.
  - `glass` adds a 180 Hz highpass and a +3 dB peak at 2.4 kHz.
  - `curtain` uses occlusion only.
  - `speaker` is `phoneFx` routed through a panner at `line.at` (default az 0, 0.7 m), with send 0.15.
- **P2 glides:** `Chain.glide(to: Polar, sec)`:
  - `updateYaw` interpolates at `ctx.currentTime`: azimuth on the shortest arc, elevation and distance linearly;
  - `engine.tick` refreshes gliding chains, as it already does for wobble;
  - `play` honours `to/move/fadeIn`;
  - `spawnVoice` honours `line.to/move`.
- **P2 breath sync:** `audio/tension.ts` exposes `breathClock(): { t0: number; rate: number; period: number } | null`.
  - `startLayer` starts a `sync: 'breath'` layer at offset `((now − t0)·rate) mod duration`, with `playbackRate = rate`.
  - `tick` ramps the rate.
  - The layer ducks along with the breath.
- **P2 voice preload:** `preload()` also accepts voice line ids and loads `line.file`.
- **P3 tense breath:** when the content sound `player_breath_tense` exists, crossfade it with `player_breath` by
  `smoothstep(0.5, 0.8, t)`.
- **Tests (audio.test):**
  - send gain 0 for `reverb: 0`;
  - occlusion per fx;
  - the glide midpoint;
  - the `fadeIn` ramp;
  - the sync offset and rate with a fake clock;
  - voice ids preload;
  - the tense crossfade with stub buffers.

### P8. UI: hour card, HUD clock, pause, choice order (P1 / P2)
- **P1 hour card:** `card(text, {sub, font, dur})` shows `HourCard`:
  - black, full screen, centred text in `font`, with `sub` below;
  - 0.8 s fade-in, hold, 0.8 s fade-out, 3.5 s in total by default;
  - it resolves at the end and blocks input;
  - it sits above everything except settings, the title and the ending.
- **P1 HUD clock:**
  - `setHudClock(on)` sets `hudClock` in UIState;
  - `Hud.tsx` renders `formatClock(phone.minute)` small, in a safe-area-aware corner that does not collide with the
    corner controls;
  - it is hidden under the title, the ending, the doc reader and the hour card, and visible over choices, the trace and
    the phone.
- **P2 pause:** `openSettings` and close emit `ui:pause` `{paused}` when no title screen is up.
- **P1 bug (choice order):** `Choice` renders above `DocReader` and `Trace`, so a story choice raised while a document
  is open is visible.
- **Tests (UI e2e):**
  - the card renders and resolves;
  - the HUD shows and hides with its rules;
  - `ui:pause` fires on open and close (not from the title);
  - a choice is visible over an open doc.

### P9. UI: the phone (P1 signal and `ui:doc`; P2 chat, notes and date; P3 caller)
- **P1 signal:** the status bar shows `t('phone.noService')` at 0 bars, and the bars otherwise (0–4).
- **P1 bug (Notes rereads):** tapping a document note emits `ui:doc` instead of the `docMemory` reread. Plain notes
  open as before.
- **P2 notes:** `setNotes(notes, meta)`:
  - `NotesList` groups notes by `meta.sections` order, with unsectioned notes last;
  - `NoteView` renders in `meta.fonts[note.hand]`.
- **P2 chat:**
  - **reply chips:** the newest message in the open thread that has `replies` shows them; a tap emits `ui:chatReply`
    and hides them immediately;
  - **doc messages:** a message with `doc` shows its image, or a card with its text; a tap emits `ui:doc`;
  - **`updateThreads`:** replaces the metadata and keeps messages and unread counts;
  - **titles:** `threadTitle` uses `count ?? members.length`;
  - **member sheet:** tapping a group header opens it, titled `t('chat.members')` with `{n}`;
  - **profile cards:** tapping a member or an avatar with `card` opens a profile card (grey avatar when deleted, the
    name, the card lines);
  - **`open(app, thread)`:** opens straight into the thread;
  - a recalled re-push replaces the message in place (`upsertMessage`).
- **P2 date:** the lock screen shows `t('phone.date.next')` when `minute >= 60` and the string is defined.
- **P3 caller:** `IncomingCall` shows `caller ?? t('phone.caller')`.
- **Tests:**
  - logic.test: note grouping, `threadTitle` with `count`, the chip visibility rule, the date switch;
  - UI e2e: chips → bus event; a doc message → `ui:doc`; Notes rereads → `ui:doc`; the member sheet and profile card;
    无服务.

### P10. UI: the document reader (P1 perf bug; P2 layout and compare)
- **P1 perf bug:** mount only the current page and its neighbours, and cache each page's fit.
- **P2 layout:**
  - `at` places the block absolutely inside `.ui-paper`, using left, top and width percentages, out of the fitted
    flow. A pencil mark sits at its left edge;
  - `fx` maps to the classes `fx-tape`, `fx-smear`, `fx-offset`, `fx-emboss` and `fx-pencil` in `doc.css`.
- **P2 compare:**
  - when `ctx.samples` is non-empty and the page has markable blocks, a `t('compare.toggle')` (对照) toggle appears;
  - in compare mode, tapping a markable block opens a sheet of sample titles;
  - picking one shows `t('compare.same')` when `block.hand === sample.hand` and `t('compare.diff')` otherwise, under
    the block, and calls `ctx.onCompare(blockId, sampleId, same)`;
  - verdicts already made, from `ctx.compares`, are shown on open.
- **Tests:**
  - UI e2e: a 21-page doc mounts at most 3 pages; the absolute position and classes; the compare flow calls
    `onCompare`;
  - logic: the verdict.

### P11. UI: trace fade and endings (P1 endings; P3 fade)
- **P1 endings:** `showEnding(id, lines, credits, opts)`:
  - `opts.heading` is shown first;
  - `opts.styled` replaces `lines`;
  - `write` lines reveal character by character with a left-to-right clip wipe of about 110 ms per character, in their
    font and colour;
  - the other lines fade in as today.
- **P3 fade:** `trace(text, prompt, {fade})`: after the last character is accepted, the ink canvas blurs and fades over
  2.4 s, and then the promise resolves.
- **Tests (UI e2e):** the write animation completes and the promise resolves; the fade delays the resolve by about
  2.4 s.

### P12. Dev tools (P1 / P2)
- **P1:** `JumpPanel` accepts minutes `>= MIN_MINUTE` (imported from `src/core/clock`).
- **P2 `JumpPanel`:**
  - one preset button per `game.sequences` key starting with `dev.`, which runs it through `hooks.run`;
  - after an hour jump, `dev.<hour>` runs automatically when it exists.
- **P2 `FlagPanel`:** read-only rows for `state.hold`, the live timers, `chatQueue`, `memory`, `replies` and
  `view().signal`.
- **Tests (dev.test):** presets listed and run; a negative minute accepted; the rows render.

---

## 6. Bugs and where they are fixed

| Bug | Package | Item |
|---|---|---|
| Effect durations: content seconds read as ms and clamped to 16 ms (effects, jump-scare shake and flash, loop glitch) | CORE | C15 |
| A new UI choice ends a pending one as a timeout | CORE | C7 |
| The drainer freezes during direct runs; long triggers delay everything behind them | CORE | C6 (+ §8.3 guidance) |
| `subtitle()` ignores the subtitle setting | CORE | C15 |
| `ending()`'s `stopAll` kills a voice that should play over the card | CORE | C14 |
| A Notes reread uses a stale DocContext (`lit`, plain text after 继续, survives the loop) | CORE + PRES | C12, P9 |
| Exit actions re-resolve the departure view; self-arrivals do not re-arm dwell | CORE | C16 |
| Minute clamped at ≥ 0 in five places | CORE + PRES | C1, C20, P12 |
| The exit advance is random (1–2) | CORE | C2 |
| The battery curve is hard-coded | CORE | C18 |
| Minute triggers in a skipped span fire at once | content | §8.2 (guard with `hour`) |
| `checkDwell` runs at 60 Hz and allocates contexts | CORE | C5 |
| DocReader mounts every page | PRES | P10 |
| Settings does not pause; `visibilitychange` always unpauses | CORE + PRES | C9, P8 |
| The story.ts header and `Trigger.once` comment mention `persist` | CORE | C0, C25 |
| Deleted-member name suffix differs between UI and banners | content | `chat.deleted: ''` |
| `setThreads` wipes messages | PRES | P9 (`updateThreads`) |
| The status bar is always at 3 bars | CORE + PRES | C11, P9 |
| chat and note dedupe per night | content | distinct ids |
| A loop reset drops notes, marks and seen | CORE | C10 |
| New text fields are missing from walk and lint | CORE | C21 |
| `playClip` in CCTV breaks the CCTV look; overlays attach to the hidden scene | PRES | P5 |
| Dark transition clips drop the ambient glow | PRES | P4 |
| The build strips alpha from light-only images | CORE | C23 |
| Story media is never preloaded | CORE | C17 |
| Double footsteps on clip transitions | CORE | C18 |
| `npm run assets:crops` is documented but missing | CORE | C23 |
| Variant pitfalls (`dark` replaces the whole spec; no overlay removal; no `turns`) | CORE + content | C16 (overlay null), §8.9 |
| Positional voices are fully wet; muffled is hard-coded | PRES | P7 |
| More than 3 streamed beds per location exhausts the media pool | content + CORE | §8.11, C21 warning |
| CCTV ignores view hotspots and hides scene text | content | §8.12 |
| `jumpScare.sound` is not PA-routed; it always adds a white flash | content | §8.9 |
| Tension 0–10 vs 0..1 | content | §8.10 |
| The DOM fallback lacks the new render features | PRES | P1–P5: degrade, never block |

---

## 7. Rejected or deferred, and the workaround

| Proposal | Why | Workaround |
|---|---|---|
| `Game.progressFlags` (auto-reset `stuck`) | A one-line content pattern | `{do:'timer', id:'stuck'}` in each progress beat |
| `Doc.compare` (守则 photo-diff toggle) | A second document is enough | D_RULES (live) + D_RULES_PHOTO (23:00 blocks), both in section `rules` |
| A synthesized 笔迹对照 note; a second `compare` emit per block | Content controls which comparisons matter | `compare` trigger → `note` |
| `reprompt.stop` | Content can stop the sound | `stopSound` as the first action of each option |
| `EndingLine.hold` | Fixed pacing is fine | Split long lines |
| `Game.signalFlag` | Replaced by a real condition | `{ signal: { gte: n } }` + condition triggers |
| `ChatMember.hidden` | Variants cover the visible need | Member variant `name` |
| `Variant.turns` | Turns are tied to geometry | Per-floor view entries that reuse the same stills (§8.9) |
| Runtime `View.crop` / `cropOf` | High render complexity; the lead prefers asset-time compositing | `assets:crops` (C23) with per-variant entries and `overlay` |
| Decal layers (`SceneLayer` kind `decal`, `image`, `emissive`), the `breath` layer, `Location.layers` | The lead's rule (no patch support); content can do the rest | Composites + `Variant.fade`; periodic background trigger + `effect breath`; repeat layers per view |
| `{do:'preload'}` action | `View.preload` + the trigger scan cover it | `View.preload` on the views where a beat can start |
| `LoopRef.mask` / playClip `mask` | Rare | Give the one-shot its own clip file |
| `Clip.timeline` | ±0.2 s is fine | Exit trigger with `wait`; sound cues stay frame-synced via `Clip.cues` |
| `effect.rect` (localized shake) | Nice only | Full-screen shake at low strength + a placed rattle sound |
| `Sound.with` (companion hiss) | Asset-time job | Bake the tape hiss into the 1999 files |
| `reverb` on SoundPlacement and OneShotPool | `Sound.reverb` covers it | Set it on the Sound |
| `say` overrides (`at`, `occlusion`, `to`, `move`) | Line fields cover it | A second VoiceLine entry pointing to the same file |
| `OneShotPool.sweep` | A moving sound covers it | Periodic background trigger with `sound … to … move` |
| `Location.reverb` (size, wet) | Nice only | The nearest SpaceId, or an `ir_<space>` override sound |
| Drone sample loops | The procedural drone is fine | Don't generate GS_DRONE_* files |

---

## 8. Content implications (feeds the authoring guide)

### 8.1 Clock and pacing
- **game.json:**
  `"start": { "view": "V_302_DOOR", "hour": "23:00", "minute": -10 }` and
  `"clock": { "exit": 2, "pushStep": 1, "closeup": 1, "idleSec": 45, "holdBefore": 2 }`.
- **Exit costs:**
  - give a long walk or a compressed descent its own cost with `"minutes": 0..n`;
  - a beats nudge that must respect holds is `{ "do": "time", "add": 1, "cap": true }`;
  - an explicit `time` without `cap` is for staging only, such as the ending-3 rollback stepping down to −10 with
    `wait 0.08` (backward moves fire nothing).
- **Minute triggers in the prologue:** `{ "on": "minute", "after": -8 }` (22:52), `{ "after": -2 }` (22:58), and
  breaker plus roll call at `{ "after": 0 }`.
- **Real time from 04:44:** `{ "do": "clock", "mode": "realtime", "rate": 3.3333 }`, about 1 game minute per 18 s.
  - The HUD clock appears automatically.
  - It pauses in Settings.
  - Switch back with `{ "do": "clock", "mode": "beats" }` at 05:30.

### 8.2 Holds, gates, caps, nudges
- **Holds:**
  - 23:28 is the start trigger `{ "do": "hold", "minute": 28 }`, released by
    `{ "id": "rel_2328", "on": "condition", "when": { "all": [{ "hour": { "eq": "23:00" } }, { "at": "302" }] }, "actions": [{ "do": "hold" }] }`;
  - 01:09 is `{ "do": "hold", "minute": 129 }` in the 01:00 chapter trigger, released by `{ "any": [{ "at": "hall" }, { "at": "office" }] }`;
  - a chapter change clears any hold.
- **Timers:** `chapter` (since the hour card; at 23:00 it counts from 22:50) and `night` are built in.
  - Start your own with `{ "do": "timer", "id": "stuck" }`.
  - Restart them in every progress beat.
- **Gate:** one condition trigger per hour, and the soft cap runs the same sequence:
  ```json
  { "id": "gate_0000", "on": "condition", "when": { "all": [{ "hour": { "eq": "00:00" } }, { "flag": "loop3f_broken" }, { "flag": "lying" },
    { "any": [{ "timer": "chapter", "gte": 480 }, { "loop": { "gte": 1 } }] }] }, "actions": [{ "do": "run", "seq": "hour_change_0100" }] }
  { "id": "cap_0000", "on": "condition", "when": { "all": [{ "hour": { "eq": "00:00" } }, { "timer": "chapter", "gte": 840 }] },
    "actions": [{ "do": "run", "seq": "hour_change_0100" }] }
  ```
  - The floors are 600, 480, 540, 420 and 540 s.
  - Loops drop them through `{ "loop": { "gte": 1 } }`.
  - Warnings before a cap are condition triggers at 780 and 810 s.
- **Nudges:** `once: false` condition triggers at `{ "timer": "stuck", "gte": 240 | 480 | 720 }`.
  - Tier 1 sets `beacon_loud`, which louder placements read.
  - Tier 2 adds a `note` from section `q` plus a deleted-account fragment. Give each fragment its own message id.
  - Tier 3 sets the shortcut flags that variants read.
  - Make them `"background": true` so a busy queue never delays them.
- **Skipped minutes:** a jump such as `{ "do": "chapter", "hour": "04:44" }` from 03:3x fires every minute trigger in
  the span at once. Guard hour-specific minute triggers with `{ "hour": { "eq": "03:00" } }`, because the hour is
  already 04:44 when they run.

### 8.3 Choices, roll calls, timed beats and background triggers
- **The 23:00 and 05:30 roll call:**
  ```json
  { "do": "choice", "options": [
      { "label": "答到", "actions": [{ "do": "stopSound", "sound": "V09" }, { "do": "set", "flag": "rollcall_2300", "value": "answered" }] },
      { "label": "不出声", "actions": [{ "do": "stopSound", "sound": "V09" }, { "do": "set", "flag": "rollcall_2300", "value": "silent" }] } ],
    "reprompt": { "every": 8, "actions": [{ "do": "say", "line": "V09" }] } }
  ```
  At 05:30, add `{ "do": "inc", "flag": "rc0530_wait" }` and an `if` for R22 to the reprompt actions.
- **Book calls at 04:44:** `background` minute triggers at 347, 351, 355, 360 and 364, each with a 6 s timed choice.
  - Guard each with `{ "not": { "flag": "writing" } }`.
  - Set `writing` before the trace, and `stopSound` the C line when the name is written.
  - Overlapping choices now wait their turn instead of cancelling each other.
- **When to use `"background": true`:** knock runs, overhead passes, the 01:58 drain, beacons, chat bursts and the
  CCTV re-enactment.
  - It runs concurrently and never delays other triggers.
  - Stop it with `{ "do": "cancel", "trigger": "knock_run" }`.
  - Put story-critical `set`s first: a save can cut a background trigger short.
  - Avoid `doc` and `trace` in a background trigger: they open over whatever the player is doing.
  - When a run ends early (`cancel`, an ending, 回到标题), the choice, trace, document or hour card it waits on is
    closed. A dismissed choice runs neither an option nor `onTimeout`, and it never holds up the next choice.
- **Queue hygiene:**
  - open documents through the hotspot `doc` field or a close-up, not a `doc` action inside hotspot actions;
  - give hotspot choices a `timeout`;
  - keep reply actions short.
- **In-world chips** are choices:
  - for 嗯，三〇二的, use a timed choice with `onTimeout`;
  - split V13 into V13a and V13b around the [三〇二的] choice, and give that choice a timeout;
  - 照着写 / 放回去 and 躺下 are hotspot choices.
- **Writing from memory:** `{ "do": "trace", "text": "许静", "fade": true, "actions": [ … ] }`.
- **The 23:30 check:**
  - lying is a close-up view (V_302_LYING, from the crop tool) with enter and leave triggers on `lying`;
  - the check is a cutscene minute trigger at `after: 30`, guarded by `hour 23:00`;
  - the soft-cap version is a condition trigger on `chapter`.

### 8.4 Hour card
The hour-change sequence, the same every time:
```json
"hour_change_0100": [ { "do": "set", "flag": "pipes_off", "value": true }, { "do": "silence", "dur": 4 },
  { "do": "sound", "sound": "EL_PA_CRACKLE", "pa": true }, { "do": "card", "text": "一点", "hand": "print" },
  { "do": "chapter", "hour": "01:00" }, { "do": "set", "flag": "pipes_off", "value": false }, { "do": "timer", "id": "stuck" } ]
```
- The card texts are 二十三点·熄灯 / 零点 / 一点 / 两点·查寝 / 三点 / 四点四十四 / 五点半·起床铃. Use `sub` for a second line.
- The chapter change autosaves.

### 8.5 Loops and memory
- **game.json:** `"carryOver": ["notes", "marks"]`. `persistentFlags` lists `bed6_warmed`, the `zn1…zn6` pencil lines
  and the `mem_*` facts.
- **What resets:** record flags (`record_held`, …) and erasure reset on their own, because they are not persistent.
- **Memory:** everything seen or kept on an earlier night is remembered. A document's first page can carry
  `{ "text": "记得", "hand": "zn", "align": "right", "size": 0.8, "when": { "remembered": "D_DUTYLOG" } }`.
- **The skip choice** (躺下，等到下一个整点) is offered with
  `{ "all": [{ "loop": { "gte": 1 } }, { "remembered": "<hour essential>" }, { "hour": { "eq": "00:00" } }] }`.
- **Loop-only changes:** echoes, the net from 22:50 and 你还在。 use `{ "loop": { "eq": 1 } }` and similar.

### 8.6 Phone
- **Signal:**
  - set it on the Location (`302`, `c3`: 1; balcony: 2; rooftop: 3; 1F, B1, 4F and 414: 0);
  - the stair half-landing window close-ups get `"signal": 2` on the View;
  - a Variant can override;
  - members: `del` has `"minSignal": 2`, the roommates 1. A message can override;
  - queued messages burst out, in order, when the signal returns;
  - `{ "do": "chat", "message": "PL_CONF", "force": true }` pushes anywhere (Tier 3 and 04:44);
  - test the signal with `{ "signal": { "gte": 1 } }`, for example the late-route "write it in Notes" fallback.
- **Reply chips:**
  ```json
  { "id": "PS_0444", "thread": "P_ST", "from": "st", "text": "老周 你回我一句 随便啥都行",
    "replies": [{ "label": "我在", "message": "PS_ME_0444", "actions": [{ "do": "if", "when": { "flag": "erasure", "gt": 0 }, "then": [{ "do": "inc", "flag": "erasure", "by": -1 }] }] }] }
  ```
  Open the thread with `{ "do": "phone", "open": true, "app": "chat", "thread": "P_ST" }`.
- **Recall:**
  - scripted: `"recalled": true` (G_0217);
  - live: the player's own messages get `"recalledWhen": { "flag": "erasure", "gte": 2 }`.
- **Forum post:** `{ "id": "G302_0020", "thread": "G_302", "from": "wxy", "image": "img/chat/forum_thumb.webp", "doc": "D_FORUM" }`,
  with D_FORUM on paper `screen` and `"sample": "cheng"`.
- **Members and count:**
  ```json
  { "id": "G_CLASS", "name": "高三（3）班", "count": 48, "variants": [{ "when": { "flag": "del_joined" }, "count": 49 }, { "when": { "flag": "del_left" }, "count": 48 }],
    "members": [{ "id": "del", "name": "该用户已注销", "deleted": true, "minSignal": 2, "card": ["加入时间：一九九九年一月二十日", "注销时间：一九九九年一月二十一日"] }] }
  ```
  In G_302:
  `{ "id": "me", "name": "周宁", "variants": [{ "when": { "flag": "erasure", "gte": 1 }, "name": "周□" }, { "when": { "flag": "ending2" }, "name": "该用户已注销", "deleted": true, "card": ["注销时间：二〇一九年一月二十一日"] }] }`.
  Set `"chat.deleted": ""` in strings.
- **Deleted account:**
  - its bubbles use a fixed `time` such as `"1999年1月20日 23:00"`;
  - the twenty 到 are 20 message ids with distinct stamps, separated by `wait 0.4`, in a background trigger;
  - chat and note actions dedupe by id per night, so repeated fragments need distinct ids.
- **Notes:**
  - `"noteSections": [{ "id": "rules", "title": "守则" }, { "id": "files", "title": "文件" }, { "id": "compare", "title": "笔迹对照" }, { "id": "breath", "title": "呼吸" }, { "id": "q", "title": "问题" }, { "id": "album", "title": "相册" }]`;
  - notes: `{ "id": "N_BR_1", "title": "李佳怡", "section": "breath", "hand": "zn", "text": "慢，鼻子里轻轻哨响" }`;
  - docs: `"section": "files"`;
  - auto-photos are a `docClosed` trigger that does `notify` 已拍下：宿舍守则 plus a `note` in section `album`.
- **Clock and battery:**
  - lock-screen strings: `"phone.date": "1月20日 星期日"`, `"phone.date.next": "1月21日 星期一"`;
  - battery: `"battery": [64, 41]`.
- **Calls:** `{ "do": "phone", "ring": true, "caller": "孙婷" }`, then `wait`, `ring: false`, and a `say` with `fx: phone`.

### 8.7 Documents
- **Hands:** the `hand` ids are print, han, cheng, book, xu and zn. Use fonts that `npm run fonts` can subset; `cheng`
  uses Xiaolai only if C23 added it.
- **Positioned blocks:**
  - `{ "id": "r_hanA", "text": "宿管凌晨两点不会查寝。…", "hand": "han", "color": "#27408b", "at": [0.56, 0.33], "width": 0.4, "rotate": -2, "markable": true }`;
  - tape lines: `"fx": ["tape", "pencil"]`;
  - book print: `"fx": ["offset"]`;
  - the stamp: `{ "text": "已转学　一九九八年十二月", "hand": "print", "color": "#b0302a", "rotate": -18, "at": [0.46, 0.42], "size": 1.4 }`.
- **Visibility and marks:**
  - lines appear by hour through `when`;
  - 韩's embossing uses `lightOnly: true`;
  - pencil marks persist and carry over.
- **笔迹对照:**
  - mark sample docs with `"sample": "<hand id>"`: D_ESSAY xu, D_DUTYLOG han, D_FORUM cheng, D_CUOTI zn;
  - the compare UI appears once the player holds a sample;
  - react with `{ "id": "cmp_xu1", "on": "compare", "target": "r_xu1|D_ESSAY", "actions": [{ "do": "set", "flag": "xu_hand_matched", "value": true }, { "do": "note", "note": "N_CMP_XU1" }] }`.
- **Layout types:** ledgers use TAB-separated cells. Long documents (the red notebook) are one entry per page.

### 8.8 Endings
```json
"endings": {
  "counted":  { "heading": "应到六人", "lines": [{ "text": "一九九九年一月二十日　三〇二　应到六人　实到六人", "hand": "han", "color": "#27408b", "write": true }, "这件事从来没有被记下来。", "现在记下了。"] },
  "erased.a": { "heading": "查无此人", "lines": ["二〇一九年一月二十一日　三〇二　应到四人　实到四人", "周宁？", "查无此人。"] },
  "erased.b": { "heading": "查无此人", "lines": ["二〇一九年一月二十一日　三〇二　应到五人　实到五人", "她被点到了。你没有。"], "voice": "X11", "voiceAt": 5 },
  "loop":     { "heading": "又是熄灯", "lines": ["应到六人，实到五人。", "又一个大寒。"] }
}
```
- Trigger an ending with `{ "do": "ending", "id": "erased", "variant": "b" }`.
- Credits show unless `"credits": false`, and never for `loop`.
- The 05:30 evaluation is an `if` chain. Ending 1's door stays playable because the final trigger is not a cutscene.

### 8.9 Visuals
- **Variants:**
  - every matching variant applies in order, and the later one wins;
  - build each state combination as one full-frame composite, and order the list base → … → endings;
  - `dark` replaces the whole DarkSpec, so restate `ambientMask` and `level`;
  - `"overlayClip": null` removes a base overlay;
  - `"fade": 0` is a hard cut (breaker clunk, JS3 frames), `"fade": 6` is a slow melt (JS2 palms), and the default is
    0.45 s.
- **Exit actions:** they no longer change the departure picture, so loop-lap flags can be set in the exit's `actions`.
- **Per-floor stair views:**
  - make V_ST_DOWN_6F…1F, V_ST_UP_* and V_ST_GATE_*, reusing the same stills, each with its own floor text, exits,
    turns and sounds;
  - a compressed descent is a cutscene `goto` chain with a retimed clip, such as `T_ST_DOWN_FAST` with
    `derive: { "retimeOf": "T_ST_DOWN" }`.
- **Story turns with a clip:** use a lap variant's `addExits` over the turn zones (`area [0,0.88,1,1]` and the side
  strips) with `clip: "S_TURN"`, and fire JS1 from `{ "on": "exit", "target": "turn_back" }`.
- **Layers** (at most 8 per view state; variants upsert by id):
  - **exit sign:** `{ "id": "x2", "kind": "light", "rect": [0.47,0.17,0.53,0.22], "color": "#3cff8c", "glow": 0.35 }`.
    The lap variants upsert it with `"pattern": "flicker", "rate": 7`, then `"pattern": "dead"`;
  - **23:30 beam sweep:** `{ "id": "beam", "kind": "light", "shape": "ellipse", "rect": [0.05,0.25,0.30,0.70], "to": [0.62,0.18,0.90,0.62], "dur": 6, "color": "#fff2d8", "glow": 0.15, "when": { "flag": "check2330", "eq": "sweep" } }`;
  - **PA mic light:** `{ "id": "mic", "kind": "light", "shape": "ellipse", "rect": [0.71,0.42,0.73,0.44], "color": "#ff2a1a", "glow": 1.2, "when": { "hour": { "gte": "04:44" } } }`;
  - **JS3 strobe:** `{ "id": "strobe", "kind": "light", "pattern": "strobe", "rate": 10, "strength": 1.4, "in": 0, "out": 0 }`;
  - **snow:** `{ "id": "snow", "kind": "snow", "rect": [0.30,0.12,0.72,0.55], "wind": 0.7 }`, with a 01:00 variant that
    upserts `"wind": 0` (and `loop: null` freezes the tree);
  - **steam:** `{ "id": "steam", "kind": "steam", "rect": [0.40,0.34,0.47,0.52], "strength": 0.6 }`;
  - **dust:** `{ "id": "dust", "kind": "dust" }` on 4F, 414 and B1 views;
  - **frost creep:** `{ "id": "frost", "kind": "frost", "rect": [0.30,0.80,0.75,0.98], "from": "top", "in": 8, "when": { "flag": "frost_creep" } }`.
  - Every layer needs an `id` (the variant upserts and the ramps are keyed by it).
- **Text:**
  - door-card fades are `addText` upserts with an `rgba` colour, and □□ is a text swap;
  - fog writing: `"reveal": 2.5, "effect": "fog"`;
  - carved bunk tag: `"effect": "scratch"`;
  - banner cloth: `"bg": "#a3201c"`;
  - emissive text: `"effect": "glow"`.
- **Dark corridors and stairs:** `"dark": { "mode": "shader", "ambientMask": "…", "level": 0.9, "glow": 0.6 }`, so signs
  stay lit through clips.
- **Light-only:**
  - LT_ images keep their alpha now; make them as cut-outs, and condition them off when another variant is shown;
  - `needsLight` hotspots work inside the beam, inside an ambient mask, or inside an active `light` layer.
- **Graded dark reuse:**
  `{ "id": "T_DOOR_IN_G", "kind": "transition", "file": "assets/video/t_door_in_g.mp4", "duration": 2.4, "derive": { "gradeOf": "T_DOOR_IN", "grade": { "exposure": -2.4, "saturation": 0.35, "tint": [0.85,0.95,1.15], "fadeOut": 0.6 } }, "endFade": 0.6 }`.
  - Trimmed lap: `{ "derive": { "retimeOf": "T_C_WALK_W", "trim": [0, 1.6] } }`.
  - Chains such as a grade of a trim are fine.
- **Crops** (`assets/crops.json`, then `npm run assets:crops`):
  - `{ "id": "C_BOARD", "from": "V_C_WEST", "rect": [0.10,0.20,0.40,0.50] }`;
  - the lying view: one entry per V_302_WINDOW variant still and DRK still, with `"overlay": "TX_CURTAIN"`, mirroring
    the parent's variant conditions;
  - masks use `"dir": "depth"`.
- **Preload:**
  - `"preload": ["assets/img/c_glass_palms.webp", "gs_palm_slam"]` on C_GLASS;
  - `"addPreload": ["S_TURN", "gs_flare_stinger", "D01"]` on the lap-2 variant;
  - trigger clips, images and sounds on the current view, location, hotspots and exits are warmed automatically.
- **Jump scares:**
  - `jumpScare.sound` is not PA-routed, so add `{ "do": "sound", "sound": "m_exercise", "pa": true }` for JS3;
  - a jump scare with no clip and no image adds a white flash;
  - `effect.dur` is in seconds now (the fix makes `"dur": 2` last 2 s).
- **Breath puffs:**
  `{ "id": "breath_puff", "on": "condition", "once": false, "background": true, "when": { "all": [{ "timer": "breath", "gte": 6 }, { "flag": "erasure", "lt": 2 }] }, "actions": [{ "do": "effect", "kind": "breath" }, { "do": "timer", "id": "breath" }] }`,
  with the `breath` timer started at the night's start. A save keeps the condition-edge memory (`state.condEdges`), so
  a save taken just after the timer passed 6 s, before the next check, still puffs and resets after 继续.

### 8.10 Audio and state conventions
- **Tension** is 0..1 everywhere (DESIGN 7 → `0.7`).
- **Enums** are string flags. Sets are one boolean per member. `erasure` +1 is capped with an `if lt 3`.
- **1999 sounds and close voices:**
  - `{ "id": "fs_slipper_1999", "files": [ … ], "bus": "sfx", "reverb": 0 }`, with the tape hiss baked into the file;
  - Y01–Y03, D01 and E01/E02 have `"reverb": 0`;
  - X09 has `"at": { "az": 100, "dist": 0.4 }, "reverb": 0.08`.
- **Voices through materials:**
  - X03–X06 `"fx": "glass"`;
  - V13 and V15 `"fx": "curtain"`;
  - V10 and A01/A02 `"fx": "muffled"`;
  - X08 `"fx": "speaker"`;
  - `occlusion` fine-tunes any of them.
- **Labels:** `"label": "韩姨（广播）"` on real roll-call lines and `"label": ""` on book calls and echoes. Keep
  `speaker` for casting.
- **Captions:** `"caption": "〔咔哒〕"` on GS_TALLY_CLICK captions it when a story `sound` action, a jump scare or a clip
  cue plays it (subtitles on, no voice line showing). Sounds the audio engine schedules by itself are never captioned:
  location ambience and one-shot pools, view sound placements, footsteps and the UI clicks (`turn`, `ui_*`). To
  caption one of those moments, play the sound from a trigger.
- **Moving sources:**
  - overhead steps: `{ "do": "sound", "sound": "fs_cotton_limp_pass", "at": { "az": 270, "el": 70, "dist": 4 }, "to": { "az": 90, "el": 70, "dist": 4 }, "move": 14, "occlusion": 0.95 }`;
  - the swell: `{ …, "to": { "az": 0, "el": -10, "dist": 8 }, "move": 8, "fadeIn": 8 }`;
  - the 05:30 bell with scares off: `"fadeIn": 2`;
  - D01 through the player: a VoiceLine with `at`, `to` and `move`.
- **The sixth breath in step with the player's:**
  `{ "sound": "gs_shiver_sync", "at": { "az": 225, "el": 25, "dist": 3 }, "tension": [0.7, 1], "sync": "breath" }`.
- **Footsteps:**
  - clips whose cues carry steps set `"footsteps": false` (all T_ST_*);
  - surfaces are `dust` (4F, 414), `wet` (水房) and `snow` (outside), and each needs a `step_<surface>` sound;
  - the optional `turn` sound plays on every turn, and the optional `player_breath_tense` sound gets crossfaded in.

### 8.11 Limits and rules (checklist)
- **Per view state:**
  - at most 1 loop and 1 overlay;
  - at most 4 clip exits or hotspot clips;
  - at most 8 layers.
- **Audio:** at most 3 `stream: true` beds per location.
- **CCTV:** at most 2 animated feed overlays at once. Feed stills are built at 1024×768.
- **Text:** no Latin letters anywhere visible. New UI strings must be defined in `game.strings` so the font subset gets
  their glyphs:
  - `phone.noService` 无服务, `phone.date.next`;
  - `chat.members` 群成员（{n}）(the UI puts the member count in `{n}`; `{数}` works too, and without a placeholder
    "（n）" is appended). `{n}` is the one placeholder the Latin lint skips, and only in `game.strings`;
  - `compare.toggle` 对照, `compare.same` 像是同一个人写的。, `compare.diff` 不是一个人的字。;
  - `cctv.noSignal` 无信号.
- **Dev presets:** `"sequences": { "dev.03:00": [ …flags…, { "do": "chapter", "hour": "03:00" }, { "do": "goto", "view": "V_302_RIGHT" }] }`
  run automatically on a dev hour jump.

### 8.12 CCTV
- **Feeds:** one per state, with exclusive `when` clauses, pointing `view` at C_CCTV and giving each its own `still`.
- **Stamps:**
  - 1999: `"stamp": { "date": "1999-01-20" }`;
  - the 04:44 flicker: `"stamp": { "date": "2019-01-20", "alt": "1999-01-20", "altEvery": 0.7 }`;
  - the DVR replay: `{ "id": "ch2_replay", "name": "通道2　回放", "view": "C_CCTV", "still": "assets/img/feed_c3.webp", "channel": 2, "stamp": { "date": "2019-01-20", "minute": 180 }, "when": { "hour": { "gte": "03:00" } } }`.
- **Channel 4:** `"noSignal": true` until 04:44.
- **Split monitor:** `"cctvLayout": "split4"` on C_CCTV and `"channel": 1..4` on feeds. Without renderer support it
  falls back to cycling.
- **Re-enactment:** use a feed whose `overlayClip` is the clip, and a background `cctvFeed` trigger that sets and clears
  the flag. Avoid `playClip` in CCTV mode: it plays full frame over the monitor (a split overview collapses to the
  monitor scene, under a burst of static, until the clip ends), not inside a quadrant.
- **Feed text:** feeds ignore view hotspots and scene text, so composite feed text such as the banner into the feed
  still.

---

## 9. Coordination
1. **C0 lands first.** WP-PRES starts at once against §2–§3. If C0 isn't there yet, it may paste that text verbatim
   (the identical text merges cleanly).
2. **File ownership is strict** (the "Owns" lines above). The only shared files are schema.ts and contracts.ts, and
   only WP-CORE edits them.
3. **Each package keeps its own tests green.** `npm run typecheck`, `npm test` and `npm run check:content` must pass
   on the sample after every merge.
4. **Cross-package behaviour is tested against stubs** on each side. After both packages merge, WP-CORE extends
   `tests/e2e/smoke.mjs` with:
   - a hold and its release;
   - an hour card;
   - a realtime HUD clock;
   - a reply chip;
   - a `ui:doc` reread;
   - a layer-only re-resolve;
   - a CCTV stamp flip.
5. **Reports:** each package lists every schema and contract use, plus any deviation, in its report file.

---

## WP-CORE implementation notes

All of C0–C25 are implemented. `npx tsc --noEmit`, `npm test` (32 files, 507 tests, after the review fixes),
`npm run check:content` and `npm run build` pass. The sample content is unchanged, still validates, and has no new
warnings. In the browser (Playwright Chromium, iPad 1180×820 with touch), `tests/e2e/smoke.mjs` (dev and production),
`tests/core/game.e2e.mjs` and the new `tests/e2e/additions.e2e.mjs` pass.

These notes are WP-CORE's package report (§9.5): there is no separate `docs/reports/engine-additions-core.md`. The
schema and contract uses are listed under "Schema and contract uses (§9.5)" below, the deviations under "Deviations
from the plan", and the fixes made after the review under "Review fixes" at the end of this document.

### What was built, by item

| Item | Where | Notes |
|---|---|---|
| C0 | `src/content/schema.ts`, `src/core/contracts.ts` | §2 and §3 applied verbatim. The header comment and the `Trigger.once` comment are fixed. Stubs are extended (`tests/core/stubs.ts`). |
| C1 | `clock.ts` (`MIN_MINUTE`, `formatClock`, `cctvStamp`), `state.ts` (`startMinute()`, freshState, normalize), `story.ts` `setMinute` | `setChapter('23:00')` treats the prologue minutes (−120…−1) as inside the first chapter, so it does not snap the clock to 0. |
| C2 | `game.ts` `takeExit` / `useHotspot` / `closeupAdvance`, `story.ts` idle accumulator, `capMinute()` | Exit advances are deterministic. The idle advance pauses during cutscenes. |
| C3 | `story.ts` `hold` action, `enterChapter`; `state.ts` | |
| C4 | `conditions.ts`, `story.ts` `evaluate` | |
| C5 | `story.ts` timers, `timer` action, condition triggers, 4 Hz scan, `markCondDirty`; `conditions.ts`; `state.ts` | One reusable `ConditionContext`. `chapter` and `night` cannot be stopped (warning). |
| C6 | `story.ts` `dispatchBackground` / `runBackground` / `RunCtx`, `cancel` action | Background runs start on a microtask after dispatch, so the code that raised the event finishes first. |
| C7 | `story.ts` `choice` + reprompt; `game.ts` `choice` (`choiceChain`) | The reprompt loop runs under its own cancel token, which stops the moment the choice resolves: an in-flight reprompt `say` is abandoned, though the audio itself still needs `stopSound`. |
| C8 | `story.ts` `card`; `game.ts` `card` | `modal++` while the card shows. Without `ui.card` it falls back to a subtitle. |
| C9 | `story.ts` `clock` → `onStateChange('minute')`; `game.ts` `updateHudClock`, pause reasons (`ui:pause`, `visibilitychange`) | |
| C10 | `state.ts` `freshState(game, prev, keepPersistent)` | |
| C11 | `resolve.ts` signal; `story.ts` `setSignal`; `game.ts` `applySignal`, `chat(id, force)`, `flushChatQueue` | |
| C12 | `game.ts` `onChatReply`, `chatView`, `refreshChat`, `onUiDoc`; `resolve.ts` `resolveThreads` | |
| C13 | `game.ts` `notesList`, `refreshNotes`, `openDoc` (samples / compares), `onCompare` | |
| C14 | `game.ts` `ending(id, variant)` | |
| C15 | `game.ts` `effect`, `jumpScare`, `ending` (milliseconds); `subtitle`; `say` label; `showCaption`; turn sound | |
| C16 | `resolve.ts` (`overlayClip: null`, layers, preload, `layersKey`, `variantTransition`, `visualKey`); `game.ts` `reresolve`, `takeExit` (`navCount` around exit actions), `arrive` revisit; `story.ts` `setView(id, { revisit })` | |
| C17 | `graph.ts` `storyMedia`; `preload.ts` | |
| C18 | `game.ts` (footsteps, battery, sound opts, trace / phone opts, move focus); `resolve.ts` `clipRef` (`endFade`); `zones.ts` `areaFocus` | |
| C19 | `game.ts` CCTV section (`feedLabel`, `feedKey`, `channelFeeds`, `cctvTap`, `back`) | |
| C20 | `devhooks.ts` `setMinute` (≥ `MIN_MINUTE`), `run`, and an extra optional `canAct()` | |
| C21 | `scripts/lib/walk.ts`, `lint.ts`, `integrity.ts` (`collectConditions`, `walkCondition`), `refs.ts` | |
| C22 | `scripts/lib/clips.ts` (`grade` op), `ph-video.ts` (`derivedFilter`, `renderDerived`, `ffmpegHasExposure`), `placeholders.ts`, `build-assets.ts`, `framematch.ts`; `game.ts` `cuesOf` | |
| C23 | `scripts/lib/build-media.ts` (`imageTarget().alpha`, feed 1024×768), `ph-images.ts` (transparent light-only placeholders), `scripts/lib/crops.ts` + `scripts/build-crops.ts`, `npm run assets:crops`, `scripts/lib/fonts.ts` (Xiaolai) | |
| C24 | `tests/core/runner.ts`, `tests/playthroughs/00_sample.json` (`real` step) | |
| C25 | `story.ts` header, `docs/ARCHITECTURE.md` (runtime flow, clock rules, UI bus events), `scripts/README.md` (crops, derive grade / trim, alpha roles) | |

New tests:
- `tests/core/`: `schema.test.ts`, `state-additions.test.ts`, `story-additions.test.ts`, `game-additions.test.ts`,
  `resolve-additions.test.ts`, `preload.test.ts`, `devhooks.test.ts`, `story-runner-additions.test.ts`;
- `tests/tools/`: `integrity-additions.test.ts`, `additions.test.ts`, plus a crop case in `scripts.int.test.ts`;
- browser: `tests/e2e/additions.e2e.mjs` and its page `tests/e2e/pages/additions.{html,ts}`.

### Exact usage (beyond §8)

- **Condition triggers.** They ignore `target`; the engine addresses them by id. `emit('condition', id)` fires one by
  hand (for dev use).
- **Background triggers.** `story.backgroundRuns()` lists the running ids (for dev panels).
- **Clock.** `story.capMinute()` returns the minute that capped advances stop at.
  - `{ do: 'time', add: n, cap: true }` with n ≤ 0 is a plain backward move, not a capped advance.
  - `{ do: 'time', minute, cap: true }` clamps only forward moves.
- **Signal.**
  - `StoryRuntime.setSignal(bars, { silent: true })` updates the signal and re-seeds the `once: false` condition
    edges. Game calls it at session start with the saved view's signal, so a restored signal never counts as an edge
    on 继续.
  - Once a defined signal has been shown, moving to a place where signal is unset everywhere sets the phone to 4 bars.
    A night that never defines signal never touches the phone.
- **CCTV split.** Quadrants are row-major (channel 1 top left, 2 top right, 3 bottom left, 4 bottom right).
  - The overview marks every shown feed seen and emits `cctvFeed` for each one.
  - A `cctv` action with a feed that has a channel opens zoomed into that channel.
  - Hints outline the occupied quadrants.
- **Story pause at session start.** `beginSession` keeps the story paused until the first picture is up and `start` /
  `enterView` are queued, so condition triggers never run ahead of them.
- **Runner.**
  - `{ "signal": null }` returns to the views' own signal.
  - A pending timed choice times out during `real` steps.
  - `HeadlessRunner` exposes `cards`, `sounds` and `endingVariants`.
- **Crops.**
  - `assets/crops.json` may be a list or `{ "crops": [...] }`. It accepts `aspect` and `notes` (the format of the
    older `scripts/crops.ts`) as well as `dir` and `overlay`.
  - Flags: `--only C_A,C_B`, `--strict` (a missing source is an error instead of a skip), `--force`, and
    `--no-depth`. By default an image crop also cuts the matching raw depth map, if there is one, with the same rect
    (greyscale) into `assets/src/assets/depth/<id>.png`. This mirrors a feature the asset pipeline added to its
    `scripts/crops.ts`.
- **Xiaolai font.** Name the hand font `"XiaolaiSC"`; `npm run fonts` fetches it through the npm fallback
  (`@proj-airi/font-xiaolai`, a complete 22 MB OFL TTF). The CDN URLs are blocked in this container, but npm works.
- **Halting.** `StoryRuntime.halt()` stops every running sequence (foreground, background, choice reprompts) at its
  next await and drops queued events; the state is kept and the epoch increments. `Game.ending()` calls it as the
  ending starts (before `audio.stopAll`) and `quitToTitle()` after its save, so nothing plays, opens a choice or moves
  the player behind the ending card or on the title screen.
- **Cancel signal for blocking UI.** `StoryHost` (story.ts) gives `choice`, `trace`, `doc` and `card` an extra optional
  last argument `{ cancel }` (`HostCallOpts`): a promise that resolves when the run that made the call ends early
  (epoch change, `cancel`). Game then drops a waiting choice without showing it, or dismisses what is on screen through
  the new optional `UI.dismiss(kind)` (the latest UI call of a kind owns the screen). Without `UI.dismiss` the call
  still returns at once (−1 for a choice), and the next call of that kind replaces the stale UI.
- **Condition-edge memory in saves.** `serialize()` writes `GameState.condEdges` (the `once: false` condition triggers
  last checked true; omitted when the content has none), and `load()` restores it. A silent `setSignal` now re-seeds
  only the `once: false` triggers whose value the signal change flips.
- **Session start.** The `'starting'` pause reason holds the story paused from `beginSession` until the first picture
  is up; `ui:pause` and visibility changes cannot lift it.
- **Dev minute placement.** `StoryRuntime.placeMinute(m)` moves the clock without firing anything (no minute or chapter
  triggers, no chapter change); `DevHooks.setMinute` uses it after the chapter jump of a backward move.

### Deviations from the plan

- **`addLayers` merges fields.** A variant layer with an existing id is merged field by field over it instead of
  replacing it. That is what §8.9 relies on ("upserts `wind: 0`", "upsert it with `pattern: flicker`"). A variant
  cannot unset a field, but it can set `pattern: 'steady'`, for example.
- **Crop tool.** While I was working, the asset pipeline committed `scripts/crops.ts` and pointed `assets:crops` at
  it. I made `scripts/build-crops.ts` a strict superset: the same input format and flags, plus `dir`, `overlay`, the
  built-file fallback and up-to-date stamps. `assets:crops` now runs `build-crops.ts`, and `scripts/crops.ts` is left
  untouched for the lead to delete. That agent kept editing `scripts/crops.ts` toward the same format, so the two
  tools must be merged into one. The current `assets/crops.json` (14 entries) validates under `build-crops.ts` with
  no errors.
  - Behaviour differences from the old tool:
    - without `aspect`, a non-4:3 rect is an error (the plan's rule);
    - ids are not forced to `C_*` (the lying view is `V_302_LYING`);
    - both width warnings are kept (< 0.285 and < 0.43).
- **The §9.4 smoke additions are a separate script.** They live in `tests/e2e/additions.e2e.mjs` instead of
  `smoke.mjs`. `smoke.mjs` derives its route from `content/` and also runs on the production build. The additions
  need beats the sample does not have (a reply chip, a layer, a CCTV stamp), so their page injects them into the
  bundled sample content (dev server only).
  - Run: `npx vite --config tests/dev/vite.e2e.config.mjs --port <p> --strictPort --bypass-lock`, then
    `node tests/e2e/additions.e2e.mjs http://127.0.0.1:<p>`.
- **Exposure fallback.** The `exposure` fallback is `eq=brightness=(2^EV − 1)/2`, a rough additive stand-in used only
  on an ffmpeg without the `exposure` filter. The local ffmpeg 6.1 has it.
- **Fades and the fit.** Fade times are scaled into the pre-fit timeline when the derived clip is retimed to
  `duration`, so they land on the final duration even though "fitting stays last".
- **Light-only crop position.** Light-only images are built with a centre crop (other stills use `attention`), so a
  cut-out registers with its still.
- **Tools fixture.** It gained a `step_tile` sound, because of the new "surface without a step sound" warning, and its
  asset counts went up by one.
- **Extras beyond the plan:**
  - integrity reports an unknown `phone.thread` and an unknown `cancel` trigger as errors;
  - it warns about malformed `compare` targets and errors on unknown `compare` sample docs;
  - an `endings` key that is not `<id>` or `<id>.<variant>` is warned about;
  - `DevHooks.canAct()` was added (for tests).

### Known limits

- A save can capture a background run halfway (as designed).
- A save written before `condEdges` existed seeds `once: false` condition triggers with their current value on load
  (the old behaviour), so a rise that was not checked yet when it was saved is lost.
- Condition checks run at 4 Hz plus once per microtask after a change. Changes inside one synchronous block coalesce,
  so a condition that goes true and back to false within it produces no edge.
- A fresh night seeds `once: false` condition triggers with their current value, so one that is already true at the
  start of the night fires only after it falls and rises again.
- The runner's chat queue delivers without the 0.6 s spacing. The runner ignores `wait` durations, and reprompts run
  only between steps.
- CCTV labels tick from the stamp computed when the feed is shown. A game-minute change while watching does not
  re-stamp until the feed is re-shown.
- Existing light-only placeholders in `public/` are not transparent until `npm run placeholders` regenerates them
  (their signature changed). This makes no functional difference.

### Schema and contract uses (§9.5)

WP-CORE wrote §2 and §3 into `schema.ts` and `contracts.ts` (C0). Its own code uses them as follows.
- **Schema (`src/content/schema.ts`).**
  - Conditions: `at`, `timer`, `signal`, `remembered` (`conditions.ts`, `story.ts` `evaluate`).
  - Actions: `hold`, `timer`, `card`, `cancel`, `choice.reprompt`, `chat.force`, `sound.reverb` / `to` / `move` /
    `fadeIn`, `trace.fade`, `phone.thread` / `caller`, `ending.variant`, `time` with negative minutes and `cap`
    (`story.ts`, `game.ts`).
  - Triggers: `on: 'condition'`, `on: 'compare'`, `background`; `Trigger.once` (`story.ts`).
  - Game: `start.minute`, `clock` (`exit`, `pushStep`, `closeup`, `holdBefore`, `idleSec`), `battery`, `carryOver`,
    `endings` (`EndingSpec`, `EndingLine`), `noteSections`, `strings` (`state.ts`, `game.ts`).
  - Views and variants: `signal` (location / view / variant), `layers` / `addLayers`, `fade`, `preload` /
    `addPreload`, `overlayClip: null`, `cctvLayout`, `backClip` (`resolve.ts`, `preload.ts`, `game.ts`).
  - CCTV feeds: `stamp` (`FeedStamp`), `channel`, `noSignal`, `overlayClip`, `still` (`game.ts`).
  - Clips: `derive.gradeOf`, `derive.trim`, `grade`, `endFade`, `footsteps`, `cues` (`game.ts` `cuesOf`,
    `resolve.ts` `clipRef`, `scripts/lib/clips.ts`, `ph-video.ts`).
  - Sounds and voice: `Sound.caption`, `VoiceLine.label` (`game.ts`); the rest passes through to audio.
  - Documents, chat and notes: `Doc.sample`, `Doc.section`, `DocBlock.id` (marks, compares), `ChatMessage.minSignal`
    / `replies` / `recalledWhen` / `doc`, `ChatMember.minSignal`, thread and member `variants`, `Note.section`
    (`game.ts`, `resolve.ts`).
  - Tools: every new field is walked by `scripts/lib/walk.ts`, `refs.ts`, `integrity.ts` and `lint.ts` (C21).
- **Contracts (`src/core/contracts.ts`).**
  - `GameState.hold`, `timers`, `memory`, `chatQueue`, `replies`, `compares` and, added after the review,
    `condEdges` (`state.ts`, `story.ts`).
  - `ResolvedView.signal`, `layers`, `preload`, `feeds`; `ResolvedLayer`; `ResolvedClipRef.endFade`; `CctvFeedView`
    (`time`, `timeAlt`, `altEvery`, `noSignal`, `overlay`) and `Renderer.setCctv(… split)`, `cctvSplit`.
  - `Renderer.showView(view, style, { fadeMs })` and `move(to, style, { focus })`.
  - `AudioEngine.play(id, SoundOpts)`; `ActionHost.sound(…, opts)`, `chat(id, force)`, `trace(…, opts)`,
    `phone(…, opts)`, `ending(id, variant)`, `card`.
  - `UI.card`, `setHudClock`, `trace(…, { fade })`, `showEnding(…, EndingOpts)`, and, added after the review, the
    optional `dismiss(kind)`; `PhoneApi.open(app, thread)`, `setNotes(notes, NotesMeta)`, `ring(on, caller)`,
    `setSignal`, `updateThreads`; `DocContext.samples` / `compares` / `onCompare`; `CompareSample`.
  - Bus: `ui:pause`, `ui:doc`, `ui:chatReply`.
  - Core-internal (not contracts): `StoryRuntime.capMinute`, `setSignal`, `backgroundRuns`, `signal`, and after the
    review `halt` and `placeMinute`; `StoryHost`'s `HostCallOpts`; `DevHooks.setMinute`, `run`, `canAct`.

## WP-PRES implementation notes

All of P1–P12 are implemented. `npx tsc --noEmit`, `npm test`, `npm run check:content` and `npm run build` pass, and
the sample content is unchanged. In the browser (Playwright Chromium, iPad 1180×820 with touch, Vite with
`--bypass-lock --strictPort`), the new suites and the existing module suites pass:
- new: `tests/render/additions.e2e.mjs`, `tests/ui/additions.e2e.mjs`, `tests/dev/additions.e2e.mjs`;
- existing: `tests/render/render.e2e.mjs`, `tests/ui/ui.e2e.mjs`, `tests/audio/audio.e2e.mjs` and `tests/dev/dev.e2e.mjs`;
- WP-CORE's cross-package `tests/e2e/additions.e2e.mjs` also passes against this renderer and UI.

WP-PRES did not edit `schema.ts` or `contracts.ts`; it codes against the C0 text. These notes are the package report
(§9.5), so there is no separate `docs/reports/engine-additions-pres.md`. A WIP commit made by someone else (1d7bb1b)
captured part of the render work while it was in progress. WP-PRES made no commits.

### What was built, by item

| Item | Where | Notes |
|---|---|---|
| P1 | `render/director.ts` `showView(view, style, { fadeMs })`, `swapTo`; `render/math.ts` `fadeMsOf` | `fadeMs` 0 with `'fade'` is a cut. The same-picture path updates text and layers in place. The DOM backend draws the Director's mix, so it honours `fadeMs` too. |
| P2 | new `render/layers.ts` (`LayerSet`, `layerAlpha`, `patternIntensity`, `layerRect`, `packLayers`); `scene.ts` (`SceneSpec.layers`, `Scene.layers`); `shaders.ts` (`uLCount/uLRect/uLCol/uLP`, snow / steam / dust / frost fields, light pass); `webgl.ts`; `gl.ts` `f4v` | A new picture of the view on screen inherits the running layer states (`viewScene`). `isLit` also checks `LayerSet.lightAt` (> 0.5). |
| P3 | `render/text.ts` (`textGroup`, `textClass`, `cssColor`, reveal), `styles.ts` (`r7-fx-*`) | A third DOM group (`r7-text-glow`) holds the emissive text and has no mask. |
| P4 | `shaders.ts` `uGlow`; `scene.ts` `glowOf`, `darkOf().glow`, `DarkRamp.fromGlow/toGlow`, `rampDarkness` | |
| P5 | `render/cctv.ts` (`StampClock`, `splitViewport`, `CctvSplitLabels`, `CctvLabel.show(…, timeAlt, altEvery, noSignal)`); `director.ts` `setCctv`, `cctvSplit`, `overlayOn`; `webgl.ts` `renderSplit`; `shaders.ts` `uNoise` | |
| P6 | `director.ts` `endFadeMs`, walk focus (`focusUv`, `zoomOffset`, `DisplayState.radialC`, `uRadC`) | |
| P7 | new `audio/voice.ts` (`voiceRouting`); `audio/math.ts` (`soundSendLevel`, `glidePolar`, `breathSyncOffset`, `tenseBreathMix`); `chain.ts` (`glide`, `currentPolar`, `fadeAt`); `engine.ts` (`play`, `spawn`, `spawnVoice`, `glassFx`, `startLayer` sync, tick); `tension.ts` (`breathClock`, `player_breath_tense`) | Voice preload already existed and is now covered by tests. |
| P8 | `ui/index.tsx` (`card`, `endCard`, `setHudClock`, `setSettingsOpen` → `ui:pause`); `components/Overlays.tsx` `HourCard`; `components/Hud.tsx` `HudClock`, `hudClockVisible`; `ui.css` (choice z 65, HUD clock z 66, card z 78) | |
| P9 | `components/Phone.tsx`; `ui/index.tsx` phone API (`open(app, thread)`, `setNotes(notes, meta)`, `ring(on, caller)`, `updateThreads`, `tapNote`, `chatReply`, `openDocById`); new `logic/notes.ts`; `logic/chat.ts` (`memberCount`, `isGroup`, `threadTitle`, `membersTitle`, `replyTarget`, `upsertMessage`) | |
| P10 | `components/DocReader.tsx`; `logic/layout.ts` (`pageMounted`, `absPlacement`, `fxClasses`); new `logic/compare.ts`; `doc.css` | |
| P11 | `components/Ending.tsx` (`endingLines`, `lineGap`, write lines); `components/Trace.tsx` (`fade`, `TRACE_FADE_MS`); `screens.css` | |
| P12 | new `dev/presets.ts` (`devPresets`, `hourPreset`, `parseMinuteInput`, `runtimeRows`); `dev/ui/JumpPanel.tsx`; `dev/ui/FlagPanel.tsx` (`Runtime`) | |

New tests:
- unit (vitest, Node): `tests/render/additions.test.ts`, `tests/audio/additions.test.ts` (with a fake Web Audio
  context, `tests/audio/fake-audio.ts`), `tests/ui/additions.test.ts` and `tests/dev/additions.test.ts`. The text
  layer is tested against a tiny fake DOM.
- browser: the three `additions.e2e.mjs` suites. Their fixtures are in `tests/pages/ui.tsx`, and the green-sign test
  media are made by `tests/pages/media/gen-additions.mjs`.
- adjusted: `tests/render/render.e2e.mjs` (the beam-mask check skips the glow group) and `tests/ui/logic.test.ts`
  (the Latin check ignores `{…}` placeholders).

### Exact usage (beyond §5 and §8)

**Renderer**
- **Layer show and ramp.** Layers in the list when a scene is created show at once. A layer that appears later
  ramps in with `in`. An `active` flip ramps with `in` / `out` from the alpha it has at that moment (linear). A layer
  missing from a later list fades out with its last `out`.
- **Layer cap.** At most 8 ids are kept: listed ones first, then fading ones.
- **Layer reset.** Turning to another view and back starts that view's layers fresh, so a `to` / `dur` sweep
  restarts.
- **Layer defaults.**
  - tints: light white; snow, steam, dust and frost have soft built-in tints;
  - pattern rates: flicker 9 Hz, pulse 0.6 Hz, strobe 8 Hz;
  - `strength`: light intensity, snow and dust density, steam opacity, frost coverage. Frost grows as its in-ramp
    alpha goes 0 → 1, so `"in": 8` grows it over 8 s.
- **`light` behaviour.**
  - `glow` adds a bloom halo that extends a little past the area.
  - `dead` darkens by 70 % · strength, including under the beam.
  - In a lit view (`dark.mode: 'none'`), a light whose intensity drops below 1 dims its area (flicker, strobe, pulse).
- **`dust` visibility.** Dust shows mostly in the beam, faintly elsewhere (0.08 in the dark, 0.3 in a lit view).
- **`reveal`.** It starts the first time the text is actually visible (after a move or dissolve has settled), and
  plays once per (view id, overlay id) for the life of the renderer, which resets on reload.
- **`effect` presets.** They set a default colour that the overlay's own `color` overrides. `glow` text ignores
  darkness and is never masked; `lightOnly` takes precedence over `glow`.
- **CCTV split.**
  - Quadrants are row-major: index 0 top left, 1 top right, 2 bottom left, 3 bottom right.
  - Each quadrant is the largest 4:3 box in its quarter, with black gaps between them. A `null` entry is black.
  - A `noSignal` quadrant gets its own static. Only the first two quadrants (in index order) that have an overlay
    animate it.
  - `cctvSplit` is a getter: true on WebGL2, false on the DOM fallback.
- **`playClip` while CCTV is on.** A `'base'` clip plays as a full-frame overlay on the monitor and fades out at its
  end; the last frame is not held. `'overlay'` clips also target the monitor. On a split overview the split collapses
  while the clip plays: the monitor scene is drawn full frame with the clip on top, static covers it until the clip is
  fully up (and again as it fades out), the quadrant labels hide, and the quadrants return when it ends
  (`debug().cctv.splitDrawn`).
- **`endFade`.** `0` is a hard cut. The walk `focus` also moves the radial-blur centre.
- **Preload pass.** `preload(paths)` hands its videos to the pool as one ordered pass (`VideoPool.preloadList`). A new
  file takes a free slot or evicts an unpinned entry the pass has not reached yet: first one not listed at all (least
  recently used), else the one listed last. A list longer than the free slots keeps its head (exit and hotspot clips,
  which `planPreload` lists first) and skips its tail; repeating the same list loads nothing.
- **Per-frame cost.** `LayerSet.pack` builds no arrays, tuples or strings per frame: the draw order is cached until the states change,
  and each layer definition's colour and rects are parsed once (cached per `ResolvedLayer` object). CCTV labels
  format a stamp only when its second or phase changes (`StampClock.text` caches).

**Audio**
- **Reverb send precedence.** `play(…, { reverb })` > `Sound.reverb` > the default (positional 1, sfx and voice beds
  0.5, other beds 0). PA routing is always dry.
  - Footsteps use `Sound.reverb`, else 0.55.
  - Voice lines use `VoiceLine.reverb`, else the fx default in the `src/audio/voice.ts` table.
- **Material fx.** They compensate the gain lost to occlusion: glass ×1.45, curtain ×1.15, muffled ×1.7 as before.
- **`to` / `move`.** These need a positional `at`. A `to` without `dist` keeps the start distance. The glide starts
  at the planned start time and follows the shortest arc in azimuth.
- **`fadeIn`.** It ramps from the (delayed) start of the sound.
- **`sync: 'breath'`.** It applies to looping placements. The loop starts at
  `((now − t0) · rate) mod duration` on the breath clock (`TensionSystem.breathClock()`), and the tick keeps its rate
  equal to the player's breath rate.
  - The clock exists only once `player_breath` is a decoded sample. With a synthesised breath, the layer plays
    unsynced.
  - The player's own breath loop now starts on that clock instead of at a random offset.
- **`player_breath_tense`.** When defined, it is crossfaded in (`debugInfo().tension.tense`).

**UI**
- **`ui:pause`.** Open and close are balanced, and nothing is sent while the title is up. 回到标题 sends
  `{ paused: false }` before `ui:menu`. An ending closes Settings through the same path, so `{ paused: false }` is
  sent then (the game ignores it while the ending is up) and the next night's first Settings open pauses again.
- **Endings close the night's modals.** `showEnding` closes an open document, choice (−1), trace sheet and hour card
  before the card appears, so none of them survives into a loop night.
- **`dismiss(kind)`.** The optional `UI.dismiss('choice' | 'trace' | 'doc' | 'card')` closes that kind of modal now,
  resolving its promise as a timeout / close would. The game calls it when the story run that opened it has ended.
- **Notes taps.** Every Notes tap emits `ui:doc`, because a note does not say whether it is a document.
  - If the game opens the document (at once or within 600 ms), the reader covers the phone, and closing it returns to
    the list.
  - Otherwise the note's text shows: at once for ids not opened as documents this session, or after 600 ms for ones
    that were.
  - The old local `docMemory` reread is no longer used for taps.
- **Reply chips.**
  - They show in the conversation's input bar for the newest unanswered, non-recalled message with `replies` in the
    open thread.
  - A tap hides them locally until the game re-pushes the message.
  - A re-push without `replies` removes them (`upsertMessage`).
- **Document messages.** A message with `doc` and an image opens the document instead of the lightbox. Without an
  image it shows a card bubble with its text.
- **Member sheet title.** `chat.members` may contain `{n}` (as in §8.11) or `{数}`, or no placeholder, in which case
  "（n）" is appended. The Latin lint skips `{n}` in `game.strings` (it is substituted before anything is shown).
- **Profile cards.** Members with `card` get a profile card, from the member sheet or from their avatar in the
  conversation.
- **Document reader.**
  - **Lazy pages.** The current page ±1 is mounted. A page's text fit is cached once fonts are ready (key: page,
    size, lit).
  - **Positioned blocks.** They use `--fs` × `size` and are not shrunk by the fit. A positioned block without
    `width` does not wrap.
  - **Compare mode.** It turns markable-block taps into the sample sheet, which has no title, so no new string key is
    needed. Verdicts read `<sample title>：<compare.same|diff>`, one line per sample compared.
- **Endings and the trace.** A `write` line wipes on linearly over (characters without spaces) × 110 ms, and the next
  line waits for it plus 0.7 s. `trace(…, { fade: true })` resolves 2.4 s later than without.
- **Hour card.** It swallows taps (it covers the screen), and the corner controls step aside while it shows.

**Dev tools**
- **Presets.** One button per `dev.*` sequence. The buttons are disabled without `hooks.run`.
- **Hour jumps.** A jump to an hour runs `dev.<hour>` after `jumpToHour`.
- **Minute input.** It accepts −120 and up; the field takes text input, so iPad's keyboard has a minus sign.
- **Runtime rows.** They sit under the flag panel's summary.

### Schema and contract uses (§9.5)

- **Schema.**
  - `SceneLayer` (every field);
  - `TextOverlay.reveal`, `bg` and `effect`; `DarkSpec.glow`;
  - `DocBlock.at`, `width` and `fx`; `Note.section` and `hand`;
  - `ChatThread.count`, `ChatMember.card` (variants arrive resolved from core), `ChatMessage.replies` and `doc`;
  - `VoiceLine.fx` glass / curtain / speaker, `reverb`, `occlusion`, `to` and `move`;
  - `Sound.reverb`; `SoundPlacement.sync`.
- **Contracts.**
  - `ResolvedLayer`, `ResolvedView.layers`, `ResolvedClipRef.endFade`;
  - `Renderer.showView` `opts`, `move` `opts`, `setCctv` (`CctvFeedView` + `split`), `cctvSplit`;
  - `SoundOpts` / `AudioEngine.play`, `preload` with voice ids;
  - `NotesMeta`; `PhoneApi.open(app, thread)`, `setNotes(notes, meta)`, `ring(on, caller)` and `updateThreads`;
  - `CompareSample`, and `DocContext.samples`, `compares` and `onCompare`;
  - `EndingStyledLine` / `EndingOpts`; `UI.trace` `opts`, `showEnding` `opts`, `card` and `setHudClock`;
  - bus `ui:pause`, `ui:doc` and `ui:chatReply`;
  - `GameState.hold`, `timers`, `chatQueue`, `memory` and `replies`, plus `ResolvedView.signal` (dev rows);
  - `DevHooks.run` and `setMinute`;
  - `MIN_MINUTE` and `chapterForMinute` (`src/core/clock.ts`).

### Deviations from the plan

- **Dust and light extras (P2).**
  - Dust is faintly visible outside the beam.
  - Light layers in lit views dim their area when their intensity drops below 1.
  - `glow` is a halo that extends past the rect.
  - Low quality halves only the snow and dust densities, not steam.
- **Reveal start (P3).** The write-on starts when the text first becomes visible, not at `set()`.
- **Split monitor (P5).**
  - Quadrants are 4:3 contained with black gaps.
  - A dead channel's static is drawn per quadrant in the scene pass (`uNoise`).
  - On the DOM fallback, `cctvSplit` is false, so Game falls back to cycling.
- **Base clips in CCTV (P5).** A `'base'` clip played while CCTV is on fades out at its end instead of holding its
  last frame.
- **Breath sync ducking (P7).** "Ducks along with the breath" is the synced layer ducking with its bus during
  `silence()`. Its gain does not follow the breath envelope.
- **Material gain (P7).** glass and curtain voices get gain compensation (×1.45 and ×1.15).
- **Notes rereads (P9).** They emit `ui:doc` for every tap and fall back to the note text, as described above. The
  plan assumed the UI can tell document notes from plain ones.
- **Chips and the member title (P9).** The chips sit in the input bar under the conversation, not under the bubble.
  The member-sheet title also accepts `{数}` or no placeholder.
- **Compare sheet (P10).** It has no title.
- **Write wipe (P11).** It is continuous and linear, not stepped per character.

### Known limits

- **Layer cost.** Layers cost fill rate: steam evaluates two fbm per pixel inside its rect, frost one fbm plus noise.
  Headless SwiftShader runs the layer test views at a few fps, so measure on an iPad before stacking 8 large layers.
- **Text under light layers.** Text inside a light layer stays at the dark-view floor opacity; the text masks follow
  only the beam. Use `effect: 'glow'` for lit signs.
- **CCTV split rendering.** The post-pass CCTV look pixelates each quadrant to about 150 lines. Split labels are
  placed by quadrant percentages and do not follow the barrel distortion exactly.
- **Audio glide steps.** Glides are re-positioned on the engine's 100 ms tick (smoothed), so very fast moves step
  slightly. A glide starts at the planned start even if the buffer decodes late.
- **Breath sync drift.** The breath clock integrates the target rate, while the sources ramp with τ 0.5 s, so the
  layer drifts a little after large tension swings. It re-syncs only when the layer restarts.
- **Notes after 继续.** For a document note opened after 继续, the plain-text note view shows for a moment until the
  game's document reader covers it. The game's document opens on top, and closing it returns to the list.
- **DOM fallback.** It draws no layers, no split monitor and no dark glow. Emissive text is still unmasked.
- **Compare keys.** Comparisons are keyed by block id (as `state.compares` is), so compare targets need explicit
  block ids.

## Review fixes

A review of the additions reported 17 findings (two pairs describe the same bug). Each was reproduced or checked
against the code, all were real, and all are fixed; the §8.10 caption finding by narrowing the wording and captioning
the one story path that lacked it (jump scares). After the fixes,
`npx tsc --noEmit`, `npm test` (32 files, 507 tests), `npm run check:content`, `npm run build` and
`node tests/e2e/smoke.mjs` pass, as do the browser suites `tests/render/render.e2e.mjs`,
`tests/render/additions.e2e.mjs`, `tests/ui/ui.e2e.mjs`, `tests/ui/additions.e2e.mjs`, `tests/core/game.e2e.mjs`,
`tests/e2e/additions.e2e.mjs`, `tests/dev/dev.e2e.mjs`, `tests/dev/additions.e2e.mjs` and `tests/audio/audio.e2e.mjs`.

| Finding | Fix | Tests |
|---|---|---|
| Background runs keep going behind the ending card and on the title screen | New `StoryRuntime.halt()` (bumps the epoch: every sequence, background run and reprompt stops at its next await; queued events are dropped). `Game.ending()` calls it as the ending starts, `quitToTitle()` after its save. | `tests/core/game-review-fixes.test.ts`, `story-additions.test.ts` (halt) |
| An aborted run's choice stays open and blocks later choices and input | The story passes `{ cancel }` (epoch end or run cancel) with `choice`, `trace`, `doc` and `card` (`StoryHost`, `HostCallOpts`). `Game.showModal` returns at once when it fires and dismisses the modal if it is still the one on screen, through the new optional `UI.dismiss(kind)`; a queued choice is dropped unshown. `UIController.showEnding` also closes the night's modals. `docClosed` is no longer emitted into another epoch or behind an ending. | `game-review-fixes.test.ts` (loop ending from a background trigger, `cancel` of a background choice, trace and card, no `UI.dismiss`), `story-additions.test.ts`, `tests/ui/additions.test.ts` |
| Queued chat messages stuck after a session change mid-burst | `flushChatQueue` serves a flush asked for while it slept when it stops early (new epoch). | `game-review-fixes.test.ts` |
| The story unpauses during the first arrival | A `'starting'` pause reason from the start of `beginSession` until the first picture is up; `ui:pause` and visibility changes cannot lift it. | `game-review-fixes.test.ts` |
| UI `pauseSent` stays set when an ending closes Settings (two reports) | `showEnding` closes Settings through `setSettingsOpen(false)`, which sends the balancing `{ paused: false }` (ignored by the game during the ending). | `tests/ui/additions.test.ts` (UIController without a DOM) |
| Dev `setMinute` backward across a chapter fires triggers (two reports) | After the chapter jump, the minute is placed with the new `StoryRuntime.placeMinute`, which fires nothing. The chapter jump itself still fires that chapter's `chapter` triggers (the plan's "set the chapter … as today"); the DevHooks comment and C20 now say so. | `tests/core/devhooks.test.ts` |
| §8.11 `chat.members` `{n}` fails the Latin lint | `scripts/lib/lint.ts` skips the placeholders the UI substitutes (`STRING_PLACEHOLDERS`: `{n}`) in `game.strings` only; any other `{word}`, and `{n}` outside `game.strings`, is still flagged. §8.11 and the WP-PRES notes are updated. | `tests/tools/lint.test.ts` |
| §8.9 breath puffs can stop after 继续 | Saves carry the condition-edge memory (`GameState.condEdges`, written by `serialize`, restored by `load`), so a rise not yet checked at save time still fires after load, and one that was checked does not fire again. A silent `setSignal` re-seeds only the triggers the signal flips. | `story-additions.test.ts` |
| §8.10 says captions show "everywhere" | §8.10 now lists exactly what is captioned (story `sound` actions, jump scares, clip cues) and what is not (ambience, pools, view placements, footsteps, UI clicks). The jump-scare sound now shows its caption. | `game-review-fixes.test.ts` |
| scripts/README.md: crops section splits the asset list | The Audio and "copy into public/" bullets moved back above the crops section. | — |
| §8 snippets miss required fields | Ids added to the strobe, steam, dust and frost layers, the breath trigger and the compare trigger; `view` (plus `still` and `channel`) added to the DVR replay feed. Every JSON snippet in §8 now validates against the schema. | checked with a script against `schema.ts` |
| The WP-CORE report and §9.5 list are missing | The WP-CORE notes are the package report (as WP-PRES's are) and now have a "Schema and contract uses (§9.5)" list. | — |
| Story, back and feed clips overfill the preload list and thrash the video pool | `Director.preload` passes the videos to the new `VideoPool.preloadList` as one ordered pass: it never evicts an entry listed earlier in the pass, prefers entries not listed at all, else the last-listed one, and skips what does not fit, so the head of the list (exit and hotspot clips) keeps its slots and repeat passes load nothing. `planPreload` now lists View.preload / addPreload and the current feeds before the speculative story media. | `tests/render/review-fixes.test.ts`, `tests/core/preload.test.ts`, `tests/render/additions.e2e.mjs` (over-long pass, 0 `load()` calls on repeats) |
| Clips in the split overview never show | While a clip plays on the monitor, the split collapses to the monitor scene drawn full frame with the clip, under static until the clip is fully up; the quadrant labels hide; the split returns at the end (`Director.splitDrawn`, `collapseStatic`). §8.12 explains it. | `tests/render/additions.e2e.mjs` (the clip covers the split's gaps, then the split returns) |
| Per-frame garbage in layers, CCTV labels and timers | `LayerSet` caches its draw order and each definition's parsed tint and rects, and writes rects straight into the uniform buffer; `webgl.ts` reuses the pack options object; `StampClock.text` caches per second and phase; `story.tick` iterates timers with `for…in`. Measured in Node with the same 8-layer set: 2.1 → 0.5 µs per pack, and about 30 times fewer young-generation collections. | `tests/render/review-fixes.test.ts` (cache correctness) |

New and changed APIs (all additive): `StoryRuntime.halt()` and `placeMinute(m)`; `HostCallOpts` and the extra optional
last parameter of `StoryHost.choice` / `trace` / `doc` / `card`; `UI.dismiss?(kind)`; `GameState.condEdges?`;
`VideoPool.preloadList(paths)`; `STRING_PLACEHOLDERS` and `stripPlaceholders` in `scripts/lib/lint.ts`;
`debug().cctv.splitDrawn` on the renderer. The sample content is unchanged and still validates.

## Polish-round engine changes

All additive, in the same spirit as §1 (no renames, no removals). docs/CONTENT_GUIDE.md has the authoring details;
the numbers below are the engine defaults.

**Clips** (`Clip`, `ResolvedClipRef`, `render/director.ts`, `core/resolve.ts`, `core/game.ts`):
- **Start dissolve.** A clip (transition, or base-layer `playClip` from a view) is decoded and held on frame 0, the view
  dissolves into it, and then it runs; `onStart` / cue t0 is when it runs. New `Clip.startFade` (s, default 0.15, at most
  2) is that dissolve; new `Clip.startZoom` (0.95–1.1, default 1) pushes the view in to frame 0's tighter framing during
  it (eased ahead of the dissolve).
- **End crossfade.** An `endFade` of at most 0.3 s (`END_OVERLAP_MAX`; the default 0.13 included) now starts that long
  before the clip ends, over its last moving frames; a longer one still starts from the last frame; 0 is a hard cut.
- **Reveal dissolves.** `revealOnArrival`: when a transition's arrival resolves to another still than the one `Clip.to`
  names (a view or variant), the last frame is held and dissolves over at least 0.6 s (`REVEAL_END_FADE`).
  `revealOnDeparture`: when the departing picture is another still than `Clip.from` names, the start dissolve is at
  least 0.5 s (`REVEAL_START_FADE`). An explicit 0 stays a cut. Applied by `Game.arrivalRef` for exits, `goto` and back
  clips.
- **`Clip.dark`.** Already-dark footage (cut from a `DRK_` edit): as an overlay on a dark view it replaces the dark
  layer after the grade instead of being graded again; the beam still shows the lit still (`S_NET_SIL`).
- **Clip ramps on image-mode dark views** grade to the level measured from the `DRK_` still (`render/darkmatch.ts`),
  not the view's `level`.
- **Overlays across a same-view swap.** A `playClip` overlay goes on every live picture of the view, so a variant
  dissolve during the clip (the basin landing under `S_BASIN`) keeps it; such a dissolve also keeps unchanged text up.

**Scene layers** (`render/layers.ts`, `render/shaders.ts`):
- A view that comes on screen out of a clip ramps its active layers in from nothing (at most 0.4 s, `LayerSet.arrive`).
- New light pattern **`hum`** (default `rate` 2): a healthy tube, 0.96–1.0 shimmer and, in one slot in 20, a 150 ms
  dip to 0.72. `flicker` stays the failing tube.
- Steam: in lit views a wisp mixes toward its colour by at most 0.9 (was 0.6); in dark views the wisps are also added
  after the dark grade, brighter where the beam crosses them. Layer strength above 1 adds nothing to steam.
- Frost from an edge grows with a slight fan and a slow wobble along its front instead of a straight line.
- The breath puff (`effect breath`) is lit by the picture and fades out on black frames.

**Preloading** (`core/preload.ts`): last in the pass, the loops of the views the current view's turns reach.

**UI and fonts:** `Doc.paper` `slip` (a small landscape torn-off note); the reader sets `data-doc` on `.ui-doc` (the red
notebook draws a bound page with a red spine); hint-mode chevrons move off areas where another zone wins the tap;
CCTV quadrant labels and timestamps keep clear of the HUD; a recalled chat message reads “名字”撤回了一条消息;
`core/fonts.ts` draws 时, 韩 and 敏 in 韩's hand (LongCang) from Ma Shan Zheng at 90 %, since LongCang draws them as
時, 韓 and a malformed 敏.

**Tests:** `tests/render/polish-r1.test.ts`, `polish-r2.test.ts` and `polish-r3.test.ts`.

## In-scene text inside the compositor

Text overlays (`TextOverlay`) are drawn by the WebGL2 backend as part of the picture instead of DOM elements above the
canvas (`render/gltext.ts`, `render/textraster.ts`, `shaders.ts`). The DOM fallback (`?render=dom`) keeps
`render/text.ts` unchanged; the Director only fills the DOM text layer when the backend does not draw text
(`Backend.drawsText`).

- **Layer build** (only when a scene's resolved text set changes; key = overlays minus `when` plus their fonts): each
  overlay is rasterised into a small box canvas (R `bg`, G text, B blurred text) at the still's density ×1.5, then a GPU
  warp pass maps it into a frame-space layer covering the overlays' bounds through the inverse homography of its quad
  (projective texture mapping), with mipmapped box sampling. MRT targets: albedo (premultiplied), emissive (only with a
  `glow` overlay), aux (relief height and light-only coverage, only when needed). Colour, edge wear (noise-jittered
  lookup at texel scale, patchy fade, pin holes), effect and reveal wipe are applied in the warp. A 256×192 mipmapped
  brightness copy of the still ("shade") gives the local light level. Canvases wait (≤ 1.5 s) for their fonts.
- **Compositor** (`SCENE_FRAG`): the layer is sampled at the same parallaxed frame point as the still and applied to the
  lit colour after the loop / overlay clip and before snow / steam / frost, the dark grade, the beam and grain (`inkOn`:
  ink colour × illumination estimate × shade ratio (small / wide brightness) × surface texture ratio, full texture and a
  little surface tint for dark ink, partial texture for light paint). Light-only text goes into the beam-only `detail`
  path (as light-only edits) and is kept out of the halo spill. Carved relief is shaded from a shifted sample: a soft
  light from above left in the room, raking from the beam centre under the torch. Emissive text is added after the dark
  grade. `DarkSpec.glow` is judged on the surface under the text (paint is not a light source). Image-mode dark views
  scale the dark edit by the text's own dark-grade ratio.
- **Reveal** (`RevealClock` in `text.ts`): once per (view, overlay) per session, started when the view is up; while it
  plays the box textures are kept and only the GPU warp re-runs each frame; then they are freed.
- **Lifetime:** a layer belongs to its scene and is deleted when the scene is forgotten (gc) or swept; context loss
  drops them and they rebuild lazily. Steady state does no canvas or upload work (a reference check per scene).
- **Debug:** `renderer.debug().text.gl` → `{ layers, bytes, boxes, overlays }`.
- **Tests:** `tests/render/text-gl.test.ts` (homography, colours, materials, layout, blend maths, reveal clock);
  `additions.e2e.mjs` P3 (reveal wipe by pixels, bg, glow in the dark, light-only only in the beam);
  `render.e2e.mjs` (compositor text on WebGL, DOM text kept on the fallback).


## Phone layout: the frame fit with a crop limit and side gutters

Phones in landscape (iPhone SE 667×375 … Pro Max 932×430, Android ≈ 740×360 … 915×412 CSS px, and the smaller
viewports of mobile Safari with its bars) are about 2:1. A cover fit of the 4:3 frame there hid ~38 % of its height
(beds, slippers, floor exits, the stairwell floor numbers). The fit now crops at most `MAX_CROP` of the frame height.

- **Fit rule** (`computeFit`, `src/render/fit.ts`; the constant and `frameGutter` live in `src/core/zones.ts` so the
  pure turn-zone maths can use them): on a screen wider than 4:3 the frame is cover-fitted while that crops at most
  `MAX_CROP` = **0.125** of its height (split top / bottom). Past that (aspect > 4/3 ÷ 0.875 ≈ 1.524) the crop stays at
  0.125 and the rest of the width becomes two equal **side gutters** (`fit.ox > 0`). 4:3 and taller screens, and every
  iPad in full screen (1024×768, 1180×820, 1194×834, 1366×1024, the iPad mini 1133×744), are cover-fitted exactly as
  before (unit-tested equal to the old formula).
- **Why 0.125** (from `content/locations/*.json`, views and variants: 118 hotspots, 40 exits, 163 text quads; visibility
  measured in the drawn frame, i.e. with the 3.9 % parallax overscan): the largest crop that keeps every hotspot and exit
  at least 60 % on screen is 0.127; the limits are bottom-edge areas: the turn-back exits at y 0.80–1.00 (V_BAL
  `x_bal_in`, V_LAUNDRY `x_laundry_back`, V_4F_WEST/ST_4F_WEST_FINAL `x_4f_west_turnback`, V_C_WEST/VAR_C_WEST_1999
  `x_c_west_turnback`: 60.5 % visible at 0.125; the bottom 10 % back turn zone covers them too), V_302_DOOR
  `h_302_sliprow` / `h_302_sliprow_note` (y 0.86–0.96, 61 %) and C_414_DESK6 `h_desk6_mug` (y 0.02–0.18, 63 %). At rest
  the visible band is y 0.079–0.921. Every text line stays on screen up to 0.15. Only the strict "whole text quad" test is tighter (0.105): the
  stairwell floor-number quads (V_ST_UP* `t_floornum`, V_HALL_ST_UP `t_floornum1`) are strongly skewed and only their
  empty top-left corner (y 0.070) leaves the screen; the digit itself starts at y ≈ 0.09. 0.125 also keeps the iPad mini
  gutter-free. `tests/render/phone-fit.test.ts` re-checks the content at `MAX_CROP` (areas ≥ 60 %, text lines and text
  backgrounds fully visible), so new content near the edges fails the test instead of falling off phones.
- **Typical gutters** (each side): iPhone SE 667×375 47.8 px (narrow), iPhone 15 852×393 126.6 px, Pro Max 932×430
  138.4 px, Pixel 7 915×412 143.6 px, Galaxy S9+ 740×360 95.7 px; mobile Safari viewports with bars (Playwright
  descriptors) 40–157 px; a 1440×900 desktop 34 px.

### The layout contract for the UI (CSS custom properties on `<html>`)

Set by the renderer on every resize / fit change (`Director.publishLayout`), in CSS px, rounded to 0.01:

| Property | Meaning |
|---|---|
| `--frame-left` | width of the left gutter (≥ 0; 0 without gutters) |
| `--frame-right` | width of the right gutter (≥ 0) |
| `--frame-width` | width of the picture on screen (= screen width − both gutters; the screen width on a cover fit) |
| `--frame-crop-top` | frame px hidden above the screen (cover / crop) |
| `--frame-crop-bottom` | frame px hidden below the screen |
| `data-gutter` | `document.documentElement.dataset.gutter`: `'wide'` when each gutter is ≥ 64 px, `'narrow'` when 1–63 px, absent without gutters |

The canvas covers the viewport, so the picture spans `left: var(--frame-left)` to `right: var(--frame-right)`
horizontally and the full height. The gutters are free for HUD controls: with `data-gutter="wide"` the renderer assumes
the HUD (clock, menu, torch, phone, close-up back) lives in the gutters, and its CCTV labels drop their HUD /
safe-area clearance (the labels sit on the monitor picture, `styles.ts [data-gutter=wide] .r7-cctv-*`). The safe-area
insets (the notch) fall inside the gutters on notched phones. Dev / tests: `renderer.debug().layout` gives the same
numbers plus `gutter` and the fit.

### What follows the picture window

- **Compositor** (`webgl.ts`): the scene targets are the size of the picture window and both passes draw only that
  window of the canvas (`gl.viewport`), so dissolves, turns (the whip-pan slides inside the window), walk zooms
  (`focusUv` in window uv), clips, the flash image, CCTV (single and split4: quadrants inside the window), effects,
  vignette and grain behave exactly as full screen on a 4:3 screen. The rest of the canvas is cleared to the gutter
  colour **#050607**, which follows the white flash, fades and the picture's brightness like the picture. The picture's
  left / right edges fade into it over 3 % of the frame width (`EDGE_FADE`; strength ramps up with the gutter, so a
  screen just past the limit gets no step). On a cover fit the window is the whole canvas and the fit is used bit for
  bit as before (no clear, no fade).
- **Parallax**: the window spans the frame's full width (cover coords 0..1), where the overscan zoom already hides the
  edges, so no frame edge shows; vertically the crop hides more than the parallax travel.
- **DOM fallback** (`dom.ts`, `?render=dom`): the stage covers the picture window; a `.r7-gutter` backdrop shows the
  gutter colour (following fades / white / brightness) and two gradient strips fade the picture edges.
- **Geometry**: `screenToFrame` returns `null` in the gutters (a tap there falls through to the turn zones);
  `frameToScreen` is unchanged; a torch drag into a gutter holds the beam at the picture's edge
  (`screenToFrameClamped`). The beam radius is in frame widths, so it scales with the displayed frame.
- **Turn zones** (`zones.ts zoneAt`): each side zone is the whole gutter plus 12 % of the picture's width (12 % of the
  screen without gutters, as before): tapping a gutter turns. The hint candidates (`zoneGrid`) follow.
- **Hint markers** (`hints.ts`): side turn pills stand centred in their gutter when it holds them (pill + 4 px each
  side; the part under a safe-area inset is skipped when there is room), else 30 px from the screen edge as before.
  Badges are clamped to the picture window (not the screen). On viewports under 560 px tall everything is drawn smaller
  (`markerScale`, down to 0.86: captions 11.5 → 9.9 px), with badges held at ≥ 24 px across (`badgeScale`); there a badge
  may go down to the screen's bottom edge (floor objects) except over the back pill, where it moves to the nearest free
  point of its own area beside the pill. iPad marker positions are unchanged.
- **CCTV labels** (`cctv.ts place`): the label roots cover the picture window; the font scales with its width
  (`--r7-win-w`).
- **Quality**: unchanged and adequate on phones: the backing store is CSS size × min(dpr, 2) × quality scale (a dpr-3
  phone draws at 2×), the scene targets shrink to the window, text layers are frame-space (still density, ≤ 2048 px),
  the video pool stays at 6.
- **Tests**: `tests/render/phone-fit.test.ts` (crop limit, gutters, iPad identity, window fit, screenToFrame null in the
  gutters, clamped drag, zones, marker geometry and scale, the content guard).

## Quieter markers (hints.ts, styles.ts)

- Badges shrank (radius 15 exit / 13 hotspot, was 20 / 18; side pills 38 × 64, back pill 92 × 36) and went see-through:
  a 24 % tint, a 1.3 px outline, the glyph with a soft shadow, resting opacity 0.66, 0.95 while flashing; exit captions
  11.5 px.
- `Renderer.setHints(on, areas, clear?)`: `clear` is the view's scene-text quads (game.ts passes `view.text`). A badge
  that would cover one moves to a free point of its own area, else to just outside the area's box (`offText`).
- `besideSmall`: a hotspot whose screen box is under 4.4 × 3.2 badge radii puts its badge beside the object (below,
  above, right, left; the first spot on the picture clear of other areas, text and the back pill).
- `Renderer.hintAt(x, y)` / `HintsLayer.hitBadge`: a tap on a visible badge that misses every area counts for that badge's
  area (game.ts `handleTap`), so a badge moved outside its area still works. The torch lit test reads the area's centre
  when the badge stands outside it.

