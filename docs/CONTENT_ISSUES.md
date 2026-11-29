# CONTENT ISSUES

Things the content needs that the assets or the engine cannot give, with the free workaround used. Seeded by the
content lead from docs/CONTENT_PLAN.md §12. **Authors append under their own heading with an Edit (never rewrite the
whole file):** what DESIGN needs, what the content does instead, and the fix that would close the gap.

## Seeded by the content lead (CONTENT_PLAN §12)

1. **Combination stills missing** (CONTENT_PLAN D-COMBO). Patches are full frames identical to their base outside
   their region, so two independent patches cannot show together: NET+PRINTS, NET+BED4SHUT, SLIP6+NOPINK,
   SLIPDOOR+NOPINK, BOTTLE+PRINTS, NETDOWN+PRINTS. Workaround: the bed-6 net comes from the `L_BED6_NET_PP` loop over
   the PRINTS / BED4SHUT stills; NOPINK beats SLIP6/SLIPDOOR; NETDOWN beats PRINTS. Fix (zero cost): composite the
   disjoint regions locally from the raws and record them in images.json under the reserved ids
   `VAR_302_DOOR_SLIP6_NOPINK`, `VAR_302_DOOR_SLIPDOOR_NOPINK`, `VAR_302_RIGHT_NET_PRINTS`, `VAR_302_RIGHT_BOTTLE_PRINTS`,
   `VAR_302_RIGHT_NETDOWN_PRINTS`; then add them as the last variants.
2. **Crop variants missing** for C_SLIPROW, C_CUPLEDGE and C_KEYBOARD (D-CROPSTATE): the crops are cut from the base
   raw, so they cannot show the sixth slippers, the sixth cup or the empty 四楼 hook. Workaround: the close-up is
   offered only in the base state; other states get a subtitle and a Notes line. Fix (zero cost): one crops.json
   entry per variant still (same rect), recorded in images.json.
3. **No ambient masks** (`assets/depth/<view>_amb.png`) exist (D-DARK). Workaround: `shader` darkness with `glow` and
   `light` layers for every lit source. Fix: draw masks locally (greyscale, 1024×768) and add `ambientMask`.
4. **Footstep sequences are not sliced** (D-STEPS). FS_* step files are 8 s sequences; AUDIOLIST planned the build to
   slice them into `_01…`, but it does not. Workaround: no `step_<surface>` sounds (engine footsteps are silent;
   `check:content` warns once per surface); clip cues carry the door and gate foley. Fix (zero cost): slice the
   sequences at silence (ffmpeg silencedetect), record them, define `step_tile`, `step_stairs`, `step_wet`,
   `step_dust`, `step_snow`, `step_concrete`.
5. **Not possible in this engine**: the TX_CURTAIN lying overlay (V_302_LYING reuses the V_302_WINDOW still with
   `dead` light layers as the curtain edge), TX_SNOWPRINT decals in ending 1 (the prints are sound only), and
   `S_BAL_ONESHIRT` (a derived clip cannot take a sub-region of a region clip; the balcony stays still after 01:00).
6. **Clips not generated**: T_ROOF_DOOR (push-step with DR_STEEL_DOOR), I_NET_PULL (hard cut + OB_NET_RUSTLE),
   I_CURTAIN_PULL (hard cut + MV_DUVET_RUSTLE); Nice S_TURN_4F (→ derived S_TURN_G) and S_JS2_PALMS (→ the
   C_GLASS_PALMS jump-scare image).
7. **C_414_WALL** is used (crop in assets/crops.json, raw present) but has no images.json entry.
8. **Only bed 1 has a pulled-curtain still** (VAR_302_LEFT_PULLED). Pulling beds 2, 3 and 5 is sound and a subtitle.
9. **CCTV feed banners are blank cloth**: the 1999 banner text cannot appear on the monitor; it changes only on
   V_HALL_ST_UP (engine text).
10. **Test owned by the engine**: `tests/core/game-additions.test.ts` › "the sample content never touches the signal
    bars" asserts sample-only behaviour and fails once the real content defines `signal` (CONTENT_GUIDE §24.2).
    Content authors may not edit it.
11. `tests/core/schema.test.ts` › "the sample content validates unchanged" only checks validity; it keeps passing.
12. **The 03:00 floor (540 s) is not applied** to stepping out of 414 with the tin (D-GATES).
13. **DESIGN §11 #2** (the 3-second 1999 flip on 通道1 during the 01:10 call) is shown by opening the monitor from
    the call sequence for 3 s (`cctv open feed ch1_shape`), because the desk view has no live screen composite.
14. **302's wet prints wait for 03:00** even when a tap was left running at 00:00 (the corridor and stairs show them
    at 01:00), so the 01:00–02:59 silhouette is kept (D-302PRINTS).

## REGISTRY

1. **D_RULES_PHOTO is on `laminated` paper, not `photo`** (CONTENT_PLAN §6.2 says photo). `photo` paper reserves
   everything but a 15u strip for a page image, and no image exists (§9.6), so the sheet's ~600 characters would sit
   in pale text over an empty dark rectangle. The photo reuses D_RULES's exact positions instead (a true diff) with a
   "照片　二十三点" label. Fix if a photo frame is wanted: an engine paper option for an image-less photo, or a
   rendered page image of the 23:00 sheet recorded in images.json.
2. **Handwriting fonts lack 〇** (and □, ═): LongCang (韩), MaShanZheng (girls) and ZhiMangXing (杜) have no glyph for
   〇, so 三〇二 / 二〇一九 in 韩's ledgers, the red notebook, the clerk's 学籍卡 values etc. show the system font's ring
   (DESIGN §13.3 asked for the check). `r_hanB_ul` "══════" also falls back (a plain double line, acceptable). Content
   keeps DESIGN's 〇. Fix (zero cost): write 零 in handwriting, or add a 〇 glyph to the subset. XiaolaiSC (程露) and
   LiuJianMaoCao (庞大夫) are not in assets/fonts-src yet; `npm run fonts` downloads them (check their coverage then).
3. **Stage cues are not in the voice files.** The manifest notes say the build lays EL_PA_CRACKLE into V01 and
   OB_PEN_WRITE into Y02's widened pause, but scripts/lib/build-media.ts does neither. V01 is covered (h23_pa_2258
   plays the crackle first). For Y02 (STORY-LATE `knock_0200`), play `OB_PEN_WRITE` at {0,0,1.5} occlusion 0.45 about
   6.3 s after `say Y02 wait:false` (between 许静—— at 5.54 s and 缺 at 7.91 s). The subtitles carry no 〔笔声〕 tag so
   nothing is captioned that is not heard.
4. **V17's pre-roll is short.** The file has ~1.9 s of breath before 六号床 (manifest: "the build still extends the
   pre-roll to ~8 s", it does not). `end_1` / `end_2` run `silence 8` before V17, which ducks everything, so the
   "eight seconds of her breathing on the mic" (DESIGN §8.1) are near-silent and the breath starts with V17. Fix:
   extend the raw's pre-roll at build, or play a breath sound on the PA during the silence (none in AUDIOLIST fits 韩).
5. **C_414_WALL** (seeded issue 7) still needs an images.json entry from the manifest owner (crop in
   assets/crops.json, raw present).
6. **Torn page's later lines** use a paler blue (rgba 0.72) with small rotations instead of `faded: true` (opacity 0.36
   plus blur would make her four admissions hard to read). D_RULES_HALL's struck footer uses the CSS strike, which takes
   the text colour (red); the blue ballpoint line is WORLD's `t_rh_strike` on C_RULES_HALL (DocBlock has no strike
   colour).

## WORLD

1. **No auto-fit for engine text.** The renderer sets the font size to `size` × quad height and wraps at the quad
   width, so a long line in a narrow quad wraps and overflows. Every overlay's `size` is computed to keep each line
   on one line (CONTENT_PLAN "Additions by WORLD author"). Some in-world text is therefore small on the scene views
   (the 1999 量化考核表 on V_C_WEST ≈ 12 px, the notice on V_C_DOOR, the timetable rows on C_BOARD); the close-ups
   and the document reader carry the readable versions. Fix: an engine `fit` option, or larger quads after the
   coordinate pass against the real stills.
2. **4F at 02:00.** WORLD §2 keeps 4F locked at 02:00, but the key can be taken at 02:00. `x_st_gate_4f_unlock`
   therefore also needs hour ≥ 03:00 and the gate hotspot `h_st_gate` (rattle) covers floor 4 before 03:00. The
   exit has no `locked` actions (the plan's contract), so the rattle comes from the hotspot.
3. **C_BED6 after the net falls.** With `bed6_curtain_pulled`, bed 6 opens C_BED6 (bare frosted slats); there is no
   close-up of the collapsed net (VAR_302_RIGHT_NETDOWN / VAR_302_WIN_NETDOWN exist only as room views). Fix: a crop
   of VAR_302_RIGHT_NETDOWN toward bed 6 (zero cost, crops.json), then a `ST_BED6_NETDOWN` variant.
4. **Window view in the endings.** V_302_WINDOW / V_302_LYING have no dawn or ending stills; during `end1_coda` /
   `end2_morning` the bed-6 net variants are switched off there so the window view shows the base (bare slats,
   lit at dawn) instead of the 1999 net that V_302_RIGHT's dawn stills no longer show. Fix: crops of
   VAR_302_RIGHT_DAWN / END2B are not possible (different framing); a dawn edit of V_302_WINDOW would be needed.
5. **Warmed net at 03:00.** D-WARMED wants the warmed net still, but at 03:00 (not pulled) VAR_302_RIGHT_PRINTS has
   no net, so the net comes from `L_BED6_NET_PP`, which breathes. Same root as seeded issue 1
   (`VAR_302_RIGHT_BOTTLE_PRINTS` would fix it).
6. **Doors ajar at 03:00** are a dark edge line on V_C_DOOR only (the `ajar` layer); V_C_EAST / V_C_WEST have no
   per-door shading (no stills, no masks).
7. **Per-floor 03:00 beacon** in the stairwell: three pools (`beacon4f` floors ≤ 3 from above, `beacon4f_on` floor
   4 level, `beacon4f_lo` floors 5–6 from below), because a pool's elevation cannot follow the `floor` flag.
8. **C_LEADERS plates**: the board has 13 blank brass plates; four engine lines are laid over its middle (names
   other than 杜建国 are invented: 郭振华, 何文斌, 冯立新). D_LEADERS (REGISTRY) must agree; listed in CONTENT_PLAN
   "Additions by WORLD author".
9. **Lit-view light layers.** In a lit view the renderer dims every light layer whose intensity is below 1; fill
   lights that belong to the dark carry `when: lights_out` (or `not chain_off`) so the prologue and dawn stills are
   not darkened in patches.

## STORY-EARLY

1. **Scripted media are not warmed (33 ids).** CONTENT_GUIDE §11.4: `say` / `sound` media load only through a view
   `preload` (WORLD-owned), location ambience/pools or clip cues. The 23:00 roll call (V01–V09, R01–R04, ZN01,
   OS_BREAKER_CLUNK, GS_PA_CHIME, BR_THROAT_CLEAR), the prologue chatter (R05, R06), A01, A02, GS_WIND_DIES, R10,
   R14–R17, R19, FS_BUNK_LADDER, OB_CAMERA_SHUTTER, OB_PHONE_VIBRATE, OB_THERMOS_POUR and OB_TAP_SQUEAK are in none of
   them, so on a first (uncached) run a voice line can fall back to subtitles only and a one-shot can be dropped.
   Content does nothing extra (story files cannot preload). Fix (zero cost): WORLD adds the ids to the views listed in
   CONTENT_PLAN "Additions by STORY-EARLY author" → "Preload requests".
2. **The phone bell file holds its own tick and two rings** (EL_PHONE_BELL_OLD, 10.1 s). DESIGN's "a tick of the
   bell, then a normal ring" is therefore inside the file; the ring repeats every 9.2 s (not the plan's 5.5 s, which
   would overlap the file with itself). STORY-LATE's 03:33 ring should start its timer at 9.2 too.
3. **No breathing loop can sit behind 周宁's drawn curtain** (DESIGN §4.4 程二 break: "周宁's curtain is closed with
   breathing behind it"). Every breath loop is already a 302 placement, and `stopSound` on it would mute that
   placement for the rest of the visit. Workaround: on entering V_302_RIGHT while `bed4_shut`, a one-shot
   MV_DUVET_RUSTLE at bed 4 and the subtitle "我的床帘拉上了。帘子里，有人在喘气。". Fix: a dedicated breath file
   (none exists), or a placement on V_302_RIGHT with `when: bed4_shut` (WORLD, e.g. BR_SLEEP_FAINT at {315,25,1.5}).
4. **"The view drifts, inviting the turn"** before JS1 (DESIGN §9.1) has no engine feature (no camera drift action).
   The lap-3 beat uses the steps stopping at the player's back, the pipes stopping and a 5 s silence instead.
5. **"Something changed" on each loop restart** (DESIGN §4.4 程五) has no stills. Workaround: a sound or a subtitle per
   restart (a far door closing; the mop bucket by a door; "又是这条走廊。"), counted by `loop3f_rounds`.
6. **The 23:30 check with the player outside 302** (the soft-cap path) has no DESIGN staging. The clicks come from the
   corridor's stair end (c3) or far and occluded (水房, balcony), so 韩 is never at arm's length (no encounter).
7. **Listening to a curtain** cannot raise that one bed's breathing placement; the fingerprint is carried by the
   subtitle tag (〔李佳怡：慢，鼻子里轻轻哨响〕 …) and the 呼吸 note, as DESIGN §2.2 allows for players without sound.
8. **The real roll call's radio bed** (EL_RADIO_STATIC through the PA, started by `pa_real_open`) is a loop that runs
   until stopped; 10 stops it after V08. STORY-LATE must stop it after the 05:30 roll call (or in `end_1`, where the
   radio is "switched off for the first time all night").
9. **C_BED6_NET has no net-down state**: pulling the net from the close-up cuts back to V_302_RIGHT so the
   VAR_302_RIGHT_NETDOWN still is seen (DESIGN "the net drops away on frosted slats").

## STORY-LATE

1. **04:45 chat before the first book call.** DESIGN §7.6 stamps 王小雨's "广播在喊老周的名字" at 04:45, but the first
   call (C01) comes at 04:47 (60 s after JS3, never during the blast). Workaround: G3_0445_A ("广播咋响了？？") goes out
   at 04:45 (the exercise music); G3_0445_B and G3_0446 follow the first call by 5 s and 9 s (`h44_chat_0446` at
   minute 347). Their display stamps stay 04:45 / 04:46. Fix: restamp them 04:47 in chat.json if the clock mismatch
   matters.
2. **Loop nights and the tin before 03:00.** The 4F chain is loose from 00:00 on loop nights (DESIGN §8.3), so 414 and
   the tin are reachable from 01:00, while the 03:00 gate is "step out of 414 holding the tin". If the tin was taken
   early, nothing would end 03:00 but the cap. Workaround: `h03_tin_early` (loop ≥ 1): lying down in 302 at 03:00 with
   the tin runs the 04:44 change (JS3 then plays wherever the player is). Writing still waits for 04:44.
3. **Loop echo 1 "about 00:40".** Loop nights drop the pacing floors, so the 00:00 hour usually ends long before the
   clock reaches 00:40 (minute 100). Workaround: `loop_echo_1` is a condition 30 s into 00:00 while the player is in
   302 or c3 (not during laps 2–3 or JS1).
4. **JS2 palms with scares on.** A variant's `fade` applies both ways: after the 0.45 s C_GLASS_PALMS flash the view
   returns to clean glass and the prints dissolve back in over 6 s before they melt. Workaround: the scare path holds
   6 s (chain rattle, silence) so the prints are fully up before the melt starts. Fix: separate fade-in / fade-out on
   variants, or a hard-cut variant for the instant after the slam.
5. **Ending 1's snow footprints** are a single moving FS_SNOW_CRUNCH (seeded issue 5: no decals); V17's breath
   pre-roll is short (REGISTRY issue 4), so `silence 8` before V17 is near-silent in endings 1 and 2b.
6. **CCTV #3 is not covered by the playthroughs:** the headless runner raises `cctvFeed` only for `cctv` actions, not
   for entering C_CCTV, so `h02_reenact` runs only in the real game (checked by reading, not by a script).
7. **Scripted media are not warmed** (as STORY-EARLY issue 1): the 02:00–05:30 voices and one-shots listed in
   CONTENT_PLAN "Additions by STORY-LATE author" → "Preload requests" are in no view `preload`. Fix (zero cost): WORLD
   adds them.
8. **Fonts:** the new subtitles and the 五点半 / 起床铃 card add characters; run `npm run fonts` before a build.

## INTEGRATOR

Fixed in content (all recorded in CONTENT_PLAN "Additions by the integrator"):

1. **The second 23:30 warning never came.** `h23_warn_810` (孙婷 "老周你人呢") waited for 810 s, but the cap runs the
   check at 790 s, so a player outside 302 got one warning, not DESIGN §6.1's two. The warnings now fire at 740 s and
   765 s, and the second one only while the player is outside 302 (DESIGN marks it *(if out)*).
2. **The loop-night 23:00 skip was never offered.** `bed4_choice` required `check_done` at 23:00, and the 23:00 gate
   fires the moment the check is done, so 躺下，等到下一个整点 could never appear in that hour. A lying loop-night player
   waited about 13 real minutes for the check. The skip now appears once the 23:00 roll call is resolved; `skip_hour`
   runs `check_2330` first (the player is in `V_302_LYING`, so `in_bed_2330` is true) and then `hc_0000`.
3. **The 03:33 recovery ring was silent upstairs.** `h01_ring` placed the bell only in the office, hall, laundry and
   basement, plus "far below" on loop ≥ 3. DESIGN §7.5 says "the phone rings below", so the far-below placement now
   also covers hour = 03:00, from 302, the corridor, the stairs, the 水房, the balcony, 4F and 414.
4. **Scripted media were not warmed** (STORY-EARLY 1, STORY-LATE 7). Every id in both preload requests is now in the
   views' `preload`. The heavy hour-bound sets are preload-only variants: `ST_<VIEW>_PRE2300` (the real roll call),
   `ST_<VIEW>_PRE0000` (the 01:00 card's radio and wind) and `ST_<VIEW>_PRE0444` (book calls, the 05:30 roll call and
   the ending lines). They have no still and `fade: 0`, so nothing on screen changes.
5. **Unused sounds** are now wired where AUDIOLIST says they belong:
   - OB_STRAW_MAT on bed 6's cases;
   - OB_MUG_SET on desk 6's frozen mug;
   - OB_PAGE_TURN on the duty log and on tonight's book (`sys_page_log`, `sys_page_book`);
   - OB_PENCIL when 周宁's loop line is written (`zn_line`).

   EL_PA_FEEDBACK stays unused, because a feedback squeal is outside DESIGN's startle budget.
6. **Handwriting fonts lacked 〇 □ ═ · → ░ 玥** (REGISTRY 2). The cached sources in `assets/fonts-src/` (LongCang,
   MaShanZheng, ZhiMangXing, LiuJianMaoCao) were patched with those glyphs, borrowed from LXGW WenKai (OFL, like the
   targets) and fitted to each hand's 口 box. `npm run fonts -- --force` then rebuilt every subset, and 仃 〇 □ are
   now in all seven `public/fonts/*.woff2`.
   - **Caveat:** `assets/fonts-src/` is git-ignored. If it is wiped, the script downloads the unpatched originals and
     those four hands lose 〇 again.
   - **Proper fix** (owner of `scripts/`): a fallback-glyph merge step in `scripts/subset-fonts.ts`. The integrator's
     patch script is `scratchpad/integrator/patch_fonts.py`, which is not durable.

Still open:

7. **Optional 00:00 beats are often skipped by the gate.**
   - **The false toilet call:** it needs 302 at minute ≥ 80 inside 00:00. Idle time adds 1 minute per 45 s, and the
     gate fires 480 s into the hour once the loop is broken, so a direct player usually never reaches 00:20.
   - **The 水房 mirror, the sixth cup and the tap:** these are only reachable at 00:00 after the loop breaks.
     - JS1 lands the player in `V_C_EAST`, which is in c3.
     - If the 480 s floor has passed by then, the hour turns at once.
   - **Why this follows DESIGN:** it says "the hour turns in the corridor". The beats are optional, and the
     thorough playthrough reaches them by breaking the loop early.
   - **Possible fix, if wanted:** gate on `{at: 302}` or a dwell in c3, so the player has time to walk west after JS1.
8. **The 03:33 ring needs clock minutes.** At 45 s per idle minute, the 03:00 cap (840 s) lands near 03:18. So the
   recovery call only comes to a player whose actions add 15+ game minutes in 03:00. The red notebook carries the call
   either way. The soft-lock playthrough reaches it by reading the duty log repeatedly in the office.
9. **The headless runner cannot cover** `h02_reenact` (CCTV #3, a `cctvFeed` event) or `h03_conf_read` (a
   `chatOpen` event). They were checked by reading and in the browser pass only.
10. **check:content warnings left on purpose:**
    - `D_RULES_PHOTO` "never opened": a false positive, since the album note with the same id opens it (D-PHOTO).
    - ~~`I_LOCKER_R` unused~~: removed in polish round 1 (POLISH_TODO 1).
    - `step_<surface>`: D-STEPS.
    - JS1 / JS3 "neither clip nor image": an intended white flash (D-JS).
    - EL_PA_FEEDBACK unused (item 5).
11. **Real assets built into `public/`.** The integrator ran `assets:crops` and `assets:build`, and `assets:check` now
    reports 412/412 real (0 placeholders), C_414_WALL included. The frame-match report (docs/reports/frame-match.md)
    rates most generated transitions POOR against their stills. One case is visible in the browser:
    `L_BED6_NET_PP` (first frame ↔ still 0.42) shows a lighter rectangle over the dark V_302_RIGHT. POLISH_TODO 2
    keeps this loop, so the seam is left for the polish pass (a softer region feather or a re-grade of the loop).

## Polish round 1 (WORLD/ASSET fixer)

Fixed in `content/locations/*.json`, `content/clips.json`, `scripts/` and the rebuilt `public/assets/` (details in
docs/POLISH_TODO.md and the round-1 report). INTEGRATOR #11's lighter rectangle is closed: the bed-6 net clips were
cropped twice by the build (a 4:3 region crop looked like a full frame); the build now reads
`assets/manifest/video.json` and the loop matches the still (frame-match first↔still 0.42 → 0.72). Every still,
depth map, dark edit and feed is now centre-cropped, so variants, loops and light-only edits stay registered.

Open, for the owners of other files:

1. **`60_h0444.json` › `write_name`:** stop `EL_RADIO_STATIC` instead of `AMB_RADIO_COUNTY`. After the 01:00 sign-off
   (A02) the office, hall, corridor and stairwell radio placements now play static, not the talk programme (DESIGN
   §7.3). Until the story changes, the 04:44 "radio clicks off" only happens when `true_silence` ends the placement
   (an ambience fade, not a click). `80_endings.json` › `end_1` already stops both.
2. **`00_systems.json`: the locker closing sound.** `C_LOCKER` no longer has a `backClip` (the reversed `I_LOCKER_R` is
   gone, POLISH_TODO 1), so backing out is a silent 450 ms crossfade. Add
   `{"id": "sys_locker_close", "on": "leaveView", "target": "C_LOCKER", "once": false, "actions": [{"do": "sound", "sound": "DR_LOCKER", "at": {"az": 340, "el": -10, "dist": 0.8}}]}`.
3. **`00_systems.json` first-descent gotos (about lines 722 and 765):** use `T_ST_DOWN_FAST_1F` instead of
   `T_ST_DOWN_FAST` for the gotos into `V_HALL_ST_DOWN`. The copy fades to black and has `endFade` 0.6, so the
   landing window no longer morphs into the basement gate. It is built; `check:content` warns "never used" until then.
   The exit `x_st_down_1f` already uses `T_ST_DOWN_1F`.
4. **`00_systems.json` › `sys_breath_puff` scope** (POLISH_TODO 3, needs the lead's call): it fires everywhere but the
   office, including warm 302 and the corridor. The approved scope is the balcony, the roof, the hall's inner doors and
   4F: add `{"any": [{"at": "bal"}, {"at": "roof"}, {"at": "4f"}, {"at": "V_HALL_DOORS"}]}` to its `when`. DESIGN §5 also
   uses breath as the erasure-0 marker, so confirm the trade-off first.
5. **`src/render/shaders.ts` steam mix:** steam is mixed at most 0.6 (`min(1.0, lp.y) * 0.6`), so the ending-1 thermos
   steam on `V_302_RIGHT` (now white, rising from the mouth) barely reads on the pale wall. Raise the cap to about 0.9
   or composite steam additively.
6. **Engine: clip arrivals that differ from the clip's last frame.** The content workaround covers the 302 door
   (`T_DOOR_OUT_N` from 01:00), the corridor door (`T_DOOR_IN_N` once the net is up), the balcony (a walk once the net
   is up) and the 1F landing (`T_ST_DOWN_1F`). Still morphing inside the 130 ms end fade: `VAR_C_EAST_PRINTS` /
   `VAR_ST_DOWN_PRINTS` (03:00), `VAR_WR_TAPS_CUP6`, `VAR_ST_UP_6F`, `VAR_OFF_BACK_NOKEY`. The general fix is in
   `Game.takeExit` / `goto`: when the resolved arrival differs from `clip.to`, play the end fade at 600 ms or more
   with a slight brightness dip.
7. **Walk foley:** POLISH_TODO 1 names `FS_SLIPPER_TILE`, which is not in sounds.json, and engine footsteps are silent
   (seeded issue 4, D-STEPS). The new walks (office door, the 414 door both ways, the open 4F gate, the balcony from
   00:00) therefore carry only their door sound.
8. **Tests touched for the build scripts:** `tests/tools/media.test.ts` and `tests/tools/additions.test.ts` now cover the
   manifest region-crop flag, the centre crop, the cloth retouch helpers, the derived-loop seam blend and the
   frame-blended slow-down.

## Polish round 1 (STORY/TEXT fixer)

Fixed in `content/story/*.json`, `content/docs/*.json`, `chat.json`, `voice.json`, `sounds.json`, `notes.json` and the
playthroughs. INTEGRATOR #7 (the toilet call, the forum post, 刘红霞's 00:16 chips) and #8 (the 03:33 ring) are closed:
those beats are now keyed to the `chapter` timer as well as the clock. The 00:00 chat (G3_0011…G3_0022, PL_0016_*)
has no fixed `time` any more, so its stamps follow the phone clock. The 00:00 gate also waits for the 程二 test
(`toilet_fake` ≠ none, or 660 s), and for JS1 to finish. The 23:30 check comes to a player lying in bed at 560 s (the
clock is set to 23:30). The approach ends on a saved timer, and A01 plays before the 零点 card if it has not been
heard yet.

Open, for the owners of other files:

1. **`content/locations/hall.json` › `V_HALL_ST_UP` › `ST_HALL_ST_UP_1999` addText:** "热烈欢迎省教育厅评估验收组莅临我校" →
   "热烈欢迎省教委评估验收组莅临我校". In January 1999 the provincial office was still the 教育委员会; it became 教育厅 in
   the 2000 reforms. D_CLIPPING now says 省教委, so the banner disagrees until this changes. DESIGN §11 and WORLD's
   V_HALL_ST_UP line carry the same text.
2. **`assets/crops.json` + `content/locations/c3.json` › `C_DOORCARD`** (visualA finding, confirmed on
   polish/game/70_doorcard.png): line 5 (马晓蕾) is cut at 1180×820, and lines 4–5 sit under the back chevron. Proposed
   rect [0.36,0.27,0.70,0.61] with the quads in the finding (t_card_head … t_card_5, t_pennant2, t_notice2,
   h_doorcard_read; drop t_plate2), then `npm run assets:crops`. Check first whether the round-1 centre crops already
   moved it.
3. **`assets/crops.json` + `content/locations/b1.json` › `C_BUNKTAGS`** (visualB, confirmed on
   polish/visualB/shots/h5_C_BUNKTAGS_torch.png): both asset tags fall outside the visible frame. Proposed rect
   [0.13,0.19,0.69,0.75], t_bt_a [[0.321,0.125],[0.393,0.125],[0.393,0.179],[0.321,0.179]], t_bt_b
   [[0.339,0.821],[0.411,0.821],[0.411,0.875],[0.339,0.875]], `h_bunktags_read` [0.18,0.06,0.61,0.86]. Then
   `npm run assets:crops`.
4. **`content/clips.json` › `S_BASIN`:** add
   `"cues": [{"t": 1.57, "sound": "OB_ENAMEL_BASIN", "at": {"az": 90, "el": 30, "dist": 2.5}, "gain": 0.5}]` (the basin
   hits the floor at frame 47), then drop the then-branch `sound` from `h03_basin`. Until then the story
   plays the clang 1.75 s after the overlay call. It also sets `basin_down` at 2.2 s, so the down still dissolves in
   while the overlay is still up, and the basin no longer pops back onto the shelf (checked in the browser).
5. **Engine (`src/render/director.ts`), overlays during a same-view dissolve.** `playOverlay` attaches to
   `this.current`, which is still the outgoing scene during a `fade` swap. When the scene is replaced by a picture of the
   same view, `swapTo` should carry `overlayOverride`, `overlayAlpha` and the video pin over to the new scene (or
   `playOverlay` should attach to `this.d.b`). The content works around it (`h00_mirror` waits 3 s after `mirror_two`
   before S_WR_SHAPE; `h03_basin` as in 4).
6. **`assets/AUDIOLIST.md`:** §3.6 row R23 → "……六号床那边，不冷了。" (the subtitle now matches R21 / V17 and the TTS input).
   Drop the "the digit 6 becomes 六 (R23)" clause in §3.5.
7. **DESIGN sync** (story text only, nothing to build): §4.2 and the documents now sign 县第一中学**政教处** (the
   county-high-school office for dorm rules and 通报批评; 学生处 is a university term). §7.5 the mother's letter ends
   "（村小学王老师代笔）" (DESIGN §1.4: she could not read). D_LETTER's title is 许静妈妈的信, because 妈的信 reads as the
   curse 妈的. §8.1 R23 is written with 六. The timetable now begins "5:30　起床　宿管点名 / 6:00—6:30　早操".
8. **Small side effect (accepted):** the 01:10 and 03:33 rings now set `phone_ringing` at the start of the 3 s silence,
   so that a save in the silence cannot lose the ring. A player who taps the phone inside those 3 s answers it before
   the first bell.

## Polish round 1 (ENGINE fixer)

Fixed in `src/` (ui.css + Overlays.tsx, bootstrap.ts, shaders.ts, director.ts, layers.ts, video.ts, new
render/darkmatch.ts) with tests in `tests/`. Items for the owners of the other files:

1. **`docs/CONTENT_GUIDE.md` sync (engine semantics changed):**
   - §12 `endFade`: an `endFade` of at most 0.3 s (the default 0.13 included) now **starts that long before the clip
     ends**, while its last frames still play, so a clip that is still moving at its end no longer halts before the
     dissolve. A longer `endFade` (darkness handoffs, the lap blackout) still starts from the clip's last frame, and `0`
     is still a hard cut.
   - Clip start (transitions and base-layer `playClip`): the view now dissolves (0.15 s) into the clip held on its
     frame 0, and the clip runs after that; `onStart` / cue t0 is when it starts running. Frame 0 must keep matching the
     start still (it does for every current clip).
   - §11.2: a view that comes on screen out of a clip (the end of a transition, or the view shown after a base-layer
     `playClip`) ramps its active layers in from nothing over their `in`, at most 0.4 s (`in: 0` still shows at once),
     instead of showing them at once; layers that are off or fading out stay hidden. Sweeps restart on arrival.
   - §9 dark `level` for `mode: "image"`: it still grades only the loop / overlay delta over the DRK_ still. Clips into
     or out of the view now grade to the level measured from the DRK_ still itself (302 sil ≈ 0.9, V_BAL / V_ROOF ≈ 0.6),
     so `level` no longer needs to approximate the picture.
2. **`content/locations/hall.json` › `VAR_HALL_DOORS_DAWN`** (SC_FRONTDOOR): add
   `"addLayers": [{"id": "frost", "kind": "frost", "when": false, "out": 2.5}]` so the 03:00 frost (strength 0.75)
   thaws during the 3 s wait between `chain_off` and the clip. The clip shows clear glass, so the frost still drops in
   the 0.15 s dissolve into it. The end of the scene is fixed in the engine (the open-door view no longer inherits the
   pre-clip frost and its snow ramps in).
3. **`content/clips.json`, optional:** `"endFade": 0.3` on `T_BAL_DOOR`, `T_DOOR_IN`, `T_GATE_4F`, `S_TURN` and
   `I_LOCKER` (their last frames match the arrival stills, scale 0.998–1.008, but are still moving: 1.7 % of the width
   in the last 0.13 s). With the engine change above the dissolve then covers their last 0.3 s of motion instead of the
   default 0.13 s.
4. **`VAR_4F_WEST` / `_TORN` slogan strip** (visualA): nothing to do in the engine. The game webps in the working tree
   (rebuilt 10:49) already show the strip without the pseudo-characters; the committed ones still have them, so commit
   the rebuilt files together with their raws.

## Polish round 2 (STORY/TEXT fixer)

Fixed in `content/story/*.json`, `content/docs/*.json`, `chat.json`, `sounds.json` and `notes.json`; all 18 playthroughs
pass. Closed from earlier lists: WORLD/ASSET round 1 #2 (the locker close: `sys_locker_close`) and #3 (the first
descents now enter `V_HALL_ST_DOWN` with `T_ST_DOWN_FAST_1F`, checked in the browser). Behaviour changes worth knowing:

- **02:00 knock:** before the knock, `AMB_TAPE_HISS` and echo-less `FS_1999_COTTON` steps approach the door (6 s);
  the drain has a caption, and a player watching the door (`V_302_DOOR` / `C_DOORGAP`) gets 「门缝底下的光整整齐齐。没有影子，
  没有脚。」 before the handle turns. `h_doorgap_look` recalls the clue after the knock (its old `frost_creep` /
  `knock_active` branches could never be reached).
- **The 23:00 photo** is now taken at the start of `rollcall_2300` when the player has not opened the 守则 yet, so it
  is always the true 23:00 sheet; `sys_rules_photo` only runs while there is no photo. (DESIGN §3 says "on first view".)
- **Laps are no longer progress:** `sys_prog_loop3f_lap` / `sys_prog_loop4f_lap` are gone, so a lapping player gets
  Tier 1–3 (the corridor straightens near 720 s).
- **Loop nights:** the 01:10 hold also releases on loop ≥ 3 (heard far below); the loop-1/3+ echo waits for the pipes
  and the 00:00 gate waits 11 s for it (`timer echo1`); `h03_tin_early` waits 14 s for X12 on loop 2+.
- **`hc_0444`** clears `js3_pending` first, so the 03:00 cap and the 414 exit can no longer run it twice.
- **04:44:** `han_at_door` ends on a saved timer (`h44_han_door_end`); `h44_han_early` lost its shake and the rattle
  is at gain 0.45.
- **05:30 with scares off:** the tube clunk is overhead at gain 0.35 and the lights come on through a 0.3 s dip and a
  1.5 s fade; `end_3`'s clunk is overhead at 0.5 (0.3 with a dip with scares off).
- **`h01_net_sil` is removed** (see 3 below). `check:content` now warns "S_NET_SIL never used"; that is expected.

Open, for the owners of other files:

1. **A01 says 晴 while it snows** (`voice.json` + the audio). There is no start-offset field for voice lines, so this
   needs a trimmed file: `ffmpeg -ss 2.85 -i assets/src/assets/audio/vo/a01.wav` (with a 40 ms fade-in) → rebuild
   `public/assets/audio/vo/a01.m4a`; shift A01's words in `assets/voice_timings.json` by −2.85 s (durationSec 4.14).
   Then, in the same change, `voice.json` › A01: `"text": "……后半夜风力减弱，无风，最低气温零下二十二度……"`,
   `"duration": 4.15`, `"subs": [{"t": 0, "text": "……后半夜风力减弱，无风，"}, {"t": 2.35, "text": "最低气温零下二十二度……"}]`.
   Do not change voice.json before the audio, or the subtitle and the voice disagree. The 2019 duty-log header already
   says 小雪.
2. **`assets/crops.json` + `content/locations/c3.json` › `C_DOORCARD`** (still open from round 1 STORY #2; seen again on
   polish/va2/shots/ipad_doorcard.png: the plate is cut at the top, line 5 at the bottom, lines 2–5 sit on the back
   strip). Rect [0.36,0.27,0.70,0.61] and the remapped quads as listed in round 1 (new = 1.2353·old − [0.0882, 0.3971];
   drop `t_plate2`; `h_doorcard_read` [0.30,0.56,0.56,0.82]), then `npm run assets:crops`.
3. **`assets/crops.json` + `content/locations/b1.json` › `C_BUNKTAGS`** (still open from round 1 STORY #3; seen on
   polish/vb2/shots/bunktags_torch.png: tag 5 is cut at the top, tag 6 sits under the back chevron). Rect
   [0.13,0.19,0.69,0.75], `t_bt_a` [[0.321,0.125],[0.393,0.125],[0.393,0.179],[0.321,0.179]], `t_bt_b`
   [[0.339,0.821],[0.411,0.821],[0.411,0.875],[0.339,0.875]], `h_bunktags_read` [0.18,0.06,0.61,0.86], then
   `npm run assets:crops`.
4. **Engine: dark-footage overlays (`S_NET_SIL`).** The overlay is mixed into `lit`, so on a `dark.mode: "image"` view
   `dk = DRK + (darkGrade(lit) − darkGrade(still))` crushes the net region to a black rectangle for 4 s, and the beam
   shows the silhouette (polish/va2/shots/sil_t10.png). Proposed: `dark?: boolean` on LoopRef / overlay `playClip`,
   a `uOverDark` uniform that skips the lit mix and composites the clip into `dk` after the delta. Once that exists,
   restore the trigger in `30_h0100.json`:
   `{"id": "h01_net_sil", "on": "dwell", "target": "V_302_RIGHT", "after": 8, "when": {"all": [{"hour": {"gte": "01:00"}}, {"hour": {"lt": "03:00"}}, {"not": {"flag": "bed6_curtain_pulled"}}, {"not": {"flag": "bed6_warmed"}}]}, "actions": [{"do": "playClip", "clip": "S_NET_SIL", "layer": "overlay", "wait": false, "dark": true}]}`.
   The DRK still keeps the seated silhouette meanwhile.
5. **Footsteps (D-STEPS, POLISH_TODO 1):** procedural walks are still silent. Slice single steps from the existing
   sequences with `silencedetect` (`FS_SLIPPERS_PASS` → tile/stairs/wet, `FS_SNOW_CRUNCH` → snow, `FS_COTTON_SHUFFLE`
   → dust/concrete) into `public/assets/audio/step_*.m4a`; the next story round then adds `step_tile`, `step_stairs`,
   `step_wet`, `step_dust`, `step_snow` and `step_concrete` to `sounds.json` (AudioEngine looks up `'step_' + surface`).
6. **DESIGN / CONTENT_PLAN sync** (text only):
   - §1.4 item 7: the 县报 reported it on **22 January** (D_CLIPPING is dated 一九九九年一月二十二日　星期五).
   - §1.5 and §7.5 red notebook: the last entry reads "最后一年了。楼要拆了，开春我也退休了。" ("我也该走了" read as a death
     hint); the 2004 page adds "守则换了新印的。／两点那条，四楼那条，我都又写上了。" (the 2001 and 2003 rules predate the
     September 2003 reprint).
   - §7.3 duty log header: 小雪, not 晴.
   - §8.1 coda chat and §10 confession: 刘红霞 types "302" (GC_0532_A, PL_CONF_02); the ghost account keeps 三〇二.
   - D_TRANSFER: the 学校意见 stamp is 县第一中学**教务处** (学籍 and transfers).
   - §7.4: the knock pre-beat now has the echo-less steps and tape hiss before the knock.
   - CONTENT_PLAN registry: new notes `N_CMP_XU_NOTE`, `N_CMP_XU_XUEJI`; new triggers `sys_cmp_xu2n`, `sys_cmp_xu3n`,
     `sys_cmp_xu1x`…`sys_cmp_xu3x`, `sys_locker_close`, `h44_han_door_end`; removed `sys_prog_loop3f_lap`,
     `sys_prog_loop4f_lap`, `h01_net_sil`; new timers `echo1`, `han_door`.
7. **`npx tsc --noEmit`** reports one error, in the untracked `scripts/lib/retouch.ts` (line 465, `Buffer<ArrayBufferLike>`),
   which is not a story file.

## Polish round 2 (WORLD/ASSET fixer)

Fixed in `content/locations/*.json`, `content/clips.json`, `scripts/` and the rebuilt `public/assets/`. The build now
cleans assets with existing files only (`scripts/lib/retouch.ts`): the phone-charger cable that hung in a closed loop
from bed 4 is removed from the 12 stills that showed it and from `T_DOOR_OUT` / `T_DOOR_OUT_N` / `I_LOCKER` (the
cable swings on its own in the generated clips, so its polygons are tracked per frame: `scripts/lib/retouch-tracks.json`);
the full-length figure in `VAR_WR_MIRROR_TWO` and `S_WR_SHAPE` is now a faint frosted head-and-shoulders smudge (body
pasted back from `v_wr_mirror`); bed 6's net is pasted into `var_302_right_bed4shut` / `_prints`. Round-2 STORY #7
(the `tsc` error in `retouch.ts`) is closed.

Open, for the owners of other files:

1. **DESIGN §11 (line 715), WORLD.md line 464, CONTENT_PLAN line 712:** the 1999 hall banner now reads
   "热烈欢迎省教委评估验收组莅临我校" (`hall.json` › `ST_HALL_ST_UP_1999`); replace 省教育厅 there.
2. **`20_h0000.json` › `h00_mirror` › `onTimeout`, optional:** the shape is now a faint smudge at head height in the
   reflected doorway, just left of the crack. 「那个影子一直在裂缝里，没有走。」 still reads as "the cracked part of the mirror";
   「那个影子一直在门口，没有走。」 would be exact.
3. **Engine (`src/render/director.ts`), loops after a turn:** the incoming loop stays at alpha 0 for about 390 ms of the
   450 ms turn, so `L_302_CURTAINS` still fades in after the picture lands. Bed 6's net no longer depends on it (it is in
   the stills now). Proposed: in `turn()`, after `await this.ready(scene, 2500)`, add
   `if (scene.loop) await this.pool.whenLoaded(scene.loop, 300)`, or preload the turn neighbours' loop files on arrival.
4. **Engine (`src/render/shaders.ts` › `frostField`), untested:** edge-origin frost (`top` / `bottom` / `left` /
   `right`) still has straight sides. A fan from the origin edge: after `g` is computed,
   `if (from > 0.5 && from < 4.5) g = clamp(g + 0.55 * pow(abs((from < 2.5 ? u.x : u.y) - 0.5) * 2.0, 2.0), 0.0, 1.0);`.
   The 302 door frost now grows from the door gap (`from: "top"`, also in `C_DOORGAP`).
5. **If `C_DOORCARD` is re-cropped** (round-2 STORY #2, rect [0.36,0.27,0.70,0.61]): `t_pennant2` is now
   [[0.56,0.5],[0.71,0.5],[0.71,0.62],[0.56,0.62]] (size 0.4, inside the pennant's wide top band); remapped it is
   [[0.6035,0.2206],[0.7888,0.2206],[0.7888,0.3688],[0.6035,0.3688]].
6. **Tests touched for the build scripts:** `tests/tools/media.test.ts` (its "a still without retouch" example moved
   from `v_302_door` to `v_302_left`) and the new `tests/tools/retouch.test.ts` (row median, trimmed gain fit,
   keyframes, coverage of every cable still and clip).
7. **`docs/ASSET_CONVENTIONS.md`, optional sync:** build-time clean-ups live in `scripts/lib/retouch.ts` (`RETOUCH` for
   stills, `VIDEO_RETOUCH` for clips, `RETOUCH_VERSION` to force a re-sign after code changes). A re-generated raw for
   any of those files needs its polygons checked again.

## Polish round 2 (ENGINE fixer)

Fixed in `src/` (render/hints.ts, render/shaders.ts, render/webgl.ts, render/scene.ts, render/director.ts,
render/layers.ts, render/styles.ts, core/fonts.ts, core/game.ts, core/resolve.ts, core/contracts.ts,
content/schema.ts, ui/components/DocReader.tsx, ui/styles/doc.css) with tests in `tests/render/polish-r2.test.ts`.
New engine fields and what the content owners can now do with them:

1. **`S_NET_SIL` can come back** (round-2 STORY #4). New `Clip.dark: boolean` (already-dark footage cut from a DRK_
   edit): as an overlay on a dark view it replaces the dark layer as it is, after the grade, and the beam still shows
   the lit still (the empty net), like the DRK_ edit itself. Checked in the browser at 01:00 with and without the
   torch: no black rectangle, the head lifts once, no seam. To do: `content/clips.json` › `S_NET_SIL` add
   `"dark": true`, then restore the trigger in `30_h0100.json` as round-2 STORY #4 lists it, **without** `"dark"` on
   the `playClip` action (the flag lives on the clip; the action schema is unchanged and strict).
2. **Start misregistration and black first frames** (`clips.json`). New `Clip.startZoom` (0.95–1.1): during the
   start dissolve the view pushes in to the clip's framing (eased ahead of the dissolve), so frame 0 and the still line
   up; checked on `T_C_TO_ST` with a slowed dissolve (the double door frame and board edge are gone at 1.032). New
   `Clip.startFade` (s, default 0.15): the length of that dissolve. Add, from frame-match registration:
   `"startZoom": 1.032` on `T_C_TO_ST`, `1.02` on `T_ST_TO_C`, `1.019` on `T_HALL_OFFICE`, `1.017` on `I_LOCKER`,
   `1.011` on `T_DOOR_IN` and `T_DOOR_IN_N`, `1.01` on `T_GATE_4F`, `1.009` on `T_ST_UP` and `T_ST_UP_FAST`; and
   `"startFade": 0.4` on `T_ST_UP_G` (its frame 0 is black).
3. **Arrival morphs are fixed in the engine, no content needed.** When a transition's arrival resolves to another
   still than the one the clip ends on (`Clip.to`: a view or a variant id), the clip's last frame is held and
   dissolves over 0.6 s (a longer own `endFade` is kept, `endFade: 0` stays a hard cut). This covers
   `VAR_ST_UP_6F_OPEN`, `VAR_ST_DOWN_PRINTS`, `VAR_WR_TAPS_CUP6`, `VAR_OFF_BACK_NOKEY`, `VAR_C_EAST_PRINTS` and any
   future variant. `CONTENT_GUIDE` §12 should say so.
4. **Office tea steam:** wisps in dark views are now also lit after the dark grade (stronger where the beam crosses
   them). At the current `"strength": 0.5` they are faint but visible above the 搪瓷缸 at 01:00 and 04:44; raise to
   0.8 in `office.json` if the lead wants them plainer. The ending-1 thermos steam in `V_302_RIGHT` is in a lit view
   and unchanged; white wisps over the white wall barely read there. Optional: `"color": "#c9cdd2"` on that layer, so
   they show as a soft grey haze against the wall.
5. **Tube flicker (POLISH_TODO 3):** new light pattern `"hum"` (a healthy tube: a faint shimmer and, about once every
   10 s, a 150 ms dip; `rate` default 2). Add on the lit states, as the round-2 handoff review proposed:
   `{"id": "tube", "kind": "light", "rect": [0.355, 0.02, 0.665, 0.06], "pattern": "hum", "glow": 0.3}` on
   `V_HALL_DOORS` dawn (`var_hall_doors_dawn` tube at about x 0.36–0.66, y 0.03–0.06), and the same kind of layer
   on the corridor and 水房 PRE2300 / dawn variants where a tube is lit (rects to be measured on each still). The office
   has no visible tube.
6. **POLISH_TODO 3 › breath fog (docs):** DESIGN §5 (lines 361/363) makes breath fog the erasure-0 marker in every room,
   and DESIGN wins, so amend the POLISH_TODO line to "breath fog everywhere at erasure 0–1 (DESIGN §5), stopping at
   erasure ≥ 2" instead of narrowing `sys_breath_puff`.
7. **韩's hand (LongCang) glyphs:** LongCang draws 时 as 時, 韩 as 韓 and 敏 wrongly. `src/core/fonts.ts` now adds a
   later `@font-face` in the LongCang family for those three characters from the bundled Ma Shan Zheng (size-adjust
   90 %), so every 韩 document, the C_SLIP overlay and the red notebook draw 韩桂芝, ——韩, 高敏, 王小敏 and 时 correctly.
   No `npm run fonts` change is needed: every hand font is already subset to the whole content character set. The
   substitute 时 is a little heavier than her other strokes, so the text change still reads better (and matches her
   二十二点半 / 两点): `d_dutylog.json` pages 1–5 "二十三点　广播点名　三〇二　应到五　实到五", "二十三点半　查寝　正常",
   "一点十分　来电（打错）", "五点半　开门"; `d_page99.json` "二十三点整点名　二十三点半查寝" and
   "一点十分老庞来电话，问到了没有。我说到了。".
8. **Red notebook:** `D_REDNOTE` pages now show a bound page (no letter folds) with a red edge at the spine; the
   reader sets `data-doc` on `.ui-doc`, so other per-document paper touches can be keyed the same way.
9. **CCTV labels:** the quadrant names sit below the HUD clock and every timestamp stays left of the torch and phone
   buttons (checked by DOM rects at 1180×820, 1024×768 and 1366×1024, split and single feed).
10. **Hint mode:** a turn or exit chevron that would sit on an area winning the tap (a hotspot; an exit under a turn
    arrow) moves to the nearest free point of the zone or exit, so tapping it does what it shows (checked by tapping
    every chevron on `V_302_DOOR`, `C_BOARD`, `C_DOORCARD`, `V_C_DOOR`).
11. **`docs/CONTENT_GUIDE.md` sync:** Clip `dark`, `startZoom`, `startFade`; light pattern `hum`; the reveal dissolve
    (3); steam in dark views (4).
