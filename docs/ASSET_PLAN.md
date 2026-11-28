# ASSET PLAN: inventory and credit totals for approval

Companion to WORLD.md (every ID below is placed there) and DESIGN.md. This is the inventory to approve **before anything is generated**. Full prompts come later in SHOTLIST, VIDEOLIST and AUDIOLIST. Prices are the exact quotes in DECISIONS.md §2; the balance is about **465,700 credits**.

## Headline

| | Essential | Nice to have | All |
|---|---|---|---|
| Final assets (generation cost) | 66,409 | 40,235 | 106,644 |
| Draft pass: every Seedance 2.5 clip once on MiniMax H3 Max (400) | 6,800 (17 clips) | 5,200 (13 clips) | 12,000 |
| Retake contingency: 20% of image and video finals | 11,930 | 7,297 | 19,227 |
| **Grand total** | **85,139** | **52,732** | **137,871** |
| Share of the ~465,700 balance | 18.3% | 11.3% | 29.6% |
| Balance left afterwards | 380,561 | | 327,829 |

Video is 75% of the Essential final cost (19 generated clips, 49,710 credits) and 88% of the Nice cost (16 clips). Everything else together (23 lit masters, 21 other new stills, 54 edits, 42 depth maps, 106 CC0 sounds, 17 generated sounds, 71 voice lines and the music) costs 16,699 credits. Video sits below the 90% DECISIONS §2 predicts only because the video set is so small; it is still the only lever that matters.

**The Essential set is the complete game.** It plays all seven hours, all three endings, all three jump scares (each with its non-startle version), every rule test, every story variant in DESIGN.md and every CCTV beat. Nice items add motion and polish to moments that already work with free techniques (push-steps, procedural turns, shader darkness, engine light and text, derived loops).

### How the estimates are made

- **Stills.** New 4K masters at 145. Close-ups, CCTV feeds and textures are 2K generations with a reference image (a parent view, for matching light and materials) at 65.
- **Edits.** Full-frame changes (a new dressing, dawn, an ending, the 4F and 414 versions) are 4K edits at 145. **Region patches** (slippers, a net, prints, a gate chain) are 2K edits of a crop of the 4K master, composited back by the engine as a feathered patch; every patch region is under 2,048 px wide at 4K density, so a 2K edit is at full resolution there. If a patch seams, redo it as a 4K edit (+80 each).
- **Video.** One final generation per clip at the listed model, plus the draft pass and the contingency. Transitions, interactions, the turn and the ending door are Seedance 2.5 1080p with first and last frame (4 s = 3,160; the 5 s door = 3,950); they are retimed to 1.8–3 s at build time. Subtle loops and handle-sized story beats are Seedance 2.5 720p limited to a masked region of the 4K still (1,760). Two tiny Nice loops use Seedance 2.0 Mini (560). CCTV clips are MiniMax H3 Max finals (400), because they are shown at about 360p.
- **Draft pass.** Every Seedance 2.5 clip is first drafted once at MiniMax H3 Max (400) to check motion and frame matching before the final. Mini and MiniMax clips are not drafted (the final is as cheap as a draft).
- **Contingency.** 20% of image and video finals, reserved for re-rolls. Unused contingency is simply not spent.
- **Audio.** Sound effects: 3 takes × 25. Music: 2 takes × 1,800. Voice: about 6 credits per line of up to 20 characters (6 per started 20 characters for longer lines), 3 takes, 10 takes for X09 and X10. The voice-conversion price is **not quoted** in DECISIONS.md; it is estimated here at the TTS rate for one pass per line and must be checked with `simulate_cost` before that batch.
- **Free (0 credits):** procedural turns, push-steps, reversal, ping-pong and retiming, the shader dark layer, depth parallax, engine text and light, crop close-ups, CC0 audio, procedural impulse responses (DECISIONS §3).

---

## 1. New stills

### 1.1 4K lit masters (23, all Essential)

Each master is the 22:50 lights-on state where a light exists, or the torch-lit look for unlit places. The dark layer is derived in the shader. All prompts share one style block (real photograph, county school dorm, night, harsh fluorescent or phone flashlight, high-ISO grain, worn paint, cold colour).

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| V_302_WINDOW | 302 window end, arrival view | 302 all hours; lying-state crop; base of VAR_414_WINDOW | 3 variants + 414 + lying crop | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_302_DOOR | 302 door end: slipper row, lockers, door pane | 302; base of VAR_414_DOOR | 3 stacking patches + 414 | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_302_LEFT | 302 beds 1-3, curtains closed | 302; base of VAR_414_LEFT | 1 variant + 414 | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_302_RIGHT | 302 beds 4-6 incl. bare bed 6 | 302; endings; base of VAR_414_RIGHT | 8 variants + 414 | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_BAL | Balcony laundry over the entrance yard | Balcony all hours | loop + derived one-shirt loop | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_C_EAST | 3F corridor toward the gate (2F/5F/6F stand-in) | 3F; base of VAR_4F_EAST | 2 variants + 4F + S_TURN end | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_C_WEST | 3F corridor toward the wash end; the loop corridor | 3F loop laps; base of VAR_4F_WEST | 3 laps + 1999 edit + 4F | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_C_DOOR | A dorm door straight on (every door) | 302's door; base of VAR_4F_DOOR (414) | every door via engine text + 414 | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_WR_TAPS | 水房 trough and cup ledge | 水房 | 1 variant | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_WR_MIRROR | The cracked mirror at 30 degrees | 水房 mirror test | 1 variant | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_WR_OUT | From the 水房 door back down the corridor | Start of T_C_WALK_E | all hours | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_WC_STALLS | Squat-stall row | Toilets; 03:00 trip | 1 variant | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_ST_DOWN | Landing, looking down a flight | Every floor B1-6F (engine floor number) | 7 floors + 2 variants | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_ST_UP | Landing, looking up a flight | Every floor; base of VAR_B1_STAIRS, VAR_ST_UP_6F | 7 floors + 3 variants | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_ST_GATE | Floor gate from the landing | 2F/3F/4F/5F/6F gates | 5 floors + 4 variants | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_HALL_DOORS | Chained inner glass doors, 门斗, porch light | 1F hall; JS2; ending 1 | 2 variants + C_GLASS | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_HALL_WINDOW | Office service window, framed rules, board | 1F hall | 1 variant + 3 crops | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_OFF_DESK | 宿管 desk: book, phone, radio, CCTV, mic | Office 01:00-05:25 | all office hours | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_OFF_BACK | Key board, coat, heater, back-room curtain | Office; arrival of T_HALL_OFFICE | 1 variant | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_LAUNDRY | Laundry with the 失物招领 cabinet | Laundry | 1 close-up | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_B1_BUNKS | Basement storage, stacked bunks | Basement | 2 crops + 1 close-up | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_ROOF | Snowed roof, parapet, stair-hut door | Rooftop 03:00+ | 1 close-up | E | Nano Banana 2.1, 4K 4:3 | 145 |
| V_EXT_PORCH | From the 门斗 out over the step | Title screen; ending 1 | 2 variants | E | Nano Banana 2.1, 4K 4:3 | 145 |

**Subtotal:** 23 × 145 = **3,335**.

### 1.2 Close-ups (2K)

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| C_LOCKER | Inside the locker door, blank laminated sheet | 302, I_LOCKER end frame | every 守则 view | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_BED6 | Bed 6 slats, frost, mat, suitcases | 302 at 23:00 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_GLASS | Frosted inner glass at face height, chain | Hall, JS2 setup | 02:00 + revisits | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_BOOK | Open 点名册, blank columns, pen, tally counter | Office; the climax writing | 01:00-05:25 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_CCTV | CRT bezel, blank four-way split | Office; all CCTV beats | 6 beats | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_LOSTFOUND | Open cabinet, 棉袄 in a 化肥袋, blank tag | Laundry | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_BUNKTAG | Carved ladder rung + bunk tag (bare surfaces) | Basement | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_414_DESK6 | Desk 6 drawer, frozen mug base, prints | 414; I_DRAWER_414 start | 03:00 + late route | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_TIN | Drawer out, tin open, blank documents | 414; I_DRAWER_414 end | 6 documents | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_TEXTBOX | Textbooks with name-shaped holes | 414 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_ROOF_EDGE | Down to the step: thermos, clean rectangle | Rooftop | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_BED6_NET | Bed 6 with the 1999 net, from the ladder | 302 00:00+ | 1 | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_DESK4 | 周宁's desk: thermos, 暖水袋, 错题本 | 302 | 1 | N | Nano Banana 2.1 + 1 ref, 2K | 65 |

**Subtotal:** Essential 11 × 65 = **715**; Nice 2 × 65 = 130. Fourteen more close-ups, `C_BOARD` among them, are engine crops of masters (0 credits; WORLD §5).

### 1.3 CCTV feed bases (2K, shown at about 360p)

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| FEED_HALL | CCTV ch1: hall to the inner doors, high angle | C_CCTV live | live + 3 variants | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_C3 | CCTV ch2: 3F corridor at 302's door | C_CCTV live; S_CCTV_DOUBLE frames; 回放 | live + 2 variants | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_STAIR | CCTV ch3: 2F-3F flight, high angle | C_CCTV live | live + 1 variant | E | Nano Banana 2.1 + 1 ref, 2K | 65 |

**Subtotal:** **195**.

### 1.4 Textures for engine-rendered documents (2K)

No story-critical Chinese is ever baked into a generated image (DECISIONS §3.8): every document, sign that matters, door card and chat is engine text on these surfaces.

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| TX_LAMINATE | Yellowed laminated A4 with tape strips | 守则 (locker, notes diff) | 3 copies of the rules | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_LEDGER | Ruled ledger page (应到/实到/缺勤/备注) | 点名册, duty log, archive month | ~25 pages | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_PAPER_OLD | Old letter paper, creased | Torn page, note, letters, forged form, Dec 1998 page | ~8 documents | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_GRID | 作文本 square-grid page | 《我的名字》 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_CARDSTOCK | Buff card stock with ruled boxes | 学籍卡, envelope | 2 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_CURTAIN | Bunk 床帘 fabric, close and soft | Lying-in-bed frame | every 躺下 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_SNOWPRINT | Small shoe-print in fresh snow, alpha | Ending 1 footprint decals | ~14 decals | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_NEWSPRINT | 1999 county newsprint | 县报 clipping | 1 | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| TX_REDNOTE | Red-notebook page | Red notebook (E uses TX_PAPER_OLD tinted) | 20 pages | N | Nano Banana 2.1 + 1 ref, 2K | 65 |

**Subtotal:** Essential 7 × 65 = **455**; Nice 2 × 65 = 130.

---

## 2. Edits (variants, dark edits, light-only details)

### 2.1 Full-frame 4K edits (19 Essential, 2 Nice)

| ID | What | Base | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|---|
| VAR_302_RIGHT_DAWN | Dawn, tubes on; net gone; thermos on bare slats | V_302_RIGHT | Ending 1 coda | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_302_RIGHT_END2A | Morning; bed 4 bare, no curtain, empty desk | V_302_RIGHT | Ending 2a; base of END2B | 2 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_302_RIGHT_END2B | As 2a, bed 6 made up with a faded blue quilt | VAR_302_RIGHT_END2A | Ending 2b | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_C_WEST_1999 | 1999 corridor: green dado, plaster, old tubes | V_C_WEST | Loop lap 3; 02:00 glimpse; S_TURN start | 3 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_4F_WEST | 4F dressing: dead tubes, 封条, crack, dust | V_C_WEST | 4F laps, arrival | 3 laps | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_4F_EAST | 4F dressing toward the gate; 414 sealed | V_C_EAST | 4F | 2 states | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_4F_DOOR | 414's door: torn 封条, ajar | V_C_DOOR | 4F; T_DOOR_IN start (graded) | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_ST_GATE_4F | 4F gate: chains, 封条, 危房 board | V_ST_GATE | 4F landing 01:00+ | 1 + 2 patches | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_ST_DOWN_1F | 1F: basement flight behind an open gate | V_ST_DOWN | Hall turn set; T_ST_DOWN to B1 | all 1F visits | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_ST_UP_6F | 6F: last flight to the padlocked roof door | V_ST_UP | 6F landing | 1 + 1 patch | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_B1_STAIRS | Basement flight looking up, hall light above | V_ST_UP | V_B1_STAIRS; T_ST_UP start (graded) | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_HALL_DOORS_DAWN | Dawn, chain off | V_HALL_DOORS | SC_FRONTDOOR start | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_HALL_DOORS_OPEN | Doors swung out, snow blowing in, dawn | V_HALL_DOORS | SC_FRONTDOOR end | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_414_WINDOW | 302 shell in 1999: 上下铺, wooden desks, ice | V_302_WINDOW | 414 arrival | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_414_RIGHT | Desk 6, frozen tea, prints | V_302_RIGHT | 414 | 1 + 1 patch | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_414_LEFT | Bare wall for the writing; textbook box; basin | V_302_LEFT | 414 | 1 + 1 patch | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_414_DOOR | Door from inside, open on black | V_302_DOOR | 414; T_DOOR_OUT start (graded) | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_EXT_DAWN | Dawn, fresh snow, thermos gone | V_EXT_PORCH | Ending 1 | 1 + decals | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| VAR_EXT_MOTHER | Far blurred woman with a bundle under the lamp | VAR_EXT_DAWN | Ending 1 | 1 | E | Nano Banana 2.1 + 1 ref, 4K | 145 |
| DRK_BAL | True night dark layer for the balcony | V_BAL | If the shader dark reads flat | all hours | N | Nano Banana 2.1 + 1 ref, 4K | 145 |
| DRK_ROOF | True night dark layer for the roof | V_ROOF | If the shader dark reads flat | all hours | N | Nano Banana 2.1 + 1 ref, 4K | 145 |

### 2.2 Region patches and close-up / feed variants, 2K (35 Essential, 5 Nice)

| ID | What | Base | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|---|
| VAR_302_WIN_NET | Bed 6 region: 1999 net hung, closed | V_302_WINDOW | 00:00-05:29 (22:50 in loops); lying crop | ~5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| DRK_302_WIN_SIL | Dark only: knees-up silhouette in the net | VAR_302_WIN_NET | 01:00-02:59 dark layer | 2 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_WIN_NETDOWN | Net collapsed on frosted slats | V_302_WINDOW | bed6_curtain_pulled | branch | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_DOOR_SLIP6 | Sixth pair: red frosted 1999 slippers | V_302_DOOR | 00:00-04:43 | 5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_DOOR_SLIPDOOR | All six pairs point at the door | V_302_DOOR | 04:44+ | 1 hour | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_DOOR_NOPINK | Bare floor where the pink pair stood | V_302_DOOR | erasure >= 1 (stacks) | branch | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_LEFT_XY_OUT | Bed 2 curtain open, bed empty | V_302_LEFT | 03:00 real invitation | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_NET | Bed 6 region: net hung, closed | V_302_RIGHT | 00:00-05:29; L_BED6_NET frames | ~5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| DRK_302_RIGHT_SIL | Dark only: silhouette in the net | VAR_302_RIGHT_NET | 01:00-02:59 dark layer | 2 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_PRINTS | Wet small prints stopping at bed 6 | V_302_RIGHT | 03:00+ (01:00 if tap left on) | 3 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_NETDOWN | Net collapsed on frosted slats | V_302_RIGHT | bed6_curtain_pulled | branch | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_BED4SHUT | 周宁's own curtain drawn shut | V_302_RIGHT | toilet_fake = followed | branch | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_C_EAST_GATEOPEN | Gate chain hanging, gate half open | V_C_EAST | 01:00+ | 5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_C_EAST_PRINTS | Wet prints from the gate toward 302 | V_C_EAST | 02:00 reveal, 03:00+ | 3 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_4F_WEST_TORN | One door's 封条 torn and hanging | VAR_4F_WEST | 4F laps 2-3 | 2 laps | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_4F_EAST_AJAR | 414's door ajar, 封条 torn, prints in | VAR_4F_EAST | After the 4F loop; JS3 arrival | 2 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_ST_GATE_OPEN | 3F gate chain loose, gate half open | V_ST_GATE | 3F 01:00+ | 5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| LT_ST_GATE_4F_PRINTS | Light-only: cotton-shoe prints in landing dust | VAR_ST_GATE_4F | 4F landing 01:00+ (beam only) | 4 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_ST_GATE_4F_OPEN | Chains off and piled, 封条 torn, gate ajar | VAR_ST_GATE_4F | gate_4f_open | 2 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_ST_DOWN_PRINTS | Wet small prints coming up the steps | V_ST_DOWN | 1F-3F flights, 02:00 reveal, 03:00+ | 3 floors x 3 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_ST_UP_6F_OPEN | Padlock hanging open, snow line on the step | VAR_ST_UP_6F | 6F 03:00+ | 3 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_WR_TAPS_CUP6 | Sixth enamel cup with a red 6 | V_WR_TAPS | 00:00+ | 5 hours | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_WR_MIRROR_TWO | Second frosted shape in the crack | V_WR_MIRROR | 00:00 mirror test | 1 hour | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_WC_STALL_SHUT | Second stall shut | V_WC_STALLS | 03:00 real trip | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_HALL_WINDOW_KEYS | Service window open, keys on the ledge | V_HALL_WINDOW | Ending 1 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_OFF_BACK_NOKEY | 四楼 hook empty | V_OFF_BACK | 01:00; after the key is taken | 2 states | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_414_RIGHT_DRAWER | Desk 6 drawer open, tin visible | VAR_414_RIGHT | 04:44 late route | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_414_LEFT_BASINDOWN | Basin upside down on the floor | VAR_414_LEFT | After the 03:20 fall | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| C_GLASS_PALMS | Two palms on the glass from outside (JS2 frame) | C_GLASS | JS2 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_HALL_1999 | ch1 in 1999 dressing; S_CCTV_1999 frames | FEED_HALL | #3, #5 | 2 beats | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_HALL_SHAPE | Small dark shape in the 门斗 corner | FEED_HALL_1999 | #2 at 01:10 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_C3_DOUBLE | Red-scarf girl facing 302's door | FEED_C3 | #1 at erasure >= 1 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_C3_MORNING | Morning corridor, red-scarf girl, passers | FEED_C3 | #6 ending 2 | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_STAIR_PRINTS | Wet prints on the steps | FEED_STAIR | #4 at 03:00+ | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_4F | Dark 4F, 414 open, drawer open beyond | FEED_C3 | #5 at 04:44+ | 1 | E | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_LEFT_PULLED | A roommate's curtain pulled aside | V_302_LEFT | 程一 on a roommate | branch | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_BOTTLE | 暖水袋 corner under the net | VAR_302_RIGHT_NET | bed6_warmed | persists | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_302_RIGHT_DAWN_BOTTLE | 暖水袋 beside the thermos at dawn | VAR_302_RIGHT_DAWN | Ending 1 if warmed | 1 | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| VAR_WR_TAPS_CUPGONE | Sixth cup gone | VAR_WR_TAPS_CUP6 | mirror turned/stayed | branch | N | Nano Banana 2.1 + 1 ref, 2K | 65 |
| FEED_4F_EMPTY | Drawer empty beyond 414's door | FEED_4F | #5 when the tin is held | branch | N | Nano Banana 2.1 + 1 ref, 2K | 65 |

**Subtotal:** Essential 19 × 145 + 35 × 65 = **5,030**; Nice 2 × 145 + 5 × 65 = 615. Of the Essential edits, 2 are dark edits (`DRK_302_WIN_SIL`, `DRK_302_RIGHT_SIL`) and 1 is a light-only detail (`LT_ST_GATE_4F_PRINTS`); every other dark layer comes from the shader.

**What needs no edit at all (engine):** door cards and plates, floor numbers, exit-sign states, banners and their 1999 swap, the 1999 notice board and draft notice, the 03:00 ajar doors, CCTV timestamps, the 23:30 beam, frost creep and palm-print melt, the fog word, the mic light, lamp glow behind the curtain, dawn grading, snow, steam, breath, and every document.

---

## 3. Depth maps

One per view with its own geometry and per close-up; patch and dressing edits reuse their base's map. Essential: 42 × 5 = **210** (the 23 masters, the 4 414 views, `VAR_B1_STAIRS`, `VAR_HALL_DOORS_OPEN`, `VAR_ST_UP_6F`, `VAR_ST_DOWN_1F`, and the 11 Essential close-ups). Nice: 2 × 5 = 10. They can also be made locally for 0.

---

## 4. Video

### 4.1 Ambient loops
Every other view uses depth parallax plus procedural motion (snow, steam, dust, flicker, breath). The wind dies at 01:00, so the tree and laundry loops stop and become a dread beat instead of costing more clips.

| ID | What | Start → end (or region) | Used where | Reuse | E/N | Model | Credits | Drafted |
|---|---|---|---|---|---|---|---|---|
| L_302_TREE | Bare tree and blown snow in the window (ping-pong) | V_302_WINDOW (window region) | 302 23:00-00:59; frozen frame after | 2 hours | E | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| L_BAL_CLOTHES | Laundry swaying on the lines | V_BAL (laundry region) | Balcony 23:00-00:59; source of S_BAL_ONESHIRT | 2 hours + derived | E | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| L_BED6_NET | The 1999 net breathing (ping-pong) | VAR_302_RIGHT_NET (net region) | 302 00:00-05:29 | 5+ hours | E | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| L_302_CURTAINS | Roommates' curtains breathing in the draft | V_302_LEFT (curtain region) | 302 | all hours | N | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| L_WR_DRIP | One tap dripping | V_WR_TAPS (tap region) | 水房 | all hours | N | Seedance 2.0 Mini 720p, 4 s (masked region) | 560 | no |
| L_WR_TAPRUN | The tap left running | V_WR_TAPS (tap region) | 水房 when left on | branch | N | Seedance 2.0 Mini 720p, 4 s (masked region) | 560 | no |

**Subtotal:** Essential 3 clips = **5,280**; Nice 3 clips = 2,880.

### 4.2 Transitions
Nine clips serve all 26 navigation edges (WORLD §7): one door-in, one door-out, two corridor walks, corridor↔stairs both ways, one flight down and one flight up for every floor, and the office door (reversed to leave). 4F, 414 and the basement reuse them graded dark with a darkness handoff.

| ID | What | Start → end (or region) | Used where | Reuse | E/N | Model | Credits | Drafted |
|---|---|---|---|---|---|---|---|---|
| T_DOOR_IN | Push in, door swings inward, step through | V_C_DOOR → V_302_WINDOW | 302 entry; 414 entry (graded) | 2 edges, ~10 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_DOOR_OUT | Door opens, step out, turn right to the stairs | V_302_DOOR → V_C_EAST | Leave 302; leave 414 (graded, JS3) | 2 edges, ~8 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_C_WALK_W | Walk west down the corridor into the 水房 | V_C_WEST → V_WR_TAPS | 水房; 3F loop laps; 4F laps (graded) | 3 edges, ~10 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_C_WALK_E | Walk east back to 302's door | V_WR_OUT → V_C_DOOR | Return from the 水房 | 1 edge, ~4 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_C_TO_ST | Walk to the gate, through, onto the landing | V_C_EAST → V_ST_DOWN | 3F and 4F (graded) to the stairs | 2 edges, ~6 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_ST_TO_C | Through the gate into the corridor, facing west | V_ST_GATE → V_C_WEST | Stairs to 3F; to 4F (graded) | 2 edges, ~6 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_ST_DOWN | One floor down, two half-flights | V_ST_DOWN → V_ST_DOWN | Every floor down; to B1 (graded) | 6 edges, ~15 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_ST_UP | One floor up, two half-flights | V_ST_UP → V_ST_UP | Every floor up; from B1 (graded) | 6 edges, ~15 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_HALL_OFFICE | Office door opens, step in | V_HALL_WINDOW → V_OFF_BACK | Into the office; reversed out | 2 edges, ~8 plays | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_GATE_4F | Chain falls, squeeze through the 4F gate | VAR_ST_GATE_4F → VAR_4F_WEST | 4F entry (E: crossfade + T_ST_TO_C graded) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_ROOF_DOOR | Shoulder the steel door into snow | VAR_ST_UP_6F_OPEN → V_ROOF | Rooftop (E: push-step) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_BAL_DOOR | Slide the balcony door, step out | V_302_WINDOW → V_BAL | Balcony (E: push-step) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| T_B1_DESCENT | Dedicated basement descent | VAR_ST_DOWN_1F → V_B1_BUNKS | B1 (E: T_ST_DOWN graded) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |

**Subtotal:** Essential 9 clips = **28,440**; Nice 4 clips = 12,640.

### 4.3 Interaction clips

| ID | What | Start → end (or region) | Used where | Reuse | E/N | Model | Credits | Drafted |
|---|---|---|---|---|---|---|---|---|
| I_LOCKER | Push to the locker, door creaks open on the sheet | V_302_DOOR → C_LOCKER | Locker; reversed to close | every 守则 visit | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| I_DRAWER_414 | Drawer slides out, tin lid lifts | C_414_DESK6 → C_TIN | The record | 1-2 | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| I_NET_PULL | Bed 6 net pulled, drops away | VAR_302_RIGHT_NET → VAR_302_RIGHT_NETDOWN | 程一 break (E: hard cut + foley) | branch | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| I_CURTAIN_PULL | Roommate curtain pulled aside | V_302_LEFT → VAR_302_LEFT_PULLED | 程一 on a roommate | branch | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |

**Subtotal:** Essential 2 clips = **6,320**; Nice 2 clips = 6,320.

### 4.4 Story clips

| ID | What | Start → end (or region) | Used where | Reuse | E/N | Model | Credits | Drafted |
|---|---|---|---|---|---|---|---|---|
| S_TURN | Turn to look behind you (JS1; the 4F reveal) | VAR_C_WEST_1999 → V_C_EAST | 3F JS1; 4F turn (graded) | 2 | E | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| S_HANDLE | Door handle turns halfway and back | V_302_DOOR (handle region) | 02:00 knock | 1 | E | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| S_CCTV_1999 | Young 宿管 walks to the door, a small hand lifts, she turns back | FEED_HALL_1999 → FEED_HALL_1999 | CCTV #3 02:00, #5 04:44 | 2 | E | MiniMax H3 Max 768p, first+last frame, 5 s | 400 | no |
| S_CCTV_DOUBLE | Red-scarf girl walks past the camera (loops) | FEED_C3 → FEED_C3 | CCTV #5 04:44 | repeats | E | MiniMax H3 Max 768p, first+last frame, 5 s | 400 | no |
| SC_FRONTDOOR | Inner doors swing out, chain on tile, snow and wind in | VAR_HALL_DOORS_DAWN → VAR_HALL_DOORS_OPEN | Ending 1 hero | 1 | E | Seedance 2.5 1080p, first+last frame, 5 s | 3,950 | yes |
| S_BAL_ONESHIRT | One shirt moves in dead air (derived from L_BAL_CLOTHES) | V_BAL (one-shirt mask) | Balcony 01:00+ | per visit | E | ffmpeg (0 credits) | 0 | no |
| S_TURN_4F | Dedicated dark 4F turn | VAR_4F_WEST_TORN → VAR_4F_EAST_AJAR | 4F (E: S_TURN graded) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| S_JS2_PALMS | Palms slam the frosted glass | C_GLASS → C_GLASS_PALMS | JS2 (E: engine cut + shake) | 1 | N | Seedance 2.5 1080p, first+last frame, 4 s | 3,160 | yes |
| S_FIGURE_FAR | Small figure crosses the corridor's far end | V_C_WEST (far-end region) | Loop lap 2 | 1 | N | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| S_NET_SIL | Silhouette shifts inside the net (dark only) | DRK_302_RIGHT_SIL (net region) | 01:00-02:59 | 1 | N | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| S_WR_SHAPE | Mirror shape leans in the crack | VAR_WR_MIRROR_TWO (crack region) | Mirror test | 1 | N | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| S_BASIN | Basin slides off the top bunk | VAR_414_LEFT → VAR_414_LEFT_BASINDOWN (region) | 414 03:20 | 1 | N | Seedance 2.5 720p, 4 s (masked region) | 1,760 | yes |
| S_CCTV_END2 | Girls with basins pass the red-scarf girl | FEED_C3_MORNING → FEED_C3_MORNING | Ending 2 CCTV | 1 | N | MiniMax H3 Max 768p, first+last frame, 5 s | 400 | no |

**Subtotal:** Essential 5 generated + 1 derived (0 credits) clips = **9,670**; Nice 7 clips = 13,760.

---

## 5. Audio

### 5.1 CC0 sounds (106, all Essential, 0 credits)
Generic foley and ambience from CC0 libraries (Freesound CC0 filter and similar). Search terms go in AUDIOLIST. Reverb impulse responses are procedural; CC0 impulse responses are an optional 0-credit upgrade.

| Category | Count | IDs | Used where |
|---|---|---|---|
| Ambience beds (streamed, 60-120 s, seamless) | 19 | `AMB_ROOM_NIGHT`, `AMB_ROOM_DAWN`, `AMB_TUBE_HUM`, `AMB_CORRIDOR_AIR`, `AMB_WASH_DRIP`, `AMB_WC_CISTERN`, `AMB_STAIR_DRAFT`, `AMB_HALL_DOORGAP`, `AMB_OFFICE`, `AMB_RADIO_COUNTY`, `AMB_BOILER`, `AMB_BASEMENT`, `AMB_DEAD_AIR`, `AMB_WIND_STRONG`, `AMB_WIND_WEAK`, `AMB_SNOW_STILL`, `AMB_DOGS_DISTANT`, `AMB_DAWN_OUT`, `AMB_LAUNDRY` | every location and hour (§4 of WORLD) |
| Building and weather one-shots | 14 | `OS_PIPE_KNOCK`, `OS_RADIATOR_TICK`, `OS_SETTLE_CREAK`, `OS_TUBE_FLICKER`, `OS_TUBE_CLUNK_ON`, `OS_BREAKER_CLUNK`, `OS_WATER_HAMMER`, `OS_DRIP_SINGLE`, `OS_WINDOW_RATTLE`, `OS_WIND_GUST`, `OS_DOG_BARK_FAR`, `OS_BASKETBALL`, `OS_DOOR_FAR`, `OS_SNOW_SLIDE` | scheduler pools in every location |
| Footsteps and body movement | 14 | `FS_SLIPPER_TILE`, `FS_STAIRS_UP`, `FS_STAIRS_DOWN`, `FS_WET_TILE`, `FS_SNOW_CRUNCH`, `FS_COTTON_SHUFFLE`, `FS_LEATHER_SHOES`, `FS_GIRLS_RUN`, `FS_SLIPPERS_PASS`, `FS_BUNK_LADDER`, `FS_DUST_STEP`, `MV_BED_CREAK`, `MV_CLOTH_TURN`, `MV_DUVET_RUSTLE` | every move, turn and push-step; echo-less 1999 steps are these, dry |
| Doors, locks, chains and curtains | 16 | `DR_DORM_OPEN`, `DR_DORM_CLOSE`, `DR_HANDLE_TURN`, `DR_LOCKER`, `DR_DRAWER_WOOD`, `DR_GATE_IRON`, `DR_CHAIN_RATTLE`, `DR_PADLOCK`, `DR_KEYS_JINGLE`, `DR_KEY_LOCK`, `DR_STEEL_DOOR`, `DR_SLIDING_DOOR`, `DR_SERVICE_WINDOW`, `DR_CURTAIN_RINGS`, `DR_IRON_DOOR_FAR`, `DR_GLASS_DOOR_RATTLE` | transition cues, gates, curtains |
| Objects and handling | 20 | `OB_THERMOS_CAP`, `OB_THERMOS_POUR`, `OB_ENAMEL_CUP`, `OB_ENAMEL_BASIN`, `OB_HOTWATER_BOTTLE`, `OB_PAPER_HANDLE`, `OB_PAGE_TURN`, `OB_PEN_WRITE`, `OB_PENCIL`, `OB_TIN_OPEN`, `OB_MUG_SET`, `OB_LIGHT_SWITCH`, `OB_FLASHLIGHT_CLICK`, `OB_TAP_RUN`, `OB_TAP_SQUEAK`, `OB_STRAW_MAT`, `OB_SUITCASE_WHEELS`, `OB_NET_RUSTLE`, `OB_PHONE_VIBRATE`, `OB_CAMERA_SHUTTER` | hotspots, documents, phone UI |
| Breath and body | 11 | `BR_SLEEP_SLOW`, `BR_SLEEP_SNIFFLE`, `BR_SNORE_SOFT`, `BR_SLEEP_FAINT`, `BR_TEETH_GRIND`, `BR_PLAYER_CALM`, `BR_PLAYER_TENSE`, `BR_HEARTBEAT`, `BR_COUGH_OLD`, `BR_THROAT_CLEAR`, `BR_SNORE_OLD` | breathing fingerprints, tension, 韩's traces |
| Electronics, PA, phone | 10 | `EL_PA_CRACKLE`, `EL_PA_FEEDBACK`, `EL_MIC_TAP`, `EL_RADIO_STATIC`, `EL_PHONE_BELL_OLD`, `EL_PHONE_PICKUP`, `EL_DIAL_TONE`, `EL_CRT_HUM`, `EL_SCHOOL_BELL`, `EL_HEATER` | PA chain, 01:10 call, CCTV, 05:30 bell |
| Outdoor | 2 | `OUT_BOILER_START`, `OUT_WIND_RETURN` | dawn; ending 1 |

### 5.2 Generated sounds (unique to this game; SFX 5 s, 3 takes × 25 = 75 each)

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| GS_TALLY_CLICK | The hand tally counter: one firm 咔哒 | 23:30 check (x6), re-entering 302 at erasure 0, office desk | ~15 plays | E | Magnific SFX, 5 s | 75 |
| GS_TALLY_DOUBLE | Two quick clicks: counted twice | Mirror test | 1-2 | E | Magnific SFX, 5 s | 75 |
| GS_KNOCK_XU_GLASS | 咚、咚咚 on glass, heard from far below | 02:00 descent, front door | ~20 plays | E | Magnific SFX, 5 s | 75 |
| GS_KNOCK_XU_WOOD | 咚、咚咚 on a wooden drawer | 414 drawer, 4F lap 3, office drawer 04:44 | ~25 plays | E | Magnific SFX, 5 s | 75 |
| GS_PALM_SLAM | Two palms slam frosted glass; the chain jumps | JS2 | 1 | E | Magnific SFX, 5 s | 75 |
| GS_KNOCK_CHECK | Three even knocks on a 1999 dorm door, dry | 02:00 knock, moving along empty rooms | ~8 plays | E | Magnific SFX, 5 s | 75 |
| GS_CHAIN_DRAW | Chain drawn out through door handles, links on tile | Ending 1 | 1 | E | Magnific SFX, 5 s | 75 |
| GS_FROST_CREEP | Frost crystallising under a door | 01:58 drain | 1-2 | E | Magnific SFX, 5 s | 75 |
| GS_SHIVER_BREATH | Cold, shallow, shivering breath, faint chattering | Bed 6 from 00:00 | all night | E | Magnific SFX, 5 s | 75 |
| GS_SHIVER_SYNC | The shiver phrased to sync and hold with the player's breath | Tension >= 7 | all night | E | Magnific SFX, 5 s | 75 |
| GS_INK_FADE | Ink spreading and fading, a soft hiss | Writing from memory | per attempt | E | Magnific SFX, 5 s | 75 |
| GS_DRONE_LOW | Sub-bass tension drone (seamless) | Tension system | all night | E | Magnific SFX, 5 s | 75 |
| GS_DRONE_HIGH | High cold-air tension tone (seamless) | Tension system | all night | E | Magnific SFX, 5 s | 75 |
| GS_FLARE_STINGER | Flashlight-flare whoosh and bark impact | JS1 | 1 | E | Magnific SFX, 5 s | 75 |
| GS_PA_CHIME | Two-tone PA chime (the real-roll-call signature) | 23:00, 05:30, endings | ~4 | E | Magnific SFX, 5 s | 75 |
| GS_WIND_DIES | A last gust exhaling into dead calm | 01:00 hour card | 1 | E | Magnific SFX, 5 s | 75 |
| GS_GLASS_FINGER | A fingertip squeaking on fogged glass | Mirror: 楼下 | 1 | E | Magnific SFX, 5 s | 75 |
| GS_NET_SIGH | The net settling as if breathed out | bed 6 at tension peaks | Nice | N | Magnific SFX, 5 s | 75 |
| GS_LOOP_PRESSURE | Ear-pressure tone that rises each loop lap | 3F and 4F loops | Nice | N | Magnific SFX, 5 s | 75 |

**Subtotal:** Essential 17 = **1,275**; Nice 2 = 150.

### 5.3 Voice lines (71 lines, 820 Chinese characters, 13 voices)

The 70 recorded clips of DESIGN §12 plus `VX01`, the exercise music's counting voice ("一、二、三、四……五……五……"), which is recorded as a line because a music generator cannot be trusted to count in Chinese. Character counts include 〇 and digits, not punctuation or pauses (with punctuation the script is 1,124 characters; DESIGN §12's 'about 1,350' was a rough count that also included stage directions). Full scripts with direction go in AUDIOLIST.

| Voice | Character and direction | Lines | Chars | TTS credits | Conversion (est.) | Source |
|---|---|---|---|---|---|---|
| 韩2019 | 韩桂芝, 2019: northern woman, 54, raspy, smoker's cough, flat and tired | 20 | 233 | 432 | 144 | NOT IN CATALOGUE: voice change or consented clone |
| 韩1999 | 韩桂芝, 1999 / the book: same actor, 34, crisper; book calls flat, no room tone | 10 | 85 | 198 | 66 | NOT IN CATALOGUE: same clone, younger |
| 杜建国 | 杜建国, 1999: hard male voice, 40s, northern | 1 | 13 | 18 | 6 | NOT IN CATALOGUE: voice change |
| 庞大夫 | 庞大夫, 1999: rural northern man, 50s, phone filter | 1 | 88 | 90 | 30 | NOT IN CATALOGUE: voice change |
| 李秀兰 | 李秀兰: rural northern woman, 40s-50s, out of breath | 1 | 8 | 18 | 6 | NOT IN CATALOGUE: voice change |
| 许静 | 许静: girl, 17, hoarse with cold; clear only at X09-X12 | 11 | 106 | 318 | — | catalogue (young female); careful direction |
| 刘红霞(1999) | 刘红霞, 1999: girl, 17, running, desperate | 1 | 7 | 18 | — | catalogue |
| 周宁 | 周宁: girl, 17 (one line) | 1 | 1 | 18 | — | catalogue |
| 李佳怡 | 李佳怡: crisp, anxious, correct | 5 | 30 | 90 | — | catalogue |
| 王小雨 | 王小雨: quick, sniffly (also the book's borrowed R10) | 6 | 111 | 144 | — | catalogue |
| 孙婷 | 孙婷: dry, bored, secretly kind | 6 | 32 | 108 | — | catalogue |
| 马晓蕾 | 马晓蕾: barely audible, a catch on the in-breath | 5 | 32 | 90 | — | catalogue |
| 播音员 | County radio announcer, mainland standard (also the exercise count VX01) | 3 | 74 | 90 | — | catalogue (check for a mainland, non-Taiwanese voice) |

**Subtotal:** TTS **1,632** + voice conversion estimate **252** = 1,884, all Essential.

**Casting flags (DECISIONS §2):** the catalogue's Chinese voices skew young and some are Taiwanese-accented. 韩桂芝 (2019 and her 1999 self, who is also the book's voice), 杜建国, 庞大夫 and 李秀兰 need voice changing, or a clone from a consenting actor, or a real recording; director time should be budgeted. Check every catalogue voice for mainland 普通话 (the announcer especially). Record 许静's X09 "到。" and X10 "嗯。" last, with 10 takes each.

### 5.4 Music

| ID | What | Used where | Reuse | E/N | Model | Credits |
|---|---|---|---|---|---|---|
| M_EXERCISE | Original broadcast-exercise-style march, 90 s, with room for the VX01 count; played through the PA chain | JS3 blast; 04:44 far-below swell (JS3 off); ending 3 echo | 3 uses | E | Magnific music, 90 s | 3,600 |
| M_END_THEME | Quiet ending-1 theme (solo instrument, dawn), 90 s | Ending 1 final text | 1 | N | Magnific music, 90 s | 3,600 |

---

## 6. Totals

| Type | Essential count | Nice count | Essential credits | Nice credits |
|---|---|---|---|---|
| New stills: 4K lit masters | 23 | — | 3,335 | — |
| New stills: 2K close-ups | 11 | 2 | 715 | 130 |
| New stills: 2K CCTV feed bases | 3 | — | 195 | — |
| New stills: 2K textures | 7 | 2 | 455 | 130 |
| Edits: 4K full-frame | 19 | 2 | 2,755 | 290 |
| Edits: 2K patches and close-up/feed variants | 35 | 5 | 2,275 | 325 |
| Depth maps | 42 | 2 | 210 | 10 |
| Ambient loops | 3 | 3 | 5,280 | 2,880 |
| Transitions | 9 | 4 | 28,440 | 12,640 |
| Interaction clips | 2 | 2 | 6,320 | 6,320 |
| Story clips | 5 + 1 derived | 7 | 9,670 | 13,760 |
| CC0 sounds | 106 | — | 0 | — |
| Generated sounds (3 takes x 25) | 17 | 2 | 1,275 | 150 |
| Voice lines: TTS (3 takes; X09/X10 10 takes) | 71 lines / 820 chars | — | 1,632 | — |
| Voice conversion pass (estimate, not quoted) | 33 | — | 252 | — |
| Music (2 takes x 1,800) | 1 | 1 | 3,600 | 3,600 |
| **Finals subtotal** |  |  | **66,409** | **40,235** |
| Draft pass (MiniMax H3 Max, 400 per Seedance 2.5 clip) | 17 | 13 | 6,800 | 5,200 |
| Retake contingency (20% of image and video finals) |  |  | 11,930 | 7,297 |
| **Grand total** |  |  | **85,139** | **52,732** |

- **Essential only:** 85,139 credits, 18.3% of the ~465,700 balance, leaving 380,561.
- **Essential + Nice:** 137,871 credits, 29.6% of the balance, leaving 327,829.
- **Bare minimum** (Essential finals, no drafts, no contingency): 66,409.
- Check: finals 66,409 + drafts 6,800 + contingency 11,930 = 85,139 (Essential); 40,235 + 5,200 + 7,297 = 52,732 (Nice).

The headroom is deliberate. If the user wants a richer game rather than a cheaper one, the best uses of spare credits are, in order: the Nice clips in §4, second takes of the hero clips (`S_TURN`, `SC_FRONTDOOR`, `I_DRAWER_414`), and 1080p finals of the three Essential loops (+1,400 each).

---

## 7. Prioritised cut list

Read top to bottom: each row is the next thing to drop if the user wants to spend less. Savings include the item's draft and its share of the 20% contingency, so the running total always equals the plan that remains. Phase 1 removes every Nice item and lands exactly on the Essential grand total; phases 2–4 cut into the Essential plan.

**Phase 1: drop Nice items (no loss of story, scares or endings)**

| # | Cut | Saves | Plan total after | What replaces it |
|---|---|---|---|---|
| 1 | `S_TURN_4F` | 4,192 | 133,679 | S_TURN graded covers the 4F turn |
| 2 | `T_BAL_DOOR` | 4,192 | 129,487 | push-step stays |
| 3 | `T_B1_DESCENT` | 4,192 | 125,295 | T_ST_DOWN graded stays |
| 4 | `I_CURTAIN_PULL` | 4,192 | 121,103 | rustle + R09 carry it |
| 5 | `T_ROOF_DOOR` | 4,192 | 116,911 | push-step stays |
| 6 | `T_GATE_4F` | 4,192 | 112,719 | crossfade + chain foley stays |
| 7 | `I_NET_PULL` | 4,192 | 108,527 | hard cut + net foley |
| 8 | `S_BASIN` | 2,512 | 106,015 | sound + VAR_414_LEFT_BASINDOWN stay |
| 9 | `S_WR_SHAPE` | 2,512 | 103,503 | the still shape stays |
| 10 | `S_NET_SIL` | 2,512 | 100,991 | the dark-edit silhouette stays |
| 11 | `S_FIGURE_FAR` | 2,512 | 98,479 | sound-led loop laps stay |
| 12 | `L_302_CURTAINS` | 2,512 | 95,967 | parallax + breathing |
| 13 | `L_WR_DRIP` | 672 | 95,295 | sound only |
| 14 | `L_WR_TAPRUN` | 672 | 94,623 | sound only |
| 15 | `S_JS2_PALMS` | 4,192 | 90,431 | engine cut to C_GLASS_PALMS + shake |
| 16 | `S_CCTV_END2` | 480 | 89,951 | FEED_C3_MORNING still |
| 17 | `M_END_THEME` | 3,600 | 86,351 | silence and wind under the final text |
| 18 | All Nice stills, edits, textures and depth maps | 1,062 | 85,289 | C_BED6_NET, C_DESK4, DRK_BAL, DRK_ROOF, 5 patches, 2 textures |
| 19 | Nice generated sounds | 150 | 85,139 | GS_NET_SIGH, GS_LOOP_PRESSURE |

**After phase 1 the plan is the Essential set: 85,139.**

**Phase 2: lower resolution on Essential clips (same content)**

| # | Cut | Saves | Plan total after | What replaces it |
|---|---|---|---|---|
| 20 | Corridor and stair transitions at Seedance 2.5 720p (5 clips) | 8,400 | 76,739 | dark, short after retiming; the engine crossfades onto the 4K still |
| 21 | Remaining transitions at 720p (4 clips) | 6,720 | 70,019 | softer door detail |
| 22 | Interaction clips at 720p (2 clips) | 3,360 | 66,659 | softer close-up motion |
| 23 | `SC_FRONTDOOR` at Seedance 2.5 720p, 5 s (2,200) | 2,100 | 64,559 | the ending's hero shot loses sharpness |

**Phase 3: replace Essential clips with free techniques (small content cost)**

| # | Cut | Saves | Plan total after | What replaces it |
|---|---|---|---|---|
| 24 | Replace `S_CCTV_DOUBLE` | 480 | 64,079 | FEED_C3_DOUBLE still, blinking in and out |
| 25 | Replace `S_HANDLE` | 2,512 | 61,567 | engine-animated handle cut-out + foley |
| 26 | Replace `T_C_WALK_E` | 2,512 | 59,055 | push-step back to 302's door |
| 27 | Replace `T_HALL_OFFICE` | 2,512 | 56,543 | push-step through the office door |
| 28 | Replace `I_LOCKER` | 2,512 | 54,031 | crossfade + locker creak |
| 29 | Replace `L_302_TREE` | 2,512 | 51,519 | engine branch warp in the window region |

**Phase 4: process savings, then last resorts (not recommended)**

| # | Cut | Saves | Plan total after | What replaces it |
|---|---|---|---|---|
| 30 | Skip drafts for loops and interactions (`L_BAL_CLOTHES`, `L_BED6_NET`, `I_DRAWER_414`) | 1,200 | 50,319 | keep drafts only where first/last-frame matching is at risk |
| 31 | Release the remaining contingency (approve re-rolls batch by batch instead) | 6,660 | 43,659 | not a content cut; re-rolls then need fresh approval |
| 32 | Last resort: replace `L_BED6_NET` | 1,760 | 41,899 | the net becomes a still with breathing; weakens the central dread image |
| 33 | Last resort: replace `S_TURN` | 3,560 | 38,339 | engine whip pan + flare for JS1; weakens the first scare |

Fully cut, the game still runs on 38,339 credits, but phase 3 and the last resorts cost real atmosphere. **Recommendation:** approve the Essential set (85,139) and decide on Nice items after the first test batch, when the look and the frame matching are proven.

---

## 8. Generation order (for the batch approvals)

1. **Look test (1,045):** `V_302_RIGHT`, `V_C_WEST`, `V_HALL_DOORS` masters, one patch (`VAR_302_RIGHT_NET`), one close-up (`C_BOOK`), one texture, three depth maps, and a MiniMax draft of `T_DOOR_IN`. Lock the style block and check the frame-match report.
2. **302 and the 3F corridor** (the step-2 engine locations): their masters, variants, `L_BED6_NET`, `L_302_TREE`, `T_DOOR_IN`, `T_DOOR_OUT`, `I_LOCKER`, `S_TURN`, `S_HANDLE` (drafts first).
3. **Stairwell, hall and office**, then **水房, balcony, laundry and basement**, then **4F and 414**, then **rooftop, the exterior and the endings** (`SC_FRONTDOOR` last among the video).
4. **Audio** in parallel: CC0 pull first (free), generated sounds, then voice once casting is settled; music last.
Each batch is priced with `simulate_cost` before it runs and needs the user's OK (DECISIONS §1.4).

