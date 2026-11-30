# CONTENT PLAN: 《应到六人》 (binding ID registry and implementation plan)

Four authors write `content/**.json` in parallel from this file without talking to each other. **Every id, flag,
sequence name, file owner and cross-file contract below is binding.** If something here contradicts DESIGN.md on a
story question, DESIGN wins and the author records the deviation in `docs/CONTENT_ISSUES.md`; if it contradicts
CONTENT_GUIDE.md or `src/content/schema.ts` on a technical question, the schema wins. Anything this plan does not name
may be added by the file's owner, but only with an id that follows §0.2 and only inside the owner's own file.

**As built (synced after polish round 3).** This plan was written before the content. Ids, texts and clips that the
polish rounds changed are synced here and marked "polish round N" (removed clips are struck through in §9.2a). Where a
detail here and the content files still differ, `content/**.json` and docs/CONTENT_ISSUES.md describe the game.

Read first: DESIGN.md, WORLD.md, CONTENT_GUIDE.md (§20 recipes), ENGINE_ADDITIONS.md §8, `src/content/schema.ts`,
assets/manifest/*.json, assets/voice_timings.json. Run `npm run check:content`, `npx tsc --noEmit` and `npm test`
after every substantial change.

Contents:
0. Global rules and conventions
1. Files and ownership
2. Flags
3. Locations, views, sounds
4. Named sequences
5. Story triggers per file
6. Documents
7. Chat
8. Notes
9. Asset ids and paths (with cross-check)
10. Strings
11. Implementation decisions
12. Known issues (seeded into docs/CONTENT_ISSUES.md)
13. Coordinate notes (the schema forbids `_note` keys)

---

## 0. Global rules and conventions

### 0.1 Hard rules (repeated, binding)

- No Magnific or other paid generation. Reference only assets listed in §9 (they exist in the manifests, are crops in
  `assets/crops.json`, or are derived clips VIDEOLIST describes). Missing asset → free fallback + a line in
  CONTENT_ISSUES.
- Every player-visible string: natural mainland Simplified Chinese, fullwidth punctuation, **no Latin letters**
  (digits are fine where DESIGN uses them: 302 on the ladder, 通道1, 960417, 22:40 on the timetable, 6号床 in chat).
  Chat is casual: no sentence-final 。 in roommates' messages, `[捂脸]`, `！！！`, `？？？`. 刘红霞 writes with normal
  punctuation (she is a teacher). Ellipses are always `……`, dashes `——`, quotes `“”`, spaces in documents `　`.
- No suicide or self-harm, stated or implied. No gore. 许静 is never fully shown. Exactly three jump scares (JS1, JS2,
  JS3), each with its `fallback`. Never a game over.
- Do not edit `src/`, `scripts/`, `tests/` (except `tests/playthroughs/`). Do not commit.
- The schema is `.strict()`: no extra keys anywhere (no `_note`, no comments). Coordinate notes live in §13.
- Asset paths: `assets/img/<id lower>.webp`, `assets/depth/<id lower>.png`, `assets/video/<id lower>.mp4`,
  `assets/audio/<id lower>.m4a`, `assets/audio/vo/<id lower>.m4a`. No ambient masks exist: **never write
  `ambientMask`** (see §11 D-DARK).

### 0.2 Id conventions

| Kind | Pattern | Examples |
|---|---|---|
| Location | short (CONTENT_GUIDE §3) | `302 bal c3 wash st hall office laundry b1 4f 414 roof ext` |
| View | `V_…` scene, `C_…` close-up (the asset id when it has its own still) | `V_302_DOOR`, `C_TIN`, `V_302_LYING` |
| Variant backed by an asset | the asset id, **only on that asset's own view** | `VAR_302_RIGHT_NET` on `V_302_RIGHT` |
| Variant without its own asset, or an asset reused on another view | `ST_<VIEWSHORT>_<STATE>` | `ST_302_DOOR_LIT`, `ST_302_LYING_NET` |
| Hotspot | `h_<loc>_<thing>` (close-up hotspots: `h_<closeup>_<thing>`) | `h_302_locker`, `h_tin_card` |
| Exit | `x_<loc>_<target>` | `x_302_door`, `x_c_west_lap` |
| Text overlay | `t_<thing>` (unique per view) | `t_floornum`, `t_card_4` |
| Scene layer | short noun (unique per view, ≤ 8 per view) | `x1`, `x2`, `porch`, `beam`, `snow`, `frost` |
| One-shot pool | short noun (unique per location) | `pipes`, `creak` |
| Clip | asset id; derived = source id + `_R` `_PP` `_G` `_N` `_1F` `_M` `_FAST` `_LAP` `_SLOW` `_LOOP` | `T_DOOR_IN_N` |
| Sound | AUDIOLIST id; engine ids lower case | `GS_TALLY_CLICK`, `heartbeat` |
| Voice line | DESIGN §12 id; aliases `<id>_<SUFFIX>` | `V09`, `D01_PASS`, `X01_FAINT` |
| Trigger | `<file prefix>_<what>`: `sys_` (00), `h23_` (10), `h00_` (20), `h01_` (30), `h02_` (40), `h03_` (50), `h44_` (60), `h53_` (70), `end_` (80), `loop_` (90) | `h00_js1` |
| Sequence | §4 names; per-hour helpers prefixed by the hour (`nudge2_0300`) | `erase`, `hc_0100` |
| Doc / note / thread / message | `D_…` / `N_…` / `G_…` `P_…` / §7.4 | `D_RULES`, `N_BR_1`, `GC_2241` |
| Flag | snake_case ASCII, §2 | `erasure`, `line_count8` |

Hotspot, exit and text ids are unique **across the whole game** (a reused id warns and makes trigger targets
ambiguous). The two exceptions are written into §3 (none at present).

### 0.3 Units (CONTENT_GUIDE §1)

Seconds everywhere except the clock. Game minutes from 23:00: 22:50 = −10, 23:00 = 0, 23:28 = 28, 00:00 = 60,
00:16 = 76, 00:20 = 80, 01:00 = 120, 01:09 = 129, 01:10 = 130, 01:40 = 160, 02:00 = 180, 02:17 = 197, 03:00 = 240,
03:10 = 250, 03:33 = 273, 04:44 = 344, 04:45 = 345, 05:25 = 385, 05:30 = 390. Tension is DESIGN ÷ 10.

### 0.4 Behaviour ownership rule (the most important contract)

- **WORLD** writes geometry: views, stills, depth, dark specs, turns, hotspot/exit **ids and areas**, `closeup` /
  `doc` / `clip` fields, text overlays, layers, loops, variants, location ambience and pools, CCTV feeds, `preload`.
  WORLD hotspots carry **no `actions`**; WORLD exits carry only the `actions` written in §3 (floor, lap, descent and
  JS flags that must apply to the arrival view, plus door foley). Locked exits carry the `locked` actions in §3.
- **STORY** files implement every interactive reaction as a trigger `{ "on": "hotspot", "target": "<id>" }` (or
  `exit`, `enterView`, `docClosed`, …). The owner of each hotspot's reaction is named in §3 ("R:" column). A hotspot
  whose reaction differs by hour is owned by the file named for each hour band; the `when` of every reaction
  trigger must contain the hour band given in §3, so bands never overlap.
- **REGISTRY** writes data that everyone references (game.json, sounds, voice, clips, docs, chat, notes) exactly as
  §6–§10 list it. Story files reference these ids without redefining them.

---

## 1. Files and ownership

### 1.1 Removed sample content (REGISTRY deletes these first)

| Delete | Replaced by |
|---|---|
| `content/story/00_sample.json` | `content/story/00_systems.json` … `90_loop.json` |
| `content/locations/302.json` (sample) | `content/locations/302.json` (new, WORLD) |
| `content/locations/c3.json` (sample) | `content/locations/c3.json` (new, WORLD) |
| `content/docs/rules.json` | `content/docs/d_rules.json` and the other §6 files |
| `content/game.json`, `clips.json`, `sounds.json`, `voice.json`, `chat.json`, `notes.json` (sample bodies) | rewritten in place by REGISTRY |
| `tests/playthroughs/00_sample.json` | the playthroughs in §1.3 |

WORLD overwrites `302.json` and `c3.json` whole (do not merge with the sample). REGISTRY deletes `docs/rules.json`
and `00_sample.json` before writing anything else. Until all four authors have finished, `check:content` will show
unresolved references across files; each author checks that **their own** ids resolve against this plan.
`docs/CONTENT_ISSUES.md` already exists with the seeded issues and one heading per owner: append under yours with an
Edit (never a whole-file write), so parallel authors never overwrite each other.

### 1.2 Ownership

| Owner | Files |
|---|---|
| **REGISTRY** | `content/game.json`, `content/sounds.json`, `content/voice.json`, `content/clips.json`, `content/chat.json`, `content/notes.json`, `content/docs/*.json` (one doc per file, file name = doc id lower case: `d_rules.json` …) |
| **WORLD** | `content/locations/302.json bal.json c3.json wash.json st.json hall.json office.json laundry.json b1.json 4f.json 414.json roof.json ext.json` |
| **STORY-EARLY** | `content/story/00_systems.json`, `10_h2300.json`, `20_h0000.json`, `30_h0100.json`, `tests/playthroughs/10_early_hours.json` |
| **STORY-LATE** | `content/story/40_h0200.json`, `50_h0300.json`, `60_h0444.json`, `70_h0530.json`, `80_endings.json`, `90_loop.json`, `tests/playthroughs/20_ending1.json`, `30_ending2a.json`, `31_ending2b.json`, `40_ending3_loop.json` |

`game.json` keeps `"sequences": {}` (all sequences live in story files; §4 says which file). Story files use the
wrapper `{ "triggers": [...], "sequences": {...} }`.

### 1.3 Playthroughs

Each playthrough starts at 22:50 or jumps with `set` + `advance` (uncapped, fires chapter triggers). Settings
`{ "jumpScares": false }` in at least one script per owner (fallback path). `requires` must list the views and docs
the script touches. Names: `10_early_hours` (22:50 → 02:00, answer, in bed, loop broken, call heard),
`20_ending1` (03:00 → tin → 04:44 write → 05:30 answer → `expectEnding: "counted"`), `30_ending2a`
(answer two book calls, no name → `erased` / `a`), `31_ending2b` (name written, choose 不出声 twice → `erased` / `b`),
`40_ending3_loop` (no name → `loop`, then `expectFlag` on the persistent `zn1`/`mem_*` flags in the new night).

### 1.4 Cross-file contracts

| Defined in | Used by | What |
|---|---|---|
| 00_systems (sequences) | every story file, chat.json replies | §4.1 erasure sequences, §4.2 hour-change sequences, §4.3 shared beats |
| each hour file | 00_systems nudge triggers | `nudge1_<hh>`, `nudge2_<hh>`, `nudge3_<hh>` for hh ∈ `2300 0000 0100 0200 0300 0444` (an hour with nothing to do defines `[]`) |
| 60_h0444 | 00_systems | trigger ids `h44_call_c01` … `h44_call_c05` (cancelled by `write_name`, which is also in 60) |
| 70_h0530 | 80_endings | `rollcall_0530` calls `eval_0530` (80) |
| 80_endings | 90_loop | `end_3` calls `zn_line` (90) |
| chat.json | 00_systems | reply actions run `recover_chat` |
| WORLD | story | every hotspot/exit/variant/text id in §3, and the flag names their `when`s read (§2) |
| story | WORLD | the flags in §2 marked "set by story" that WORLD conditions read |

---

## 2. Flags

All flags are plain `state.flags` entries. Types: `int`, `bool`, `str` (enum). "Init" = value in `game.start.flags`
(REGISTRY writes exactly this set): `erasure 0`, `floor 3`, `count_calls_answered 0`, `name_attempts 0`,
`loop3f_lap 0`, `loop3f_cycle 0`, `loop4f_lap 0`, `rc0530_wait 0`, `toilet_fake "none"`, `toilet_real "none"`,
`mirror "none"`, `call_0110 "none"`, `key_4f "board"`, `door_0200 "none"`, `frontdoor_0200 "none"`. Everything else
starts unset (reads `false` / `0` / `""`). **P** = in `game.persistentFlags`.

`game.persistentFlags` = `["bed6_warmed", "zn1", "zn2", "zn3", "zn4", "zn5", "zn6", "mem_2300", "mem_0000",
"mem_0100", "mem_0200"]`.

### 2.1 DESIGN §5 variables

| DESIGN | Flag(s) | Type / values | Set by | Read by |
|---|---|---|---|---|
| `hour` | engine chapter (`{ "hour": … }`) | — | hc_* sequences, realtime clock | everyone |
| `clock_min` | engine minute (`{ "minute": … }`, minute triggers) | — | beats, `time`, realtime | timed beats |
| `realtime_mode` | engine clock mode; use `{ "hour": { "gte": "04:44" } }` in conditions | — | 60 | — |
| `erasure` ★ | `erasure` | int 0–3, init 0 | §4.1 sequences only | WORLD variants/text, chat member variant + `recalledWhen`, CCTV feed, 00 feedback, 80 eval |
| `erasure_log` | `elog_rc2300`, `elog_check2330`, `elog_toilet`, `elog_door0200`, `elog_book1`, `elog_book2`, `elog_rc0530`, `elog_recover_sunting`, `elog_recover_chat` | bool | §4.1 sequences | dev, 90 `zn_line` |
| `rollcall_2300` ★ | `rollcall_2300` | str `""`/`answered`/`silent` | 10 `rollcall_2300` | 10 chat branch, 90 `zn_line` |
| `in_bed_2330` ★ | `in_bed_2330` | bool | 10 `check_2330` | 00 `erase_check2330` |
| `rules_photo` | `rules_photo` | bool | 00 `sys_rules_photo` | — |
| `lines_visible` | `line_count8` (00:00), `line_count7` (01:00), `line_count6` (03:00), `line_xu1` (01:00), `line_xu2` (03:00), `line_xu3` (04:44); smear is not a flag (it reads `bed6_curtain_pulled`); loop lines are `zn1`…`zn6` | bool | 00 `sys_lines_*` chapter triggers | D_RULES blocks |
| 23:00 photo copy | `photo_count8`, `photo_count7`, `photo_count6`, `photo_xu1`, `photo_xu2`, `photo_xu3` | bool | 00 `sys_rules_photo` copies the `line_*` values at first read | D_RULES_PHOTO blocks |
| `breath_known` | `breath_1`, `breath_2`, `breath_3`, `breath_5`, `breath_6` | bool | 00 `listen_bed*` | 90 `zn_line`, nudges |
| `toilet_fake` ★ | `toilet_fake` | str `none`/`refused`/`followed` | 20 | 00 `erase_toilet`, 90 |
| `toilet_real` | `toilet_real` | str `none`/`went`/`refused` | 50 | 50 |
| `mirror` | `mirror` | str `none`/`left`/`turned`/`stayed` | 20 | WORLD (mirror variant), notes |
| `bed6_curtain_pulled` | `bed6_curtain_pulled` | bool | 00 `pull_bed6` | WORLD (302 variants, shiver placement), D_RULES `r_xu2s` |
| `bed6_warmed` ★ P | `bed6_warmed` | bool | 00 `warm_bed6` | WORLD (bottle variants, shiver), 50 (one lap), 80 coda |
| `loop3f_lap` / `loop3f_broken` | `loop3f_lap` int 0–3, `loop3f_broken` bool | WORLD exits (`x_c_west_lap`, `x_c_west_turnback`, straight walk) | WORLD variants, 20 |
| `loop4f_lap` / `loop4f_broken` | `loop4f_lap` int 0–3, `loop4f_broken` bool | WORLD exits (`x_4f_west_lap`, `x_4f_west_turnback`); 50/60 set `loop4f_broken` on straightening | WORLD, 50 |
| `call_0110` ★ | `call_0110` | str `none`/`heard`/`missed` | 00 `phone_call_1999` (heard), 30 (missed) | 50 (03:33), 30 gate |
| `log_read` | `log_read` | bool | 00 `sys_doc_dutylog` | notes |
| `key_4f` ★ | `key_4f` | str `board`/`taken`, init `board` | 40 | WORLD (NOKEY variant, 4F unlock exit) |
| `gate_4f_open` ★ | `gate_4f_open` | bool | WORLD unlock exit, 50 chain drop / Tier 3, 60 (04:44), 90 (loops, 00:00) | WORLD |
| `door_0200` ★ | `door_0200` | str `none`/`refused`/`opened` | 40 | 40, 90 |
| `frontdoor_0200` | `frontdoor_0200` | str `none`/`heard`/`answered`/`silent` | 40 | 40 gate |
| `xu_name_heard` | `xu_name_heard` | bool | 00 `phone_call_1999`, 30 sleep-talk, 40 (Y02, X04) | 30/40 row-6 line, 00 `sys_name_q` |
| `xu_char_known` | `xu_char_known` | bool | 00 doc triggers (D_ESSAY, D_WALL, D_RULES at ≥04:44), 30 (carving) | 60 `write_from_memory`, 00 `sys_name_q` |
| `forged_seen` | `forged_seen` | bool | 00 `sys_doc_transfer` | 60 `write_from_memory` |
| `coat_seen` | `coat_seen` | bool | 30 | notes |
| `record_found` ★ | `record_found` | bool | 50 | WORLD (414 knock pool, drawer variant), 90 |
| `record_held` ★ | `record_held` | bool (resets each night) | 50 | 60 (writing), WORLD (CCTV ch4, book card text, late-route variant) |
| `notebook_read`, `wall_read`, `confession_read` | same names | bool | 00 doc triggers; 50 (`confession_read`) | notes |
| `name_attempts` | `name_attempts` | int | 60 | 60 |
| `name_written` ★ | `name_written` | bool | 60 `write_name` | WORLD (C_BOOK text, office sounds), 70, 80 |
| `count_calls_answered` | `count_calls_answered` | int 0–2 | 00 `erase_book_answer` | 00 |
| `rollcall_0530` ★ | `rollcall_0530` | str `""`/`answered`/`silent` | 70 | 80 |
| `loop_index` | engine `state.loop` (`{ "loop": … }`) | — | — | everyone |
| `memory` ★ P | engine `state.memory` (`{ "remembered": id }`) + `mem_2300`, `mem_0000`, `mem_0100`, `mem_0200` (P) | bool | gates in 10/20/30/40 | 00 skip choice |
| `tension` | engine (`tension` action) | — | every story file | — |
| `stuck_t` | timer `stuck` | — | 00 (start, progress), hc_* | 00 nudges |
| `loopdone` | timer `loopdone` | — | 20 `h00_loop_broken` | 20 `h00_gate` (in c3 the gate waits 120 s after the loop breaks) |
| `echo1` | timer `echo1` | — | 90 (the loop-1 / loop-3+ echo, once the pipes stop) | 20 `h00_gate` (waits 11 s for the echo on those loop nights) |
| `han_door` | timer `han_door` | — | 60 `h44_han_door` (stopped by `h44_han_early`, `h44_han_door_end`) | 60 `h44_han_door_end` (≥ 37 s) |
| `hour_t` | built-in timer `chapter` | — | engine | gates, caps |
| `signal` | location/view/variant `signal` (§3) | — | WORLD | chat, `{ "signal": … }` |
| `settings.jumpscares` | `{ "setting": "jumpScares", "eq": … }` | — | player | JS1–3 |
| `rec_sunting`, `rec_chat` | `rec_sunting`, `rec_chat` | bool | 00 `recover_sunting`, `recover_chat` | — |
| loop pencil lines | `zn1` … `zn6` (P) | bool | 90 `zn_line` | D_RULES / D_RULES_PHOTO blocks |

### 2.2 Engine-support flags

| Flag | Type | Meaning | Set by | Read by |
|---|---|---|---|---|
| `floor` | int 1–6, init 3 | which floor the stairwell views show | WORLD exits into/inside `st`, 00 descent chains | WORLD (`st` variants, exits, signal) |
| `lights_out` | bool | tubes off (23:00 breaker → dawn) | 10 `rollcall_2300` (true), 70 (false at the bell), 80 `end_3` (false) | WORLD `ST_*_LIT` variants, tube-hum placements |
| `dawn` | bool | 05:30 tubes on, dawn light | 70 | WORLD dawn placements/variants |
| `pipes_off` | bool | radiator pipes silent before a major beat | every beat; hc_* | WORLD `pipes` pools |
| `drip_off` | bool | 水房 drip stops (mirror) | 20 | WORLD wash placements |
| `beacon_loud` | bool | nudge Tier 1 | 00 nudge1, cleared by progress/hc | WORLD beacon placements, 40 knock loop |
| `lying` | bool | player is in `V_302_LYING` | 00 `sys_lying_on/off` | gates, 10 check |
| `check_phase` | str `""`/`approach`/`clicks`/`done` | 23:30 check state | 10 | 10 |
| `check_done` | bool | 23:30 check finished | 10 | 10 gate |
| `check2330` | str `""`/`sweep` | beam layer active | 10 | WORLD `beam` layer (V_302_LYING, V_302_DOOR, C_DOORGAP) |
| `hold_1` `hold_2` `hold_3` `hold_5` | bool | roommate holds her breath (the 01:58 drain) | 40 | WORLD breath placements |
| `frost_creep` | bool | frost under the door | 40 | WORLD `frost` layers (V_302_DOOR, C_DOORGAP) |
| `knock_active` | bool | the 02:00 knock is at the door | 40 | WORLD (`x_302_door` locked) |
| `knock_done` | bool | the knock beat is over | 40 | 40, 00 skip |
| `knock_below` | bool | 咚、咚咚 keeps calling from the front door | 40 | 40 periodic knock |
| `glass_ready` | bool | knocking stopped on arrival; the glass beat is armed | 40 | 40 JS2 |
| `v10_heard` | bool | 韩's boiler-room monologue played | 30 | 30 |
| `palms_bloom` | bool | palm prints on the glass (JS2 aftermath / fallback) | 40 | WORLD `C_GLASS_PALMS` variant |
| `palms_melt` | bool | [把手贴在玻璃上] | 40 | WORLD same variant |
| `prints_forming` | bool | wet prints start forming (02:00 after the count) | 40 | WORLD prints variants (slow fade) |
| `prints_early` | bool | a tap was left running at 00:00 → prints at 01:00 on 3F corridor and stairs | 30 | WORLD |
| `tap_running` | bool | 水房 tap left running | 10 (tap reaction) | WORLD loop/sound, 30 |
| `cup_gone` | bool | the sixth cup tipped into the drain | 20 | WORLD |
| `mirror_two` | bool | the second shape is in the mirror | 20 (cleared by 30 at 01:00) | WORLD |
| `fog_write` | bool | the fog word 楼下 | 20 (cleared by 30) | WORLD `t_fog` |
| `bed4_shut` | bool | 周宁's curtain drawn with breathing behind it | 20 (true), 10 (false on opening), 30 (false at 01:00) | WORLD |
| `bottle_filled` | bool | 暖水袋 filled | 00 `fill_bottle` | 00, 10 |
| `curtain1_pulled` | bool | bed 1's curtain yanked (only bed with a still) | 00 `pull_bed1` (true), 10 (`leaveView V_302_LEFT` → false) | WORLD |
| `bed6_inspected` | bool | looked at C_BED6 | 10 | — |
| `door_left_open` | bool | the player left 302 during 01:00 | 30 | 30 chat |
| `gate_3f_open` | bool | 3F floor gate open (01:00+) | 30 chapter trigger | WORLD occlusion link |
| `loop3f_cycle` | int | completed restart cycles of the 3F loop | WORLD lap exit | 20 (detail changes) |
| `loop3f_turned` | bool | turned back early; gate dissolved into black | 20 | WORLD `ST_C_EAST_LOOPBLACK`, cleared by WORLD lap exit |
| `loop3f_straight` | bool | Tier 3 at 00:00 | 20 `nudge3_0000` | WORLD exits |
| `loop4f_straight` | bool | Tier 3 at 03:00 / 04:44 | 50, 60 | WORLD exits |
| `drawer_half` | bool | 414 drawer half open (Tier 3 03:00) | 50 | WORLD |
| `js1_armed`, `js1_beams` | bool | JS1 pending; JS1 fallback beams | WORLD turnback exit / 20 | 20 / WORLD layer |
| `js3_pending` | bool | stepped out of 414 with the tin at 03:00 | WORLD `x_414_out` actions | 50 |
| `js3_strobe`, `js3_pulse` | bool | JS3 tube flashes (scares on) / soft pulse (fallback) | 60 | WORLD layers on V_4F_EAST, V_ST_* |
| `glimpse_1999` | bool | the 4-second 1999 corridor after opening the 02:00 door | 40 | WORLD `ST_C_WEST_GLIMPSE` |
| `descent` | str `""`/`first`/`late` | compressed descent requested | WORLD fast exits | 00 descent chains |
| `first_descent_done` | bool | the first 01:00 descent happened | WORLD `x_st_down_first` | WORLD |
| `phone_ringing` | bool | the office phone rings | 30, 50 | 00 `phone_call_1999`, reactions |
| `cctv_shape`, `cctv_1999` | bool | ch1 1999 intrusions | 00 `phone_call_1999`, 40 | WORLD feeds, hall banner text |
| `reenact_done` | bool | CCTV #3 played | 40 | 40 |
| `han_in_office` | bool | 01:41–01:59 office locked | 30 | WORLD `x_hall_office` |
| `han_at_door` | bool | 04:45–04:47 at the inner door | 60 | 60 |
| `sleeptalk_done` | bool | 01:55 replay played | 30 | 30 gate |
| `xy_out`, `xy_in_stall` | bool | 王小雨 out of bed / in the stall | 50 | WORLD |
| `basin_down` | bool | 414 basin fell | 50 | WORLD |
| `late_route` | bool | 04:44 without the tin | 60 | 60, notes |
| `writing`, `writing_closed`, `true_silence` | bool | writing in progress / 05:25 passed / the room went silent | 60 | WORLD office/hall placements, 60 |
| `v13_done` | bool | V13 played to part b | 60 | 60 |
| `rc0530_silent_once` | bool | first 不出声 at 05:30 | 70 | 70 |
| `end1_keys`, `end1_door`, `chain_off`, `doors_open`, `end1_ext`, `end1_mother`, `end1_coda` | bool | ending-1 staging steps | 80 | WORLD variants |
| `end2_morning`, `ending2` | bool | ending-2 staging; player's chat profile deleted | 80 | WORLD, chat member variant |
| `del_joined`, `del_left` | bool | class-group member count 49 / 48 | 10 / 80 | chat thread variants |
| `confession_sent`, `confession_forced` | bool | 刘红霞's confession queued / pushed | 50 / 60 | 50 |

---
## 3. Locations, views, sounds

### 3.0 Conventions for this section

- **Dark specs.** `DK` = `{ "mode": "shader", "level": 0.9, "glow": 0.5 }` (rooms and corridors after lights out).
  `DK2` = `{ "mode": "shader", "level": 0.95, "glow": 0.3 }` (unlit places: 4F, 414, B1). `LIT` = `{ "mode": "none" }`.
  No `ambientMask` anywhere (none exists, §11 D-DARK); lit sources are `light` layers.
- **Lit variant.** Every view on 3F has as its **first** variant `ST_<VIEW>_LIT` with
  `when { "not": { "flag": "lights_out" } }`, `dark: LIT`, `fade: 0` (the breaker is a hard cut; the dawn tubes too).
  `lights_out` is false before 23:00, true 23:00 → 05:30 bell, false again at dawn (§2.2).
- **Variant order** = the order listed (base → states → endings). A later variant wins.
- **Hotspot table columns**: id · area `[x0,y0,x1,y1]` (frame fractions; hints from `assets/manifest/images.json`,
  trimmed out of the turn strips x < 0.134 / x > 0.866 / y > 0.86 unless noted) · nav fields (`closeup`/`doc`/`clip`)
  · `when` · purpose · **R:** owner file and hour band of the reaction trigger (`—` = none needed).
- **Exits**: id · target · clip or style · area · `when` · `actions`/`locked` (verbatim contract) · `minutes`.
- Sound placements: `at` = `{az, el, dist}`; `occ` = occlusion. Pools: `minGap–maxGap` s.
- "Hour ≥ X" means `{ "hour": { "gte": "X" } }`; "hour = X" means `eq`.

### 3.1 Location `302` (`302.json`)

`name` 三〇二寝室 · `floor` 3 · `space` room · `surface` tile · `signal` 1 · `speakers` `[{az 0, el 40, dist 3}]`

**Ambience**

| Sound | at | gain / occ | when |
|---|---|---|---|
| AMB_ROOM_NIGHT | — | 0.6 | not `dawn` |
| AMB_ROOM_DAWN | — | 0.6 | `dawn` |
| AMB_TUBE_HUM | {0, 80, 2} | 0.4 | not `lights_out` |
| AMB_WIND_STRONG | {180, 0, 4} | 0.7 / 0.6 | hour = 23:00 |
| AMB_WIND_WEAK | {180, 0, 4} | 0.6 / 0.6 | hour = 00:00 |
| AMB_DOGS_DISTANT | {160, 0, 30} | 0.4 / 0.6 | `lights_out` and hour < 01:00 |
| AMB_DAWN_OUT | {180, 0, 8} | 0.6 / 0.6 | `dawn` |
| BR_SLEEP_SLOW (bed 1) | {45, 25, 2.5} | 0.7 / 0.3 | `lights_out`, not `hold_1`, not `dawn` |
| BR_SLEEP_SNIFFLE (bed 2) | {90, 25, 2.5} | 0.7 / 0.3 | `lights_out`, not `hold_2`, not `xy_out`, not `dawn` |
| BR_SNORE_SOFT (bed 3) | {135, 25, 3} | 0.6 / 0.3 | `lights_out`, not `hold_3`, hour < 02:00 |
| BR_SLEEP_FAINT (bed 5) | {270, 25, 2} | 0.5 / 0.3 | `lights_out`, not `hold_5`, not `dawn` |
| GS_SHIVER_BREATH (bed 6) | {225, 25, 3} | 0.6 | (hour ≥ 00:00 or loop ≥ 1), not `bed6_warmed`, not (`bed6_curtain_pulled` and hour < 03:00), hour < 05:30 |
| GS_SHIVER_BREATH (bed 4, relocated) | {315, 25, 1.5} | 0.6 / 0.3 | `bed6_curtain_pulled` and hour < 03:00 |
| BR_SLEEP_SLOW (bed 6, warmed: the shiver settles) | {225, 25, 3} | 0.35 | `bed6_warmed` and (hour ≥ 00:00 or loop ≥ 1), hour < 05:30 |
| GS_SHIVER_SYNC (bed 6) | {225, 25, 3}, `tension [0.7, 1]`, `sync "breath"` | 0.6 | hour ≥ 01:00, not `bed6_curtain_pulled`, not `bed6_warmed`, hour < 05:30 |
| GS_KNOCK_XU_WOOD (Tier-1 beacon from 4F) — see pool `beacon4f` | | | |

**Pools**

| id | sounds | gap | az / el / dist | when |
|---|---|---|---|---|
| pipes | OS_PIPE_KNOCK | 35–45 | [170,190] / [−25,−15] / [3.5,4.5] | not `pipes_off`, not `dawn` |
| creak | MV_BED_CREAK | 40–120 | [45,135] / [20,30] / [2,3] | `lights_out`, hour < 04:44, not `pipes_off` |
| rings | DR_CURTAIN_RINGS | 90–240 | [30,150] / [20,30] / [2,3] | hour ≥ 00:00, hour < 05:30 |
| slippers | FS_SLIPPERS_PASS | 120–300 | [330,30] / [0,0] / [3,3], occ 0.6 | `lights_out`, hour < 01:00 |
| thermos | OB_THERMOS_CAP | 150–300 | [80,100] / [0,0] / [2.5,2.5] | hour = 23:00, `lights_out` |
| wind | OS_WIND_GUST, OS_WINDOW_RATTLE | 20–60 | [170,190] / [0,0] / [4,4], occ 0.5 | hour < 01:00 |
| ball | OS_BASKETBALL | 60–120 | [140,160] / [0,0] / [60,60], occ 0.5 | hour = 03:00 |
| grind | BR_TEETH_GRIND | 40–90 | [130,140] / [20,30] / [2.5,3] | hour ≥ 02:00, hour < 05:30, not `hold_3` |
| beacon4f | GS_KNOCK_XU_WOOD | 25–40 | [0,360] / [55,65] / [5,6], occ 0.7 | hour = 03:00, `beacon_loud`, not `record_found` |

**Views**

#### V_302_DOOR (start view; WORLD M01)
- `yaw` 0 · `still` assets/img/v_302_door.webp · `depth` assets/depth/v_302_door.png · `dark` DK
- turns: left `V_302_RIGHT`, right `V_302_LEFT`, back `V_302_WINDOW`
- layers: `doorgap` light rect [0.50,0.79,0.65,0.83] color #cfd8e8 strength 0.6 (corridor spill; the "no feet" light);
  `beam` light ellipse rect [0.515,0.36,0.535,0.52] → `to` [0.30,0.40,0.60,0.95] dur 4 color #fff2d8 glow 0.2,
  when `check2330` = "sweep"; `frost` frost rect [0.48,0.76,0.67,0.86] from bottom `in` 8, when `frost_creep`
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_302_locker | [0.40,0.39,0.47,0.61] | clip I_LOCKER, closeup C_LOCKER | — | open the locker (守则) | — |
| h_302_sliprow | [0.40,0.86,0.66,0.96] (steals part of the back strip on purpose) | closeup C_SLIPROW | hour = 23:00, erasure = 0 | count slippers (crop shows the base row) | — |
| h_302_sliprow_note | [0.40,0.86,0.66,0.96] | — | not (hour = 23:00 and erasure = 0) | count slippers in the other states (Notes line) | 10, all hours |
| h_302_doorgap | [0.50,0.74,0.65,0.84] | closeup C_DOORGAP | — | look under the door | — |
| h_302_pa | [0.41,0.14,0.47,0.22] | — | — | the PA box (listen) | 10, all hours |
| h_302_door_bed4 | [0.17,0.02,0.31,0.45] | — | — | 周宁's bed: 躺下 choice | 00 `sys_bed4`, all hours |

- exits: `x_302_door` → `V_C_EAST`, clip `T_DOOR_OUT`, area [0.50,0.35,0.65,0.81], `when` not `knock_active`,
  `locked` `[{ "do": "sound", "sound": "DR_HANDLE_TURN", "at": { "az": 0, "dist": 2 } }]`
- variants: 1 `ST_302_DOOR_LIT` · 2 `VAR_302_DOOR_SLIP6` (hour ≥ 00:00) still var_302_door_slip6.webp ·
  3 `VAR_302_DOOR_SLIPDOOR` (hour ≥ 04:44) still var_302_door_slipdoor.webp · 4 `VAR_302_DOOR_NOPINK` (erasure ≥ 1)
  still var_302_door_nopink.webp (wins over 2–3: D-COMBO, §11)
- preload: `["Y01","Y02","Y03","R13","GS_KNOCK_CHECK","S_HANDLE","GS_FROST_CREEP","DR_HANDLE_TURN"]`

#### V_302_LEFT (beds 1–3; WORLD M02)
- `yaw` 90 · still v_302_left.webp · depth v_302_left.png · dark DK
- turns: left `V_302_DOOR`, right `V_302_WINDOW`
- loop (base): `L_302_CURTAINS` region [0.0,0.0,1.0,0.5739]
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_302_curtain1 | [0.135,0.17,0.39,0.49] | — | — | bed 1 李佳怡: listen / pull | 10, all hours |
| h_302_curtain2 | [0.39,0.17,0.61,0.49] | — | — | bed 2 王小雨: listen / pull (03:00 empty bed) | 10, all hours |
| h_302_curtain3 | [0.63,0.17,0.86,0.49] | — | — | bed 3 孙婷: listen / pull (R09) | 10, all hours |

- variants: 1 `ST_302_LEFT_LIT` · 2 `ST_302_LEFT_STILL` (hour ≥ 01:00) `loop: null` · 3 `VAR_302_LEFT_PULLED`
  (`curtain1_pulled`) still var_302_left_pulled.webp, `loop: null`, `fade: 0` · 4 `VAR_302_LEFT_XY_OUT`
  (`xy_out` and hour = 03:00) still var_302_left_xy_out.webp, `loop: null`
- preload: `["R09","MV_DUVET_RUSTLE"]`

#### V_302_RIGHT (beds 4–6; WORLD M03)
- `yaw` 270 · still v_302_right.webp · depth v_302_right.png · dark DK
- turns: left `V_302_WINDOW`, right `V_302_DOOR`
- layers: `window` light rect [0.00,0.20,0.10,0.88] color #8fa6c8 strength 0.4; `steam` steam rect
  [0.22,0.27,0.29,0.36] strength 0.6 when `end1_coda`
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_302_bed4 | [0.57,0.44,0.64,0.85] | — | not `bed4_shut` | bed-4 ladder: 躺下 choice | 00 `sys_bed4`, all hours |
| h_302_bed4shut | [0.64,0.08,0.86,0.48] | — | `bed4_shut` | open 周宁's own drawn curtain (empty, damp pillow) | 20, hour = 00:00 |
| h_302_desk4 | [0.66,0.55,0.86,0.73] | closeup C_DESK4 | — | 周宁's desk (thermos, 暖水袋, 错题本) | — |
| h_302_curtain5 | [0.48,0.09,0.64,0.44] | — | — | bed 5 马晓蕾: listen / pull | 10, all hours |
| h_302_bed6 | [0.135,0.08,0.49,0.47] | closeup C_BED6 | (hour = 23:00 and loop = 0) or `bed6_curtain_pulled` | bed 6 bare / net fallen | — |
| h_302_bed6_net | [0.135,0.08,0.49,0.47] | closeup C_BED6_NET | (hour ≥ 00:00 or loop ≥ 1), not `bed6_curtain_pulled`, hour < 05:30 | bed 6 with the 1999 net | — |
| h_302_desk6 | [0.17,0.66,0.41,0.85] | — | — | empty desk 6, tape over the crack | 10, all hours |

- loop: none in the base; variants add `L_BED6_NET_PP` region [0.06,0.06,0.54,0.5421]
- variants (order matters, D-COMBO):
  1 `ST_302_RIGHT_LIT`
  2 `VAR_302_RIGHT_NET` — when (hour ≥ 00:00 or loop ≥ 1), not `bed6_curtain_pulled` · still var_302_right_net.webp · loop L_BED6_NET_PP
  3 `VAR_302_RIGHT_BOTTLE` — when (hour ≥ 00:00 or loop ≥ 1), `bed6_warmed`, not `bed6_curtain_pulled` · still var_302_right_bottle.webp · `loop: null` (the net stops breathing)
  4 `VAR_302_RIGHT_BED4SHUT` — when `bed4_shut`, hour = 00:00, not `bed6_curtain_pulled` · still var_302_right_bed4shut.webp · loop L_BED6_NET_PP (the net comes from the loop) · hides `h_302_bed4`
  5 `DRK_302_RIGHT_SIL` — when hour ≥ 01:00, hour < 03:00, not `bed6_curtain_pulled` · `dark { "mode": "image", "image": "assets/img/drk_302_right_sil.webp", "level": 0.3, "glow": 0.3 }` · `loop: null`
  6 `VAR_302_RIGHT_PRINTS` — when hour ≥ 03:00, hour < 05:30, not `bed6_curtain_pulled` · still var_302_right_prints.webp · loop L_BED6_NET_PP · dark DK
  7 `VAR_302_RIGHT_NETDOWN` — when `bed6_curtain_pulled` · still var_302_right_netdown.webp · `loop: null` · `fade: 0`
  8 `VAR_302_RIGHT_DAWN` — when `end1_coda`, not `bed6_warmed` · still var_302_right_dawn.webp · loop null · dark LIT
  9 `VAR_302_RIGHT_DAWN_BOTTLE` — when `end1_coda`, `bed6_warmed` · still var_302_right_dawn_bottle.webp · loop null · dark LIT
  10 `VAR_302_RIGHT_END2A` — when `end2_morning`, not `name_written` · still var_302_right_end2a.webp · loop null · dark LIT
  11 `VAR_302_RIGHT_END2B` — when `end2_morning`, `name_written` · still var_302_right_end2b.webp · loop null · dark LIT
- preload: `["R21","GS_NET_SIGH","OB_NET_RUSTLE","OB_HOTWATER_BOTTLE"]`

#### V_302_WINDOW (WORLD M04; arrival of T_DOOR_IN)
- `yaw` 180 · still v_302_window.webp · depth v_302_window.png · dark DK
- turns: left `V_302_LEFT`, right `V_302_RIGHT`, back `V_302_DOOR`
- loop (base): `L_302_TREE_SLOW` region [0.3752,0.2668,0.6052,0.6833] (polish round 1: a slowed forward loop replaces the ping-pong, which visibly rewound)
- layers: `snow` snow rect [0.3725,0.2651,0.6075,0.6847] wind 0.7; `porch` light rect [0.40,0.56,0.50,0.67]
  color #ffcf7a strength 0.3 (porch light from below); `handprint` frost rect [0.44,0.40,0.51,0.52] from center
  strength 0.8 `in` 0, when loop ≥ 1 (the loop frost handprint)
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_302_window | [0.39,0.28,0.59,0.67] | — | — | look out (tree; frozen after 01:00; 03:00 the ball stops) | 10, all hours |
| h_302_radiator | [0.43,0.70,0.57,0.85] | — | — | the warm radiator, the pipes | 10, all hours |
| h_302_win_bed6 | [0.69,0.10,0.86,0.53] | closeup C_BED6 | (hour = 23:00 and loop = 0) or `bed6_curtain_pulled` | bed 6 from the window end | — |
| h_302_win_bed6_net | [0.69,0.10,0.86,0.53] | closeup C_BED6_NET | (hour ≥ 00:00 or loop ≥ 1), not `bed6_curtain_pulled`, hour < 05:30 | bed 6 net | — |

- exits: `x_302_bal` → `V_BAL`, clip `T_BAL_DOOR`, area [0.62,0.28,0.75,0.85], `minutes` 1
- variants: 1 `ST_302_WIN_LIT` · 2 `ST_302_WIN_STILL` (hour ≥ 01:00) `loop: null`, `addLayers [{ "id": "snow", "wind": 0 }]` (merge) · 3 `VAR_302_WIN_NET` ((hour ≥ 00:00 or loop ≥ 1), not pulled) still var_302_win_net.webp · 4 `DRK_302_WIN_SIL` (hour ≥ 01:00, hour < 03:00, not pulled) `dark { image assets/img/drk_302_win_sil.webp, level 0.3, glow 0.3 }` · 5 `VAR_302_WIN_NETDOWN` (pulled) still var_302_win_netdown.webp, `fade: 0`

#### V_302_LYING (close-up: lying in bed 4; reached only by `goto` from `sys_bed4`)
- `kind` closeup · `yaw` 200 · still **assets/img/v_302_window.webp** (reuse, D-LYING) · depth v_302_window.png ·
  dark `{ "mode": "shader", "level": 0.93, "glow": 0.4 }` · `back` `V_302_RIGHT`
- loop (base): `L_302_TREE_SLOW` region [0.3752,0.2668,0.6052,0.6833] (polish round 1: a slowed forward loop replaces the ping-pong, which visibly rewound)
- layers: `curtainL` light pattern `dead` rect [0.00,0.00,0.34,1.00] strength 1.3 (the curtain edge);
  `curtainB` light pattern `dead` rect [0.00,0.88,1.00,1.00] strength 1.0 (quilt); `beam` light ellipse rect
  [0.36,0.30,0.50,0.75] → `to` [0.69,0.12,0.99,0.53] dur 6 color #fff2d8 glow 0.15, when `check2330` = "sweep";
  `snow` snow rect as V_302_WINDOW wind 0.7
- hotspots: none · exits: none (the bottom zone gets up)
- variants (mirror V_302_WINDOW with ST ids): 1 `ST_302_LYING_LIT` · 2 `ST_302_LYING_STILL` (hour ≥ 01:00) loop null,
  snow wind 0 · 3 `ST_302_LYING_NET` (net cond) still var_302_win_net.webp · 4 `ST_302_LYING_SIL` (01:00–02:59, not
  pulled) dark image drk_302_win_sil.webp level 0.3 · 5 `ST_302_LYING_NETDOWN` (pulled) still var_302_win_netdown.webp
- preload: `["GS_TALLY_CLICK","FS_COTTON_SHUFFLE","DR_KEYS_JINGLE","X01","X02"]`

#### Close-ups in 302

| View | yaw | still / depth | back (backClip) | hotspots (id · area · nav · R) | variants / text |
|---|---|---|---|---|---|
| C_LOCKER | 0 | c_locker.webp / c_locker.png | V_302_DOOR (I_LOCKER) | `h_locker_rules` [0.54,0.16,0.85,0.70] doc D_RULES · — | text `t_locker_title` quad on [0.60,0.24,0.78,0.29] "七号宿舍楼学生宿舍守则" print size 0.6 color rgba(29,27,24,0.7) |
| C_BED6 | 225 | c_bed6.webp / c_bed6.png | V_302_RIGHT | `h_bed6_slats` [0.11,0.50,0.40,0.80] · R 10 all hours (frost on one end; sets `bed6_inspected`) · `h_bed6_cases` [0.44,0.53,0.81,0.69] · R 10 | dark DK + `ST_BED6_LIT` |
| C_BED6_NET | 225 | c_bed6_net.webp / c_bed6_net.png | V_302_RIGHT | `h_bed6net_net` [0.15,0.04,0.86,0.70] · R 10 all hours (listen → later taps: pull / slide the 暖水袋 / leave) | dark DK; layer `sil` light pattern `dead` rect [0.35,0.15,0.65,0.70] strength 0.5 when hour ≥ 01:00 and hour < 03:00 (the seated darkness behind the gauze) |
| C_DESK4 | 300 | c_desk4.webp / c_desk4.png | V_302_RIGHT | `h_desk4_thermos` [0.22,0.22,0.32,0.52] and `h_desk4_bottle` [0.36,0.26,0.46,0.47] · R 10 (fill the 暖水袋) · `h_desk4_cuoti` [0.29,0.49,0.46,0.61] doc D_CUOTI · `h_desk4_scarf` [0.47,0.53,0.82,0.85] · R 10 | `ST_DESK4_LIT` |
| C_SLIPROW | 0 | c_sliprow.webp / c_sliprow.png | V_302_DOOR | `h_sliprow_count` [0.10,0.30,0.95,0.85] · R 10 (five pairs; the pink one is mine) | `ST_SLIPROW_LIT` |
| C_DOORGAP | 0 | c_doorgap.webp / c_doorgap.png | V_302_DOOR | `h_doorgap_look` [0.10,0.40,0.90,0.85] · R 10 all hours, 40 overrides nothing (it reads `knock_active` itself) | layer `gap` light rect [0.24,0.68,0.76,0.74] color #cfd8e8 strength 0.7; `frost` frost rect [0.20,0.62,0.80,0.80] from bottom `in` 8 when `frost_creep`; `ST_DOORGAP_LIT` |

### 3.2 Location `bal` (`bal.json`)

`name` 阳台 · `floor` 3 · `space` balcony · `surface` snow · `signal` 2 · `speakers` `[{az 0, el 30, dist 5}]`

Ambience: AMB_WIND_STRONG (no `at`, gain 0.8) hour = 23:00 · AMB_WIND_WEAK (gain 0.7) hour = 00:00 ·
AMB_SNOW_STILL hour ≥ 01:00 and not `dawn` · AMB_DOGS_DISTANT {180,0,80} gain 0.4 hour < 01:00 · AMB_DAWN_OUT `dawn`.
Pools: `gust` OS_WIND_GUST 10–30 az [200,260] dist [5,5] hour < 01:00 · `snowslide` OS_SNOW_SLIDE 120–240 az
[170,190] el [35,45] dist [3,3] hour ≥ 01:00 · `ball` OS_BASKETBALL 45–90 az [140,160] dist [50,50] hour = 03:00 ·
`dog` OS_DOG_BARK_FAR 60–180 az [120,240] dist [200,200].

#### V_BAL (WORLD M05)
- `yaw` 150 · still v_bal.webp · depth v_bal.png · dark `{ "mode": "image", "image": "assets/img/drk_bal.webp", "level": 0.4, "glow": 0.5 }`
- no turns · loop (base) `L_BAL_CLOTHES` region [0.0,0.0,1.0,0.7533]
- layers: `porch` light ellipse [0.19,0.74,0.36,0.81] color #ffcf7a glow 0.6; `gatelamp` light ellipse
  [0.51,0.42,0.55,0.47] color #ffe3a8 glow 0.4; `snow` snow (full frame) wind 0.8
- hotspots: `h_bal_porch` [0.18,0.73,0.36,0.86] (porch light and the thermos) · R 10 all hours (Notes N_PORCH) ·
  `h_bal_laundry` [0.135,0.21,0.46,0.62] · R 10 all hours
- exits: `x_bal_in` → `V_302_DOOR`, style `walk`, area [0.40,0.88,0.95,1.00], `minutes` 1, `actions`
  `[{ "do": "sound", "sound": "DR_SLIDING_DOOR", "at": { "az": 330, "dist": 1.2 } }]`
- variants: 1 `ST_BAL_STILL` (hour ≥ 01:00) `loop: null`, addLayers `snow` wind 0 · 2 `ST_BAL_DAWN` (`dawn`) dark LIT
- (Entering a 2-bar place releases queued deleted-account messages automatically.)

### 3.3 Location `c3` (`c3.json`)

`name` 三楼走廊 · `floor` 3 · `space` corridor · `surface` tile · `signal` 1 · `speakers` `[{az 90, el 40, dist 6}]`

Ambience: AMB_TUBE_HUM (no `at`) gain 0.5 when not `lights_out` · AMB_TUBE_HUM gain 0.25 when `lights_out`, hour <
05:30, not (hour = 00:00 and `loop3f_lap` ≥ 2 and not `loop3f_broken`) · AMB_CORRIDOR_AIR gain 0.8 when hour ≠ 02:00
· AMB_CORRIDOR_AIR gain 0.3 when hour = 02:00 · AMB_STAIR_DRAFT {90,0,10} gain 0.6, occlusion
`{ "flag": "gate_3f_open", "closed": 0.7, "open": 0 }` · GS_LOOP_PRESSURE gain 0.6 when hour = 00:00, `loop3f_lap` ≥ 2,
not `loop3f_broken` · AMB_RADIO_COUNTY {90,−60,15} gain 0.4 occ 0.85 when hour = 01:00, `beacon_loud`, minute < 161
(Tier-1 beacon: the radio downstairs).
Pools: `flicker` OS_TUBE_FLICKER 20–60 az [0,360] el [60,80] dist [2,4] · `creak` OS_SETTLE_CREAK 60–180 az [0,360]
dist [5,15] · `doorfar` OS_DOOR_FAR 90–200 az [260,280] dist [20,20] hour = 03:00 · `dog` OS_DOG_BARK_FAR 90–240 az
[260,280] dist [150,150] occ 0.6 hour < 01:00 · `beacon4f` as in 302 (el [55,65], hour = 03:00, `beacon_loud`, not
`record_found`).

#### V_C_EAST (WORLD M06)
- `yaw` 90 · still v_c_east.webp · depth v_c_east.png · dark DK
- turns: right `V_C_DOOR`, back `V_C_WEST`
- layers: `x1` light rect [0.48,0.24,0.54,0.28] color #3cff8c glow 0.35; `gatepool` light rect [0.38,0.70,0.64,0.82]
  color #e8f0ff strength 0.35 when `lights_out`; `js1beams` light ellipse rect [0.47,0.35,0.53,0.55] → `to`
  [0.25,0.15,0.75,0.95] dur 3 color #fff2d8 glow 0.3, when `js1_beams`
- hotspots: `h_c_east_gate` [0.48,0.37,0.58,0.71] when hour < 01:00 · R 10 (chain rattle; 23:00–00:59) ·
  `h_c_east_x1` [0.47,0.22,0.55,0.29] · R 10 all hours (count the exit sign) · `h_c_east_firebox` [0.36,0.61,0.40,0.73] · R 10
- exits: `x_c_east_gate` → `V_ST_DOWN`, clip `T_C_TO_ST`, area [0.40,0.30,0.64,0.70], `when` hour ≥ 01:00,
  `actions` `[{ "do": "set", "flag": "floor", "value": 3 }]`
- variants: 1 `ST_C_EAST_LIT` · 2 `VAR_C_EAST_GATEOPEN` (hour ≥ 01:00) still var_c_east_gateopen.webp ·
  3 `VAR_C_EAST_PRINTS` (hour ≥ 03:00, or `prints_forming`, or `prints_early` and hour ≥ 01:00) still
  var_c_east_prints.webp, `fade` 8 · 4 `ST_C_EAST_LOOPBLACK` (`loop3f_turned`, hour = 00:00, not `loop3f_broken`)
  dark `{ "mode": "shader", "level": 0.97, "glow": 0 }`, addLayers `[{ "id": "x1", "pattern": "dead" }]`
- preload: `["S_TURN","GS_FLARE_STINGER","D01","D01_PASS"]`

#### V_C_WEST (WORLD M07; the loop corridor)
- `yaw` 270 · still v_c_west.webp · depth v_c_west.png · dark DK
- turns: left `V_C_DOOR`, back `V_C_EAST`
- layers: `x2` light rect [0.46,0.15,0.54,0.20] color #3cff8c glow 0.35; `x3` light rect [0.49,0.39,0.51,0.41]
  color #3cff8c glow 0.3; `beam1999` light ellipse rect [0.40,0.40,0.60,0.80] color #fff2d8 glow 0.3 when `glimpse_1999`
- text: `t_board_1999` quad [[0.80,0.36],[0.90,0.36],[0.90,0.53],[0.80,0.53]] text
  "一九九九年一月\n量化考核表\n三〇二：扣2分\n事由：夜不归宿1人" hand print color rgba(29,27,24,0.8) `when`
  `loop3f_lap` = 1, hour = 00:00, not `loop3f_broken` · `t_door_notice` quad [[0.005,0.30],[0.065,0.31],[0.065,0.56],
  [0.005,0.57]] text "通报\n批评" hand print bg #efe7d2 `when` `loop3f_lap` ≥ 2, hour = 00:00, not `loop3f_broken`
- hotspots: `h_c_west_board` [0.76,0.14,0.86,0.72] closeup C_BOARD
- exits:

| id | target | clip | area | when | actions |
|---|---|---|---|---|---|
| x_c_west_walk | V_WR_TAPS | T_C_WALK_W | [0.30,0.55,0.70,0.85] | hour = 23:00, or hour ≥ 01:00, or `loop3f_broken`, or `loop3f_straight` | `[{ "do": "if", "when": { "all": [{ "flag": "loop3f_straight" }, { "not": { "flag": "loop3f_broken" } }] }, "then": [{ "do": "set", "flag": "loop3f_broken", "value": true }] }]` |
| x_c_west_lap | V_C_WEST (self) | T_C_WALK_W_LAP | same | hour = 00:00, not `loop3f_broken`, not `loop3f_straight` | `[{ "do": "set", "flag": "loop3f_turned", "value": false }, { "do": "if", "when": { "flag": "loop3f_lap", "lt": 3 }, "then": [{ "do": "inc", "flag": "loop3f_lap" }], "else": [{ "do": "set", "flag": "loop3f_lap", "value": 1 }, { "do": "inc", "flag": "loop3f_cycle" }] }]`, `minutes` 1 |

- variants:
  1 `ST_C_WEST_LIT`
  2 `ST_C_WEST_LAP2` (`loop3f_lap` = 2, hour = 00:00, not broken) addLayers `[{ "id": "x2", "pattern": "flicker", "rate": 7 }]`
  3 `VAR_C_WEST_1999` (`loop3f_lap` = 3, hour = 00:00, not broken) still var_c_west_1999.webp, addLayers
    `[{ "id": "x2", "pattern": "dead" }]`, addExits `[{ "id": "x_c_west_turnback", "to": "V_C_EAST", "area": [0, 0.86, 1, 1], "clip": "S_TURN", "minutes": 0, "actions": [{ "do": "set", "flag": "loop3f_broken", "value": true }, { "do": "set", "flag": "js1_armed", "value": true }] }]`, addPreload `["S_TURN","GS_FLARE_STINGER","D01","D01_PASS"]`
  4 `ST_C_WEST_GLIMPSE` (`glimpse_1999`) still var_c_west_1999.webp, `fade: 0`
- preload: `["T_C_WALK_W_LAP","S_FIGURE_FAR","FS_1999_SLIPPERS","FS_LEATHER_SHOES","AMB_TAPE_HISS"]`

#### V_C_DOOR (WORLD M08; 302's door from the corridor)
- `yaw` 180 · still v_c_door.webp · depth v_c_door.png · dark DK
- turns: left `V_C_EAST`, right `V_C_WEST`
- layers: `pool` light rect [0.30,0.00,0.70,0.12] color #e8f0ff strength 0.3 when `lights_out`
- text: `t_plate` quad on [0.47,0.14,0.54,0.17] "三〇二" print size 0.8 · `t_pennant` quad on [0.555,0.34,0.635,0.46]
  "流动红旗" print color #f0d58a size 0.5 · `t_notice` quad on [0.54,0.32,0.65,0.50] text
  "关于高三（2）班□□同学夜不归宿的通报批评" print size 0.25 bg #efe7d2 `when` `loop3f_lap` ≥ 2, hour = 00:00, not broken
- hotspots: `h_c_door_card` [0.44,0.44,0.57,0.57] closeup C_DOORCARD · `h_c_door_notice` [0.54,0.32,0.65,0.50] doc
  D_NOTICE_1999 when `loop3f_lap` ≥ 2, hour = 00:00, not broken
- exits: `x_c_door_in` → `V_302_WINDOW`, clip `T_DOOR_IN`, area [0.37,0.12,0.64,0.85]
- variants: 1 `ST_C_DOOR_LIT`

#### Close-ups in c3

| View | yaw | still / depth | back | content |
|---|---|---|---|---|
| C_DOORCARD | 180 | c_doorcard.webp / c_doorcard.png | V_C_DOOR | crop rect [0.33,0.135,0.75,0.555]. Text on the card sleeve (crop coords x 0.333–0.500, y 0.798–0.964; §13 formula): `t_card_head` "三〇二", `t_card_1` "一　李佳怡", `t_card_2` "二　王小雨", `t_card_3` "三　孙婷", `t_card_4` "四　周宁", `t_card_5` "五　马晓蕾" (print, rgba(29,27,24,0.85)); `t_plate2` "三〇二" on the plate (crop x 0.333–0.5, y 0.012–0.083); `t_pennant2` "流动红旗" (crop x 0.50–0.76, y 0.44–0.87) and `t_notice2` (lap ≥ 2 as on V_C_DOOR). Variants: `ST_DOORCARD_LIT`; `ST_DOORCARD_E1` (erasure ≥ 1) upserts `t_card_4` color rgba(29,27,24,0.3); `ST_DOORCARD_E2` (erasure ≥ 2) upserts `t_card_4` text "四　□□" color rgba(29,27,24,0.5). Hotspot `h_doorcard_read` [0.30,0.75,0.55,0.98] · R 10 all hours (subtitle of the card) |
| C_BOARD | 0 | c_board.webp / c_board.png | V_C_WEST | crop [0.63,0.19,0.99,0.55]; the two A4 sheets at crop x 0.50–0.72, y 0.47–0.94 (left half = 守则 photocopy, right half = timetable). Text: `t_board_rules` "宿舍守则" and `t_board_time` "补课作息时间表" (print, small); `t_board_1999` (lap 1 variant, as V_C_WEST). Hotspots: `h_board_rules` [0.48,0.45,0.61,0.95] doc D_BOARD_RULES · `h_board_time` [0.61,0.45,0.74,0.95] doc D_TIMETABLE · `h_board_1999` [0.48,0.45,0.74,0.95] doc D_BOARD_1999 when lap 1 (variant `ST_BOARD_1999` hides the first two). `ST_BOARD_LIT` first. |

### 3.4 Location `wash` (`wash.json`)

`name` 水房 · `floor` 3 · `space` washroom · `surface` wet · `signal` 1 · `speakers` `[{az 90, el 40, dist 4}]`

Ambience: AMB_WASH_DRIP gain 0.7 when not `drip_off` (gain 0.3 when hour ≥ 04:44) · AMB_WC_CISTERN {180,0,4} gain 0.5
occ 0.6 · AMB_TUBE_HUM {0,70,2} gain 0.3 · AMB_WIND_STRONG {270,0,4} occ 0.7 hour = 23:00 · AMB_WIND_WEAK {270,0,4}
occ 0.7 hour = 00:00 · OB_TAP_RUN {0,0,2} gain 0.7 when `tap_running`.
Pools: `drip` OS_DRIP_SINGLE 4–12 az [350,10] dist [2,2] not `drip_off` · `hammer` OS_WATER_HAMMER 60–150 az [350,10]
el [30,30] dist [3,3].

| View | yaw | still / depth | turns | loop | layers |
|---|---|---|---|---|---|
| V_WR_TAPS (M09) | 0 | v_wr_taps / v_wr_taps.png | left V_WR_MIRROR, right V_WR_OUT | base `L_WR_DRIP` region [0.205,0.5499,0.435,0.858] | `tube` light rect [0.27,0.00,0.38,0.15] pattern flicker rate 3 strength 0.8; `window` light rect [0.54,0.13,0.74,0.52] color #8fa6c8 strength 0.3 |
| V_WR_MIRROR (M10) | 290 | v_wr_mirror / v_wr_mirror.png | left V_WR_OUT, right V_WR_TAPS | — | `x3r` light rect [0.54,0.34,0.57,0.37] color #3cff8c glow 0.3; `tube` light rect [0.31,0.00,0.43,0.07] flicker rate 3 |
| V_WR_OUT | 90 | v_wr_out / v_wr_out.png | left V_WR_TAPS, back V_WR_MIRROR | — | `x3` light rect [0.46,0.06,0.55,0.11] green glow 0.35; `x1` light rect [0.49,0.39,0.51,0.41] green glow 0.3 |
| V_WC_STALLS (M11) | 180 | v_wc_stalls / v_wc_stalls.png | none | — | `stallglow` light rect [0.36,0.80,0.47,0.84] color #bcd4ff strength 0.8 when `xy_in_stall`; `window` light rect [0.50,0.23,0.65,0.52] strength 0.25 |
| C_CUPLEDGE | 0 | c_cupledge / c_cupledge.png (back V_WR_TAPS) | — | — | — |

All dark DK (the trough tube stays on: level 0.85). First variant `ST_<VIEW>_LIT` on each.

- V_WR_TAPS hotspots: `h_wr_cups` [0.135,0.42,0.45,0.60] closeup C_CUPLEDGE when hour = 23:00 · `h_wr_cups_note`
  same area when hour ≥ 00:00 · R 20 (hour ≥ 00:00: the sixth cup with a red 6; after `cup_gone`: a wet ring) ·
  `h_wr_tap` [0.17,0.63,0.24,0.75] · R 10 all hours (turn on / off; `tap_running`)
- V_WR_TAPS exits: `x_wr_wc` → `V_WC_STALLS`, style walk, area [0.78,0.20,0.86,0.85] (§13), `minutes` 1
- V_WR_TAPS variants: 1 LIT · 2 `VAR_WR_TAPS_CUP6` (hour ≥ 00:00) still var_wr_taps_cup6.webp · 3
  `VAR_WR_TAPS_CUPGONE` (`cup_gone`) still var_wr_taps_cupgone.webp · 4 `ST_WR_TAPRUN` (`tap_running`) loop
  `{ "clip": "L_WR_TAPRUN_LOOP", "region": [0.205,0.5499,0.435,0.858] }`
- V_WR_MIRROR: text `t_fog` quad [[0.36,0.18],[0.50,0.18],[0.50,0.30],[0.36,0.30]] text "楼下" effect `fog`
  `reveal` 2.5 when `fog_write` · hotspot `h_wr_mirror` [0.24,0.04,0.86,0.70] · R 20 (look; the test itself is a
  dwell trigger) · variants 1 LIT · 2 `VAR_WR_MIRROR_TWO` (`mirror_two`) still var_wr_mirror_two.webp `fade` 2 ·
  preload `["GS_TALLY_DOUBLE","GS_GLASS_FINGER","S_WR_SHAPE","OB_ENAMEL_CUP"]`
- V_WR_OUT exits: `x_wr_out_walk` → `V_C_DOOR`, clip `T_C_WALK_E`, area [0.30,0.56,0.70,0.85]
- V_WC_STALLS: hotspot `h_wc_stall2` [0.36,0.33,0.47,0.82] · R 10 all hours (listen) · exits `x_wc_back` →
  `V_WR_TAPS`, style walk, area [0.88,0.10,1.00,0.95], `minutes` 1 · variants 1 LIT · 2 `VAR_WC_STALL_SHUT`
  (`xy_in_stall`) still var_wc_stall_shut.webp · preload `["R12"]`
- C_CUPLEDGE: hotspot `h_cupledge_count` [0.05,0.20,0.95,0.80] · R 10 (five cups) · variant `ST_CUPLEDGE_LIT`

### 3.5 Location `st` (`st.json`) — the stairwell, one view set for floors 2–6

`name` 楼梯间 · `floor` 3 · `space` stairwell · `surface` stairs · `signal` 1 · `speakers` `[{az 0, el 30, dist 4}]`

**How floors work (CONTENT_GUIDE §20.12).** The flag `floor` (2–6) says which floor `V_ST_DOWN`, `V_ST_UP` and
`V_ST_GATE` show. Every exit **into** `st` sets `floor`; moving between floors is a **self-exit** whose `actions` change
`floor` (exit actions apply to the arrival). Floor numbers, gate states, per-floor exits, per-floor signal and sounds
are variants keyed on `floor`. 1F is not in `st`: its stair views are `V_HALL_ST_UP` / `V_HALL_ST_DOWN` in `hall`,
because their turns differ. B1 is `b1`.

Ambience: AMB_STAIR_DRAFT gain 0.7 · AMB_RADIO_COUNTY {0,−80,15} gain 0.4 occ 0.85 when hour = 01:00, minute < 161,
`beacon_loud` · beacon pool for 03:00 (`beacon4f`, el [40,60]) and for 04:44: `beacon44` GS_KNOCK_XU_WOOD 25–35 az
[0,360] el [−70,−50] dist [10,12] occ 0.7 when hour = 04:44, `beacon_loud`, not `name_written`.
Pools: `creak` OS_SETTLE_CREAK 60–180 az [0,360] dist [3,12] hour ≥ 01:00 · `riser` OS_PIPE_KNOCK 35–45 az [350,10]
dist [1,1] not `pipes_off` · `chainstir` DR_CHAIN_RATTLE 120–300 az [0,360] el [−60,60] dist [6,6] occ 0.5.

#### V_ST_DOWN (WORLD M14)
- `yaw` 0 · still v_st_down.webp · depth v_st_down.png · dark DK (`glow` 0.6)
- turns: back `V_ST_UP`, left `V_ST_GATE`
- layers: `arrow` light rect [0.33,0.66,0.35,0.70] color #3cff8c glow 0.4; `window` light rect [0.48,0.34,0.56,0.58]
  color #9fb4d6 strength 0.4; `pulse` light rect [0,0,1,1] pattern pulse rate 0.6 strength 0.4 when `js3_pulse`
- text: `t_floornum` quad [[0.03,0.10],[0.16,0.10],[0.16,0.38],[0.03,0.38]] hand print color rgba(40,60,120,0.85)
  size 0.6, text per floor variant ("2"…"6")
- exits (all share area [0.20,0.62,0.66,0.85]; exactly one is active at a time):

| id | target | clip | when | actions |
|---|---|---|---|---|
| x_st_down | V_ST_DOWN | T_ST_DOWN | `floor` ≥ 3, not (hour = 01:00, `floor` = 3, not `first_descent_done`), hour < 04:44 | `[{ "do": "inc", "flag": "floor", "by": -1 }]` |
| x_st_down_1f | V_HALL_ST_DOWN | T_ST_DOWN | `floor` = 2, hour < 04:44 | `[{ "do": "set", "flag": "floor", "value": 1 }]` |
| x_st_down_first | V_ST_DOWN | T_ST_DOWN_FAST | hour = 01:00, `floor` = 3, not `first_descent_done` | `[{ "do": "set", "flag": "first_descent_done", "value": true }, { "do": "set", "flag": "descent", "value": "first" }]` |
| x_st_down_late | V_ST_DOWN | T_ST_DOWN_FAST | hour ≥ 04:44, `floor` ≥ 2 | `[{ "do": "set", "flag": "descent", "value": "late" }]` |

- variants: 1 `ST_ST_DOWN_F2` … 5 `ST_ST_DOWN_F6` (`floor` = n) each upserts `t_floornum` text "n"; F2 and F3 also set
  `signal` 2 (the half-landing window) · 6 `VAR_ST_DOWN_PRINTS` (`floor` ≤ 3 and (hour ≥ 03:00 or `prints_forming` or
  (`prints_early` and hour ≥ 01:00))) still var_st_down_prints.webp `fade` 8
- preload: `["T_ST_DOWN_FAST","GS_KNOCK_XU_GLASS","DR_GLASS_DOOR_RATTLE"]`

#### V_ST_UP (WORLD M13)
- `yaw` 180 · still v_st_up.webp · depth v_st_up.png · dark DK (`glow` 0.6)
- turns: back `V_ST_DOWN`, right `V_ST_GATE`
- layers: `arrow` light rect [0.38,0.49,0.39,0.52] green glow 0.4; `window` light rect [0.47,0.26,0.56,0.49] color
  #9fb4d6 strength 0.4; `pulse` as V_ST_DOWN
- text: `t_floornum` quad [[0.04,0.10],[0.16,0.10],[0.16,0.45],[0.04,0.45]] per floor
- exits: `x_st_up` → `V_ST_UP` clip `T_ST_UP` area [0.25,0.57,0.64,0.85] when `floor` ≤ 3, actions inc `floor` +1 ·
  `x_st_up_fast` → `V_ST_UP` clip `T_ST_UP_FAST` same area when `floor` = 4 or `floor` = 5, actions inc +1 ·
  `x_st_roof` → `V_ROOF` style walk area [0.46,0.27,0.59,0.57] `minutes` 1 when `floor` = 6 and hour ≥ 03:00, actions
  `[{ "do": "sound", "sound": "DR_STEEL_DOOR", "at": { "az": 180, "dist": 2 } }]`, `locked` (floor 6 before 03:00)
  `[{ "do": "sound", "sound": "DR_PADLOCK", "at": { "az": 180, "dist": 2 } }]` — make it exist only on floor 6: put
  `x_st_roof` in variants F6 (not in the base)
- variants: `ST_ST_UP_F2` … `ST_ST_UP_F5` (text) · `VAR_ST_UP_6F` (`floor` = 6) still var_st_up_6f.webp depth
  var_st_up_6f.png, upsert text "6", `addExits [x_st_roof]` (with its `when`/`locked`) · `VAR_ST_UP_6F_OPEN` (`floor`
  = 6, hour ≥ 03:00) still var_st_up_6f_open.webp

#### V_ST_GATE (the floor gate)
- `yaw` 270 · still v_st_gate.webp · depth v_st_gate.png · dark DK
- turns: right `V_ST_DOWN`, left `V_ST_UP`
- layers: `x1` light rect [0.48,0.19,0.54,0.22] green glow 0.35; `dust` dust when `floor` = 4
- text: `t_floornum` quad [[0.75,0.28],[0.81,0.28],[0.81,0.46],[0.75,0.46]] per floor · `t_weifang` quad on
  [0.39,0.41,0.47,0.50] "危房" print color #a3201c, when `floor` = 4 · `t_seal` quad on [0.52,0.30,0.60,0.36] "封"
  print color #8a1d1a, when `floor` = 4 and not `gate_4f_open`
- hotspots: `h_st_gate` [0.48,0.50,0.56,0.66] `when` (`floor` = 2 or 5 or 6) or (`floor` = 4, `key_4f` = board, not
  `gate_4f_open`) — it must never cover an active gate exit (hotspots beat exits) · R 30 all hours (rattle) ·
  `h_st_gate4f_dust` [0.28,0.80,0.80,0.86] `needsLight` true, when `floor` = 4 and hour ≥ 01:00 and not `gate_4f_open` ·
  R 30 (Notes N_DUST_PRINTS)
- exits (all area [0.40,0.27,0.65,0.75]):

| id | target | clip | when | actions |
|---|---|---|---|---|
| x_st_gate_c3 | V_C_WEST | T_ST_TO_C | `floor` = 3, hour ≥ 01:00 | — |
| x_st_gate_4f_unlock | V_4F_WEST | T_GATE_4F | `floor` = 4, `key_4f` = taken, not `gate_4f_open` | `[{ "do": "sound", "sound": "DR_KEY_LOCK", "at": { "az": 270, "dist": 1 } }, { "do": "sound", "sound": "DR_PADLOCK", "at": { "az": 270, "dist": 1 } }, { "do": "sound", "sound": "DR_CHAIN_RATTLE", "at": { "az": 270, "dist": 1 } }, { "do": "set", "flag": "gate_4f_open", "value": true }]` |
| x_st_gate_4f | V_4F_WEST | style walk (no clip since polish round 1) | `floor` = 4, `gate_4f_open` | `[{ "do": "sound", "sound": "DR_GATE_IRON", "at": { "az": 270, "dist": 1.5 } }]`, `minutes` 2 |

- variants: `ST_ST_GATE_F2` … `F6` (text; F3 has none of the 4F items) · `VAR_ST_GATE_OPEN` (`floor` = 3, hour ≥ 01:00)
  still var_st_gate_open.webp · `VAR_ST_GATE_4F` (`floor` = 4) still var_st_gate_4f.webp, `lightOnly
  [{ "image": "assets/img/lt_st_gate_4f_prints.webp", "when": { "all": [{ "hour": { "gte": "01:00" } }, { "not": { "flag": "gate_4f_open" } }] } }]`
  · `VAR_ST_GATE_4F_OPEN` (`floor` = 4, `gate_4f_open`) still var_st_gate_4f_open.webp
- preload: `["T_GATE_4F","DR_KEY_LOCK","DR_PADLOCK"]`

### 3.6 Location `hall` (`hall.json`) — 1F hall including the stair foot

`name` 门厅 · `floor` 1 · `space` stairwell · `surface` tile · `signal` 0 · `speakers` `[{az 0, el 40, dist 5}]`

Ambience: AMB_HALL_DOORGAP gain 0.7 (gain 0.3 when `true_silence`) · AMB_RADIO_COUNTY {270,0,5} gain 0.5 occ 0.6 when
hour = 01:00, minute < 161 · EL_CRT_HUM {270,0,6} gain 0.3 occ 0.7 when hour ≥ 01:00, not `true_silence` · BR_SNORE_OLD
{270,0,8} gain 0.4 occ 0.85 when hour = 02:00 or hour = 03:00 · EL_HEATER {270,0,7} gain 0.3 occ 0.8 when hour = 03:00 ·
AMB_DAWN_OUT {180,0,6} occ 0.5 when `dawn` (the returning wind is a cue on SC_FRONTDOOR, §9.2b).
Pools: `creak` OS_SETTLE_CREAK 60–180 az [0,360] dist [6,15] · `static` EL_RADIO_STATIC 40–90 az [260,280] dist [5,5]
occ 0.6 when (hour = 01:00, minute < 161) or (hour = 04:44, not `true_silence`) · `cough` BR_COUGH_OLD 90–240 az
[260,280] dist [8,8] occ 0.8 when hour ≥ 02:00, hour < 05:30, not `true_silence` · `pipes` OS_PIPE_KNOCK 35–45 az
[260,280] el [−20,−20] dist [6,6] not `pipes_off` · `beacon44` GS_KNOCK_XU_WOOD 20–30 az [260,280] el [−20,−20] dist
[6,6] occ 0.6 when hour = 04:44, not `writing`, not `name_written` (the drawer knock heard through the window).

#### V_HALL_DOORS (WORLD M15)
- `yaw` 180 · still v_hall_doors.webp · depth v_hall_doors.png · dark `{ shader, level 0.88, glow 0.5 }`
- turns: left `V_HALL_ST_DOWN`, right `V_HALL_WINDOW`, back `V_HALL_ST_UP`
- layers: `porch` light ellipse [0.53,0.21,0.57,0.27] color #ffcf7a glow 0.8; `porchpool` light rect
  [0.40,0.45,0.66,0.70] color #ffcf7a strength 0.35; `officespill` light rect [0.91,0.00,1.00,0.60] color #ffd9a0
  strength 0.3 when (hour = 01:00, minute < 161) or hour = 04:44; `frost` frost rect [0.28,0.12,0.74,0.84] from all
  strength 0.4; `snow` snow rect [0.33,0.20,0.70,0.72] wind 0
- hotspots: `h_hall_glass` [0.30,0.15,0.72,0.80] closeup C_GLASS · `h_hall_padlock` [0.46,0.42,0.56,0.63] · R 30 when
  not `end1_door` (locked chain; trigger `h01_padlock`); R 80 when `end1_door` (`end_padlock`: draw the chain) ·
  `h_hall_thermos` [0.55,0.47,0.62,0.58] · R 30 all hours
- variants: `ST_HALL_DOORS_F02` (hour ≥ 02:00) addLayers frost strength 0.6 · `ST_HALL_DOORS_F03` (hour ≥ 03:00)
  frost 0.75 · `ST_HALL_DOORS_DAWNGRADE` (`end1_door`, not `chain_off`) dark `{ shader, level 0.35, glow 0.3 }` ·
  `VAR_HALL_DOORS_DAWN` (`chain_off`, not `doors_open`) still var_hall_doors_dawn.webp dark LIT · `VAR_HALL_DOORS_OPEN`
  (`doors_open`) still var_hall_doors_open.webp depth var_hall_doors_open.png dark LIT, addLayers snow wind 0.6
- preload: `["GS_CHAIN_DRAW","SC_FRONTDOOR","OUT_WIND_RETURN","V20","GS_KNOCK_XU_GLASS"]`

#### V_HALL_WINDOW (WORLD M16)
- `yaw` 270 · still v_hall_window.webp · depth v_hall_window.png · dark `{ shader, level 0.88, glow 0.5 }`
- turns: left `V_HALL_DOORS`, right `V_HALL_ST_UP`, back `V_HALL_ST_DOWN`
- layers: `window` light rect [0.24,0.28,0.45,0.60] color #ffd9a0 strength 0.6 when (hour = 01:00, minute < 161) or
  hour = 04:44; `crt` light rect [0.24,0.28,0.45,0.60] color #9fc4ff strength 0.3 when hour = 02:00 or hour = 03:00
- hotspots: `h_hall_rules` [0.135,0.23,0.20,0.51] closeup C_RULES_HALL · `h_hall_leaders` [0.60,0.32,0.73,0.52]
  closeup C_LEADERS · `h_hall_slip` [0.36,0.38,0.43,0.47] closeup C_SLIP · `h_hall_window` [0.24,0.28,0.45,0.60] · R 30
  hour < 04:44, R 60 hour = 04:44 (the empty chair, the red light)
- exits: `x_hall_office` → `V_OFF_BACK` clip `T_HALL_OFFICE` area [0.45,0.32,0.56,0.79] when hour ≥ 01:00 and not
  (hour = 01:00 and `han_in_office`), `locked` `[{ "do": "sound", "sound": "DR_HANDLE_TURN", "at": { "az": 270, "dist": 2 } }, { "do": "sound", "sound": "BR_COUGH_OLD", "at": { "az": 270, "dist": 4 }, "occlusion": 0.8 }, { "do": "subtitle", "text": "门从里面锁上了。", "dur": 2.5 }]`
  · `x_hall_laundry` → `V_LAUNDRY` style walk area [0.74,0.35,0.80,0.71] `minutes` 1
- variants: `VAR_HALL_WINDOW_KEYS` (`end1_keys`) still var_hall_window_keys.webp dark LIT · `ST_HALL_WIN_DAWN` (`dawn`)
  dark LIT (listed first)

#### V_HALL_ST_UP (stair foot facing up; = WORLD `V_ST_UP@1F`)
- `yaw` 0 · still **v_st_up.webp** (reuse) · depth v_st_up.png · dark DK
- turns: left `V_HALL_WINDOW`, right `V_HALL_ST_DOWN`, back `V_HALL_DOORS`
- text: `t_banner` quad [[0.02,0.01],[0.98,0.01],[0.98,0.10],[0.02,0.10]] text "冲刺高考　决胜六月" hand print color
  #f3e6c4 bg #a3201c · `t_floornum1` quad [[0.04,0.20],[0.16,0.20],[0.16,0.45],[0.04,0.45]] "1"
- exits: `x_hall_st_up` → `V_ST_UP` clip `T_ST_UP` area [0.25,0.57,0.64,0.85], actions set `floor` 2
- variants: `ST_HALL_ST_UP_1999` (`cctv_1999`) upserts `t_banner` text "热烈欢迎省教委评估验收组莅临我校" · `ST_HALL_ST_UP_DAWN` (`dawn`) dark LIT

#### V_HALL_ST_DOWN (the basement flight; = WORLD `V_ST_DOWN@1F`)
- `yaw` 90 · still var_st_down_1f.webp · depth var_st_down_1f.png · dark DK
- turns: left `V_HALL_ST_UP`, right `V_HALL_DOORS`, back `V_HALL_WINDOW`
- text: `t_floornum1d` quad [[0.03,0.10],[0.16,0.10],[0.16,0.38],[0.03,0.38]] "1"
- exits: `x_hall_b1` → `V_B1_BUNKS` clip `T_B1_DESCENT` area [0.20,0.62,0.66,0.85] (§13)

#### Close-ups in the hall

| View | yaw | still / depth | back | content |
|---|---|---|---|---|
| C_GLASS | 180 | c_glass / c_glass.png | V_HALL_DOORS | dark `{ shader, level 0.85, glow 0.5 }`; layers `porch` light [0.61,0.01,0.67,0.11] warm glow 0.8, `frost` frost (full) strength 0.5. Hotspot `h_glass_look` [0.15,0.10,0.86,0.80] · R 40 hour = 02:00 (nothing extra), R 30 other hours (subtitle). Variant `C_GLASS_PALMS` (`palms_bloom` or `palms_melt`) still c_glass_palms.webp `fade` 6. preload `["assets/img/c_glass_palms.webp","GS_PALM_SLAM","X03","X04","X05","X06","GS_KNOCK_XU_GLASS","DR_CHAIN_RATTLE"]` |
| C_RULES_HALL | 270 | c_rules_hall / c_rules_hall.png | V_HALL_WINDOW | crop [0.0,0.225,0.29,0.515]; the sheet at crop x 0.31–0.55, y 0.29–0.71. Text `t_rh_title` "七号宿舍楼学生宿舍守则" (print, size 0.5), `t_rh_footer` "安全无小事　七号楼建楼以来未发生一起安全责任事故" print color #b0302a near the bottom of the sheet; variant `ST_RULES_HALL_STRUCK` (`end1_coda`) adds `t_rh_strike` "———————————————" hand han color #27408b over the footer. Hotspot `h_rules_hall_sheet` [0.28,0.25,0.58,0.75] doc D_RULES_HALL |
| C_LEADERS | 270 | c_leaders / c_leaders.png | V_HALL_WINDOW | crop [0.52,0.28,0.81,0.57]; board at crop x 0.28–0.72, y 0.14–0.83. Text: `t_ld_head` "历任校领导" and 4 plate lines `t_ld_1`…`t_ld_4` (print, color #e8d6a0) incl. "校长　杜建国　二〇〇三—二〇一四". Hotspot `h_leaders_board` [0.26,0.12,0.74,0.85] doc D_LEADERS |
| C_SLIP | 270 | c_slip / c_slip.png | V_HALL_WINDOW | crop [0.25,0.285,0.54,0.575]; slip at crop x 0.41–0.59, y 0.40–0.60. Text `t_slip` "夜里要热水，\n下楼敲窗。\n——韩" hand han color #27408b. Hotspot `h_slip_read` [0.38,0.36,0.62,0.64] doc D_SLIP |

### 3.7 Location `office` (`office.json`)

`name` 值班室 · `floor` 1 · `space` office · `surface` tile · `signal` 0 · `speakers` `[{az 90, el 40, dist 1.5}]`

Ambience: AMB_OFFICE gain 0.7 (0.25 when `true_silence`) · AMB_RADIO_COUNTY {90,0,1} gain 0.6 when hour = 01:00, minute
< 161 · EL_RADIO_STATIC {90,0,1} gain 0.3 when hour = 02:00 or hour = 03:00 · AMB_RADIO_COUNTY {270,0,3} gain 0.4 occ 0.3
when hour = 04:44, not `true_silence` (behind the curtain) · EL_HEATER {270,0,2} gain 0.5 not `true_silence` · EL_CRT_HUM
{90,0,1.2} gain 0.4 not `true_silence` · BR_SNORE_OLD {270,0,3} gain 0.6 occ 0.3 when hour = 02:00 or hour = 03:00.
Pools: `tick` OS_RADIATOR_TICK 15–40 az [350,10] dist [1.5,1.5] · `cot` MV_BED_CREAK 60–180 az [265,275] dist [3,3] occ
0.3 when hour ≥ 02:00, not `true_silence` · `cough` BR_COUGH_OLD 40–90 az [265,275] dist [3,3] occ 0.3 when hour = 04:44,
not `true_silence` · `drawer` GS_KNOCK_XU_WOOD 20–20 az [85,95] el [−30,−30] dist [0.8,0.8] when hour = 04:44, not
`writing`, not `name_written` · `drawerloud` same with gain 1.6 when also `beacon_loud`.

#### V_OFF_BACK (arrival of T_HALL_OFFICE)
- `yaw` 270 · still v_off_back.webp · depth v_off_back.png · dark `{ shader, level 0.6, glow 0.5 }` (lamp on)
- turns: back `V_OFF_DESK`
- layers: `heater` light rect [0.09,0.69,0.22,0.92] color #ff7a2a glow 0.6 pattern pulse rate 0.3; `curtainlamp` light
  rect [0.11,0.13,0.33,0.82] color #ffcf8a strength 0.4 when hour = 04:44, not `true_silence`
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_off_keyboard | [0.38,0.22,0.58,0.41] | closeup C_KEYBOARD | hour ≥ 02:00, `key_4f` = board | the key board (key on its hook) | — |
| h_off_keyboard_empty | [0.38,0.22,0.58,0.41] | — | hour = 01:00 or `key_4f` = taken | empty 四楼 hook, tag worn shiny | 30, all hours |
| h_off_key4f | [0.52,0.31,0.57,0.40] | — | hour ≥ 02:00, `key_4f` = board | take the 四楼 key | 40, hour ≥ 02:00 |
| h_off_curtain | [0.135,0.13,0.33,0.82] | — | — | the back-room curtain (never opens) | 30 hour < 04:44; 60 hour = 04:44 |
| h_off_coat | [0.74,0.14,0.86,0.71] | — | — | 军大衣 | 30 |
| h_off_heater | [0.135,0.69,0.22,0.86] | — | — | 小太阳 | 30 |

- exits: `x_off_out` → `V_HALL_WINDOW` style walk with `DR_DORM_OPEN` area [0.925,0.05,1.00,0.86] (polish round 1: no reversed clip; the area keeps clear of the coat) (§13)
- variants: `ST_OFF_BACK_DARK` (hour = 02:00 or 03:00) dark `{ shader, level 0.93, glow 0.5 }` · `VAR_OFF_BACK_NOKEY`
  (hour = 01:00 or `key_4f` = taken) still var_off_back_nokey.webp · `ST_OFF_BACK_0444` (hour = 04:44) dark
  `{ shader, level 0.85, glow 0.5 }`
- preload: `["V13","DR_KEYS_JINGLE","DR_CURTAIN_RINGS","V15"]`

#### V_OFF_DESK (WORLD M17)
- `yaw` 90 · still v_off_desk.webp · depth v_off_desk.png · dark `{ shader, level 0.6, glow 0.5 }`
- turns: back `V_OFF_BACK`
- layers: `lamp` light rect [0.28,0.25,0.39,0.56] color #ffd9a0 strength 0.6 when hour = 01:00 or hour = 04:44; `crt`
  light rect [0.79,0.41,0.95,0.59] color #9fc4ff glow 0.5 pattern flicker rate 1 strength 0.6; `mic` light ellipse
  [0.70,0.53,0.73,0.57] color #ff2a1a glow 1.2 when hour = 04:44, not `name_written`; `steam` steam rect
  [0.72,0.48,0.79,0.58] strength 0.5 when hour = 01:00 or (hour = 04:44, not `true_silence`)
- hotspots:

| id | area | nav | when | purpose | R |
|---|---|---|---|---|---|
| h_off_book | [0.33,0.61,0.67,0.75] | closeup C_BOOK | — | tonight's 点名册 | — |
| h_off_log | [0.54,0.51,0.67,0.60] | doc D_DUTYLOG | — | the duty log | — |
| h_off_phone | [0.17,0.51,0.30,0.64] | — | — | pick up (01:10, 03:33) / look | 30 hour = 01:00; 50 hour = 03:00; 30 all other hours (look) |
| h_off_radio | [0.135,0.30,0.19,0.70] | — | — | the county radio | 30 |
| h_off_tea | [0.71,0.58,0.80,0.70] | — | — | warm tea (01:00), cold later | 30 |
| h_off_tally | [0.48,0.54,0.53,0.61] | — | — | press the tally counter (咔哒) | 30 |
| h_off_mic | [0.65,0.34,0.76,0.59] | — | — | the PA mic (04:44: red light) | 30 hour < 04:44; 60 hour = 04:44 |
| h_off_drawer | [0.33,0.80,0.71,0.86] | — | — | the desk drawer (04:44 knocks) | 30 hour < 04:44; 60 hour = 04:44 |

- exits: `x_off_cctv` → `C_CCTV` style fade area [0.77,0.38,0.86,0.63] `minutes` 0
- variants: `ST_OFF_DESK_DARK` (hour = 02:00 or 03:00) dark `{ shader, level 0.92, glow 0.5 }` · `ST_OFF_DESK_0444` (hour = 04:44) dark `{ shader, level 0.85, glow 0.5 }`
- preload: `["P01","Y04","EL_PHONE_BELL_OLD","EL_PHONE_PICKUP","EL_DIAL_TONE","GS_INK_FADE","OB_PEN_WRITE","V15"]`

#### C_BOOK (close-up; `yaw` 90; still c_book.webp; depth c_book.png; back V_OFF_DESK; dark `{ shader, level 0.75, glow 0.5 }`)
Text (left page ruled area [0.12,0.29,0.49,0.80]; right page [0.53,0.29,0.92,0.81]; header band y 0.29–0.33):
`t_book_date` "二〇一九年一月二十日　星期日" (han, blue #27408b) · `t_book_room` "三〇二" · rows `t_book_r1` "一　李佳怡"
… `t_book_r5` "五　马晓蕾" · `t_book_r6` "六　（空）" (all han blue; one row ≈ 0.08 high from y 0.36) · right page
`t_book_due` "应到　五" and `t_book_act` "实到　五" (han blue; pre-written) · `t_book_card` (when `record_held`) quad
[[0.70,0.62],[0.92,0.62],[0.92,0.80],[0.70,0.80]] text "学籍卡\n许静　960417\n本人签名：许静" print bg #d9c9a3.
Variant `ST_BOOK_WRITTEN` (`name_written`) upserts `t_book_r6` "六　许静　960417" hand zn color #3a3a3a `reveal` 2,
adds `t_book_due_fix` "五→六" hand zn `reveal` 1.2 next to 应到, adds `t_book_signed` "修改人：周宁" hand zn `reveal` 1.5
at the bottom of the right page. Hotspots: `h_book_row6` [0.12,0.68,0.49,0.75] · R 30 hour < 04:44, R 60 hour ≥ 04:44 ·
`h_book_page` [0.53,0.29,0.92,0.81] doc D_BOOK.

#### C_CCTV (`kind` cctv; `yaw` 90; still c_cctv.webp; depth c_cctv.png; back V_OFF_DESK; `cctvLayout` "split4")
Feeds (every feed: `view` "C_CCTV", 1024×768 stills; order matters; exactly one feed per channel is active, plus the replay):

| id | name | still | channel | when | stamp / overlayClip |
|---|---|---|---|---|---|
| ch1_shape | 通道1　大门 | feed_hall_shape.webp | 1 | `cctv_shape` | stamp `{ "date": "1999-01-20" }` |
| ch1_1999 | 通道1　大门 | feed_hall_1999.webp | 1 | `cctv_1999`, not `cctv_shape` | stamp 1999-01-20; overlayClip `S_CCTV_1999` |
| ch1_0444 | 通道1　大门 | feed_hall_1999.webp | 1 | hour = 04:44, not `cctv_1999`, not `cctv_shape` | stamp `{ "date": "2019-01-20", "alt": "1999-01-20", "altEvery": 0.7 }`; overlayClip `S_CCTV_1999` |
| ch1_live | 通道1　大门 | feed_hall.webp | 1 | none of the above | — |
| ch2_morning | 通道2　三楼走廊 | feed_c3_morning.webp | 2 | `end2_morning` | overlayClip `S_CCTV_END2` |
| ch2_walk | 通道2　三楼走廊 | feed_c3.webp | 2 | hour = 04:44, not `end2_morning` | overlayClip `S_CCTV_DOUBLE` |
| ch2_double | 通道2　三楼走廊 | feed_c3_double.webp | 2 | erasure ≥ 1, hour < 04:44 | — |
| ch2_live | 通道2　三楼走廊 | feed_c3.webp | 2 | none of the above | — |
| ch2_replay | 通道2　回放 | feed_c3.webp | 2 | hour ≥ 03:00, not `end2_morning` | stamp `{ "date": "2019-01-20", "minute": 180 }` |
| ch3_prints | 通道3　楼梯间 | feed_stair_prints.webp | 3 | hour ≥ 03:00 or `prints_forming` | — |
| ch3_live | 通道3　楼梯间 | feed_stair.webp | 3 | otherwise | — |
| ch4_dead | 通道4　四楼 | feed_4f.webp | 4 | hour < 04:44 | `noSignal: true` |
| ch4_live | 通道4　四楼 | feed_4f.webp | 4 | hour ≥ 04:44, not `record_held` | — |
| ch4_empty | 通道4　四楼 | feed_4f_empty.webp | 4 | hour ≥ 04:44, `record_held` | — |

preload: `["X08","S_CCTV_1999","S_CCTV_DOUBLE"]`

#### C_KEYBOARD (close-up; `yaw` 270; c_keyboard.webp / c_keyboard.png; back V_OFF_BACK)
Text on the blank tags (crop [0.335,0.17,0.625,0.46]; the board fills most of the crop; WORLD places 8 tags in two
rows): `t_key_1` "一楼" `t_key_2` "二楼" `t_key_3` "三楼" `t_key_5` "五楼" `t_key_6` "六楼" `t_key_b` "地下室" `t_key_g`
"锅炉房" (print small) and `t_key_4` "四楼" on the brass tag (crop ≈ x 0.67–0.78, y 0.55–0.76; color #5a4a20). Hotspot
`h_keyboard_key4f` [0.62,0.50,0.82,0.80] · R 40 (take the key; same reaction as `h_off_key4f`).

### 3.8 Location `laundry` (`laundry.json`)

`name` 洗衣房 · `floor` 1 · `space` laundry · `surface` tile · `signal` 0 · `speakers` `[{az 180, el 40, dist 3}]`
Ambience AMB_LAUNDRY · pools `drip` OS_DRIP_SINGLE 5–15 az [350,10] dist [2,2]; `hammer` OS_WATER_HAMMER 60–150.

- V_LAUNDRY (M12): `yaw` 0 · v_laundry.webp / v_laundry.png · dark DK · no turns · layer `window` light
  [0.41,0.21,0.59,0.52] strength 0.2 · text `t_lf_card` quad on [0.79,0.33,0.83,0.40] "失物招领" print size 0.5 ·
  hotspot `h_laundry_cabinet` [0.75,0.18,0.86,0.70] closeup C_LOSTFOUND · exit `x_laundry_back` → `V_HALL_DOORS` style
  walk area [0.135,0.86,0.40,1.00] `minutes` 1 (§13)
- C_LOSTFOUND: `yaw` 0 · c_lostfound / c_lostfound.png · back V_LAUNDRY · text `t_lf_tag` quad on [0.485,0.63,0.54,0.74]
  "三〇二\n许\n待领" hand han color #27408b · hotspot `h_lostfound_coat` [0.31,0.38,0.73,0.76] · R 30 (`coat_seen`, note
  N_COAT)

### 3.9 Location `b1` (`b1.json`)

`name` 地下室 · `floor` −1 · `space` basement · `surface` concrete · `signal` 0 · `speakers` `[{az 90, el 40, dist 6}]`
Ambience: AMB_BASEMENT · AMB_BOILER {200,0,6} gain 0.6 occ 0.8 (gain 0.25 when not (hour = 01:00 and minute < 161)).
Pools: `drip` OS_DRIP_SINGLE 3–10 az [0,360] dist [3,8] · `pipe` OS_PIPE_KNOCK 20–40 az [80,100] el [30,30] dist [4,4]
not `pipes_off` · `settle` MV_BED_CREAK 60–180 az [240,300] dist [4,10] · `cough` BR_COUGH_OLD 40–90 az [195,205] dist
[6,6] occ 0.85 when hour = 01:00, minute < 160.

- V_B1_BUNKS (M19): `yaw` 270 · v_b1_bunks.webp / v_b1_bunks.png · dark DK2 · turns back `V_B1_STAIRS` · layers
  `boilerline` light rect [0.02,0.82,0.18,0.86] color #ffb060 strength 0.7 when hour = 01:00, minute < 161; `dust`
  dust · hotspots `h_b1_tags` [0.23,0.22,0.47,0.82] closeup C_BUNKTAGS · `h_b1_ladder` [0.60,0.30,0.79,0.85] closeup
  C_BUNKTAG · `h_b1_archive` [0.79,0.55,0.86,0.85] closeup C_ARCHIVE · `h_b1_boiler` [0.135,0.10,0.20,0.86] · R 30
  all hours (listen: V10 during 01:00–01:40; else try the iron door) · preload `["V10","DR_IRON_DOOR_FAR"]`
- V_B1_STAIRS (M18): `yaw` 90 · var_b1_stairs.webp / var_b1_stairs.png · dark DK2 · turns back `V_B1_BUNKS` · layer
  `hallspill` light rect [0.35,0.00,0.70,0.25] color #ffd9a0 strength 0.5 · exit `x_b1_up` → `V_HALL_ST_UP` clip
  `T_ST_UP_G` area [0.25,0.50,0.70,0.85] (§13)
- C_BUNKTAGS: `yaw` 270 · back V_B1_BUNKS · text `t_bt_a` "七-302-5" and `t_bt_b` "七-302-6" (print, size 0.5) on the
  two tags (crop coords from V_B1_BUNKS hints [0.31,0.26,0.35,0.29] and [0.32,0.65,0.36,0.68], crop [0.17,0.24,0.62,0.69])
  · hotspot `h_bunktags_read` [0.20,0.03,0.50,0.98] · R 30 (Notes N_BUNKTAGS)
- C_BUNKTAG: `yaw` 270 · back V_B1_BUNKS · text `t_carving` quad over the bare rung [0.49,0.55,1.00,0.75] (keep
  x ≤ 0.96) "302　一个不能少　96.9\n赵丽　刘红霞　陈秋菊　张亚楠　孟晓燕　许静" effect `scratch` · `t_tag6` on the tag
  [0.24,0.37,0.41,0.52] "七-302-6" · hotspot `h_carving` [0.49,0.55,0.96,0.75] · R 30 (`xu_char_known`, note N_CARVING)
- C_ARCHIVE: `yaw` 270 · back V_B1_BUNKS · hotspots `h_archive_jan99` [0.20,0.25,0.45,0.75] doc D_ARCHIVE_JAN99 ·
  `h_archive_dec98` [0.45,0.25,0.65,0.75] doc D_DEC98 · `h_archive_transfer` [0.65,0.25,0.86,0.75] doc D_TRANSFER (§13)

### 3.10 Location `4f` (`4f.json`)

`name` 四楼 · `floor` 4 · `space` corridor · `surface` dust · `signal` 0 · `speakers` `[{az 90, el 40, dist 6}]`
Ambience: AMB_DEAD_AIR · GS_LOOP_PRESSURE gain 0.5 when `loop4f_lap` ≥ 2, not `loop4f_broken`.
Pools: `settle` OS_SETTLE_CREAK 60–180 az [0,360] dist [4,15] · `chain` DR_CHAIN_RATTLE 120–300 az [80,100] dist
[15,15] · `flicker` OS_TUBE_FLICKER 10–30 az [0,360] el [60,80] dist [3,3] when `loop4f_lap` = 2.

- **V_4F_WEST**: `yaw` 270 · still var_4f_west.webp · depth **v_c_west.png** · dark DK2 (`glow` 0.5) · turns back
  `V_4F_EAST` · layers `x2` light [0.46,0.15,0.54,0.20] green glow 0.35; `x3` light [0.49,0.39,0.51,0.41] green glow
  0.25; `dust` dust · hotspot `h_4f_barrier` [0.30,0.45,0.70,0.70] when `loop4f_broken` or `loop4f_straight` · R 50
  (危房 tape: 过不去) · exits `x_4f_west_lap` → `V_4F_WEST` style black (no clip) area [0.30,0.55,0.70,0.85] when not
  `loop4f_broken`, not `loop4f_straight`, actions `[{ "do": "inc", "flag": "loop4f_lap" }]`, `minutes` 1 · variants:
  `VAR_4F_WEST_TORN` (`loop4f_lap` ≥ 2, not broken) still var_4f_west_torn.webp · `ST_4F_WEST_LAP2` (`loop4f_lap` = 2)
  addLayers x2 flicker rate 7 · `ST_4F_WEST_LAP3` (`loop4f_lap` ≥ 3) addLayers x2 dead · `ST_4F_WEST_FINAL`
  (not broken and (`loop4f_lap` ≥ 3 or (`bed6_warmed` and `loop4f_lap` ≥ 1))) addExits `[{ "id": "x_4f_west_turnback",
  "to": "V_4F_EAST", "area": [0, 0.80, 1, 1], "style": "fade", "minutes": 0, "actions": [{ "do": "set", "flag":
  "loop4f_broken", "value": true }] }]`, addPreload `["GS_KNOCK_XU_WOOD"]`
  (Polish round 3: the 4F moves no longer reuse 3F footage: `T_C_WALK_W_4F`, `S_TURN_G`, `T_C_TO_ST_G` and
  `T_C_TO_ST_G_FAST` are removed; the lap is a black dip, the turn-back a fade, the gate a walk.)
  (Laps beyond 3 keep the lap-3 state; the turn stays offered.)
- **V_4F_EAST**: `yaw` 90 · still var_4f_east.webp · depth **v_c_east.png** · dark DK2 · turns back `V_4F_WEST` · layers
  `x1` light [0.48,0.24,0.54,0.28] green strength 0.6 glow 0.3; `strobe` light (full frame) pattern strobe rate 10
  strength 1.4 `in` 0 `out` 0 when `js3_strobe`; `pulse` light (full) pattern pulse rate 0.6 strength 0.5 when
  `js3_pulse`; `dust` dust · exits: `x_4f_east_gate` → `V_ST_DOWN` style walk + `sound DR_GATE_IRON` area [0.37,0.23,0.65,0.73] when
  hour < 04:44, actions set `floor` 4 · `x_4f_east_gate_fast` same target, area and walk, when hour ≥
  04:44, actions set `floor` 4 · `x_4f_east_414` → `V_4F_DOOR` style walk area [0.80,0.28,0.866,0.85] when
  `loop4f_broken`, `minutes` 1 · variant `VAR_4F_EAST_AJAR` (`loop4f_broken`) still var_4f_east_ajar.webp · preload
  `["M_EXERCISE","VX01","EL_PA_CRACKLE"]`
- **V_4F_DOOR**: `yaw` 180 · still var_4f_door.webp · depth **v_c_door.png** · dark DK2 · turns left `V_4F_EAST`, right
  `V_4F_WEST` · text `t_plate414` quad on [0.47,0.14,0.54,0.17] "四一四" · exit `x_4f_door_in` → `V_414_WINDOW`,
  a walk + `sound DR_DORM_OPEN` (no clip since polish round 1) area [0.37,0.12,0.65,0.85]

### 3.11 Location `414` (`414.json`)

`name` 四一四 · `floor` 4 · `space` room · `surface` dust · `signal` 0 · `speakers` `[{az 0, el 40, dist 4}]`
Ambience: AMB_DEAD_AIR gain 0.5.
Pools: `settle` OS_SETTLE_CREAK 90–200 az [0,360] dist [3,6] · `snowslide` OS_SNOW_SLIDE 120–240 az [170,190] dist [4,4]
occ 0.6 · `knock414` GS_KNOCK_XU_WOOD 15–15 az [225,225] el [−20,−20] dist [2.5,2.5] when hour = 03:00, not
`record_found` · `knock414loud` same, gain 1.6, when also `beacon_loud`.

| View | yaw | still / depth | turns | hotspots (id · area · nav · R) | variants |
|---|---|---|---|---|---|
| V_414_WINDOW | 180 | var_414_window / var_414_window.png | left V_414_LEFT, right V_414_RIGHT, back V_414_DOOR | `h_414_calendar` [0.28,0.49,0.35,0.62] closeup C_414_CALENDAR · `h_414_countdown` [0.79,0.69,0.85,0.76] closeup C_414_COUNTDOWN · `h_414_window` [0.38,0.27,0.61,0.67] R 50 | — |
| V_414_RIGHT | 270 | var_414_right / var_414_right.png | left V_414_WINDOW, right V_414_DOOR | `h_414_desk6` [0.15,0.62,0.41,0.85] closeup C_414_DESK6 · `h_414_mug` [0.31,0.58,0.37,0.65] R 50 (冰的) | `VAR_414_RIGHT_DRAWER` (not `record_found` and (hour ≥ 04:44 or `drawer_half` or loop ≥ 1)) still var_414_right_drawer.webp |
| V_414_LEFT | 90 | var_414_left / var_414_left.png | left V_414_DOOR, right V_414_WINDOW | `h_414_wall` [0.40,0.24,0.62,0.56] closeup C_414_WALL · `h_414_textbox` [0.135,0.62,0.35,0.80] closeup C_TEXTBOX | `VAR_414_LEFT_BASINDOWN` (`basin_down`) still var_414_left_basindown.webp |
| V_414_DOOR | 0 | var_414_door / var_414_door.png | left V_414_RIGHT, right V_414_LEFT, back V_414_WINDOW | `h_414_roster` [0.40,0.39,0.47,0.50] R 50 | — |

All dark DK2 with layer `dust` (and V_414_WINDOW a `window` light [0.38,0.27,0.61,0.67] color #9fb4d6 strength 0.3).
V_414_DOOR text `t_roster` quad on [0.40,0.39,0.47,0.50] "值日表" print size 0.4 color rgba(29,27,24,0.5).
V_414_DOOR exit `x_414_out` → `V_4F_EAST` style walk + `sound DR_DORM_OPEN` area [0.50,0.21,0.66,0.85], actions
`[{ "do": "if", "when": { "all": [{ "flag": "record_held" }, { "hour": { "eq": "03:00" } }] }, "then": [{ "do": "set", "flag": "js3_pending", "value": true }] }]`.
V_414_LEFT preload `["S_BASIN","OB_ENAMEL_BASIN"]`.

| Close-up | yaw | still / depth | back | content |
|---|---|---|---|---|
| C_414_DESK6 | 225 | c_414_desk6 / .png | V_414_RIGHT | `h_desk6_drawer` [0.30,0.22,0.73,0.41] clip I_DRAWER_414 closeup C_TIN (R 50: take the tin) · `h_desk6_mug` [0.50,0.02,0.68,0.18] R 50 · `h_desk6_prints` [0.35,0.55,0.57,0.85] R 50 |
| C_TIN | 225 | c_tin / .png | V_414_RIGHT | `h_tin_card` [0.22,0.37,0.43,0.54] doc D_XUEJI · `h_tin_page` [0.43,0.37,0.60,0.50] doc D_PAGE99 · `h_tin_note` [0.22,0.53,0.37,0.59] doc D_NOTE · `h_tin_envelope` [0.20,0.59,0.43,0.80] doc D_ENVELOPE · `h_tin_rednote` [0.45,0.51,0.60,0.80] doc D_REDNOTE · `h_tin_clipping` [0.63,0.57,0.76,0.78] doc D_CLIPPING |
| C_TEXTBOX | 90 | c_textbox / .png | V_414_LEFT | `h_textbox_cutout` [0.41,0.27,0.54,0.41] R 50 (name-shaped hole) · `h_textbox_essay` [0.33,0.45,0.58,0.62] doc D_ESSAY · `h_textbox_letter` [0.58,0.60,0.85,0.88] doc D_LETTER (§13) |
| C_414_CALENDAR | 180 | c_414_calendar / .png | V_414_WINDOW | crop [0.175,0.42,0.46,0.705]; grid at crop x 0.39–0.60, y 0.51–0.64. Text `t_cal_crosses` "××××××××××\n××××××××××" (20 crosses, hand girls, color #8a1d1a) over the grid; hotspot `h_cal_look` [0.30,0.30,0.70,0.80] R 50 |
| C_414_COUNTDOWN | 180 | c_414_countdown / .png | V_414_WINDOW | crop [0.67,0.58,0.955,0.865]; card at crop x 0.42–0.60, y 0.39–0.60. Text `t_countdown` "距高考还有\n168天" hand girls; hotspot `h_countdown_look` [0.35,0.30,0.70,0.70] R 50 |
| C_414_WALL | 90 | c_414_wall / .png | V_414_LEFT | crop [0.325,0.205,0.70,0.58] (wall fills the crop). Six text overlays `t_wall_1` … `t_wall_6` (DESIGN §7.5 lines, hand girls; 1, 3, 4, 6 graphite rgba(60,60,70,0.75); 2 and 5 blue ballpoint #27408b), spread over x 0.10–0.90, y 0.12–0.88. Hotspot `h_414_wall_read` [0.10,0.10,0.90,0.85] doc D_WALL |

### 3.12 Location `roof` (`roof.json`)

`name` 天台 · `floor` 7 · `space` rooftop · `surface` snow · `signal` 3 · `speakers` `[{az 200, el 10, dist 6}]`
Ambience AMB_SNOW_STILL · AMB_DOGS_DISTANT {180,0,150} gain 0.3. Pools: `snowslide` OS_SNOW_SLIDE 90–200 az [0,360]
dist [5,5] · `dog` OS_DOG_BARK_FAR 60–180 az [120,240] dist [200,200] · `ball` OS_BASKETBALL 60–120 az [140,160] dist
[80,80] hour = 03:00.

- V_ROOF (M21): `yaw` 180 · v_roof.webp / v_roof.png · dark `{ "mode": "image", "image": "assets/img/drk_roof.webp",
  "level": 0.4, "glow": 0.5 }` · no turns · layers `doorspill` light [0.04,0.11,0.16,0.80] color #ffcf8a glow 0.5;
  `gatelamp` light ellipse [0.60,0.41,0.62,0.44] glow 0.4; `snow` snow wind 0 · hotspots `h_roof_parapet`
  [0.40,0.50,0.86,0.75] closeup C_ROOF_EDGE · `h_roof_horn` [0.51,0.24,0.58,0.55] R 50 · exit `x_roof_door` → `V_ST_DOWN`
  style walk area [0.04,0.11,0.16,0.80] `minutes` 1, actions `[{ "do": "set", "flag": "floor", "value": 6 }, { "do":
  "sound", "sound": "DR_STEEL_DOOR", "at": { "az": 300, "dist": 2 } }]`
- C_ROOF_EDGE (M22): `yaw` 180 · c_roof_edge / .png · back V_ROOF · dark as V_ROOF but `image` omitted → use DK ·
  layer `porch` light [0.38,0.49,0.54,0.62] warm strength 0.5 · hotspot `h_roofedge_rect` [0.57,0.52,0.68,0.63] R 50
  (Notes N_ROOF_RECT)

### 3.13 Location `ext` (`ext.json`) — ending 1 only (reached by `goto`)

`name` 门外 · `floor` 1 · `space` outside · `surface` snow · `signal` 0 · ambience AMB_DAWN_OUT (gain 0.6),
OUT_WIND_RETURN {0,0,4} gain 0.6.
- V_EXT_PORCH (M23): `yaw` 180 · v_ext_porch.webp / v_ext_porch.png · dark LIT · no turns, no exits, no hotspots ·
  layer `snow` snow wind 0.2 strength 0.6 · variants `VAR_EXT_DAWN` (`end1_ext`) still var_ext_dawn.webp ·
  `VAR_EXT_MOTHER` (`end1_mother`) still var_ext_mother.webp `fade` 3

---
## 4. Named sequences

All sequences live in story files (`game.json` `sequences` stays `{}`). A name is defined exactly once. Callers use
`{ "do": "run", "seq": "<name>" }`.

### 4.1 Erasure (00_systems, STORY-EARLY) — the only places `erasure` changes

| Name | Does |
|---|---|
| `erase` | `if erasure < 3 → inc erasure` (+1, capped at 3) |
| `erase_rc2300` | set `elog_rc2300` true; run `erase` |
| `erase_check2330` | set `elog_check2330` true; run `erase` |
| `erase_toilet` | set `elog_toilet` true; run `erase` |
| `erase_door0200` | set `door_0200` "opened"; set `elog_door0200` true; run `erase` |
| `erase_book_answer` | `inc count_calls_answered`; if `count_calls_answered` ≥ 2 → set `erasure` 3, `elog_book2` true; else → set `elog_book1` true, if `erasure` < 2 set `erasure` 2, then `phone ring caller 孙婷`, `wait 1.2`, `phone ring false`, `say R19` |
| `erase_rc0530` | set `elog_rc0530` true; set `erasure` 3 |
| `recover_sunting` | if not `rec_sunting`: set `rec_sunting` true, `elog_recover_sunting` true, if `erasure` > 0 → `inc erasure by -1` |
| `recover_chat` | same with `rec_chat` / `elog_recover_chat` (called by the PS_0444 reply chip) |

World feedback reads `erasure` directly (§3 variants/text, §7 member variant and `recalledWhen`, CCTV `ch2_double`);
00_systems adds the click, the breath puffs and R21 (§5.1).

### 4.2 Hour change ritual (00_systems) — always: pipes stop → near-silence → PA crackle (no voice) → card → chapter

`hc_0000`, `hc_0100`, `hc_0200`, `hc_0300`, `hc_0444`. Each, in order:
`set pipes_off true` → `set beacon_loud false` → `silence` (4 s; `hc_0444`: 10 s, the longest of the game) →
`sound EL_PA_CRACKLE pa` → `wait 0.8` → `card` (hand `print`, dur 3.5) → `chapter` → `set pipes_off false` →
`timer stuck` (restart) → `save`.

| Sequence | card `text` / `sub` | chapter |
|---|---|---|
| hc_0000 | 零点 | 00:00 |
| hc_0100 | 一点 | 01:00 |
| hc_0200 | 两点 / 查寝 | 02:00 |
| hc_0300 | 三点 | 03:00 |
| hc_0444 | 四点四十四 | 04:44 |

The 23:00 card (二十三点 / 熄灯) is inside `rollcall_2300`; the 05:30 card (五点半 / 起床铃) is inside `h53_chapter`.
Gates and caps call these; the chapter's own `chapter` trigger (hour files) then sets the new hour up.

### 4.3 Shared beats (00_systems)

| Name | Does | Called by |
|---|---|---|
| `pa_real_open` | the real-roll-call signature: `sound GS_PA_CHIME pa`, `wait 1.2`, `sound BR_THROAT_CLEAR pa`, `sound EL_RADIO_STATIC pa gain 0.25` | 10 `rollcall_2300`, 70 `rollcall_0530` |
| `phone_call_1999` | `set phone_ringing false`, `set pipes_off true`, `sound EL_PHONE_PICKUP`, `say P01 wait:false`, `wait 15`; if hour = 01:00: `set cctv_shape true`, `cctv open feed ch1_shape`, `wait 3`, `cctv open false`, `set cctv_shape false`, `wait 8.4` else `wait 11.4`; `say Y04`; `sound EL_DIAL_TONE`, `wait 2`, `stopSound EL_DIAL_TONE`; set `call_0110` "heard", `xu_name_heard` true, `pipes_off` false | 30 (01:10), 50 (03:33) |
| `listen_bed1` / `2` / `3` / `5` | `subtitle` the fingerprint tag (§8 breath texts, e.g. "〔李佳怡：慢，鼻子里轻轻哨响〕", dur 3.5); `set breath_n true`; `note N_BR_n` | 10 curtain reactions |
| `listen_bed6` | `subtitle` "〔六号床：发抖的呼吸〕"; set `breath_6`; `note N_BR_6` | 10 |
| `pull_bed1` | `sound MV_DUVET_RUSTLE` at bed 1; `set curtain1_pulled true`; `subtitle` (a groggy mumble, no voice); `note N_PULL_1` (the head count clue) | 10 |
| `pull_bed2` / `pull_bed5` | rustle at the bed; subtitle; `note N_PULL_2` / `N_PULL_5` (no still exists for these beds) | 10 |
| `pull_bed3` | rustle; `say R09`; `note N_PULL_3` | 10 |
| `pull_bed6` | `set bed6_curtain_pulled true`; `sound OB_NET_RUSTLE` at {225,25,2}; `sound GS_NET_SIGH` (Nice) at {225,25,2}; `wait 1`; `subtitle` "蚊帐掉了下来。床板上，一圈霜，蜷成一个人的样子。" | 10 |
| `fill_bottle` | `sound OB_THERMOS_CAP`, `sound OB_THERMOS_POUR`, `sound OB_HOTWATER_BOTTLE`; `set bottle_filled true`; `subtitle` "暖水袋灌满了，烫手。" | 10 |
| `warm_bed6` | `sound OB_HOTWATER_BOTTLE` at {225,25,2}; `set bed6_warmed true`; `subtitle` "把暖水袋从蚊帐底下塞了进去。" ; `wait 3`; `subtitle` "那边的呼吸，慢慢平了下来。" | 10 |
| `descent_first_chain` | `set descent ""`; `effect fadeIn`; `wait 0.6` (the landing shows "3" again: floor is still 3); `set floor 2`; `goto V_ST_DOWN clip T_ST_DOWN_FAST`; `set floor 1`; `goto V_HALL_ST_DOWN clip T_ST_DOWN_FAST` | 00 `sys_descent` |
| `descent_late_chain` | `set descent ""`; repeat while descending: `inc floor -1` then `goto V_ST_DOWN clip T_ST_DOWN_FAST` until `floor` = 2 (written out as nested `if`s for floors 6…3), then `set floor 1`, `goto V_HALL_ST_DOWN clip T_ST_DOWN_FAST` | 00 `sys_descent` |
| `skip_hour` | `effect fadeOut`; `wait 1.5`; if hour = 23:00 → `run hc_0000`; 00:00 → `run hc_0100`; 01:00 → (if `call_0110` = none → set "missed"), `run hc_0200`; 02:00 → `run hc_0300`; then `effect fadeIn` | 00 `sys_bed4` |

### 4.4 Per-hour sequences (owner in brackets)

| Name | Owner | Does |
|---|---|---|
| `rollcall_2300` | 10 | §5.2 23:00 roll call (breaker, card, roll, X01/X02, V08) |
| `check_2330` | 10 | the clicks: `set check2330 "sweep"`, `GS_TALLY_CLICK` ×5 at {0,0,2} occ 0.4 spaced 0.7 s, `wait 2` (the beam rests on bed 6), a sixth `GS_TALLY_CLICK`, `FS_COTTON_SHUFFLE` moving away faster; `set in_bed_2330` = `{at: V_302_LYING}`; if not in bed → `run erase_check2330`; `set check2330 ""`; `set check_phase "done"`; `set check_done true` |
| `nudge1_2300` / `nudge2_2300` / `nudge3_2300` | 10 | T1: `set beacon_loud true` (footsteps below); T2: `note N_Q_2300`; T3: `[]` |
| `toilet_follow` | 20 | `run erase_toilet`; `set toilet_fake "followed"`; `set bed4_shut true`; `sound FS_SLIPPERS_PASS`; `goto V_C_EAST clip T_DOOR_OUT`; `set loop3f_lap 1`; `goto V_C_WEST style fade` (the corridor stretches into the loop) |
| `mirror_leave` | 20 | `set fog_write true`; `sound GS_GLASS_FINGER` at {270,0,1.5}; `wait 3`; `goto V_WR_OUT style fade`; `set mirror "left"`; `note N_FOG`; `set mirror_two false` |
| `nudge*_0000` | 20 | T1 `beacon_loud` (GS_LOOP_PRESSURE louder); T2 `note N_Q_0000` + `chat GC_DEL_N2_0000`; T3 `set loop3f_straight true` |
| `nudge*_0100` | 30 | T1 `beacon_loud` (radio below); T2 `note N_Q_0100` + `chat GC_DEL_N2_0100`; T3 `chat GC_DEL_N3_0100 force` |
| `knock_0200` | 40 | §5.5 drain + knock + choice |
| `glass_0200` | 40 | §5.5 JS2 + the exchange |
| `nudge*_0200` | 40 | T1 `beacon_loud` (knock below louder, less occluded); T2 `note N_Q_0200` + `chat GC_DEL_N2_0200`; T3 `chat GC_DEL_N3_0200 force` |
| `invite_0300` | 50 | §5.6 R11 + choice + toilet visit |
| `chain_drop` | 50 | `set gate_4f_open true`; if `{at: st}` and `floor` = 4 → `sound DR_CHAIN_RATTLE`, `sound DR_PADLOCK` at {270,0,1}; else `sound DR_CHAIN_RATTLE` at {0,60,10} occ 0.6 |
| `nudge*_0300` | 50 | T1 `beacon_loud`; T2 `note N_Q_0300` + `chat GC_DEL_N2_0300`; T3 `run chain_drop`, `set loop4f_straight true`, `set loop4f_broken true`, `set drawer_half true`, `chat GC_DEL_N3_0300 force` |
| `book_choice` | 60 | `choice` (no prompt) options 答到 → `say ZN01`, `run erase_book_answer`; 不出声 → `[]`; `timeout` 6 (timeout = silence) |
| `write_name` | 60 | CONTENT_GUIDE §20.14: `set writing true`; `cancel h44_call_c01` … `c05`; `stopSound C01` … `C05`; `trace "许静"` prompt "照着学籍卡写" → actions `set name_written true`, `sound OB_PEN_WRITE`, `stopSound BR_COUGH_OLD`, `stopSound AMB_RADIO_COUNTY fade 0.1`, `sound OB_LIGHT_SWITCH at {270,0,3} occlusion 0.3`, `set true_silence true`; `set writing false`; `tension set 0.3` |
| `write_from_memory` | 60 | `inc name_attempts`; `trace` text "徐静" if (`forged_seen` and not `xu_char_known`) else "许静", `fade: true`, actions `sound GS_INK_FADE`, `subtitle "墨水洇开，又淡了，像写在雪上。"`; if `name_attempts` ≥ 2 → `note N_Q_COPY` |
| `nudge*_0444` | 60 | T1 `beacon_loud` (drawer knock louder); T2 `note N_Q_COPY` if `record_held` else `note N_Q_414`, plus `chat GC_DEL_N2_0444`; T3 `chat GC_DEL_N3_0444 force` |
| `rollcall_0530` | 70 | §5.8 |
| `eval_0530`, `end_1`, `end_1_door`, `end_1_out`, `end_1_coda`, `end_2`, `end_2_morning`, `end_3` | 80 | §5.9 |
| `zn_line` | 90 | §5.10 |
| `dev.00:00` `dev.01:00` `dev.02:00` `dev.03:00` `dev.04:44` `dev.05:30` | 20 30 40 50 60 70 | flag sets + one `goto` (CONTENT_GUIDE §25) |
| `dev.end1` `dev.end2` `dev.end3` | 80 | flag sets for each ending, then `chapter 05:30` |

---

## 5. Story triggers per file

Every trigger below is binding by id. "fg" = foreground (default), "bg" = `background: true`, "cs" = `cutscene: true`,
"∞" = `once: false`. Minute triggers carry `"target"` = their chapter (CONTENT_GUIDE §19.5). Tension values are
DESIGN ÷ 10.

### 5.1 `00_systems.json` (STORY-EARLY): global systems

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| sys_start | start | | | `timer stuck`, `timer breath`, `hold 28`, `tension set 0.2`, `set floor 3` |
| sys_lying_on | enterView V_302_LYING | ∞ | | `set lying true` |
| sys_lying_off | leaveView V_302_LYING | ∞ | | `set lying false` |
| sys_bed4 | hotspot h_302_bed4 | ∞ | | `choice` timeout 8: 躺下 → `sound FS_BUNK_LADDER`, `goto V_302_LYING style fade`; 躺下，等到下一个整点 (only when the skip condition holds: loop ≥ 1 and `mem_<hour>` and the hour's count events done: 23:00 `check_done`; 00:00 always; 01:00 always; 02:00 `knock_done`) → `goto V_302_LYING`, `run skip_hour`; 算了 → `[]`. Build two `if`-branches so the second label exists only when allowed |
| sys_bed4_door | hotspot h_302_door_bed4 | ∞ | | same as `sys_bed4` |
| sys_breath_puff | condition | ∞ bg | `timer breath` ≥ 7, erasure < 2, not `{at: office}` | `effect breath`; `timer breath` |
| sys_tally | enterLocation 302 | ∞ | `lights_out` | erasure = 0 → `sound GS_TALLY_CLICK at {0,0,2} occlusion 0.4 gain 0.6`; erasure = 1 → same with gain 0.12; ≥ 2 → nothing |
| sys_r21 | enterView V_302_RIGHT | | erasure ≥ 2, `lights_out` | `say R21` |
| sys_quiet3 | flag erasure | ∞ | erasure ≥ 3 | `tension add -0.2` (the building goes very quiet; chat guards read erasure < 3) |
| sys_lines_0000 | chapter 00:00 | | | `set line_count8 true`; `wait 2`; `sound OB_PHONE_VIBRATE`; `notify "守则上好像多了一行字" icon chat` |
| sys_lines_0100 | chapter 01:00 | | | `line_count7`, `line_xu1`; same notify |
| sys_lines_0300 | chapter 03:00 | | | `line_count6`, `line_xu2`; same notify |
| sys_lines_0444 | chapter 04:44 | | | `line_xu3`; `wait 4`; same notify |
| sys_rules_photo | docClosed D_RULES | | | copy `line_*` → `photo_*` (one `if` per line); `set rules_photo true`; `sound OB_CAMERA_SHUTTER`; `notify "已拍下：宿舍守则" icon clock`; `note D_RULES_PHOTO` (D-PHOTO) |
| sys_rules_xu3 | docClosed D_RULES | ∞ | `line_xu3` | `set xu_char_known true` |
| sys_doc_dutylog | docClosed D_DUTYLOG | | | `set log_read true`; `note N_Q_LOG` |
| sys_doc_transfer | docClosed D_TRANSFER | | | `set forged_seen true` |
| sys_doc_essay | docClosed D_ESSAY | | | `set xu_char_known true` |
| sys_doc_wall | docClosed D_WALL | | | `set wall_read true`; `set xu_char_known true` |
| sys_doc_rednote | docClosed D_REDNOTE | | | `set notebook_read true` |
| sys_doc_page99 | docClosed D_PAGE99 | | | `set xu_name_heard true` (her name in writing; used for the row-6 line) |
| sys_name_q | condition | | `xu_name_heard`, not `xu_char_known` | `note N_Q_NAME` |
| sys_descent | enterView V_ST_DOWN | ∞ cs | `descent` ≠ "" | `descent` = "first" → `run descent_first_chain`; "late" → `run descent_late_chain` |
| sys_nudge1 | condition | ∞ bg | `timer stuck` ≥ 240, hour < 05:30 | by hour: `run nudge1_<hh>` (an `if` per chapter) |
| sys_nudge2 | condition | ∞ bg | `timer stuck` ≥ 480, hour < 05:30 | `run nudge2_<hh>` |
| sys_nudge3 | condition | ∞ bg | `timer stuck` ≥ 720, hour < 05:30 | `run nudge3_<hh>` |
| sys_prog_<flag> | flag <flag> | ∞ | | `timer stuck`; `set beacon_loud false`. One trigger per progress flag: `rules_photo`, `rollcall_2300`, `check_done`, `loop3f_broken`, `mirror`, `bed6_warmed`, `call_0110`, `log_read`, `key_4f`, `door_0200`, `frontdoor_0200`, `gate_4f_open`, `loop4f_broken`, `record_found`, `name_written` (ids `sys_prog_rules_photo` …). **Removed (polish round 2):** `sys_prog_loop3f_lap`, `sys_prog_loop4f_lap`: laps are not progress, so a lapping player still gets the Tier 1–3 nudges (the corridor straightens near 720 s) |
| sys_cmp_* | compare `<block>\|<sample>` | | | §6.3 table: set flag + note |
| sys_cmp_xu1n, sys_cmp_xu2n, sys_cmp_xu3n | compare `r_xu1` / `r_xu2` / `r_xu3` \| `D_NOTE` | | | `note N_CMP_XU_NOTE` (polish round 2: every 许 line matches the note) |
| sys_cmp_xu1x, sys_cmp_xu2x, sys_cmp_xu3x | compare `r_xu1` / `r_xu2` / `r_xu3` \| `D_XUEJI` | | | `note N_CMP_XU_XUEJI` (polish round 2: and the 学籍卡 signature) |
| sys_locker_close | leaveView C_LOCKER | ∞ bg | | `sound DR_LOCKER at {340,−10,0.8}` (polish round 2: `C_LOCKER` has no `backClip`, so the door closes over the crossfade) |

### 5.2 `10_h2300.json` (STORY-EARLY): prologue and 23:00

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h23_chat_2251 | minute −9 / 23:00 | | | `chat G3_2251` |
| h23_mom_2255 | minute −5 / 23:00 | | | `chat PM_2255` |
| h23_chatter | minute −7 / 23:00 | | `{at: 302}` | `say R05`; `wait 1`; `say R06` |
| h23_pa_2258 | minute −2 / 23:00 | | | `sound EL_PA_CRACKLE pa`; `say V01` |
| h23_rollcall | minute 0 / 23:00 | cs | | `run rollcall_2300` |
| h23_chat_after | flag rollcall_2300 | bg | | `set del_joined true`; `chat GC_2300_DELJOIN`; `wait 1.5`; `chat GC_2301_A`; `wait 1`; `chat GC_2301_B`; `wait 2`; `chat GC_2302`; answered → `chat G3_2302_A`, `G3_2302_B`, `G3_2303`, `G3_2304`, `G3_2306` (waits 1–2 s); silent → `chat G3_2303_S`, `G3_2304`, `G3_2306` |
| h23_hold_release | condition | | hour = 23:00, minute ≥ 28, `{at: 302}` | `hold` (release) |
| h23_chat_2325 | minute 25 / 23:00 | | | `chat G3_2325` |
| h23_chat_2327 | condition | | hour = 23:00, minute ≥ 27, not `{at: 302}`, not `check_done` | `chat G3_2327` |
| h23_warn_780 | condition | bg | hour = 23:00, `timer chapter` ≥ 780, not `check_done` | `chat G3_2325 force` |
| h23_warn_810 | condition | bg | hour = 23:00, `timer chapter` ≥ 810, not `check_done` | `chat G3_2327 force` |
| h23_check_approach | minute 30 / 23:00 | bg | `check_phase` = "" | `set check_phase "approach"`; `set pipes_off true`; `sound FS_COTTON_SHUFFLE at {270,0,15} to {0,0,3} move 8` + `sound DR_KEYS_JINGLE` same path; `wait 8`; `set check_phase "clicks"` |
| h23_check_cap | condition | | hour = 23:00, `timer chapter` ≥ 790, `check_phase` = "" | `set check_phase "clicks"` |
| h23_check_clicks | condition | cs | `check_phase` = "clicks" | `run check_2330`; `set pipes_off false`; `tension set 0.5` |
| h23_overhead_a / _b / _c | minute 40 / 47 / 55, target 23:00 | bg | any of `{at: 302}` `{at: c3}` `{at: wash}` | `sound FS_COTTON_SHUFFLE at {270,70,4} to {90,70,4} move 14 occlusion 0.95` + `DR_KEYS_JINGLE` same path |
| h23_radio_2350 | minute 50 / 23:00 | bg | `{at: 302}` or `{at: c3}` | `say A01` |
| h23_gate | condition | cs | hour = 23:00, `check_done`, `lying`, (`timer chapter` ≥ 600 or loop ≥ 1) | `set mem_2300 true`; `run hc_0000` |
| h23_cap | condition | cs | hour = 23:00, `timer chapter` ≥ 840 | if not `check_done` → `run check_2330`; `run hc_0000` |
| reactions | hotspot … | ∞ | see §3 "R 10" | curtains: first tap (`lights_out`, not `breath_n`) → `run listen_bed<n>`; later taps → `choice` timeout 8 [拉开床帘 → `run pull_bed<n>`] [算了]; before `lights_out` → subtitle (roommates are awake). Bed 2 at 03:00 with `xy_out` → subtitle "床是空的。被子掀开着。". C_BED6_NET `h_bed6net_net`: first tap → `run listen_bed6`; later → `choice` timeout 10 [拉开蚊帐 → `run pull_bed6`] [把暖水袋塞进去 (only `bottle_filled`, not `bed6_warmed`) → `run warm_bed6`] [算了]. Desk 4 thermos/bottle (not `bottle_filled`, `lights_out`) → `run fill_bottle`. `h_302_sliprow_note`: erasure ≥ 1 → subtitle "我的拖鞋不见了。" + `note N_SLIP_GONE`; else (hour ≥ 00:00) → subtitle "门口六双拖鞋。多出来一双红的，鞋边结着霜。" + `note N_SLIP6`. `h_sliprow_count` (23:00 crop) → subtitle "五双拖鞋。粉的那双是我的。". All other R 10 hotspots: one subtitle (and a note where §8 lists one), varied by hour with `if`. `h_302_bed4shut` belongs to 20. `leaveView V_302_LEFT` (∞) → `set curtain1_pulled false` with a rustle |
| h23_tap | hotspot h_wr_tap | ∞ | | toggle `tap_running` with `sound OB_TAP_SQUEAK` |
| nudge1/2/3_2300 | (sequences) | | | §4.4 |

`rollcall_2300` (10): `set pipes_off true` → `sound OS_BREAKER_CLUNK` → `set lights_out true` → `card 二十三点 / 熄灯` →
`notify "手电筒在手机右下角" icon battery` (the flashlight tutorial) → `wait 2` → `tension set 0.4` → `run pa_real_open`
→ `say V02` → `say V03`, `say R01` → `say V04`, `say R02` → `say V05`, `say R03` → `say V06` → `choice` (no timeout)
[答到 → `stopSound V09`, `say ZN01`, `set rollcall_2300 "answered"`] [不出声 → `stopSound V09`, `set rollcall_2300
"silent"`, `say X02`, `run erase_rc2300`] with `reprompt { every 8, actions [say V09] }` → `say V07`, `say R04` → if
answered: `silence 4`, `say X01` → `say V08` → `set pipes_off false`.

### 5.3 `20_h0000.json` (STORY-EARLY): 00:00

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h00_chapter | chapter 00:00 | | | `tension set 0.4`; `chat GC_DEL_0000_A`, `GC_DEL_0000_B`, `GC_DEL_0000_C` (queued until 2 bars) |
| h00_chat_0011 … _0014 | minute 71, 72, 73, 74 / 00:00 | | | `chat G3_0011`; `G3_0012_A` + `G3_0012_B`; `G3_0013`; `G3_0014` |
| h00_lhx_0016 | minute 76 / 00:00 | | | `chat PL_0016_A` (the chips chain inside chat.json) |
| h00_overhead_d / _e | minute 65, 85 / 00:00 | bg | 3F | as h23_overhead |
| h00_toilet_fake | condition | | hour = 00:00, minute ≥ 80, `{at: 302}`, `toilet_fake` = "none" | `tension set 0.5`; `chat G3_0020_DOC`; `chat G3_0020`; `say R10`; `choice` timeout 15 [跟她去 → `run toilet_follow`] [不去 → `set toilet_fake "refused"`, `say R10`, `wait 3`, `say R10`, `wait 2`, `subtitle "……那我自己去了。" dur 3`, `sound FS_SLIPPERS_PASS at {0,0,3}`, `sound DR_DORM_CLOSE at {0,0,3}`] onTimeout = 不去 branch; then `chat G3_0021`, `wait 2`, `chat G3_0022` |
| h00_bed4shut | hotspot h_302_bed4shut | | `bed4_shut` | `sound DR_CURTAIN_RINGS at {315,25,1}`; `set bed4_shut false`; `subtitle "帘子里没有人。枕头是湿的。"` |
| h00_lap2 | flag loop3f_lap | ∞ bg | `loop3f_lap` = 2, hour = 00:00, not `loop3f_broken` | `sound AMB_TAPE_HISS gain 0.3`; if `{at: V_C_WEST}` → `playClip S_FIGURE_FAR layer overlay wait false`; `sound FS_1999_SLIPPERS at {90,0,12} to {90,0,7} move 8 reverb 0` ×2 voices + `FS_LEATHER_SHOES` same; `tension set 0.6` |
| h00_lap3 | flag loop3f_lap | ∞ bg | `loop3f_lap` = 3, hour = 00:00, not broken | `set pipes_off true`; `silence 5 wait false`; `sound FS_1999_SLIPPERS at {90,0,3} to {90,0,1.5} move 4 reverb 0` + `FS_LEATHER_SHOES`; `tension set 0.7` |
| h00_loop_reset | enterView V_C_EAST | ∞ | hour = 00:00, not `loop3f_broken`, `loop3f_lap` ≥ 1, not `js1_armed` | `set loop3f_lap 0`; `set loop3f_turned true`; `stopSound AMB_TAPE_HISS` |
| h00_js1 | enterView V_C_EAST | cs | `js1_armed` | `set js1_armed false`; `stopSound AMB_TAPE_HISS`; `jumpScare id JS1 sound GS_FLARE_STINGER` (no clip, no image → white flash) with `fallback [set js1_beams true, wait 3, say D01_PASS, set js1_beams false]`; `if setting jumpScares = true → say D01`; `effect blackout dur 1.2`; `wait 1.2`; `set pipes_off false`; `tension set 0.5` |
| h00_mirror | dwell V_WR_MIRROR after 7 | | hour = 00:00, `mirror` = "none" | `set drip_off true`; `wait 3`; `set mirror_two true`; `sound GS_TALLY_DOUBLE at {270,0,2}`; `playClip S_WR_SHAPE layer overlay wait false`; `tension set 0.6`; `choice` timeout 20 [离开 → `run mirror_leave`] [回头看 → `set mirror "turned"`, `goto V_WR_OUT style cut`, `set cup_gone true`, `sound OB_ENAMEL_CUP at {0,0,1.5}`] onTimeout → `set mirror "stayed"`, `set cup_gone true`, `sound OB_ENAMEL_CUP`; finally `set drip_off false` |
| h00_cups | hotspot h_wr_cups_note | ∞ | hour ≥ 00:00 | not `cup_gone` → `subtitle` six cups + `note N_CUP6`; `cup_gone` → subtitle (a wet ring) |
| h00_mirror_look | hotspot h_wr_mirror | ∞ | | subtitle by state |
| h00_loop_broken | flag loop3f_broken | | `loop3f_broken` | `timer loopdone`; `stopSound AMB_TAPE_HISS fade 2`; if not `js1_armed` → pipes back on, `tension set 0.5` (polish round 3: the timer gives the corridor a grace period) |
| h00_gate | condition | cs | hour = 00:00, `loop3f_broken`, not `js1_armed`, (`{at: 302}` or (`{at: c3}` and `timer loopdone` ≥ 120)), (`timer chapter` ≥ 480 or loop ≥ 1), (`toilet_fake` ≠ "none" or `timer chapter` ≥ 660 or loop ≥ 1), and on loop 1 and loop ≥ 3 `timer echo1` ≥ 11 | `set mem_0000 true`; `run hc_0100` |
| h00_cap | condition | cs | hour = 00:00, `timer chapter` ≥ 840 | `run hc_0100` |
| nudge*_0000, toilet_follow, mirror_leave, dev.00:00 | (sequences) | | | §4.4 |

### 5.4 `30_h0100.json` (STORY-EARLY): 01:00

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h01_chapter | chapter 01:00 | | | `hold 129`; `set gate_3f_open true`; `tension set 0.5`; `sound GS_WIND_DIES`; `say A02`; if `tap_running` → `set prints_early true`; `set mirror_two false`; `set fog_write false`; `set bed4_shut false`; `chat GC_DEL_0100` (queued) |
| h01_hold_release | condition | | hour = 01:00, minute ≥ 129, (`{at: hall}` or `{at: office}`) | `hold` |
| h01_ring_start | minute 130 / 01:00 | bg | | `set pipes_off true`; `silence 3`; `set phone_ringing true`; `timer ring` |
| h01_ring | condition | ∞ bg | `phone_ringing`, `timer ring` ≥ 5.5 | `timer ring`; placement by location: `{at: office}` → `sound EL_PHONE_BELL_OLD at {90,0,1}`; `{at: hall}` → at {270,0,6} occlusion 0.6; `{at: laundry}` or `{at: b1}` → at {0,40,10} occlusion 0.85; loop ≥ 3 and (`{at: 302}` or `{at: c3}` or `{at: st}`) → at {0,−80,20} occlusion 0.9 (heard far below) |
| h01_pickup | hotspot h_off_phone | ∞ cs | hour = 01:00, `phone_ringing` | `run phone_call_1999`; `tension set 0.6` |
| h01_phone_look | hotspot h_off_phone | ∞ | hour ≠ 01:00 and hour ≠ 03:00, or not `phone_ringing` | subtitle (an old cream phone) |
| h01_missed | condition | | hour = 01:00, minute ≥ 161, `phone_ringing` | `set phone_ringing false`; `set call_0110 "missed"`; `set pipes_off false` |
| h01_han_office | condition | | hour = 01:00, minute ≥ 160, not `{at: hall}`, not `{at: office}`, not `{at: laundry}` | `set han_in_office true` |
| h01_keys_rise | minute 160 / 01:00 | bg | `{at: b1}` or `{at: hall}` | `sound FS_COTTON_SHUFFLE at {200,−20,8} to {270,20,8} move 10 occlusion 0.85`; `sound DR_KEYS_JINGLE` same |
| h01_v10 | dwell V_B1_BUNKS after 6 | | hour = 01:00, minute < 160, not `v10_heard` | `set v10_heard true`; `say V10`; `wait 1`; `sound BR_COUGH_OLD at {200,0,6} occlusion 0.85` |
| h01_boiler | hotspot h_b1_boiler | ∞ | | if hour = 01:00, minute < 160, not `v10_heard` → the same actions as h01_v10; else `sound DR_IRON_DOOR_FAR at {200,0,3}` + subtitle "锁着。" |
| h01_door_open | leaveLocation 302 | | hour = 01:00 | `set door_left_open true` |
| h01_chat_0102 | condition | | hour = 01:00, minute ≥ 122, `door_left_open` | `chat G3_0102`; `wait 30`; `chat G3_0103` |
| h01_chat_0130 / 0131 | minute 150 / 151, target 01:00 | | | `chat GC_0130`; `chat GC_0131` |
| h01_sleeptalk | condition | | hour = 01:00, `call_0110` = "heard", `{at: 302}`, not `sleeptalk_done` | `wait 6`; `say R14`; `set xu_name_heard true`; `say R15`; `say R16`; `say R17`; `sound MV_DUVET_RUSTLE` ×4 at beds 1, 2, 3, 5 within 0.4 s; `set sleeptalk_done true` |
| h01_net_sil | dwell V_302_RIGHT after 8 | | hour ≥ 01:00, hour < 03:00, not `bed6_curtain_pulled`, not `bed6_warmed` | `playClip S_NET_SIL layer overlay wait false` (the silhouette lifts its head once, dark layer) |
| h01_gate | condition | cs | hour = 01:00, `call_0110` = "heard", `sleeptalk_done`, `{at: 302}`, (`timer chapter` ≥ 540 or loop ≥ 1) | `set mem_0100 true`; `run hc_0200` |
| h01_cap | condition | cs | hour = 01:00, `timer chapter` ≥ 840 | if `call_0110` = "none" → set "missed"; `set phone_ringing false`; `run hc_0200` |
| reactions | hotspot … | ∞ | §3 "R 30" | hall/office/laundry/b1/st looks; `h_off_keyboard_empty` at 01:00 → `note N_HOOK_EMPTY` (after `key_4f` = taken: subtitle); `h_lostfound_coat` → `set coat_seen true`, `note N_COAT`; `h_carving` → `set xu_char_known true`, `note N_CARVING`; `h_bunktags_read` → `note N_BUNKTAGS`; `h_st_gate4f_dust` → `note N_DUST_PRINTS`; `h_st_gate` → `sound DR_CHAIN_RATTLE at {270,0,1}` + subtitle (4F: "锁着。还多了一把锁。" ; with the key the unlock is the exit); `h_book_row6` (hour < 04:44) → `xu_name_heard` ? subtitle "你知道她叫什么，可笔尖落不下去。" : subtitle "六号，空着。"; `h_off_tally` → `sound GS_TALLY_CLICK`; `h_hall_padlock` → trigger id `h01_padlock` (∞, when not `end1_door`): `sound DR_CHAIN_RATTLE at {180,0,1}` + subtitle "锁着。链子缠了好几道。"; `h_glass_look` (hour ≠ 02:00) → subtitle by hour; `h_off_mic`, `h_off_drawer`, `h_off_curtain`, `h_hall_window` only for hour < 04:44 (60 owns 04:44). Trigger ids for reactions: `h01_r_<hotspot suffix>` (e.g. `h01_r_off_coat`); 10 uses `h23_r_…`, 20 `h00_r_…`, 50 `h03_r_…`, 60 `h44_r_…` |
| nudge*_0100, dev.01:00 | (sequences) | | | §4.4 |

### 5.5 `40_h0200.json` (STORY-LATE): 02:00 查寝

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h02_chapter | chapter 02:00 | | | `tension set 0.6`; `chat GC_DEL_0200` (queued) |
| h02_knock | condition | cs | hour = 02:00, `{at: 302}`, not `knock_done` | `run knock_0200` |
| h02_knock_loop | condition | ∞ bg | `knock_below`, `timer knock` ≥ 12 | `timer knock`; per location: 302 / c3 → `sound GS_KNOCK_XU_GLASS at {0,−70,12} occlusion 0.8` (with `beacon_loud`: occlusion 0.4, gain 1.4); st floor ≥ 3 → el −70; floor 2 → el −45 occlusion 0.5 plus `sound DR_GLASS_DOOR_RATTLE` and `effect shake dur 0.4 strength 0.2`; hall views → nothing (the arrival trigger stops it) |
| h02_hall_arrive | enterLocation hall | | hour = 02:00, `knock_below`, `frontdoor_0200` = "heard" | `set knock_below false`; `set glass_ready true`; `set pipes_off true` |
| h02_hall_leave_pipes | leaveLocation hall | ∞ | hour = 02:00, `glass_ready` | `set pipes_off false` (polish round 3: the pipes come back while the glass is still waiting and the player is elsewhere) |
| h02_hall_return_pipes | enterLocation hall | ∞ | hour = 02:00, `glass_ready` | `set pipes_off true` |
| h02_glass | enterView C_GLASS | cs | hour = 02:00, `glass_ready` | `set glass_ready false`; `run glass_0200` |
| h02_reenact | cctvFeed ch1_live | bg | hour = 02:00, not `reenact_done` | `set reenact_done true`; `set cctv_1999 true`; `wait 1.5`; `say X08`; `wait 2`; `set cctv_1999 false` |
| h02_key | hotspot h_off_key4f | | hour ≥ 02:00, `key_4f` = "board" | `set key_4f "taken"`; `sound DR_KEYS_JINGLE at {270,0,1}`; `subtitle "四楼。钥匙牌磨得发亮。"` |
| h02_key_b | hotspot h_keyboard_key4f | | same | same |
| h02_glass_look | hotspot h_glass_look | ∞ | hour = 02:00, not `glass_ready` | subtitle |
| h02_chat_0217 | minute 197 / 02:00 | | | `chat GC_0217` |
| h02_gate | condition | cs | hour = 02:00, (`key_4f` = "taken" or `frontdoor_0200` = "answered" or `frontdoor_0200` = "silent"), `lying`, (`timer chapter` ≥ 420 or loop ≥ 1) | `set mem_0200 true`; `run hc_0300` |
| h02_cap | condition | cs | hour = 02:00, `timer chapter` ≥ 840 | `set knock_below false`; `run hc_0300` |
| nudge*_0200, dev.02:00 | (sequences) | | | §4.4 |

`knock_0200`: `set pipes_off true` → `tension set 0.8` → the drain: `set hold_1 true`, `wait 2`, `set hold_2 true`,
`wait 2`, `set hold_3 true`, `wait 2`, `set hold_5 true`, `wait 2` (8 s; only the shiver, the player's breath and
heart remain) → `set frost_creep true`, `sound GS_FROST_CREEP at {0,−30,3}` → (polish round 2) 6 s of `AMB_TAPE_HISS`
and echo-less `FS_1999_COTTON` steps approaching the door, with 「门缝底下的光整整齐齐。没有影子，没有脚。」 for a player on
`V_302_DOOR` / `C_DOORGAP` → `set knock_active true` →
`sound GS_KNOCK_CHECK at {0,0,2} occlusion 0.5` → `say Y01` → if `{at: V_302_DOOR}` `playClip S_HANDLE layer overlay`
else `sound DR_HANDLE_TURN at {0,0,2}` → `say R13` → `chat G3_0200_A`, `chat G3_0200_B` → `choice` timeout 20 [开门 →
`set knock_active false`, `run erase_door0200`, `set glimpse_1999 true`, `goto V_C_WEST style cut`, `say Y03`, `wait 4`,
`set glimpse_1999 false`, `goto V_302_DOOR style cut`] [不开 → `set door_0200 "refused"`, `say Y02`, `set
xu_name_heard true`, `sound FS_1999_COTTON at {0,0,2} to {270,0,25} move 12 reverb 0`, `sound GS_KNOCK_CHECK at
{280,0,8} occlusion 0.6 gain 0.6`, `wait 4`, same at {270,0,16} gain 0.35, `wait 4`, same at {265,0,25} gain 0.15]
onTimeout = 不开 → `chat G3_0201` → `set knock_active false` → `silence 3` → `sound GS_KNOCK_XU_GLASS at {0,−70,12}
occlusion 0.8` → `set frontdoor_0200 "heard"`, `set knock_below true`, `timer knock`, `set prints_forming true` →
`set hold_1 false` … `set hold_5 false`, `set frost_creep false` → `set knock_done true` → `set pipes_off false`.

`glass_0200`: `silence 6` → `jumpScare id JS2 image assets/img/c_glass_palms.webp sound GS_PALM_SLAM` with `fallback
[set palms_bloom true, sound GS_KNOCK_XU_GLASS at {180,0,1} fadeIn 10, wait 10]` → `if setting jumpScares = true →
set palms_bloom true` → `sound DR_CHAIN_RATTLE at {180,0,1}` → `tension set 0.9` → `wait 2` → `set palms_bloom false`
(the prints melt: the variant's 6 s fade) → `say X03` → `choice` timeout 8 [嗯，三〇二的 → `set frontdoor_0200
"answered"`, `say X04`, `set xu_name_heard true`, `say X05`, `say X06`, `choice` timeout 10 [把手贴在玻璃上 → `set
palms_melt true`, `wait 6`, `set palms_melt false`] [算了 → `[]`] (inner timeout = 算了)] onTimeout → `set
frontdoor_0200 "silent"`, `sound GS_SHIVER_BREATH at {180,0,0.6} occlusion 0.6`, `wait 4`, `stopSound GS_SHIVER_BREATH`
→ `tension set 0.6` → `set pipes_off false`. The silent option is the timeout (no 不出声 chip; DESIGN: "Silent: only
her breathing, then nothing").

### 5.6 `50_h0300.json` (STORY-LATE): 03:00

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h03_chapter | chapter 03:00 | | | `tension set 0.6`; `chat GC_DEL_L_0300` if loop ≥ 1 (queued) |
| h03_lhx_0302 | minute 242 / 03:00 | | | `chat PL_0302_A`; `wait 2`; `chat PL_0302_B` |
| h03_lhx_0304 | minute 244 / 03:00 | | | `chat PL_0304` |
| h03_invite | condition | | hour = 03:00, `{at: 302}`, `toilet_real` = "none" | `run invite_0300` |
| h03_sunting | condition | | hour = 03:00, `{at: 302}`, erasure ≥ 1, not `rec_sunting`, `toilet_real` ≠ "none" | `say R18`; `choice` timeout 10 [是我 → `run recover_sunting`] [算了 → `[]`] |
| h03_r20 | dwell 302 after 40 | bg | hour = 03:00 | `say R20` |
| h03_out_chat | condition | | hour = 03:00, minute ≥ 245, not `{at: 302}`, erasure < 3 | `chat PS_0305`; `wait 20`; erasure ≥ 1 → `chat PS_0306_A_E` else `chat PS_0306_A`; `wait 4`; `chat PS_0306_B` |
| h03_confession | minute 250 / 03:00 | | | `set confession_sent true`; `chat PL_CONF_01` … `PL_CONF_11` (queued until 2 bars) |
| h03_conf_read | chatOpen P_LHX | ∞ | `confession_sent`, (`{signal: {gte: 2}}` or `confession_forced`) | `set confession_read true` |
| h03_call_0333 | minute 273 / 03:00 | bg | `call_0110` = "missed" | `set phone_ringing true`; `timer ring` (reuses 30's `h01_ring` placement trigger, which only reads `phone_ringing`) |
| h03_pickup | hotspot h_off_phone | ∞ cs | hour = 03:00, `phone_ringing` | `run phone_call_1999` |
| h03_chain_drop | condition | | hour = 03:00, `timer chapter` ≥ 720, not `gate_4f_open` | `run chain_drop` |
| h03_lap3 | flag loop4f_lap | ∞ bg | `loop4f_lap` = 3, not `loop4f_broken` | `set pipes_off true`; `silence 4`; `sound GS_KNOCK_XU_WOOD at {90,0,6}`; `tension set 0.7` |
| h03_warm_lap | flag loop4f_lap | | `loop4f_lap` = 1, `bed6_warmed` | `note N_4F_OPEN` |
| h03_4f_broken | flag loop4f_broken | | `loop4f_broken` | `set pipes_off false`; `tension set 0.6` |
| h03_414 | enterLocation 414 | | | `tension set 0.5` (the grief dip) |
| h03_basin | dwell 414 after 45 | | hour = 03:00 | if `{at: V_414_LEFT}` → `playClip S_BASIN layer overlay wait false`; `sound OB_ENAMEL_BASIN at {90,30,2.5}`; `set basin_down true` |
| h03_tin | hotspot h_desk6_drawer | | | `set record_found true`; `set record_held true`; `sound OB_TIN_OPEN`; `tension set 0.5` |
| h03_step_out | enterView V_4F_EAST | cs | `js3_pending` | `set js3_pending false`; `run hc_0444` |
| h03_roof | enterLocation roof | bg | hour ≥ 03:00 | `chat GC_DEL_DAO_1999` … `GC_DEL_DAO_2018` with `wait 0.4` between, then `chat GC_DEL_ROOF_414`; if not `confession_sent` → `set confession_sent true` + the PL_CONF burst |
| h03_cap | condition | cs | hour = 03:00, `timer chapter` ≥ 840 | `run hc_0444` |
| reactions | hotspot … | ∞ | §3 "R 50" | 4F/414/roof looks; `h_roofedge_rect` → `note N_ROOF_RECT`; `h_414_mug`/`h_desk6_mug` → "冰的。" ; `h_textbox_cutout` → subtitle; `h_4f_barrier` → "危房。过不去。" |
| nudge*_0300, invite_0300, chain_drop, dev.03:00 | (sequences) | | | §4.4 |

`invite_0300`: `set xy_out true` → `say R11` → `choice` timeout 15 [陪她去 → `set toilet_real "went"`, `goto V_WC_STALLS
style fade`, `set xy_in_stall true`, `wait 2`, `say R12`, `set xu_name_heard true`, `wait 2`, `set xy_in_stall false`,
`goto V_302_RIGHT style fade`, `set xy_out false`] [不去 → `set toilet_real "refused"`, `sound FS_SLIPPERS_PASS at
{0,0,3}`, `sound DR_DORM_CLOSE at {0,0,3}`] onTimeout = 不去. (In the refused branch 王小雨 stays out for the rest of
03:00: `xy_out` remains true.)

### 5.7 `60_h0444.json` (STORY-LATE): 04:44

| id | on / target / after | flags | when | does |
|---|---|---|---|---|
| h44_chapter | chapter 04:44 | cs | | `clock mode realtime rate 3.3333`; `set gate_4f_open true`; `set loop4f_straight true`; `set loop4f_broken true`; `jumpScare id JS3 sound M_EXERCISE` (no image → white flash) with `fallback [set js3_pulse true, sound M_EXERCISE pa fadeIn 8, wait 8]`; `if scares on → sound M_EXERCISE pa gain 0.6, set js3_strobe true, wait 0.4, set js3_strobe false, wait 0.6, set js3_strobe true, wait 0.4, set js3_strobe false`; `say VX01 wait false`; `wait 10`; `stopSound M_EXERCISE fade 3`; `set js3_pulse false`; `tension set 0.9`; if not `record_held` → `set late_route true`, then `{signal ≥ 2}` ? `chat GC_DEL_0444_414` : `note N_Q_414`; `set confession_forced true`; `chat PL_CONF_01 … _11 force` (each); `chat GC_DEL_0444` (queued) |
| h44_han_door | minute 345 / 04:44 | bg | | in the hall or office → nothing (no encounter); else `set han_at_door true`; `timer han_door`; `run han_rattle_0444` (per location: st/c3/302 → `DR_CHAIN_RATTLE at {0,−80,15} occlusion 0.8` + `DR_KEYS_JINGLE`); `wait 18`; again while `han_at_door`; `wait 18`; `set han_at_door false`; stop `timer han_door` |
| h44_han_door_end | condition | | `han_at_door`, `timer han_door` ≥ 37 | `set han_at_door false`; stop `timer han_door` (polish round 2: a save and continue inside the 36 s, which drops the running waits, cannot leave her at the door) |
| h44_han_early | enterLocation hall | | `han_at_door` | `cancel h44_han_door`; `set han_at_door false`; stop `timer han_door`; `sound DR_CHAIN_RATTLE at {180,0,4} gain 0.45`; `DR_CURTAIN_RINGS` far, occluded; `subtitle "链子还在晃。"` (no shake since polish round 2) |
| h44_chat_0445 | minute 345 / 04:44 | | erasure < 3 | `chat G3_0445_A`; `wait 1`; `chat G3_0445_B` |
| h44_chat_0446 | minute 346 / 04:44 | | erasure < 3 | `chat G3_0446` |
| h44_sunting | condition | | hour = 04:44, erasure ≥ 2, erasure < 3 | `chat PS_0444 force` |
| h44_call_c01 … _c05 | minute 347, 351, 355, 360, 364 / 04:44 | bg | not `writing`, not `name_written` | `sound EL_PA_CRACKLE pa`; `say C0n wait false`; `run book_choice` |
| h44_row6 | hotspot h_book_row6 | ∞ | hour = 04:44, not `name_written`, not `writing_closed` | `choice` timeout 20 [照着写 → `record_held` ? `run write_name` : `run write_from_memory`] [放回去 → `[]`] |
| h44_row6_closed | hotspot h_book_row6 | ∞ | hour = 04:44, (`name_written` or `writing_closed`) | subtitle |
| h44_curtain | hotspot h_off_curtain | ∞ | hour = 04:44, not `v13_done`, not `writing_closed` | `say V13 wait false`; `choice` timeout 3.6 [三〇二的 → `set v13_done true`] onTimeout → `stopSound V13` |
| h44_curtain_after | hotspot h_off_curtain | ∞ | hour ≥ 04:44, not `v13_playing`, ((`true_silence` and (`v13_done` or `writing_closed`)) or hour = 05:30) | subtitle "帘子后面没有声音了。" |
| h44_curtain_radio | hotspot h_off_curtain | ∞ | hour = 04:44, not `v13_playing`, not `true_silence`, (`v13_done` or `writing_closed`) | subtitle "帘子后面，收音机还沙沙地响着。" (polish round 3: the radio plays until the name is written) |
| h44_window / h44_mic / h44_drawer | hotspot h_hall_window / h_off_mic / h_off_drawer | ∞ | hour = 04:44 | subtitles (the empty chair and the red light; the knock comes from inside the drawer) |
| h44_close | minute 385 / 04:44 | | | `set writing_closed true`; if `{at: office}` → `sound DR_CURTAIN_RINGS at {270,0,3}`, and if `name_written` → `say V15` |
| nudge*_0444, book_choice, write_name, write_from_memory, dev.04:44 | (sequences) | | | §4.4 |

### 5.8 `70_h0530.json` (STORY-LATE): 05:30

| id | on / target | flags | when | does |
|---|---|---|---|---|
| h53_chapter | chapter 05:30 | cs | | `clock mode beats`; `hold 390`; `cancel h44_call_c01` … `c05`; `stopSound C01` … `C05`; if not `name_written` and erasure < 3 → `run end_3` (no bell: ending 3); else → `card 五点半 / 起床铃` → `run rollcall_0530` → `run eval_0530` |

`rollcall_0530`: `sound EL_SCHOOL_BELL` (scares off: `fadeIn 2`) → `set lights_out false` → `set dawn true` → `sound
OS_TUBE_CLUNK_ON` → `sound OUT_BOILER_START at {0,−60,10}` → `tension set 1.0` → `run pa_real_open` → `say V16` →
`say V03`, `say R01` → `say V04`, `say R02` → `say V05`, `say R03` → if erasure ≥ 3: `say V21` (周宁 is not called)
→ else: `say V06` → `choice` (no timeout) [答到 → `stopSound V09`, `say ZN01`, `set rollcall_0530 "answered"`] [不出声 →
`stopSound V09`, `set rc0530_silent_once true`, `say R22`, then a second `choice` (no timeout) with the same reprompt
[答到 → answered as above] [不出声 → `set rollcall_0530 "silent"`, `run erase_rc0530`, `wait 2`, `say V21`]] with
`reprompt { every 8, actions [say V09, inc rc0530_wait, if rc0530_wait = 2 → say R22] }` → `say V07`, `say R04`.

### 5.9 `80_endings.json` (STORY-LATE)

`eval_0530`: erasure ≥ 3 → `run end_2`; else `name_written` → `run end_1`; else → `run end_3`.

| Sequence | Does |
|---|---|
| `end_1` | (the roll) `stopSound AMB_RADIO_COUNTY`, `set pipes_off true`, `silence 8` (her breathing on the mic: V17 carries the breath), `say V17`, `say X09`, `say V19`, `tension set 0.2`; then `run end_1_door` |
| `end_1_door` | `goto V_HALL_WINDOW style black`; `effect fadeIn`; `set end1_keys true`; `sound DR_SERVICE_WINDOW at {270,0,2}`; `sound DR_KEYS_JINGLE at {270,0,1.5}`; `wait 1.5`; `say V20`; `set end1_door true` (the player now turns to the doors and taps the padlock; the sequence ends here, the game is not in a cutscene) |
| `end_1_out` | (trigger `end_padlock`) `sound GS_CHAIN_DRAW at {180,0,1}`; `set chain_off true`; `wait 2`; `playClip SC_FRONTDOOR`; `set doors_open true` (OUT_WIND_RETURN is the clip's cue); `wait 3`; `goto V_EXT_PORCH style cut`; `set end1_ext true`; `sound FS_SNOW_CRUNCH at {180,0,2} gain 0.4` then at dist 4, 7, 11, 16 with `wait 1.2` between (the prints forming: sound only, D-PRINTS); `set end1_mother true`; `wait 3`; `say M01`; `wait 1`; `say X10`; `sound OS_TUBE_CLUNK_ON at {0,20,6}` ×6 with el 20→60 and `wait 0.5` between; `wait 2`; `run end_1_coda` |
| `end_1_coda` | `goto V_302_RIGHT style fade`; `set end1_coda true`; `sound M_END_THEME`; `wait 2`; `say R23`; `wait 2`; `phone open app chat thread G_CLASS`; `chat GC_DEL_DAO_END force`; `wait 1.5`; `set del_left true`; `chat GC_DEL_LEFT force`; `wait 2`; `chat GC_0532_A force`; `wait 1.5`; `chat GC_0532_B force`; `wait 1.5`; `chat GC_0533 force`; `wait 2.5`; `chat GC_0602_A force`; `wait 2`; `chat GC_0602_B force`; `wait 4`; `phone open false`; `goto C_RULES_HALL style fade`; `wait 5`; `ending counted` |
| `end_2` | (after the roll in `rollcall_0530`) if `name_written`: `silence 8`, `say V17`, `say X09`, `say V23`; else `say V22`; then `run end_2_morning` |
| `end_2_morning` | `set ending2 true`; `goto V_302_RIGHT style fade`; `set end2_morning true`; `sound OB_SUITCASE_WHEELS at {0,0,3}`; `wait 2`; `say R25`; `wait 2`; `chat G3_END2_KICK force`; `phone open app chat thread G_302`; `wait 4`; `phone open false`; `cctv open feed ch2_morning`; `wait 7`; `cctv open false`; `ending erased variant` "b" if `name_written` else "a" (two `if` branches) |
| `end_3` | `say V24`; `wait 2`; `say X01_FAINT`; `wait 1`; `say A02`; `run zn_line`; `phone open app home`; `time minute 300`, `wait 0.15`, `time minute 200`, `wait 0.15`, `time minute 100`, `wait 0.15`, `time minute 0`, `wait 0.15`, `time minute -10`, `wait 0.5`; `phone open false`; `set lights_out false`; `sound OS_TUBE_CLUNK_ON`; `wait 0.4`; `ending loop` |

Triggers in 80: `end_padlock` (hotspot h_hall_padlock, cs, when `end1_door`, not `chain_off`) → `run end_1_out`.

`game.endings` (REGISTRY writes them; texts are DESIGN §8 verbatim):
- `counted`: heading 应到六人; lines: `{text "一九九九年一月二十日　三〇二　应到六人　实到六人", hand han, color #27408b, write true}`,
  "许静，县第一中学高三（2）班学生。", "一九九九年一月二十日夜，她去给发烧的室友拿药，回来时，宿舍楼的大门已经上了锁。",
  "她在门外等了一夜，她以为门会开。", "第二天早上，人们在门口找到了她。", "这件事从来没有被记下来。", "现在记下了。",
  "七号楼于二〇一九年三月拆除。" (the long paragraph is split at its sentences, D-ENDTEXT)
- `erased.a`: heading 查无此人; "二〇一九年一月二十一日　三〇二　应到四人　实到四人", "周宁？", "查无此人。"
- `erased.b`: heading 查无此人; "二〇一九年一月二十一日　三〇二　应到五人　实到五人", "她被点到了。你没有。"; `voice` X11, `voiceAt` 5
- `loop`: heading 又是熄灯; "应到六人，实到五人。", "又一个大寒。"

### 5.10 `90_loop.json` (STORY-LATE)

`zn_line`: pick the first line, in this order, whose "missing" test holds and which is not yet written; set its flag.
If none is missing, set the first unwritten flag; if all six are written, do nothing.

| Flag | Pencil line (D_RULES `r_zn<n>`) | Missing when |
|---|---|---|
| zn1 | 「点名一定答到。」 | `rollcall_2300` ≠ "answered" or `elog_rc0530` |
| zn2 | 「先数呼吸，再下床。」 | `toilet_fake` = "followed" or fewer than 4 of `breath_1/2/3/5` |
| zn3 | 「两点有人敲门，别开。那是一九九九年的。」 | `door_0200` = "opened" |
| zn4 | 「四一四，第六张桌子，饼干盒。」 | not `record_found` |
| zn5 | 「名字要照着她的学籍卡写。」 | not `name_written` |
| zn6 | 「四点四十四，广播叫你，别答应。真点名会响铃。」 | `count_calls_answered` ≥ 1 |

| id | on / target | flags | when | does |
|---|---|---|---|---|
| loop_chat_2252 | minute −8 / 23:00 | | loop ≥ 1 | `chat G3_2252_LOOP` |
| loop_del_0000 | chapter 00:00 | | loop ≥ 1 | `chat GC_DEL_L_0000` (你还在。, queued before the 00:00 burst); `set gate_4f_open true` (the 4F chain is loose from 00:00) |
| loop_echo_1 | minute 100 / 00:00 | bg | loop = 1 or loop ≥ 3, any of `{at: 302}` `{at: c3}` | `sound AMB_TAPE_HISS gain 0.3`; `sound FS_GIRLS_RUN at {90,−20,10} reverb 0`; `say E01`; `wait 1`; `say E02`; `stopSound AMB_TAPE_HISS fade 2` |
| loop_echo_2 | chapter 03:00 | bg | loop = 2 or loop ≥ 3 | `wait 4`; `sound EL_PA_CRACKLE pa`; `say X12` |

The far 01:10 ring for loop ≥ 3 is inside 30's `h01_ring` (one place for the ring logic).

---
## 6. Documents (REGISTRY: `content/docs/<id lower>.json`, one doc per file)

### 6.1 Hands (`game.hands`)

| id | font | look | used for |
|---|---|---|---|
| print | NotoSerifSC | black toner | school print, forms, the timetable, clippings, forum screen text, labels |
| book | NotoSerifSC | `fx ["offset"]`, color #141210 (8 % darker), sits low | the book's printed lines 插八/七/六 |
| han | LongCang | blue ballpoint #27408b, heavy | 韩桂芝: rules, duty log, red notebook, slip, tag, tonight's book, the 1999 page |
| cheng | XiaolaiSC | graphite #5a5a5a, `fx ["tape","pencil"]` | 程露's tape lines |
| xu | LXGWWenKai | faint pencil rgba(60,60,70,0.45) on the rules; graphite rgba(50,50,60,0.85) on her own papers | 许静 |
| zn | LXGWWenKai | graphite #3a3a3a, size 1.05, `fx ["tape","pencil"]` on the rules | 周宁 (loop lines, 错题本, the correction in the book, notes) |
| girls | MaShanZheng | pencil / ballpoint | 1999 roommates (414 wall, ladder carving, calendar, countdown), the 1996 clerk, the letter writer |
| du | ZhiMangXing | red #b0302a (the 1999 page), black (the forged form) | 杜建国 |
| pang | LiuJianMaoCao | black fountain pen | 庞大夫 (the envelope) |

### 6.2 Document list

| id | title (Chinese) | paper | hands | keep / section | sample | opened from | source |
|---|---|---|---|---|---|---|---|
| D_RULES | 宿舍守则 | laminated | print han cheng book xu zn | keep / rules | — | C_LOCKER `h_locker_rules` | DESIGN §4.2, §8.3 |
| D_RULES_PHOTO | 宿舍守则（二十三点拍的） | photo | print han cheng book xu zn | (Notes via note id D_RULES_PHOTO, D-PHOTO) / rules | — | Notes | DESIGN §4.1 (the 23:00 photo) |
| D_BOARD_RULES | 走廊公告栏：宿舍守则（复印件） | plain | print | keep / rules | — | C_BOARD | §4.1 clean copy |
| D_RULES_HALL | 门厅：宿舍守则 | plain | print, han (coda strike) | keep / rules | — | C_RULES_HALL | §4.1, §8.1 coda |
| D_TIMETABLE | 补课作息时间表 | plain | print | keep / files | — | C_BOARD | §4.4 evidence (班主任查寝22:40 · 宿管点名23:00 · 宿管查寝23:30; 年级主任 马卫东). As built: 补课 runs 一月十四日至一月二十一日, issued 二〇一九年一月十二日; the day starts "5:30　起床　宿管点名 / 6:00—6:30　早操" |
| D_BOARD_1999 | 量化考核表 | ledger | print, du | no | — | C_BOARD (lap 1) | §7.2 lap 1 |
| D_NOTICE_1999 | 通报批评（草稿） | old | print | no | — | V_C_DOOR (lap ≥ 2) | §7.2 lap 2 |
| D_LEADERS | 历任校领导 | plain | print | keep / files | — | C_LEADERS | §4.4 韩A ⑤ |
| D_SLIP | 窗上的纸条 | plain | han | keep / files | han | C_SLIP | §2.3 |
| D_DUTYLOG | 值班记录 | ledger | han | keep / files | han | V_OFF_DESK `h_off_log` | §7.3 duty log (page 1 tonight + "又是六个"; pages 2–5: 一月二十日 of 2018, 2012, 2005, 2000, each with "六个" in the margin) |
| D_BOOK | 点名册 | ledger | han, zn | keep / files | — | C_BOOK `h_book_page` | §7.3 (row 6 "六　（空）", 实到五 pre-written); `when name_written` blocks add the correction in zn |
| D_ARCHIVE_JAN99 | 一九九九年一月查寝记录（重抄） | ledger | han | keep / files | — | C_ARCHIVE | §1.4 ③, §7.3 (one pen, 302 lists five) |
| D_DEC98 | 一九九八年十二月查寝记录 | ledger | han | keep / files | — | C_ARCHIVE | §7.3 (line 6 scraped; a `lightOnly` block "言" faint) |
| D_TRANSFER | 转学申请 | form | print, du | keep / files | — | C_ARCHIVE | §1.4 ① (signed 徐静, 一九九八年十二月); the 学校意见 stamp is 县第一中学教务处 (学籍 and transfers), the rules are signed by the 政教处 |
| D_XUEJI | 学籍卡 | card | print, girls (clerk), xu (本人签名), print red stamp | keep / files | xu | C_TIN | §7.5 |
| D_PAGE99 | 撕下来的一页 | ledger | han, du (red), han faded (later lines) | keep / files | — | C_TIN | §7.5 |
| D_NOTE | 纸条 | old | xu | keep / files | xu | C_TIN | §7.5 |
| D_ENVELOPE | 药袋 | card | pang | keep / files | — | C_TIN | §7.5 |
| D_REDNOTE | 红本子 | old | han | keep / files | — | C_TIN | §7.5 (21 pages: 1999, 2000–2018 one page each with six names and 许静 struck (`strike: true`), the 2001/2003/2005/2012 lines, last page 2019) |
| D_CLIPPING | 县报剪报 | old | print | keep / files | — | C_TIN | §1.4 ⑦ (21 January 1999: the school passed the inspection) |
| D_ESSAY | 作文本《我的名字》 | lined | xu (graphite) | keep / files | xu | C_TEXTBOX | §7.5 |
| D_LETTER | 许静妈妈的信 (not 妈的信, which reads as the curse 妈的) | old | girls | keep / files | — | C_TEXTBOX | §7.5; ends "（村小学王老师代笔）" |
| D_FORUM | 【七号楼】给以后住302的学妹 | screen | print | keep / files | cheng | chat G3_0020_DOC | §7.2 forum post |
| D_CUOTI | 错题本 | lined | zn | keep / files | zn | C_DESK4 | §4.3 (a few physics corrections in her hand) |
| D_WALL | 四一四的墙 | plain | girls | keep / files | — | C_414_WALL | §7.5 wall lines |

Every kept doc's first page starts with `{ "text": "记得", "hand": "zn", "align": "right", "size": 0.8, "when": { "remembered": "<doc id>" } }`.

### 6.3 D_RULES block ids (binding: pencil marks and comparisons key on them)

| Block id | DESIGN | hand / fx | when | markable |
|---|---|---|---|---|
| r_cheng0 | 程露 header (页顶) | cheng, tape+pencil | — | no |
| r_title, r_rev | title, （二〇〇三年九月修订） | print | — | no |
| r_p1 … r_p4 | 印一 … 印四 | print | — | yes |
| r_pnote | 以上各条…扣分。 | print | — | no |
| r_sign1, r_sign2 | 县第一中学政教处 / 校长　杜建国 | print, right | — | no |
| r_footer | 【红色页脚】 | print #b0302a | — | yes |
| r_hanA, r_hanB, r_hanC | 韩A, 韩B (with a second positioned block `r_hanB_ul` "══════" under it), 韩C | han | — | yes (not `r_hanB_ul`) |
| r_hanA_emb, r_hanC_emb | embossed echo of the first clause | han rgba(39,64,139,0.25), fx emboss | `lightOnly` | no |
| r_cheng1 … r_cheng5 | 程一 … 程五 | cheng | — | yes |
| r_count8, r_count7, r_count6 | 插八, 插七, 插六 (positioned below/overlapping the signature, in that order) | book | `line_count8` / `7` / `6` | yes |
| r_xu1 | 许一 | xu | `line_xu1` | yes |
| r_xu2 / r_xu2s | 许二 clean / smeared (`fx ["smear"]`) | xu | `line_xu2` and not / and `bed6_curtain_pulled` | yes |
| r_xu3 | 许三 | xu | `line_xu3` | yes |
| r_zn1 … r_zn6 | §5.10 lines | zn | `zn1` … `zn6` | yes |

D_RULES_PHOTO: the same text without ids (not markable), book and 许 lines conditioned on `photo_*`, zn lines on
`zn<n>`. D_BOARD_RULES / D_RULES_HALL: print blocks only (title, revision, 一–四, the note, signature, footer);
D_RULES_HALL's footer block has a twin with `strike: true` and `when end1_coda` (and the plain one `when not end1_coda`).

**Comparison triggers** (`sys_cmp_*` in 00_systems; target `"<block>|<sample doc>"`):

| id | target | does |
|---|---|---|
| sys_cmp_xu1 | r_xu1\|D_ESSAY | `note N_CMP_XU` |
| sys_cmp_xu2 | r_xu2\|D_ESSAY | `note N_CMP_XU` |
| sys_cmp_xu3 | r_xu3\|D_ESSAY | `note N_CMP_XU` |
| sys_cmp_xu1n, sys_cmp_xu2n, sys_cmp_xu3n | r_xu1 / r_xu2 / r_xu3 \| D_NOTE | `note N_CMP_XU_NOTE` |
| sys_cmp_xu1x, sys_cmp_xu2x, sys_cmp_xu3x | r_xu1 / r_xu2 / r_xu3 \| D_XUEJI | `note N_CMP_XU_XUEJI` |
| sys_cmp_hanA | r_hanA\|D_DUTYLOG | `note N_CMP_HAN` |
| sys_cmp_hanC | r_hanC\|D_DUTYLOG | `note N_CMP_HAN` |
| sys_cmp_cheng4 | r_cheng4\|D_FORUM | `note N_CMP_CHENG` |
| sys_cmp_count6 | r_count6\|D_DUTYLOG | `note N_CMP_BOOK` |

---

## 7. Chat (REGISTRY: `content/chat.json`)

### 7.1 Threads and members

| Thread | name | count / variants | members (id · name · minSignal · extras) | history |
|---|---|---|---|---|
| G_CLASS | 高三（3）班 | 48; `{when del_joined, count 49}`, `{when del_left, count 48}` | me 周宁 · lhx 刘红霞 1 · zym 赵一鸣 1 · zh 张浩 1 · ljy 李佳怡 1 · wxy 王小雨 1 · st 孙婷 1 · mxl 马晓蕾 1 · del 该用户已注销 2 (`deleted: true`, `card ["加入时间：一九九九年一月二十日","注销时间：一九九九年一月二十一日"]`) | GC_2241 |
| G_302 | 302小窝 | 5 | me 周宁 (variants: `{when erasure ≥ 1, name 周□}`, `{when ending2, name 该用户已注销, deleted true, card ["注销时间：二〇一九年一月二十一日"]}`) · ljy 李佳怡 1 · wxy 王小雨 1 · st 孙婷 1 · mxl 马晓蕾 1 | G3_2248_A, G3_2248_B |
| P_MOM | 妈妈 | — | me · mom 妈妈 1 | — |
| P_ST | 孙婷 | — | me · st 孙婷 1 | — |
| P_LHX | 刘红霞 | — | me · lhx 刘红霞 1 | — |

The player is always `me`. The deleted account is `del` in G_CLASS only.

### 7.2 Message id convention

`<thread code>_<HHMM>[_<A|B|C…>]` with codes GC (G_CLASS), G3 (G_302), PM (P_MOM), PS (P_ST), PL (P_LHX). Same-minute
order: `_A`, `_B`, … Player replies: `<code>_<HHMM>_ME<n>`. Branch alternates: suffix `_S` (silent branch), `_E`
(erasure branch), `_LOOP`. The deleted account: `GC_DEL_<tag>` (fixed 1999 `time`). System lines: `system: true`.
Every scripted message carries an explicit `time` (DESIGN's time; 1999 stamps for `del`).

### 7.3 Messages (texts are DESIGN §7 / §8 / §10 verbatim)

| id | thread · from | time | text / notes |
|---|---|---|---|
| GC_2241 | G_CLASS · lhx | 22:41 | 【通知】明早七点半数学周测，考完统一离校。住七号楼的同学晚上注意安全，有事找宿管韩阿姨。 |
| GC_2300_DELJOIN | G_CLASS · del, system, minSignal 1 | 1999年1月20日 23:00 | “该用户已注销”加入了群聊 |
| GC_2301_A | G_CLASS · zym | 23:01 | ？？？谁拉的 |
| GC_2301_B | G_CLASS · zh | 23:01 | 这号注销了还能进群？ |
| GC_2302 | G_CLASS · lhx | 23:02 | 可能是系统问题，别乱点。早点睡。 |
| G3_2248_A | G_302 · ljy | 22:48 | 十一点熄灯 别磨蹭 这礼拜再扣分流动红旗就没了 |
| G3_2248_B | G_302 · st | 22:48 | 楼都快拆了还流动红旗[捂脸] |
| G3_2251 | G_302 · mxl | 22:51 | 6号床那边又漏风 我拿胶带粘了粘 |
| G3_2252_LOOP | G_302 · mxl | 22:52 | 我做了个梦，梦见咱们屋点了一宿名 |
| PM_2255 | P_MOM · mom | 22:55 | 宁宁睡了没 明天考完你爸去车站接你 晚上别乱跑 |
| G3_2302_A | G_302 · st | 23:02 | ？？？刚才谁答了两遍 |
| G3_2302_B | G_302 · wxy | 23:02 | 不是我！！！ |
| G3_2303 | G_302 · st | 23:03 | 最后那声是从窗户那边出来的 |
| G3_2303_S | G_302 · ljy | 23:03 | 宁宁你刚才答到那声咋那么哑 |
| G3_2304 | G_302 · mxl | 23:04 | ……是6号床那边 |
| G3_2306 | G_302 · ljy | 23:06 | 别闹了 睡觉 阿姨听见要扣分 |
| G3_2325 | G_302 · ljy | 23:25 | 快查寝了 都在床上吧 |
| G3_2327 | G_302 · st | 23:27 | 老周你人呢 阿姨上楼了 |
| G3_0011 | G_302 · wxy | 00:11 | 你们谁醒着 |
| G3_0012_A | G_302 · st | 00:12 | 我 打游戏呢 |
| G3_0012_B | G_302 · wxy | 00:12 | 我想上厕所 不敢去 |
| G3_0013 | G_302 · st | 00:13 | 叫老周陪你 |
| G3_0014 | G_302 · wxy | 00:14 | 算了我憋着吧 不去了 太冷 |
| G3_0020_DOC | G_302 · wxy | 00:20 | 【七号楼】给以后住302的学妹 · `doc` D_FORUM (no image: card bubble, D-FORUM) |
| G3_0020 | G_302 · wxy | 00:20 | 我表姐给我的 说是她们那届学姐写的 |
| G3_0021 | G_302 · wxy | 00:21 | 你们谁在说话？？我好像听见有人叫老周 |
| G3_0022 | G_302 · st | 00:22 | 你能不能别大半夜发这个 |
| PL_0016_A | P_LHX · lhx | 00:16 | 周宁，你们宿舍今晚几个人？ · replies `[{label "五个，刘老师。", message PL_0016_ME1, actions [chat PL_0016_B]}]` |
| PL_0016_ME1 | P_LHX · me | 00:16 | 五个，刘老师。 · `recalledWhen` erasure ≥ 2 |
| PL_0016_B | P_LHX · lhx | 00:17 | 六号床还空着吧？ · replies `[{label "嗯，放行李呢。", message PL_0016_ME2, actions [chat PL_0016_C]}]` |
| PL_0016_ME2 | P_LHX · me | 00:17 | 嗯，放行李呢。 · `recalledWhen` erasure ≥ 2 |
| PL_0016_C | P_LHX · lhx | 00:17 | ……好。早点睡，别下楼。 |
| GC_DEL_L_0000 | G_CLASS · del | 1999年1月20日 23:30 | 你还在。 |
| GC_DEL_0000_A / _B / _C | G_CLASS · del | 1999年1月20日 23:31 / 23:32 / 23:34 | 三〇二 / 冷 / 门口 |
| G3_0102 | G_302 · st | 01:02 | 老周 宿舍门咋开着 你出去了？ |
| G3_0103 | G_302 · st | 01:03 | 冷死了 回来关门 |
| GC_0130 | G_CLASS · zym | 01:30 | 有人醒着吗 男生楼暖气停了 冻死 |
| GC_0131 | G_CLASS · zh | 01:31 | 七号楼那个看门的阿姨还在吗 我哥说她在那干了二十多年 |
| GC_DEL_0100 | G_CLASS · del | 1999年1月20日 23:41 | 阿姨说给我留门的 |
| G3_0200_A | G_302 · st | 02:00 | 别开！！！ |
| G3_0200_B | G_302 · st | 02:00 | 韩姨从来不敲门 都是从小窗户照一下 |
| G3_0201 | G_302 · st | 02:01 | 你看看几点了 两点 查什么寝 |
| GC_0217 | G_CLASS · lhx | 02:17 | `recalled: true` (text "……" — never shown) |
| GC_DEL_0200 | G_CLASS · del | 1999年1月21日 02:00 | 阿姨 |
| PL_0302_A | P_LHX · lhx | 03:02 | 周宁，你睡了吗 |
| PL_0302_B | P_LHX · lhx | 03:02 | 如果听见有人敲门， |
| PL_0304 | P_LHX · lhx | 03:04 | 没事。睡吧。 |
| PS_0305 | P_ST · st | 03:05 | 老周你到底去哪了 |
| PS_0306_A | P_ST · st | 03:06 | 6号床有人喘气 |
| PS_0306_A_E | P_ST · st | 03:06 | 你床上有人喘气 |
| PS_0306_B | P_ST · st | 03:06 | 你别吓我 |
| PL_CONF_01 … PL_CONF_11 | P_LHX · lhx, minSignal 2 | 03:10 … 03:14 | the eleven lines of DESIGN §10 in order (01 周宁，有件事我憋了二十年。 … 11 对不起。) |
| GC_DEL_DAO_1999 … GC_DEL_DAO_2018 | G_CLASS · del | `<year>年1月20日 23:00` | 到 (twenty messages) |
| GC_DEL_ROOF_414 | G_CLASS · del | 2018年1月20日 23:01 | 四一四 |
| GC_DEL_L_0300 | G_CLASS · del | 1999年1月21日 03:00 | 四楼　四一四　第六张桌子 |
| G3_0445_A | G_302 · st | 04:45 | 广播咋响了？？ |
| G3_0445_B | G_302 · wxy | 04:45 | 广播在喊老周的名字 |
| G3_0446 | G_302 · st | 04:46 | 老周别答应！！那个学姐写了 叫全名别答应 |
| PS_0444 | P_ST · st | 04:47 | 老周 你回我一句 随便啥都行 · replies `[{label "我在", message PS_0444_ME1, actions [run recover_chat]}]` |
| PS_0444_ME1 | P_ST · me | 04:47 | 我在 |
| GC_DEL_0444 | G_CLASS · del | 1999年1月21日 04:44 | 把我写上 |
| GC_DEL_0444_414 | G_CLASS · del | 1999年1月21日 04:44 | 四一四 |
| GC_DEL_N2_0000 / _0100 / _0200 / _0300 / _0444 | G_CLASS · del | 1999 stamps | 冷 / 门口 / 门口 / 四一四 / 四一四 (Tier 2, signal ≥ 2) |
| GC_DEL_N3_0100 / _0200 / _0300 / _0444 | G_CLASS · del | 1999 stamps | 门口 / 门口 / 四一四 / 把我写上 (Tier 3, `force`) |
| GC_DEL_DAO_END | G_CLASS · del | 1999年1月21日 05:30 | 到 |
| GC_DEL_LEFT | G_CLASS · del, system | 05:31 | “该用户已注销”退出了群聊 |
| GC_0532_A | G_CLASS · lhx | 05:32 | 302的同学，都在吧？ (a teacher typing writes 302; the ghost account keeps 三〇二) |
| GC_0532_B | G_CLASS · ljy | 05:32 | 在 都在 |
| GC_0533 | G_CLASS · lhx | 05:33 | ……都在就好。 |
| GC_0602_A | G_CLASS · lhx | 06:02 | 同学们，今天早读前，我想跟大家讲一个人。 |
| GC_0602_B | G_CLASS · lhx | 06:02 | 她叫许静。言午许。 |
| G3_END2_KICK | G_302 · me, system | 05:31 | 你已被移出群聊 |

---

## 8. Notes (REGISTRY: `content/notes.json`)

`game.noteSections`: `rules 守则 · files 文件 · compare 笔迹对照 · breath 呼吸 · q 问题 · album 相册`. All notes use
`hand` zn except `D_RULES_PHOTO` (no hand).

| id | section | title | text (written by REGISTRY in 周宁's voice; questions never give answers) |
|---|---|---|---|
| N_BR_1 | breath | 李佳怡 | 慢，鼻子里轻轻哨响 |
| N_BR_2 | breath | 王小雨 | 快，吸鼻子 |
| N_BR_3 | breath | 孙婷 | 打小呼噜 |
| N_BR_5 | breath | 马晓蕾 | 很轻，吸气时一顿 |
| N_BR_6 | breath | 六号床 | 发抖的呼吸 |
| N_PULL_1 / _2 / _3 / _5 | breath | 李佳怡 / 王小雨 / 孙婷 / 马晓蕾 | a head counted by sight ("在床上，睡着。" etc.) |
| D_RULES_PHOTO | album | 宿舍守则（照片） | 二十三点拍的。 (tapping opens the doc of the same id; the title avoids a doubled banner with the 已拍下 notify) |
| N_PORCH | files | 楼下门口 | 楼下门口的灯亮着，台阶上有个暖壶 |
| N_SLIP6 | files | 门口的拖鞋 | the sixth red pair, frosted |
| N_SLIP_GONE | files | 我的拖鞋 | 我的拖鞋不见了 |
| N_CUP6 | files | 水房的杯子 | 六个杯子。有一个搪瓷缸，上面红漆写着6 |
| N_FOG | files | 镜子 | 雾气上有人写了两个字：楼下 |
| N_HOOK_EMPTY | files | 钥匙板 | 写着四楼的那个钩子是空的。牌子被摸得发亮 |
| N_DUST_PRINTS | files | 四楼门口 | 灰上有鞋印，一直走到铁门跟前 |
| N_COAT | files | 失物招领 | 一件新棉袄，装在化肥袋里。标签上写着：三〇二　许　待领 |
| N_CARVING | files | 梯子上刻的字 | 302　一个不能少　96.9，还有六个名字。许，是言午许 |
| N_BUNKTAGS | files | 床架的牌子 | 七-302-1到6。六张床 |
| N_4F_OPEN | files | 四楼 | 门开着。 |
| N_ROOF_RECT | files | 台阶上 | 暖壶旁边有一小块地方，雪落不上去 |
| N_Q_2300 | q | 问题 | 快查寝了，我是不是该躺回床上？ |
| N_Q_0000 | q | 问题 | 走廊怎么走不到头？程露写过安全出口的事 |
| N_Q_0100 | q | 问题 | 楼梯口的铁门开了……楼下值班室，现在有人吗？ |
| N_Q_0200 | q | 问题 | 两点敲门的那个，门缝底下怎么没有脚？脚步声也一点回声都没有。 |
| N_Q_0300 | q | 问题 | 韩姨半夜上四楼干什么？ |
| N_Q_COPY | q | 问题 | 名字写不上去……是不是得照着她的档案写？ |
| N_Q_414 | q | 问题 | 四楼的四一四……那间屋里，我是不是漏了什么？ |
| N_Q_NAME | q | 问题 | 她的名字是哪个字？ |
| N_Q_LOG | q | 问题 | 五点半　开门……天还没亮，这一条就写好了。一点十分那个电话，她怎么知道是打错的？ |
| N_CMP_XU | compare | 许静的字 | 守则上那几行淡淡的铅笔字，和她作文本上的字是一个人写的 |
| N_CMP_XU_NOTE | compare | 许静的字 | 守则上那几行淡淡的铅笔字，和她留给韩姨的纸条是一个人写的 |
| N_CMP_XU_XUEJI | compare | 许静的字 | 守则上那几行淡淡的铅笔字，和她学籍卡上的本人签名是一个人写的 |
| N_CMP_HAN | compare | 韩姨的字 | 圆珠笔那几条是韩姨写的。她把“停”写成“仃” |
| N_CMP_CHENG | compare | 程露的字 | 胶带上的铅笔字是程露写的 |
| N_CMP_BOOK | compare | 印的字 | 后来冒出来的那几条不是谁写的，是印的 |

---
## 9. Asset ids and paths

### 9.1 Stills, close-ups, feeds, light-only

Path = `assets/img/<id lower>.webp`. Depth = `assets/depth/<file>.png` (only where a raw map exists; otherwise the view uses the base map named in §3, and feeds/variants/dark images need none). Src: `M` images.json, `M (crop)` crop recorded in images.json, `C` crop only in assets/crops.json (raw exists; allowed, see §9.6).

| Id | Src | Depth | Region (manifest) | Used as |
|---|---|---|---|---|
| C_414_CALENDAR | M (crop) | c_414_calendar | — | close-up C_414_CALENDAR |
| C_414_COUNTDOWN | M (crop) | c_414_countdown | — | close-up C_414_COUNTDOWN |
| C_414_DESK6 | M | c_414_desk6 | — | close-up C_414_DESK6 |
| C_414_WALL | C | c_414_wall | — | close-up C_414_WALL |
| C_ARCHIVE | M (crop) | c_archive | — | close-up C_ARCHIVE |
| C_BED6 | M | c_bed6 | — | close-up C_BED6 |
| C_BED6_NET | M | c_bed6_net | — | close-up C_BED6_NET |
| C_BOARD | M (crop) | c_board | — | close-up C_BOARD |
| C_BOOK | M | c_book | — | close-up C_BOOK |
| C_BUNKTAG | M | c_bunktag | — | close-up C_BUNKTAG |
| C_BUNKTAGS | M (crop) | c_bunktags | — | close-up C_BUNKTAGS |
| C_CCTV | M | c_cctv | — | close-up C_CCTV |
| C_CUPLEDGE | M (crop) | c_cupledge | — | close-up C_CUPLEDGE |
| C_DESK4 | M | c_desk4 | — | close-up C_DESK4 |
| C_DOORCARD | M (crop) | c_doorcard | — | close-up C_DOORCARD |
| C_DOORGAP | M (crop) | c_doorgap | — | close-up C_DOORGAP |
| C_GLASS | M | c_glass | — | close-up C_GLASS |
| C_GLASS_PALMS | M | — | — | jumpScare image (JS2) and variant C_GLASS |
| C_KEYBOARD | M (crop) | c_keyboard | — | close-up C_KEYBOARD |
| C_LEADERS | M (crop) | c_leaders | — | close-up C_LEADERS |
| C_LOCKER | M | c_locker | — | close-up C_LOCKER |
| C_LOSTFOUND | M | c_lostfound | — | close-up C_LOSTFOUND |
| C_ROOF_EDGE | M | c_roof_edge | — | close-up C_ROOF_EDGE |
| C_RULES_HALL | M (crop) | c_rules_hall | — | close-up C_RULES_HALL |
| C_SLIP | M (crop) | c_slip | — | close-up C_SLIP |
| C_SLIPROW | M (crop) | c_sliprow | — | close-up C_SLIPROW |
| C_TEXTBOX | M | c_textbox | — | close-up C_TEXTBOX |
| C_TIN | M | c_tin | — | close-up C_TIN |
| DRK_302_RIGHT_SIL | M | — | [0.08, 0.06, 0.51, 0.55] | dark image V_302_RIGHT |
| DRK_302_WIN_SIL | M | — | [0.655, 0.0, 1.0, 0.62] | dark image V_302_WINDOW, V_302_LYING |
| DRK_BAL | M | — | — | dark image V_BAL |
| DRK_ROOF | M | — | — | dark image V_ROOF |
| FEED_4F | M | — | — | feeds ch4_dead, ch4_live |
| FEED_4F_EMPTY | M | — | — | feed ch4_empty |
| FEED_C3 | M | — | — | feeds ch2_live, ch2_walk, ch2_replay |
| FEED_C3_DOUBLE | M | — | — | feed ch2_double |
| FEED_C3_MORNING | M | — | — | feed ch2_morning |
| FEED_HALL | M | — | — | feed ch1_live |
| FEED_HALL_1999 | M | — | — | feeds ch1_1999, ch1_0444 |
| FEED_HALL_SHAPE | M | — | — | feed ch1_shape |
| FEED_STAIR | M | — | — | feed ch3_live |
| FEED_STAIR_PRINTS | M | — | — | feed ch3_prints |
| LT_ST_GATE_4F_PRINTS | M | — | [0.28, 0.74, 0.8, 1.0] | lightOnly in VAR_ST_GATE_4F |
| VAR_302_DOOR_NOPINK | M | — | [0.6045, 0.875, 0.675, 0.965] | variant V_302_DOOR |
| VAR_302_DOOR_SLIP6 | M | — | [0.31, 0.86, 0.69, 0.98] | variant V_302_DOOR |
| VAR_302_DOOR_SLIPDOOR | M | — | [0.31, 0.86, 0.69, 0.98] | variant V_302_DOOR |
| VAR_302_LEFT_PULLED | M | — | [0.1, 0.12, 0.41, 0.53] | variant V_302_LEFT |
| VAR_302_LEFT_XY_OUT | M | — | [0.37, 0.13, 0.67, 0.56] | variant V_302_LEFT |
| VAR_302_RIGHT_BED4SHUT | M | — | [0.62, 0.05, 1.0, 0.56] | variant V_302_RIGHT |
| VAR_302_RIGHT_BOTTLE | M | — | [0.1, 0.38, 0.51, 0.56] | variant V_302_RIGHT |
| VAR_302_RIGHT_DAWN | M | — | — | variant V_302_RIGHT (coda) |
| VAR_302_RIGHT_DAWN_BOTTLE | M | — | [0.27, 0.35, 0.42, 0.48] | variant V_302_RIGHT (coda) |
| VAR_302_RIGHT_END2A | M | — | — | variant V_302_RIGHT (ending 2) |
| VAR_302_RIGHT_END2B | M | — | [0.1, 0.31, 0.51, 0.47] | variant V_302_RIGHT (ending 2) |
| VAR_302_RIGHT_NET | M | — | [0.08, 0.06, 0.51, 0.55] | variant V_302_RIGHT |
| VAR_302_RIGHT_NETDOWN | M | — | [0.08, 0.25, 0.51, 0.55] | variant V_302_RIGHT |
| VAR_302_RIGHT_PRINTS | M | — | [0.15, 0.84, 0.76, 1.0] | variant V_302_RIGHT |
| VAR_302_WIN_NET | M | — | [0.655, 0.0, 1.0, 0.62] | variant V_302_WINDOW, V_302_LYING |
| VAR_302_WIN_NETDOWN | M | — | [0.655, 0.235, 1.0, 0.62] | variant V_302_WINDOW, V_302_LYING |
| VAR_414_DOOR | M | var_414_door | — | still V_414_DOOR |
| VAR_414_LEFT | M | var_414_left | — | still V_414_LEFT |
| VAR_414_LEFT_BASINDOWN | M | — | [0.55, 0.18, 0.92, 0.99] | variant V_414_LEFT |
| VAR_414_RIGHT | M | var_414_right | — | still V_414_RIGHT |
| VAR_414_RIGHT_DRAWER | M | — | [0.2, 0.58, 0.42, 0.8] | variant V_414_RIGHT |
| VAR_414_WINDOW | M | var_414_window | — | still V_414_WINDOW |
| VAR_4F_DOOR | M | — | — | still V_4F_DOOR |
| VAR_4F_EAST | M | — | — | still V_4F_EAST |
| VAR_4F_EAST_AJAR | M | — | [0.803, 0.285, 0.878, 0.935] | variant V_4F_EAST |
| VAR_4F_WEST | M | — | — | still V_4F_WEST |
| VAR_4F_WEST_TORN | M | — | [0.24, 0.28, 0.42, 0.88] | variant V_4F_WEST |
| VAR_B1_STAIRS | M | var_b1_stairs | — | still V_B1_STAIRS |
| VAR_C_EAST_GATEOPEN | M | — | [0.38, 0.3, 0.64, 0.8] | variant V_C_EAST |
| VAR_C_EAST_PRINTS | M | — | [0.38, 0.62, 0.88, 1.0] | variant V_C_EAST |
| VAR_C_WEST_1999 | M | — | — | variant V_C_WEST (lap 3, glimpse) |
| VAR_EXT_DAWN | M | — | — | variant V_EXT_PORCH |
| VAR_EXT_MOTHER | M | — | [0.5, 0.365, 0.555, 0.475] | variant V_EXT_PORCH |
| VAR_HALL_DOORS_DAWN | M | — | — | variant V_HALL_DOORS (ending 1) |
| VAR_HALL_DOORS_OPEN | M | var_hall_doors_open | — | variant V_HALL_DOORS (ending 1) |
| VAR_HALL_WINDOW_KEYS | M | — | [0.23, 0.26, 0.48, 0.68] | variant V_HALL_WINDOW (ending 1) |
| VAR_OFF_BACK_NOKEY | M | — | [0.505, 0.3, 0.58, 0.425] | variant V_OFF_BACK |
| VAR_ST_DOWN_1F | M | var_st_down_1f | — | still V_HALL_ST_DOWN |
| VAR_ST_DOWN_PRINTS | M | — | [0.38, 0.62, 0.66, 1.0] | variant V_ST_DOWN |
| VAR_ST_GATE_4F | M | — | — | variant V_ST_GATE (floor 4) |
| VAR_ST_GATE_4F_OPEN | M | — | [0.36, 0.26, 0.71, 0.92] | variant V_ST_GATE (floor 4) |
| VAR_ST_GATE_OPEN | M | — | [0.46, 0.3, 0.66, 0.88] | variant V_ST_GATE (floor 3) |
| VAR_ST_UP_6F | M | var_st_up_6f | — | variant V_ST_UP (floor 6) |
| VAR_ST_UP_6F_OPEN | M | — | [0.44, 0.22, 0.62, 0.62] | variant V_ST_UP (floor 6, 03:00+) |
| VAR_WC_STALL_SHUT | M | — | [0.33, 0.28, 0.5, 0.95] | variant V_WC_STALLS |
| VAR_WR_MIRROR_TWO | M | — | [0.5, 0.32, 0.64, 0.66] | variant V_WR_MIRROR |
| VAR_WR_TAPS_CUP6 | M | — | [0.28, 0.4, 0.45, 0.57] | variant V_WR_TAPS |
| VAR_WR_TAPS_CUPGONE | M | — | [0.28, 0.4, 0.45, 0.57] | variant V_WR_TAPS |
| V_302_DOOR | M | v_302_door | — | still V_302_DOOR |
| V_302_LEFT | M | v_302_left | — | still V_302_LEFT |
| V_302_RIGHT | M | v_302_right | — | still V_302_RIGHT |
| V_302_WINDOW | M | v_302_window | — | still V_302_WINDOW and V_302_LYING (reuse) |
| V_B1_BUNKS | M | v_b1_bunks | — | still |
| V_BAL | M | v_bal | — | still V_BAL |
| V_C_DOOR | M | v_c_door | — | still V_C_DOOR |
| V_C_EAST | M | v_c_east | — | still V_C_EAST |
| V_C_WEST | M | v_c_west | — | still V_C_WEST |
| V_EXT_PORCH | M | v_ext_porch | — | still |
| V_HALL_DOORS | M | v_hall_doors | — | still |
| V_HALL_WINDOW | M | v_hall_window | — | still |
| V_LAUNDRY | M | v_laundry | — | still |
| V_OFF_BACK | M | v_off_back | — | still |
| V_OFF_DESK | M | v_off_desk | — | still |
| V_ROOF | M | v_roof | — | still |
| V_ST_DOWN | M | v_st_down | — | still V_ST_DOWN |
| V_ST_GATE | M | v_st_gate | — | still V_ST_GATE |
| V_ST_UP | M | v_st_up | — | still V_ST_UP and V_HALL_ST_UP (reuse) |
| V_WC_STALLS | M | v_wc_stalls | — | still |
| V_WR_MIRROR | M | v_wr_mirror | — | still |
| V_WR_OUT | M | v_wr_out | — | still |
| V_WR_TAPS | M | v_wr_taps | — | still |

Textures `TX_CARDSTOCK TX_CURTAIN TX_GRID TX_LAMINATE TX_LEDGER TX_NEWSPRINT TX_PAPER_OLD TX_REDNOTE TX_SNOWPRINT` exist but are **not referenced** in this pass (D-TX).

### 9.2 Clips (`content/clips.json`, REGISTRY)

Path `assets/video/<id lower>.mp4`. `duration` = manifest `durationSec` (the build retimes the raw to it); `region` = manifest region (it overrides SHOTLIST/VIDEOLIST). Give every transition/interaction `from`/`to` (the frame ids below; where the manifest wrote `A+B`, write the patch id `B`, which is the full-frame still) and door/latch `cues` (§9.2b). Source clips of derived clips (L_302_TREE, L_BED6_NET, L_WR_TAPRUN, …) are defined too.

| Id | kind | duration | region | from → to |
|---|---|---|---|---|
| I_DRAWER_414 | interaction | 2.4 | — | C_414_DESK6 → C_TIN |
| I_LOCKER | interaction | 2.0 | — | V_302_DOOR → C_LOCKER |
| L_302_CURTAINS | loop | 4.0 | [0.0, 0.0, 1.0, 0.5739] | V_302_LEFT → V_302_LEFT |
| L_302_TREE | loop | 4.0 | [0.3725, 0.2651, 0.6075, 0.6847] | V_302_WINDOW → V_302_WINDOW |
| L_BAL_CLOTHES | loop | 4.0 | [0.0, 0.0, 1.0, 0.7533] | V_BAL → V_BAL |
| L_BED6_NET | loop | 4.0 | [0.06, 0.06, 0.54, 0.5421] | V_302_RIGHT+VAR_302_RIGHT_NET → V_302_RIGHT+VAR_302_RIGHT_NET |
| L_WR_DRIP | loop | 4.0 | [0.205, 0.5499, 0.435, 0.858] | V_WR_TAPS → V_WR_TAPS |
| L_WR_TAPRUN | loop | 4.0 | [0.205, 0.5499, 0.435, 0.858] | V_WR_TAPS |
| SC_FRONTDOOR | story | 5.0 | — | VAR_HALL_DOORS_DAWN → VAR_HALL_DOORS_OPEN |
| S_BASIN | story | 3.0 | [0.47, 0.1501, 0.92, 0.9537] | VAR_414_LEFT → VAR_414_LEFT+VAR_414_LEFT_BASINDOWN |
| S_CCTV_1999 | story | 5.0 | — | FEED_HALL_1999 → FEED_HALL_1999 |
| S_CCTV_DOUBLE | story | 5.0 | — | FEED_C3 → FEED_C3 |
| S_CCTV_END2 | story | 5.0 | — | FEED_C3_MORNING → FEED_C3_MORNING |
| S_FIGURE_FAR | story | 4.0 | [0.41, 0.3301, 0.59, 0.5711] | V_C_WEST → V_C_WEST |
| S_HANDLE | story | 4.0 | [0.45, 0.4799, 0.585, 0.6607] | V_302_DOOR → V_302_DOOR |
| S_NET_SIL | story | 4.0 | [0.06, 0.06, 0.54, 0.5421] | V_302_RIGHT+DRK_302_RIGHT_SIL → V_302_RIGHT+DRK_302_RIGHT_SIL |
| S_TURN | story | 2.0 | — | VAR_C_WEST_1999 → V_C_EAST |
| S_WR_SHAPE | story | 4.0 | [0.42, 0.25, 0.72, 0.6518] | V_WR_MIRROR+VAR_WR_MIRROR_TWO → V_WR_MIRROR+VAR_WR_MIRROR_TWO |
| T_B1_DESCENT | transition | 2.8 | — | VAR_ST_DOWN_1F → V_B1_BUNKS |
| T_BAL_DOOR | transition | 2.4 | — | V_302_WINDOW → V_BAL |
| T_C_TO_ST | transition | 2.6 | — | V_C_EAST+VAR_C_EAST_GATEOPEN → V_ST_DOWN |
| T_C_WALK_E | transition | 3.0 | — | V_WR_OUT → V_C_DOOR |
| T_C_WALK_W | transition | 2.8 | — | V_C_WEST → V_WR_TAPS |
| T_DOOR_IN | transition | 2.6 | — | V_C_DOOR → V_302_WINDOW |
| T_DOOR_OUT | transition | 2.6 | — | V_302_DOOR → V_C_EAST |
| T_GATE_4F | transition | 2.6 | — | VAR_ST_GATE_4F → VAR_4F_WEST |
| T_HALL_OFFICE | transition | 2.2 | — | V_HALL_WINDOW → V_OFF_BACK |
| T_ST_DOWN | transition | 2.8 | — | V_ST_DOWN → V_ST_DOWN |
| T_ST_TO_C | transition | 2.4 | — | V_ST_GATE+VAR_ST_GATE_OPEN → V_C_WEST |
| T_ST_UP | transition | 2.8 | — | V_ST_UP → V_ST_UP |


**9.2a Derived clips** (0 credits; `npm run assets:build` makes them; never generate). `G` below = the graded dark
reuse `"grade": { "exposure": -2.0, "saturation": 0.5, "tint": [0.88, 0.95, 1.12] }` (VIDEOLIST G-DARK mapped to the
derive grade; HANDOFF-OUT = `"fadeOut": 0.6` + clip `"endFade": 0.6`; HANDOFF-IN = `"fadeIn": 0.6`).

| Id | kind | duration | derive | region | other | VIDEOLIST |
|---|---|---|---|---|---|---|
| L_302_TREE_SLOW | loop | 6.0 | `retimeOf` L_302_TREE (×1.5, frame-blended, seam-blended) | [0.3725,0.2651,0.6075,0.6847] (views use [0.3752,0.2668,0.6052,0.6833]) | replaces the removed `L_302_TREE_PP` | §3.6 |
| L_BED6_NET_PP | loop | 8.0 | `pingpongOf` L_BED6_NET | [0.06,0.06,0.54,0.5421] | | §3.6 |
| L_WR_TAPRUN_LOOP | loop | 3.0 | `retimeOf` L_WR_TAPRUN, `trim` [1.0, 4.0] | [0.205,0.5499,0.435,0.858] | | §5 note 10 (the 1.0–4.0 s loop) |
| ~~I_LOCKER_R~~ | — | — | removed (polish round 1): backing out of C_LOCKER is a crossfade + `sys_locker_close` | | | |
| ~~T_HALL_OFFICE_R~~ | — | — | removed (polish round 1): `x_off_out` is a forward walk | | | |
| T_ST_DOWN_FAST | transition | 2.2 | `retimeOf` T_ST_DOWN | — | | §3.6 |
| T_ST_UP_FAST | transition | 2.2 | `retimeOf` T_ST_UP | — | | §3.6 |
| T_C_WALK_W_LAP | transition | 1.6 | `retimeOf` T_C_WALK_W, `trim` [0, 1.6], `grade { "fadeOut": 0.4 }` | — | `endFade` 0.8 (the lap blackout); cue OS_TUBE_FLICKER t 1.2 | §3.6 |
| ~~T_C_WALK_W_4F, T_DOOR_IN_G, T_DOOR_OUT_G, T_C_TO_ST_G, T_C_TO_ST_G_FAST, T_ST_TO_C_G, S_TURN_G~~ | — | — | removed (polish rounds 1 and 3): 3F footage under the torch read as 3F; the 4F lap is a black dip, the turn-back a fade, the gate, the 414 door and the 4F entry with an open gate are walks with door foley | | | |
| T_ST_UP_G | transition | 2.8 | `gradeOf` T_ST_UP, grade `{ "fadeIn": 0.6 }` | — | `startFade` 0.4 (frame 0 is black) | §3.6 |
| T_DOOR_IN_N | transition | 2.6 | `gradeOf` T_DOOR_IN, grade `{ "fadeOut": 0.5 }` | — | `endFade` 0.6; once bed 6's net is up | §3.6 |
| T_DOOR_OUT_N | transition | 2.6 | `gradeOf` T_DOOR_OUT, grade `{ "fadeOut": 0.5 }` | — | `endFade` 0.6; from 01:00 (open floor gate) | §3.6 |
| T_ST_DOWN_1F | transition | 2.8 | `gradeOf` T_ST_DOWN, grade `{ "fadeOut": 0.5 }` | — | `endFade` 0.6; onto the 1F landing | §3.6 |
| T_ST_DOWN_FAST_1F | transition | 2.2 | `gradeOf` T_ST_DOWN_FAST, grade `{ "fadeOut": 0.45 }` | — | `endFade` 0.6; the first descents | §3.6 |
| S_CCTV_1999_M, S_CCTV_DOUBLE_M, S_CCTV_END2_M | story | 5.0 | `gradeOf` the source, a tint / saturation match to its feed still | — | | §3.6 |

Not defined: `T_ST_DOWN_G` (the generated `T_B1_DESCENT` covers 1F → B1), `S_BAL_ONESHIRT` (a derived clip cannot change
its region: D-ONESHIRT). Not generated (WORLD fallbacks): `T_ROOF_DOOR` (push-step `x_st_roof` / `x_roof_door` with
DR_STEEL_DOOR), `I_NET_PULL` (hard cut `fade: 0` + OB_NET_RUSTLE), `I_CURTAIN_PULL` (hard cut + MV_DUVET_RUSTLE), and
the Nice `S_TURN_4F` (→ a fade) and `S_JS2_PALMS` (→ the `C_GLASS_PALMS` jump-scare image).

Engine clip fields in use (CONTENT_GUIDE §12): `startZoom` (frame 0 framed tighter than the still) on `T_C_TO_ST` 1.032,
`T_ST_TO_C` 1.026, `T_HALL_OFFICE` and `I_LOCKER` 1.018, `T_GATE_4F` 1.012, `T_DOOR_IN` / `T_DOOR_IN_N` 1.01, `T_ST_UP` /
`T_ST_UP_FAST` 1.008, `T_BAL_DOOR` and the `T_ST_DOWN` family 1.006; `startFade` 0.35 on the corridor and stair walks
(0.4 on `T_ST_UP_G`); `endFade` 0.3 on `T_DOOR_IN`, `T_GATE_4F`, `S_TURN`, `I_LOCKER` (0.5 on `T_BAL_DOOR`); `dark` on
`S_NET_SIL`.

**9.2b Clip cues** (seconds after the first frame; REGISTRY may tune ±0.2 s against the real clips):
T_DOOR_OUT: DR_HANDLE_TURN 0.3 {0,0,1}, DR_DORM_OPEN 0.7 {0,0,1.2}, DR_DORM_CLOSE 2.2 {180,0,1.5} · T_DOOR_IN: DR_HANDLE_TURN
0.2, DR_DORM_OPEN 0.5, DR_DORM_CLOSE 2.1 · T_C_TO_ST and T_ST_TO_C: DR_GATE_IRON 1.6 / 0.6 · T_HALL_OFFICE: DR_HANDLE_TURN
0.9, DR_DORM_OPEN 1.2 · T_BAL_DOOR: DR_SLIDING_DOOR 1.2 · T_GATE_4F: DR_CHAIN_RATTLE 0.3, DR_GATE_IRON 1.0 · T_B1_DESCENT:
DR_GATE_IRON 0.5 · I_LOCKER: DR_LOCKER 0.8 · I_DRAWER_414: DR_DRAWER_WOOD 0.2, OB_TIN_OPEN 1.6 · SC_FRONTDOOR:
DR_GLASS_DOOR_RATTLE 1.2, OUT_WIND_RETURN 1.5 · S_HANDLE: DR_HANDLE_TURN 0.8. Derived clips inherit their source's cues
unless listed. No clip sets `footsteps: false` (there are no step sounds; D-STEPS).

### 9.3 Sounds (`content/sounds.json`, REGISTRY)

Path `assets/audio/<id lower>.m4a`. Every manifest sound is defined except the ones in the exclusion list. Bus: `amb` for beds and breath/hum loops (they loop as placements), `music` for M_EXERCISE, `ui` for M_END_THEME (it must survive the ending card, D-THEME), `sfx` for the rest. `stream: true` only where marked (≤ 3 streamed beds per location, as §3 uses them). `reverb: 0` = the dry 1999 signature. `loop: true` where marked (sounds that a `sound` action starts and a `stopSound` ends, or that loop as placements).

| Id | bus | loop | stream | reverb | caption |
|---|---|---|---|---|---|
| AMB_BASEMENT | amb | true | true |  |  |
| AMB_BOILER | amb | true |  |  |  |
| AMB_CORRIDOR_AIR | amb | true | true |  |  |
| AMB_DAWN_OUT | amb | true |  |  |  |
| AMB_DEAD_AIR | amb | true | true |  |  |
| AMB_DOGS_DISTANT | amb | true |  |  |  |
| AMB_HALL_DOORGAP | amb | true | true |  |  |
| AMB_LAUNDRY | amb | true | true |  |  |
| AMB_OFFICE | amb | true | true |  |  |
| AMB_RADIO_COUNTY | amb | true |  |  |  |
| AMB_ROOM_DAWN | amb | true | true |  |  |
| AMB_ROOM_NIGHT | amb | true | true |  |  |
| AMB_SNOW_STILL | amb | true | true |  |  |
| AMB_STAIR_DRAFT | amb | true |  |  |  |
| AMB_TAPE_HISS | amb | true | true |  |  |
| AMB_TUBE_HUM | amb | true |  |  |  |
| AMB_WASH_DRIP | amb | true | true |  |  |
| AMB_WC_CISTERN | amb | true |  |  |  |
| AMB_WIND_STRONG | amb | true |  |  |  |
| AMB_WIND_WEAK | amb | true |  |  |  |
| BR_COUGH_OLD | sfx |  |  |  |  |
| BR_SLEEP_FAINT | amb | true |  |  |  |
| BR_SLEEP_SLOW | amb | true |  |  |  |
| BR_SLEEP_SNIFFLE | amb | true |  |  |  |
| BR_SNORE_OLD | amb | true |  |  |  |
| BR_SNORE_SOFT | amb | true |  |  |  |
| BR_TEETH_GRIND | sfx |  |  |  |  |
| BR_THROAT_CLEAR | sfx |  |  |  | 〔清嗓子〕 |
| DR_CHAIN_RATTLE | sfx |  |  |  | 〔铁链声〕 |
| DR_CURTAIN_RINGS | sfx |  |  |  |  |
| DR_DORM_CLOSE | sfx |  |  |  |  |
| DR_DORM_OPEN | sfx |  |  |  |  |
| DR_DRAWER_WOOD | sfx |  |  |  |  |
| DR_GATE_IRON | sfx |  |  |  |  |
| DR_GLASS_DOOR_RATTLE | sfx |  |  |  |  |
| DR_HANDLE_TURN | sfx |  |  |  |  |
| DR_IRON_DOOR_FAR | sfx |  |  |  |  |
| DR_KEYS_JINGLE | sfx |  |  |  |  |
| DR_KEY_LOCK | sfx |  |  |  |  |
| DR_LOCKER | sfx |  |  |  |  |
| DR_PADLOCK | sfx |  |  |  |  |
| DR_SERVICE_WINDOW | sfx |  |  |  |  |
| DR_SLIDING_DOOR | sfx |  |  |  |  |
| DR_STEEL_DOOR | sfx |  |  |  |  |
| EL_CRT_HUM | amb | true |  |  |  |
| EL_DIAL_TONE | amb | true |  |  |  |
| EL_HEATER | amb | true |  |  |  |
| EL_MIC_TAP | sfx |  |  |  |  |
| EL_PA_CRACKLE | sfx |  |  |  | 〔广播电流声〕 |
| EL_PA_FEEDBACK | sfx |  |  |  |  |
| EL_PHONE_BELL_OLD | sfx |  |  |  | 〔电话铃〕 |
| EL_PHONE_PICKUP | sfx |  |  |  |  |
| EL_RADIO_STATIC | amb | true |  |  | 〔收音机声〕 |
| EL_SCHOOL_BELL | sfx |  |  |  | 〔起床铃〕 |
| FS_1999_COTTON | sfx |  |  | 0 | 〔没有回声的脚步〕 |
| FS_1999_SLIPPERS | sfx |  |  | 0 | 〔没有回声的脚步〕 |
| FS_BUNK_LADDER | sfx |  |  |  |  |
| FS_COTTON_SHUFFLE | sfx |  |  |  |  |
| FS_GIRLS_RUN | sfx |  |  | 0 |  |
| FS_LEATHER_SHOES | sfx |  |  | 0 | 〔没有回声的脚步〕 |
| FS_SLIPPERS_PASS | sfx |  |  |  |  |
| FS_SNOW_CRUNCH | sfx |  |  |  |  |
| GS_CHAIN_DRAW | sfx |  |  |  | 〔铁链声〕 |
| GS_FLARE_STINGER | sfx |  |  |  | 〔手电光〕 |
| GS_FROST_CREEP | sfx |  |  |  |  |
| GS_GLASS_FINGER | sfx |  |  |  |  |
| GS_INK_FADE | sfx |  |  |  |  |
| GS_KNOCK_CHECK | sfx |  |  | 0 | 〔敲门声〕 |
| GS_KNOCK_XU_GLASS | sfx |  |  |  | 〔咚、咚咚〕 |
| GS_KNOCK_XU_WOOD | sfx |  |  |  | 〔咚、咚咚〕 |
| GS_LOOP_PRESSURE | amb | true |  |  |  |
| GS_NET_SIGH | sfx |  |  |  |  |
| GS_PALM_SLAM | sfx |  |  |  | 〔拍玻璃〕 |
| GS_PA_CHIME | sfx |  |  |  | 〔广播提示音〕 |
| GS_SHIVER_BREATH | amb | true |  |  | 〔发抖的呼吸〕 |
| GS_SHIVER_SYNC | amb | true |  |  |  |
| GS_TALLY_CLICK | sfx |  |  |  | 〔咔哒〕 |
| GS_TALLY_DOUBLE | sfx |  |  |  | 〔咔哒、咔哒〕 |
| GS_WIND_DIES | sfx |  |  |  |  |
| MV_BED_CREAK | sfx |  |  |  |  |
| MV_DUVET_RUSTLE | sfx |  |  |  |  |
| M_END_THEME | ui |  | true |  |  |
| M_EXERCISE | music |  | true |  | 〔广播体操〕 |
| OB_CAMERA_SHUTTER | sfx |  |  |  |  |
| OB_ENAMEL_BASIN | sfx |  |  |  | 〔脸盆掉在地上〕 |
| OB_ENAMEL_CUP | sfx |  |  |  |  |
| OB_HOTWATER_BOTTLE | sfx |  |  |  |  |
| OB_LIGHT_SWITCH | sfx |  |  |  |  |
| OB_MUG_SET | sfx |  |  |  |  |
| OB_NET_RUSTLE | sfx |  |  |  |  |
| OB_PAGE_TURN | sfx |  |  |  |  |
| OB_PAPER_HANDLE | sfx |  |  |  |  |
| OB_PENCIL | sfx |  |  |  |  |
| OB_PEN_WRITE | sfx |  |  |  |  |
| OB_PHONE_VIBRATE | sfx |  |  |  |  |
| OB_STRAW_MAT | sfx |  |  |  |  |
| OB_SUITCASE_WHEELS | sfx |  |  |  |  |
| OB_TAP_RUN | amb | true |  |  |  |
| OB_TAP_SQUEAK | sfx |  |  |  |  |
| OB_THERMOS_CAP | sfx |  |  |  |  |
| OB_THERMOS_POUR | sfx |  |  |  |  |
| OB_TIN_OPEN | sfx |  |  |  |  |
| OS_BASKETBALL | sfx |  |  |  |  |
| OS_BREAKER_CLUNK | sfx |  |  |  | 〔电闸跳了〕 |
| OS_DOG_BARK_FAR | sfx |  |  |  |  |
| OS_DOOR_FAR | sfx |  |  |  |  |
| OS_DRIP_SINGLE | sfx |  |  |  |  |
| OS_PIPE_KNOCK | sfx |  |  |  |  |
| OS_RADIATOR_TICK | sfx |  |  |  |  |
| OS_SETTLE_CREAK | sfx |  |  |  |  |
| OS_SNOW_SLIDE | sfx |  |  |  |  |
| OS_TUBE_CLUNK_ON | sfx |  |  |  |  |
| OS_TUBE_FLICKER | sfx |  |  |  |  |
| OS_WATER_HAMMER | sfx |  |  |  |  |
| OS_WINDOW_RATTLE | sfx |  |  |  |  |
| OS_WIND_GUST | sfx |  |  |  |  |
| OUT_BOILER_START | sfx |  |  |  |  |
| OUT_WIND_RETURN | sfx |  |  |  |  |

Engine ids (lower case, CONTENT_GUIDE §13.6): `heartbeat` → br_heartbeat.m4a (sfx, loop, positional false) · `player_breath` → br_player_calm.m4a (sfx, loop, positional false) · `player_breath_tense` → br_player_tense.m4a (same) · `turn` → mv_cloth_turn.m4a (sfx, positional false) · `ui_flashlight` → ob_flashlight_click.m4a (ui, positional false). **No `step_*` sounds** (D-STEPS) and no `ui_phone` (no asset).

Not defined: `GS_DRONE_LOW` (procedural drone (ENGINE_ADDITIONS §7)); `GS_DRONE_HIGH` (procedural drone); `FS_SLIPPER_TILE` (8 s step sequence, no slices (D-STEPS)); `FS_STAIRS_UP` (step sequence (D-STEPS)); `FS_STAIRS_DOWN` (step sequence (D-STEPS)); `FS_WET_TILE` (step sequence (D-STEPS)); `FS_DUST_STEP` (step sequence (D-STEPS)); `BR_HEARTBEAT` (file used by engine id `heartbeat`); `BR_PLAYER_CALM` (file used by `player_breath`); `BR_PLAYER_TENSE` (file used by `player_breath_tense`); `MV_CLOTH_TURN` (file used by `turn`); `OB_FLASHLIGHT_CLICK` (file used by `ui_flashlight`).

GS_SHIVER_BREATH: the manifest pool takes live in `takes/`, outside the game path; use the single file only.


### 9.4 Voice lines (`content/voice.json`, REGISTRY)

Path `assets/audio/vo/<id lower>.m4a`. `text` = the DESIGN §12 subtitle exactly (AUDIOLIST §3.6 column "Text"), with stage cues removed: V01 starts at 喂，喂。 (no （电流声）); Y02 is 一、二、三、四、五……六号，许静——缺。 (no （笔声）; the pen scratch is a `subs` cue at t 6.3: 〔门外，钢笔沙沙地写字〕); P01 is DESIGN §7.3 in full. `subs` for every line longer than one phrase, `t` = the phrase start in assets/voice_timings.json (round to 0.05 s). `label`: 韩姨（广播） on the real roll-call PA lines only; `""` on every other line (DESIGN §12: labels only on real roll calls). `speaker` is Chinese (it is linted). `duration` = the timing file's `durationSec` (used if a file fails to load).

| Id | speaker | label | routing | extras | dur (s) |
|---|---|---|---|---|---|
| A01 | 播音员 | "" | at {0,-70,6}, fx muffled | through the floor; the built file starts at 后半夜 (cut at 2.80 s of the raw, `derived-audio.ts`), text 「……后半夜风力减弱，无风，最低气温零下二十二度……」, second sub at 2.35 s | 4.19 |
| A02 | 播音员 | "" | at {0,-70,6}, fx muffled |  | 6.06 |
| C01 | 点名册 | "" | at "pa" | occlusion 0.5 (less filtered each time) | 2.41 |
| C02 | 点名册 | "" | at "pa" | occlusion 0.4 (less filtered each time) | 1.06 |
| C03 | 点名册 | "" | at "pa" | occlusion 0.3 (less filtered each time) | 2.87 |
| C04 | 点名册 | "" | at "pa" | occlusion 0.15 (less filtered each time) | 2.68 |
| C05 | 点名册 | "" | at "pa" | occlusion 0 (less filtered each time) | 2.21 |
| D01 | 杜建国 | "" | at {90,0,1} | reverb 0 | 4.58 |
| E01 | 刘红霞（一九九九） | "" | at {90,-20,10} | reverb 0 | 2.02 |
| E02 | 韩桂芝（一九九九） | "" | at {90,-60,15} | reverb 0 | 6.41 |
| M01 | 李秀兰 | "" | at {180,3,40} | reverb 0.4 | 3.86 |
| P01 | 庞大夫 | "" | fx phone | subs from timings (phrases) | 26.4 |
| R01 | 李佳怡 | "" | at {45,25,2.5}, fx curtain |  | 0.41 |
| R02 | 王小雨 | "" | at {90,25,2.5}, fx curtain |  | 1.39 |
| R03 | 孙婷 | "" | at {135,25,2.5}, fx curtain |  | 0.68 |
| R04 | 马晓蕾 | "" | at {270,25,2.5}, fx curtain |  | 0.55 |
| R05 | 王小雨 | "" | at {90,25,2.5}, fx curtain |  | 3.8 |
| R06 | 孙婷 | "" | at {135,25,2.5}, fx curtain |  | 1.6 |
| R09 | 孙婷 | "" | at {135,25,2.5}, fx curtain |  | 2.56 |
| R10 | 王小雨 | "" | at {0,0,2.5} | occlusion 0.3 (from the door direction; too even) | 2.3 |
| R11 | 王小雨 | "" | at {300,0,0.8} | reverb 0.3 (beside you, out of bed) | 4.25 |
| R12 | 王小雨 | "" | at {180,0,1}, fx muffled | occlusion 0.5 (through the stall wall) | 13.42 |
| R13 | 李佳怡 | "" | at {45,25,2.5}, fx curtain |  | 2.57 |
| R14 | 孙婷 | "" | at {135,25,2.5}, fx curtain |  | 3.18 |
| R15 | 李佳怡 | "" | at {45,25,2.5}, fx curtain |  | 3.78 |
| R16 | 马晓蕾 | "" | at {270,25,2.5}, fx curtain |  | 1.99 |
| R17 | 王小雨 | "" | at {90,25,2.5}, fx curtain |  | 3.47 |
| R18 | 孙婷 | "" | at {135,25,2.5}, fx curtain |  | 2.31 |
| R19 | 孙婷 | "" | fx phone |  | 2.53 |
| R20 | 马晓蕾 | "" | at {270,25,2.5}, fx curtain |  | 3.45 |
| R21 | 马晓蕾 | "" | at {270,25,2.5}, fx curtain |  | 2.22 |
| R22 | 李佳怡 | "" | at {45,25,2.5}, fx curtain |  | 1.75 |
| R23 | 马晓蕾 | "" | at {270,25,2.5}, fx none | dawn, curtains open | 2.38 |
| R25 | 李佳怡 | "" | at {45,0,2.5}, fx none | morning, packing | 1.92 |
| V01 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 5.84 |
| V02 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 1.94 |
| V03 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 1.19 |
| V04 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 1.61 |
| V05 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 1.18 |
| V06 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 1.51 |
| V07 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 0.93 |
| V08 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 7.12 |
| V09 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 0.82 |
| V10 | 韩桂芝 | "" | at {200,0,3}, fx muffled | occlusion 0.85 | 17.05 |
| V13 | 韩桂芝 | "" | at {270,0,3}, fx curtain | subs from timings; part a 0–1.79 s, part b 3.79 s–end (D-V13) | 31.93 |
| V15 | 韩桂芝 | "" | at {270,0,3}, fx curtain |  | 7.43 |
| V16 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 3.93 |
| V17 | 韩桂芝 | 韩姨（广播） | at "pa" | the built file has a 6.0 s breath pre-roll (`AUDIO_PREROLLS`); 六号床 at 7.9 s; the endings' silence before it is 1 s | 12.43 |
| V19 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 5.29 |
| V20 | 韩桂芝 | "" | at {270,0,1}, fx none | reverb 0.2 (the only unfiltered 2019 line) | 3.35 |
| V21 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 2.9 |
| V22 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 3.87 |
| V23 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 3.93 |
| V24 | 韩桂芝 | 韩姨（广播） | at "pa" |  | 5.22 |
| VX01 | 播音员 | "" | at "pa" |  | 6.18 |
| X01 | 许静 | "" | at {225,25,3} | reverb 0.3 | 2.26 |
| X02 | 许静 | "" | at {225,25,3} | reverb 0.3 | 1.52 |
| X03 | 许静 | "" | at {180,0,0.6}, fx glass |  | 2.09 |
| X04 | 许静 | "" | at {180,0,0.6}, fx glass |  | 1.76 |
| X05 | 许静 | "" | at {180,0,0.6}, fx glass |  | 4.97 |
| X06 | 许静 | "" | at {180,0,0.6}, fx glass |  | 1.2 |
| X08 | 许静 | "" | at {90,0,0.7}, fx speaker |  | 6.09 |
| X09 | 许静 | "" | at {100,0,0.4} | reverb 0.08 (clear, close, unfiltered) | 0.7 |
| X10 | 许静 | "" | at {180,0,2} | gain 0.7, reverb 0.1 | 0.87 |
| X11 | 许静 | "" | fx whisper |  | 2.18 |
| X12 | 许静 | "" | at "pa" |  | 8.81 |
| Y01 | 韩桂芝（一九九九） | "" | at {0,0,1.5} | occlusion 0.45, reverb 0 (through the 302 door) | 3.53 |
| Y02 | 韩桂芝（一九九九） | "" | at {0,0,1.5} | occlusion 0.45, reverb 0 (through the 302 door) | 8.2 |
| Y03 | 韩桂芝（一九九九） | "" | at {0,0,2} | reverb 0 | 1.42 |
| Y04 | 韩桂芝（一九九九） | "" | fx phone |  | 0.64 |
| ZN01 | 周宁 | "" | at "inner" |  | 0.96 |
| D01_PASS | 杜建国 | "" | file vo/d01.m4a; at {270,0,1.5} → to {90,0,1.5}, move 2 | gain 0.7, reverb 0 (JS1 fallback: passes through the player) | 4.58 |
| X01_FAINT | 许静 | "" | file vo/x01.m4a; at {225,25,5} | gain 0.35, occlusion 0.4 (ending 3) | 2.26 |

### 9.5 Cross-check against SHOTLIST, VIDEOLIST, AUDIOLIST (mismatches and how content handles them)

| # | Item | Mismatch | Content does |
|---|---|---|---|
| 1 | V_302_DOOR slippers | the master's five pairs point **at the door** (base flaw). `VAR_302_DOOR_SLIP6` turns all six into the room (00:00–04:43); `VAR_302_DOOR_SLIPDOOR` = six pairs toes to the door (04:44) | as §3.1; before 00:00 the base (toes to the door) is accepted |
| 2 | Regions | manifest regions replace WORLD/VIDEOLIST plans: L_302_TREE [0.3725,0.2651,0.6075,0.6847] (WORLD [0.30,0.12,0.72,0.55]); L_BED6_NET [0.06,0.06,0.54,0.5421] (WORLD [0.02,0.05,0.34,0.62]); L_BAL_CLOTHES [0,0,1,0.7533]; L_302_CURTAINS [0,0,1,0.5739]; S_HANDLE [0.45,0.4799,0.585,0.6607]; S_FIGURE_FAR, S_WR_SHAPE, S_BASIN moved/widened; VAR_302_DOOR_SLIP6 [0.31,0.86,0.69,0.98]; NOPINK [0.6045,0.875,0.675,0.965] (pink pair at x 0.61–0.66); VAR_302_RIGHT_NET [0.08,0.06,0.51,0.55]; VAR_302_RIGHT_PRINTS [0.15,0.84,0.76,1.0]; VAR_WC_STALL_SHUT stall 2 at x 0.36–0.47 | use the manifest values (§3, §9.2) |
| 3 | Patch bases | several patches are built on another patch: VAR_C_EAST_PRINTS ⊃ GATEOPEN; VAR_302_RIGHT_BOTTLE ⊃ NET; VAR_WR_TAPS_CUPGONE ⊃ CUP6; VAR_ST_GATE_4F_OPEN ⊃ 4F; VAR_ST_UP_6F_OPEN ⊃ 6F; VAR_4F_WEST_TORN ⊃ 4F_WEST; VAR_4F_EAST_AJAR ⊃ 4F_EAST (its floor prints are **not** in the patch); VAR_414_RIGHT_DRAWER, VAR_414_LEFT_BASINDOWN, VAR_302_RIGHT_END2B ⊃ END2A, DAWN_BOTTLE ⊃ DAWN, VAR_EXT_MOTHER ⊃ EXT_DAWN | each is a full still: one swap shows both states |
| 4 | Combinations without a still | NET+PRINTS, NET+BED4SHUT, SLIP6+NOPINK, SLIPDOOR+NOPINK, BOTTLE+PRINTS, NETDOWN+PRINTS | D-COMBO |
| 5 | LT_ST_GATE_4F_PRINTS | a full-frame opaque patch, not an alpha cut-out | valid only over VAR_ST_GATE_4F: conditioned off once the gate is open (§3.5) |
| 6 | VAR_302_LEFT_PULLED | only bed 1 has a pulled-curtain still | beds 2, 3, 5: sound + subtitle only (D-PULL) |
| 7 | C_414_WALL | in assets/crops.json and the raw exists, but no images.json entry | referenced (crop, §9.6); REGISTRY lists it in CONTENT_ISSUES for the manifest owner |
| 8 | Crop close-ups over patches | C_SLIPROW, C_CUPLEDGE, C_KEYBOARD are cut from the base raw and never show the sixth slippers / cup / empty hook | offered only in the base state (D-CROPSTATE) |
| 9 | Clips not generated | T_ROOF_DOOR, I_NET_PULL, I_CURTAIN_PULL, S_TURN_4F, S_JS2_PALMS | §9.2a fallbacks |
| 10 | VIDEOLIST derived ids | VIDEOLIST §3.6 ids are used as given; `L_WR_TAPRUN_LOOP` is new (VIDEOLIST §5 note 10 describes the 1.0–4.0 s loop but names no id); `T_ST_DOWN_G` and `S_BAL_ONESHIRT` unused | §9.2a |
| 11 | Ambient masks | CONTENT_GUIDE/WORLD expect `assets/depth/<view>_amb.png`; none exist | no `ambientMask` (D-DARK) |
| 12 | Textures | TX_* exist (two are Nice) but the document reader styles paper with CSS; TX_SNOWPRINT decals and the TX_CURTAIN overlay need engine features that were rejected | unused (D-TX, D-LYING, D-PRINTS) |
| 13 | Footstep sequences | AUDIOLIST planned the build to slice FS_* sequences into `_01…`; it doesn't | no `step_*` sounds (D-STEPS) |
| 14 | V13 | one file, part a 0–1.79 s, 2 s silence, part b 3.79–31.93 s (manifest `cues`) | D-V13 |
| 15 | GS_SHIVER_BREATH pool | the extra takes live in `takes/` | single file |
| 16 | CCTV banner | FEED_HALL / FEED_HALL_1999 banners are blank cloth | the 1999 banner text changes only on V_HALL_ST_UP (D-CCTV) |
| 17 | AUDIOLIST extras | AMB_TAPE_HISS, GS_NET_SIGH, GS_LOOP_PRESSURE, M_END_THEME (Nice) exist | used (§5); GS_DRONE_* exist but the drone is procedural, so they are not defined |
| 18 | Voice | all 70 DESIGN lines + VX01 exist (71) | aliases D01_PASS, X01_FAINT reuse files (§9.4) |
| 19 | V_HALL_DOORS / V_EXT_PORCH | the porch steps rise in one, descend in the other; the thermos sits at x 0.585 | accepted; no content change |

### 9.6 What counts as an existing asset (policy for all authors)

1. Stills, close-ups, feeds, dark images and the light-only image listed in §9.1.
2. Depth maps listed in §9.1 (raw files under assets/src/assets/depth); variants reuse their base's map.
3. Clips in §9.2 and derived clips in §9.2a.
4. Sounds in §9.3 and voice files in §9.4.
5. Nothing else. No ambient masks, no new crops, no composites, no chat images or avatars, no doc page images. A new
   zero-cost derivative (a crop or composite) needs an entry in the asset manifests first; until then content uses
   the fallback this plan names.

---

## 10. Strings (REGISTRY: `game.strings`)

Define **every** key below (the font subset only sees characters in content). Values are final.

| Key | Value | Key | Value |
|---|---|---|---|
| title.start | 开始 | settings.quality.low | 低 |
| title.continue | 继续 | settings.fullscreen | 全屏 |
| title.confirmNew | 再点一次，从头开始 | settings.back | 返回 |
| title.settings | 设置 | settings.quit | 回到标题 |
| title.headphones | 请戴上耳机，在安静的地方玩 | on | 开 |
| title.motion | 开启体感视差 | off | 关 |
| title.motionOn | 体感视差已开启 | phone.open | 手机 |
| title.fullscreen | 全屏 | phone.chat | 消息 |
| title.homescreen | 在分享菜单里选“添加到主屏幕”，就能全屏玩 | phone.notes | 备忘录 |
| rotate | 请把设备横过来 | phone.flashlight | 手电筒 |
| loading | 加载中 | phone.back | 返回 |
| settings.title | 设置 | phone.caller | 未知号码 |
| settings.master | 总音量 | phone.incoming | 来电 |
| settings.amb | 环境音 | phone.noThreads | 没有消息 |
| settings.sfx | 音效 | phone.noService | 无服务 |
| settings.voice | 语音 | chat.deleted | (empty string `""`) |
| settings.music | 音乐 | chat.recalled | 撤回了一条消息 |
| settings.subtitles | 字幕 | chat.recalledSelf | 消息已撤回 |
| settings.jumpScares | 惊吓镜头 | chat.image | 〔图片〕 |
| settings.hints | 交互提示 | chat.members | 群成员（{n}） |
| settings.motion | 体感视差 | notes.empty | 没有备忘录 |
| settings.quality | 画质 | doc.close | 放下 |
| settings.quality.auto | 自动 | doc.mark | 用铅笔标记 |
| settings.quality.high | 高 | mark.true | 真 |
| settings.quality.medium | 中 | mark.false | 假 |
| choice.wait | …… | mark.unknown | ？ |
| compare.toggle | 对照 | trace.prompt | 用手指写下 |
| compare.same | 像是同一个人写的。 | trace.clear | 重写 |
| compare.diff | 不是一个人的字。 | ending.counted | 应到六人 |
| ending.erased | 查无此人 | ending.loop | 又是熄灯 |
| ending.return | 回到标题 | ending.continue | 继续 |

Beyond `UI_STRING_KEYS` (src/ui/strings.ts): `phone.date` 1月20日 星期日 · `phone.date.next` 1月21日 星期一 ·
`cctv.date` 2019-01-20 · `cctv.noSignal` 无信号 · `notes.added` 已记下. Not defined: `saved` (no save banner),
`chat.self` (the player is `me`), `ending.<id>.text` (every ending has a spec).

Other `game.json` fields: `title` 应到六人 · `subtitle` 大寒点名 · `start { "view": "V_302_DOOR", "hour": "23:00",
"minute": -10, "flags": §2 }` · `hands` §6.1 · `persistentFlags` §2 · `carryOver ["notes","marks"]` · `clock { "exit": 2,
"pushStep": 1, "closeup": 1, "idleSec": 45, "holdBefore": 2 }` · `battery [64, 41]` · `noteSections` §8 · `endings`
§5.9 · `credits ["应到六人", "本作品纯属虚构，与任何真实的人和学校无关"]` · `sequences {}`.

Key in-world labels (used by story choices, never in `strings`): 答到 · 不出声 · 照着写 · 放回去 · 躺下 ·
躺下，等到下一个整点 · 算了 · 开门 · 不开 · 跟她去 · 不去 · 陪她去 · 离开 · 回头看 · 嗯，三〇二的 · 把手贴在玻璃上 ·
三〇二的 · 是我 · 拉开床帘 · 拉开蚊帐 · 把暖水袋塞进去. Key subtitles: 你知道她叫什么，可笔尖落不下去。 ·
墨水洇开，又淡了，像写在雪上。 · 守则上好像多了一行字 (a `notify`).

---
## 11. Implementation decisions (for every mechanic that is awkward in this engine)

**D-COMBO — states that stack but have no composite still.** The engine swaps whole stills; patches are full frames
identical to their base outside their region, so two independent patches cannot both show. Rules (already encoded
in §3 variant order):
- `V_302_RIGHT`: the bed-6 net, when it is not in the current still, comes from the **loop** `L_BED6_NET_PP` (its
  region holds the netted bed). So PRINTS (03:00) and BED4SHUT (00:00) use their own still **plus** the net loop.
  BOTTLE stops the loop (the warmed net no longer breathes) — the bottle is therefore not visible at 03:00 when
  PRINTS is shown. NETDOWN beats PRINTS (the player's own act stays stable); in that branch 302 has no prints
  (the corridor and stairs still do). 01:00–02:59: the silhouette dark image wins and the loop is off.
- `V_302_DOOR`: erasure ≥ 1 (`NOPINK`) beats the sixth pair (`SLIP6`) and the 04:44 row (`SLIPDOOR`); erasure is
  the "legible at every level" track and the sixth pair has three other 00:00 echoes (net, cup, sixth breath).
- `V_302_WINDOW` / `V_302_LYING`: NETDOWN beats NET; the silhouette dark image applies 01:00–02:59 with the net up.
- Zero-cost fix proposed in CONTENT_ISSUES: local composites of disjoint patch regions (reserved ids
  `VAR_302_DOOR_SLIP6_NOPINK`, `VAR_302_DOOR_SLIPDOOR_NOPINK`, `VAR_302_RIGHT_NET_PRINTS`, `VAR_302_RIGHT_BOTTLE_PRINTS`,
  `VAR_302_RIGHT_NETDOWN_PRINTS`). Content must not reference them until they are in images.json.

**D-DARK — no ambient masks.** Dark views use `shader` with `glow` (saturated lights keep colour through clips) plus
`light` layers for exit signs, the porch bulb, lamps, the CRT, the heater, window snow light. `needsLight` hotspots
therefore count only inside the beam or a light layer (only `h_st_gate4f_dust` uses it). DRK_* stills are `image`
darks (they are already dark: low `level`).

**D-LYING — 躺下.** No crop with TX_CURTAIN exists. `V_302_LYING` is a close-up that reuses the V_302_WINDOW still with
its bed-6 states, two `dead` light layers as the curtain edge and quilt, and the 23:30 beam layer. Reached only by
`goto` from the 躺下 choice (`sys_bed4`); the bottom zone gets up (`back` V_302_RIGHT). `lying` = "in this view".
`in_bed_2330` = `{ "at": "V_302_LYING" }` when the clicks run.

**D-CHECK2330.** A background minute trigger at 23:30 plays 8 s of approaching shuffle and keys (the player can still
lie down), then a cutscene condition trigger runs the clicks. The soft cap starts the clicks wherever the player is
(`timer chapter` ≥ 790) after the two forced chat warnings (780/810 overlap is fine: the clicks start at 790).

**D-ROLLCALL.** 23:00: the waiting choice with V09 every 8 s (CONTENT_GUIDE §20.2); silence → X02 from bed 6, +1, and
no sixth 到. 05:30: only reached when `name_written` or erasure ≥ 3; 不出声 must be chosen **twice** (the "deliberate,
repeated choice"; R22 hisses between) before `erase_rc0530`. With erasure ≥ 3 周宁 is not called (V21). Without the
name and with erasure < 3 there is no bell and no roll call: ending 3 (DESIGN §8.3 "The bell doesn't ring").

**D-ENDEVAL.** `eval_0530` after the roll: erasure ≥ 3 → ending 2 (b if `name_written`); else name → ending 1; else
ending 3 (only reachable from `h53_chapter` directly). Ending 1's door is interactive: `end_1_door` ends without a
cutscene and `end_padlock` resumes on the padlock tap.

**D-HOLDS.** `hold 28` at start, released in 302 at ≥ 28; `hold 129` at 01:00, released in hall/office at ≥ 129
(CONTENT_GUIDE §19.4); :58 holds come from `holdBefore 2`.

**D-GATES.** Floors (s of `timer chapter`): 23:00 600 (from 22:50), 00:00 480, 01:00 540, 02:00 420; skipped on loop
nights. The 03:00 floor (540) is **not** applied to the tin step-out: stepping out of 414 with the tin always jumps
to 04:44 (the 4F loop already takes several minutes; DESIGN §7.5 gate). Caps 840 s everywhere (03:00 cap → 04:44).
01:00's gate also needs the sleep-talk replay (it plays on the first return to 302 after the call, 6 s in).

**D-STAIRS.** One `V_ST_DOWN` / `V_ST_UP` / `V_ST_GATE` set with the `floor` flag and self-exits (CONTENT_GUIDE
§20.12). 1F stair views are hall views (`V_HALL_ST_UP`, `V_HALL_ST_DOWN`) because their turns differ. Compressed
descents (the first 01:00 descent shows 3 again before 2 and 1; every descent from 04:44 runs to 1F) are cutscene
`goto` chains with `T_ST_DOWN_FAST`, started by a fast self-exit that sets `descent` and finished by `sys_descent`.
Ascents to floors 5 and 6 use `T_ST_UP_FAST`.

**D-LOOP3F.** Laps are self-exits on V_C_WEST (`T_C_WALK_W_LAP`, lap +1, wraps 3 → 1 with `loop3f_cycle` +1). The
lap-3 variant (VAR_C_WEST_1999) adds `x_c_west_turnback` over the back zone with `S_TURN`; JS1 fires on the
`enterView` of V_C_EAST (not on the exit). Turning back early resets the lap and sets `loop3f_turned` (the gate is
dark). Tier 3 sets `loop3f_straight`: the walk plays `T_C_WALK_W` in full to the 水房 and breaks the loop (JS1 skipped).
The toilet-follow branch drops the player into lap 1.

**D-LOOP4F.** Same pattern on V_4F_WEST, but with no footage: each lap is a dip to black (`style: "black"`) and the
turn-back a fade (polish round 3); the final lap is 3, or 1 with
`bed6_warmed`. Turns cannot change by state, so 414's door is reached by the exit `x_4f_east_414` on V_4F_EAST
(present once `loop4f_broken`), not by a turn. 04:44 / Tier 3 straighten it (`loop4f_straight`, `loop4f_broken`).

**D-JS.** Exactly three `jumpScare` actions: JS1 (`h00_js1`, sound GS_FLARE_STINGER, white flash, D01 if scares on;
fallback: beams layer + D01_PASS), JS2 (`glass_0200`, image C_GLASS_PALMS, GS_PALM_SLAM; fallback: slow bloom + knock
fade-in), JS3 (`h44_chapter`, sound M_EXERCISE, white flash + strobe, M_EXERCISE also on the PA; fallback: PA swell
with `fadeIn` 8 + pulse layer). No other action may flash, shake hard (> 0.25) or play a stinger.

**D-PHOTO — the 23:00 photo.** D_RULES_PHOTO is a doc; a note with the **same id** `D_RULES_PHOTO` (section album) is
added by `sys_rules_photo`. Tapping that note emits `ui:doc` with the id, and the engine opens the held doc. The photo
shows the lines visible when it was taken (`photo_*` copies of `line_*`).

**D-CROPSTATE.** Crop close-ups show the base raw: `C_SLIPROW` only at 23:00 with erasure 0, `C_CUPLEDGE` only at
23:00, `C_KEYBOARD` only while the key hangs (02:00+, not taken). In the other states the hotspot is a reaction
(subtitle + note: N_SLIP6 / N_SLIP_GONE, N_CUP6, N_HOOK_EMPTY).

**D-PULL — 程一.** First tap on a curtain listens (fingerprint); later taps offer [拉开床帘 / 算了]. Only bed 1 has a
pulled still (`VAR_302_LEFT_PULLED`, hard cut, reverts on leaving the view). Bed 6: tapping opens C_BED6_NET, whose
hotspot offers [拉开蚊帐 / 把暖水袋塞进去 / 算了] after the first listen. The net falls with a hard cut.

**D-MIRROR — 程三.** A dwell trigger (7 s on V_WR_MIRROR at 00:00) brings the shape and the two clicks, then a choice
[离开 / 回头看] with a 20 s timeout = stayed. 离开 writes 楼下 in the fog and moves to V_WR_OUT.

**D-TOILET — 程二.** 00:20: R10 from the door while 王小雨's chat messages arrive; choice [跟她去 / 不去] timeout 15 =
refused. 03:00: R11 beside the player; choice [陪她去 / 不去]; went → the toilets (stall shut) and R12.

**D-0200 — the knock.** It waits for the player to be in 302 during 02:00. The door choice [开门 / 不开] times out
(20 s) as refused. Refused → Y02, knocks moving away, then 咚、咚咚 below, repeated every 12 s by a background
condition trigger with per-location placement until the player reaches the hall. JS2 needs the knock to have been
heard (`frontdoor_0200` = "heard").

**D-AUDIO-LOCATION.** `sound`/`say` placements are relative to the **current location**, so scripted sounds that belong
to another place (the office phone, the knock below, 韩 at the chain, overhead steps) use an `if` per location with
the right direction, or play only where the player can hear them.

**D-CCTV.** One C_CCTV view, split4, the feeds in §3.7. CCTV #2 (the 1999 shape during the call) is shown by the
call sequence itself (`cctv open feed ch1_shape` for 3 s while P01 plays); #3 is a background `cctvFeed` trigger;
#4/#5/#6 are feed `when`s. Feed stills carry no readable banner, so only V_HALL_ST_UP's banner text changes in 1999.

**D-V13.** `say V13 wait:false` then a 3.6 s choice [三〇二的]: answering lets the file continue into part b (it
starts at 3.79 s after a recorded 2 s gap); a timeout `stopSound V13` before part b. `subs` carry both parts.

**D-STEPS.** No `step_<surface>` sounds: the FS_* step files are 8 s sequences and the build does not slice them, so
engine footsteps stay silent (a `check:content` warning per surface is accepted). Door, latch and gate foley come
from clip cues; scripted passes (overhead steps, 1999 echoes) use the sequences as moving sounds.

**D-PRINTS — the snow footprints in ending 1.** Decals are not supported. The prints are sound only (FS_SNOW_CRUNCH
moving away), between VAR_EXT_DAWN and the VAR_EXT_MOTHER dissolve.

**D-ONESHIRT.** `S_BAL_ONESHIRT` would need a sub-region of a region clip; a derived clip keeps its source region. The
balcony is simply still after 01:00 (DESIGN's "anything that moves is wrong" is carried by the frozen tree, the
straight snow and the still laundry).

**D-THEME.** M_END_THEME is on the `ui` bus so it survives `ending` (which stops every other bus) and carries the
ending-1 card and credits. Start it in `end_1_coda`.

**D-ENDTEXT.** DESIGN's ending-1 paragraph is split at sentence ends into separate fading lines (EndingLine has no
hold; ENGINE_ADDITIONS §7).

**D-FORUM.** No forum screenshot image exists: G3_0020_DOC is a `doc` message without `image` (a card bubble with the
post title) opening D_FORUM on `screen` paper.

**D-TX.** Paper looks are CSS (`paper` field); TX_* textures are not page images in this pass.

**D-LABELS.** Subtitle labels only on real roll-call PA lines (`韩姨（广播）`); every other line `label: ""`. Audio-only
tags are `Sound.caption`s (shown when a story `sound` action plays them).

**D-SIGNAL.** Bars: 302, c3, wash, st 1 (V_ST_DOWN on floors 2–3: 2, the half-landing window); bal 2; roof 3; hall,
office, laundry, b1, 4f, 414, ext 0. Real people `minSignal` 1, `del` 2, the confession lines 2. `force` only for:
Tier 3 fragments, PS_0444, the 04:44 confession push, the coda and ending-2 lines, and the 23:00 warnings.

**D-CHATTIME.** Every scripted message has an explicit `time` (DESIGN's minute; 1999 stamps for `del`).

**D-WARMED.** `bed6_warmed` (persistent) swaps the shiver for a slow sleeping breath at bed 6, stops the net loop
(BOTTLE still), makes the 4F loop one lap and adds the 暖水袋 in the dawn coda.

**D-XU2SMEAR.** 许二 is smeared for the whole night once `bed6_curtain_pulled` is set (DESIGN's "this hour block" read
as "this night").

**D-302PRINTS.** `prints_early` (a tap left running at 00:00) brings the prints at 01:00 on the 3F corridor and the
stairs; 302's own prints still wait for 03:00 (D-COMBO keeps the 01:00–02:59 silhouette).

**D-BREATH.** Breath puffs every 7 s while erasure < 2, everywhere except the heated office.

**D-LATE.** At 04:44 without the tin: the 4F corridor is straight, 414's drawer stands open (VAR_414_RIGHT_DRAWER),
"四一四" posts at once (or N_Q_414 at < 2 bars); 414 → V_4F_EAST (walk) → V_ST_DOWN@4 (walk through the gate) →
fast chain to 1F → V_HALL_WINDOW → office (`T_HALL_OFFICE`).

**D-SKIP.** Loop nights offer 躺下，等到下一个整点 in the bed choice when `mem_<hour>` is set (persistent, set by each
hour's gate) and that hour's count event has resolved; `skip_hour` runs the next hour change. Never offered at
03:00 (the tin must be taken each night) or later.

**D-BEACONS.** Tier 0 is built in (韩's keys, the knock). Tier 1 = `beacon_loud`, read by beacon pools/placements (§3)
and the 02:00 knock loop. Tier 2 = a question note + a deleted-account fragment (needs 2 bars). Tier 3 = the shortcut
flags in §4.4. Progress flags restart `stuck` (§5.1).

**D-NOGAMEOVER.** No ending is a failure screen; ending 3 loops with the pencil line and the persistent flags.

---

## 12. Known issues (already seeded into docs/CONTENT_ISSUES.md; each author appends under their own heading with an Edit, never rewriting the file)

1. Combination stills missing (D-COMBO): zero-cost local composites proposed with the reserved ids.
2. Crop variants missing for C_SLIPROW / C_CUPLEDGE / C_KEYBOARD (D-CROPSTATE): zero-cost crops.json entries per
   variant still proposed.
3. Ambient masks missing (D-DARK).
4. Footstep sequences not sliced; engine footsteps silent (D-STEPS); `check:content` warns per surface.
5. TX_CURTAIN lying overlay, TX_SNOWPRINT decals and the S_BAL_ONESHIRT sub-region are not possible (D-LYING,
   D-PRINTS, D-ONESHIRT).
6. Clips not generated: T_ROOF_DOOR, I_NET_PULL, I_CURTAIN_PULL (WORLD fallbacks), S_TURN_4F, S_JS2_PALMS (Nice).
7. C_414_WALL is used but missing from images.json (crop only).
8. Only bed 1 has a pulled-curtain still (D-PULL).
9. CCTV feed banners are blank; 1999 banner text cannot appear on the monitor (D-CCTV).
10. `tests/core/game-additions.test.ts` "the sample content never touches the signal bars" fails once the real
    content defines signal (CONTENT_GUIDE §24.2); it belongs to the engine owner (authors may not edit it).
11. `tests/core/schema.test.ts` names "the sample content" but only checks validity; it keeps passing.
12. The 03:00 floor is not applied to the tin step-out (D-GATES).
13. DESIGN §11 #2 (the 01:10 CCTV flip) is shown by forcing the monitor open during the call (D-CCTV).
14. 302's wet prints wait for 03:00 even with `prints_early` (D-302PRINTS).

---

## 13. Coordinate notes (areas and quads to refine against the real stills; ids are stable)

All areas come from `hotspotHints` in assets/manifest/images.json unless listed here. Areas were trimmed out of the
turn strips (x < 0.134, x > 0.866) and the back strip (y > 0.86); where a hint crosses a strip the trimmed edge is
0.135 / 0.86 / 0.85. **Close-up text from a crop:** for a crop rect `[cx0, cy0, cx1, cy1]` (assets/crops.json),
`x' = (x − cx0) / (cx1 − cx0)` and `y' = (y − cy0) / (cy1 − cy0)` convert parent-still fractions into close-up
fractions.

Estimated (no hint covers them; refine with the dev hotspot editor):
- `x_wr_wc` [0.78,0.20,0.86,0.85] on V_WR_TAPS (the toilet door is off frame; WORLD calls it a push-step).
- `x_bal_in` [0.40,0.88,0.95,1.00] on V_BAL (back into the room through the bottom strip; V_BAL has no turns).
- `x_off_out` [0.88,0.05,1.00,0.95] on V_OFF_BACK (the office door is behind the camera; V_OFF_BACK has no right turn).
- `x_laundry_back` [0.135,0.86,0.40,1.00] on V_LAUNDRY.
- `x_wc_back` [0.88,0.10,1.00,0.95] on V_WC_STALLS (door edge at the right).
- `x_hall_b1` [0.20,0.62,0.66,0.85] on V_HALL_ST_DOWN and `x_b1_up` [0.25,0.50,0.70,0.85] on V_B1_STAIRS (no hints for
  VAR_ST_DOWN_1F / VAR_B1_STAIRS; taken from V_ST_DOWN / V_ST_UP).
- C_ARCHIVE `h_archive_jan99` / `_dec98` / `_transfer` thirds of [0.20,0.25,0.86,0.75] (the open box; no hint).
- C_TEXTBOX `h_textbox_essay` [0.33,0.45,0.58,0.62] and `h_textbox_letter` [0.58,0.60,0.85,0.88] (only the cut-outs are hinted).
- C_BOOK `h_book_row6` [0.12,0.68,0.49,0.75] and the row text quads (rows ≈ 0.075 high from y 0.36 on the left page).
- C_DOORCARD card lines (card sleeve at crop x 0.333–0.500, y 0.798–0.964: below the 0.90 safe line on Safari; check).
- C_BOARD sheets (crop x 0.50–0.72, y 0.47–0.94; the two sheets split at x ≈ 0.61).
- C_KEYBOARD tag quads (tags not individually hinted; the 四楼 tag from V_OFF_BACK [0.53,0.33,0.56,0.39] → crop x 0.67–0.78, y 0.55–0.76).
- C_414_WALL six line quads (the wall fills the crop; keep inside x 0.10–0.90, y 0.12–0.88).
- C_414_CALENDAR crosses quad (grid at crop x 0.39–0.60, y 0.51–0.64) and C_414_COUNTDOWN card (crop x 0.42–0.60, y 0.39–0.60).
- C_LEADERS plate quads (board at crop x 0.28–0.72, y 0.14–0.83) and C_RULES_HALL sheet quads (crop x 0.31–0.55, y 0.29–0.71).
- C_BUNKTAGS tag quads (crop of V_B1_BUNKS tags [0.31,0.26,0.35,0.29] and [0.32,0.65,0.36,0.68] → x 0.31–0.40, y 0.04–0.11 and x 0.33–0.42, y 0.91–0.98).
- V_C_WEST `t_board_1999`, `t_door_notice`; V_C_DOOR `t_notice`; V_WR_MIRROR `t_fog`; V_ST_* `t_floornum` (panels from hints).
- Layer rects for light sources are hint rects (exit signs, bulbs, CRT, heater, mic); the 23:30 beam path and the
  JS1 beams are estimates.

---

## Additions by REGISTRY author

Everything below lives only in REGISTRY files. No id from §6–§10 was renamed or removed.

**New ids (REGISTRY-owned; nobody needs to push them):**
- Chat history messages (already read when a night starts, all before 22:50): G_CLASS `GC_2133_A`, `GC_2133_B`,
  `GC_2134` (before `GC_2241`); G_302 `G3_2231`, `G3_2232_A`, `G3_2232_B` (before `G3_2248_A/B`); P_MOM `PM_1902`,
  `PM_1915_ME1`, `PM_1916`; P_ST `PS_2140`, `PS_2141_ME1`, `PS_2141`. Every message from `me` (history and replies,
  except `PS_0444_ME1`) has `recalledWhen` erasure ≥ 2 (DESIGN §5 erasure 2: "消息已撤回").
- `lhx` carries a profile card in G_CLASS (高三（3）班　班主任 / 语文). No avatars (no assets).

**Documents (§6.2):**
- **D_RULES is fully positioned** (every block has `at`/`width`; only the `记得` block flows, top right), so the sheet is
  deterministic: the book lines overlap the signature, 韩A sits under rule 三, 韩B beside rule 四 (`r_hanB_ul` under it),
  许二 under rule 四, 许三 left of the signature, 韩C at the foot with 许一 right after it, 程露's tapes in the lower
  third, `r_zn1` in the top-right corner and `r_zn2`…`r_zn6` in two columns above 韩C. The layout was checked for
  overlaps (pencil-mark margins included) and rendered headless at iPad size with doc.css: everything fits with no
  shrink. Block ids exactly as §6.3.
- **D_RULES_PHOTO uses paper `laminated`, not `photo`**, with the identical positions (so the photo is a pixel diff
  of the sheet) and a small "照片　二十三点" label. `photo` paper reserves 85 % of the sheet for a page image and gives
  flowing text a 15u caption strip; no page image exists (§9.6). Lines follow `photo_*` (book, 许) and `zn<n>`.
- Ledger docs (D_DUTYLOG, D_BOOK, D_ARCHIVE_JAN99, D_DEC98, D_PAGE99), D_TRANSFER, D_XUEJI, D_ENVELOPE and D_WALL
  place their `记得` block with `at` (top right) so it never shifts the rows that positioned blocks align to (the
  duty-log margin note "又是六个"/"六个", 杜's red line on the torn page's row 6, the scraped line 6 and its
  light-only 言 on D_DEC98, 杜's values on the forged form).
- D_LEADERS lists exactly WORLD's four plates (郭振华, 何文斌, 杜建国, 冯立新). D_BOOK's date line matches C_BOOK
  ("二〇一九年一月二十日　星期日").
- D_RULES_HALL footer twins as specified (`strike: true` with `end1_coda`); the CSS strike takes the text colour
  (red). The blue ballpoint line of the coda is WORLD's `t_rh_strike` on C_RULES_HALL.
- The red notebook's pages are headed "<year>年　大寒" (no day: 大寒 falls on 21 January in some years); every page
  2000–2018 lists five invented 302 girls in bed order plus 许静 struck (2009 includes 程露 at bed 4 and 王小敏 =
  her "小敏"), with one or two lines of 韩 consistent with DESIGN §1.5 (2001, 2003, 2005 and 2012 verbatim; 2012 adds
  the returned money-order stub as print).
- The 失物招领 tag is not a document (WORLD text `t_lf_tag` + note `N_COAT`); 刘红霞's confession is chat
  (`PL_CONF_01`…`_11`).

**Sounds / voice / clips:** exactly §9.2–§9.4. Subtitles (`subs`) are cut at sentence ends (long sentences at commas)
with `t` from assets/voice_timings.json; the timing files' events are kept as audio-cue tags inside `subs`
(V08 〔叹气〕, V10 〔咳嗽〕, V17 〔呼吸〕×2). Y02 and VX01 are cut at their pauses. Sound `gain` values set relative
levels (files are loudness-normalised); stereo beds, GS_LOOP_PRESSURE, M_END_THEME and the engine ids are
`positional: false`.

---

## Additions by WORLD author

Everything below lives only in `content/locations/*.json`. No id from §3 was renamed or removed. Story authors may
target the new hotspot/variant ids only where noted; none of them needs a reaction trigger.

**New ids (all WORLD-owned, no story reaction):**
- Lit variants on close-ups the §3.0 rule covers but §3 did not list: `ST_LOCKER_LIT` (C_LOCKER, which also gets
  `dark` DK), `ST_BED6_NET_LIT` (C_BED6_NET: loop nights show the net at 22:50 with the tubes on).
- Lamp-state variants that follow their parent view: `ST_BOOK_DARK` (C_BOOK, 02:00/03:00, level 0.9),
  `ST_KEYBOARD_DARK` / `ST_KEYBOARD_0444` (C_KEYBOARD, as V_OFF_BACK), `ST_SLIP_DAWN` (C_SLIP, dawn → LIT).
- Text: `t_board_time_rows` on C_BOARD ("22:40　班主任查寝 / 23:00　宿管点名 / 23:30　宿管查寝", the timetable
  rows of D_TIMETABLE; hidden in lap 1).
- Layers: `beam` on C_DOORGAP (the 23:30 light through the gap, `check2330` = "sweep"); `ajar` on V_C_DOOR (a dark
  edge line at the door, hour = 03:00: "all 3F doors stand a crack open"); `arrow` + `window` on V_HALL_ST_UP and
  `arrow` on V_HALL_ST_DOWN (same stills as V_ST_UP / V_ST_DOWN); `window` + `crt` on C_SLIP (the office light,
  same hours as V_HALL_WINDOW).
- Pools: 302 `rustle` (MV_DUVET_RUSTLE 30–80 s at 04:44, WORLD §4.1 "restless"); st `beacon4f_on` (floor 4, the
  knock level with the player) and `beacon4f_lo` (floors 5–6, from below) beside `beacon4f` (now floors ≤ 3 only).

**Condition refinements (ids unchanged):**
- `x_st_gate_4f_unlock` also needs hour ≥ 03:00 (WORLD §2: 4F is locked at 02:00 even with the key in hand);
  `h_st_gate` therefore also shows on floor 4 before 03:00 while the gate is closed, key or not (R 30 rattle).
- `h_keyboard_key4f` and the brass-tag text `t_key_4` need `key_4f` = "board".
- Office `drawer` and 414 `knock414` exclude `beacon_loud`, so the loud twin pools never double the knock.
- `VAR_302_WIN_NET`, `DRK_302_WIN_SIL`, `VAR_302_WIN_NETDOWN` and their `ST_302_LYING_*` twins are off during
  `end1_coda` / `end2_morning` (V_302_RIGHT's dawn and ending stills have no net; the window view then shows the base).
- `h_c_west_board` is hidden in `VAR_C_WEST_1999` and `ST_C_WEST_GLIMPSE` (the 2019 board crop does not match the
  1999 still). `h_hall_glass` is hidden in `VAR_HALL_DOORS_DAWN` / `_OPEN`, `h_hall_padlock` in `_OPEN`; `_OPEN`
  also turns the glass frost off and spreads the snow layer over the floor.
- Dim fill lights (strength < 1) that only make sense in the dark carry `when: lights_out` (V_302_DOOR `doorgap`,
  V_302_RIGHT `window`, V_302_WINDOW `porch`, C_DOORGAP `gap`, wash `window` layers) or `not chain_off` (V_HALL_DOORS
  `porchpool`): in a lit view the renderer dims a light below strength 1.
- 302 `AMB_ROOM_NIGHT` drops to gain 0.25 from 04:44 (WORLD "thinned to near silence"); `AMB_DOGS_DISTANT` (302)
  and the lights-out `AMB_TUBE_HUM` (c3) carry tension windows [0, 0.7] / [0, 0.85]. Hall `AMB_DAWN_OUT` opens up
  with `doors_open` (occlusion flag link).

**Text and layout (engine text has no auto-fit: `size` × quad height is the font size and the quad width wraps it).**
Every overlay's `size` is computed so each line fits its quad on one line; where §3 gave a size it is the upper
bound. Line breaks added for narrow quads: `t_pennant` / `t_pennant2` "流动\n红旗", `t_notice` / `t_notice2`
"关于高三\n（2）班□□\n同学夜不归宿\n的通报批评", `t_lf_card` "失物\n招领", `t_rh_footer` "安全无小事\n七号楼建楼以来未发生一起安全责任事故"
(and `t_rh_strike` strikes both lines). `t_cal_crosses` follows a Sunday-first January 1999 grid (1 Jan = Friday):
"　　　　　××\n×××××××\n×××××××\n××××　　　" (20 crosses). `t_banner` quad moved to y 0.02–0.11 (inside the 4:3
visible frame). `x_laundry_back` widened to [0.04,0.86,0.72,1.00].

**Plate texts on C_LEADERS** (REGISTRY: please make D_LEADERS agree, or tell WORLD to change these):
`t_ld_head` 历任校领导 · `t_ld_1` 校长　郭振华　一九八四—一九九五 · `t_ld_2` 校长　何文斌　一九九五—二〇〇三 ·
`t_ld_3` 校长　杜建国　二〇〇三—二〇一四 · `t_ld_4` 校长　冯立新　二〇一四—.

**Coordinate notes (add to §13):** C_KEYBOARD tag quads are a two-row guess (row 1 y 0.30–0.40: 一楼 二楼 三楼 地下室;
row 2 y 0.60–0.70: 五楼 六楼 锅炉房, brass 四楼 at x 0.675–0.775, y 0.58–0.73). C_BOOK rows are 0.064 high from
y 0.36 (row 6 = y 0.68–0.744, matching `h_book_row6`); 应到 / 实到 at y 0.37 / 0.45 on the right page, the
correction lines at x 0.75 (五→六) and y 0.53 (修改人：周宁). C_414_WALL lines are slanted quads spread over
x 0.12–0.88, y 0.13–0.84. V_414_DOOR `t_roster` sits in the top of the roster frame [0.405,0.395,0.465,0.44].

---

## Additions by STORY-EARLY author

Everything below lives in `content/story/00_systems.json`, `10_h2300.json`, `20_h0000.json`, `30_h0100.json` and
`tests/playthroughs/10_early_hours.json`. Every id of §4.1–§4.4 and §5.1–§5.4 exists as written; nothing was renamed.

**New ids (owner's own files):**
- Triggers: `h23_chat_302` (10; flag `rc2300_over`: the 「302小窝」 messages after the roll call, see below),
  `h23_curtain1_reset` (10; the §5.2 `leaveView V_302_LEFT` reset), `h00_bed4shut_see` (20; entering V_302_RIGHT while
  `bed4_shut`: a rustle at bed 4 and the subtitle "我的床帘拉上了。帘子里，有人在喘气。"), `h00_lap1` (20; lap 1 entered:
  stops the tape hiss, pipes back on, the "something changed" detail per restart), `h00_loop_broken` (20; stops the
  tape hiss and restores the pipes when the loop breaks without JS1, i.e. by the Tier-3 straight walk).
- Sequences: `bed4_choice` (00; the 躺下 choice shared by `sys_bed4` / `sys_bed4_door`), `overhead_4f` (10; the 4F
  crossing, also run by 20's `h00_overhead_d/_e`), `v10_listen` (30; shared by `h01_v10` and `h01_boiler`).
- Flags: `rc2300_over` (bool, set at the very end of `rollcall_2300`), `loop3f_rounds` (int, +1 each time lap 1 is
  entered; 2 / 3 / ≥ 4 pick the restart detail: a far door closing, the mop bucket, "又是这条走廊。").

**Implementation details that differ from the letter of §4 / §5 (all deliberate):**
- **Phone ring cadence.** EL_PHONE_BELL_OLD (10.1 s) already holds the soft-onset tick plus two rings 4.6 s apart, so
  `h01_ring` re-rings at `timer ring` ≥ **9.2** (not 5.5) and `h01_ring_start` starts the timer with
  `{ "do": "timer", "id": "ring", "set": 9.2 }` so the first ring is immediate. **STORY-LATE:** for the 03:33 ring use
  the same `timer ring set 9.2` (with a plain `timer ring` the first ring comes 9.2 s late).
- **`pa_real_open` ends with `wait 1.8`** so the first name follows the throat-clear instead of overlapping it, and it
  leaves **EL_RADIO_STATIC looping** through the PA (an unpositioned loop runs until stopped). `rollcall_2300` stops
  it after V08 (`stopSound EL_RADIO_STATIC fade 1.5`). **STORY-LATE:** stop it after `rollcall_0530`'s last line, or
  in `end_1` where "the radio is switched off" before V17.
- **23:00 chat split.** `h23_chat_after` (flag `rollcall_2300`) sends only the class-group lines (DELJOIN at the
  moment of the answer). The 「302小窝」 lines ("刚才谁答了两遍" etc.) wait for `rc2300_over` (`h23_chat_302`), because
  the sixth 到 (X01) comes ~8 s after 周宁's answer and the messages must not arrive before it.
- **`sys_lines_*` are background** (they never hold the queue). `sys_lines_0444` sets `line_xu3` at once but buzzes
  after `wait 16`, so the notify lands after JS3's blast / fallback swell instead of in the middle of it.
- **Compressed descents** set `floor 1` *after* the final `goto V_HALL_ST_DOWN` (V_ST_DOWN has no floor-1 variant, so
  setting it before would flash the base "3"). The first-descent chain holds 0.4 s on "2".
- **Cutscene flags added:** `sys_bed4` / `sys_bed4_door` (the skip path fades to black), `h00_toilet_fake` (keeps the
  player in 302 while R10 plays), `h00_mirror` (the shape beat). **Background added:** `h01_chat_0102` (it waits 30 s),
  `h01_sleeptalk` (∞; it re-checks `{ at: 302 }` after its 6 s wait and re-arms when the player left; `sleeptalk_done`
  is set last so the 01:00 gate never cuts the replay).
- `h01_phone_look` is declared **before** `h01_pickup` (the pickup clears `phone_ringing`, which would let a later look
  trigger run right after the call).
- **23:30 check placement:** 韩 comes from the stairwell end (east): in 302 the shuffle/keys glide az 70 → 0; when the
  cap runs the check with the player outside 302, the clicks come from the corridor's stair end (c3, 10 m) or far and
  occluded (wash, balcony), never at arm's length (no encounter).
- **Lap 3 order:** the echo-less steps arrive at the player's back first (4 s), stop, then the 5 s silence (DESIGN
  §9.3 "drop 5 s, then the scare"); every lap beat waits 2.5 s for the lap clip to finish before it plays.
- `pull_bed6` cuts to V_302_RIGHT (`goto … style cut`) so the player sees VAR_302_RIGHT_NETDOWN, then the subtitle.
- `h00_chapter` sends `GC_DEL_L_0000` (你还在。) itself on loop nights, ahead of the 三〇二 / 冷 / 门口 burst, as §5.10
  wants; 90's `loop_del_0000` sending it again is a no-op (chat dedupes by id).
- `h01_chapter` sets `door_left_open` when the hour turns with the player outside 302 (the 00:00 gate usually fires in
  the corridor, so "宿舍门咋开着" needs it). `G3_0102` / `G3_0103` are guarded by erasure < 3 (they address 老周).
- **Nudge guards:** `nudge2_2300` only after the roll call; the 00:00 tiers only while the loop is unbroken (and the
  N_Q_0000 note only once the player has walked it); the 01:00 Tier 2/3 only while `call_0110` = "none".

**Preload requests for WORLD (CONTENT_GUIDE §11.4; story `say` / `sound` media are not warmed automatically).**
These scripted ids are in no view `preload`, location ambience, pool or clip cue, so on a first run they can arrive
late (a one-shot is dropped after 0.3 s, a voice line becomes subtitles-only after 2.5 s):
- every 302 view and V_C_EAST / V_C_WEST / V_C_DOOR / V_WR_TAPS / V_BAL (where the 22:58–23:00 beats can start):
  `V01 V02 V03 V04 V05 V06 V07 V08 V09 R01 R02 R03 R04 ZN01 R05 R06 OS_BREAKER_CLUNK GS_PA_CHIME BR_THROAT_CLEAR
  OB_PHONE_VIBRATE`, plus `A01` and `A02` (radio through the floor at 23:50 / at the 01:00 card) and `GS_WIND_DIES`;
- the 302 views: `R10` (00:20), `R14 R15 R16 R17` (sleep-talk), `FS_BUNK_LADDER` (V_302_RIGHT, V_302_DOOR);
- C_LOCKER: `OB_CAMERA_SHUTTER`; C_DESK4: `OB_THERMOS_POUR` (with `OB_THERMOS_CAP`, `OB_HOTWATER_BOTTLE`);
  V_WR_TAPS: `OB_TAP_SQUEAK`; every view where the 04:44 book calls can be answered: `R19`.

**Playthrough** `10_early_hours` (jump scares off): 22:50 → read the rules → answer → lie down for the check →
00:00 → three laps and the turn (JS1 fallback) → 01:00 → first descent → office → the 01:10 call → duty log →
back to 302 → sleep-talk → 02:00. It passes against the current content.

---

## Additions by STORY-LATE author

Everything below lives in `content/story/40_h0200.json`, `50_h0300.json`, `60_h0444.json`, `70_h0530.json`,
`80_endings.json`, `90_loop.json` and `tests/playthroughs/20_ending1.json`, `30_ending2a.json`, `31_ending2b.json`,
`40_ending3_loop.json`. Every id of §4.4 and §5.5–§5.10 exists as written; nothing was renamed.

**New ids (owner's own files):**
- Triggers: `h02_glass_beacon` (40; Tier 1 in the hall: one soft 咚、咚咚 at the doors every 15 s while `glass_ready`
  and `beacon_loud`), `h03_conf_delivered` (50; the confession has really reached 2 bars), `h03_ring_end` (50; an
  unanswered 03:33 ring stops at 04:00 or at 04:44), `h03_tin_early` (50; loop nights only, see below),
  `h44_row6_blank` (60; row 6 tapped with no record and no knowledge of her name), `h44_v13_end` (60; clears
  `v13_playing` when V13 part b ends), `end_door_beacon` (80; the chain shivers every 30 s until the player draws it).
  Reactions `h03_r_4f_barrier`, `h03_r_414_window`, `h03_r_414_mug`, `h03_r_desk6_mug`, `h03_r_desk6_prints`,
  `h03_r_414_roster`, `h03_r_textbox_cutout`, `h03_r_cal_look`, `h03_r_countdown_look`, `h03_r_roof_horn`,
  `h03_r_roofedge_rect` (50, all hours: every "R 50" hotspot of §3.10–§3.12).
- Sequences: `knock_open_0200`, `knock_refused_0200`, `glass_answer_0200` (40; the branches of `knock_0200` /
  `glass_0200`), `han_rattle_0444` (60; 韩's chain and keys heard from upstairs, by location).
- Flags: `toilet_trip` (bool; the 03:00 陪她去 trip is running), `conf_delivered` (bool), `v13_playing` (bool; V13
  part b is playing, the curtain is quiet to taps). Timers: `knock` (02:00 knock cadence, also the hall beacon),
  `end1` (ending-1 door beacon); `ring` is reused with `set 9.2` (STORY-EARLY's cadence).

**Implementation details that differ from the letter of §5.5–§5.10 (all deliberate):**
- **02:00.** `h02_knock_loop` also needs hour = 02:00 and places the knock per location (302 az 0; c3 az 90 toward the
  stair end; balcony az 170 el −60 from the yard below, less occluded; 水房 far and faint; stairwell by `floor`, the
  floor-2 shake 0.2). `knock_below` is also cleared by `h02_chapter`, `h02_gate`, `h02_cap` and `h03_chapter`.
  `h02_hall_arrive` restarts `timer knock`. In `knock_0200`: 2.5 s after GS_FROST_CREEP and 1.4 s after GS_KNOCK_CHECK
  before Y01; `say Y02 wait:false` with OB_PEN_WRITE 6.3 s in (REGISTRY issue 3); DR_DORM_OPEN / DR_DORM_CLOSE around
  the 1999 glimpse. In `glass_0200`: tension 0.9 right after the scare; scares on → `palms_bloom` true, chain rattle,
  `wait 6` (the variant's 6 s dissolve completes after the 0.45 s flash) before the melt; fallback → `wait 2` (already
  bloomed for 10 s) and no chain rattle. `nudge2_0200` adds N_Q_0200 only once the knock was heard.
- **03:00.** `h03_lhx_0302` is background (it waits 2 s); `h03_invite` is a cutscene (its 陪她去 branch is a goto
  chain). `h03_invite` and `h03_sunting` wait until 15 s into the hour on loop ≥ 2 nights so 302's voices never talk
  over X12 (`loop_echo_2`). `h03_out_chat` is guarded by `toilet_trip` (being background, it would otherwise fire
  during the trip to the toilets). `h03_conf_read` reads `conf_delivered` instead of the bars at the moment the thread
  is opened. `h03_call_0333` uses `timer ring set 9.2`. `h03_lap3` / `h03_warm_lap` wait 2 s for the lap clip;
  `h03_warm_lap` also plays the knock from behind. `h03_4f_broken`, `h03_414` and the tension of `h03_tin` need
  hour = 03:00 (the 04:44 straightening and the late route keep JS3's tension). `h03_basin`: OB_ENAMEL_BASIN 1.2 s
  into S_BASIN, `basin_down` after the clip. `h03_tin` plays OB_PAPER_HANDLE, not OB_TIN_OPEN (I_DRAWER_414's cues
  already play DR_DRAWER_WOOD and OB_TIN_OPEN). `chain_drop` places the chain per location. The 03:00 and 04:44
  nudges are guarded by `record_found` / `name_written`. `h03_tin_early`: loop nights loosen the 4F chain from 00:00
  (`loop_del_0000`), so the tin can be taken before 03:00 and the step-out never happens at 03:00; lying down in 302
  at 03:00 holding it then runs `hc_0444` (otherwise only the cap would end the hour).
- **04:44.** `h44_chapter` adds an OS_TUBE_CLUNK_ON on 4F / the stairs at the strobe (scares on). `h44_han_door` does
  nothing when the player is in the hall or the office at 04:45 (no encounter); `h44_han_early` cancels it and adds
  the back-room curtain rings ("the curtain still moving", WORLD §4.6). `h44_chat_0445` sends only G3_0445_A at
  04:45; **`h44_chat_0446` runs at minute 347** and sends G3_0445_B ("广播在喊老周的名字") 5 s and G3_0446 9 s after the
  first book call (DESIGN's 04:45 stamp would put 王小雨's line before any call; the display times are unchanged).
  The book calls click EL_MIC_TAP on the desk when the player is in the office. `h44_row6` is offered when the record
  is held or her name is known (`xu_name_heard`, `xu_char_known`, `forged_seen`), else `h44_row6_blank`; 照着写
  re-checks `writing_closed` (a choice left open across 05:25). Hotspot reactions that end a state
  (`h44_row6_closed`, `h44_curtain_after`) are declared **before** the active ones, because candidates re-check their
  `when` in order and writing the name would otherwise fire the "closed" subtitle in the same tap. The 04:44 looks
  (`h44_window`, `h44_mic`, `h44_drawer`, `h44_curtain_after`, `h44_row6_closed`) also answer at 05:30 (dawn texts;
  nobody else owns 05:30). `write_name` plays a second OB_PEN_WRITE 2 s after the trace (the number, 五→六 and the
  signature that ST_BOOK_WRITTEN reveals). `h44_close` is background and stops V13 before the rings.
- **05:30.** `h53_chapter` runs the hour ritual (pipes off, silence 4, PA crackle) before the 起床铃 card, and sets
  `writing_closed`, `han_at_door` false, `phone_ringing` false; the ending-3 path is silence 3 → `end_3` (no bell, no
  card). `rollcall_0530` waits 5 s between the bell / tubes and `pa_real_open`.
- **Endings.** `end_1` and `end_2` stop EL_RADIO_STATIC (`pa_real_open`'s loop); `end_1` clicks OB_LIGHT_SWITCH on the
  PA ("the radio is switched off"). `end_1_door` sets `end1_keys` after the arrival (the window is seen sliding open)
  and starts `timer end1` for `end_door_beacon` (there is no auto-open: the door is the player's). `end_1_out`: one
  FS_SNOW_CRUNCH gliding 2 m → 16 m over 6 s instead of five overlapping 6 s copies; `doors_open` is set 0.6 s into
  SC_FRONTDOOR so the base clip dissolves back onto the open-door still. `end_1_coda` / `end_2_morning` set
  `end1_coda` / `end2_morning` before their `goto` (no flash of the 1999 net). `end_3`'s roll-back steps 330, 270,
  210, 150, 90, 30, 0, −10.
- **Loop.** `loop_echo_1` is a **condition** (hour = 00:00, 30 s into the hour, in 302 or c3, not JS1-armed, not in
  laps 2–3) instead of minute 100: loop nights drop the floors, so the clock usually never reaches 00:40 inside 00:00.
  `loop_del_0000` has priority 1 (20's `h00_chapter` also sends GC_DEL_L_0000; chat dedupes).
- **Dev presets:** `dev.02:00` (in 302, before the knock), `dev.03:00` (key taken, JS2 answered), `dev.04:44` (tin
  held, in the office), `dev.05:30` (name written); `dev.end1` / `dev.end2` (= 2a) / `dev.end3` set flags and enter
  05:30.

**Preload requests for WORLD** (story `say` / `sound` media are warmed only by view `preload`, ambience, pools and clip
cues; these are in none of them):
- every 302 view: `FS_1999_COTTON` (02:00), `R11 R18 R20` (03:00), `X12` (loop ≥ 2 at 03:00), `E01 E02 FS_GIRLS_RUN
  AMB_TAPE_HISS` (loop echo; also on the c3 views);
- every view where the 04:44 book calls can come (302, c3, st, 4f, 414, hall, office): `C01 C02 C03 C04 C05 ZN01`
  (with STORY-EARLY's `R19`); V_OFF_DESK / C_BOOK: `EL_MIC_TAP OB_LIGHT_SWITCH`; V_4F_EAST and the st views:
  `OS_TUBE_CLUNK_ON`; C_TIN: `OB_PAPER_HANDLE`;
- 05:30, every view (the card and a 4 s silence give it time): `EL_SCHOOL_BELL OS_TUBE_CLUNK_ON OUT_BOILER_START V16
  V03 V04 V05 V06 V07 V09 R01 R02 R03 R04 R22 ZN01 V21 V17 X09 V19 V22 V23 V24 X01_FAINT A02`;
- ending 1: V_HALL_WINDOW `DR_SERVICE_WINDOW V20`; V_EXT_PORCH `FS_SNOW_CRUNCH M01 X10 OS_TUBE_CLUNK_ON`; V_302_RIGHT
  `M_END_THEME R23 R25 OB_SUITCASE_WHEELS`.

**Playthroughs** (all pass against the current content): `20_ending1` (scares on: 02:00 knock refused → descent →
JS2 answered → hand on the glass → key → back to bed → 03:00 real invitation (went) → 4F unlock, three laps, the turn
→ 414 → the tin → step out: JS3 → late descent → office → 照着写 → 05:30 答到 → the padlock → `counted`),
`30_ending2a` (scares off: no name, two book calls answered → `erased` a), `31_ending2b` (no tin at 04:44: late route,
ink fades twice, then the name copied; 不出声 twice → `erased` b), `40_ending3_loop` (no name → `loop` with zn1 and the
persistent `mem_2300` / `bed6_warmed`; G3_2252_LOOP, GC_DEL_L_0000, the loose 4F chain at 00:00; a second loop
adds zn2).

---

## Additions by the integrator

Cross-file fixes after the four authors' pass (details and reasons in CONTENT_ISSUES "INTEGRATOR"):

- **00_systems.** `bed4_choice` offers 躺下，等到下一个整点 at 23:00 on loop nights once `rollcall_2300` is resolved.
  `skip_hour` at 23:00 runs `check_2330` when the check has not happened, then `hc_0000`. New triggers `sys_page_log`
  and `sys_page_book` play OB_PAGE_TURN on `h_off_log` and `h_book_page`.
- **10_h2300.** `h23_warn_780` and `h23_warn_810` keep their ids but fire at `timer chapter` ≥ 740 and ≥ 765, before
  the 790 s cap check. `h23_warn_810` also needs `not {at: 302}`. `h23_r_bed6_cases` plays OB_STRAW_MAT.
- **30_h0100.** In `h01_ring`, the far-below bell applies when loop ≥ 3 or hour = 03:00, at 302, c3, st, wash, bal,
  4f and 414.
- **50_h0300.** `h03_r_desk6_mug` plays OB_MUG_SET.
- **90_loop.** `zn_line` starts with OB_PENCIL.
- **Locations (preloads).** The STORY-EARLY and STORY-LATE preload requests are merged into `preload`. Preload-only
  variants are appended last on the listed views; each has no still and `fade: 0`:

  | Variant | When | Preloads |
  |---|---|---|
  | `ST_<VIEW>_PRE2300` | `hour = 23:00` | the roll call: V01–V09, R01–R04, ZN01, X01, X02, the PA signature, A01 |
  | `ST_<VIEW>_PRE0000` | `hour = 00:00` | A02, GS_WIND_DIES |
  | `ST_<VIEW>_PRE0444` | `hour ≥ 04:44` | C01–C05, R19, and the 05:30 roll call and ending lines |

  `<VIEW>` is the view id without `V_`.
- **Fonts.** The four handwriting sources in `assets/fonts-src/` carry 〇 □ ═ · → ░ 玥 borrowed from LXGW WenKai, and
  every subset was rebuilt.
- **Playthroughs** (tests/playthroughs), all run in real time through the hour gates:

  | File | Covers |
  |---|---|
  | `50_ending1_direct` | ending 1, direct route |
  | `51_ending1_thorough` | ending 1 with every optional beat, scares on |
  | `52_ending2a_erasure` | ending 2a |
  | `53_ending2b_silent` | ending 2b, with a book call answered and 我在 |
  | `54_ending3_loop_ending1` | ending 3, then a loop night with the skips → ending 1 |
  | `60`–`67_softlock_*` | the DESIGN §6.1 cases |
  | `random-walk.test.ts` | seeded random sessions, including loop nights |
