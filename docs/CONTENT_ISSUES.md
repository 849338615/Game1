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
    - `I_LOCKER_R` unused: POLISH_TODO 1 removes it.
    - `step_<surface>`: D-STEPS.
    - JS1 / JS3 "neither clip nor image": an intended white flash (D-JS).
    - EL_PA_FEEDBACK unused (item 5).
11. **Real assets built into `public/`.** The integrator ran `assets:crops` and `assets:build`, and `assets:check` now
    reports 412/412 real (0 placeholders), C_414_WALL included. The frame-match report (docs/reports/frame-match.md)
    rates most generated transitions POOR against their stills. One case is visible in the browser:
    `L_BED6_NET_PP` (first frame ↔ still 0.42) shows a lighter rectangle over the dark V_302_RIGHT. POLISH_TODO 2
    keeps this loop, so the seam is left for the polish pass (a softer region feather or a re-grade of the loop).
