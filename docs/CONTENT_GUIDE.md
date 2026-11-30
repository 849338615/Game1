# Content authoring guide

This is the working reference for writing `content/**.json` for 《应到六人》, for the engine as it stands now,
including everything in docs/ENGINE_ADDITIONS.md. Read it together with `src/content/schema.ts` (the zod schema is
the final word on field names and types). Story and world come from docs/DESIGN.md and docs/WORLD.md; this guide
only says how to express them.

Every rule here was checked against the code (`src/core`, `src/render`, `src/audio`, `src/ui`, `scripts/lib`), and
every recipe in §20 was run through the headless story runner. Where the engine and older docs disagree, this guide
follows the engine and says so.

**Contents**
1. Golden rules
2. Files and the loader
3. Ids and naming
4. Units and coordinates
5. game.json
6. Locations and views
7. Variants: how a view resolves
8. Hit testing, areas and the visible frame
9. Darkness, the flashlight, `needsLight` and `lightOnly`
10. Text overlays and hands
11. Loops, overlays and scene layers
12. Clips and derived clips
13. Audio
14. Documents and notes
15. Chat and the phone
16. Triggers
17. Actions
18. Conditions
19. The clock
20. Patterns (ready-to-copy recipes)
21. Saving, continuing and the loop
22. Assets and placeholders
23. The no-Latin lint
24. Checking and testing content
25. Dev mode
26. Limits, gotchas and known gaps

---

## 1. Golden rules

1. **The schema is strict.** Every object is `.strict()`: an unknown or misspelt key is a schema error, not
   something ignored. The one exception is the wrapper object of a story file (§2), whose unknown keys are
   silently dropped.
2. **Content durations are seconds**: `dur`, `sec`, `timeout`, `every`, `fade`, `in`, `out`, `move`, `fadeIn`,
   `idleSec`, `voiceAt`, `reveal`, `endFade`, `grade.fadeIn/fadeOut`, `trim`, `after` (dwell) and clip `duration`.
   Only the game clock is in minutes.
3. **Game minutes count from 23:00**: 23:00 = 0, 00:00 = 60, 01:00 = 120, 02:00 = 180, 03:00 = 240, 04:44 = 344,
   05:25 = 385, 05:30 = 390. 22:50 = −10; the floor is −120. DESIGN's `clock_min` counts from 22:50, so the engine
   minute is DESIGN's value minus 10.
4. **Tension is 0..1.** DESIGN's 0–10 scale is divided by 10 (DESIGN 7 → `0.7`).
5. **No Latin letters in anything a player can see** (§23). Digits and punctuation are fine.
6. **`once` defaults to `true`**: a trigger fires at most once per night unless it says `"once": false`.
7. **Every id is unique within its kind** (§3), and hotspot / exit ids should be unique across the whole game,
   because trigger targets match every view that uses the id.
8. **Areas and quads are fractions (0..1) of the 4:3 still**, origin top left (§8).
9. **Directions use the building compass**: azimuth 0 = north, 90 = east, 180 = south, 270 = west, for every
   location (WORLD §0). A view's `yaw` is the heading its camera faces.
10. **An asset's file name is its id in lower case** (§22).
11. **Run `npm run check:content` and `npm test` after every change** (§24). Both must pass.

---

## 2. Files and the loader

`src/content/loader.ts` assembles one `ContentBundle` from every `content/**/*.json` file (Vite bundles them at build
time; the tools read the same files from disk). The layout:

| File | Holds |
|---|---|
| `content/game.json` | one `Game` object |
| `content/locations/<name>.json` | **one** `Location` object per file (not an array) |
| `content/story/<name>.json` | `{ "triggers": Trigger[], "sequences": { name: Action[] } }` (both keys optional) |
| `content/docs/<name>.json` | one `Doc`, or an array of `Doc` |
| `content/clips.json` | `Clip[]` |
| `content/sounds.json` | `Sound[]` |
| `content/voice.json` | `VoiceLine[]` |
| `content/chat.json` | `{ "threads": ChatThread[], "messages": ChatMessage[] }` |
| `content/notes.json` | `Note[]` |

Loader rules that matter:
- **Strict JSON.** No comments, no trailing commas. A parse error fails `check:content`.
- **Folder matching is by substring.** Any file whose path contains `/locations/`, `/story/` or `/docs/` is read as
  that kind, including subfolders. Do not nest one of these folders inside another.
- **Reserved names.** `game.json`, `clips.json`, `sounds.json`, `voice.json`, `chat.json` and `notes.json` are found
  by file name anywhere under `content/`. Never give any other file one of these names.
- **Order.** Location, story and doc files are read in path order (string sort). Triggers are concatenated in that
  order, then in array order inside each file. This is the "declaration order" that breaks priority ties (§16.2).
  Name story files with a numeric prefix so the order is deliberate (`00_prologue.json`, `10_h2300.json`, …).
- **Sequences** from `game.json` and from every story file are merged into one table. A name defined twice keeps the
  last definition, and `check:content` reports it as an error.
- **Story file wrapper.** Only `triggers` and `sequences` are read; any other key is ignored without a warning
  (a typo such as `"trigger"` loses every trigger in the file).
- **Validation** runs zod over the whole bundle. `check:content` prints up to 50 schema errors with their paths.

Recommended files for this game:

```text
content/game.json
content/locations/302.json  bal.json  c3.json  wash.json  st.json  hall.json  office.json
                  laundry.json  b1.json  4f.json  414.json  roof.json  ext.json
content/story/00_prologue.json  10_h2300.json  20_h0000.json  30_h0100.json  40_h0200.json
              50_h0300.json  60_h0444.json  70_h0530.json  80_endings.json  85_loop.json
              90_erasure.json  91_nudges.json  92_phone.json  99_dev.json
content/docs/d_rules.json  d_dutylog.json  …  (one doc per file is easiest to review)
content/clips.json  sounds.json  voice.json  chat.json  notes.json
```

---

## 3. Ids and naming

**Uniqueness (checked by `check:content`):**

| Must be unique | Scope |
|---|---|
| location, view, clip, sound, voice line, trigger, doc, chat thread, chat message, note, hand, CCTV feed | whole game, per kind (a sound and a voice line may share an id; see §26.1) |
| hotspot, exit, variant, text overlay ids | per view (base list); reusing one in another view is a warning, because a trigger target then matches all of them |
| scene layer ids | per view, counting the base list and every variant's `addLayers` |
| one-shot pool ids | per location |
| member ids | per chat thread |
| doc block ids | per doc (a block id used in two docs is a warning: they share one pencil mark) |

**Conventions for this game** (WORLD §0 and ASSET_CONVENTIONS): views `V_…`, close-ups `C_…`, variants
`VAR_…` / `DRK_…` (use the WORLD asset id as the variant id where one exists), light-only images `LT_…`, feed stills
`FEED_…`, clips `L_ T_ I_ S_ SC_`, derived clips the source id plus a suffix (`_R` reversed, `_G` graded,
`_FAST` retimed, `_LAP` trimmed), sounds the AUDIOLIST ids (`GS_TALLY_CLICK`, `AMB_ROOM_NIGHT`), voice lines the
DESIGN §12 ids (`V01`, `X09`, `C03`), docs `D_…`, notes `N_…`, threads `G_…` (groups) and `P_…` (private).

Location ids (short, used by `{ "at": … }`): `302`, `bal`, `c3`, `wash`, `st`, `hall`, `office`, `laundry`, `b1`,
`4f`, `414`, `roof`, `ext`. View ids always carry a prefix, so a location id can never collide with a view id.

**Flags** are plain strings in `state.flags`, valued string, number or boolean. Use DESIGN §5's names
(`erasure`, `rollcall_2300`, `record_held`, …). An enum is a string flag; a set is one boolean flag per member
(`lines_visible: {count8, …}` becomes `line_count8`, …); a counter is a number flag driven by `inc`.

---

## 4. Units and coordinates

| Quantity | Unit | Notes |
|---|---|---|
| Area (`Rect`) | `[x0, y0, x1, y1]`, fractions of the 4:3 still | origin top left; x across, y down |
| Area (`Poly`) | `[[x, y], …]`, at least 3 points | any simple polygon |
| `Quad` | `[[x,y] TL, [x,y] TR, [x,y] BR, [x,y] BL]` | perspective-mapped text |
| `Placement` | `{ "az": deg, "el": deg, "dist": m }` | az clockwise from north; el + up (clamped ±90); dist default 2 m (0.1 minimum) |
| `yaw` | degrees | heading the view faces, same compass |
| Game time | minutes since 23:00 | §19 |
| Every other duration | seconds | |
| Tension | 0..1 | |
| Gain | linear multiplier | 1 = unchanged |
| Occlusion | 0..1 | 0 open, 1 fully behind a wall |
| Signal | integer bars 0..4 | |

Still pixels to fractions: a 2048×1536 still has `x = px / 2048`, `y = py / 1536`. Use the dev hotspot editor
(§25) instead of measuring by hand.

---

## 5. game.json

```json
{
  "title": "应到六人",
  "subtitle": "大寒点名",
  "start": { "view": "V_302_DOOR", "hour": "23:00", "minute": -10, "flags": { "erasure": 0 } },
  "hands": [
    { "id": "print", "font": "NotoSerifSC", "label": "school print" },
    { "id": "book", "font": "NotoSerifSC", "label": "the book's printed lines" },
    { "id": "han", "font": "LongCang", "label": "Han Guizhi, blue ballpoint" },
    { "id": "cheng", "font": "XiaolaiSC", "label": "Cheng Lu, pencil" },
    { "id": "xu", "font": "LXGWWenKai", "label": "Xu Jing, faint pencil" },
    { "id": "zn", "font": "LXGWWenKai", "label": "Zhou Ning" }
  ],
  "persistentFlags": ["bed6_warmed", "zn1", "zn2", "zn3", "zn4", "zn5", "zn6"],
  "carryOver": ["notes", "marks"],
  "clock": { "exit": 2, "pushStep": 1, "closeup": 1, "idleSec": 45, "holdBefore": 2 },
  "battery": [64, 41],
  "noteSections": [
    { "id": "rules", "title": "守则" }, { "id": "files", "title": "文件" }, { "id": "compare", "title": "笔迹对照" },
    { "id": "breath", "title": "呼吸" }, { "id": "q", "title": "问题" }, { "id": "album", "title": "相册" }
  ],
  "strings": { "title.start": "开始" },
  "sequences": {},
  "credits": ["应到六人", "本作品纯属虚构"]
}
```

| Field | Meaning |
|---|---|
| `title`, `subtitle` | Title screen (player-visible). `title` is also the PWA name. |
| `start.view`, `start.hour` | Where and in which chapter every night begins (new game and every loop night). |
| `start.minute` | Start minute, clamped into the start chapter (for `23:00`: −120…59). `-10` = 22:50. Outside the chapter is a `check:content` error. |
| `start.flags` | Flags every night starts with (persistent flags from the last night override them on a loop night). |
| `hands` | Handwriting / type faces. `font` is both the CSS family and the file `public/fonts/<font>.woff2` that `npm run fonts` writes, subset to every character in the content. `label` is dev-only. |
| `persistentFlags` | Flags copied into the next night by the loop ending. Besides them only `carryOver`, the memory of seen ids and the loop counter survive (§21). |
| `carryOver` | `"notes"` keeps the Notes list, `"marks"` keeps the pencil marks across the loop ending. |
| `clock` | Beats-mode costs and caps (§19). Without it: exit 2, pushStep 1, closeup 0, no idle advance, holdBefore 1. |
| `battery` | Cosmetic battery % at the night's start and at 05:30, interpolated by minute. |
| `noteSections` | Notes sections in display order. Notes or docs with an unknown `section` go last (and warn). |
| `strings` | UI strings (below). |
| `sequences` | Named action lists for `{ "do": "run" }` (may also live in story files). Names starting `dev.` are dev presets (§25). |
| `credits` | Lines after the `counted` / `erased` endings (never after `loop`, never when the ending spec says `"credits": false`). |
| `endings` | Ending cards (§5.2), shown by the `ending` action (§17.10). |

**Fonts.** `npm run fonts` knows these families: `NotoSerifSC`, `LXGWWenKai`, `LongCang`, `XiaolaiSC`, `MaShanZheng`,
`ZhiMangXing`, `LiuJianMaoCao`. A family name must match `^[\w -]+$`. Keep one hand on **`LXGWWenKai`**: the trace
guide glyphs and the pencil marks in the document reader are drawn in that family, and fonts are only loaded for
families some hand names. Two hands may share a font (`print`/`book`, `xu`/`zn`): handwriting comparison compares
hand **ids**, not fonts. Give a shared font a different look with `color`, `size` and `fx` (§14). Glyph fixes:
LongCang draws 时 as 時, 韩 as 韓 and 敏 wrongly, so `src/core/fonts.ts` draws those three characters in 韩's hand
from Ma Shan Zheng (scaled to 90 %); the substitute 时 is heavier than her other strokes, so 韩's documents write
times as 二十三点 / 一点十分 rather than with 时.

### 5.1 Strings

`game.strings` holds every UI word. The UI has Chinese defaults for most of the keys below, but define all of them in
the content anyway (the font subset only includes characters that appear in content). Values are shown literally,
except that `chat.members` may contain the placeholder `{n}` (or `{数}`), replaced by the member count.

| Key | Used for | Suggested |
|---|---|---|
| `title.start` `title.continue` `title.confirmNew` `title.settings` `title.headphones` `title.motion` `title.motionOn` `title.fullscreen` `title.homescreen` | title screen | 开始 / 继续 / 再点一次，从头开始 / … |
| `rotate`, `loading` | portrait overlay, loading indicator | 请将设备横置 / 加载中 |
| `settings.*` (`title master amb sfx voice music subtitles jumpScares hints motion quality quality.auto quality.high quality.medium quality.low fullscreen back quit`), `on`, `off` | settings panel | |
| `phone.open` `phone.chat` `phone.notes` `phone.flashlight` `phone.back` `phone.caller` `phone.incoming` `phone.noThreads` `phone.noService` | phone | … `phone.noService` 无服务 |
| `phone.date`, `phone.date.next` | lock-screen date; `.next` from minute 60 (00:00) on | 1月20日 星期日 / 1月21日 星期一 |
| `chat.deleted` | suffix after a deleted member's name in the UI | set `""` (the name 该用户已注销 already says it) |
| `chat.recalled`, `chat.recalledSelf`, `chat.image`, `chat.members` | chat | 撤回了一条消息 / 你撤回了一条消息 / [图片] / 群成员（{n}） |
| `chat.self` | optional: the player's member id when it is not `me`, `self` or `player` | |
| `notes.empty` | empty Notes app | 没有备忘录 |
| `notes.added` | optional: when set, a `note` action shows the banner `<notes.added>：<title>` | 已记下 |
| `doc.close`, `doc.mark`, `mark.true`, `mark.false`, `mark.unknown` | document reader, pencil marks | 放下 / 用铅笔标记 / 真 / 假 / ? |
| `compare.toggle`, `compare.same`, `compare.diff` | 笔迹对照 | 对照 / 像是同一个人写的。 / 不是一个人的字。 |
| `choice.wait` | prompt shown when a choice has no `prompt` | …… |
| `trace.prompt`, `trace.clear` | trace sheet (default prompt), the redo button | 用手指写下 / 重写 |
| `ending.counted`, `ending.erased`, `ending.loop` | ending heading when the spec has no `heading` | |
| `ending.return`, `ending.continue` | buttons on the ending card | 回到标题 / 继续 |
| `cctv.date` | default CCTV stamp date, `YYYY-MM-DD` (the evening the night starts) | 2019-01-20 |
| `cctv.noSignal` | label of a `noSignal` feed | 无信号 |
| `saved` | optional: when set, a `save` action shows this banner | |
| `ending.<id>.text`, `ending.<id>.<variant>.text` | fallback ending lines (newline-separated) when `game.endings` has no spec | |

### 5.2 Endings

`game.endings` is keyed `"<id>"` or `"<id>.<variant>"`, where `<id>` is `counted`, `erased` or `loop`. The `ending`
action looks up `"<id>.<variant>"` first, then `"<id>"`.

```json
{
  "counted": { "heading": "应到六人", "lines": [
    { "text": "一九九九年一月二十日　三〇二　应到六人　实到六人", "hand": "han", "color": "#27408b", "write": true },
    "这件事从来没有被记下来。", "现在记下了。", "七号楼于二〇一九年三月拆除。"] },
  "erased.a": { "heading": "查无此人", "lines": ["二〇一九年一月二十一日　三〇二　应到四人　实到四人", "周宁？", "查无此人。"] },
  "erased.b": { "heading": "查无此人", "lines": ["二〇一九年一月二十一日　三〇二　应到五人　实到五人", "她被点到了。你没有。"],
    "voice": "X11", "voiceAt": 8.4 },
  "loop": { "heading": "又是熄灯", "lines": ["应到六人，实到五人。", "又一个大寒。"] }
}
```

| `EndingSpec` field | Meaning |
|---|---|
| `heading` | Shown first. Without it the UI shows `strings["ending.<id>"]`. |
| `lines` | Plain strings fade in one by one. An object line `{ text, hand?, color?, write? }` uses its hand's font and colour; `write: true` wipes it on left to right at about 110 ms per character, and the next line waits for it plus 0.7 s. |
| `credits` | `false` hides `game.credits` (never shown for `loop` anyway). |
| `voice`, `voiceAt` | A voice line played `voiceAt` seconds after the card appears (after all other audio was stopped). |

---

## 6. Locations and views

A **location** is one standing point (one audio space, one origin for sound placements). A **view** is one camera
direction at it, backed by one still. Views of the same location are joined by turns.

### 6.1 Location

```json
{
  "id": "302",
  "name": "三〇二寝室",
  "floor": 3,
  "space": "room",
  "surface": "tile",
  "signal": 1,
  "speakers": [{ "az": 0, "el": 40, "dist": 3 }],
  "ambience": [
    { "sound": "AMB_ROOM_NIGHT", "gain": 0.6 },
    { "sound": "BR_SLEEP_SLOW", "at": { "az": 45, "el": 25, "dist": 2.5 }, "occlusion": 0.3, "when": { "flag": "lights_out" } }
  ],
  "oneShots": [
    { "id": "pipes", "sounds": ["OS_PIPE_KNOCK"], "minGap": 35, "maxGap": 45, "az": [170, 190], "el": [-25, -15], "dist": [3.5, 4.5],
      "when": { "not": { "flag": "pipes_off" } } }
  ],
  "views": [{ "id": "V_302_DOOR", "yaw": 0, "still": "assets/img/v_302_door.webp" }]
}
```

| Field | Meaning |
|---|---|
| `id`, `name` | `name` is player-visible (linted). |
| `floor` | Number (documentation, dev panels). |
| `space` | Reverb space: `room`, `corridor`, `washroom`, `toilet`, `stairwell`, `office`, `balcony`, `laundry`, `basement`, `rooftop`, `outside`, `dry` (no reverb). Changing location crossfades the reverb (~1 s) and the ambience (~1.2 s). |
| `surface` | Footstep surface: `tile`, `concrete`, `wood`, `metal`, `snow`, `lino`, `dust`, `wet`, `stairs`. The engine plays the sound `step_<surface>` (§13.6); a missing one is a warning and silent steps. |
| `signal` | Phone bars here (0..4) unless a view or variant overrides it (§15.4). |
| `speakers` | PA speaker positions for PA-routed sounds and voice lines. Default: one speaker at az 0, el 40, 4 m. |
| `ambience` | `SoundPlacement[]` that play everywhere in the location (§13.3). |
| `oneShots` | `OneShotPool[]` (§13.4). |
| `views` | At least one. |

### 6.2 View

```json
{
  "id": "V_302_WINDOW",
  "label": "facing the window end",
  "yaw": 180,
  "still": "assets/img/v_302_window.webp",
  "depth": "assets/depth/v_302_window.png",
  "dark": { "mode": "shader", "level": 0.9, "ambientMask": "assets/depth/v_302_window_amb.png" },
  "loop": { "clip": "L_302_TREE", "region": [0.30, 0.12, 0.72, 0.55] },
  "turns": { "left": "V_302_LEFT", "right": "V_302_RIGHT", "back": "V_302_DOOR" },
  "exits": [
    { "id": "x_302_bal", "to": "V_BAL", "area": [0.74, 0.18, 0.86, 0.80], "style": "walk", "minutes": 1 }
  ],
  "hotspots": [
    { "id": "h_302_radiator", "area": [0.36, 0.62, 0.62, 0.78], "actions": [{ "do": "subtitle", "text": "暖气是热的。", "dur": 2 }] }
  ],
  "sounds": [{ "sound": "GS_SHIVER_BREATH", "at": { "az": 225, "el": 25, "dist": 3 }, "when": { "hour": { "gte": "00:00" } } }],
  "preload": ["X01"]
}
```

| Field | Meaning |
|---|---|
| `label` | Dev only (never shown, not linted). |
| `kind` | `scene` (default), `closeup` or `cctv` (§6.5, §6.6). |
| `yaw` | Heading the camera faces (default 0). Audio is rotated by it. **Set it on close-ups and CCTV views too** (to the direction the player faces there), or sounds swing round to az 0 when the player enters them. |
| `still`, `depth` | The lit 4:3 still and its greyscale depth map (parallax; without one the picture drifts flat). |
| `dark`, `lightOnly` | §9. |
| `loop`, `overlayClip`, `layers` | §11. |
| `parallax` | Parallax strength multiplier (default 1). |
| `turns` | `left` / `right` / `back` target view ids (§6.4). |
| `exits`, `hotspots` | §6.3. |
| `sounds` | View-only `SoundPlacement[]` (on top of the location's `ambience`). |
| `text` | `TextOverlay[]` (§10). |
| `variants` | §7. |
| `back`, `backClip` | Close-ups (§6.5). |
| `feeds`, `cctvLayout` | CCTV views (§6.6). |
| `signal` | Overrides the location's bars here. |
| `preload` | Clip ids, sound ids, voice line ids or image paths to warm while this view is current (§11.4). |

### 6.3 Exits and hotspots

```json
{ "id": "x_302_door", "to": "V_C_EAST", "area": [0.40, 0.14, 0.60, 0.80], "clip": "T_DOOR_OUT",
  "when": { "not": { "flag": "door_302_held" } },
  "locked": [{ "do": "sound", "sound": "DR_HANDLE_TURN", "at": { "az": 0, "dist": 2 } }],
  "actions": [{ "do": "set", "flag": "door_302_open", "value": true }] }
```

| `Exit` field | Meaning |
|---|---|
| `to` | Target view. May be the same view (a self-exit, §20.12). |
| `area` | Rect or polygon (§8). |
| `clip` | Transition clip. Without it (or when the file fails) the move uses `style`. |
| `style` | Clipless move: `walk` (default: a push toward the area's centre, plus 3 footsteps), `fade`, `cut`, `black`. |
| `when` | While false the exit does not exist, unless it has `locked`. |
| `locked` | With `when` false the exit stays tappable (hints mark it) and a tap runs these actions instead of moving. |
| `actions` | Run before the move. Flag changes they make are applied to the arrival view, not the departure view. If they move the player (`goto`) or end the night, the exit does not happen. |
| `minutes` | Beats-mode cost of this move, overriding `game.clock.exit` / `pushStep`. `0` for free moves. |
| `arrow` | Metadata only; the current hint overlay draws every exit the same way. |

What a tap on an exit does, in order: (1) `locked` if blocked, and stop; (2) `actions` (input blocked);
(3) the `exit` event (target = exit id) is queued; (4) the transition: clip cues and procedural footsteps
(`step_<surface>` of the departure location, unless the clip has `"footsteps": false`), or the clipless move;
(5) arrival: `leaveView`, `leaveLocation`, `enterView`, `enterLocation` events; (6) in beats mode the clock advances
(§19.3). A move into the same view is a revisit: `enterView` fires again and dwell timers restart, but there is no
`leaveView`.

```json
{ "id": "h_302_locker", "area": [[0.06, 0.20], [0.24, 0.18], [0.25, 0.86], [0.07, 0.88]], "clip": "I_LOCKER", "closeup": "C_LOCKER" }
```

| `Hotspot` field | Meaning |
|---|---|
| `area` | Rect or polygon. |
| `when` | Hidden and untappable while false. |
| `clip` | Interaction clip, played full frame first. Its last frame should match the close-up (or return to the view). |
| `closeup` | A close-up view to move into (fade after a clip, else a short push). |
| `doc` | A document to open (when there is no `closeup`). The reader blocks until it is closed. |
| `actions` | Run after the close-up arrives or the document closes. The player cannot act while they run. |
| `needsLight` | Only tappable where the scene is lit (§9.4). |

What a tap on a hotspot does, in order: the hotspot id is marked **seen**; the `clip` plays and `clipEnd` (target =
clip id) is queued; then either the close-up arrives (+ `game.clock.closeup` minutes) or the `doc` opens (+ the same
cost once it closes; then, if a clip played, the view dissolves back); then `actions` run; then the `hotspot` event
(target = hotspot id) is queued.

Hotspot `actions` and exit `actions` run as a direct story run: the player cannot tap, and the trigger queue does
not advance until they finish. Keep them short (set flags, play a sound, one choice with a `timeout`). Put long
beats in a trigger on the `hotspot` / `exit` event instead. Open documents through the hotspot's `doc` field, not a
`doc` action inside its `actions`.

### 6.4 Turns

`turns.left` / `turns.right` / `turns.back` name the views a turn leads to (normally views of the same location).
A turn is a procedural whip pan (0.45 s) with one footstep and the optional content sound `turn`. It costs no game
time. Turning into a view of another location changes location (ambience, reverb, `enterLocation`).
Variants cannot change turns: where a floor or state needs different turns, use a different view (§20.12).

### 6.5 Close-ups

`"kind": "closeup"`. Reached through a hotspot's `closeup`, an exit or a `goto`. The previous view is pushed on a
return stack (arriving in any `scene` view clears it). Backing out (the UI back button, or a tap in the bottom 10 %
of the screen when the close-up has no `turns.back`) goes to `back`, else the top of the return stack, else the
location's first scene view.

Without a `backClip`, backing out is a 450 ms crossfade. `backClip` names the **forward** interaction clip; when
backing out the engine plays the clip whose `derive.reverseOf` is that id. A reversed clip walks the camera
backwards, so the game uses none (POLISH_TODO 1): give the close-up no `backClip` and play the closing sound from a
`leaveView` trigger instead.

```json
{ "id": "C_LOCKER", "kind": "closeup", "yaw": 0, "still": "assets/img/c_locker.webp", "depth": "assets/depth/c_locker.png",
  "dark": { "mode": "shader", "level": 0.9, "glow": 0.5 },
  "hotspots": [{ "id": "h_locker_rules", "area": [0.54, 0.16, 0.85, 0.70], "doc": "D_RULES" }] }
```

```json
{ "id": "sys_locker_close", "on": "leaveView", "target": "C_LOCKER", "once": false, "background": true,
  "actions": [{ "do": "sound", "sound": "DR_LOCKER", "at": { "az": 340, "el": -10, "dist": 0.8 } }] }
```

### 6.6 CCTV views

```json
{
  "id": "C_CCTV", "kind": "cctv", "yaw": 90, "still": "assets/img/c_cctv.webp", "back": "V_OFF_DESK", "cctvLayout": "split4",
  "feeds": [
    { "id": "ch1_live", "name": "通道1　大门", "view": "C_CCTV", "still": "assets/img/feed_hall.webp", "channel": 1,
      "when": { "not": { "flag": "cctv_1999" } } },
    { "id": "ch1_1999", "name": "通道1　大门", "view": "C_CCTV", "still": "assets/img/feed_hall_1999.webp", "channel": 1,
      "stamp": { "date": "1999-01-20" }, "overlayClip": { "clip": "S_CCTV_1999" }, "when": { "flag": "cctv_1999" } },
    { "id": "ch2_live", "name": "通道2　三楼走廊", "view": "C_CCTV", "still": "assets/img/feed_c3.webp", "channel": 2 },
    { "id": "ch3_live", "name": "通道3　楼梯间", "view": "C_CCTV", "still": "assets/img/feed_stair.webp", "channel": 3 },
    { "id": "ch4_dead", "name": "通道4　四楼", "view": "C_CCTV", "still": "assets/img/feed_4f.webp", "channel": 4, "noSignal": true,
      "when": { "hour": { "lt": "04:44" } } },
    { "id": "ch4_live", "name": "通道4　四楼", "view": "C_CCTV", "still": "assets/img/feed_4f.webp", "channel": 4,
      "when": { "hour": { "gte": "04:44" } } }
  ]
}
```

- Arriving in a `cctv` view enters CCTV mode on its active feeds (those whose `when` holds; re-evaluated live).
  Reach it with an exit (`"minutes": 0`, `"style": "fade"`) from the desk view. A hotspot `closeup` pointing at a
  CCTV view works but `check:content` warns that it is not a close-up.
- In CCTV mode the view's hotspots, exits and text are ignored. The bottom zone goes back. **Single layout**: the
  left / right zones cycle through every active feed, in list order. **`split4`**: a 4-way overview, quadrant n =
  the first active feed with `"channel": n` (row-major: 1 top left, 2 top right, 3 bottom left, 4 bottom right); a tap
  zooms into that channel, left / right then cycle that channel's feeds, back returns to the overview, back again
  leaves. In split4 every feed needs a `channel`. Without WebGL2 the split falls back to the single layout.
- A feed renders its `view` (resolved with its variants, lit, no darkness, flashlight, parallax, layers or text),
  its loop, and its `overlayClip` (else the view's overlay). `still` replaces the view's still (feed stills are built
  at 1024×768). Pointing every feed's `view` at the monitor view and giving each its own `still` is the simple way;
  the monitor view itself needs no loop.
- **Label**: `name` top left; bottom right `YYYY-MM-DD HH:MM:SS`, ticking from the moment the feed is shown. The date
  is `stamp.date` or `strings["cctv.date"]` (rolling over at midnight); the time is the live game minute, or the
  fixed `stamp.minute` (a DVR replay). `stamp.alt` + `altEvery` (seconds, default 1) alternate with a second date.
  `noSignal: true` shows heavy static and `strings["cctv.noSignal"]`.
- Each feed shown is marked **seen** (its id) and raises `cctvFeed` (target = feed id); the split overview does this
  for every quadrant shown. Text that must be readable on a feed (the banner) has to be in the feed still.
- At most 2 animated feed overlays play at once in the split overview (the first two channels with one).
- `{ "do": "cctv", "open": true, "feed": "<id>" }` enters CCTV mode on the current view's feeds, or, from a view that
  has none, on every active feed of every CCTV view. A feed with a channel opens zoomed into that channel.

---

## 7. Variants: how a view resolves

Every time the view is shown or the state changes, the engine resolves it (`src/core/resolve.ts`):

1. Start from the view's own fields.
2. **Every variant whose `when` holds applies, in list order; later ones override earlier ones.** Order the list
   from the base state to the most specific (endings last).
3. Then hotspots and text overlays are filtered by their own `when`; exits whose `when` is false are dropped unless
   they have `locked`; light-only images and feeds are filtered by their own `when`.

| `Variant` field | Effect |
|---|---|
| `id`, `when` | Required. Use the WORLD asset id (`VAR_302_RIGHT_NET`) where the variant shows one. |
| `still`, `depth` | Replace. |
| `dark` | **Replaces the whole DarkSpec**: restate `mode`, `level`, `ambientMask` and `glow`. |
| `loop` / `overlayClip` | A `LoopRef` replaces it; `null` removes it. |
| `lightOnly` | Appended. |
| `hideHotspots`, `hideExits` | Remove by id from the list as it stands at this point (an earlier variant's additions included; a later variant can add them back). |
| `addHotspots`, `addExits` | Added; an item with an existing id replaces it in place. |
| `addText` | Upsert by id (replace an overlay's text or colour by reusing its id). |
| `addSounds` | Appended. |
| `addLayers` | Upsert by id, **merged field by field** over the existing layer (restate only what changes; a field cannot be unset, but e.g. `"pattern": "steady"` can be set). |
| `addPreload` | Appended to `View.preload`. |
| `signal` | Overrides the bars (the last applied variant that sets it wins). |
| `fade` | Seconds of cross-dissolve when this variant switches on or off; `0` = hard cut. When several switch at once the longest wins; default 0.45 s. |

Turns, `yaw`, `parallax`, `feeds`, `back` and `backClip` cannot be changed by a variant.

**When a view re-resolves.** On arrival, and whenever a flag, the minute or the chapter changes, or the player
changes a setting. Conditions that read only timers, signal, `seen` or `at` do not by themselves re-resolve the view
on screen: drive visual changes with flags. If the new resolution changes the picture (still, depth, dark, light-only
images, loop, overlay, parallax) the view cross-dissolves using the switching variants' `fade`; if only text or
layers changed, they update in place without a dissolve. Exits and hotspots update silently.

**Composites, not patches.** The engine has no patch or decal support. Where WORLD describes independent patch
states that stack (slipper row, bed 6, prints), each combination that can occur is one full-frame still made at
asset time. Write one variant per combination and order them so the most specific one is last (the composite ids
here are illustrative; use the ones the asset team records):

```json
[
  { "id": "VAR_302_DOOR_NOPINK", "when": { "flag": "erasure", "gte": 1 }, "still": "assets/img/var_302_door_nopink.webp" },
  { "id": "VAR_302_DOOR_SLIP6", "when": { "hour": { "gte": "00:00" } }, "still": "assets/img/var_302_door_slip6.webp" },
  { "id": "VAR_302_DOOR_SLIP6_NOPINK", "when": { "all": [{ "hour": { "gte": "00:00" } }, { "flag": "erasure", "gte": 1 }] },
    "still": "assets/img/var_302_door_slip6_nopink.webp" },
  { "id": "VAR_302_DOOR_SLIPDOOR", "when": { "hour": { "gte": "04:44" } }, "still": "assets/img/var_302_door_slipdoor.webp" },
  { "id": "VAR_302_DOOR_SLIPDOOR_NOPINK", "when": { "all": [{ "hour": { "gte": "04:44" } }, { "flag": "erasure", "gte": 1 }] },
    "still": "assets/img/var_302_door_slipdoor_nopink.webp" }
]
```

---

## 8. Hit testing, areas and the visible frame

**A tap** is resolved in this order (`Game.handleTap`):
1. While anything blocks input (a move, a cutscene, a choice, a document, a trace, an hour card, hotspot or exit
   actions), taps are ignored.
2. In CCTV mode, taps go to the CCTV controls (§6.6).
3. **Hotspots** under the finger: the one with the smallest area wins (ties: the later one in the list).
   `needsLight` hotspots count only where the scene is lit.
4. Otherwise **exits** under the finger, the same way.
5. Otherwise the **turn zones**, which are screen-relative: the left 12 % and right 12 % of the screen width (on a
   phone: the whole side gutter plus 12 % of the picture's width), and the bottom 10 % of its height (back; this one
   wins in the corners). A close-up without `turns.back` backs out from the bottom zone.
6. Otherwise, with the flashlight on, the beam moves to the tap.

Hotspots and exits beat turn zones, so an area inside a turn strip steals the turn there. Expressed as frame
fractions on landscape iPads, the side strips are x < 0.134 and x > 0.866, and the back strip starts at y ≈ 0.86
(1180×820), 0.885 (4:3 iPads), 0.84 (iPad mini) or 0.82 (Safari with its bars). Leave part of every strip free, or
cover a strip on purpose to replace a turn with a clip (§20.8).

**What is visible.** The 4:3 still is drawn **cover-fit** (it fills the screen and the overflow is cropped) as long as
that crops at most 12.5 % of its height (`MAX_CROP`, `src/core/zones.ts`); on wider screens (phones in landscape,
16:10 desktops, Safari with its bars) the crop stays at 12.5 % (split top / bottom) and the rest of the width shows as
dark side gutters, with the whole width of the still on screen. The still is then zoomed by 3.9 % so parallax never
shows an edge, and shifted by parallax up to 1.5 % of the width. Visible frame fractions:

| Screen (CSS px, landscape) | Visible x | Visible y |
|---|---|---|
| 4:3 iPads (1024×768, 1366×1024, 1376×1032) | 0.02–0.98 | 0.02–0.98 |
| iPad 10th gen / Air 11 (1180×820) | 0.02–0.98 | 0.054–0.946 |
| iPad Pro 11 (1194×834) | 0.02–0.98 | 0.052–0.948 |
| iPad mini (1133×744) | 0.02–0.98 | 0.079–0.921 |
| anything wider than 1.524:1: phones in landscape (iPhone SE … Pro Max, Android), Safari with toolbars, 16:10 | 0.02–0.98 (+ side gutters) | 0.079–0.921 |

Keep everything the player must see or tap inside **x 0.04–0.96, y 0.10–0.90**. Text quads and story detail near
the top or bottom edge may be cropped. `tests/render/phone-fit.test.ts` checks the content at the crop limit: every
hotspot and exit at least 60 % on screen, every text line (and painted text background) fully on screen. Areas use the full still's coordinates; they are never relative to the
visible part.

**Writing areas.** A rect `[x0, y0, x1, y1]` is fastest; use a polygon for slanted or irregular objects (a door in
perspective, a bunk ladder). Make tap targets at least 0.04 × 0.05 of the frame (about 44 px). Draw areas with the
dev hotspot editor (§25), which copies schema-valid JSON. Turn on 显示可互动区域 (hints) in Settings to see every
hotspot, exit and turn zone outlined.

---

## 9. Darkness, the flashlight, `needsLight` and `lightOnly`

### 9.1 DarkSpec

```json
{ "mode": "shader", "level": 0.9, "ambientMask": "assets/depth/v_c_east_amb.png", "glow": 0.6 }
```

| Field | Meaning |
|---|---|
| `mode` | `none`: the view is lit (lights on, 22:50 and dawn). `shader`: the dark layer is graded from the lit still. `image`: the dark layer is the edit in `image` (a `DRK_` still), plus whatever the loop and overlay change. |
| `level` | Darkness for `shader` and `image` (default 0.9, about 8 % luminance, cold and desaturated). Higher is darker. |
| `ambientMask` | Greyscale image (1024×768 PNG). White areas keep their colour, dimmed and cooled (window glow, exit signs, the porch light); a value above 0.5 also counts as lit for `needsLight`. Name it with `_amb` (`assets/depth/<view>_amb.png`) so the preloader loads it as a map. |
| `glow` | 0..1: bright, saturated pixels keep their colour in the dark grade, and keep it during transition clips (signs stay lit through a walk). |

A view with no `dark` is lit. Loops and overlays are graded with the still. A transition clip ramps darkness,
level and glow from its start view's values to its end view's over the clip, so a clip between two dark views
stays dark. A variant's `dark` replaces the whole spec.

For `mode: "image"`, `level` grades only the loop and overlay delta over the `DRK_` still (the still itself is shown
as it is). Clips into or out of such a view do not use `level`: they grade to the level measured from the `DRK_`
still itself (the shader level that makes the lit still look as dark as the edit: 302 with the silhouette about
0.9, `V_BAL` / `V_ROOF` about 0.6), so `level` does not need to approximate the picture. An overlay clip cut from
the `DRK_` edit itself is marked `"dark": true` on the clip (§12) and is not graded at all.

### 9.2 The flashlight

The player switches it from the phone's quick button; a drag moves the beam (and so does a tap on empty space).
The beam is a soft circle of radius 0.2 frame widths. Inside it, a dark view shows the lit still with a warm beam
grade plus its light-only edits; outside it, the dark grade; around it, a faint halo. In a lit view the beam only
warms the picture (and still reveals light-only edits). The state (`on`) is saved.

`{ "do": "flashlight", "on": true, "flicker": 0.6 }` switches it from the story. `flicker` 0..1 adds dropouts (0 is
a faint shimmer); `"disabled": true` forces it off and greys the button until `"disabled": false` (not saved: every
session starts enabled). The torch never runs out.

### 9.3 Light-only images

```jsonc
"lightOnly": [{ "image": "assets/img/lt_st_gate_4f_prints.webp", "when": { "hour": { "gte": "01:00" } } }]
```

An `LT_` image is an RGBA cut-out of the lit still (same framing; alpha where the edit differs). It is drawn
**only inside the beam**, in dark and lit views alike, never under an ambient mask or a light layer. At most 4 per
view state (the rest are ignored). The build keeps their alpha. Variants append to the list; condition a light-only
image off when a variant shows a still it no longer matches.

### 9.4 `needsLight`

A `needsLight` hotspot counts only where the scene is lit at the tap point: the view's `dark.mode` is `none`; or the
ambient mask is above 0.5 there; or an active `light` layer is brighter than 0.5 there; or the flashlight is on and
the point is within 0.9 × the beam radius of its centre. A tap on an unlit `needsLight` hotspot falls through to
exits and turns, or moves the beam there (so a second tap then works). The headless runner always counts
`needsLight` hotspots as lit.

Text overlays and document blocks also have `lightOnly` (§10, §14): text shows only inside the beam; a document
block shows only when the reader opens while the view is lit or the flashlight is on.

---

## 10. Text overlays and hands

All readable in-world text is engine text: door cards, floor numbers, banners, notice boards, fog writing, the 1999
board, the framed rules. Never bake story text into a still.

```json
{ "id": "card_zn", "quad": [[0.452, 0.392], [0.548, 0.390], [0.548, 0.418], [0.452, 0.420]], "text": "四号床　周宁",
  "hand": "print", "color": "rgba(29, 27, 24, 0.85)", "size": 0.7, "when": { "flag": "erasure", "lt": 1 } }
```

| `TextOverlay` field | Meaning |
|---|---|
| `id` | Unique in the view; a variant's `addText` with the same id replaces it. |
| `quad` | Corners top left, top right, bottom right, bottom left, in frame fractions. The text box is mapped onto the quad in perspective and moves with parallax. |
| `text` | Centred horizontally and vertically, line height 1.25; `\n` breaks lines. |
| `hand` | Hand id (font). Default: a system serif. |
| `color` | Any CSS colour (default dark ink `#1d1b18`). Use `rgba()` for fading ink. |
| `size` | Font size as a fraction of the quad height (default `min(0.8, 0.9 / (lines × 1.25))`). |
| `bg` | A CSS colour painted behind the quad (banner cloth `#a3201c`, a paper strip). |
| `effect` | `emboss` or `scratch` (carved), `fog` (finger in fog), `glow` (emissive: full brightness in the dark, never masked). Each preset sets a default colour that `color` overrides. |
| `reveal` | Seconds of a left-to-right write-on the first time the text is visible in this view (once per view and overlay per session). |
| `lightOnly` | Shown only inside the beam (takes precedence over `glow`). |
| `when` | Shown while it holds. |

Text is part of the picture (WebGL renderer): it is drawn onto the still inside the compositor, so it takes the
surface's light and shadows, its texture (paper fibres, plaster, cloth folds show through ink), the dark grade, the
beam, depth parallax, dissolves, turns and film grain exactly as the photo does. Dark ink multiplies into the surface;
light paint, chalk and `bg` strips cover it but are shaded by it and dimmed in a dim spot (a white card in a dark
corridor is not paper-white). Painted text without `bg` in the print hand gets ragged stencil edges and patchy wear;
handwriting a little; print on a `bg` strip almost none. So choose `color` as the ink or paint colour (its albedo),
not as the colour it should appear on screen.

In a dark view text is exactly as visible as the surface it is on: dark ink on a pale notice can be read faintly in a
dim room and clearly in the beam; text on a dark wall disappears with the wall. `glow` text is emissive (added after
the dark grade, with a soft halo; in a lit room it shows as pale paint); `lightOnly` text (and its `bg`) exists only in
the beam core. `emboss` / `scratch` are carved: shaded relief that rakes under the torch; `fog` is a soft-edged wipe.
Text inside a `light` layer is not lit by it: use `"effect": "glow"` for a lit sign. Clips and CCTV feeds paint no text;
a dissolve carries each picture's own text. Keep quads inside the visible frame (§8).

The DOM fallback renderer (`?render=dom`) still overlays text as DOM elements: there, ordinary text in a dark view shows
at 12 % opacity outside the beam, and text hides during moves, dissolves and CCTV.

Fading a door-card line and replacing it with □□ (erasure feedback) is two upserts of the same id:

```json
[
  { "id": "VAR_C_DOOR_E1", "when": { "flag": "erasure", "gte": 1 },
    "addText": [{ "id": "card_zn", "quad": [[0.452, 0.392], [0.548, 0.390], [0.548, 0.418], [0.452, 0.420]], "text": "四号床　周宁", "hand": "print", "color": "rgba(29, 27, 24, 0.3)", "size": 0.7 }] },
  { "id": "VAR_C_DOOR_E2", "when": { "flag": "erasure", "gte": 2 },
    "addText": [{ "id": "card_zn", "quad": [[0.452, 0.392], [0.548, 0.390], [0.548, 0.418], [0.452, 0.420]], "text": "四号床　□□", "hand": "print", "color": "rgba(29, 27, 24, 0.5)", "size": 0.7 }] }
]
```

The variant's item replaces the whole base item, `when` included. Text changes are instant (there is no dissolve
for text; `reveal` is the only animated text), so a "fade" of a line is a step to a paler `rgba` colour.

---

## 11. Loops, overlays and scene layers

### 11.1 Loops and overlay clips

```jsonc
"loop": { "clip": "L_BED6_NET", "region": [0.02, 0.05, 0.34, 0.62] }
```

`loop` and `overlayClip` are `LoopRef`s: a clip id and an optional region (default the clip's own `region`, else the
full frame). Both play continuously, blended over the still inside a feathered rectangle. A view state has at most
one of each. `loop` should name a `kind: "loop"` clip (warning otherwise). A variant replaces either one, or removes
it with `null`; removing a seamless loop shows the still, which matches the loop's first frame, so `"loop": null` is
how a moving thing freezes (the tree at 01:00). A `playClip` on the `overlay` layer temporarily takes the overlay
slot. If the view is replaced by another picture of itself while the overlay clip loads or plays (a variant
dissolve), the overlay goes on every live picture of the view and survives the swap.

**Dark footage** (`Clip.dark: true`, §12): a clip cut from a `DRK_` edit is already dark. Played as an overlay on a
dark view it replaces the dark layer inside its region as it is, after the grade, instead of being mixed into the
lit picture and graded again (which crushes it to a black rectangle); the beam still shows the lit still there, like
the `DRK_` edit itself. `S_NET_SIL` (the seated silhouette lifting its head on `V_302_RIGHT` at 01:00) is the one
such clip. The flag lives on the clip; the `playClip` action has no `dark` field.

### 11.2 Scene layers

Procedural light and weather drawn by the renderer, no image assets.

```jsonc
"layers": [
  { "id": "x2", "kind": "light", "rect": [0.47, 0.17, 0.53, 0.22], "color": "#3cff8c", "glow": 0.35 },
  { "id": "snow", "kind": "snow", "rect": [0.30, 0.12, 0.72, 0.55], "wind": 0.7 },
  { "id": "beam", "kind": "light", "shape": "ellipse", "rect": [0.05, 0.25, 0.30, 0.70], "to": [0.62, 0.18, 0.90, 0.62], "dur": 6,
    "color": "#fff2d8", "glow": 0.15, "when": { "flag": "check2330", "eq": "sweep" } }
]
```

| `SceneLayer` field | Meaning |
|---|---|
| `id`, `kind` | Required. Kinds: `light`, `snow`, `steam`, `dust`, `frost`. |
| `rect` | Area (default full frame). |
| `when` | The layer is active while it holds. |
| `in`, `out` | Seconds of ramp when it switches on / off (default 0.4 / 0.4). |
| `strength` | 0..2, default 1: light intensity, snow and dust density, steam opacity (capped at 1: above 1 adds nothing), frost coverage. |
| `color` | Hex tint (light default white; the others have soft built-in tints). |
| `glow` | Light only, 0..2: an additive bloom halo that reaches a little past the rect. |
| `pattern` | Light only: `steady`; `hum` (a healthy fluorescent tube: a faint shimmer, and about once every 10 s a 150 ms dip to about 70 %); `flicker` (a failing tube: random dropouts); `pulse`; `strobe`; `dead` (darkens the area by 70 % × strength, even under the beam). |
| `rate` | Hz for flicker / pulse / strobe / hum (defaults 9 / 0.6 / 8 / 2). For `hum`, one slot in 20 dips, so a higher rate dips more often. |
| `shape` | Light only: `rect` (default) or `ellipse` (soft edged). |
| `to`, `dur` | Light only: the rect glides to `to` over `dur` seconds after the layer activates (beam sweeps, a flare). |
| `wind` | Snow, steam, dust: horizontal drift −1..1 (snow 0 falls straight). |
| `from` | Frost: where it grows from (`top`, `bottom`, `left`, `right`, `center`, `all`). Frost grows as its in-ramp goes 0 → 1, so `"in": 8` grows it over 8 s. An edge origin grows with a slight fan and a slow wobble along its front, not a straight line. |

Behaviour: layers listed when the view is shown appear at once; one that appears later ramps in with `in`; an
`active` flip ramps from its current alpha; a layer that leaves the list fades with its last `out`. A view that
comes on screen out of a clip (the end of a transition, or the view shown after a base-layer `playClip`) ramps its
active layers in from nothing over their `in`, at most 0.4 s (`"in": 0` still shows at once), because clips draw no
layers; layers that are off or fading out stay hidden, and sweeps restart on arrival. Turning away and
back restarts the view's layers (a sweep replays). Variants upsert layers by id, merged field by field. A
layer-only change never dissolves the view. In a dark view a `light` lights its area with its tint; in a lit view a
light whose intensity drops below 1 (hum, flicker, pulse, strobe) dims its area. Use `hum` on healthy lit tubes (the lit
corridor states `ST_C_EAST_LIT` / `ST_C_DOOR_LIT`, the hall at dawn) and keep `flicker` for a tube that is meant to be
failing (the 水房 tube, the far tube in `V_C_WEST`). `dust`
shows mostly inside the beam. `steam` in a lit view mixes the picture toward its colour (at most 90 %, so give pale
wisps over a pale wall a grey `color` such as `#9aa4ae`); in a dark view the dark grade would crush the wisps, so
they are also added back after the grade, faintly outside the beam and brighter where the beam crosses them (the
office tea at 01:00 and 04:44 runs at strength 1 in a tight rect above the rim).
Layers are not drawn during clips, in CCTV mode or on the DOM fallback renderer. **At most 8 layer ids per view**
(base plus all variants); more is a warning and the extra ones are ignored. Steam and frost cost fill rate: keep
their rects tight. Every layer needs an `id`.

### 11.3 Breath puffs and other periodic effects

There is no breath layer. Use a periodic background condition trigger (the same shape as the nudges in §20.10):

```json
{ "id": "breath_puff", "on": "condition", "once": false, "background": true,
  "when": { "all": [{ "timer": "breath", "gte": 6 }, { "flag": "erasure", "lt": 2 }] },
  "actions": [{ "do": "effect", "kind": "breath" }, { "do": "timer", "id": "breath" }] }
```

Start the `breath` timer in the night's `start` trigger. The game's `sys_breath_puff` fires every 7 s everywhere
except the warm office while erasure is below 2 (DESIGN §5: breath fog is the erasure-0 marker in every room). The
puff is lit by the picture behind it, so it fades out on black frames (lap blackouts, fade-to-black clips, `black`
moves) and needs no condition for them.

### 11.4 Preloading

The engine warms, for the current view: its still, depth, dark image, ambient mask, light-only images, loop and
overlay; its exits' transition clips, its hotspots' interaction clips and the reversed back clip; its `preload` and
the applied variants' `addPreload`; its CCTV feeds; the media of every trigger that targets the view, its location,
its current hotspots or its current exits (`playClip`, `goto` and `jumpScare` clips, `jumpScare` images and sounds,
following `run` into sequences); the stills of views one hop away; and the ambience and pools of neighbouring
locations; last, with whatever video slots are left, the loops of the views its turns reach (a turn has no clip to
cover a cold loop). At most 6 videos hold a decoder (loop, overlay and 4 preloaded clips), so keep **at most 4 clip
exits or hotspot clips per view state**.

**Not warmed automatically:** sounds played by `sound` actions and voice lines played by `say`. A one-shot sound
whose file is not decoded within 0.3 s of its start is skipped, and a voice line not loaded within 2.5 s plays as
subtitles only. List the sound and voice ids of every scripted beat in the `preload` of the views where the beat can
start (or the `addPreload` of the variant that sets it up):

```jsonc
"preload": ["V02", "V03", "V04", "V05", "V06", "V07", "V08", "V09", "X01", "X02", "GS_PA_CHIME", "OS_BREAKER_CLUNK"]
```

A `preload` entry is a clip id (its file and cue sounds), a sound or voice id, or otherwise an image path (which
must be used somewhere else in the content, or the check warns).

---

## 12. Clips and derived clips

```json
{ "id": "T_DOOR_OUT", "kind": "transition", "file": "assets/video/t_door_out.mp4", "duration": 2.4, "from": "V_302_DOOR", "to": "V_C_EAST",
  "cues": [{ "t": 0.15, "sound": "DR_HANDLE_TURN", "at": { "az": 0, "dist": 1 } }, { "t": 0.5, "sound": "DR_DORM_OPEN", "at": { "az": 0, "dist": 1.2 } }] }
```

| `Clip` field | Meaning |
|---|---|
| `kind` | `loop` (view loops), `transition` (exits, `goto`), `interaction` (hotspot clips, `backClip`), `story` (`playClip`, overlays; also allowed on exits), `jumpscare`. The check warns when a clip is used against its kind. |
| `file` | `assets/video/<id lower>.mp4`. |
| `duration` | Seconds, > 0. The build retimes the raw file to exactly this. |
| `from`, `to` | First / last frame ids (a view, variant or SHOTLIST id) for the frame-match report. Transitions and interactions without them warn. |
| `region` | The frame region the file covers (masked loops and overlays); the file is cropped to it. Use the same region in the view's `LoopRef`. |
| `cues` | Sounds on the audio clock, `t` seconds after the first frame is shown (`at`, `gain` optional). They play for exits, `goto`, back clips, hotspot clips, `playClip` and jump-scare clips. |
| `footsteps` | Default true: an exit through this clip also plays procedural footsteps (`step_<surface>`, about 1.7 per second). `false` when the cues carry the steps (no current clip does: the stair clips use `step_stairs` from the stairwell's `surface`). |
| `endFade` | Seconds of the final crossfade into the arrival view (default 0.13; `0` = hard cut). An `endFade` of at most 0.3 s (the default included) **starts that long before the clip ends**, while its last frames still play, so a clip still moving at its end does not halt before the dissolve. A longer one (a darkness handoff, the lap blackout) starts from the clip's last frame. |
| `startFade` | Seconds of the dissolve from the view into the clip's frame 0 (default 0.15, at most 2). Longer for a clip that starts on black (`T_ST_UP_G` 0.4) or to let glows dim with the move (the corridor and stair walks 0.35). |
| `startZoom` | 0.95..1.1, default 1: how much tighter frame 0 is framed than the start still (1.02 = 2 % zoomed in). During the start dissolve the view pushes in to the clip's framing (eased ahead of the dissolve), so the two pictures line up instead of double-exposing. Measure it on frame 0 against the still (the current values run from 1.006 on the stair clips to 1.032 on `T_C_TO_ST`). |
| `dark` | The footage is already dark (cut from a `DRK_` edit): as an overlay on a dark view it replaces the dark layer as it is, after the grade (§11.1). Only `S_NET_SIL`. |
| `essential` | Metadata; the engine ignores it. |
| `derive` | Built from another clip at asset time (below). |

**Start.** A clip (a transition, or a base-layer `playClip` from a view) is decoded and held on frame 0; the view
dissolves into it over `startFade` (pushing in by `startZoom`), and only then does it run. `onStart` and cue `t` 0
are when it starts running. Frame 0 must keep matching the start still. When the departing picture on screen is not
the still the clip was made from (`from` names a view or variant whose still differs: the erased pink slippers, the
sixth pair, wet prints), the start dissolve is at least 0.5 s, so the variant detail fades instead of popping away
(an explicit `"startFade": 0` stays a cut).

**End.** A transition (an exit or a `goto` with a clip, a back clip) plays full frame, then crossfades into the
target view; its last frame must match the target
still. When the arrival resolves to another still than the one the clip ends on (`to` names a view or variant; the
arrival is a variant such as `VAR_ST_UP_6F_OPEN`, `VAR_ST_DOWN_PRINTS`, `VAR_WR_TAPS_CUP6`, `VAR_OFF_BACK_NOKEY`,
`VAR_C_EAST_PRINTS`), the engine holds the clip's last frame and dissolves over at least 0.6 s, so the change reads as
a reveal rather than a morph. A longer own `endFade` is kept and `"endFade": 0` stays a hard cut; no content is
needed, but keep `from` / `to` accurate, since both reveal dissolves read them. The arrival view's layers ramp in
(§11.2). If the file cannot start within about 1.5 s the move falls back to a walk. Audio turns to the new view's yaw
over the clip's duration.

### 12.1 Derived clips

Derived clips cost nothing to generate: `npm run assets:build` makes them from the source file with ffmpeg.

```json
[
  { "id": "L_302_TREE_SLOW", "kind": "loop", "file": "assets/video/l_302_tree_slow.mp4", "duration": 6.0, "region": [0.3725, 0.2651, 0.6075, 0.6847],
    "derive": { "retimeOf": "L_302_TREE" } },
  { "id": "L_BED6_NET_PP", "kind": "loop", "file": "assets/video/l_bed6_net_pp.mp4", "duration": 8.0, "region": [0.06, 0.06, 0.54, 0.5421],
    "derive": { "pingpongOf": "L_BED6_NET" } },
  { "id": "T_ST_DOWN_FAST", "kind": "transition", "file": "assets/video/t_st_down_fast.mp4", "duration": 2.2, "startZoom": 1.006, "startFade": 0.35,
    "derive": { "retimeOf": "T_ST_DOWN" } },
  { "id": "T_C_WALK_W_LAP", "kind": "transition", "file": "assets/video/t_c_walk_w_lap.mp4", "duration": 1.6, "startFade": 0.35, "endFade": 0.8,
    "derive": { "retimeOf": "T_C_WALK_W", "trim": [0, 1.6], "grade": { "fadeOut": 0.4 } } },
  { "id": "T_DOOR_OUT_N", "kind": "transition", "file": "assets/video/t_door_out_n.mp4", "duration": 2.6, "endFade": 0.6,
    "derive": { "gradeOf": "T_DOOR_OUT", "grade": { "fadeOut": 0.5 } } },
  { "id": "S_CCTV_1999_M", "kind": "story", "file": "assets/video/s_cctv_1999_m.mp4", "duration": 5.0,
    "derive": { "gradeOf": "S_CCTV_1999", "grade": { "tint": [1.08, 1.08, 1.11], "saturation": 0.93 } } }
]
```

| `derive` field | Meaning |
|---|---|
| `reverseOf`, `pingpongOf`, `retimeOf`, `gradeOf` | The source clip and the operation. **Exactly one.** `gradeOf` is the identity op (for a graded copy). |
| `trim` | `[start, end]` in source seconds, applied first. Must lie inside the source's duration. |
| `grade` | Applied after the op: `exposure` (EV), `saturation` (1 = unchanged, 0 = grey), `tint` (per-channel gain), `fadeIn` / `fadeOut` (seconds to / from black, in final seconds; together not longer than the clip). |
| `speed` | Ignored by the build: the result is always fitted to the derived clip's `duration`. |

Rules: a derived clip needs its own `file`; it may derive from a derived clip (a grade of a trim is fine); a source
with a `region` needs the same `region` on the derived clip. Cues: a derived clip without its own `cues` inherits its
source's (mirrored for `reverseOf`, rescaled to the new duration, shifted and filtered by `trim`). Never generate a
derived file yourself. A retime that slows the source down by more than 10 % is frame-blended (no repeated frames),
and a trimmed or retimed derived loop gets the same 8-frame seam blend as a built loop (a ping-pong needs none).
Every built loop's frame 0 is then matched in brightness to its still (§22).

**No reversed walks or rewinding loops** (POLISH_TODO 1–2): a reversed clip shows the camera walking backwards and a
ping-pong of anything but breathing visibly rewinds, so the game uses neither (`L_BED6_NET_PP` is the one ping-pong).
Leave a place with a forward clip or a procedural walk and its door sound; slow a loop with `retimeOf` instead.

**Darkness handoff** (a clip into a place that should come up darker than the clip's last frame): grade the reuse
with a `fadeOut` (0.4–0.6 s), set a matching longer `endFade` (0.6–0.8), and give the arrival view its `dark` spec so
it comes up under the flashlight (`T_DOOR_OUT_N`, `T_DOOR_IN_N`, `T_ST_DOWN_1F`, the lap blackout `T_C_WALK_W_LAP`).
**Back clips**: a close-up's `backClip` names the forward clip, and the engine plays the clip whose
`derive.reverseOf` is that id when backing out. No close-up uses one now: `C_LOCKER` backs out with the 450 ms
crossfade, and a `leaveView` trigger plays `DR_LOCKER` (`sys_locker_close`).

---

## 13. Audio

### 13.1 Sound

```json
[
  { "id": "AMB_ROOM_NIGHT", "files": ["assets/audio/amb_room_night.m4a"], "bus": "amb", "loop": true, "stream": true },
  { "id": "OS_PIPE_KNOCK", "files": ["assets/audio/os_pipe_knock.m4a"], "bus": "sfx" },
  { "id": "GS_TALLY_CLICK", "files": ["assets/audio/gs_tally_click.m4a"], "bus": "sfx", "caption": "〔咔哒〕" },
  { "id": "FS_1999_SLIPPERS", "files": ["assets/audio/fs_1999_slippers.m4a"], "bus": "sfx", "reverb": 0 },
  { "id": "M_EXERCISE", "files": ["assets/audio/m_exercise.m4a"], "bus": "music", "stream": true }
]
```

| Field | Meaning |
|---|---|
| `files` | One or more files; several = a random pick without immediate repeats. |
| `bus` | `amb`, `sfx`, `voice`, `music` (each has a volume slider) or `ui` (never stopped by endings). |
| `loop` | Loops. Default: as an ambience / view placement, `true` for the `amb` bus; from a `sound` action, `false`. |
| `stream` | Stream through a media element instead of decoding (long beds and music). At most 3 streamed beds per location. |
| `gain` | Multiplies every play. |
| `positional` | `false` keeps the sound unpositioned even when a placement gives it an `at`. Otherwise a sound is positional exactly when it is played with an `at`. |
| `reverb` | Reverb send 0..1. Default: 1 when positional, 0.5 for unpositioned `sfx` / `voice`, 0 for other beds; PA routing is always dry. `0` is the dry 1999 signature. |
| `caption` | Subtitle (e.g. `〔咔哒〕`) shown for 1.5 s when the sound is played by a `sound` action, a jump scare or a clip cue, with subtitles on and no voice subtitle showing. Ambience, pools, view placements, footsteps and UI sounds are never captioned; play the sound from a trigger to caption it. |
| `essential` | Metadata; ignored. |

### 13.2 Placement coordinates

Every placement is relative to the **location**, not the view: `az` clockwise from north (the building compass),
`el` up, `dist` metres from the location's origin (WORLD gives each location's origin). The player stands at the
origin and the engine rotates every source by the current view's `yaw` (animated during turns and clips), so a
sound at az 225 stays at bed 6 whichever way the player faces. HRTF panning is used (with an equal-power fallback
beyond 24 positional sources).

### 13.3 SoundPlacement (ambience and view sounds)

```json
[
  { "sound": "AMB_WIND_STRONG", "at": { "az": 180, "dist": 4 }, "occlusion": 0.6, "when": { "hour": { "lt": "01:00" } } },
  { "sound": "AMB_STAIR_DRAFT", "at": { "az": 90, "dist": 8 }, "occlusion": { "flag": "gate_3f_open", "closed": 0.7, "open": 0 } },
  { "sound": "GS_SHIVER_SYNC", "at": { "az": 225, "el": 25, "dist": 3 }, "tension": [0.7, 1], "sync": "breath" },
  { "sound": "AMB_TUBE_HUM", "gain": 0.5, "tension": [0, 0.6] }
]
```

| Field | Meaning |
|---|---|
| `sound` | Sound id. |
| `at` | Position; omit for an unpositioned bed. |
| `gain` | Multiplier. |
| `occlusion` | 0..1, or `{ flag, closed, open }`: `open` while the flag is truthy, `closed` otherwise. |
| `when` | The placement plays while it holds (re-checked on every flag, minute and chapter change). |
| `tension` | `[min, max]`: audible only while the effective tension is inside the range, fading over 0.15 outside it. Effective tension = the story's tension plus up to 0.2 for lingering in one location (nothing for 25 s, then rising over 120 s). |
| `sync` | `"breath"`: a looping placement starts in phase with the player's breath loop and follows its rate (only when `player_breath` is a real sample). |

Location `ambience` plays in every view of the location; a view's `sounds` (plus applied variants' `addSounds`)
only while that view is current. A placement of the same sound at the same spot keeps playing across views and
variants. A placement whose sound does not loop plays once each time it becomes active.

### 13.4 OneShotPool

```json
{ "id": "creaks", "sounds": ["MV_BED_CREAK"], "minGap": 40, "maxGap": 120, "az": [45, 135], "el": [20, 30], "dist": [2, 3],
  "noRepeat": 1, "gain": 0.7, "when": { "all": [{ "hour": { "gte": "23:00" } }, { "hour": { "lt": "04:44" } }, { "not": { "flag": "pipes_off" } }] } }
```

Each pool fires every `minGap`–`maxGap` seconds (minimum 0.25; the first gap after entering the location is
shorter), picks a sound avoiding the last `noRepeat` picks, and a random position: `az` range (wraps through 360
when the first value is larger, e.g. `[300, 60]`), `el` range (default 0) and `dist` range. `when` is checked at
fire time: an inactive pool skips that slot and waits a fresh gap. Pools stop when the location changes.

### 13.5 Buses, occlusion, PA, silence

- **Occlusion** is a low-pass plus gain drop, 0..1. Placements take a number or a flag link; `sound` actions take a
  number; voice lines take a number or their `fx` default.
- **PA**: `"pa": true` on a `sound` action, or a voice line with `"at": "pa"` / `"fx": "pa"`, plays through the PA
  chain (telephone band, soft distortion, small-room IR) from every `speakers` position of the current location,
  dry. A jump scare's sound is never PA-routed (play a PA sound next to it).
- **`silence`** ducks the `amb`, `sfx`, `voice` and `music` buses to near silence and the heartbeat / breath / drone
  layer to 10 % for its duration, then recovers over about 0.6 s. Sounds started during it are ducked too.
- **Endings** stop every sound except the `ui` bus.
- **Tension** (`tension` action, 0..1) drives the heartbeat, the player's breathing, a sub-bass drone and every
  placement's `tension` window.

### 13.6 Sounds the engine plays by id

Define these exact lowercase ids in sounds.json (point `files` at the AUDIOLIST files). `check:content` never warns
that they are unused.

| Id | Played |
|---|---|
| `heartbeat` | The tension layer's heartbeat loop (synthesised when absent). |
| `player_breath` | The player's breathing loop (synthesised when absent). Its clock drives `sync: "breath"`. |
| `player_breath_tense` | Optional; crossfaded in against `player_breath` as tension goes 0.5 → 0.8. |
| `step_<surface>` | Footsteps for the location's `surface`: one per turn, 3 for a clipless walk, about 1.7 per second during an exit clip (unless the clip has `"footsteps": false`). Several `files` vary the steps. Unpositioned unless `"positional": true` (then at the feet). Reverb `Sound.reverb`, else 0.55. |
| `turn` | Every turn (cloth rustle). |
| `ui_flashlight` | The player switches the flashlight. |
| `ui_phone` | The player opens the phone. |
| `ir_<space>` | A real impulse-response file replacing the procedural reverb of that space (e.g. `ir_stairwell`). |

```json
[
  { "id": "heartbeat", "files": ["assets/audio/br_heartbeat.m4a"], "bus": "sfx", "loop": true, "positional": false },
  { "id": "player_breath", "files": ["assets/audio/br_player_calm.m4a"], "bus": "sfx", "loop": true, "positional": false },
  { "id": "player_breath_tense", "files": ["assets/audio/br_player_tense.m4a"], "bus": "sfx", "loop": true, "positional": false },
  { "id": "turn", "files": ["assets/audio/mv_cloth_turn.m4a"], "bus": "sfx", "positional": false },
  { "id": "step_tile", "files": ["assets/audio/step_tile.m4a"], "bus": "sfx", "gain": 0.6 },
  { "id": "step_stairs", "files": ["assets/audio/step_stairs.m4a"], "bus": "sfx", "gain": 0.6 },
  { "id": "step_concrete", "files": ["assets/audio/step_concrete.m4a"], "bus": "sfx", "gain": 0.6 }
]
```

A `step_<surface>` file must be **one** footstep: the engine repeats it. The six the game uses (`step_tile`,
`step_stairs`, `step_wet`, `step_dust`, `step_snow`, `step_concrete`) are cut at build time out of the generated
step sequences (`FS_SLIPPER_TILE`, `FS_STAIRS_UP`, `FS_WET_TILE`, `FS_DUST_STEP`, `FS_SNOW_CRUNCH`,
`FS_STAIRS_DOWN`; `scripts/lib/derived-audio.ts` › `AUDIO_CUTS`, docs/ASSET_CONVENTIONS.md). Pointing a `step_` id at
a whole sequence plays several steps per step.

### 13.7 Voice lines

```json
[
  { "id": "V02", "file": "assets/audio/vo/v02.m4a", "speaker": "韩桂芝", "label": "韩姨（广播）", "text": "三〇二，点名。", "at": "pa" },
  { "id": "C01", "file": "assets/audio/vo/c01.m4a", "speaker": "1999韩桂芝", "label": "", "text": "三〇二，周宁。", "at": "pa" },
  { "id": "X01", "file": "assets/audio/vo/x01.m4a", "speaker": "许静", "label": "", "text": "到。", "at": { "az": 225, "el": 25, "dist": 3 }, "reverb": 0.3 },
  { "id": "X04", "file": "assets/audio/vo/x04.m4a", "speaker": "许静", "label": "", "text": "……我叫许静。", "at": { "az": 180, "dist": 0.6 }, "fx": "glass" },
  { "id": "P01", "file": "assets/audio/vo/p01.m4a", "speaker": "庞大夫", "text": "喂？七号楼不？我家属院老庞。", "fx": "phone",
    "subs": [{ "t": 0, "text": "喂？七号楼不？" }, { "t": 1.6, "text": "我家属院老庞。" }] }
]
```

| Field | Meaning |
|---|---|
| `file` | `assets/audio/vo/<id lower>.m4a`. |
| `speaker` | Who it is (casting); also the default subtitle label (player-visible, linted). |
| `label` | Subtitle label instead of `speaker`; `""` hides it. Real roll calls: `"韩姨（广播）"`; book calls and echoes: `""`. |
| `text` | The full subtitle. |
| `subs` | Optional timed segments `{ t, text }` (ascending `t`, seconds from the start). |
| `at` | A Placement (positioned), `"pa"` (PA chain), or `"inner"` (in the head, dry). Default: unpositioned, centred. |
| `fx` | Routing preset (table below). |
| `gain` | Multiplier. |
| `duration` | Seconds; used when the file is missing (subtitles on a timer). |
| `reverb`, `occlusion` | Override the fx defaults. |
| `to`, `move` | A positioned line glides from `at` to `to` over `move` seconds (azimuth on the shortest arc). |

| `fx` | Position | Reverb default | Occlusion default | Filter |
|---|---|---|---|---|
| `none` | `at`, else centred; `"inner"` in the head | 1 positioned / 0 inner / 0.3 centred | 0 | — |
| `pa` | every PA speaker | dry | 0 | PA chain |
| `whisper` | close behind (`at` capped at 0.6 m; default az 155, el 5, 0.35 m), wobbling | 0.08 | 0 | airy high-pass |
| `phone` | unpositioned | 0 | 0 | phone band |
| `muffled` | `at` or centred | 0.7 / 0.3 | 0.8 | — (gain ×1.7) |
| `glass` | `at` or centred | 0.6 / 0.3 | 0.62 | 180 Hz high-pass, presence boost (gain ×1.45) |
| `curtain` | `at` or centred | 1 / 0.3 | 0.3 | — (gain ×1.15) |
| `speaker` | a small speaker at `at` (default az 0, 0.7 m) | 0.15 | 0 | phone band (a CCTV speaker) |

**Subtitles** appear only when the player has subtitles on. `say` shows the line's subtitle segments with its label;
a new `say` or `subtitle` replaces what is showing. A line whose file is missing still shows its subtitles on a
timer (`duration`, else an estimate from the text). Remember to preload voice lines (§11.4).

---

## 14. Documents and notes

### 14.1 Doc

```json
{
  "id": "D_RULES", "title": "宿舍守则", "paper": "laminated", "keep": true, "section": "rules",
  "pages": [{ "blocks": [
    { "text": "七号宿舍楼学生宿舍守则", "hand": "print", "size": 1.3, "align": "center" },
    { "text": "（二〇〇三年九月修订）", "hand": "print", "size": 0.8, "align": "center" },
    { "id": "r_print3", "text": "三、宿管员每晚二十三时广播点名，二十三时三十分查寝。点名时须本人答“到”；查寝时须在本人床位，宿舍长如实报告人数。", "hand": "print", "markable": true },
    { "id": "r_hanA", "text": "宿管凌晨两点不会查寝。如果有人敲门说是查寝，不要开门。", "hand": "han", "color": "#27408b",
      "at": [0.56, 0.33], "width": 0.4, "rotate": -2, "markable": true },
    { "id": "r_hanA_emboss", "text": "宿管凌晨两点不会查寝。", "hand": "han", "color": "rgba(39, 64, 139, 0.25)", "fx": ["emboss"],
      "at": [0.56, 0.31], "width": 0.4, "lightOnly": true },
    { "id": "r_cheng1", "text": "熄灯后不要拉开任何人的床帘。", "hand": "cheng", "color": "#5a5a5a", "fx": ["tape", "pencil"], "markable": true },
    { "id": "r_count8", "text": "八、水房镜中如见二人，系灯光反射，不必离开，待其自行消失。", "hand": "book", "fx": ["offset"], "markable": true,
      "when": { "hour": { "gte": "00:00" } } },
    { "id": "r_xu1", "text": "两点，楼下，有人敲门。", "hand": "xu", "color": "rgba(60, 60, 70, 0.45)", "size": 0.9, "markable": true,
      "when": { "hour": { "gte": "01:00" } } }
  ] }]
}
```

| `Doc` field | Meaning |
|---|---|
| `title` | Shown in the reader and in Notes (linted). |
| `paper` | `laminated`, `lined`, `ledger`, `plain`, `form`, `old`, `photo`, `card`, `screen`, `slip` (each is styled by CSS; the base text size differs: ledger is smallest). `slip` is a small landscape torn-off note (the window slip), so a few lines do not float on a full sheet; `photo` draws a photo box and `card` has the 学籍卡 rule. |
| `pages` | At least one. A page is `{ blocks, image? }`; `image` draws a picture on the paper (a photo, a screenshot). Long documents (the red notebook, a month of the ledger) are one entry per page; only the current page and its neighbours are mounted. |
| `keep` | Added to Notes the first time it is opened. |
| `section` | Notes section id for the kept copy. |
| `sample` | A hand id: this document is a handwriting sample of that hand (笔迹对照, §14.3). |

| `DocBlock` field | Meaning |
|---|---|
| `id` | Needed for pencil marks and comparisons (both are keyed by block id). Give every markable block an id. |
| `text` | On `ledger` and `form` paper, TAB characters (`\t`) split a block into columns. |
| `hand` | Required hand id. |
| `size` | Multiple of the paper's base size (0.3–4, default 1). |
| `color` | CSS colour; `rgba()` for faint pencil. |
| `rotate` | Degrees (−45…45). |
| `strike`, `faded` | Struck through; faded. |
| `align`, `indent` | `left` / `center` / `right`; indent in em (0–20). |
| `markable` | The player can pencil-mark it (真 → 假 → ? → none), saved by block id. |
| `when` | Evaluated when the reader opens. |
| `lightOnly` | Shown only if the reader opens while the view is lit or the flashlight is on. |
| `at`, `width` | Absolute placement: top-left corner and width as page fractions (width 0.05–1). Taken out of the text flow and not shrunk by the page fit; without `width` the block does not wrap. |
| `fx` | Any of `tape`, `smear`, `offset` (book print), `emboss`, `pencil`. |

Flowing blocks run top to bottom and the page's text is shrunk to fit. Opening a document (through a hotspot `doc`,
a `doc` action, a Notes tap on a kept doc, or a chat message's `doc`) marks the doc id **seen**, adds it to Notes if
`keep`, blocks until the player closes it, then raises `docClosed` (target = doc id). Whether `lightOnly` blocks
show is decided when it opens. In Notes a kept doc is listed with its title; opening it shows the reader again with
the current state.

A document that a player already read on an earlier loop night can say so:

```json
{ "text": "记得", "hand": "zn", "align": "right", "size": 0.8, "when": { "remembered": "D_DUTYLOG" } }
```

### 14.2 Pencil marks

Marks are saved in `state.marks` by block id and survive the loop when `carryOver` has `"marks"`. A block id used in
two documents shares one mark (a warning).

### 14.3 笔迹对照 (handwriting comparison)

A doc with `"sample": "<hand id>"` that the player has read or kept is a sample. In any other document whose page has
markable blocks a 对照 toggle appears; in compare mode a tap on a markable block opens the list of samples, and the
verdict (`compare.same` when the block's `hand` equals the sample's hand id, otherwise `compare.diff`) is written
under the block. Each comparison is saved in `state.compares` (not carried over by the loop) and raises `compare`
with target `"<block id>|<sample doc id>"`:

```json
{ "id": "cmp_xu1", "on": "compare", "target": "r_xu1|D_ESSAY",
  "actions": [{ "do": "set", "flag": "xu_hand_matched", "value": true }, { "do": "note", "note": "N_CMP_XU1" }] }
```

Samples for this game: D_ESSAY `xu`, D_DUTYLOG `han`, D_FORUM `cheng`, D_CUOTI `zn`.

### 14.4 Notes

```json
[
  { "id": "N_BR_1", "title": "李佳怡", "section": "breath", "hand": "zn", "text": "慢，鼻子里轻轻哨响" },
  { "id": "N_Q_4F", "title": "问题", "section": "q", "hand": "zn", "text": "宿管阿姨半夜上四楼干什么？" },
  { "id": "N_PHOTO_RULES", "title": "已拍下：宿舍守则", "section": "album", "text": "二十三点，守则上一共十二行字。" }
]
```

`{ "do": "note", "note": "N_BR_1" }` adds a note once per night (and shows the banner `notes.added：<title>` when that
string is defined). `note` takes **note ids only** (a doc id works at runtime but fails `check:content`); documents
reach Notes through `keep`. Notes are grouped by `game.noteSections`, shown in their `hand`'s font. A kept doc's Notes
entry carries the doc's `section`.

---

## 15. Chat and the phone

### 15.1 chat.json

```json
{
  "threads": [
    { "id": "G_CLASS", "name": "高三（3）班", "count": 48,
      "variants": [{ "when": { "flag": "del_joined" }, "count": 49 }, { "when": { "flag": "del_left" }, "count": 48 }],
      "members": [
        { "id": "me", "name": "周宁" },
        { "id": "lhx", "name": "刘红霞" },
        { "id": "zym", "name": "赵一鸣" },
        { "id": "del", "name": "该用户已注销", "deleted": true, "minSignal": 2,
          "card": ["加入时间：一九九九年一月二十日", "注销时间：一九九九年一月二十一日"] }
      ],
      "history": ["GC_2241"] },
    { "id": "P_ST", "name": "孙婷", "members": [{ "id": "me", "name": "周宁" }, { "id": "st", "name": "孙婷", "minSignal": 1 }] }
  ],
  "messages": [
    { "id": "GC_2241", "thread": "G_CLASS", "from": "lhx", "time": "22:41", "text": "【通知】明早七点半数学周测，考完统一离校。" },
    { "id": "GC_DEL_JOIN", "thread": "G_CLASS", "from": "del", "system": true, "time": "1999年1月20日 23:00", "text": "“该用户已注销”加入了群聊" },
    { "id": "GC_DEL_0001", "thread": "G_CLASS", "from": "del", "time": "1999年1月20日 23:31", "text": "三〇二" },
    { "id": "PS_0444", "thread": "P_ST", "from": "st", "text": "老周 你回我一句 随便啥都行",
      "replies": [{ "label": "我在", "message": "PS_ME_0444" }] },
    { "id": "PS_ME_0444", "thread": "P_ST", "from": "me", "text": "我在", "recalledWhen": { "flag": "erasure", "gte": 2 } }
  ]
}
```

| `ChatThread` field | Meaning |
|---|---|
| `name` | Thread title (linted). A thread with 3 or more listed members is a group: its header reads `name（count）`. List at least 3 members for a group; a private thread lists `me` and one other. |
| `members` | `ChatMember[]`. |
| `history` | Message ids shown, already read, at the start of every session (they carry their own `time`). |
| `count` | Displayed member count (default: the number listed). |
| `variants` | `{ when, name?, count? }`, every match applies in order, later wins. |

| `ChatMember` field | Meaning |
|---|---|
| `id` | The player's own account must be `me` (or `self`, `player`, or the id in `strings["chat.self"]`): its messages sit on the right and its recalls read 你撤回了一条消息. |
| `name`, `avatar`, `color` | Display; `avatar` is an image (256×256). |
| `deleted` | Grey avatar, and `strings["chat.deleted"]` appended to the name in the UI (set that string to `""`). |
| `card` | Profile card lines (tap the avatar or the member in the member sheet). |
| `minSignal` | Bars this member's messages need (§15.4). |
| `variants` | `{ when, name?, deleted?, avatar?, card? }`, in order, later wins (`周□` at erasure ≥ 1; deleted at ending 2). |

| `ChatMessage` field | Meaning |
|---|---|
| `thread`, `from` | `from` must be a member of the thread unless `system`. |
| `text`, `image` | Body; an image shows `strings["chat.image"]` in previews and banners. |
| `time` | Display time string (any text, e.g. `"1999年1月20日 23:00"`). Default: the game clock at delivery (kept in the save). |
| `system` | A centred system line; no banner, no unread badge. |
| `recalled` | Always shown as recalled (`<name>撤回了一条消息`). |
| `recalledWhen` | Shown as recalled while this holds, re-checked on every state change (silently). |
| `replies` | Reply chips (§15.3). |
| `doc` | Tapping the message opens this document (shown as its `image`, or a card with its text). |
| `minSignal` | Overrides the sender's `minSignal`. |

### 15.2 Delivery

`{ "do": "chat", "message": "GC_DEL_0001" }` delivers a message once per night (a second `chat` with the same id
does nothing, so repeated fragments need distinct ids). Delivery shows a banner `<sender>：<text>` (system and
recalled messages excepted), bumps the unread count and buzzes. If the bars are too low the message waits instead
(§15.4).

### 15.3 Reply chips

The chips of the newest unanswered, non-recalled message with `replies` show in the conversation's input bar when the
player has that thread open. A tap records the answer (`state.replies`, once per night), removes the chips, delivers
the reply's `message` (a message from `me` in the same thread) and runs its `actions` as a direct story run (keep them
short). Open the thread for the player with `{ "do": "phone", "open": true, "app": "chat", "thread": "P_ST" }`.

```json
{ "label": "我在", "message": "PS_ME_0444",
  "actions": [{ "do": "if", "when": { "flag": "erasure", "gt": 0 }, "then": [{ "do": "inc", "flag": "erasure", "by": -1 }] }, { "do": "set", "flag": "rec_chat", "value": true }] }
```

### 15.4 Signal

The bars at the player's position are the last applied variant's `signal`, else the view's, else the location's.
Unset everywhere means unrestricted: the phone keeps its default bars and conditions read 4. A message needs
`message.minSignal ?? sender.minSignal ?? 0` bars. Below that, `chat` puts it in `state.chatQueue` (saved, no banner);
when the player reaches more bars, queued messages whose requirement is met are delivered in order, 0.6 s apart.
`"force": true` delivers at once regardless of signal (and pushes an already queued message through). The status
bar shows `phone.noService` at 0 bars. `{ "signal": { "gte": 2 } }` reads the bars (§18), and a condition trigger can
fire on a signal edge.

For this game define `signal` on every location (302 and c3: 1; bal: 2; roof: 3; hall, office, laundry, b1, 4f, 414:
0) and on views that differ (the stairwell half-landing window close-ups: 2). Members: `del` `"minSignal": 2`, the
roommates 1. Once any defined signal has been shown, a place where signal is unset everywhere shows 4 bars.

### 15.5 Phone actions and events

`{ "do": "phone", "open": true, "app": "notes" }` opens it (`home`, `chat`, `notes`; with `thread`, straight into a
thread); `"open": false` closes it; `"ring": true, "caller": "孙婷"` shows the incoming-call screen (visual only:
there is no answer button) until `"ring": false`. A call is `ring`, `wait`, `ring: false`, then a voice line with
`"fx": "phone"`. `"dropQueued": true` discards every message still waiting for signal (§15.4); `eval_0530` uses it so
an ending never flushes stale 04:44 chatter when the player reaches signal again. Story opens raise no events: `phoneOpen` (target `home` / `chat` / `notes`) fires when the **player**
opens the phone or switches app, `chatOpen` (target = thread id) when the player opens a thread. The player cannot
open the phone during a cutscene.

The lock screen shows the clock, `strings["phone.date"]` (before 00:00) or `phone.date.next` (from 00:00) and the
cosmetic battery (`game.battery`).

---

## 16. Triggers

A story file holds triggers and named sequences:

```json
{
  "triggers": [
    { "id": "t_rules_photo", "on": "docClosed", "target": "D_RULES",
      "actions": [{ "do": "notify", "text": "已拍下：宿舍守则" }, { "do": "note", "note": "N_PHOTO_RULES" }] }
  ],
  "sequences": {
    "erase": [{ "do": "if", "when": { "flag": "erasure", "lt": 3 }, "then": [{ "do": "inc", "flag": "erasure" }] }]
  }
}
```

| `Trigger` field | Meaning |
|---|---|
| `id` | Unique (`once` bookkeeping is by id). |
| `on` | The event (§16.1). |
| `target` | Restricts the trigger to one event target (meaning per event below); omit for any. Ignored by `condition` triggers. |
| `after` | `dwell`: seconds; `minute`: the game minute (required). |
| `when` | Checked right before the trigger runs (and for `condition` triggers, the condition whose rising edge fires it; required there). |
| `once` | Default `true`: at most once per night (recorded when it starts). `false`: every time (a `dwell` trigger then fires once per visit). |
| `priority` | Higher runs first among the candidates of one event (default 0). |
| `cutscene` | Block player input while it runs (§16.5). |
| `background` | Run concurrently, outside the queue (§16.4). |
| `actions` | The action list (§17). |

### 16.1 Events

| `on` | Target | Raised when | View-bound |
|---|---|---|---|
| `start` | — | A night begins: new game and every loop night, just before the first `enterView`. Not on 继续. | no |
| `enterView` | view id | The player has arrived in a view (after the picture is up). Also for the saved view on 继续, and again on a self-arrival. | yes |
| `leaveView` | view id left | After arriving in a different view. | no |
| `enterLocation` | location id | After arriving in a different location (and at night start and on 继续). | yes |
| `leaveLocation` | location id left | After arriving in a different location. | no |
| `hotspot` | hotspot id | After the hotspot's clip, close-up or document, and actions. | no |
| `exit` | exit id | After the exit's actions, before the move. Its trigger runs while the transition plays. | no |
| `chapter` | hour id | A chapter is entered (`chapter` action, or the clock crossing a chapter start by an uncapped `time` or the realtime clock). Never for the chapter a night starts in: use `start`. | no |
| `flag` | flag name | A flag's value changes (`set`, `inc`, dev edits). Setting the same value raises nothing. | no |
| `dwell` | view id, location id, or none (any view) | `after` seconds spent there (§16.7). | yes |
| `docClosed` | doc id | A document was closed. | no |
| `clipEnd` | clip id | A hotspot clip or a `playClip` finished (not transitions, back clips or jump scares). | no |
| `phoneOpen` | `home`, `chat`, `notes` | The player opens the phone or switches app. | no |
| `chatOpen` | thread id | The player opens a thread. | no |
| `cctvFeed` | feed id | A CCTV feed is shown. | no |
| `minute` | chapter id after the move | The clock moves forward past `after` (§16.8). | no |
| `condition` | — (ignored) | Its `when` goes from false to true (§16.6). | no |
| `compare` | `"<block id>\|<sample doc id>"` | The player compares a block with a sample. | no |

Night start queues `start`, then `enterView` and `enterLocation` of the start view, in that order. On 继续 only
`enterView` and `enterLocation` of the saved view are raised, so make those triggers safe to re-run (the default
`once` does that for triggers that already fired).

### 16.2 How an event is processed

1. **Candidates**: every trigger with that `on` and either no `target` or the same target.
2. They run **one after another**: priority descending, then declaration order (story files in path order, then
   array order).
3. Right before each one runs, `once` and `when` are checked again, so an earlier trigger can disable a later one by
   setting a flag.
4. There is **one foreground queue** for the whole game. Events are processed first in, first out, one trigger at a
   time. A long foreground trigger (`wait`, `say`, a choice) delays every event queued behind it, minute and
   condition triggers included.
5. **Re-entrancy**: an event raised while any sequence is running (a `set` inside a trigger, the `enterView` of a
   `goto`, minutes crossed by `time`) is queued and handled after the running sequence finishes, never in the
   middle of it.
6. Hotspot actions, exit actions and reply-chip actions are direct runs: while they run, the queue waits for them.

### 16.3 Stale view-bound events

An `enterView`, `enterLocation` or `dwell` event whose view (or location, or visit) is no longer current when its
turn comes is dropped. Its triggers did not run, so `once` triggers stay armed for the next visit. In practice: if
the player turns through a view while a long trigger holds the queue, that view's `enterView` trigger does not run.
The other events never go stale (a `leaveView` trigger runs even after the player has moved on).

### 16.4 Background triggers

`"background": true` runs the trigger the moment its event is raised (after the same staleness, `once` and `when`
checks), concurrently with everything else. It never waits in the queue and never holds it, so it suits timed beats
and presentation: knock runs, overhead steps, the 01:58 drain, beacons, chat bursts, the 04:44 book calls, nudges,
breath puffs, the CCTV re-enactment.
- A background trigger that is still running is not started again (the second event is ignored).
- Events it raises go into the normal queue.
- `{ "do": "cancel", "trigger": "<id>" }` stops it before its next action. Endings, 回到标题 and loading a save stop
  all of them. When a run ends early, the choice, trace, document or hour card it waits on is closed; a dismissed
  choice runs neither an option nor `onTimeout`.
- A save can capture a background trigger halfway: put story-critical `set`s first.
- Avoid `doc` and `trace` in background triggers: they open over whatever the player is doing.
- `cutscene: true` still blocks input while it runs.

### 16.5 Cutscenes

`"cutscene": true` blocks the player's taps and the phone button while the trigger runs, and pauses dwell timers
and the idle clock (timers and condition checks keep running). Use it for scripted moments the player must not walk
away from (the 23:30 check, the hour change, ending staging). Anything that waits on the player (a choice, a trace,
a document) still works inside a cutscene.

### 16.6 Condition triggers

`"on": "condition"` fires when its `when` goes from false to true. Conditions are checked 4 times a second, and also
right after anything a condition can read changes (a flag, the minute, the chapter, the view, the signal, a hold, a
timer, a seen id). Checks pause while the story is paused.
- `once: true` (default): fires once per night, at the first rising edge. An unfired one whose condition already
  holds fires at the first check.
- `once: false`: fires again each time the condition falls and rises. At the start of a night these are seeded with
  their current value, so one that is already true fires only after it falls and rises again. A save keeps their
  edge memory, so 继续 never re-fires them.
- Several changes inside one synchronous block are checked once: a condition that goes true and back to false
  within one action list produces no edge. Use a flag held for a moment, or a timer.
- The event is queued like any other (unless the trigger is `background`), and `when` is checked again when its turn
  comes.

### 16.7 Dwell triggers

`after` seconds in the target: a **view id** counts time in that view, a **location id** counts time anywhere in
that location, no target counts time in whichever view is current. Dwell timers reset when the player leaves (a
self-arrival counts as a new visit) and pause during cutscenes. With `once: false` a dwell trigger fires once per
visit. Checked 4 times a second. A dwell trigger without `after` fires at once (a warning).

### 16.8 Minute triggers

`after` (required) is a game minute. The trigger fires when the clock moves forward from below `after` to `after` or
beyond: exits, idle beats, `time`, `chapter` and the realtime clock all count. Backward moves fire nothing. The event
target is the chapter the clock is in **after** the move, so `"target": "03:00"` limits a trigger to that chapter.
A jump fires every minute trigger in the skipped span at once (§19.6). Negative minutes work (`"after": -2` = 22:58).

### 16.9 Timers

`state.timers` holds real-time stopwatches in seconds.
- Built in: `chapter` (reset on every chapter change; in the first chapter it counts from the night's start, i.e.
  from 22:50) and `night`.
- `{ "do": "timer", "id": "stuck" }` starts or restarts one at 0 (`"set": 30` starts it at 30 s);
  `"stop": true` deletes it (built-ins cannot be stopped). A timer that is not running reads as false.
- Timers advance whenever the story is not paused, including cutscenes, open choices, documents and hour cards. The
  story pauses while the page is hidden, while Settings is open during play, while a session's first picture is
  loading, during endings and on the title screen.
- Timers are saved. `check:content` warns about a timer that is read but never started.
- Visual conditions on timers do not re-resolve the view by themselves (§7): use a condition trigger that sets a
  flag.

---

## 17. Actions

Actions run in order. A **blocking** action makes the sequence wait for it; every other action returns at once.
An action that fails (an unknown id, a missing file) is logged and skipped; it never stops the sequence.

| Blocks until… | Actions |
|---|---|
| it is done | `wait`, `say`, `playClip`, `silence` (these three not with `"wait": false`), `goto`, `cctv`, `jumpScare` (and its fallback), `card` |
| the player acts | `choice` (or its `timeout`), `trace`, `doc` |
| never returns | `ending` (it ends the night: nothing after it runs) |
| instant | `set`, `inc`, `sound`, `stopSound`, `subtitle`, `chat`, `notify`, `note`, `time`, `chapter`, `clock`, `tension`, `effect`, `flashlight`, `phone`, `save`, `hold`, `timer`, `cancel` |
| its branch / sequence | `if`, `run` (they run their actions inline) |

`"wait": false` on `say`, `playClip` or `silence` starts it and continues at once; the line, clip or duck runs on
by itself. `subtitle` and `effect` are always instant: follow them with a `wait` to hold the sequence.

### 17.1 State

```json
[
  { "do": "set", "flag": "rollcall_2300", "value": "answered" },
  { "do": "inc", "flag": "erasure" },
  { "do": "inc", "flag": "erasure", "by": -1 },
  { "do": "if", "when": { "flag": "erasure", "lt": 3 }, "then": [{ "do": "inc", "flag": "erasure" }], "else": [{ "do": "set", "flag": "erasure_capped", "value": true }] },
  { "do": "run", "seq": "erase" },
  { "do": "tension", "set": 0.5 },
  { "do": "tension", "add": 0.1 },
  { "do": "timer", "id": "stuck" },
  { "do": "timer", "id": "stuck", "stop": true },
  { "do": "save" }
]
```

- `set` / `inc`: a change raises the `flag` event and re-resolves the view, the audio placements and the chat.
  `inc` adds `by` (default 1) to the number (a non-number counts as 0). Setting the value a flag already has does
  nothing.
- `if`: `when` is evaluated now; `then` or `else` runs inline.
- `run`: runs a named sequence inline (nesting up to 32 deep; recursion is a check error).
- `tension`: `set` or `add`, clamped to 0..1.
- `wait`: pauses this sequence for `sec` seconds (in a background trigger it delays nothing else).
- `timer`: §16.9.
- `save`: writes the autosave and shows `strings.saved` if defined. The save never contains a half-run foreground
  sequence: while one runs (always, when `save` is called from a trigger) it writes the state from before that
  sequence, and the current state follows as soon as the story is idle. The game also autosaves about 1.2 s after any
  change, on every chapter change and when the page is hidden, so explicit `save` is rarely needed.

### 17.2 Clock

```json
[
  { "do": "time", "add": 1, "cap": true },
  { "do": "time", "minute": -10 },
  { "do": "chapter", "hour": "01:00" },
  { "do": "clock", "mode": "realtime", "rate": 3.3333 },
  { "do": "hold", "minute": 28 },
  { "do": "hold" }
]
```

- `time`: `minute` sets the clock, `add` moves it. Forward moves fire minute triggers and enter every chapter they
  cross; backward moves fire nothing. With `"cap": true` it is a beats advance: it stops at the cap (§19.3) and
  never enters a chapter (with `minute`, only a forward move is clamped; `add` ≤ 0 with `cap` is a plain backward
  move).
- `chapter`: enters that chapter: its `chapter` triggers fire, the hold is cleared, the `chapter` timer restarts, the
  game autosaves. If the clock is outside the chapter it moves to the chapter's start minute (forward: the skipped
  minute triggers fire; backward: nothing fires). Entering the chapter you are already in does nothing.
- `clock`: `mode` `beats` or `realtime`; `rate` = game minutes per real minute (default 1; `3.3333` = one game minute
  per 18 s). The on-screen clock shows while the mode is realtime.
- `hold`: a finite `minute` caps beats advances there; without `minute` it releases. A chapter change clears it.

### 17.3 Movement and pictures

```json
[
  { "do": "goto", "view": "V_C_EAST", "clip": "S_TURN", "style": "fade" },
  { "do": "playClip", "clip": "S_HANDLE", "layer": "overlay", "wait": false },
  { "do": "playClip", "clip": "S_BASIN" },
  { "do": "effect", "kind": "fadeOut", "dur": 2 },
  { "do": "effect", "kind": "shake", "dur": 0.6, "strength": 0.4 },
  { "do": "flashlight", "on": true, "flicker": 0.8 },
  { "do": "cctv", "open": true, "feed": "ch1_1999" }
]
```

- `goto`: moves the player to `view`, through the transition `clip` if given, else with `style` (`fade` default,
  `cut`, `black`). Waits for the arrival; the arrival's events are queued behind the running sequence. Costs no game
  time. Arriving in a scene clears the back stack; arriving in a close-up pushes the current view.
- `playClip`: `layer: "base"` (default) plays the clip full frame over the view, holds its last frame and then
  dissolves back to the view (when the player is still there). `layer: "overlay"` plays it once inside its region
  (`region`, else the clip's own) over the live view, taking the overlay slot while it plays. Raises `clipEnd`. In
  CCTV mode a clip plays full frame over the monitor (avoid: use a feed `overlayClip`, §20.13).
- `effect` (instant): `flash` (white, 0.32 s), `shake` (0.65 s), `breath` (a fog puff, 2.2 s), `blackout` (black,
  1.4 s, recovering over its last 0.25 s), `glitch` (0.52 s), `heartbeat` (a pulsing vignette, 2.5 s), `fadeIn`
  (1 s), `fadeOut` (1 s). `dur` is seconds, `strength` scales (default 1). **`fadeOut` stays black** until a
  `fadeIn` or a `goto` with `"style": "black"`; other moves stay black. Run fade-outs inside a cutscene.
- `flashlight`: `on`, `flicker` (0..1), `disabled` (§9.2).
- `cctv`: `open: true` enters CCTV mode (optionally at `feed`), `open: false` leaves it (§6.6).

### 17.4 Sound and voice

```json
[
  { "do": "sound", "sound": "GS_KNOCK_XU_GLASS", "at": { "az": 180, "el": -70, "dist": 12 }, "occlusion": 0.8 },
  { "do": "sound", "sound": "FS_COTTON_SHUFFLE", "at": { "az": 270, "el": 70, "dist": 4 }, "to": { "az": 90, "el": 70, "dist": 4 }, "move": 14, "occlusion": 0.95 },
  { "do": "sound", "sound": "EL_PA_CRACKLE", "pa": true },
  { "do": "sound", "sound": "EL_SCHOOL_BELL", "fadeIn": 2 },
  { "do": "stopSound", "sound": "M_EXERCISE", "fade": 1.5 },
  { "do": "say", "line": "V09" },
  { "do": "say", "line": "C01", "wait": false },
  { "do": "subtitle", "text": "墨水洇开，又淡了，像写在雪上。", "dur": 3 },
  { "do": "silence", "dur": 4 }
]
```

- `sound`: plays a sound once (or looping, if the Sound loops). `at` places it (location-relative), `gain`,
  `occlusion` (0..1), `pa` (through the PA speakers, dry), `reverb` (send 0..1, overrides the Sound's), `to` + `move`
  (glide from `at` to `to` over `move` seconds; `to` without `dist` keeps the start distance), `fadeIn` (seconds).
  A positional loop ends when the player leaves the location; an unpositioned loop runs until `stopSound`. Shows the
  Sound's `caption`. Preload it (§11.4).
- `stopSound`: stops every playing instance of the sound (fade in seconds, default 0.3) and silences ambience and view
  placements that use it until the player leaves the location (or the view drops the placement). It also stops a
  voice line by its id, cutting its subtitle and ending its `say` (see §26.1 for the check).
- `say`: plays a voice line with its subtitles; waits for the line to end unless `"wait": false`.
- `subtitle`: shows text (and `speaker` as its label) for `dur` seconds (default `max(2, characters × 0.22 + 1)`).
  Instant. Shown only when the player has subtitles on.
- `silence`: §13.5.

### 17.5 Phone, chat, documents

```json
[
  { "do": "chat", "message": "GC_DEL_0001" },
  { "do": "chat", "message": "PL_CONF", "force": true },
  { "do": "notify", "text": "守则上好像多了一行字", "icon": "chat" },
  { "do": "note", "note": "N_Q_4F" },
  { "do": "doc", "doc": "D_CONFESSION" },
  { "do": "phone", "open": true, "app": "chat", "thread": "P_ST" },
  { "do": "phone", "ring": true, "caller": "孙婷" }
]
```

- `chat`: §15.2. `notify`: a banner (`icon`: `chat`, `battery`, `signal`, `clock`); the same text twice within 1.5 s
  shows once. `note`: §14.4. `doc`: opens a document and waits until it is closed (from a trigger only; in a hotspot
  use the `doc` field). `phone`: §15.5.

### 17.6 Choice

```json
{ "do": "choice", "prompt": "嗯，三〇二的？", "timeout": 8,
  "options": [
    { "label": "嗯，三〇二的", "actions": [{ "do": "set", "flag": "frontdoor_0200", "value": "answered" }] },
    { "label": "不出声", "actions": [{ "do": "set", "flag": "frontdoor_0200", "value": "silent" }] }
  ],
  "onTimeout": [{ "do": "set", "flag": "frontdoor_0200", "value": "silent" }],
  "reprompt": { "every": 8, "actions": [{ "do": "say", "line": "X03" }] } }
```

- Shows `prompt` (default `strings["choice.wait"]`) and one button per option. Waits for a tap, or `timeout` seconds
  (a draining bar shows it); a timeout runs `onTimeout`. Without `timeout` it waits for ever. The chosen option's
  actions run, then the sequence continues after the choice.
- `reprompt`: while the choice is open, `actions` run every `every` seconds, concurrently (the first after `every`).
  The loop stops the moment the choice resolves; a reprompt `say` in progress is abandoned but its audio plays on
  unless an option stops it (`stopSound` the line, §26.1).
- **One choice on screen at a time**: a choice raised while another is open waits its turn, and its timeout starts
  when it is shown. While any choice is open or waiting, the scene cannot be tapped.
- If the run that raised the choice ends early (`cancel`, an ending, 回到标题), the choice is dismissed and neither an
  option nor `onTimeout` runs.
- In hotspot or exit actions always give a choice a `timeout`: until it is answered the trigger queue is held.

### 17.7 Trace

```json
{ "do": "trace", "text": "许静", "prompt": "照着她的学籍卡写",
  "actions": [{ "do": "set", "flag": "name_written", "value": true }] }
```

The trace sheet shows each character of `text` (whitespace, including the full-width space, is skipped) large in a
田字格 box with a faint LXGWWenKai guide; the player traces it with a finger, and a character is accepted when the ink
covers 55 % of the glyph (40 % after 32 strokes). `prompt` defaults to `strings["trace.prompt"]`. The sheet cannot be
dismissed: offer it from a choice. With `"fade": true` the ink blurs away over 2.4 s after the last character (writing
from memory). Then `actions` run. Keep `text` short (every character is traced).

### 17.8 Jump scare

```json
{ "do": "jumpScare", "id": "JS2", "image": "assets/img/c_glass_palms.webp", "sound": "GS_PALM_SLAM",
  "fallback": [{ "do": "set", "flag": "palms_bloom", "value": true }, { "do": "sound", "sound": "GS_KNOCK_XU_GLASS", "at": { "az": 180, "dist": 1 }, "fadeIn": 10 }, { "do": "wait", "sec": 10 }] }
```

- With jump scares **on** (the player's setting, default on): marks `id` seen, plays `sound` (unpositioned, full
  gain, not PA) with a 0.6 s shake, then shows the `clip` full frame (and cuts back to the view), or flashes `image`
  for 0.45 s, or with neither a white flash; then tension +0.1. `fallback` does not run.
- With jump scares **off**: nothing above happens, and `fallback` runs instead.
- `{ "setting": "jumpScares", "eq": false }` lets other content follow the same choice.

### 17.9 Hour card

```json
{ "do": "card", "text": "两点", "sub": "查寝", "hand": "print", "dur": 3.5 }
```

A full-screen black card with `text` in the hand's font and `sub` below: 0.8 s fade in, hold, 0.8 s fade out,
`dur` seconds in total (default 3.5). Blocks the sequence and the player's input. Card texts for this game:
二十三点·熄灯 / 零点 / 一点 / 两点·查寝 / 三点 / 四点四十四 / 五点半·起床铃 (or the dot part in `sub`).

### 17.10 Ending

```json
{ "do": "ending", "id": "erased", "variant": "b" }
```

Ends the night at once: every running sequence, background trigger, choice and document stops, all sounds stop,
and the ending card from `game.endings` (§5.2) is shown. `counted` and `erased`: then credits, the save is cleared
and the player returns to the title. `loop`: the card (if the spec has lines), a glitch, and a new night starts with
the persistent state (§21). **Nothing after `ending` runs**: set every flag that must survive before it. An unknown
`variant` falls back to the plain `id` spec (a warning).

### 17.11 Cancel

`{ "do": "cancel", "trigger": "knock_run" }` stops a running background trigger before its next action and closes the
choice, trace, document or card it waits on. No effect if it is not running. Only background triggers can be
cancelled (a warning otherwise).

---

## 18. Conditions

| Form | True when |
|---|---|
| `true` / `false` | always / never |
| `{ "all": [ … ] }` | every item holds (empty: true) |
| `{ "any": [ … ] }` | some item holds (empty: false) |
| `{ "not": c }` | `c` does not hold |
| `{ "flag": "f" }` | the flag is truthy (set, not `false`, `0` or `""`) |
| `{ "flag": "f", "eq": v }` / `"ne": v` | the value equals / differs. An unset flag compares as the zero of `v`'s type (`false`, `0`, `""`), so `{ "flag": "f", "eq": false }` holds for an unset flag. A number and a numeric string compare as numbers. |
| `{ "flag": "f", "gt" / "gte" / "lt" / "lte": n }` | numeric comparison; an unset flag counts as 0; a non-numeric string never satisfies it. Several comparators must all hold. |
| `{ "hour": { "eq" / "gt" / "gte" / "lt" / "lte": "01:00" } }` | compares chapters by their order (23:00 < 00:00 < … < 04:44 < 05:30) |
| `{ "minute": { "gte": m, "lt": m } }` | the game minute (either or both) |
| `{ "visited": "id" }` | a view or location id the player has entered this night |
| `{ "seen": "id" }` | an id seen this night: hotspot ids (tapped), doc ids (opened), CCTV feed ids (shown), jump-scare ids (played) |
| `{ "setting": "jumpScares" / "subtitles" / "hints", "eq": b }` | the player's setting (defaults: jump scares on, subtitles on, hints off) |
| `{ "loop": { "gte": n, "eq": n } }` | the loop counter (0 on the first night) |
| `{ "at": "id" }` | the current view id or its location id |
| `{ "timer": "id", "gte": s, "lt": s }` | a running timer (seconds); false when it is not running |
| `{ "remembered": "id" }` | an id seen or kept in Notes on an earlier loop night (`state.memory`) |
| `{ "signal": { "gte": n, "lt": n } }` | the current phone bars (unrestricted = 4) |

Anything malformed is false (and reported once). `check:content` errors on an unknown `at` id and warns on a
`remembered` id that matches no doc, note, hotspot, feed or jump scare.

**Where conditions are evaluated.** Trigger `when` right before the trigger runs; `if` when it runs; view content
(variants, hotspots, exits, text, light-only images, layers, feeds) whenever the view resolves (§7); sound
placements and pools by the audio engine on every flag, minute and chapter change (and pools at fire time); chat
`recalledWhen` and thread / member variants on every state change; document blocks when the reader opens.

---

## 19. The clock

### 19.1 Chapters and minutes

| Chapter (`hour`) | 23:00 | 00:00 | 01:00 | 02:00 | 03:00 | 04:44 | 05:30 |
|---|---|---|---|---|---|---|---|
| Start minute | 0 | 60 | 120 | 180 | 240 | 344 | 390 |

The **chapter** (`state.hour`) and the **minute** (`state.minute`) are separate. The chapter is story-driven: it changes
only through a `chapter` action, an uncapped `time` that crosses a chapter start, or the realtime clock. `{ hour }`
conditions read the chapter; `{ minute }` conditions and minute triggers read the clock. The first chapter also owns
the prologue minutes (−120…−1): a night that starts at −10 is in chapter 23:00 from the start, and no `chapter`
trigger fires for it (use `start`).

### 19.2 Modes

- **Beats** (default): the clock moves only by story beats (below).
- **Realtime** (`{ "do": "clock", "mode": "realtime", "rate": r }`): `r` game minutes pass per real minute while the
  story is not paused (Settings pauses it). It ignores caps and holds and enters chapters by itself. The on-screen
  clock shows. Switch back with `{ "do": "clock", "mode": "beats" }`.

### 19.3 Beats costs and the cap

| Beat | Minutes (this game) |
|---|---|
| exit with a clip | `game.clock.exit` (2), or `Exit.minutes` |
| clipless exit (push-step) | `game.clock.pushStep` (1), or `Exit.minutes` |
| arriving in a close-up from a hotspot, or closing a hotspot's document | `game.clock.closeup` (1) |
| `idleSec` (45) real seconds without any minute change | 1 (not while paused or during a cutscene) |
| `{ "do": "time", "add": n, "cap": true }` | n |
| turns, backing out, `goto`, choices, documents opened by actions | 0 |

Every one of these is a **capped** advance: it stops at
`cap = min(next chapter's start − game.clock.holdBefore, state.hold)`. With `holdBefore: 2` the clock freezes at
:58 (minutes 58, 118, 178, 238) until the story enters the next chapter. A capped advance at or above the cap does
nothing, and it never enters a chapter. An explicit `time` without `cap`, `chapter` and the realtime clock ignore the
cap and holds.

Worked example: at minute 55 a clip exit makes 57, the next clip exit makes 58 (capped, not 59), and further beats
add nothing until the gate fires `{ "do": "chapter", "hour": "00:00" }`, which puts the clock at 60.

### 19.4 Holds

`{ "do": "hold", "minute": 28 }` caps beats at 28 (23:28) until `{ "do": "hold" }` releases it or a chapter change
clears it. Release a hold with a condition trigger that **also requires the clock to be at the hold**: the release is
an unfired once-trigger, so it fires at the first check where its condition holds, and the player usually starts the
hour standing where the release is checked.

```json
[
  { "id": "hold_2328", "on": "start", "actions": [{ "do": "hold", "minute": 28 }] },
  { "id": "rel_2328", "on": "condition",
    "when": { "all": [{ "hour": { "eq": "23:00" } }, { "minute": { "gte": 28 } }, { "at": "302" }] }, "actions": [{ "do": "hold" }] },
  { "id": "hold_0109", "on": "chapter", "target": "01:00", "actions": [{ "do": "hold", "minute": 129 }] },
  { "id": "rel_0109", "on": "condition",
    "when": { "all": [{ "hour": { "eq": "01:00" } }, { "minute": { "gte": 129 } }, { "any": [{ "at": "hall" }, { "at": "office" }] }] },
    "actions": [{ "do": "hold" }] }
]
```

(Without the `minute` term, `rel_2328` would fire the moment the night starts in 302 and the hold would never bite.)
After the release the next beat moves the clock: an exit, or at most one `idleSec`.

### 19.5 Minute triggers

```json
[
  { "id": "m_2252_chat", "on": "minute", "after": -8, "actions": [{ "do": "chat", "message": "G302_2252" }] },
  { "id": "m_2258_pa", "on": "minute", "after": -2, "actions": [{ "do": "say", "line": "V01" }] },
  { "id": "m_2330_check", "on": "minute", "after": 30, "target": "23:00", "cutscene": true, "actions": [{ "do": "run", "seq": "check_2330" }] },
  { "id": "m_0525_close", "on": "minute", "after": 385, "target": "04:44", "actions": [{ "do": "set", "flag": "writing_closed", "value": true }] }
]
```

Guard every hour-specific minute trigger with its chapter (`"target"` or `{ "hour": { "eq": … } }` in `when`), so a
jump never fires it in the wrong hour (§19.6).

### 19.6 Skipped spans ("the night ate an hour")

A forward jump fires every minute trigger in the span at once. `{ "do": "chapter", "hour": "04:44" }` from 03:33
moves the clock 273 → 344, and an unguarded `"after": 300` trigger fires immediately. A trigger with
`"target": "03:00"` does not match (the event's target is 04:44), and one with `"when": { "hour": { "eq": "03:00" } }` is
skipped when its turn comes; either way it stays unfired for the rest of the night. Minute triggers meant for 04:44
(`"after": 347`, `"target": "04:44"`) fire later, as the realtime clock reaches them.

### 19.7 Hour gates

An hour ends when its required beats are done **and** its pacing floor has passed, or when the soft cap (14 real
minutes) runs out wherever the player is. Express both as condition triggers on the built-in `chapter` timer that run
one shared hour-change sequence; the recipe is §20.9. Floors (seconds of `chapter` timer): 23:00 600 (counted from
22:50), 00:00 480, 01:00 540, 02:00 420, 03:00 540; cap 840. Loop nights drop the floors with
`{ "loop": { "gte": 1 } }`. Warnings before the cap: condition triggers at 780 and 810 s.

### 19.8 Worked example: the first hour

| Real time | Clock | What happens |
|---|---|---|
| 0:00 | −10 (22:50) | `start`: hold at 28, start the `stuck` and `breath` timers; lights on. The `chapter` timer starts at 0. |
| ~1:30 | −8 | Two idle beats (45 s each) reach the 22:52 minute trigger: chatter in 「302小窝」. Every close-up costs 1, every clip exit 2. |
| ~6:00 | −2 | The 22:58 minute trigger: V01 over the PA. |
| ~7:30 | 0 | The roll-call cutscene (§20.2) with its waiting choice; idle beats pause during the cutscene. |
| … | 28 | The clock stops at the hold while the player explores 3F. |
| on return to 302 | 28 → 30 | `rel_2328` releases the hold; two beats later the 23:30 check runs (a cutscene minute trigger). |
| … | 58 | Beats stop at :58 (`holdBefore: 2`). |
| ≥ 10:00 and lying down | 58 → 60 | `gate_2300` runs the hour change (§20.9); the card, then `chapter 00:00` puts the clock at 60 and restarts the `chapter` timer. |
| 14:00 at the latest | 60 | `cap_2300` does the same wherever the player is. |

### 19.9 Real time from 04:44

```json
{ "id": "ch_0444", "on": "chapter", "target": "04:44", "actions": [
  { "do": "clock", "mode": "realtime", "rate": 3.3333 },
  { "do": "set", "flag": "line_xu3", "value": true }
] }
```

At 3.3333 game minutes per real minute one game minute takes 18 s: 05:25 (minute 385) comes 12.3 real minutes after
04:44, and 05:30 (390) after 13.8 minutes. The realtime clock enters chapter 05:30 by itself, which fires its
`chapter` trigger. There, `{ "do": "clock", "mode": "beats" }` and `{ "do": "hold", "minute": 390 }` stop the clock (05:30
is the last chapter: without the hold, idle beats would keep advancing it).

---

## 20. Patterns (ready-to-copy recipes)

Each recipe is schema-valid and was run through the headless runner. Ids follow §3; adapt them to the real lists.
Sequences can live in any story file's `sequences`.

### 20.1 A roll call with 答到 / 不出声 and a timeout (the 04:44 book calls)

Five background minute triggers (347, 351, 355, 360, 364), each a PA line and a 6 s choice whose timeout counts as
silence. They are background so they never wait behind, or hold up, anything else; overlapping choices queue up.
Two are shown; `call_c03` … `call_c05` are the same at 355, 360 and 364 with C03–C05.

```json
{
  "triggers": [
    { "id": "call_c01", "on": "minute", "after": 347, "target": "04:44", "background": true,
      "when": { "all": [{ "not": { "flag": "writing" } }, { "not": { "flag": "name_written" } }] },
      "actions": [{ "do": "sound", "sound": "EL_PA_CRACKLE", "pa": true }, { "do": "say", "line": "C01", "wait": false }, { "do": "run", "seq": "book_choice" }] },
    { "id": "call_c02", "on": "minute", "after": 351, "target": "04:44", "background": true,
      "when": { "all": [{ "not": { "flag": "writing" } }, { "not": { "flag": "name_written" } }] },
      "actions": [{ "do": "sound", "sound": "EL_PA_CRACKLE", "pa": true }, { "do": "say", "line": "C02", "wait": false }, { "do": "run", "seq": "book_choice" }] }
  ],
  "sequences": {
    "book_choice": [
      { "do": "choice", "timeout": 6, "options": [
        { "label": "答到", "actions": [{ "do": "say", "line": "ZN01" }, { "do": "run", "seq": "book_answer" }] },
        { "label": "不出声", "actions": [] }
      ] }
    ],
    "book_answer": [
      { "do": "inc", "flag": "count_calls_answered" },
      { "do": "if", "when": { "flag": "count_calls_answered", "gte": 2 },
        "then": [{ "do": "set", "flag": "erasure", "value": 3 }],
        "else": [
          { "do": "if", "when": { "flag": "erasure", "lt": 2 }, "then": [{ "do": "set", "flag": "erasure", "value": 2 }] },
          { "do": "phone", "ring": true, "caller": "孙婷" }, { "do": "wait", "sec": 1.2 }, { "do": "phone", "ring": false },
          { "do": "say", "line": "R19" }
        ] }
    ]
  }
}
```

- The C lines are voice lines with `"at": "pa"` (or `"fx": "pa"`) and `"label": ""` (book calls carry no label).
- A timeout runs `onTimeout` (none here), so silence is the default.
- When writing starts (§20.14), set `writing` first (no new call starts), `cancel` the running call triggers (their
  open choice is dismissed) and stop the line in progress (§26.1).

### 20.2 A waiting choice that repeats (the real 23:00 and 05:30 roll call)

The player's prompt has no timeout; V09 "……周宁？" repeats every 8 s while it waits.

```json
{
  "triggers": [
    { "id": "rc_2300", "on": "minute", "after": 0, "target": "23:00", "cutscene": true, "actions": [{ "do": "run", "seq": "rollcall_2300" }] }
  ],
  "sequences": {
    "rollcall_2300": [
      { "do": "set", "flag": "pipes_off", "value": true },
      { "do": "sound", "sound": "GS_PA_CHIME", "pa": true },
      { "do": "say", "line": "V02" },
      { "do": "say", "line": "V03" }, { "do": "say", "line": "R01" },
      { "do": "say", "line": "V04" }, { "do": "say", "line": "R02" },
      { "do": "say", "line": "V05" }, { "do": "say", "line": "R03" },
      { "do": "say", "line": "V06" },
      { "do": "choice", "options": [
          { "label": "答到", "actions": [{ "do": "stopSound", "sound": "V09" }, { "do": "say", "line": "ZN01" }, { "do": "set", "flag": "rollcall_2300", "value": "answered" }] },
          { "label": "不出声", "actions": [{ "do": "stopSound", "sound": "V09" }, { "do": "set", "flag": "rollcall_2300", "value": "silent" }, { "do": "say", "line": "X02" }, { "do": "run", "seq": "erase" }] }
        ],
        "reprompt": { "every": 8, "actions": [{ "do": "say", "line": "V09" }] } },
      { "do": "say", "line": "V07" }, { "do": "say", "line": "R04" },
      { "do": "if", "when": { "flag": "rollcall_2300", "eq": "answered" }, "then": [{ "do": "silence", "dur": 4 }, { "do": "say", "line": "X01" }] },
      { "do": "say", "line": "V08" },
      { "do": "set", "flag": "pipes_off", "value": false }
    ]
  }
}
```

- The reprompt loop stops the moment the player answers; `stopSound` cuts a V09 that is mid-line (needs the alias in
  §26.1).
- At 05:30, add `{ "do": "inc", "flag": "rc0530_wait" }` and an `if` that says R22 on the second repeat to the
  reprompt actions.
- Preload the lines in the view where the roll call starts (§11.4).

### 20.3 A chat with reply chips

```json
{
  "triggers": [
    { "id": "ps_0444", "on": "condition", "when": { "all": [{ "hour": { "gte": "04:44" } }, { "flag": "erasure", "gte": 2 }] },
      "actions": [{ "do": "chat", "message": "PS_0444", "force": true }] }
  ]
}
```

```json
[
  { "id": "PS_0444", "thread": "P_ST", "from": "st", "text": "老周 你回我一句 随便啥都行",
    "replies": [{ "label": "我在", "message": "PS_ME_0444",
      "actions": [{ "do": "if", "when": { "flag": "erasure", "gt": 0 }, "then": [{ "do": "inc", "flag": "erasure", "by": -1 }] }, { "do": "set", "flag": "rec_chat", "value": true }] }] },
  { "id": "PS_ME_0444", "thread": "P_ST", "from": "me", "text": "我在", "recalledWhen": { "flag": "erasure", "gte": 2 } }
]
```

The chips show when the player opens 孙婷's thread; one tap answers once per night. Runner step:
`{ "reply": { "message": "PS_0444", "index": 0 } }`. In-world chips (嗯，三〇二的, [三〇二的] at the curtain) are
timed choices, not chat replies.

### 20.4 Signal-gated messages

The deleted account's member has `"minSignal": 2`; 302 has signal 1 and the balcony 2. Sending its messages in 302
queues them; stepping onto the balcony bursts them out in order, 0.6 s apart.

```json
{
  "triggers": [
    { "id": "del_0000", "on": "chapter", "target": "00:00",
      "actions": [{ "do": "chat", "message": "GC_DEL_0001" }, { "do": "chat", "message": "GC_DEL_0002" }, { "do": "chat", "message": "GC_DEL_0003" }] },
    { "id": "roof_twenty", "on": "enterLocation", "target": "roof", "background": true,
      "actions": [{ "do": "chat", "message": "GC_DEL_DAO_1999" }, { "do": "wait", "sec": 0.4 }, { "do": "chat", "message": "GC_DEL_DAO_2000" },
        { "do": "wait", "sec": 0.4 }, { "do": "chat", "message": "GC_DEL_414" }] },
    { "id": "note_fallback_414", "on": "condition", "when": { "all": [{ "flag": "late_route" }, { "signal": { "lt": 2 } }] },
      "actions": [{ "do": "note", "note": "N_Q_414" }] }
  ]
}
```

- Give each burst message a fixed 1999 `time` and a distinct id (chat dedupes by id per night): the twenty 到 are twenty
  messages `GC_DEL_DAO_1999` … `GC_DEL_DAO_2018`.
- `{ "do": "chat", "message": "PL_CONF", "force": true }` delivers anywhere (Tier 3 nudges, 04:44).
- The runner's `{ "signal": 2 }` step forces bars; `expectQueued` checks the queue.

### 20.5 A hotspot that opens a close-up and a document

```json
{
  "id": "V_302_DOOR", "yaw": 0, "still": "assets/img/v_302_door.webp", "depth": "assets/depth/v_302_door.png",
  "dark": { "mode": "shader", "level": 0.9, "ambientMask": "assets/depth/v_302_door_amb.png" },
  "turns": { "left": "V_302_RIGHT", "right": "V_302_LEFT", "back": "V_302_WINDOW" },
  "hotspots": [{ "id": "h_302_locker", "area": [0.16, 0.18, 0.30, 0.80], "clip": "I_LOCKER", "closeup": "C_LOCKER" }]
}
```

```json
[
  { "id": "I_LOCKER", "kind": "interaction", "file": "assets/video/i_locker.mp4", "duration": 2.0, "from": "V_302_DOOR", "to": "C_LOCKER",
    "cues": [{ "t": 0.8, "sound": "DR_LOCKER" }], "startZoom": 1.018, "endFade": 0.3 }
]
```

`C_LOCKER` is the close-up in §6.5 (no `backClip`: backing out crossfades and `sys_locker_close` plays the door;
hotspot `h_locker_rules` with `"doc": "D_RULES"`), and
`D_RULES` has `"keep": true`. The auto-photo on first read:

```json
{ "id": "t_rules_photo", "on": "docClosed", "target": "D_RULES",
  "actions": [{ "do": "set", "flag": "rules_photo", "value": true }, { "do": "sound", "sound": "OB_CAMERA_SHUTTER" },
    { "do": "notify", "text": "已拍下：宿舍守则" }, { "do": "note", "note": "N_PHOTO_RULES" }] }
```

The photo is a Note (`note` cannot add a document). If it must render as a document, make it a doc with
`"keep": true` and open it once with a `doc` action; it then stays in Notes.

### 20.6 A rule line appearing at an hour

The line is a block of `D_RULES` with a `when` (§14.1, `r_xu1`, `"when": { "hour": { "gte": "01:00" } }`), so it is
there whenever the sheet is opened from 01:00. Tell the player in the hour-change trigger:

```json
{ "id": "lines_0100", "on": "chapter", "target": "01:00",
  "actions": [{ "do": "wait", "sec": 2 }, { "do": "sound", "sound": "OB_PHONE_VIBRATE" }, { "do": "notify", "text": "守则上好像多了一行字", "icon": "chat" }] }
```

A line that depends on state as well as the hour is two blocks with exclusive conditions (e.g. 许二 smeared after
the bed-6 curtain was pulled: `"when": { "all": [{ "hour": { "gte": "03:00" } }, { "flag": "bed6_curtain_pulled" }] }`
with `"fx": ["smear"]`, and the clean block with `{ "not": { "flag": "bed6_curtain_pulled" } }`). Book lines and the
clean copies (corridor photocopy, framed hall copy) are separate documents or text overlays that never get them.

### 20.7 Erasure increments with world feedback

One sequence changes the counter; one `flag` trigger and many conditions show it.

```json
{
  "triggers": [
    { "id": "erasure_feedback", "on": "flag", "target": "erasure", "once": false,
      "actions": [{ "do": "if", "when": { "flag": "erasure", "gte": 2 }, "then": [{ "do": "set", "flag": "breath_fog_off", "value": true }],
        "else": [{ "do": "set", "flag": "breath_fog_off", "value": false }] }] },
    { "id": "tally_reenter", "on": "enterLocation", "target": "302", "once": false, "when": { "flag": "erasure", "eq": 0 },
      "actions": [{ "do": "sound", "sound": "GS_TALLY_CLICK", "at": { "az": 0, "dist": 2 }, "occlusion": 0.4, "gain": 0.6 }] }
  ],
  "sequences": {
    "erase": [{ "do": "if", "when": { "flag": "erasure", "lt": 3 }, "then": [{ "do": "inc", "flag": "erasure" }] }],
    "erase_door_0200": [{ "do": "set", "flag": "door_0200", "value": "opened" }, { "do": "set", "flag": "elog_door", "value": true }, { "do": "run", "seq": "erase" }],
    "unerase": [{ "do": "if", "when": { "flag": "erasure", "gt": 0 }, "then": [{ "do": "inc", "flag": "erasure", "by": -1 }] }]
  }
}
```

Feedback that reads the counter directly (no trigger needed): the slipper composites (§7), the door card overlays
(§10), the member variant `{ "when": { "flag": "erasure", "gte": 1 }, "name": "周□" }`, `recalledWhen` on the
player's own messages, the CCTV double feed (`"when": { "flag": "erasure", "gte": 1 }`), the breath-puff trigger's
`{ "flag": "erasure", "lt": 2 }` (§11.3) and the R21 murmur (a `once` trigger on `enterView` of V_302_RIGHT when
erasure ≥ 2). Log each event with its own flag (`elog_*`) for the ending text and the dev inspector.

### 20.8 A jump scare with its non-startle fallback (JS1)

The lap-3 variant of V_C_WEST replaces the back turn with a clip exit, and the scare fires on arrival:

```json
{ "id": "lap3", "when": { "flag": "loop3f_lap", "eq": 3 },
  "addExits": [{ "id": "x_turn_back", "to": "V_C_EAST", "area": [0, 0.82, 1, 1], "clip": "S_TURN", "minutes": 0,
    "actions": [{ "do": "set", "flag": "loop3f_broken", "value": true }, { "do": "set", "flag": "js1_armed", "value": true }] }],
  "addPreload": ["GS_FLARE_STINGER", "D01", "D01_PASS"] }
```

```json
{ "id": "js1", "on": "enterView", "target": "V_C_EAST", "cutscene": true, "when": { "flag": "js1_armed" },
  "actions": [
    { "do": "set", "flag": "js1_armed", "value": false },
    { "do": "jumpScare", "id": "JS1", "sound": "GS_FLARE_STINGER",
      "fallback": [{ "do": "set", "flag": "js1_beams", "value": true }, { "do": "wait", "sec": 3 }, { "do": "say", "line": "D01_PASS" },
        { "do": "set", "flag": "js1_beams", "value": false }] },
    { "do": "if", "when": { "setting": "jumpScares", "eq": true }, "then": [{ "do": "say", "line": "D01" }] },
    { "do": "effect", "kind": "blackout", "dur": 1.2 }, { "do": "wait", "sec": 1.2 }
  ] }
```

- With scares on: stinger, shake and a white flash (no clip or image: `check:content` warns about that, which is fine
  here), then D01 barked close. With scares off: a
  `light` layer on V_C_EAST active while `js1_beams` (an ellipse with `to` / `dur` sweeping closer), and `D01_PASS`, a
  second voice line on the same file with `"at": { "az": 270, "dist": 1.5 }, "to": { "az": 90, "dist": 1.5 }, "move": 2`.
- Fire the scare from `enterView`, not from the `exit` event: an `exit` trigger runs while the transition clip is still
  playing.
- No penalty follows a scare, and there are exactly three (DESIGN §9.1).

### 20.9 An hour gate with a floor, a soft cap and the hour-change ritual

```json
{
  "triggers": [
    { "id": "gate_2300", "on": "condition",
      "when": { "all": [{ "hour": { "eq": "23:00" } }, { "flag": "check_done" }, { "flag": "lying" },
        { "any": [{ "timer": "chapter", "gte": 600 }, { "loop": { "gte": 1 } }] }] },
      "actions": [{ "do": "run", "seq": "hour_change_0000" }] },
    { "id": "warn_2300", "on": "condition", "background": true,
      "when": { "all": [{ "hour": { "eq": "23:00" } }, { "timer": "chapter", "gte": 780 }, { "not": { "flag": "lying" } }] },
      "actions": [{ "do": "chat", "message": "G302_2327", "force": true }] },
    { "id": "cap_2300", "on": "condition", "when": { "all": [{ "hour": { "eq": "23:00" } }, { "timer": "chapter", "gte": 840 }] },
      "actions": [{ "do": "run", "seq": "hour_change_0000" }] }
  ],
  "sequences": {
    "hour_change_0000": [
      { "do": "set", "flag": "pipes_off", "value": true },
      { "do": "silence", "dur": 4 },
      { "do": "sound", "sound": "EL_PA_CRACKLE", "pa": true },
      { "do": "card", "text": "零点", "hand": "print" },
      { "do": "chapter", "hour": "00:00" },
      { "do": "set", "flag": "pipes_off", "value": false },
      { "do": "timer", "id": "stuck" }
    ]
  }
}
```

- The floor is the `chapter` timer (600 s for 23:00 counts from 22:50); loop nights skip it. The clock meanwhile sits
  at :58 (`holdBefore: 2`), which is itself a tell.
- The gate and the cap share one sequence. Whichever fires first changes the chapter; the other's `when` (hour
  23:00) is false when its turn comes, so it is skipped.
- `pipes_off` silences the pipe pool (its `when`) before the near-silence; the PA crackle has no voice; the card blocks
  and the chapter change autosaves. The 00:00 chapter trigger then sets up the new hour.
- 23:00's real gate is "the check is done and the player lies down": the soft-cap version of the check is a condition
  trigger on `chapter` ≥ 780 that runs the check wherever the player is.

### 20.10 A timed nudge

```json
{
  "triggers": [
    { "id": "night_timers", "on": "start", "actions": [{ "do": "timer", "id": "stuck" }, { "do": "timer", "id": "breath" }] },
    { "id": "nudge1", "on": "condition", "once": false, "background": true, "when": { "timer": "stuck", "gte": 240 },
      "actions": [{ "do": "set", "flag": "beacon_loud", "value": true }] },
    { "id": "nudge2", "on": "condition", "once": false, "background": true, "when": { "timer": "stuck", "gte": 480 },
      "actions": [
        { "do": "if", "when": { "hour": { "eq": "03:00" } }, "then": [{ "do": "note", "note": "N_Q_4F" }, { "do": "chat", "message": "GC_DEL_N2_0300" }] },
        { "do": "if", "when": { "hour": { "eq": "02:00" } }, "then": [{ "do": "note", "note": "N_Q_FEET" }] }
      ] },
    { "id": "nudge3", "on": "condition", "once": false, "background": true, "when": { "timer": "stuck", "gte": 720 },
      "actions": [{ "do": "if", "when": { "hour": { "eq": "03:00" } }, "then": [{ "do": "set", "flag": "gate_4f_open", "value": true }] }] },
    { "id": "progress_loop", "on": "flag", "target": "loop3f_lap", "once": false,
      "actions": [{ "do": "timer", "id": "stuck" }, { "do": "set", "flag": "beacon_loud", "value": false }] }
  ]
}
```

- `once: false` condition triggers fire again after the timer is restarted (the condition falls, then rises).
- Restart `stuck` in every progress beat (a `flag` trigger per progress flag, or inside the beat's own actions) and in
  the hour-change sequence.
- Tier 1's `beacon_loud` is read by the beacon placements (a louder, unoccluded copy with
  `"when": { "flag": "beacon_loud" }` and the normal one with `{ "not": { "flag": "beacon_loud" } }`).
- Tier 2 fragments need distinct message ids per hour. Tier 3 sets the shortcut flags that variants and exits read.

### 20.11 The loop ending with persistent flags

```json
{
  "triggers": [
    { "id": "roll_0530", "on": "chapter", "target": "05:30", "cutscene": true,
      "actions": [{ "do": "clock", "mode": "beats" }, { "do": "hold", "minute": 390 }, { "do": "run", "seq": "rollcall_0530" }, { "do": "run", "seq": "eval_0530" }] }
  ],
  "sequences": {
    "eval_0530": [
      { "do": "if", "when": { "flag": "erasure", "gte": 3 },
        "then": [{ "do": "if", "when": { "flag": "name_written" }, "then": [{ "do": "run", "seq": "end_2b" }], "else": [{ "do": "run", "seq": "end_2a" }] }],
        "else": [{ "do": "if", "when": { "flag": "name_written" }, "then": [{ "do": "run", "seq": "end_1" }], "else": [{ "do": "run", "seq": "end_3" }] }] }
    ],
    "end_3": [
      { "do": "say", "line": "V24" }, { "do": "wait", "sec": 2 }, { "do": "say", "line": "X01_FAINT" }, { "do": "say", "line": "A02" },
      { "do": "run", "seq": "zn_line" },
      { "do": "time", "minute": 200 }, { "do": "wait", "sec": 0.15 }, { "do": "time", "minute": 60 }, { "do": "wait", "sec": 0.15 },
      { "do": "time", "minute": -10 }, { "do": "wait", "sec": 0.5 },
      { "do": "ending", "id": "loop" }
    ],
    "zn_line": [
      { "do": "if", "when": { "all": [{ "not": { "flag": "zn1" } }, { "not": { "flag": "rollcall_2300", "eq": "answered" } }] },
        "then": [{ "do": "set", "flag": "zn1", "value": true }],
        "else": [{ "do": "if", "when": { "all": [{ "not": { "flag": "zn4" } }, { "not": { "flag": "record_found" } }] },
          "then": [{ "do": "set", "flag": "zn4", "value": true }] }] }
    ]
  }
}
```

- `game.persistentFlags` lists `bed6_warmed` and `zn1` … `zn6`; `carryOver` is `["notes", "marks"]`. Every flag that
  must survive is set **before** `ending` (nothing after it runs).
- The pencil lines are D_RULES blocks with `"hand": "zn"`, `"fx": ["tape", "pencil"]` and `"when": { "flag": "zn1" }`.
- Loop nights read `{ "loop": { "gte": 1 } }` (the net from 22:50, echoes, 你还在。, no floors) and
  `{ "remembered": "<id>" }` (记得 on read documents, the skip offer
  `{ "all": [{ "loop": { "gte": 1 } }, { "remembered": "D_DUTYLOG" }, { "hour": { "eq": "01:00" } }] }`).
- The clock roll-back steps backwards, which fires nothing.
- The record does not carry over: `record_held` is a plain flag, reset by the new night.

### 20.12 A stairwell floor change via a self-exit

`T_ST_DOWN` runs from `V_ST_DOWN` to `V_ST_DOWN` one floor lower. A `floor` flag says which floor the stairwell
views show; the exit's actions change it, and because exit actions are applied to the arrival, the departure view
never shows the new number.

```json
{
  "id": "V_ST_DOWN", "yaw": 0, "still": "assets/img/v_st_down.webp", "depth": "assets/depth/v_st_down.png",
  "dark": { "mode": "shader", "level": 0.9, "ambientMask": "assets/depth/v_st_down_amb.png", "glow": 0.6 },
  "turns": { "back": "V_ST_UP", "left": "V_ST_GATE" },
  "exits": [
    { "id": "x_st_down", "to": "V_ST_DOWN", "area": [0.30, 0.42, 0.70, 0.80], "clip": "T_ST_DOWN", "when": { "flag": "floor", "gt": 2 },
      "actions": [{ "do": "inc", "flag": "floor", "by": -1 }] },
    { "id": "x_st_down_1f", "to": "V_HALL_STAIRS", "area": [0.30, 0.42, 0.70, 0.80], "clip": "T_ST_DOWN", "when": { "flag": "floor", "eq": 2 },
      "actions": [{ "do": "set", "flag": "floor", "value": 1 }] }
  ],
  "variants": [
    { "id": "f3", "when": { "flag": "floor", "eq": 3 }, "addText": [{ "id": "floornum", "quad": [[0.62, 0.30], [0.68, 0.30], [0.68, 0.37], [0.62, 0.37]], "text": "3", "hand": "print", "color": "rgba(40, 60, 120, 0.8)" }] },
    { "id": "f4", "when": { "flag": "floor", "eq": 4 }, "addText": [{ "id": "floornum", "quad": [[0.62, 0.30], [0.68, 0.30], [0.68, 0.37], [0.62, 0.37]], "text": "4", "hand": "print", "color": "rgba(40, 60, 120, 0.8)" }] },
    { "id": "prints", "when": { "all": [{ "hour": { "gte": "03:00" } }, { "flag": "floor", "lte": 3 }] }, "still": "assets/img/var_st_down_prints.webp" }
  ]
}
```

- Every exit **into** the stairwell sets `floor` in its actions (`{ "do": "set", "flag": "floor", "value": 3 }` from
  the 3F corridor). The same flag drives `V_ST_UP` and `V_ST_GATE` (their gate states and per-floor exits are
  variants with `addExits` / `hideExits`; per-floor signal is a variant `signal`; per-floor sounds use `when`).
- A self-arrival is a revisit: `enterView` fires again and dwell restarts; there is no `leaveView`.
- Turns cannot change per floor, so a floor whose turns differ (1F, where the stairs open into the hall) is its own
  view (`V_HALL_STAIRS` in `hall`), reached by the second exit.
- A compressed descent is a cutscene `goto` chain with a retimed clip (`T_ST_DOWN_FAST`). Set `floor` before each
  `goto`: in a `goto` chain (unlike an exit) the departure view updates its number in place just before the clip, which
  reads as the number flashing.

### 20.13 A CCTV beat (the 02:00 re-enactment)

With the C_CCTV feeds of §6.6 (`ch1_live` and `ch1_1999` adjacent, with exclusive `when`s):

```json
{ "id": "cctv_reenact", "on": "cctvFeed", "target": "ch1_live", "background": true,
  "when": { "all": [{ "hour": { "eq": "02:00" } }, { "not": { "flag": "reenact_done" } }] },
  "actions": [
    { "do": "set", "flag": "reenact_done", "value": true },
    { "do": "set", "flag": "cctv_1999", "value": true },
    { "do": "wait", "sec": 2 }, { "do": "say", "line": "X08" },
    { "do": "wait", "sec": 3 },
    { "do": "set", "flag": "cctv_1999", "value": false }
  ] }
```

- `X08` is a voice line with `"fx": "speaker"` and `"at"` the monitor's direction (e.g. `{ "az": 90, "dist": 0.7 }` for
  a desk facing east), `"label": ""`.
- Flipping `cctv_1999` swaps channel 1 to the 1999 feed live (stamp `1999-01-20`, overlay `S_CCTV_1999`, raising
  `cctvFeed` for it), and back. Keeping one camera's alternatives adjacent in the list keeps the single-layout cycle
  position stable.
- The DVR replay is a feed with a fixed minute:
  `{ "id": "ch2_replay", "name": "通道2　回放", "view": "C_CCTV", "still": "assets/img/feed_c3.webp", "channel": 2, "stamp": { "date": "2019-01-20", "minute": 180 }, "when": { "hour": { "gte": "03:00" } } }`.
- The 04:44 flicker between years: `"stamp": { "date": "2019-01-20", "alt": "1999-01-20", "altEvery": 0.7 }`.
- Avoid `playClip` in CCTV mode; it plays over the whole monitor.

### 20.14 The 照着写 trace

On the book close-up `C_BOOK`, row 6 is a hotspot; a queued trigger offers the choice and does the writing.

```json
{
  "triggers": [
    { "id": "row6", "on": "hotspot", "target": "h_book_row6", "once": false,
      "when": { "all": [{ "not": { "flag": "name_written" } }, { "not": { "flag": "writing_closed" } }] },
      "actions": [{ "do": "choice", "timeout": 20, "options": [
        { "label": "照着写", "actions": [{ "do": "if", "when": { "flag": "record_held" }, "then": [{ "do": "run", "seq": "write_name" }], "else": [{ "do": "run", "seq": "write_from_memory" }] }] },
        { "label": "放回去", "actions": [] }
      ] }] }
  ],
  "sequences": {
    "write_name": [
      { "do": "set", "flag": "writing", "value": true },
      { "do": "cancel", "trigger": "call_c01" }, { "do": "cancel", "trigger": "call_c02" },
      { "do": "trace", "text": "许静", "prompt": "照着学籍卡写", "actions": [
        { "do": "set", "flag": "name_written", "value": true },
        { "do": "sound", "sound": "OB_PEN_WRITE" },
        { "do": "stopSound", "sound": "BR_COUGH_OLD" }, { "do": "stopSound", "sound": "AMB_RADIO_COUNTY", "fade": 0.1 },
        { "do": "sound", "sound": "OB_LIGHT_SWITCH", "at": { "az": 270, "dist": 3 }, "occlusion": 0.3 }
      ] },
      { "do": "set", "flag": "writing", "value": false }
    ],
    "write_from_memory": [
      { "do": "inc", "flag": "name_attempts" },
      { "do": "trace", "text": "许静", "fade": true, "actions": [{ "do": "sound", "sound": "GS_INK_FADE" }, { "do": "subtitle", "text": "墨水洇开，又淡了，像写在雪上。", "dur": 3 }] },
      { "do": "if", "when": { "flag": "name_attempts", "gte": 2 }, "then": [{ "do": "note", "note": "N_Q_COPY" }] }
    ]
  }
}
```

- The trace is the name only; the rest of the entry (六　许静　960417, 应到 五→六, 修改人：周宁) is engine text on
  `C_BOOK` in a variant `{ "when": { "flag": "name_written" } }` whose `addText` overlays use `"reveal"` (1–2 s each)
  in hand `zn`.
- The `writing` flag stops new book calls (§20.1); `cancel` closes a call choice that is open; stop a C line that is
  mid-word with the §26.1 alias.
- Without the record (`record_held` false) the name is written with `"fade": true` and nothing is recorded; there is
  no cost.
- The 05:25 cut-off sets `writing_closed` from a minute trigger (§19.5).

---

## 21. Saving, continuing and the loop

**Autosave** runs about 1.2 s after any change, on every chapter change and when the page is hidden. A save never
contains a half-run foreground sequence: while one runs, the last idle state is written, and the current state
follows when the story is idle. A background trigger can be saved halfway.

**继续** restores the view, the back stack, the clock and chapter, flags, `fired`, seen and visited ids, chat (with
delivery times), the chat queue and replies, Notes, marks, compares, timers, the hold, memory, the condition-trigger
edges and the flashlight. Running sequences are not resumed. No `start` event fires; `enterView` and
`enterLocation` fire for the saved view. A foreground trigger that was running when the player left was not
recorded as fired in the save, so it can run again if its event recurs.

**The loop ending** (`{ "do": "ending", "id": "loop" }`) starts a fresh night:
- flags = `start.flags`, plus every `persistentFlags` flag copied from the night that ended;
- `state.loop` + 1;
- `state.memory` += every id seen or kept in Notes that night (`{ "remembered": id }` reads it);
- Notes and pencil marks are kept when `carryOver` lists them;
- everything else starts over: `fired`, chat, seen, visited, timers, hold, tension, clock mode, flashlight, replies,
  compares, the chat queue;
- the `start` trigger runs again (it is a new night).

`counted` and `erased` end the game: the save is deleted and the title returns.

---

## 22. Assets and placeholders

Content references **game files** under `public/` (paths without a leading slash; the engine resolves them against
the deployed base). File name = the asset id in lower case, in flat folders (docs/ASSET_CONVENTIONS.md is binding):

| Kind | Path in content | Built as |
|---|---|---|
| Still, variant, dark edit, close-up (`V_ VAR_ DRK_ C_`) | `assets/img/<id>.webp` | 2048×1536 WebP |
| Light-only cut-out (`LT_`) | `assets/img/<id>.webp` | 2048×1536 WebP with alpha |
| CCTV feed still (`FEED_`) | `assets/img/<id>.webp` | 1024×768 |
| Depth map | `assets/depth/<id>.png` | 1024×768 greyscale (a variant reuses its base's map unless it has its own) |
| Ambient mask | `assets/depth/<view id>_amb.png` (this guide's convention; ASSET_CONVENTIONS has none yet) | 1024×768 greyscale |
| Doc page image, chat image | `assets/img/<name>.webp` | fitted inside 2048×2048 |
| Chat avatar | `assets/img/<name>.webp` | 256×256 |
| Video clip (`L_ T_ I_ S_ SC_`) and derived clips | `assets/video/<id>.mp4` | 1440×1080 (or the region's size), 30 fps H.264, retimed to `duration` |
| Sound, music (`AMB_ OS_ FS_ … GS_ M_`) | `assets/audio/<id>.m4a` | AAC 48 kHz, loudness-normalised, mono when positional |
| Voice line | `assets/audio/vo/<id>.m4a` | AAC, −16 LUFS |

Extensions must match the kind (`check:content` errors otherwise) and should be iPad-safe (`.webp .png .jpg`,
`.mp4`, `.m4a`).

**Workflow.**
1. Reference the game path in content (the asset may not exist yet).
2. `npm run placeholders` writes a stand-in for every referenced file missing under `public/` (labelled stills with a
   10 % grid for placing hotspots, transitions cross-fading their `from` / `to` stills, loops, derived clips,
   synthesised audio, voice pulses timed like the line) and records them in `public/assets/.placeholders.json`. It
   never touches real files and regenerates a placeholder when its inputs change. `-- --prune` deletes placeholders
   the content no longer uses; `--force` rebuilds all; `--only image,video,audio`.
3. Real raw files go to `assets/src/assets/<same path>` with any image / video / audio extension
   (`assets/src/assets/img/v_302_door.png` → `public/assets/img/v_302_door.webp`); `npm run assets:build` converts
   them, builds derived clips from real sources, and writes the frame-match report (docs/reports/frame-match.md).
4. Engine crop close-ups (`C_BOARD`, the door card, the key board, the lying view …) are cut from 4K raws listed in
   `assets/crops.json` by `npm run assets:crops` (rect 4:3 in pixels; `"overlay": "TX_CURTAIN"` composites a texture;
   `"depthFrom"` borrows another view's depth map; one entry per variant still the crop must follow), then built by
   `assets:build`. After a re-crop, re-measure every quad, hotspot and region of that close-up on the new picture.
5. `npm run assets:check` lists every referenced asset as real / placeholder / missing and cross-checks SHOTLIST,
   VIDEOLIST and AUDIOLIST against the content (by id, path or file stem).
6. `npm run fonts` after any text change: it subsets each hand's font to the characters the content uses. A character
   missing from the subset falls back to a system face. Check 仃, 〇 and □ in every hand.

Variant "patches" in WORLD are composited into full-frame variant stills at asset time (§7). Graded dark reuses of
clips are derived clips (§12.1).

**What the build does on top of the conversion** (all from existing files; docs/ASSET_CONVENTIONS.md has the
details): every image role is centre-cropped to 4:3, so a still, its variants, dark edit and light-only cut-outs stay
registered; build-time clean-ups (`scripts/lib/retouch.ts`) remove generation faults from listed stills and clips and
build composite stills that have no raw of their own (two patch edits shown together); every loop's frame 0 is
matched in brightness to its still's region; and a few audio files are cut out of longer raws or given a built
pre-roll (`scripts/lib/derived-audio.ts`: the `step_*` sounds, A01 from 后半夜, V17's breath). Content refers to all
of these by their game paths like any other file.

---

## 22a. Interaction markers (what the player sees on screen)

Every view draws a marker for each interactive thing (src/render/hints.ts), so the player can see what a tap does:

| Marker | Comes from | Meaning |
|---|---|---|
| Warm badge, magnifier | hotspot with `closeup` | look closer |
| Warm badge, page | hotspot with `doc` | read |
| Warm badge, pointing hand | any other hotspot | use / interact |
| Cool badge + caption | exit `arrow`: `forward` 前进, `left` 左边, `right` 右边, `back` 往回走, `up` 上楼, `down` 下楼, `door` 开门 | where the tap takes you |
| Padlock on the badge, caption 锁着 | exit whose `when` is false but has `locked` actions | locked: tapping only rattles it |
| Edge pill ‹ › | the view's `turns.left` / `turns.right` | turn |
| Bottom pill ↶ 转身 | a scene's `turns.back` | turn around |
| HUD pill ‹ 返回 | close-ups and the CCTV monitor | leave |

- **Always set `arrow` on a new exit.** Without it the marker falls back to 上楼／下楼 from an `inc floor` action, else 前进.
- Markers are small and see-through at rest (a light tint, a thin outline, the glyph; about 26–30 px across) so they
  do not hide the picture; they brighten for 2.6 s on arriving in a view and after a tap on empty space.
- A badge stands at its area's centre, or at the nearest point of the area that no smaller winning area covers, so tapping
  the badge always does what it shows. Large areas put the badge in their middle; keep areas tight around the object.
- A badge never covers the view's scene `text` (signs, name cards, notices): it moves to a free point of its own area,
  or, when the text fills the area, to just outside its edge. A hotspot on a small object (a sign, a label, a speaker)
  gets its badge just beside the object (below, else above, right, left) so the object stays visible. A tap on a badge
  that stands outside its area still counts as a tap on that area.
- `needsLight` hotspots show their badge only while the torch lights that point.
- Setting 常显互动提示 (default on) keeps every badge visible. Off: the turn pills and exits stay, hotspot badges show for
  2.6 s on arriving in a view and after a tap on empty space. Every tap leaves a short ripple.

## 23. The no-Latin lint

`check:content` fails on any Latin letter (A–Z, a–z, full-width Ａ–ｚ, accented Latin) in a player-visible string.
Digits, punctuation, CJK, `×`, `℃` and `□` are fine (`通道1` is fine; `°C`, `CCTV`, `PA`, `OK`, `No.` are not).

Checked: `game.title`, `subtitle`, every `game.strings` value (where only `{n}` is allowed), `credits`,
`noteSections` titles, ending headings and lines; location `name`; view text overlays (base and `addText`); CCTV feed
`name`; doc titles and every block; thread names and variant names; member names, `card` lines and their variants;
message `text` and reply labels; `Sound.caption`; voice `text`, `speaker`, `label` and `subs`; note titles and text;
and in every action list (triggers, sequences including `dev.*` presets, exit / locked / hotspot actions, reply
actions): `subtitle` text and speaker, `notify` text, `choice` prompt and labels, `trace` text and prompt, `card` text
and sub, `phone` caller.

Not checked (dev-only or never shown): ids, file paths, view `label`, hand `label`, flag names and values, CCTV stamp
dates. Keep them ASCII anyway.

---

## 24. Checking and testing content

### 24.1 Commands

| Command | What it does |
|---|---|
| `npm run check:content` | Schema, reference integrity and the Latin lint. Exits 1 on any error. Warnings (unused content, unreachable views, kind mismatches, limits) never fail; `-- --all-warnings` lists all of them. |
| `npm test` | Every unit test (Vitest, about 20 s), including the content and playthrough tests below. |
| `npx vitest run tests/core/story-runner.test.ts` | Only the content tests and playthroughs. |
| `npm run typecheck` | TypeScript. |
| `npm run build` | `check:content` + typecheck + production build. |
| `node tests/e2e/smoke.mjs` | The browser smoke test (below). |

`check:content` errors include: any unknown id (views, clips, sounds, voice lines, docs, messages, notes, hands,
sequences, threads, feeds, triggers in `cancel`, trigger targets of the kinds that have ids), duplicates (§3), a
`minute` trigger without `after`, a `condition` trigger without `when`, an unknown `{ at }`, a chat `from` that is not a
member, a derived clip with zero or several sources, its own file shared, a `trim` outside the source or fades longer
than the clip, `start.minute` outside the start chapter, sequence recursion, a bad asset extension. Warnings worth
reading: unused sounds / clips / voice / docs / notes / messages / sequences, unreachable views, a timer read but
never started, a `cancel` of a non-background trigger, more than 8 layers or 3 streamed beds, a surface without its
`step_` sound, a `remembered` id that matches nothing, a `channel` without `split4`, an ending variant without a spec,
a hotspot or exit id reused across views.

### 24.2 What `npm test` checks on the real content

`tests/core/story-runner.test.ts`:
- the content loads and validates, and the start view exists;
- **every view is reachable** from the start over exits, turns, close-ups, `back` and CCTV feeds (ignoring
  conditions), or from a `goto` target;
- every exit, turn and close-up points at an existing view;
- **the night starts without problems**: the headless runner starts a night and reports no warning (a missing sound,
  voice line, clip, doc or note at runtime, an unknown sequence, a malformed condition);
- every `tests/playthroughs/*.json` script runs to the end without a failing step or a problem.

`tests/core/schema.test.ts` validates the real content too. One older test,
`tests/core/game-additions.test.ts` ("the sample content never touches the signal bars"), asserts sample-only
behaviour and will fail once the real content defines signal; it belongs to the engine owner to update.

### 24.3 Playthrough scripts

A playthrough drives the real story engine over the real content with a fake host (no renderer, audio or UI). Write
one per ending and per important branch in `tests/playthroughs/NN_name.json`:

```jsonc
{
  "name": "ending 1: the direct route",
  "requires": ["V_302_DOOR", "C_LOCKER", "D_RULES"],
  "settings": { "jumpScares": false },
  "steps": [
    { "expectView": "V_302_DOOR", "expectHour": "23:00", "expectMinute": -10 },
    { "real": 12 },
    { "hotspot": "h_302_locker", "expectView": "C_LOCKER" },
    { "hotspot": "h_rules", "expectSeen": ["D_RULES"], "expectFlag": { "rules_photo": true } },
    { "back": true, "expectView": "V_302_DOOR" },
    { "advance": 10 },
    { "choose": 0, "expectFlag": { "rollcall_2300": "answered" } },
    { "set": { "check_done": true, "lying": true } },
    { "real": 600, "expectHour": "00:00" },
    { "signal": 2, "expectQueued": [] },
    { "reply": { "message": "PS_0444", "index": 0 } },
    { "compare": { "block": "r_xu1", "sample": "D_ESSAY" }, "expectFlag": { "xu_hand_matched": true } },
    { "expectTimer": { "stuck": [0, 30], "chapter": [0, 600] } }
  ]
}
```

| Step | Does |
|---|---|
| `enter` | Teleport into a view (leave / enter events fire). |
| `hotspot`, `exit` | Use a hotspot / exit **of the current view** (it must be available now); a locked exit runs `locked`. |
| `turn` (`left` / `right` / `back`), `back` | Turn, or back out of a close-up. |
| `choose` (index), `timeout` | Answer the pending choice. |
| `trace` | Finish the pending trace. |
| `doc` | Open and close a document. |
| `advance` | Game minutes pass (**uncapped**: crosses and enters chapters). |
| `dwell` | Seconds pass in 1 s ticks (timers, dwell, idle clock and condition triggers advance too). |
| `real` | Real seconds pass in 0.25 s ticks (timers, idle minutes, the realtime clock, condition triggers; a pending timed choice times out). |
| `reply`, `compare` | Tap a chat reply chip; compare a block with a sample. |
| `signal` | Force the bars (`null` returns to the views' signal). |
| `set` | Force flags (setup; runs first in its step). |
| `expectFlag` (`null` = unset), `expectView`, `expectHour`, `expectMinute`, `expectSeen`, `expectChat`, `expectEnding`, `expectBlocked`, `expectTimer` (`[lo, hi]` or `null`), `expectQueued` | Assertions, checked after the step's action. |

Within one step the order is: `set`, `enter`, `hotspot`, `exit`, `turn`, `back`, `choose`, `timeout`, `trace`, `doc`,
`advance`, `dwell`, `signal`, `real`, `reply`, `compare`, then the assertions. `requires` lists views, locations,
docs, clips, messages, hotspots or exits; the script is skipped while any is missing.

Runner differences from the game: `wait` takes no time, so reprompt actions run any number of times between steps
(never assert on their count); hour cards resolve at once (`runner.cards` records them); jump scares follow
`settings`; `needsLight` hotspots count as lit; queued chat is delivered without the 0.6 s spacing; a hotspot `doc` is
opened and closed at once; an action needing the player (a choice or trace) ends the step, and a later step must
answer it (`choose`, `timeout`, `trace`) before it can use a hotspot, exit, turn, document or reply chip.

### 24.4 The smoke test

`node tests/e2e/smoke.mjs` builds the app, starts the dev server (port 5310) and the production preview (5311), and
plays a route derived from the content in Playwright Chromium as a 1180×820 touch iPad: the start view, a hotspot
whose close-up holds a document, the trigger on closing it, back, an exit with a transition clip (no black frames),
turns, the phone and the first chat message, the flashlight, Settings, reload and 继续, 回到标题, portrait. Steps the
content cannot offer are skipped with a note. Flags: `--dev`, `--prod`, `--no-build`, `--query=render=dom`. Run
`npm run placeholders` first. Run it after large content changes and before every release.

---

## 25. Dev mode

Open the game with `?dev` (the dev server always has the hooks; `?dev` loads the tools). Toggle the tools with the
DEV button (top left), the backtick key, or a three-finger tap. The tools are in English and never ship to players.

- **Hotspot editor**: draw rectangles or polygons on the current view, set the type (hotspot / exit), id, target,
  close-up, doc or clip, and **Copy JSON**: schema-valid `Hotspot` / `Exit` snippets with areas rounded to 3
  decimals. Existing areas are drawn for reference.
- **Jump**: jump to an hour (enters the chapter and then runs the sequence `dev.<hour>` when it exists), set the
  minute (from −120; a backward move inside a chapter fires nothing), jump to any view (a cut), free roam (locked
  exits can be walked through), and one button per `dev.*` sequence.
- **Flags**: live flags with inline editing (an edit fires `flag` triggers), visited / seen / fired lists, tension,
  clock, read-only rows for the hold, timers, chat queue, memory, replies and signal, and the log of triggers fired and
  actions run.
- **Sound radar**: every active source by azimuth and distance, by bus, with solo / mute.
- **Assets**: real vs placeholder files, renderer and audio stats.

**Dev presets** put the night into a mid-game state for testing:

```json
{ "sequences": {
  "dev.03:00": [
    { "do": "set", "flag": "rollcall_2300", "value": "answered" }, { "do": "set", "flag": "loop3f_broken", "value": true },
    { "do": "set", "flag": "call_0110", "value": "heard" }, { "do": "set", "flag": "key_4f", "value": "taken" },
    { "do": "goto", "view": "V_302_RIGHT", "style": "cut" }
  ]
} }
```

A preset starts right after the jump, alongside the chapter's own `chapter` triggers, so keep presets to flag sets and
a `goto`. Presets are checked and linted like any content, but never warned about as unused.

---

## 26. Limits, gotchas and known gaps

### 26.1 `stopSound` on a voice line

At runtime `{ "do": "stopSound", "sound": "V09" }` stops a voice line that is playing (and its subtitle, and its
`say`). `check:content` accepts a voice-line id in `stopSound` (fixed after this guide was first written), so **no alias
Sound is needed**. Ignore older notes in this guide that mention the alias.

### 26.2 Limits checklist

- Per view state: 1 loop and 1 overlay; at most 4 clip exits or hotspot clips; at most 8 scene layer ids (base +
  variants); at most 4 light-only images.
- Per location: at most 3 streamed (`stream: true`) ambience beds.
- CCTV: at most 2 animated feed overlays at once; feed stills 1024×768.
- Keep tap targets and text inside x 0.04–0.96, y 0.10–0.90, and out of the turn strips unless replacing a turn.
- Every visible string: no Latin letters; new characters need `npm run fonts`.

### 26.3 Gotchas

- `once` defaults to true. `start` triggers run every night (loop nights included); `chapter` triggers never run for
  the chapter a night starts in.
- Release a hold only when the clock is at it (§19.4).
- Guard hour-specific minute triggers with their chapter (§19.6).
- Nothing after `ending` runs; nothing after a `goto` runs until the arrival is presented.
- `effect` and `subtitle` do not block; `effect fadeOut` stays black until `fadeIn` or a `goto` with `"style": "black"`.
- Preload the sounds and voice lines of scripted beats (§11.4).
- Set `yaw` on close-ups and CCTV views.
- A variant's `dark` replaces the whole spec; `addText`, `addHotspots` and `addExits` replace whole items by id;
  only `addLayers` merges fields.
- Text changes are instant, picture changes dissolve; visual conditions on timers, signal or `seen` alone do not
  re-resolve the view (use a flag).
- An `exit` trigger runs while the transition plays; use `enterView` for what must follow the arrival.
- Hotspot, exit and reply actions hold the trigger queue and the player's input: keep them short.
- A long foreground trigger delays every event behind it: make timed beats background triggers.
- Don't open documents or traces from background triggers.
- `chat` and `note` dedupe by id per night: repeated fragments need distinct ids. `note` takes note ids only.
- Set `strings["chat.deleted"]` to `""`; the player's member id is `me`; a group lists at least 3 members.
- In `split4`, every feed needs a `channel`; CCTV ignores view hotspots and text (put readable feed text in the feed
  still).
- A jump scare's sound is never PA-routed; a jump scare without clip or image is a white flash.
- `Exit.arrow`, `Clip.essential`, `Sound.essential` and `derive.speed` are ignored.
- A clip's `from` / `to` are not only for the report: they decide the reveal dissolves at a clip's start and end
  (§12), so keep them naming the views or variants the frames really show.
- `dark` belongs on the clip (`Clip.dark`), not on the `playClip` action (the action schema is strict).
- A `step_<surface>` file is one footstep; the engine repeats it.
- The trace sheet cannot be dismissed: offer it from a choice.
- A save made while a foreground trigger runs holds the state from before it; a background trigger can be saved
  halfway.
