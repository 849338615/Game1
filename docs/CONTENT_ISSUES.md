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

## STORY-LATE
