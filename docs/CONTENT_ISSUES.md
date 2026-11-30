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

1. **Closed (round 3, STORY):** `write_name` now stops `EL_RADIO_STATIC` and captions the beat.
   **`60_h0444.json` › `write_name`:** stop `EL_RADIO_STATIC` instead of `AMB_RADIO_COUNTY`. After the 01:00 sign-off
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
4. **Closed (round 3, STORY), not narrowed:** DESIGN §5 makes breath fog the erasure-0 marker in every room
   (ENGINE round 2 #6), and `sys_breath_puff` already stops at erasure ≥ 2 and in the warm office.
   **`00_systems.json` › `sys_breath_puff` scope** (POLISH_TODO 3, needs the lead's call): it fires everywhere but the
   office, including warm 302 and the corridor. The approved scope is the balcony, the roof, the hall's inner doors and
   4F: add `{"any": [{"at": "bal"}, {"at": "roof"}, {"at": "4f"}, {"at": "V_HALL_DOORS"}]}` to its `when`. DESIGN §5 also
   uses breath as the erasure-0 marker, so confirm the trade-off first.
5. **Closed (round 3, ENGINE):** lit steam now mixes up to 0.9 (`STEAM_LIT`); with the grey `#9aa4ae` the ending-1
   wisps show faintly above the thermos (checked at 04:44 with `end1_coda`).
   **`src/render/shaders.ts` steam mix:** steam is mixed at most 0.6 (`min(1.0, lp.y) * 0.6`), so the ending-1 thermos
   steam on `V_302_RIGHT` (now white, rising from the mouth) barely reads on the pale wall. Raise the cap to about 0.9
   or composite steam additively.
6. **Closed (round 2, ENGINE #3):** the 0.6 s reveal dissolve (`revealOnArrival`) covers every arrival that is not
   `Clip.to`'s still; round 3 adds the same for departures (`revealOnDeparture`, 0.5 s start dissolve).
   **Engine: clip arrivals that differ from the clip's last frame.** The content workaround covers the 302 door
   (`T_DOOR_OUT_N` from 01:00), the corridor door (`T_DOOR_IN_N` once the net is up), the balcony (a walk once the net
   is up) and the 1F landing (`T_ST_DOWN_1F`). Still morphing inside the 130 ms end fade: `VAR_C_EAST_PRINTS` /
   `VAR_ST_DOWN_PRINTS` (03:00), `VAR_WR_TAPS_CUP6`, `VAR_ST_UP_6F`, `VAR_OFF_BACK_NOKEY`. The general fix is in
   `Game.takeExit` / `goto`: when the resolved arrival differs from `clip.to`, play the end fade at 600 ms or more
   with a slight brightness dip.
7. **Closed (round 3, STORY half):** `step_tile`, `step_stairs`, `step_wet`, `step_dust`, `step_snow` and
   `step_concrete` are in sounds.json (files from WORLD's `scripts/lib/derived-audio.ts`).
   **Closed (round 3, WORLD half):** `npm run assets:build` cuts one step per surface out of the existing sequences
   (`AUDIO_CUTS`: tile ← fs_slipper_tile, stairs ← fs_stairs_up, wet ← fs_wet_tile, dust ← fs_dust_step, snow ←
   fs_snow_crunch, concrete ← fs_stairs_down) into `public/assets/audio/step_<surface>.m4a`, at the sequence's own
   loudness gain.
   **Closed (round 3, DOCS):** POLISH_TODO's round-2/3 status, WORLD §2, CONTENT_GUIDE §13.6 and AUDIOLIST §2.5
   describe the cut `step_*` files.
   **Walk foley:** POLISH_TODO 1 names `FS_SLIPPER_TILE`, which is not in sounds.json, and engine footsteps are silent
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

1. **Closed (round 2, WORLD; confirmed round 3):** the banner reads 省教委. **Docs closed (round 3, DOCS):** DESIGN §11,
   WORLD's `V_ST_UP` 1F line and CONTENT_PLAN's `ST_HALL_ST_UP_1999` row say 省教委.
   1. **`content/locations/hall.json` › `V_HALL_ST_UP` › `ST_HALL_ST_UP_1999` addText:** "热烈欢迎省教育厅评估验收组莅临我校" →
   "热烈欢迎省教委评估验收组莅临我校". In January 1999 the provincial office was still the 教育委员会; it became 教育厅 in
   the 2000 reforms. D_CLIPPING now says 省教委, so the banner disagrees until this changes. DESIGN §11 and WORLD's
   V_HALL_ST_UP line carry the same text.
2. **Closed (round 3, WORLD):** re-cropped to [0.36,0.27,0.70,0.61]; the quads were re-measured on the new crop (the
   remap formula left the card rows about one row high), `t_plate2` dropped. See round 2 STORY #2.
   2. **`assets/crops.json` + `content/locations/c3.json` › `C_DOORCARD`** (visualA finding, confirmed on
   polish/game/70_doorcard.png): line 5 (马晓蕾) is cut at 1180×820, and lines 4–5 sit under the back chevron. Proposed
   rect [0.36,0.27,0.70,0.61] with the quads in the finding (t_card_head … t_card_5, t_pennant2, t_notice2,
   h_doorcard_read; drop t_plate2), then `npm run assets:crops`. Check first whether the round-1 centre crops already
   moved it.
3. **Closed (round 3, WORLD):** re-cropped to [0.13,0.19,0.69,0.75]; tag 6's proposed quad was 0.025 too low, so both
   quads were measured on the new crop. See round 2 STORY #3.
   3. **`assets/crops.json` + `content/locations/b1.json` › `C_BUNKTAGS`** (visualB, confirmed on
   polish/visualB/shots/h5_C_BUNKTAGS_torch.png): both asset tags fall outside the visible frame. Proposed rect
   [0.13,0.19,0.69,0.75], t_bt_a [[0.321,0.125],[0.393,0.125],[0.393,0.179],[0.321,0.179]], t_bt_b
   [[0.339,0.821],[0.411,0.821],[0.411,0.875],[0.339,0.875]], `h_bunktags_read` [0.18,0.06,0.61,0.86]. Then
   `npm run assets:crops`.
4. **Closed (round 3, WORLD half):** `S_BASIN` has the `OB_ENAMEL_BASIN` cue at 1.57 s.
   **Closed (round 3, STORY half):** `h03_basin` no longer plays the clang (the clip cue does) and draws the
   overlay in the registered region [0.4749,0.1525,0.9172,0.9507].
   **`content/clips.json` › `S_BASIN`:** add
   `"cues": [{"t": 1.57, "sound": "OB_ENAMEL_BASIN", "at": {"az": 90, "el": 30, "dist": 2.5}, "gain": 0.5}]` (the basin
   hits the floor at frame 47), then drop the then-branch `sound` from `h03_basin`. Until then the story
   plays the clang 1.75 s after the overlay call. It also sets `basin_down` at 2.2 s, so the down still dissolves in
   while the overlay is still up, and the basin no longer pops back onto the shelf (checked in the browser).
5. **Closed (round 3, ENGINE):** a running `playClip` overlay is carried to the new picture when a view is replaced by
   another picture of itself (`swapTo` › `carryOverlay`, one pin per scene), and an overlay that starts while such a
   dissolve runs goes on both pictures. Checked with S_BASIN at 03:00: the overlay plays on to its end over
   `VAR_414_LEFT_BASINDOWN`, no pop. The content workarounds (`h00_mirror`'s 3 s wait, `h03_basin`'s 2.2 s) still work.
   **Engine (`src/render/director.ts`), overlays during a same-view dissolve.** `playOverlay` attaches to
   `this.current`, which is still the outgoing scene during a `fade` swap. When the scene is replaced by a picture of the
   same view, `swapTo` should carry `overlayOverride`, `overlayAlpha` and the video pin over to the new scene (or
   `playOverlay` should attach to `this.d.b`). The content works around it (`h00_mirror` waits 3 s after `mirror_two`
   before S_WR_SHAPE; `h03_basin` as in 4).
6. **Closed (round 3, DOCS):** AUDIOLIST §3.6 R23 reads 六 and the §3.5 clause is gone (DESIGN §8.1 / §12 too).
   **`assets/AUDIOLIST.md`:** §3.6 row R23 → "……六号床那边，不冷了。" (the subtitle now matches R21 / V17 and the TTS input).
   Drop the "the digit 6 becomes 六 (R23)" clause in §3.5.
7. **Closed (round 3, DOCS):** DESIGN §4.2 signs 政教处; §7.5 has the letter's 代笔 line and the 许静妈妈的信 title;
   §8.1 and §12 write R23 with 六; CONTENT_PLAN's D_LETTER, r_sign and D_TIMETABLE rows match (DESIGN quotes no
   timetable).
   **DESIGN sync** (story text only, nothing to build): §4.2 and the documents now sign 县第一中学**政教处** (the
   county-high-school office for dorm rules and 通报批评; 学生处 is a university term). §7.5 the mother's letter ends
   "（村小学王老师代笔）" (DESIGN §1.4: she could not read). D_LETTER's title is 许静妈妈的信, because 妈的信 reads as the
   curse 妈的. §8.1 R23 is written with 六. The timetable now begins "5:30　起床　宿管点名 / 6:00—6:30　早操".
8. **Small side effect (accepted):** the 01:10 and 03:33 rings now set `phone_ringing` at the start of the 3 s silence,
   so that a save in the silence cannot lose the ring. A player who taps the phone inside those 3 s answers it before
   the first bell.

## Polish round 1 (ENGINE fixer)

Fixed in `src/` (ui.css + Overlays.tsx, bootstrap.ts, shaders.ts, director.ts, layers.ts, video.ts, new
render/darkmatch.ts) with tests in `tests/`. Items for the owners of the other files:

1. **Closed (round 3, DOCS):** CONTENT_GUIDE §12 (`endFade` overlap, the start dissolve), §11.2 (layers ramp in after
   a clip) and §9.1 (image-mode level for clip ramps) say this.
   **`docs/CONTENT_GUIDE.md` sync (engine semantics changed):**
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
2. **Closed (already in hall.json; confirmed round 3, WORLD).**
   2. **`content/locations/hall.json` › `VAR_HALL_DOORS_DAWN`** (SC_FRONTDOOR): add
   `"addLayers": [{"id": "frost", "kind": "frost", "when": false, "out": 2.5}]` so the 03:00 frost (strength 0.75)
   thaws during the 3 s wait between `chain_off` and the clip. The clip shows clear glass, so the frost still drops in
   the 0.15 s dissolve into it. The end of the scene is fixed in the engine (the open-door view no longer inherits the
   pre-clip frost and its snow ramps in).
3. **Closed (round 3, WORLD):** `S_TURN` now has `"endFade": 0.3` like `T_DOOR_IN`, `T_GATE_4F` and `I_LOCKER`;
   `T_BAL_DOOR` keeps its 0.5.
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

1. **Closed (round 3, WORLD half):** the build cuts `a01.wav` at 2.80 s (inside the 70 ms of silence before 后's
   aspiration; 2.85 s clipped it) with a 10 ms fade-in → `vo/a01.m4a`, 4.19 s; `assets/voice_timings.json` › A01
   starts at 后 and is shifted by −2.80 s.
   **Closed (round 3, STORY half):** voice.json › A01 matches WORLD's cut at 2.8 s (`derived-audio.ts`): duration
   4.19, second subtitle at 2.35 s (the onset of 最 in the built file).
   **A01 says 晴 while it snows** (`voice.json` + the audio). There is no start-offset field for voice lines, so this
   needs a trimmed file: `ffmpeg -ss 2.85 -i assets/src/assets/audio/vo/a01.wav` (with a 40 ms fade-in) → rebuild
   `public/assets/audio/vo/a01.m4a`; shift A01's words in `assets/voice_timings.json` by −2.85 s (durationSec 4.14).
   Then, in the same change, `voice.json` › A01: `"text": "……后半夜风力减弱，无风，最低气温零下二十二度……"`,
   `"duration": 4.15`, `"subs": [{"t": 0, "text": "……后半夜风力减弱，无风，"}, {"t": 2.35, "text": "最低气温零下二十二度……"}]`.
   Do not change voice.json before the audio, or the subtitle and the voice disagree. The 2019 duty-log header already
   says 小雪.
2. **Closed (round 3, WORLD):** `npm run assets:crops` cut [0.36,0.27,0.70,0.61]; card lines `t_card_head…t_card_5`
   at x 0.345–0.520 from y 0.6165 in 0.028 steps (the white card measures x 0.339–0.527, y 0.6145–0.786), the
   pennant and notice remapped, `h_doorcard_read` [0.30,0.56,0.56,0.82]; checked at 1180×820, 1024×768 and
   1366×1024 (every line clear of the back strip).
   2. **`assets/crops.json` + `content/locations/c3.json` › `C_DOORCARD`** (still open from round 1 STORY #2; seen again on
   polish/va2/shots/ipad_doorcard.png: the plate is cut at the top, line 5 at the bottom, lines 2–5 sit on the back
   strip). Rect [0.36,0.27,0.70,0.61] and the remapped quads as listed in round 1 (new = 1.2353·old − [0.0882, 0.3971];
   drop `t_plate2`; `h_doorcard_read` [0.30,0.56,0.56,0.82]), then `npm run assets:crops`.
3. **Closed (round 3, WORLD):** cut [0.13,0.19,0.69,0.75]; `t_bt_a` [0.327–0.392, 0.128–0.177] and `t_bt_b`
   [0.338–0.400, 0.797–0.842] measured on the tags, `h_bunktags_read` [0.18,0.06,0.61,0.86].
   3. **`assets/crops.json` + `content/locations/b1.json` › `C_BUNKTAGS`** (still open from round 1 STORY #3; seen on
   polish/vb2/shots/bunktags_torch.png: tag 5 is cut at the top, tag 6 sits under the back chevron). Rect
   [0.13,0.19,0.69,0.75], `t_bt_a` [[0.321,0.125],[0.393,0.125],[0.393,0.179],[0.321,0.179]], `t_bt_b`
   [[0.339,0.821],[0.411,0.821],[0.411,0.875],[0.339,0.875]], `h_bunktags_read` [0.18,0.06,0.61,0.86], then
   `npm run assets:crops`.
4. **Closed (round 3, WORLD half):** `S_NET_SIL` has `"dark": true`.
   **Closed (round 3, STORY half):** `h01_net_sil` is back in `30_h0100.json` as written (no `dark` on the action).
   **Engine: dark-footage overlays (`S_NET_SIL`).** The overlay is mixed into `lit`, so on a `dark.mode: "image"` view
   `dk = DRK + (darkGrade(lit) − darkGrade(still))` crushes the net region to a black rectangle for 4 s, and the beam
   shows the silhouette (polish/va2/shots/sil_t10.png). Proposed: `dark?: boolean` on LoopRef / overlay `playClip`,
   a `uOverDark` uniform that skips the lit mix and composites the clip into `dk` after the delta. Once that exists,
   restore the trigger in `30_h0100.json`:
   `{"id": "h01_net_sil", "on": "dwell", "target": "V_302_RIGHT", "after": 8, "when": {"all": [{"hour": {"gte": "01:00"}}, {"hour": {"lt": "03:00"}}, {"not": {"flag": "bed6_curtain_pulled"}}, {"not": {"flag": "bed6_warmed"}}]}, "actions": [{"do": "playClip", "clip": "S_NET_SIL", "layer": "overlay", "wait": false, "dark": true}]}`.
   The DRK still keeps the seated silhouette meanwhile.
5. **Closed (round 3, WORLD half):** the six files are built (see round 1 WORLD #7).
   **Closed (round 3, STORY half):** the six `step_*` sounds are in sounds.json (bus sfx, gain 0.6).
   **Footsteps (D-STEPS, POLISH_TODO 1):** procedural walks are still silent. Slice single steps from the existing
   sequences with `silencedetect` (`FS_SLIPPERS_PASS` → tile/stairs/wet, `FS_SNOW_CRUNCH` → snow, `FS_COTTON_SHUFFLE`
   → dust/concrete) into `public/assets/audio/step_*.m4a`; the next story round then adds `step_tile`, `step_stairs`,
   `step_wet`, `step_dust`, `step_snow` and `step_concrete` to `sounds.json` (AudioEngine looks up `'step_' + surface`).
6. **Closed (round 3, DOCS):** DESIGN §1.4 (22 January; the 教务处 stamp), §1.5 and §7.5 (the red notebook's last
   entry and the 2004 page), §7.3 (小雪, 韩's 二十三点 / 一点十分 times), §7.4 (the steps and tape hiss before the
   knock), §8.1 and §10 (302 typed by 刘红霞) are synced; CONTENT_PLAN has the two notes, the new triggers (§5.1, §5.7),
   the removed `sys_prog_loop*_lap`, `h01_net_sil` (restored in round 3) and the timers `echo1`, `han_door`, `loopdone`.
   **DESIGN / CONTENT_PLAN sync** (text only):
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

1. **Closed (round 3, DOCS):** all three say 省教委.
   **DESIGN §11 (line 715), WORLD.md line 464, CONTENT_PLAN line 712:** the 1999 hall banner now reads
   "热烈欢迎省教委评估验收组莅临我校" (`hall.json` › `ST_HALL_ST_UP_1999`); replace 省教育厅 there.
2. **Closed (round 3, STORY):** 「镜子里，门口那个影子一直站着，没有走。」, and `h00_mirror_look` says
   「镜子里，身后门口那个影子还在。」.
   **`20_h0000.json` › `h00_mirror` › `onTimeout`, optional:** the shape is now a faint smudge at head height in the
   reflected doorway, just left of the crack. 「那个影子一直在裂缝里，没有走。」 still reads as "the cracked part of the mirror";
   「那个影子一直在门口，没有走。」 would be exact.
3. **Closed (round 3, ENGINE), via the preload:** `planPreload` now lists the loops of the views a turn reaches, last
   (they only take the video slots left over). Measured on `V_302_DOOR` → `V_302_LEFT` and `V_302_LEFT` →
   `V_302_WINDOW`: the incoming loop is at alpha 0.6 after 60 ms and 0.85 after 140 ms of the 450 ms turn. No wait was
   added to `turn()` (it would delay every turn whose loop did not fit).
   **Engine (`src/render/director.ts`), loops after a turn:** the incoming loop stays at alpha 0 for about 390 ms of the
   450 ms turn, so `L_302_CURTAINS` still fades in after the picture lands. Bed 6's net no longer depends on it (it is in
   the stills now). Proposed: in `turn()`, after `await this.ready(scene, 2500)`, add
   `if (scene.loop) await this.pool.whenLoaded(scene.loop, 300)`, or preload the turn neighbours' loop files on arrival.
4. **Closed (round 3, ENGINE), with a different formula:** tested on `V_HALL_DOORS` at 02:00 and 03:00. The written
   fan (+0.55) opens an hourglass of clear glass at the top and bottom and loses much of the coverage the story builds
   up; a reversed fan bares the rect's inner edge as a straight strip. Now: a slight fan (+0.15) plus a slow wobble
   along the edge (value noise, amplitude 0.42), so the fronts bulge and wander at about the same coverage.
   **Engine (`src/render/shaders.ts` › `frostField`), untested:** edge-origin frost (`top` / `bottom` / `left` /
   `right`) still has straight sides. A fan from the origin edge: after `g` is computed,
   `if (from > 0.5 && from < 4.5) g = clamp(g + 0.55 * pow(abs((from < 2.5 ? u.x : u.y) - 0.5) * 2.0, 2.0), 0.0, 1.0);`.
   The 302 door frost now grows from the door gap (`from: "top"`, also in `C_DOORGAP`).
5. **Closed (round 3, WORLD):** applied with the re-crop.
   5. **If `C_DOORCARD` is re-cropped** (round-2 STORY #2, rect [0.36,0.27,0.70,0.61]): `t_pennant2` is now
   [[0.56,0.5],[0.71,0.5],[0.71,0.62],[0.56,0.62]] (size 0.4, inside the pennant's wide top band); remapped it is
   [[0.6035,0.2206],[0.7888,0.2206],[0.7888,0.3688],[0.6035,0.3688]].
6. **Tests touched for the build scripts:** `tests/tools/media.test.ts` (its "a still without retouch" example moved
   from `v_302_door` to `v_302_left`) and the new `tests/tools/retouch.test.ts` (row median, trimmed gain fit,
   keyframes, coverage of every cable still and clip).
7. **Closed (round 3, DOCS):** ASSET_CONVENTIONS has a "Build-time processing" section (`RETOUCH`, `VIDEO_RETOUCH`,
   `RETOUCH_VERSION`, the ops, `COMPOSITE_BASE`, the re-check rule for re-generated raws).
   **`docs/ASSET_CONVENTIONS.md`, optional sync:** build-time clean-ups live in `scripts/lib/retouch.ts` (`RETOUCH` for
   stills, `VIDEO_RETOUCH` for clips, `RETOUCH_VERSION` to force a re-sign after code changes). A re-generated raw for
   any of those files needs its polygons checked again.

## Polish round 2 (ENGINE fixer)

Fixed in `src/` (render/hints.ts, render/shaders.ts, render/webgl.ts, render/scene.ts, render/director.ts,
render/layers.ts, render/styles.ts, core/fonts.ts, core/game.ts, core/resolve.ts, core/contracts.ts,
content/schema.ts, ui/components/DocReader.tsx, ui/styles/doc.css) with tests in `tests/render/polish-r2.test.ts`.
New engine fields and what the content owners can now do with them:

1. **Closed (round 3):** the trigger is restored (STORY) and `S_NET_SIL` has `"dark": true` (WORLD).
   **`S_NET_SIL` can come back** (round-2 STORY #4). New `Clip.dark: boolean` (already-dark footage cut from a DRK_
   edit): as an overlay on a dark view it replaces the dark layer as it is, after the grade, and the beam still shows
   the lit still (the empty net), like the DRK_ edit itself. Checked in the browser at 01:00 with and without the
   torch: no black rectangle, the head lifts once, no seam. To do: `content/clips.json` › `S_NET_SIL` add
   `"dark": true`, then restore the trigger in `30_h0100.json` as round-2 STORY #4 lists it, **without** `"dark"` on
   the `playClip` action (the flag lives on the clip; the action schema is unchanged and strict).
2. **Closed (round 3, WORLD):** `startZoom` re-measured on frame 0 (centred zoom search, NCC 0.93–0.99): T_C_TO_ST
   1.032, T_ST_TO_C 1.026, T_HALL_OFFICE / I_LOCKER 1.018, T_GATE_4F 1.012, T_DOOR_IN(_N) 1.01, T_ST_UP(_FAST) 1.008,
   T_BAL_DOOR and the T_ST_DOWN family 1.006; `startFade` 0.4 on T_ST_UP_G and 0.35 on the corridor and stair walks
   (so the exit-sign glows dim with the move instead of snapping off).
   2. **Start misregistration and black first frames** (`clips.json`). New `Clip.startZoom` (0.95–1.1): during the
   start dissolve the view pushes in to the clip's framing (eased ahead of the dissolve), so frame 0 and the still line
   up; checked on `T_C_TO_ST` with a slowed dissolve (the double door frame and board edge are gone at 1.032). New
   `Clip.startFade` (s, default 0.15): the length of that dissolve. Add, from frame-match registration:
   `"startZoom": 1.032` on `T_C_TO_ST`, `1.02` on `T_ST_TO_C`, `1.019` on `T_HALL_OFFICE`, `1.017` on `I_LOCKER`,
   `1.011` on `T_DOOR_IN` and `T_DOOR_IN_N`, `1.01` on `T_GATE_4F`, `1.009` on `T_ST_UP` and `T_ST_UP_FAST`; and
   `"startFade": 0.4` on `T_ST_UP_G` (its frame 0 is black).
3. **Closed (round 3, DOCS):** CONTENT_GUIDE §12 ("End.") describes the reveal dissolve, and the round-3 departure
   dissolve (`revealOnDeparture`, 0.5 s) next to it ("Start.").
   **Arrival morphs are fixed in the engine, no content needed.** When a transition's arrival resolves to another
   still than the one the clip ends on (`Clip.to`: a view or a variant id), the clip's last frame is held and
   dissolves over 0.6 s (a longer own `endFade` is kept, `endFade: 0` stays a hard cut). This covers
   `VAR_ST_UP_6F_OPEN`, `VAR_ST_DOWN_PRINTS`, `VAR_WR_TAPS_CUP6`, `VAR_OFF_BACK_NOKEY`, `VAR_C_EAST_PRINTS` and any
   future variant. `CONTENT_GUIDE` §12 should say so.
4. **Closed (round 3, WORLD):** office steam `strength` 1.0 in a tighter rect above the rim; the thermos steam is a
   grey haze (`#9aa4ae`). The engine half (STEAM_DARK) is in Polish round 3 (WORLD/ASSET) below.
   4. **Office tea steam:** wisps in dark views are now also lit after the dark grade (stronger where the beam crosses
   them). At the current `"strength": 0.5` they are faint but visible above the 搪瓷缸 at 01:00 and 04:44; raise to
   0.8 in `office.json` if the lead wants them plainer. The ending-1 thermos steam in `V_302_RIGHT` is in a lit view
   and unchanged; white wisps over the white wall barely read there. Optional: `"color": "#c9cdd2"` on that layer, so
   they show as a soft grey haze against the wall.
5. **Closed (round 3, WORLD):** `hum` layers on the lit corridor (`ST_C_DOOR_LIT`, `ST_C_EAST_LIT`) and on the hall
   at dawn (`V_HALL_DOORS`, `V_HALL_WINDOW`).
   5. **Tube flicker (POLISH_TODO 3):** new light pattern `"hum"` (a healthy tube: a faint shimmer and, about once every
   10 s, a 150 ms dip; `rate` default 2). Add on the lit states, as the round-2 handoff review proposed:
   `{"id": "tube", "kind": "light", "rect": [0.355, 0.02, 0.665, 0.06], "pattern": "hum", "glow": 0.3}` on
   `V_HALL_DOORS` dawn (`var_hall_doors_dawn` tube at about x 0.36–0.66, y 0.03–0.06), and the same kind of layer
   on the corridor and 水房 PRE2300 / dawn variants where a tube is lit (rects to be measured on each still). The office
   has no visible tube.
6. **Closed (round 3, DOCS):** the POLISH_TODO 3 line reads "Breath fog everywhere at erasure 0–1 (DESIGN §5) …,
   except the warm office, stopping at erasure ≥ 2", with a note on the amendment.
   **POLISH_TODO 3 › breath fog (docs):** DESIGN §5 (lines 361/363) makes breath fog the erasure-0 marker in every room,
   and DESIGN wins, so amend the POLISH_TODO line to "breath fog everywhere at erasure 0–1 (DESIGN §5), stopping at
   erasure ≥ 2" instead of narrowing `sys_breath_puff`.
7. **Closed (round 3, STORY):** the text change is done in `d_dutylog.json` (pages 1–5) and `d_page99.json`;
   `N_Q_LOG` now quotes 「五点半　开门」 and 「一点十分」. No 韩-hand block uses 时 any more.
   **韩's hand (LongCang) glyphs:** LongCang draws 时 as 時, 韩 as 韓 and 敏 wrongly. `src/core/fonts.ts` now adds a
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
11. **Closed (round 3, DOCS):** CONTENT_GUIDE §12 (Clip `dark`, `startZoom`, `startFade`, the start / end
    dissolves), §11.1 (dark footage overlays), §11.2 (`hum`, steam in lit and dark views, the arrival ramp), §26.3
    gotchas; ENGINE_ADDITIONS has a closing "Polish-round engine changes" section.
    **`docs/CONTENT_GUIDE.md` sync:** Clip `dark`, `startZoom`, `startFade`; light pattern `hum`; the reveal dissolve
    (3); steam in dark views (4).

## Polish round 3 (STORY/TEXT fixer)

Fixed in `content/story/*.json`, `content/docs/*.json`, `voice.json`, `sounds.json`, `notes.json` and the
playthroughs (all 18 pass; `check:content`, `tsc` and the full `npm test` are clean). Behaviour changes worth knowing:

- **00:00 grace after the loop:** `h00_loop_broken` starts the timer `loopdone`; in the corridor the gate now waits
  120 s for it (in 302 it still fires at once), so the 水房 mirror test, the 楼下 fog clue and the running tap fit
  after JS1. JS1 with scares off now fades (0.6 s out, 0.8 s in) instead of the blackout cut.
- **Jump scares once per playthrough:** JS1–JS3 check `{"remembered": "JSn"}`; a loop night that already saw one runs
  its non-startle fallback instead (playthroughs 40/51/54 with scares on: each JS fires once in total). The JS2
  fallback is now three audible knocks rising over 10 s (gain 0.15 → 0.3 → 0.5) instead of a 10 s fade-in on a 0.9 s file.
- **01:00 sleep-talk** waits for 420 s of the hour after the call (or a loop night) and sets the clock to 01:55, so
  it sits just before the 02:00 drain (DESIGN §7.3, §9.3). The playthroughs wait for it.
- **Tier 1 nudges:** at 00:00 a player stuck in 302 hears echo-less slippers pass the door heading west; at 01:00 a
  player who has not gone down hears the radio static from below for 12 s (a story cue, so 302.json needs nothing).
- **02:00 pipes** come back while the player is out of the hall with the glass still waiting
  (`h02_hall_leave_pipes` / `h02_hall_return_pipes`); `h03_4f_broken` now resets them in any hour before 04:44.
- **04:44:** `xy_out` is cleared; the back-room curtain says the radio is still playing until the name is written
  (`h44_curtain_radio`); the radio-off beat is captioned.
- **Ending 1 / 2b breath:** `public/assets/audio/vo/v17.m4a` was rebuilt (12.43 s) from `assets/src/.../vo/v17.wav`
  with a 6.0 s pre-roll made from the take's own two breaths over its room tone (breath A = 0–0.5 s, B = 4.25–4.85 s,
  room = 0.55–1.55 s; events at 0.35 s A×0.7, 1.95 s B×0.4, 3.25 s A×0.8 at 0.95 speed, 4.55 s A×0.6 at 1.04,
  5.30 s B×0.22 at 0.97, then the untouched take), encoded with `buildAudio` (voice target). 六号床 starts at 7.9 s;
  the endings' `silence` before V17 is 1 s.

Open, for the owners of other files:

1. **Closed (round 3, WORLD):** the recipe is in the build (`scripts/lib/derived-audio.ts` › `AUDIO_PREROLLS`, the bed
   ping-ponged so it has no seam); the rebuilt file matches the hand-made one within a few dB in the room tone and
   exactly in the events, 六号床 at 7.9 s. `voice_timings.json` › V17 is shifted by +6.0 s (12.43 s). The AUDIOLIST
   note is listed below (not a WORLD file).
   1. **V17 must stay reproducible (WORLD):** an `assets:build --force` rebuilds `v17.m4a` from the 6.43 s raw and
   undoes the breath (voice.json then shows 六号床 at 7.9 s over silence). Add the composite above to the build
   (e.g. next to `derived-audio.ts`), or commit the extended raw. Also shift V17's words in
   `assets/voice_timings.json` by +6.0 s (durationSec 12.43) and note the built pre-roll in `assets/AUDIOLIST.md`.
   **Closed (round 3, DOCS):** AUDIOLIST §3.3 and the §3.6 V17 row describe the built pre-roll.
2. **Closed for voice_timings.json (round 3, WORLD);** the AUDIOLIST row is listed below. **AUDIOLIST closed
   (round 3, DOCS):** the A01 row reads 「……后半夜……」 with the cut noted.
   2. **`assets/voice_timings.json` / `assets/AUDIOLIST.md` › A01 (WORLD, unless done this round):** drop the words up to 「晴，」, shift the rest
   by −2.8 s (the cut in `derived-audio.ts`), durationSec 4.19; AUDIOLIST row → 「……后半夜风力减弱，无风，最低气温零下二十二度……」.
3. **Bottle on desk 4 (WORLD, visual, optional):** `var_302_right_bottle` / `var_302_right_dawn_bottle` still show
   the red bottle standing on desk 4 (about [0.715,0.585,0.757,0.68]) as well as under bed 6's net, and `C_DESK4` has
   no warmed state. A retouch op in `scripts/lib/retouch.ts` that paints the wall over desk 4's bottle in those two
   stills, plus a `C_DESK4` variant `when: {"flag": "bed6_warmed"}` with the bottle region (about
   [0.36,0.25,0.46,0.46] of the close-up) filled. The story side is fixed: desk 4 no longer refills a bottle that is
   already under the net.
4. **Closed (round 3, ENGINE half):** paper `slip` exists (schema enum, `PAPER_ASPECT` 1.6, `PAPER_MAX_W` 620,
   `.paper-slip` with its lines centred top to bottom). 1.25 still left half the sheet empty, so it is wider. The
   STORY half (`"paper": "slip"` in `d_slip.json`) is listed under round 3 ENGINE below.
   **D_SLIP paper (ENGINE):** the window slip opens as a full-height `plain` sheet, about 85 % empty. Add a paper type
   `slip` (PAPER_ASPECT 1.25, PAPER_MAX_W 640) to `src/ui/logic/layout.ts`, the `Doc.paper` enum in
   `src/content/schema.ts` and a `.paper-slip` style (copy of `.paper-plain`) in `src/ui/styles/doc.css`; the story
   round then sets `"paper": "slip"` in `d_slip.json`. (`photo` draws an empty photo box; `card` has the 学籍卡 rule.)
5. **`S_NET_SIL` registration (WORLD, optional):** visualA measured the restored overlay about 9 px off; correct its
   `region` in clips.json the way `S_BASIN` was measured.
6. **Closed (round 3, DOCS):** DESIGN §6.2 (both questions, plus the round-3 Tier 1 nudges), §7.3 / §7.5 (韩's
   二十三点 … times; the sleep-talk at 01:55), §8.1 / §12 (V17's built breath), §4.4 (the obey line is a subtitle),
   §7.2 (the 2-minute corridor grace), §8.3 / §9.1 (each jump scare once per playthrough; the three-knock JS2
   fallback); CONTENT_PLAN §5 (`h02_hall_leave_pipes`, `h02_hall_return_pipes`, `h44_curtain_radio`, `h00_loop_broken`,
   `h01_net_sil` as built), the `loopdone` timer, §8 notes, §9.4 Y02 / A01 / V17, D_TIMETABLE.
   **DESIGN / CONTENT_PLAN sync** (text only):
   - §6.2 (line 405) and CONTENT_PLAN (line 1528): `N_Q_0200` is now 「两点敲门的那个，门缝底下怎么没有脚？脚步声也一点回声都没有。」;
     `N_Q_414` is a question: 「四楼的四一四……那间屋里，我是不是漏了什么？」.
   - §7.3 duty log and §7.5 torn page: 韩 writes 「二十三点」「二十三点半」「一点十分」「五点半」 and
     「二十三点整点名　二十三点半查寝」.
   - §7.3: the sleep-talk comes at 01:55 (420 s floor after the call); §8.1: V17 carries its 8 s of breath itself.
   - D_TIMETABLE: 补课 runs 一月十四日至一月二十一日, issued 一月十二日.
   - §4.4 程二 obey: 「……那我自己去了。」 is a subtitle (no voice file).
   - CONTENT_PLAN registry: new triggers `h02_hall_leave_pipes`, `h02_hall_return_pipes`, `h44_curtain_radio`;
     `h01_net_sil` restored; new timer `loopdone`; the 02:00 pen scratch is a `Y02` subtitle (t 6.3).

## Polish round 3 (WORLD/ASSET fixer)

Fixed in `content/locations/*.json`, `content/clips.json`, `scripts/`, `assets/crops.json`, `assets/voice_timings.json`,
`assets/manifest/*.json` and the rebuilt `public/assets/` (`npm run assets:build` reproduces every derived file). New in
the asset build:

- **Composite stills** (`scripts/lib/retouch.ts` › `COMPOSITE_BASE`): a still with no raw of its own is built from
  another raw plus its `RETOUCH` ops. Seeded issue 1 (D-COMBO) is closed for `VAR_302_DOOR_SLIP6_NOPINK`,
  `VAR_302_DOOR_SLIPDOOR_NOPINK`, `VAR_302_RIGHT_BOTTLE_PRINTS` and `VAR_302_RIGHT_NETDOWN_PRINTS` (all in content now;
  `VAR_302_RIGHT_NET_PRINTS` is not needed since the net is pasted into the prints still). `pasteFrom` gained
  `match: 'ring'` (fit on a ring outside the polygon) and `offset` (clone the same image one tile along: the turned
  slipper row is a different floor render, so its pink pair is covered with its own floor).
- **`relightFrom`**: `drk_bal.webp` is rebuilt from `v_bal.png` relit to the dark edit, so the dark still, the loop and
  `T_BAL_DOOR` hang the same laundry (no ghost garments, no laundry swap on arrival).
- **`clothFill` › `darkBelow`** for greyscale footage: the 4F CCTV feeds lose the fake banner glyphs.
- **Audio cuts and pre-rolls** (`scripts/lib/derived-audio.ts`): the six `step_*` files, A01 from 后半夜, V17's breath.
- **Loop brightness match**: every loop's frame 0 is measured against its still's region and re-encoded with a
  per-channel gain when off by more than 1.5 % (bed-6 net ×1.06–1.07, tree ×1.06, laundry ×1.04–1.06, curtains ×1.02–1.03,
  drip ×0.97). The manual tint on `L_WR_TAPRUN_LOOP` is gone (the match replaces it).
- **`crops.json` › `depthFrom`**: `C_BED6_NETDOWN` (bed 6 after the net is pulled) borrows `V_302_RIGHT`'s depth map.
- The 4F moves no longer use reused 3F footage: `T_C_WALK_W_4F`, `S_TURN_G`, `T_C_TO_ST_G` and `T_C_TO_ST_G_FAST` are
  removed from clips.json, VIDEOLIST and `public/` (the lap is a black dip, the turn-back a fade, the gate a walk with
  `DR_GATE_IRON`).

Open, for the owners of other files:

1. **Closed (round 3, release gate):** the 04:44 line is now 「六双拖鞋，全都掉了个头。」.
   **`10_h2300.json` › `h23_r_302_sliprow_note` (STORY), the 04:44 line.** The generated SLIP6 / SLIPDOOR files were
   swapped; content now shows the 23:00 row plus the red pair from 00:00, and all six pairs turned round from 04:44.
   On the stills the 23:00 slides have their straps toward the door (toes at the door) and the turned row has them
   toward the camera, so 「六双拖鞋，鞋尖全都冲着门。」 can read backwards. A direction-free line keeps the beat:
   「六双拖鞋，全都掉了个头。」 (or 「……鞋尖全都冲着屋里。」 if the lead prefers to name it).
2. **Closed (round 3, release gate):** `end_1_out` sets `end1_p1` … `end1_p6` one per second after the crunch
   (same 6 s total); checked in the browser at 1180×820.
   **`80_endings.json` › `end_1_out` (STORY): the footprints.** `V_EXT_PORCH` has six footprint layers gated by
   `end1_p1` … `end1_p6`. After the `FS_SNOW_CRUNCH` sound, replace the single `{"do": "wait", "sec": 6}` with six steps
   `{"do": "set", "flag": "end1_pN", "value": true}, {"do": "wait", "sec": 1}` (N = 1…6). Checked in the browser with
   the flags set by hand: a dotted trail from the thermos ring to the gate.
3. **Closed (round 3, ENGINE):** `STEAM_DARK` is 0.75 and lit steam mixes up to 0.9 (`STEAM_LIT`). Measured over the
   tea's rect: brightest wisp 158 → 179 at 01:00 and 174 → 215 at 04:44 (0.8 made the 04:44 wisps glare).
   **`src/render/shaders.ts` (ENGINE): `STEAM_DARK` 0.45 → about 0.8.** The office tea steam is at strength 1.0 now,
   but the layer strength is clamped to 1 and the post-grade wisp gain is 0.45, so it is still faint at 01:00.
4. **Not done (round 3, ENGINE):** the scene pass draws a view's glow layers into that view's picture, so keeping them
   over the clip needs a separate glow buffer in the WebGL backend. That is too large a change for the last round.
   **Engine, optional:** the corridor exit-sign glows still fade with the 0.35 s start dissolve; keeping the outgoing
   view's glow layers over the clip for about 0.45 s (`director.ts` › clip start) would hold them through the move.
5. **Closed (round 3, DOCS):** AUDIOLIST §2.5 lists the six `step_*` cuts (ids, files, sources, spans); the A01 and V17
   rows are updated.
   **`assets/AUDIOLIST.md` (asset docs):** add rows for `step_tile` … `step_concrete` (cut from FS_SLIPPER_TILE,
   FS_STAIRS_UP, FS_WET_TILE, FS_DUST_STEP, FS_SNOW_CRUNCH, FS_STAIRS_DOWN, which `assets:check` now lists as "not in
   content" because they are only cut sources); A01's row → 「……后半夜风力减弱，无风，最低气温零下二十二度……」 (cut at 2.80 s);
   V17's row: the built 6.0 s breath pre-roll.
6. **`assets/SHOTLIST.md` (asset docs):** rows for the four composites above and the `C_BED6_NETDOWN` crop
   (`VAR_C_BED6_NETDOWN`); `assets:check` lists them as missing from the list.
7. **Closed for the docs (round 3, DOCS):** ASSET_CONVENTIONS "Build-time processing" covers all of these;
   CONTENT_PLAN §3.10, §9.2a and the D-LOOP4F / D-LATE notes no longer name the removed clips (WORLD §3, §4.10, §7
   neither). `scripts/README.md` is not a DOCS file: listed under Polish round 3 (DOCS fixer) below.
   **`docs/ASSET_CONVENTIONS.md` / `scripts/README.md` sync:** the composites, `relightFrom`, `darkBelow`, `match: 'ring'`,
   `offset`, `AUDIO_CUTS`, `AUDIO_PREROLLS`, the loop brightness match and `depthFrom`. CONTENT_PLAN's 4F rows still
   name the removed clips.
8. **Not done, with reasons:** the bottle on desk 4 (round 3 STORY #3, optional): no raw shows desk 4 without the
   bottle, and an inpainted 0.04 × 0.1 patch over the books reads worse than the duplicate. `S_NET_SIL` registration
   (round 3 STORY #5, optional): frame 0 against `drk_302_right_sil` in its region is off by at most 2 px at 2048
   (NCC 0.95), so the region stays. The luggage moving when the net is pulled stays: the net wad lies where the mat
   was, so the two cannot be composited; `C_BED6` now shows the same net-down bed.
9. **Tests touched for the build scripts:** new `tests/tools/world-r3.test.ts` (cuts, pre-roll graph, loop gains,
   composites, `pasteFrom` offset, `relightFrom`, `depthFrom`).

## Polish round 3 (ENGINE fixer)

Fixed in `src/` (core/game.ts, core/resolve.ts, core/preload.ts, render/director.ts, render/shaders.ts,
ui/logic/chat.ts, ui/logic/layout.ts, ui/components/DocReader.tsx, ui/styles/doc.css, content/schema.ts) with tests in
`tests/render/polish-r3.test.ts`, `tests/ui/logic.test.ts` and `tests/ui/ui.e2e.mjs`. Behaviour changes:

- **Recalled messages** quote the name: 「“刘红霞”撤回了一条消息」 (the same as the 「“该用户已注销”加入了群聊」 join line).
  The player's own recall still reads `chat.recalledSelf` (消息已撤回).
- **Departure reveal:** when the view on screen is not the still a transition clip starts from (`Clip.from`: the erased
  pink pair, the 6th pair, the turned row, the wet prints), the start dissolve is at least 0.5 s (`revealOnDeparture`,
  `REVEAL_START_FADE`). The variant detail dissolves into the clip's frame 0 instead of popping in 150 ms. A
  `startFade` of 0 is still a hard cut. Checked on `T_DOOR_OUT_N` at 01:00 with erasure 1.
- **Text through same-view dissolves:** a dissolve to another picture of the same view with the same text (the basin
  falling, frost thawing, a variant still) keeps the painted text up. A changed text set still hides during the dissolve.
  Checked with S_BASIN at 03:00 under the torch: the six wall lines stay.
- **Overlays survive same-view dissolves** (round 1 STORY #5, closed above).
- **Breath fog** fades with the picture (`smoothstep(0.006, 0.05, lum)`): nothing on black frames (lap blackouts,
  fade-to-black clips, `black` swaps). Dark rooms keep it: measured puff +5.7 / +23.5 / +15.7 / +11.0 luma in 302,
  the 3F corridor at 00:00 and 03:00 and the hall (was +6.3 / +23.8 / +17.7 / +11.1). A black screen went from +4.3 to 0.
- **Steam:** `STEAM_LIT` 0.9 (was 0.6), `STEAM_DARK` 0.75 (was 0.45).
- **Edge frost** fronts bulge and wander (round 2 WORLD #4, closed above).
- **Turn-neighbour loops** are preloaded, last (round 2 WORLD #3, closed above).
- **Paper `slip`** (round 3 STORY #4): aspect 1.6, at most 620 px wide, lines centred top to bottom.

Open, for the owners of other files:

1. **Closed (round 3, release gate):** `d_slip.json` uses `"paper": "slip"`.
   **`content/docs/d_slip.json` (STORY):** `"paper": "plain"` → `"paper": "slip"`. Checked in the browser with the paper
   set by hand at 1180×820, 1024×768 and 1366×1024: a 620×387 note with the three lines in the middle.
2. **Closed (round 3, DOCS):** CONTENT_GUIDE §12 "Start." (departure dissolve), §10 (text through a same-view
   dissolve), §11.1 (overlay carry-over), §11.3 (breath fades on black), §11.2 (lit steam 0.9, edge frost front), §14.1
   (`slip`), §11.4 (turn-neighbour loops); ENGINE_ADDITIONS' last section lists them too.
   **`docs/CONTENT_GUIDE.md` sync (DOCS):** §12, a departure from a variant gets a start dissolve of at least 0.5 s
   (mirror of the 0.6 s arrival reveal); §11, text stays up through a same-view dissolve when the text set is the
   same; a running `playClip` overlay carries over to the new picture of the same view; breath fog fades out on
   black frames; lit steam mixes up to 0.9; edge-origin frost has an irregular front; paper `slip`; the preload plan
   warms the loops of the turn neighbours last.
3. **Optional (STORY):** `h00_mirror`'s 3 s wait after `mirror_two` before S_WR_SHAPE is no longer needed for the
   overlay (it now survives the swap); keep it if the pause is wanted for pacing.
4. **Tests, for the record:** `tests/dev/dev.e2e.mjs` now taps the first hotspot a fifth in from its left edge (its
   centre, the 302 locker, lies under the test's own `h_test_rect` draft). `tests/e2e/additions.e2e.mjs` still fails at
   boot, as before this round: its page builds on the old sample content (`L_302`, `V_302_BED`, `L_C3`), which the real
   content replaced. Porting it to the real ids is test work for after the release.

## Polish round 3 (DOCS fixer)

Synced in docs/DESIGN.md, WORLD.md, CONTENT_PLAN.md, CONTENT_GUIDE.md, ENGINE_ADDITIONS.md, ASSET_CONVENTIONS.md,
POLISH_TODO.md and assets/VIDEOLIST.md, AUDIOLIST.md (text only). Every documentation item in the Polish round 1, 2
and 3 lists is marked closed above. What the docs now say that they did not:

- **CONTENT_GUIDE:** the clip start dissolve with `startFade` / `startZoom`, the overlapping short `endFade`, the
  arrival and departure reveal dissolves (§12); `Clip.dark` and overlays across a same-view swap (§11.1); `hum`,
  steam in lit and dark views, the edge-frost front and the arrival layer ramp (§11.2); breath fading on black (§11.3);
  the image-mode level for clip ramps (§9.1); text through same-view dissolves (§10); `slip` paper (§14.1); the cut
  `step_*` files (§13.6); turn-neighbour loop preloading (§11.4); the 时 / 韩 / 敏 glyph fix (§5); examples that use
  clips the game still has (the locker without a back clip, `L_302_TREE_SLOW`, the `_N` handoffs).
- **DESIGN / WORLD / CONTENT_PLAN:** the story texts changed by the polish rounds; WORLD §2–§4 and §7 and CONTENT_PLAN
  §3.10 / §9.2a describe the clips and walks as built (no reversed clips, no 3F footage on 4F, never-made clips named
  as such); CONTENT_PLAN has the polish-round triggers, timers and notes and an "as built" preface.
- **ASSET_CONVENTIONS:** a "Build-time processing" section (centre crop, region crops, loop seams and brightness
  match, `RETOUCH` / `VIDEO_RETOUCH` / `COMPOSITE_BASE` and the ops, `AUDIO_CUTS` / `AUDIO_PREROLLS`, crops with
  `depthFrom`) and the closed budget.
- **VIDEOLIST / AUDIOLIST:** status as built; the seven never-made clips moved out of the tables into VIDEOLIST §3.7,
  `L_WR_TAPRUN_LOOP` added; AUDIOLIST §2.5 lists the six `step_*` cuts; the R23, A01 and V17 rows match the game. Both
  lists now match the content (a parse with `scripts/lib/lists.ts`: VIDEOLIST 44 / 44, no strays; every `step_*` id
  listed). `docs/reports/assets.md` was not regenerated (other fixers rebuild it); the next `npm run assets:check`
  drops the old VIDEOLIST and AUDIOLIST mismatches.

Open, for the owners of other files:

1. **`scripts/README.md` (WORLD/tools):** it still describes only the derive ops and crops. Add a short pointer to
   docs/ASSET_CONVENTIONS.md "Build-time processing" (composites, `relightFrom`, `clothFill` › `darkBelow`, `pasteFrom`
   `match: 'ring'` / `offset`, `AUDIO_CUTS`, `AUDIO_PREROLLS`, the loop brightness match, `depthFrom`), or copy its
   bullets (Polish round 3 WORLD #7, scripts half).
2. **Closed (round 3, release gate):** DESIGN §7.6 now reads "every pair of slippers has turned round in the row
   (M01)", with the new line 「六双拖鞋，全都掉了个头。」.
   **DESIGN §7.6 follows the slipper line (STORY, then DOCS):** DESIGN says "every pair of slippers is lined up
   pointing at the door", which matches the current subtitle 「六双拖鞋，鞋尖全都冲着门。」. If STORY takes Polish
   round 3 WORLD #1 (「六双拖鞋，全都掉了个头。」 or 「……鞋尖全都冲着屋里。」), change DESIGN §7.6 to "every pair of slippers
   has turned round in the row (M01)" (or "…toes pointing into the room") in the same change.
3. **`assets/SHOTLIST.md`** (Polish round 3 WORLD #6) is not a DOCS file and is still open.

