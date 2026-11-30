# WORLD: Building 7 location map and view graph

Companion to DESIGN.md (story and mechanics, which wins on any story question) and ASSET_PLAN.md (counts and credits). This file defines every place the player can stand, every camera direction (view), what each view shows, how views connect, and how each view changes by hour and story state. Every still, edit, loop and clip named here has a row in ASSET_PLAN.md with the same ID.

---

## 0. Conventions

**IDs.**
| Prefix | What | Example |
|---|---|---|
| `V_` | View: one camera direction, backed by one 4K lit-master still (or by a 4K edit of another view's still, for 4F and 414) | `V_302_DOOR` |
| `VAR_` | Variant: a 4K edit of a view's still for an hour or story state | `VAR_302_RIGHT_NET` |
| `DRK_` | Dark edit: replaces the shader-derived dark layer where the darkness itself must show something | `DRK_302_RIGHT_SIL` |
| `LT_` | Light-only detail: an edit of the lit master shown only inside the flashlight beam | `LT_ST_GATE_4F_PRINTS` |
| `C_` | Close-up: a 2K still of an inspected object, generated as an edit with its parent view as reference | `C_LOCKER` |
| `FEED_` | CCTV feed still (2K), shown at about 360p inside `C_CCTV` | `FEED_HALL` |
| `TX_` | Texture for engine-rendered documents and overlays | `TX_LEDGER` |
| `L_` | Ambient loop (4 s generation, ping-pong where noted, usually a masked region) | `L_302_TREE` |
| `T_` | Transition clip (4 s generation, retimed at build) | `T_DOOR_IN` |
| `I_` | Interaction clip | `I_LOCKER` |
| `S_`, `SC_` | Story clip / the single ending hero clip | `S_TURN`, `SC_FRONTDOOR` |
| `AMB_`, `OS_`, `FS_`, `MV_`, `DR_`, `OB_`, `BR_`, `EL_`, `OUT_` | CC0 sounds (beds, building one-shots, footsteps, movement, doors and metal, objects, breath and body, electronics, outdoor) | `AMB_TUBE_HUM` |
| `GS_` | Generated sound effect | `GS_TALLY_CLICK` |

DESIGN.md's working codes (M01, T06, S01, X01 and so on) are mapped to these IDs in §8. The ending door clip DESIGN calls "X01" is `SC_FRONTDOOR` here, because X01 is also a voice-line ID.

**Directions.** All sound placements use one compass for the whole building: az 0° = building north, 90° = east, 180° = south, 270° = west; el in degrees (+ up); dist in metres from the location's origin (the player's standing point, shared by all views of a location). The engine rotates them by the current view's heading. "Occ." gives the occluder (door, wall, glass, floor, curtain).

**Zero-credit techniques used throughout (DECISIONS §3, TECH_PLAN §2):**
- **Procedural turn**: whip pan with directional blur between two views of one location, plus `MV_CLOTH_TURN`. All turns are procedural except `S_TURN` (the 3F loop turn-back and JS1). The 4F turn-back is a fade: 3F footage is never reused on 4F.
- **Push-step**: a depth-parallax push plus crossfade plus foley, for short hops that DESIGN §13.3 accepts without a clip: 302↔balcony, 水房↔厕所, hall↔laundry, stairwell 6F↔rooftop, office back-room curtain.
- **Dark layer from the shader** (crushed blacks, cold tint, per-view ambient mask). A `DRK_` edit exists only where the dark must contain something the lit master doesn't.
- **Darkness handoff**: a clip whose arrival should come up darker or differently dressed than its last frame (302 once bed 6's net is up, the corridor once the floor gate hangs open, the 1F landing above the basement flight, the 3F loop lap) is graded to black over its last 0.4–0.6 s, and the destination fades up under the flashlight. Where no clip fits (4F, 414, the roof, the balcony once the net is up), the move is a procedural walk with door foley instead of reused footage.
- **Patch variants**: most `VAR_` edits are applied by the engine as a feathered rectangle over the base still (like masked loop regions). Independent states stack (slipper row, door, bed 6) without making an edit for every combination. Each patch row below gives its region.
- **Crop close-up**: the engine zooms into a region of a 4K still (at most 2×, so at least 1,366 px wide) for objects already in frame: notice board, door card, key board, framed rules, the 414 wall. 0 credits.
- **Engine text and light**: door cards, floor numbers, exit-sign states (lit / flickering / dead via an emissive mask), banners, the 1999 notice board, CCTV timestamps, all documents and chat, the 23:30 beam, the frost-under-door creep, palm prints melting, the fog writing "楼下", steam, snow, breath, tube flicker, the PA mic's red light, lamp glow behind a curtain.
- **Clip derivations**: retimed, trimmed, ping-pong and graded versions are built with ffmpeg (`derive` in clips.json). The game uses no reversed clip (a reversed walk reads as walking backwards; POLISH_TODO 1) and only one ping-pong (`L_BED6_NET_PP`: breathing reads both ways). A "graded" clip is a reuse with a fade to black or a colour match (`T_DOOR_OUT_N`, `T_ST_DOWN_1F`, the CCTV `_M` grades).

**Global layers.** The tension system's `GS_DRONE_LOW`, `GS_DRONE_HIGH`, `BR_HEARTBEAT`, `BR_PLAYER_CALM` and `BR_PLAYER_TENSE` play everywhere and are not repeated per location. Footsteps follow the location's floor `surface`: the engine plays `step_tile` (tile and terrazzo), `step_stairs` (the stairwell), `step_wet` (水房), `step_dust` (4F, 414), `step_concrete` (the basement) and `step_snow` (balcony, roof, outside) for turns, walks and exit clips. Each is one step cut at build time out of the generated sequences `FS_SLIPPER_TILE`, `FS_STAIRS_UP`, `FS_WET_TILE`, `FS_DUST_STEP`, `FS_STAIRS_DOWN` and `FS_SNOW_CRUNCH`. Transition clips carry their door and latch cues from the CC0 `DR_` set as timestamps in clips.json.

**Reading a view entry.** Camera · In frame · Light (lit master; dark layer) · Motion (loop or depth parallax) · Hotspots (name → result, asset) · Exits (target view, clip, how derived) · Turns (procedural neighbours) · Variants (when → asset, region, change).

---

## 1. The building

Building 7 (七号楼), girls' dormitory, 1984. Six floors plus a basement and a flat roof; a double-loaded corridor about 60 m long running west–east. The stairwell and the entrance are at the **east** end, the 水房 and toilets at the **west** end of every floor. The entrance faces south onto the entrance yard; 302 is on the south side, the third door west of the stairwell, so its window and balcony look down on the 门斗 and the front step.

### 1.1 Elevation (looking north; W left, E right)

```
         W                                                              E
  ROOF   .......snow.........water tanks...........parapet....[stair hut]   reachable 03:00+ (padlock hangs open)
         +------------------------------------------------------+---+----+
  6F     | wash | wc |  rooms 601-624  (empty, dark)             | G | S  |  gate chained all night (seen only)
  5F     | wash | wc |  rooms 501-524  (empty, dark)             | G | T  |  gate chained all night (seen only)
  4F     | wash | wc |  401 ... 414 ... 424   seals on every door | G | A  |  gate chained + seal; key or fallback, 03:00+
  3F     | WASH | WC |  corridor   302 (5 girls)  board  others | G | I  |  gate chained 23:00-00:59, open 01:00+
  2F     | wash | wc |  rooms 201-224  (empty, dark)             | G | R  |  gate chained all night (seen only)
  1F     | 1F corridor + rooms (gate chained) | LAUNDRY | HALL+OFFICE | S  |  reachable 01:00+
         +------------------------------------+---------+-------------+----+
  B1     |   storage: stacked old bunks, archive boxes   | BOILER RM  | G  |  B1 gate open 01:00+
         +-----------------------------------------------+------------+----+
                                                           ^ porch (门斗) projects south from the hall
  G = floor gate (iron grille between landing and corridor).  Caps = reachable floor.
```

### 1.2 3F plan (the home floor; 2F, 5F and 6F are identical; 4F is the same plan sealed)

```
  N
  +-------+-------+-----+-----+-- ... --+-----+-----+-----+-------+-----------+
  | WASH  |  WC   | 324 | 323 |         | 315 | 314 | 313 | STORE |           |
  | taps  | squat |     |     |         |     |     |     |       |  STAIR-   |
  | mirror| stalls|     |     |         |     | [B] |     |       |  WELL     |
  +--d----+--d----+--d--+--d--+-- ... --+--d--+-----+--d--+---d---+   up/dn   |
  | X3 <==== W ============ corridor 60 m ====== X2 ========== E ====> X1  G   |
  +-------+--d----+--d--+--d--+-- ... --+--d--+--d--+--d--+---d---+   G       |
  |       | 312   | 311 | 310 |         | 304 | 303 |[302]| 301   |           |
  |       |       |     |     |         |     |     | 5+1 |       |  (UTIL)   |
  +-------+-------+-----+-----+-- ... --+-----+-----+-=b=-+-------+-----------+
  S  entrance yard                                    b = 302 balcony
  [B] notice board (守则 photocopy, 补课 timetable) on the north wall opposite 302
  X1-X3 安全出口 signs: X1 over the gate, X2 mid-corridor, X3 over the wash end
  Player origin "corridor" = mid-corridor outside 302.  Origin "wash" = inside the 水房 door.
```

### 1.3 1F plan (east end)

```
  N
  ... 1F corridor (gate G chained all night) ...+----------+---------------+
                                              G | LAUNDRY  |  STAIRS up    |
                                              G | lost &   |  (north wall) |
                                              G | found    |  B1 steps down|
  +-------------------------------------+-----G-+---d------+  (east wall)  |
  |                     | OFFICE (值班室)        d  HALL (门厅)              |
  |                     | back room  desk  [W]   framed rules, 历任校领导     |
  |                     | (curtain)  CCTV        banner over the stairs     |
  |                     +-----------------+------+==INNER GLASS DOORS==+----+
                                                 |    门斗 (porch)      |
                                                 +==OUTER DOORS (open)==+
                                                   step: thermos, porch light
  [W] = office service window (slip: 夜里要热水，下楼敲窗。——韩).  d = door.
  Hall origin = centre of the hall, at the foot of the stairs.
```

### 1.4 B1 plan

```
  +---------------------------------------------------+------------+------+
  |  storage: rows of stacked iron bunks, tags 七-302-1..6,          | B1   |
  |  archive boxes on a bunk, a carved ladder           | BOILER RM  | stair|
  |  (single dead bulb; flashlight only)             d  | (iron door,| foot |
  |                                                     |  locked)   |      |
  +---------------------------------------------------+------------+------+
```

---

## 2. Reachability by hour

O = open, L = locked or chained (seen, not entered), C = changed this hour, — = unreachable.

| Location | 23:00 (22:50–23:59) | 00:00 | 01:00 | 02:00 | 03:00 | 04:44 | 05:30 |
|---|---|---|---|---|---|---|---|
| 302 | O (lights on until 23:00) | C: net on bed 6, 6th slippers | C: silhouette (dark only), wind dead | C: knock, handle | C: prints to bed 6, 王小雨 out | C: slippers point at door | C: dawn, endings |
| Balcony | O (wind) | O (wind dying) | C: wind dead, clothes still | O | O | O | dawn |
| 3F corridor | O, gate L | C: loops when walked west | C: gate open | C: straight; knocks move along doors | C: prints, doors ajar | O | dawn |
| 水房·厕所 | O | O beyond the loop; 6th cup, mirror | O | O | C: 王小雨's real trip | O | — (ending) |
| Stairwell | L (gate) | L | O; 2F/5F/6F L, 4F L, roof L | O; prints forming | C: 4F gate opens (key/fallback), roof open | O | — |
| 1F hall | — | — | O | C: JS2 at the inner doors | O | C: chain shivers 04:45–04:47 | C: ending 1 |
| Office | — | — | O 01:00–01:40 empty; L 01:41–01:59 | O (韩 asleep, key back) | O | O (韩 behind curtain) | — |
| Laundry | — | — | O | O | O | O | — |
| Basement | — | — | O (boiler room L, 韩 inside to 01:40) | O | O | O | — |
| 4F corridor | — | — | L (seen through gate) | L | O, loops | C: straight | — |
| 414 | — | — | — | — | O (after the loop) | O (late route) | — |
| Rooftop | — | — | L (padlock) | L | O | O | — |

Tier-3 nudges (DESIGN §6.2) only ever open things early; they never close anything.

---

## 3. Navigation graph

Arrows are exits (clips unless marked walk, fade or black dip); `~` is a procedural turn; `>>` is a push-step or walk. `(t)` = retimed. The game uses no reversed clips.

```
                                  V_BAL
                                   >>|>> (to V_302_DOOR)
 V_302_LEFT ~ V_302_WINDOW ~ V_302_RIGHT ~ V_302_DOOR ~ (V_302_LEFT)
                  ^                               |
          T_DOOR_IN                         T_DOOR_OUT
                  |                               v
 V_C_DOOR ~ V_C_WEST ~ (north wall) ~ V_C_EAST -----T_C_TO_ST-----> V_ST_DOWN (3F)
     ^          |  ^                    ^                               ~ V_ST_UP ~ V_ST_GATE
     |   T_C_WALK_W |                   +-----------T_ST_TO_C <----------------------+
     |          v  +-- S_TURN (loop lap 3, from V_C_WEST to V_C_EAST)
 T_C_WALK_E  V_WR_TAPS ~ V_WR_MIRROR ~ V_WR_OUT ;  V_WR_TAPS >> V_WC_STALLS
     +--------------------------------- V_WR_OUT

 Stairs: V_ST_DOWN --T_ST_DOWN--> V_ST_DOWN (one floor down, any floor; (t) for 3-2-1)
         V_ST_UP   --T_ST_UP----> V_ST_UP   (one floor up, any floor)
 4F:     V_ST_GATE@4F --T_GATE_4F (unlock) / walk (gate open)--> V_4F_WEST ~ V_4F_EAST ~ V_4F_DOOR
         V_4F_WEST --black dip--> V_4F_WEST (next lap)
         V_4F_WEST --fade (turn back)--> V_4F_EAST          V_4F_EAST --walk + DR_GATE_IRON--> V_ST_DOWN@4F
         V_4F_DOOR --walk + DR_DORM_OPEN--> V_414_WINDOW ~ V_414_RIGHT ~ V_414_DOOR ~ V_414_LEFT
         V_414_DOOR --walk + DR_DORM_OPEN--> V_4F_EAST
 1F:     V_ST_DOWN@1F ~ V_HALL_DOORS ~ V_HALL_WINDOW ~ V_ST_UP@1F   (stair foot = hall, turns only)
         V_HALL_WINDOW --T_HALL_OFFICE--> V_OFF_BACK ~ V_OFF_DESK ; back out: walk + DR_DORM_OPEN
         V_HALL_WINDOW >> V_LAUNDRY >> V_HALL_DOORS
 B1:     V_ST_DOWN@1F --T_B1_DESCENT--> V_B1_BUNKS ~ V_B1_STAIRS --T_ST_UP_G (fades in from black)--> V_ST_UP@1F
 Roof:   V_ST_UP@6F >> V_ROOF >> V_ST_DOWN@6F (walks)
 Ending: V_HALL_DOORS --SC_FRONTDOOR--> VAR_HALL_DOORS_OPEN --cut--> V_EXT_PORCH (dawn)
```

**Generated transition clips in the whole graph: 9 Essential** (`T_DOOR_IN`, `T_DOOR_OUT`, `T_C_WALK_W`, `T_C_WALK_E`, `T_C_TO_ST`, `T_ST_TO_C`, `T_ST_DOWN`, `T_ST_UP`, `T_HALL_OFFICE`) and 3 Nice (`T_GATE_4F`, `T_BAL_DOOR`, `T_B1_DESCENT`), plus their derived copies, the push-steps and walks, and one story turn (`S_TURN`, 3F) (§7). `T_ROOF_DOOR` was never made: the roof door is a walk.

---

## 4. Locations and views

Twelve locations. The rooftop "edge" and the outside step for the endings are views or close-ups, not separate locations. Ambience rows list the bed layers that play in each hour block; tension thins them (TECH_PLAN §5). One-shot intervals are min–max seconds between plays.

### 4.1 Room 302 (三〇二)

- **Purpose:** home base and the counting room. The roll calls, breathing fingerprints, the 23:30 check, bed 6, the slipper row, the locker and the 守则, the 02:00 knock, the 03:00 invitation, the endings' coda. Every hour starts and ends here.
- **Reverb:** small room (RT60 about 0.4 s, curtains damp the highs). Voices behind a 床帘 get the `curtain` occluder (−3 dB, lowpass 5 kHz).
- **Hours:** always open. Lights on 22:50–23:00 (the lit master *is* the prologue state), then dark until 05:30, when the tubes stutter on.

| Hour | Ambient bed |
|---|---|
| 23:00 | Before 23:00: `AMB_ROOM_NIGHT`, `AMB_TUBE_HUM` (overhead tube), `AMB_WIND_STRONG` (az 180, occ. glass), roommate chatter (R05, R06). After the `OS_BREAKER_CLUNK`: tube off; four breathing beds at their beds (`BR_SLEEP_SLOW` bed 1, `BR_SLEEP_SNIFFLE` bed 2, `BR_SNORE_SOFT` bed 3, `BR_SLEEP_FAINT` bed 5); `AMB_DOGS_DISTANT` (az 160, occ. glass). |
| 00:00 | `AMB_ROOM_NIGHT`, `AMB_WIND_WEAK` (az 180, occ. glass), the four breaths, **`GS_SHIVER_BREATH` at bed 6** (az 225, el 25, 3 m). |
| 01:00 | `GS_WIND_DIES` at the hour card, then no wind for the rest of the night. `AMB_ROOM_NIGHT` only, the breaths, the shiver (`GS_SHIVER_SYNC` at tension ≥ 7). A02 radio sign-off through the floor (el −70°, occ. floor). |
| 02:00 | The drain at 01:58: each roommate's breath stops in turn (8 s), leaving the shiver, `BR_PLAYER_TENSE`, `BR_HEARTBEAT`; `GS_FROST_CREEP` at the door gap (az 0, el −30, 3 m). After the knock, corridor sounds through the door. |
| 03:00 | `AMB_ROOM_NIGHT`, breaths (bed 2 silent while 王小雨 is out), `BR_TEETH_GRIND` (bed 3), the shiver (relocated to bed 4, az 315, if `bed6_curtain_pulled`, until 03:00 ends). |
| 04:44 | `AMB_ROOM_NIGHT` thinned to near silence; restless `MV_DUVET_RUSTLE`; the book's calls from the PA speaker over the door (az 0, el 40, 3 m, PA chain); the shiver slows into sleep if `bed6_warmed`. |
| 05:30 | `EL_SCHOOL_BELL`, `OS_TUBE_CLUNK_ON`, `AMB_ROOM_DAWN`, `AMB_DAWN_OUT` (sparrows, az 180, occ. glass), `OUT_BOILER_START` (el −60°). |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_PIPE_KNOCK` (radiator under the window) | all night, **stops before every major beat** | az 180, el −20, 4 m | 35–45 | — |
| `MV_BED_CREAK` (a bunk above, "creaking over you") | 23:00–04:44 | az 45–135 or 250–290, el 25, 2–3 m | 40–120 | — |
| `DR_CURTAIN_RINGS` (rings sliding on their own) | 00:00+ | random roommate bed, el 25 | 90–240 | — |
| `FS_SLIPPERS_PASS` (slippers shuffling past the door) | 23:00, 00:00 | az 270→90 sweep, 3 m | 120–300 | door |
| `OB_THERMOS_CAP` (a cap unscrewed in the dark) | 23:00 | az 90, el 0, 2.5 m | 150–300 | — |
| `FS_COTTON_SHUFFLE` + `DR_KEYS_JINGLE`, limping (4F crossing overhead) | scripted 23:40–00:30 | el +70, az 270→90, 4 m | 3 passes | floor |
| `OS_WIND_GUST`, `OS_WINDOW_RATTLE` | until 01:00 | az 180, 4 m | 20–60 | glass |
| `OS_BASKETBALL` (bounce, then a roll to a stop when the player faces south) | 03:00 | az 150, 60 m | 60–120 | glass |
| `GS_TALLY_CLICK` (re-entering 302 at erasure 0; ×5 + ×1 at 23:30) | scripted | az 0, 2 m | — | door |
| X01 "到。" from bed 6; `GS_PA_CHIME` and the PA voice from the speaker over the door | scripted | az 225, el 25, 3 m / az 0, el 40, 3 m | — | — / PA |

Breath positions (origin = room centre): bed 1 az 45 · bed 2 az 90 · bed 3 az 135 · bed 4 az 315 · bed 5 az 270 · bed 6 az 225; all el 25, 2–3.5 m, occ. curtain.

#### V_302_WINDOW — the window end (DESIGN M04); arrival view of `T_DOOR_IN`
- **Camera:** mid-room just past beds 1 and 4, eye height 1.55 m, facing south.
- **In frame:** both rows of iron 上床下桌 foreshortened toward the window: bed 3's closed curtain upper left; bed 6's bare slats upper right with a rolled straw mat and two suitcases; desks below with thermoses and basins; a wide window with frost in its lower corners and a bare tree outside; the glass balcony door to the right of the window; a cast-iron radiator under the sill; a clothes wire with hangers.
- **Light:** lit master = 22:50, ceiling tube on, window blue-black. Dark: shader; ambient mask = window (snow glow, porch light from below left).
- **Motion:** `L_302_TREE_SLOW` (a seamless forward loop, `L_302_TREE` slowed 1.5× to 6 s; no ping-pong), region [0.3752, 0.2668, 0.6052, 0.6833], 23:00–00:59. From 01:00 the loop is removed and the still (its first frame) holds: the tree freezes, and engine snow falls straight in the window. Depth parallax elsewhere.
- **Hotspots:** window → look (the tree; at 03:00 the basketball stops); radiator → touch (warm), pipes; balcony door → exit; bed 6 corner → `C_BED6` (23:00 only, see V_302_RIGHT).
- **Exits:** balcony door → `V_BAL` via Nice `T_BAL_DOOR`; once bed 6's net is up (the clip's frame 0 shows the bare bed), a walk with `DR_SLIDING_DOOR`.
- **Turns:** left → `V_302_LEFT`, right → `V_302_RIGHT`, back → `V_302_DOOR`.
- **Variants (bed-6 region patches; the bed is at frame right):**
  - `VAR_302_WIN_NET` (00:00+; from 22:50 in loops): a yellowed 1999 蚊帐 hung on bed 6, closed.
  - `DRK_302_WIN_SIL` (01:00–02:59, dark layer only): a seated, knees-up silhouette inside the net. Under the beam the net reads opaque (the lit layer stays `VAR_302_WIN_NET`).
  - `VAR_302_WIN_NETDOWN` (`bed6_curtain_pulled`): the net collapsed onto frosted slats in a curled outline.
  - Dawn (05:30): shader grade, window blue. Loop frost handprint: shader.
- **Lying state (`躺下`):** a crop of this view toward bed 6 and the window, framed by the `TX_CURTAIN` overlay as seen through 周宁's curtain gap. The 23:30 beam (engine) enters from behind, sweeps the curtains and rests on bed 6. All bed-6 variants apply through the crop.

#### V_302_DOOR — the door end (DESIGN M01)
- **Camera:** between the rows near the window end, facing north.
- **In frame:** the wooden door with a head-height glass pane and a lit gap under it; the slipper row on the concrete in front of it (five pairs; 周宁's pink pair at the right end, nearest bed 4); two tall grey metal locker cabinets left of the door (周宁's locker upper right); the ends of bed 1 (right) and bed 4 (left); buckets and basins under desks; a PA speaker box above the door.
- **Light:** lit master, tube on. Dark: shader; ambient mask = door pane + under-door gap (cold corridor spill). The 23:30 flashlight through the pane and the "no feet" light at 02:00 are engine light inside that mask.
- **Motion:** depth parallax. Story: `S_HANDLE` at 02:00, masked to the handle [0.46, 0.50, 0.56, 0.62].
- **Hotspots:** locker → `I_LOCKER` → `C_LOCKER` (the 守则, auto-photo); door → exit; slipper row → count (engine crop close-up); door gap → crop close-up (light, frost creep, "no feet"); PA speaker → listen.
- **Exits:** door → `V_C_EAST` via `T_DOOR_OUT`. At 02:00 the door offers 开门 / 不开: opening shows the 1999 glimpse (`VAR_C_WEST_1999`, 4 s, engine beam, Y03) and returns here.
- **Turns:** left → `V_302_RIGHT`, right → `V_302_LEFT`, back → `V_302_WINDOW`.
- **Variants (slipper-row patches, region [0.30, 0.80, 0.75, 0.98]):**
  - `VAR_302_DOOR_SLIP6` (00:00+): a sixth pair, red 1999 plastic slippers rimmed with frost, at the left end.
  - `VAR_302_DOOR_SLIPDOOR` (04:44+): all six pairs turned to point at the door.
  - `VAR_302_DOOR_NOPINK` (erasure ≥ 1; small region [0.64, 0.82, 0.75, 0.97]): bare floor where the pink pair stood. The pink pair keeps the same spot in every state, so this one patch stacks over either of the above.
  - Door left ajar by the player (孙婷 01:02): engine edge shading. Frost creep under the door at 01:58: shader.

#### V_302_LEFT — beds 1–3 (DESIGN M02)
- **Camera:** mid-room, facing east.
- **In frame:** three upper bunks with closed 床帘 (bed 1 李佳怡 at left, bed 2 王小雨 middle, bed 3 孙婷 right); desks below with stacked textbooks, thermoses, a towel; metal ladders; basins and buckets.
- **Light:** lit; dark: shader, ambient mask = phone glow behind bed 3's curtain (engine glow until about 01:00).
- **Motion:** depth parallax. Nice: `L_302_CURTAINS` masked to the three curtains (cloth breathing in the window draft).
- **Hotspots:** curtains 1–3 → listen (fingerprint logged to Notes 呼吸); long-press → pull (程一; rustle plus R09 or a groan; a dissolve into `VAR_302_LEFT_PULLED`; `I_CURTAIN_PULL` was never made).
- **Exits:** none. **Turns:** left → `V_302_DOOR`, right → `V_302_WINDOW`.
- **Variants:** `VAR_302_LEFT_XY_OUT` (03:00, the real invitation; region [0.36, 0.08, 0.66, 0.60]): bed 2's curtain open, the quilt thrown back, the bed empty.

#### V_302_RIGHT — beds 4–6 (DESIGN M03)
- **Camera:** mid-room, facing west.
- **In frame:** bed 4 at right (周宁's; curtain tied open, quilt, charger; below it her desk with a thermos, a 暖水袋, a 错题本, the red scarf on the chair); bed 5 middle (马晓蕾, curtain closed); bed 6 at left by the window: bare slats, the rolled straw mat, two suitcases, frost along the slat ends; desk 6 below, empty, with tape over a crack in the wall; the floor in front of bed 6.
- **Light:** lit; dark: shader, ambient mask = the window edge at far left.
- **Motion:** the net breathing from 00:00: `L_BED6_NET_PP` (a ping-pong of `L_BED6_NET`), region [0.06, 0.06, 0.54, 0.5421] as measured on the accepted still. Before 00:00, depth parallax only.
- **Hotspots:** bed 4 ladder → `躺下` (and in loops `躺下，等到下一个整点`); 周宁's desk → fill the 暖水袋 from the thermos (`OB_THERMOS_POUR`, `OB_HOTWATER_BOTTLE`); bed 5 → listen; bed 6 → `C_BED6` (23:00); from 00:00 bed 6 → listen (shiver) / pull (程一 break) / slide the 暖水袋 under the net (`bed6_warmed`).
- **Exits:** none. **Turns:** left → `V_302_WINDOW`, right → `V_302_DOOR`.
- **Variants:**
  - `VAR_302_RIGHT_NET` (00:00+; bed-6 region): the 1999 net hung and closed.
  - `DRK_302_RIGHT_SIL` (01:00–02:59, dark layer only): the knees-up silhouette inside the net.
  - `VAR_302_RIGHT_PRINTS` (03:00+, or 01:00+ if a 水房 tap was left running; floor region [0.00, 0.70, 0.60, 1.00]): small wet cotton-shoe prints that stop at the foot of bed 6.
  - `VAR_302_RIGHT_NETDOWN` (`bed6_curtain_pulled`): the net collapsed on frosted slats. A cut with `OB_NET_RUSTLE` (`I_NET_PULL` was never made). Nice `S_NET_SIL` (masked to the net, dark layer only) lets the silhouette shift once while watched.
  - `VAR_302_RIGHT_BED4SHUT` (`toilet_fake = followed`, until opened; bed-4 region): 周宁's own curtain drawn shut, breathing behind it. Opening it crossfades to the base (an empty pillow).
  - `VAR_302_RIGHT_DAWN` (ending 1 coda; full frame, dawn, tubes on): the net gone; on bed 6's bare slats the thermos from the step, cap off, steaming (engine steam). Nice `VAR_302_RIGHT_DAWN_BOTTLE` adds the 暖水袋 when `bed6_warmed`.
  - `VAR_302_RIGHT_END2A` (ending 2a, morning): bed 4 bare slats, no curtain, an empty desk.
  - `VAR_302_RIGHT_END2B` (ending 2b, an edit of END2A): as 2a, and bed 6 made up with a faded blue quilt.
  - Nice `VAR_302_RIGHT_BOTTLE` (`bed6_warmed`): the corner of the 暖水袋 under the net's hem.

**Close-ups in 302:** `C_LOCKER` (inside 周宁's locker door: a blank laminated A4 sheet with masking-tape strips around it, a towel hook; the engine renders every hand of the 守则 on it; back out with a crossfade to `V_302_DOOR` and the `DR_LOCKER` door sound; no reversed clip) · `C_BED6` (bed 6 from its ladder: frosted slat ends, straw mat, suitcases; 23:00 only) · Nice `C_BED6_NET`, `C_DESK4`.

### 4.2 Balcony (阳台)

- **Purpose:** signal strength 2 (the deleted account's 00:00 burst), the wind tell (the clothes stop dead at 01:00), the view down to the porch light and the thermos on the step, the 03:00 basketball.
- **Reverb:** open exterior (the rooftop response, low wet, short pre-delay).
- **Hours:** always open. Wind 23:00–00:59; dead calm from 01:00.

| Hour | Ambient bed |
|---|---|
| 23:00 | `AMB_WIND_STRONG` (direct), `AMB_DOGS_DISTANT`, cloth flapping inside the wind bed |
| 00:00 | `AMB_WIND_WEAK`, `AMB_DOGS_DISTANT` |
| 01:00–04:44 | `AMB_SNOW_STILL` (windless snow night, faint town hum), dogs rarely |
| 05:30 | `AMB_DAWN_OUT` |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_WIND_GUST` | until 01:00 | az 200–260, 5 m | 10–30 | — |
| `OS_SNOW_SLIDE` (snow off a sill above) | 01:00+ | az 180, el 40, 3 m | 120–240 | — |
| `OS_BASKETBALL` | 03:00 | az 150, 50 m | 45–90 | — |
| `OS_DOG_BARK_FAR` | all | az 120–240, 200 m | 60–180 | — |

#### V_BAL — over the entrance yard (DESIGN M05)
- **Camera:** at the balcony rail, facing south-east and slightly down.
- **In frame:** two lines of hanging laundry in the foreground (dark padded jackets, school tracksuits, long trousers, hanging like standing people); a rusted rail with snow on it; below, the snowed entrance yard, the porch roof and the yellow porch light at lower left, the thermos on the step as a small glint; the dark 操场 and the far school-gate lamp at right.
- **Light:** lit master = the near laundry as if under the phone torch, the yard lit by snow glow and the porch lamp. Dark: shader; ambient mask = porch light pool, gate lamp, snow surfaces (held at 60%). `DRK_BAL` (dark: image) is rebuilt from `v_bal` relit to the generated dark edit, so the dark still, the loop and `T_BAL_DOOR` hang the same laundry.
- **Motion:** `L_BAL_CLOTHES` masked to the laundry [0.00, 0.00, 0.70, 0.65], 23:00–00:59. From 01:00 the still holds (`S_BAL_ONESHIRT`, a single shirt moving once in dead air, was never built).
- **Hotspots:** porch light and thermos → look (Notes: 楼下门口的灯亮着，台阶上有个暖壶); laundry → touch (frozen stiff after 01:00). Entering triggers queued signal-2 chat.
- **Exits:** back in → `V_302_DOOR`, push-step with `DR_SLIDING_DOOR` (stepping in from the balcony faces the door).
- **Turns:** none. **Variants:** none (dawn by shader).

### 4.3 3F corridor (三楼走廊): the template for 2F, 5F and 6F (4F in §4.10)

- **Purpose:** the notice board (守则 photocopy and the 补课 timetable: evidence for 韩A; the 1999 量化考核表 in the loop), 302's door (door card = erasure feedback), the P.T.-style loop at 00:00 (程五) and JS1, the 02:00 knocks moving along empty rooms, the 03:00 wet prints and doors standing ajar.
- **Reverb:** long tiled corridor (RT60 about 1.6 s with flutter). Every 1999 sound here is dry: the year signature.
- **Hours:** always open. 23:00 floor gate chained. 00:00 loops when walked west. 01:00 gate open. 02:00 straight; the knock beat. 03:00 prints, all doors a crack open. 04:44 quiet. 05:30 tubes on.

| Hour | Ambient bed |
|---|---|
| 23:00 | `AMB_TUBE_HUM` (every tube until 23:00, then every other tube), `AMB_CORRIDOR_AIR`, `AMB_STAIR_DRAFT` from the gate (az 90, occ. gate); A01 radio forecast at 23:50, faint from below |
| 00:00 | `AMB_TUBE_HUM` thinned, `AMB_CORRIDOR_AIR`. Loop laps: lap 2 hum −6 dB; lap 3 hum gone, only the dead sign's ballast tick |
| 01:00 | `AMB_CORRIDOR_AIR`, one tube, `AMB_STAIR_DRAFT` unoccluded; A02 radio sign-off rising from the stairwell |
| 02:00 | `AMB_CORRIDOR_AIR` −10 dB, near silence; the knock sequence (below) |
| 03:00 | `AMB_CORRIDOR_AIR`, one tube, drips near the prints |
| 04:44 | `AMB_CORRIDOR_AIR`; the book's calls from the corridor PA (az 90, el 40, 6 m) |
| 05:30 | `OS_TUBE_CLUNK_ON`, full `AMB_TUBE_HUM`, `EL_SCHOOL_BELL` (az 90, el 40, 10 m) |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_TUBE_FLICKER` | all night | overhead, el 70, 2–4 m | 20–60 | — |
| `OS_SETTLE_CREAK` | all night | any az, 5–15 m | 60–180 | — |
| `OS_DOOR_FAR` (a door easing shut in an empty room) | 03:00 | az 270, 20 m | 90–200 | — |
| `OS_DOG_BARK_FAR` | until 01:00 | az 270, 150 m | 90–240 | glass |
| Echo-less footsteps: two pairs of `FS_SLIPPER_TILE` + one `FS_LEATHER_SHOES`, dry | loop laps 2–3 | az 90 (behind, facing west), 12 m → 1.5 m | scripted | — |
| `GS_KNOCK_CHECK` + Y01/Y02, then echo-less steps, moving 303 → 304 → … | 02:00 | az 0 at 302's door, then az 270 sweep, 2 → 25 m | scripted | door (from 302) |
| `GS_KNOCK_XU_GLASS` 咚、咚咚 | 02:00 after the count | el −70, 12 m | scripted | floor |

#### V_C_EAST — toward the stairwell (DESIGN M06); arrival of `T_DOOR_OUT` and `S_TURN`, start of `T_C_TO_ST`
- **Camera:** mid-corridor outside 302, eye height 1.55 m, facing east.
- **In frame:** the last 12 m of corridor (white-tiled dado to 1.2 m, white paint above, terrazzo floor); door 301 and a utility door on the right, 313 and a store door on the left; the iron floor gate across the corridor's end with a chain and padlock; the stair landing beyond the grille; the green 安全出口 sign X1 above the gate; a red fire-extinguisher box; tubes.
- **Light:** lit master = all tubes on (22:50). Dark: shader; ambient mask = X1, one tube pool by the gate, stairwell window glow beyond the grille.
- **Motion:** depth parallax; engine tube flicker.
- **Hotspots:** gate → exit when open, `DR_CHAIN_RATTLE` when chained; X1 → count; fire box.
- **Exits:** gate → `V_ST_DOWN` (3F) via `T_C_TO_ST` (01:00+).
- **Turns:** right → `V_C_DOOR`, back → `V_C_WEST`.
- **Variants:**
  - `VAR_C_EAST_GATEOPEN` (01:00+; gate region): the chain hanging loose, the gate swung half open.
  - `VAR_C_EAST_PRINTS` (03:00+; floor region; at 02:00 the engine reveals them along the patch as the player watches): small wet cotton-shoe prints running from the gate toward 302's door.
  - Doors ajar at 03:00: engine edge shading. During loop laps 1–2, if the player turns back early, the shader drops the gate's ambient mask and X1, so the corridor seems to run on into black.

#### V_C_WEST — toward the wash end (DESIGN M07); start of `T_C_WALK_W`; the loop corridor
- **Camera:** mid-corridor outside 302, facing west.
- **In frame:** about 45 m of corridor receding: doors both sides; the notice board on the right-hand (north) wall close to camera; the edge of 302's door frame at near left; X2 mid-way and X3 far; the 水房 doorway at the end with a glimpse of tile; a mop bucket by a door.
- **Light:** lit, all tubes. Dark: shader; ambient mask = X2, X3, alternate tube pools (23:00), one pool (00:00+).
- **Motion:** depth parallax; tube flicker.
- **Hotspots:** notice board → crop close-up `C_BOARD` with engine text: the 守则 photocopy and the timetable (班主任查寝22:40 · 宿管点名23:00 · 宿管查寝23:30, 年级主任 马卫东); 302's door edge → turn to `V_C_DOOR`.
- **Exits:** walk west → `V_WR_TAPS` via `T_C_WALK_W` (23:00; at 00:00 only once the loop is broken; 01:00+).
- **The 00:00 loop (`loop3f_broken = false`).** Walking west plays `T_C_WALK_W_LAP` (the first 1.6 s of `T_C_WALK_W`): a tube flickers, the clip fades to black over its last 0.4 s, 0.8 s of black, and the view returns to `V_C_WEST` in the next lap state:
  - **Lap 1:** base still; X2 lit; the board carries the 1999 量化考核表 ("一九九九年一月　三〇二：扣2分　事由：夜不归宿1人").
  - **Lap 2:** base still; X2 flickering; a draft 通报批评 taped over 302's 流动红旗 (engine paper quad on the door edge); three echo-less footstep sets begin behind. Nice: `S_FIGURE_FAR`, a small figure crossing the corridor's far end (masked region).
  - **Lap 3:** `VAR_C_WEST_1999`; X2 dead; the footsteps at your back; the pipes stop and the view drifts, inviting the turn. Turning plays `S_TURN` to `V_C_EAST`: JS1 (engine flare into the lens, `GS_FLARE_STINGER`, D01), darkness, then the empty 2019 corridor with X1 lit behind. `loop3f_broken` is set. With jump scares off, the engine replaces the flare with slow far beams and D01 passes through at talking distance.
  - Turning back early (laps 1–2): a procedural turn to `V_C_EAST` with the gate dissolved into black; the next walk restarts at lap 1 with one detail changed.
  - Tier 3 (720 s): the next walk plays `T_C_WALK_W` in full and JS1 is skipped.
- **Turns:** left → `V_C_DOOR`, back → `V_C_EAST`.
- **Variants:** `VAR_C_WEST_1999` (full frame: green oil-paint dado, plaster walls, older tubes, slogan strips): lap 3, and the 4-second 1999 glimpse when the 02:00 door is opened (with an engine flashlight beam).

#### V_C_DOOR — a dorm door, straight on (DESIGN M08); 302's door and the stand-in for every door
- **Camera:** back to the north wall, facing south at 302's door, 2 m away.
- **In frame:** a pale green-grey wooden door with a dark head-height pane (a curtain inside), a blank metal room plate, a blank door-card holder, a red felt 流动红旗 pennant (blank lettering), a scuffed frame, the gap at the door's edge, wall tiles either side.
- **Light:** lit; dark: shader, ambient mask = the tube pool above.
- **Motion:** depth parallax.
- **Hotspots:** door card → crop close-up with engine text (周宁's line greys at erasure 1, reads "□□" at 2); pennant (engine text); door → exit.
- **Exits:** door → `V_302_WINDOW` via `T_DOOR_IN`.
- **Turns:** left → `V_C_EAST`, right → `V_C_WEST`.
- **Variants:** engine only (plate and card text, the lap-2 notice, the 03:00 ajar crack, erasure card states). No edits.

### 4.4 水房 and toilets (水房·厕所), west end of 3F

- **Purpose:** the toothbrush cups (a sixth enamel cup with a red "6" from 00:00), the cracked-mirror test (程三 versus 插八; the fog word "楼下"), a tap that can be left running (the prints come an hour early), the 03:00 real toilet trip (R12 through the stall wall).
- **Reverb:** 水房 (bright tile, RT60 about 2.2 s); the toilets use the same response at 80% size.
- **Hours:** 23:00 open; 00:00 open only once the loop is broken; 01:00–04:44 open; the 03:00 toilet beat. Not used at 05:30.

| Hour | Ambient bed |
|---|---|
| 23:00 | `AMB_WASH_DRIP`, `AMB_WC_CISTERN` (az 180, occ. wall), `AMB_TUBE_HUM` (one tube over the trough), `AMB_WIND_STRONG` (az 270, occ. glass) |
| 00:00 | `AMB_WASH_DRIP`, `AMB_WC_CISTERN`, `AMB_WIND_WEAK`; **the drip stops 3 s before the mirror's second shape** |
| 01:00–03:00 | `AMB_WASH_DRIP`, `AMB_WC_CISTERN`, no wind; at 03:00 王小雨's rustle and R12 from the closed stall |
| 04:44 | `AMB_WASH_DRIP` only, very low |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_DRIP_SINGLE` | all | az 0, 2 m | 4–12 | — |
| `OS_WATER_HAMMER` | all | az 0, el 30, 3 m | 60–150 | — |
| `GS_TALLY_DOUBLE` (two clicks: counted twice) | mirror shape appears | az 270, 2 m | scripted | — |
| `GS_GLASS_FINGER` (a finger on fogged glass) | mirror, walk away | az 270, 1.5 m | scripted | — |
| `OB_ENAMEL_CUP` (the sixth cup tips into the drain) | mirror turned or stayed | az 0, 1.5 m | scripted | — |
| R12 through the stall wall | 03:00 | az 180, 1 m | scripted | wall (thin) |

#### V_WR_TAPS — the trough (DESIGN M09); arrival of `T_C_WALK_W`
- **Camera:** just inside the 水房 door, facing north.
- **In frame:** a long tiled trough running away from camera along the left wall with a row of twelve brass taps; enamel cups and toothbrush mugs on the ledge (five); a frosted window at the far end with one pane patched with cardboard; a wet floor and a drain channel; pipes along the wall.
- **Light:** lit master = the single tube over the trough on (it stays on all night, flickering). Dark: shader, ambient mask = that tube pool and the window.
- **Motion:** depth parallax. Nice: `L_WR_DRIP` (one dripping tap, masked), `L_WR_TAPRUN` (the tap left running, masked).
- **Hotspots:** cup ledge → crop close-up (count the cups); a tap → turn on / leave running (`OB_TAP_RUN`, `OB_TAP_SQUEAK`).
- **Exits:** toilets → `V_WC_STALLS`, push-step.
- **Turns:** left → `V_WR_MIRROR`, right → `V_WR_OUT`.
- **Variants:** `VAR_WR_TAPS_CUP6` (00:00+; ledge region): the sixth cup with a red "6". Nice `VAR_WR_TAPS_CUPGONE` (mirror turned or stayed): the sixth cup gone.

#### V_WR_MIRROR — the cracked mirror (DESIGN M10)
- **Camera:** at the trough, facing the west wall at about 30°, so the mirror reflects the doorway and the dark corridor behind the player's shoulder, never the camera.
- **In frame:** a long mirror over a row of basins with one diagonal crack across its right third; toothpaste flecks, a soap dish; in the reflection the doorway and a strip of dark corridor with X3's green glow.
- **Light:** lit tube; dark: shader, ambient mask = the reflected X3.
- **Motion:** depth parallax. Nice: `S_WR_SHAPE` (the second shape leans, masked to the crack).
- **Hotspots:** mirror → look. After 6–10 s the second shape is in the crack and two clicks sound. **离开** (walk away without turning) plays a backward push while the glass fogs and a finger writes "楼下" (engine), then fades to `V_WR_OUT` (`mirror = left`). A procedural turn sets `turned`; waiting 20 s sets `stayed`.
- **Exits:** none (离开 above). **Turns:** left → `V_WR_OUT`, right → `V_WR_TAPS`.
- **Variants:** `VAR_WR_MIRROR_TWO` (the 00:00 test; it stays for the rest of the hour after `turned` / `stayed`; crack region): a second frosted, blurred shape in the crack behind the reflected doorway. Posture only, no face.

#### V_WR_OUT — from the 水房 door, looking back east; start of `T_C_WALK_E`
- **Camera:** in the 水房 doorway, facing east down the whole corridor.
- **In frame:** the full 60 m corridor; X3 close overhead, X2 mid-way, X1 small over the far gate.
- **Light:** lit; dark: shader, ambient masks = the three signs and tube pools.
- **Hotspots:** corridor → walk. **Exits:** walk east → `V_C_DOOR` via `T_C_WALK_E` (it ends facing 302's door).
- **Turns:** left → `V_WR_TAPS`, back → `V_WR_MIRROR`. **Variants:** 03:00 ajar doors (engine).

#### V_WC_STALLS — the toilets (DESIGN M11)
- **Camera:** inside the toilet-room door, facing south along a row of squat stalls.
- **In frame:** four stalls with half-height wooden doors, a high frosted window, a flush pipe, a mop sink, tiled floor and drain, a bin.
- **Light:** one tube; dark: shader, ambient mask = window.
- **Hotspots:** stalls → listen; at 03:00 the closed stall → R12.
- **Exits:** back → `V_WR_TAPS`, push-step. **Turns:** none.
- **Variants:** `VAR_WC_STALL_SHUT` (03:00 real trip; stall-door region): the second stall shut, phone light under it (engine glow).

### 4.5 Stairwell (楼梯间), B1 to 6F

- **Purpose:** every vertical move; the floor gates (2F, 5F, 6F chained; 4F chained and sealed; 3F open from 01:00); the 4F landing's dust prints in the beam (01:00+); the half-landing windows (signal 2: "阿姨说给我留门的" at 01:00); wet prints forming at 02:00 and complete at 03:00; the roof door at 6F. At 1F the stair foot is part of the hall (§4.6).
- **Reverb:** concrete stairwell (RT60 about 2.8 s).
- **Hours:** behind the 3F gate until 00:59 (its sounds reach the corridor); open from 01:00. The floor number on each landing is engine text, so one set of stills serves every floor.

| Hour | Ambient bed |
|---|---|
| 01:00 | `AMB_STAIR_DRAFT`, faint radio from far below (A02 at 01:00, el −80) |
| 02:00 | Near silence; `GS_KNOCK_XU_GLASS` from below, louder floor by floor (el −70 at 3F, −45 at 2F, ahead at 1F) |
| 03:00 | `AMB_STAIR_DRAFT`, drips beside the prints |
| 04:44 | `AMB_STAIR_DRAFT`; the book's calls from each landing's PA (az 0, el 30, 4 m); 04:45–04:47 the chain shivering far below (`DR_CHAIN_RATTLE`, `DR_KEYS_JINGLE`, el −80) |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_SETTLE_CREAK` | 01:00+ | any az, 3–12 m | 60–180 | — |
| `OS_PIPE_KNOCK` (the riser) | 01:00+ | az 0, 1 m | 35–45 | — |
| `DR_CHAIN_RATTLE` (a chained gate on another floor stirs) | 01:00+ | el ±60, 6 m | 120–300 | — |

#### V_ST_DOWN — a landing, looking down the next flight (DESIGN M14); arrival of `T_C_TO_ST` and `T_ST_DOWN`
- **Camera:** at the head of the down flight, facing down.
- **In frame:** a concrete flight to the half-landing; a painted iron rail with a worn wooden cap; the frosted half-landing window at the turn; scuffed white walls with a blue dado; a blank stencil panel for the floor number; a fire-hose box; a green exit arrow.
- **Light:** lit master = stair tube on (22:50). Dark: shader; ambient mask = the half-landing window (snow light) and the exit arrow.
- **Motion:** depth parallax.
- **Hotspots:** flight → down; half-landing window → look (signal 2 on the 3F and 2F windows).
- **Exits:** down → `V_ST_DOWN` one floor lower via `T_ST_DOWN`. Compressed descents (the first 01:00 descent, which shows "3" twice before 2 and 1; the 04:44 late route 4·3·2·1) retime it to 2.2 s per floor with engine floor-number flashes. Arriving at 1F uses `T_ST_DOWN_1F` / `T_ST_DOWN_FAST_1F` (fading to black onto the basement-flight landing). At 1F, down → `V_B1_BUNKS` via Nice `T_B1_DESCENT`.
- **Turns:** back → `V_ST_UP`, side → `V_ST_GATE` (at 1F the turns go to the hall views instead, §4.6).
- **Variants:**
  - `VAR_ST_DOWN_PRINTS` (03:00+ on every flight from 1F to 3F; at 02:00 the engine reveals them a few at a time): small wet cotton-shoe prints coming up the steps.
  - `VAR_ST_DOWN_1F` (1F only): the flight down becomes the basement flight behind an iron gate standing open; a blank stencil panel; a dead bulb below and darkness.

#### V_ST_UP — a landing, looking up the next flight (DESIGN M13); start and arrival of `T_ST_UP`
- **Camera:** at the foot of the up flight, facing up. **In frame:** the flight rising to the half-landing and its window; rail; blank stencil panel.
- **Light / motion:** as `V_ST_DOWN`.
- **Hotspots:** flight → up. **Exits:** up → `V_ST_UP` one floor higher via `T_ST_UP` (3F→6F retimed 2.2 s per floor); at 6F, the roof door → `V_ROOF`, a walk (03:00+; `T_ROOF_DOOR` was never made).
- **Turns:** back → `V_ST_DOWN`, side → `V_ST_GATE`.
- **Variants:**
  - `VAR_ST_UP_6F` (6F): the last flight ends at a steel roof door with a hasp and padlock; snow dust under the door.
  - `VAR_ST_UP_6F_OPEN` (03:00+): the padlock hanging open, the door a finger's width ajar, a line of blown snow on the top step.
  - At 1F: the base still with the hall banner as an engine-text red quad across the top of the frame ("冲刺高考　决胜六月"; during 1999 intrusions "热烈欢迎省教委评估验收组莅临我校", the 1999 name of the provincial office).

#### V_ST_GATE — the floor gate from the landing
- **Camera:** on the landing, facing the corridor mouth.
- **In frame:** an iron grille gate with a chain and padlock; the corridor beyond receding dark; X1 above it on the corridor side; the blank floor-number panel beside it.
- **Light:** lit; dark: shader, ambient mask = X1 and (3F only) the corridor tube pool.
- **Hotspots:** gate → through (open) or rattle (chained); 4F padlock → key.
- **Exits:** 3F: through → `V_C_WEST` via `T_ST_TO_C`. 4F: unlocking with the key plays Nice `T_GATE_4F` into `V_4F_WEST`; once the gate is open (or dropped by the fallback), a walk with `DR_GATE_IRON`.
- **Turns:** → `V_ST_DOWN`, `V_ST_UP`.
- **Variants:**
  - Base: chained (2F, 5F, 6F all night).
  - `VAR_ST_GATE_OPEN` (3F, 01:00+): chain hanging loose, gate half open.
  - `VAR_ST_GATE_4F` (4F): a second chain and padlock, aged 封条 strips pasted across the grille (engine text "封"), a blank 危房 board, dust drifts, a dead corridor beyond.
  - `LT_ST_GATE_4F_PRINTS` (4F, 01:00+, light-only): cotton-shoe prints in the landing dust leading to the gate (韩B evidence ④).
  - `VAR_ST_GATE_4F_OPEN` (`gate_4f_open`): the chains off and piled, the 封条 torn down the middle, the gate ajar. Unlocking with the key plays `DR_KEY_LOCK`, `DR_PADLOCK`, `DR_CHAIN_RATTLE` and crossfades to it; the Tier-3 fallback drops the chain with the same sounds.

### 4.6 1F hall (门厅), including the stair foot

- **Purpose:** the chained inner glass doors and the 门斗 beyond (porch light, the thermos on the step, JS2, the hand on the glass, ending 1's door); the framed 守则 (the clean copy for the diff; its footer is crossed out in the coda); the 历任校领导 board (杜建国 校长 2003—2014); the office service window (the slip; ending 1's keys); access to the office, the laundry, the basement and the stairs.
- **Reverb:** the stairwell response at 70% size (the hall opens onto the stairwell). Anything in the 门斗 is occluded by glass (lowpass 1.5 kHz, −10 dB) until the doors open.
- **Hours:** open from 01:00. 02:00: JS2. 04:44: 韩 at the inner door 04:45–04:47 (heard from upstairs; if the player reaches 1F before 04:47 her visit ends early: the chain is still swinging (procedural) and the back-room curtain still moving). 05:30: ending 1.
- **The stair foot is part of this location.** At 1F there is no gate between the stairs and the hall, so the four turns are: north `V_ST_UP@1F` (stairs up), east `V_ST_DOWN@1F` (basement flight), south `V_HALL_DOORS`, west `V_HALL_WINDOW`. Stairs↔hall therefore costs no clip.

| Hour | Ambient bed |
|---|---|
| 01:00 | `AMB_HALL_DOORGAP` (porch-lamp hum and cold hissing at the door seals; no wind after 01:00), `AMB_RADIO_COUNTY` from the office (az 270, occ. window; A02 at 01:00, then static), `EL_CRT_HUM` faint |
| 02:00 | Near silence; `GS_KNOCK_XU_GLASS` at the inner doors (az 180, 4 m, occ. glass) with `DR_GLASS_DOOR_RATTLE` and a procedural shake on the descent; it stops as the player arrives; 6 s of silence; JS2 (`GS_PALM_SLAM`, az 180, 0.5 m); X03–X06 through the glass |
| 03:00 | `AMB_HALL_DOORGAP`; `BR_SNORE_OLD` from the office back room (az 270, 8 m, occ. wall); `EL_HEATER` ticks |
| 04:44 | `AMB_HALL_DOORGAP` thinned; the book's calls from the hall PA (az 0, el 40, 5 m); after the name is written, true silence |
| 05:30 | `OS_TUBE_CLUNK_ON`, `EL_SCHOOL_BELL`; ending 1: `GS_CHAIN_DRAW`, then `OUT_WIND_RETURN` as the doors open (az 180, unoccluded) |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_SETTLE_CREAK` | 01:00+ | any az, 6–15 m | 60–180 | — |
| `EL_RADIO_STATIC` swell | 01:00–01:40, 04:44 | az 270, 5 m | 40–90 | window |
| `BR_COUGH_OLD` | 02:00+ | az 270, 8 m | 90–240 | wall |
| `OS_PIPE_KNOCK` | 01:00+ | az 270, el −20, 6 m | 35–45 | — |

#### V_HALL_DOORS — the inner doors and the 门斗 (DESIGN M15)
- **Camera:** hall centre, facing south.
- **In frame:** a pair of aluminium-framed glass inner doors, frosted at the edges, a heavy chain looped through the push handles and a brass padlock; beyond them the glassed 门斗 and its open outer doors; the caged porch bulb outside; snow on the step and the thermos standing on it, small and centred; a rubber mat; a quilted army-green 棉门帘 tied back to one side.
- **Light:** lit master = hall tube on. Dark: shader; ambient mask = the porch light through the glass (warm) and the office window's spill at the right edge.
- **Motion:** depth parallax; a frost layer on the glass that thickens by hour (shader); snow beyond the glass (falling straight after 01:00); procedural door shake against the chain at 02:00 and 04:45.
- **Hotspots:** inner doors → lean in → `C_GLASS` (JS2 at 02:00; afterwards [把手贴在玻璃上] melts a hand shape on both sides, shader); padlock → (ending 1) draw out the chain; thermos and 门斗 → look.
- **Exits:** none while chained. Ending 1: `SC_FRONTDOOR`.
- **Turns:** left → `V_ST_DOWN@1F`, right → `V_HALL_WINDOW`, back → `V_ST_UP@1F`.
- **Variants:** `VAR_HALL_DOORS_DAWN` (ending 1; full frame: tubes on, dawn blue through the glass, the chain gone after the player draws it out; start frame of `SC_FRONTDOOR`) · `VAR_HALL_DOORS_OPEN` (ending 1; both inner doors swung outward, snow blowing in across the tiles, dawn; end frame of `SC_FRONTDOOR`).

**Ending 1 staging (DESIGN §8.1):** `V_HALL_WINDOW` → `VAR_HALL_WINDOW_KEYS` (V20, unfiltered) → turn to `V_HALL_DOORS` (dawn grade) → tap the padlock: `GS_CHAIN_DRAW`, crossfade to `VAR_HALL_DOORS_DAWN` → `SC_FRONTDOOR` (5 s) → `VAR_HALL_DOORS_OPEN`, `OUT_WIND_RETURN` → cut to `V_EXT_PORCH` / `VAR_EXT_DAWN` with engine footprint decals (`TX_SNOWPRINT`) forming one by one → `VAR_EXT_MOTHER` (M01, X10) → coda `VAR_302_RIGHT_DAWN`.

#### V_HALL_WINDOW — the office window wall (DESIGN M16)
- **Camera:** hall centre, facing west.
- **In frame:** the office's sliding glass service window with a paper slip taped inside (blank, engine text "夜里要热水，下楼敲窗。——韩"); the office door beside it; the framed 守则 (a blank sheet behind glass); the 历任校领导 board (blank name plates); the laundry door at the right; the chained grille of the 1F corridor beyond it; a wooden bench.
- **Light:** lit; dark: shader, ambient mask = office window spill (lamp at 01:00 and 04:44, CCTV glow 02:00–03:59).
- **Motion:** depth parallax.
- **Hotspots:** framed 守则 → crop close-up (engine text; footer crossed out in the coda); 历任校领导 → crop close-up (engine text); slip → crop close-up; office door → exit; laundry door → push-step.
- **Exits:** office door → `V_OFF_BACK` via `T_HALL_OFFICE` (01:00–01:40 and 02:00+; at 01:41–01:59 it is locked: `DR_HANDLE_TURN`, radio and a cough inside); laundry door → `V_LAUNDRY`, push-step.
- **Turns:** left → `V_HALL_DOORS`, right → `V_ST_UP@1F`.
- **Variants:** `VAR_HALL_WINDOW_KEYS` (ending 1; window region): the service window slid open a hand's width, the key ring on its red string on the ledge.

**Close-ups in the hall:** `C_GLASS` (the frosted inner glass at face height, the chain across it, the porch light a blur beyond) · `C_GLASS_PALMS` (2K edit of `C_GLASS`: two palms pressed flat on the glass from outside at face height, dark through the frost; the JS2 cut frame, hard-cut in with an engine shake; Nice `S_JS2_PALMS` animates the slam. Jump scares off: the engine blooms the prints slowly instead).

### 4.7 宿管 office (值班室)

- **Purpose:** the 01:10 phone call; the duty log (pre-written); tonight's 点名册 (row 6 empty, the climax); the key board (四楼 hook empty at 01:00, key back at 02:00); CCTV; the radio, the tea, the coat, the heater; the back-room curtain (韩 asleep at 02:00, awake behind it from 04:44: V13, the 05:25 rings); the PA mic and its red light at 04:44; the desk drawer that knocks 咚、咚咚 at 04:44.
- **Reverb:** office (small and cluttered, RT60 about 0.35 s).
- **Hours:** 01:00–01:40 open and empty (lamp on, tea warm, radio low, coat on its hook). 01:41–01:59 locked (韩 inside). 02:00–05:25 open: 02:00–03:59 she is asleep in the back room (lamp off, CCTV glow); from 04:44 she is awake behind the curtain. 05:25: the curtain rings slide and writing closes.

| Hour | Ambient bed |
|---|---|
| 01:00 | `AMB_OFFICE` (room, radiator tick), `AMB_RADIO_COUNTY` on the desk (az 90, 1 m), `EL_HEATER` (az 270, 2 m), `EL_CRT_HUM`; 01:10 `EL_PHONE_BELL_OLD` (az 90, 1 m; a single tick first) |
| 02:00–03:59 | `AMB_OFFICE` thin, `EL_RADIO_STATIC` low, `EL_CRT_HUM`, `BR_SNORE_OLD` (az 270, 3 m, occ. curtain), `EL_HEATER`; 03:33 the phone again if `call_0110 = missed` |
| 04:44 | `AMB_OFFICE`, `EL_CRT_HUM`, `BR_COUGH_OLD` and the radio behind the curtain (az 270, 3 m, occ. curtain); `GS_KNOCK_XU_WOOD` from the desk drawer (az 90, el −30, 0.8 m) every 20 s until writing begins. When the name is written: the cough stops, the radio clicks off, true silence |
| 05:25 | `DR_CURTAIN_RINGS` (az 270, 3 m); V15 if the player is present |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_RADIATOR_TICK` | all | az 0, 1.5 m | 15–40 | — |
| `EL_PA_CRACKLE` (the mic opens for a book call) | 04:44 | az 90, 1 m | with each call | — |
| `MV_BED_CREAK` (a cot in the back room) | 02:00+ | az 270, 3 m | 60–180 | curtain |

#### V_OFF_BACK — the back wall (new); arrival of `T_HALL_OFFICE`
- **Camera:** just inside the office door, facing west.
- **In frame:** a plywood key board with two rows of hooks and handwritten tags (blank, engine text), the 四楼 key on a worn brass tag on the second row; a 军大衣 on a wall hook; a 小太阳 heater glowing orange on the floor; the back-room doorway with a faded floral cloth curtain on a wire; a thermos; an enamel basin on a stand; a wall calendar (blank).
- **Light:** lit master = desk lamp on (01:00). Dark: shader; ambient mask = heater glow, the CCTV spill from the left, and from 04:44 a lamp glow behind the curtain (engine).
- **Motion:** depth parallax; heater-glow flicker (engine).
- **Hotspots:** key board → crop close-up (engine tags, the 四楼 tag worn shiny); 四楼 key → take (02:00+, `key_4f = taken`); coat → touch; back-room curtain → (04:44+) listen or speak: V13, split at [三〇二的]. It never opens.
- **Exits:** door → `V_HALL_WINDOW`, a forward procedural walk with `DR_DORM_OPEN` (no reversed clip; the exit area keeps clear of the coat).
- **Turns:** back → `V_OFF_DESK`.
- **Variants:** base = key on its hook (02:00+). `VAR_OFF_BACK_NOKEY` (01:00, and after the key is taken; hook region): the 四楼 hook empty.

#### V_OFF_DESK — the desk under the service window (DESIGN M17)
- **Camera:** behind the desk chair, facing east toward the service window.
- **In frame:** a wooden desk: the 点名册 open on blank ruled pages; the duty logbook closed beside it; a red portable radio; a 搪瓷缸 of jasmine tea; a cream desk phone with a coiled cord; a 14-inch CRT CCTV monitor (screen area left for engine compositing); a gooseneck PA microphone with a small indicator lamp; the hand tally counter; a desk lamp; a ballpoint pen. Through the window glass: the dim hall and the framed 守则.
- **Light:** lit master = desk lamp on. Dark: shader; ambient mask = CCTV screen, window, and the mic's red light (engine, 04:44+). Lamp off 02:00–03:59 (shader).
- **Motion:** depth parallax; tea steam (engine); the CCTV screen is a live engine composite of the `FEED_` stills with noise and timestamps.
- **Hotspots:** book → `C_BOOK` (tonight's page; 照着写 when `record_held`; writing without the record plays `GS_INK_FADE`); duty log → document reader on `TX_LEDGER` (pre-written entries; flip back through earlier years); phone → pick up (01:10 and 03:33: P01, Y04); CCTV → `C_CCTV`; radio → listen; tea → touch; tally counter → press (`GS_TALLY_CLICK`); mic → (04:44) the red light; drawer → the beacon knock.
- **Exits:** none. **Turns:** back → `V_OFF_BACK`.
- **Variants:** none. Every hourly difference is light and sound.

**Close-ups in the office:**
- `C_BOOK`: the open 点名册 seen top-down, ruled columns 应到 / 实到 / 缺勤 / 备注 left blank, the pen, the tally counter at the edge. The engine writes every entry, the stroke-by-stroke 照着写, and composites the 学籍卡 (`TX_CARDSTOCK`) beside it when `record_held`.
- `C_CCTV`: the CRT bezel with a blank four-way split; the engine composites the feeds at about 360p with noise, timestamps, labels 通道1–4 and the 回放 key.

**CCTV feeds** (2K stills shown at about 360p; DESIGN §11):
| Feed still | Channel | Shows | Used |
|---|---|---|---|
| `FEED_HALL` (DESIGN M24) | 通道1 | High angle from above the office door across the hall to the inner doors, the 门斗, the porch light and the thermos | live 01:00+ |
| `FEED_HALL_1999` | 通道1 | The same in 1999 dressing (green dado, banner quad for engine text, darker); start and end frame of `S_CCTV_1999` | #3 at 02:00, #5 at 04:44 (timestamp flickering 1999/2019) |
| `FEED_HALL_SHAPE` | 通道1 | `FEED_HALL_1999` with a small dark shape curled in the 门斗's corner hugging two thermoses | #2, 3 s during the 01:10 call |
| `FEED_C3` (DESIGN M25) | 通道2 | High angle down the 3F corridor at 302's door; start and end frame of `S_CCTV_DOUBLE` | live; the 03:00 回放 of 02:00 shows nobody at the door |
| `FEED_C3_DOUBLE` | 通道2 | A girl in a red scarf and grey fleece at 302's door, facing it, back to camera | #1 when erasure ≥ 1 |
| `FEED_C3_MORNING` | 通道2 | Morning light; the red-scarf girl at the door; two blurred girls with basins mid-stride | #6, ending 2 (Nice: `S_CCTV_END2`) |
| `FEED_STAIR` | 通道3 | High angle over the 2F–3F flight | live |
| `FEED_STAIR_PRINTS` | 通道3 | Small wet prints on the steps | #4, 03:00+ |
| `FEED_4F` | 通道4 | The dark 4F corridor, 414's door open, desk 6's drawer open beyond (engine darkens the drawer when the tin is held; Nice `FEED_4F_EMPTY`) | #5, 04:44+ (无信号 before) |

### 4.8 Laundry (洗衣房), 1F

- **Purpose:** the 失物招领 cabinet and the coat (`coat_seen`).
- **Reverb:** the 水房 response at 60% size.
- **Hours:** open from 01:00.
- **Ambience:** `AMB_LAUNDRY` (drips, a machine's ballast hum) all hours; the book's calls through the door at 04:44 (occ. door). One-shots: `OS_DRIP_SINGLE` (az 0, 2 m, 5–15 s); `OS_WATER_HAMMER` (az 0, el 30, 60–150 s).

#### V_LAUNDRY (DESIGN M12)
- **Camera:** inside the door, facing north.
- **In frame:** two old twin-tub washing machines; a long concrete sink with taps; wire lines with forgotten towels; a cardboard box of odd socks; a tall wooden cabinet with a glass front and a blank card (engine text 失物招领), a 化肥袋 bundle behind the glass.
- **Light:** lit = tube; dark: shader, ambient mask = a high window.
- **Motion:** depth parallax.
- **Hotspots:** cabinet → `C_LOSTFOUND` (the cabinet open: a woven 化肥袋 folded back from a hand-sewn blue-flowered 棉袄; a paper tag tied on, blank, engine text "三〇二　许　待领" in 韩's hand).
- **Exits:** back → `V_HALL_DOORS`, push-step. **Turns:** none. **Variants:** none.

### 4.9 Basement storage (地下室)

- **Purpose:** the stacked bunks with asset tags 七-302-1…6; the carved ladder ("302　一个不能少　96.9", six names, 许 written correctly); the archive box (January 1999 recopied in one pen; the December 1998 page with line 6 scraped, the 言 radical showing in the beam; the forged 转学申请 signed 徐静); the boiler-room door (V10, 01:00–01:40).
- **Reverb:** basement (low, damp; RT60 about 1.2 s, heavy low-mids).
- **Hours:** open from 01:00 (optional). The boiler room is always locked. 韩 is inside 01:00–01:40 and leaves at 01:40 by the boiler room's service stair to the 1F corridor behind the chained grille, so her keys are heard rising behind the wall and no encounter is possible.

| Hour | Ambient bed |
|---|---|
| 01:00–01:40 | `AMB_BASEMENT`, `AMB_BOILER` (az 90, 8 m, occ. iron door), V10 through the door (heavy occlusion), `BR_COUGH_OLD`; 01:40 `FS_COTTON_SHUFFLE` + `DR_KEYS_JINGLE` rising behind the wall |
| 01:41+ | `AMB_BASEMENT`, `AMB_BOILER` low; no light under the door |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_DRIP_SINGLE` | all | any az, 3–8 m | 3–10 | — |
| `OS_PIPE_KNOCK` (louder here) | all | az 90, el 30, 4 m | 20–40 | — |
| `MV_BED_CREAK` (a stacked bunk settling) | all | az 240–300, 4–10 m | 60–180 | — |

#### V_B1_BUNKS — the storage (DESIGN M19); arrival of `T_B1_DESCENT`
- **Camera:** at the foot of the basement stairs, facing west into the storage.
- **In frame:** rows of iron bunks stacked three high, rust on the frames; aluminium asset tags (blank, engine text) on the nearest stack; cardboard archive boxes on a lower bunk; a wooden ladder leaning on a stack (a bare area for the carving); cobwebs; a dead bulb on a cord; pipes along the ceiling; the boiler room's iron door at left.
- **Light:** the space is unlit, so the lit master is the torch-lit look. Dark: near-black shader; ambient mask = the line of light under the boiler door (engine, 01:00–01:40) and the hall light falling from the stairs behind.
- **Motion:** depth parallax; dust in the beam (engine).
- **Hotspots:** tags → crop close-up (engine text); ladder → `C_BUNKTAG` (carving rendered by the engine as scratched strokes with an emboss shader, plus the tag 七-302-6); archive box → crop close-up, then the document reader (`TX_LEDGER` recopied month; `TX_PAPER_OLD` December 1998 page, the 言 radical as an engine light-only stroke; `TX_PAPER_OLD` forged form signed 徐静); boiler door → listen (V10) / try (`DR_IRON_DOOR_FAR`).
- **Exits:** none here. **Turns:** back → `V_B1_STAIRS`. **Variants:** none.

#### V_B1_STAIRS — the basement flight, looking up (DESIGN M18); backed by `VAR_B1_STAIRS`, an edit of `V_ST_UP`
- **Camera:** at the foot of the basement flight, facing up. **In frame:** rough concrete steps, lagged pipes on the ceiling, the open iron gate at the top with warm hall light spilling down; no window.
- **Light:** dark shader with the hall spill as ambient mask. **Motion:** depth parallax (own depth map).
- **Exits:** up → `V_ST_UP@1F` via `T_ST_UP_G` (`T_ST_UP` fading in from black). **Turns:** back → `V_B1_BUNKS`.

**Close-up:** `C_BUNKTAG` (the carved ladder rung beside a bunk-frame tag, 2K).

### 4.10 Sealed 4F (四楼): edits of the 3F corridor views

- **Purpose:** the place 韩B forbids; the second loop (程五 applies: three laps, one if `bed6_warmed`); the turn that reveals 414's door; JS3 when the player steps out of 414.
- **Reverb:** the corridor response at 120% size with more flutter; no tube hum at all.
- **Hours:** 01:00–02:59 seen through the gate only. 03:00 open once the gate is unlocked (key, or the Tier-3 fallback at 03:00 + 12 min). Loops until broken. 04:44 straightened.

| Hour | Ambient bed |
|---|---|
| 03:00 | `AMB_DEAD_AIR`; the battery hum of the exit signs (part of `OS_TUBE_FLICKER`); the player's steps become `FS_DUST_STEP`. Lap 3: total silence, then one 咚、咚咚 from behind (`GS_KNOCK_XU_WOOD`, az 90, 6 m), from the direction of 414 |
| 04:44 | JS3 on arrival from 414: `M_EXERCISE` with the stuck count (VX01) from every PA at once, `OS_TUBE_CLUNK_ON` bursts; then `AMB_DEAD_AIR` and the book's calls from the 4F PA (az 90, el 40, 6 m) |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_SETTLE_CREAK` (and dust sifting) | 03:00+ | any az, 4–15 m | 60–180 | — |
| `DR_CHAIN_RATTLE` (the gate behind you) | 03:00+ | az 90, 15 m | 120–300 | — |
| `OS_TUBE_FLICKER` (a dead tube trying) | lap 2 | overhead, 3 m | 10–30 | — |

#### V_4F_WEST — backed by `VAR_4F_WEST` (an edit of `V_C_WEST`); arrival of `T_GATE_4F` (unlocking) or a walk through the open gate
- **Camera:** as `V_C_WEST`.
- **In frame:** the same corridor, dead: tubes dark or hanging; battery 安全出口 signs; a 封条 pasted across every door (aged; engine text "封"); a 危房 tape barrier across a long crack in the floor and wall; a faded slogan strip high on the wall, "苦战一百天" (generated text, nothing depends on it); dust drifts, cardboard boxes, a broken chair.
- **Light:** unlit space, so the lit master is the torch-lit look; dark: near-black; ambient mask = the exit signs.
- **Motion:** depth parallax; dust motes in the beam (engine).
- **The 03:00 loop.** Walking west is a dip to black (no footage: the 3F walk would show lit 3F dressing under the torch), returning to this view:
  - Lap 1: `VAR_4F_WEST`, X2 lit.
  - Lap 2: `VAR_4F_WEST_TORN` (one door's 封条 torn and hanging), X2 flickering.
  - Lap 3: `VAR_4F_WEST_TORN`, X2 dead, silence, the knock from behind. Turning back is a fade to `V_4F_EAST` with `VAR_4F_EAST_AJAR` (`S_TURN_4F` was never made).
  - With `bed6_warmed`, the turn is offered after lap 1 and the door is already open (Notes: "门开着。").
  - Tier 3 or 04:44: straightened; walking west is blocked by the 危房 barrier.
- **Turns:** back → `V_4F_EAST`; left → `V_4F_DOOR` only once the loop is broken (before that, turns go west↔east only).

#### V_4F_EAST — backed by `VAR_4F_EAST` (an edit of `V_C_EAST`); arrival of the turn-back fade and the walk out of 414
- **In frame:** the 4F dressing looking back east to the gate (chains piled on the floor, gate ajar), the battery X1, and the nearest south door (414) sealed with 封条 at the right.
- **Exits:** gate → `V_ST_DOWN@4F`, a walk with `DR_GATE_IRON` (the same on the 04:44 late route).
- **Turns:** back → `V_4F_WEST`; right → `V_4F_DOOR` (after the loop).
- **Variants:** `VAR_4F_EAST_AJAR` (after the loop; door region): 414's door ajar, its 封条 torn, cold black beyond, small cotton-shoe prints in the dust leading in. JS3 at 04:44: the lit master flashes full-frame for three frames, twice (the tubes come on for the first time in years and die).

#### V_4F_DOOR — backed by `VAR_4F_DOOR` (an edit of `V_C_DOOR`)
- **In frame:** 414's door straight on: blank plate (engine "414"), the 封条 torn down the middle, the door open a hand's width onto black, dust, prints.
- **Exits:** door → `V_414_WINDOW`, a walk with `DR_DORM_OPEN`.
- **Turns:** left → `V_4F_EAST`, right → `V_4F_WEST`.

### 4.11 Room 414 (四一四): edits of 302's shell in its 1999 state

- **Purpose:** the 1999 storeroom and the grief dip: the wall written in June 1999, the 九九届 textbook box (the 作文本, the mother's letter), the frozen tea, the calendar and the countdown card, desk 6's knocking drawer and the tin (the record), the basin that falls.
- **Reverb:** small room, bare and brighter than 302 (no curtains; RT60 about 0.6 s).
- **Hours:** 03:00 after the 4F loop; 04:44 on the late route (drawer standing open, tin visible).

| Hour | Ambient bed |
|---|---|
| 03:00 | `AMB_DEAD_AIR` at −6 dB (cold, no radiator, no pipes); paper foley; `GS_KNOCK_XU_WOOD` from desk 6's drawer (az 225, el −20, 2.5 m) every 15 s until it is opened (louder at Tier 1). About 03:20, scripted: `OB_ENAMEL_BASIN` falls from a top bunk behind the player (az 90, el 30, 2.5 m). After the tin is taken: silence, then the 10-s drop as the player steps out. |
| 04:44 | `AMB_DEAD_AIR`; the book's calls from the 4F PA through the door (occ. door) |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_SETTLE_CREAK` | 03:00+ | any az, 3–6 m | 90–200 | — |
| `OS_SNOW_SLIDE` | 03:00+ | az 180, 4 m | 120–240 | glass |

#### V_414_WINDOW — backed by `VAR_414_WINDOW` (an edit of `V_302_WINDOW`); arrival of the walk in from `V_4F_DOOR`
- **In frame:** 302's shell in 1999: iron 上下铺 double bunks without curtains along both walls, boxes and rolled bedding piled on them; wooden desks with peeling yellow paint; the window furred with thick ice ferns, the dead tree beyond; a 1999 wall calendar (blank grid; engine crosses it off to the 20th); a small countdown card on a desk (engine text "距高考还有168天"); the radiator cold and dusty.
- **Light:** unlit; torch-lit lit master; dark: near-black, ambient mask = the frosted window.
- **Motion:** depth parallax (own depth map); dust in the beam.
- **Hotspots:** calendar, countdown card → crop close-ups (engine text); window → look.
- **Exits:** none. **Turns:** left → `V_414_LEFT`, right → `V_414_RIGHT`, back → `V_414_DOOR`.

#### V_414_RIGHT — backed by `VAR_414_RIGHT` (an edit of `V_302_RIGHT`)
- **In frame:** desk 6 at the window end, its chair pulled out; on the desk a 搪瓷缸 of tea frozen to a skin of ice; small fresh cotton-shoe prints in the dust around the chair; boxes stacked on the bunks above.
- **Hotspots:** desk 6 → `C_414_DESK6` → (drawer) `I_DRAWER_414` → `C_TIN` (`record_found`, `record_held`); mug → touch (冰的).
- **Turns:** left → `V_414_WINDOW`, right → `V_414_DOOR`.
- **Variants:** `VAR_414_RIGHT_DRAWER` (04:44 late route; drawer region): the drawer standing open, the biscuit tin visible.

#### V_414_LEFT — backed by `VAR_414_LEFT` (an edit of `V_302_LEFT`)
- **In frame:** a bare stretch of plaster wall between bunks (left blank for the engine's pencil and ballpoint lines); the 九九届 textbook box on a lower bunk; an enamel basin with a red "6" balanced on a top-bunk edge.
- **Hotspots:** wall → crop close-up (engine text: "一个不能少。——302全体　96.9" and the five other lines); textbook box → `C_TEXTBOX` → the reader (《我的名字》 on `TX_GRID`, the mother's letter on `TX_PAPER_OLD`).
- **Turns:** left → `V_414_DOOR`, right → `V_414_WINDOW`.
- **Variants:** `VAR_414_LEFT_BASINDOWN` (after the 03:20 fall; basin region): the basin upside down on the floor. Nice: `S_BASIN` shows the slide if the player is looking.

#### V_414_DOOR — backed by `VAR_414_DOOR` (an edit of `V_302_DOOR`); start of the walk out
- **In frame:** the door from inside, open on the black corridor; no slippers; a blank 1999 duty-roster frame; a broom.
- **Exits:** door → `V_4F_EAST`, a walk with `DR_DORM_OPEN`. Stepping out holding the tin jumps the clock from 03:3x to 04:44, runs the 10-s drop, and fires JS3 on arrival.
- **Turns:** left → `V_414_RIGHT`, right → `V_414_LEFT`, back → `V_414_WINDOW`.

**Close-ups in 414:** `C_414_DESK6` (desk 6's front at seated height: the drawer and its small brass pull, the frozen mug's base, the chair edge, prints in the dust) · `C_TIN` (the drawer pulled out and the biscuit tin open, its contents laid flat: a card, a folded page, a note, an envelope, a red notebook, a clipping; every surface blank for the engine's documents) · `C_TEXTBOX` (a cardboard box of old textbooks, a rectangle cut out of every cover where the name label was).

### 4.12 Rooftop (天台)

- **Purpose:** full signal (the twenty "到" stamped 1999…2018, then "四一四"; 刘红霞's confession if it hasn't come yet); the view down to the porch light, the thermos, and the small rectangle beside it where the snow doesn't settle.
- **Reverb:** rooftop (open, almost dry, a faint slap-back from the water tanks).
- **Hours:** 03:00+ (padlock hanging open). Before that, seen only as the padlocked door at 6F.

| Hour | Ambient bed |
|---|---|
| 03:00 | `AMB_SNOW_STILL`, `AMB_DOGS_DISTANT` sparse; `OS_BASKETBALL` far below (az 150, 80 m) |
| 04:44 | If the cap fires here, the exercise music blasts from the roof's broadcast horn (az 200, el 10, 6 m); then `AMB_SNOW_STILL` |

| One-shot | When | Direction | Interval | Occ. |
|---|---|---|---|---|
| `OS_SNOW_SLIDE` | 03:00+ | any az, 5 m | 90–200 | — |
| `OS_DOG_BARK_FAR` | 03:00+ | az 120–240, 200 m | 60–180 | — |

#### V_ROOF — the roof, facing south (DESIGN M21, M22)
- **Camera:** a few steps out from the stair hut, facing south.
- **In frame:** an unbroken sheet of snow on the flat roof; a low parapet; two rusted water tanks at left; a school broadcast horn on a pole; the stair hut's open steel door at the left edge with yellow light falling onto the snow; beyond the parapet the town's few lights, the dark 操场 and the far gate lamp; snow falling straight.
- **Light:** lit master = night exterior with the door's spill and snow glow. Dark: shader; ambient masks = door spill, town lights, snow. Nice `DRK_ROOF`.
- **Motion:** depth parallax; shader snow (windless).
- **Hotspots:** parapet → `C_ROOF_EDGE`; horn speaker → look. Entering at signal 3 releases the queued bursts.
- **Exits:** stair-hut door → `V_ST_DOWN@6F`, push-step with `DR_STEEL_DOOR`. **Turns:** none. **Variants:** none.

**Close-up:** `C_ROOF_EDGE` (straight down over the parapet to the entrance: the porch roof, the light's pool, the thermos on the step, and beside it one small clean rectangle in the snow; generated with `V_EXT_PORCH` and `V_ROOF` as references).

### 4.13 The outside step (title screen and ending 1; not navigable)

#### V_EXT_PORCH — from the 门斗 looking out (DESIGN M23)
- **Camera:** inside the porch, facing south through the open outer doors.
- **In frame:** the front steps under snow, the thermos on the top step, the caged porch bulb above, the entrance yard, the far gate lamp in falling snow.
- **Uses:** the title screen (night, with the snow shader) and ending 1.
- **Variants:** `VAR_EXT_DAWN` (ending 1: dawn blue, fresh snow, the thermos gone, a ring in the snow where it stood) · `VAR_EXT_MOTHER` (an edit of the dawn still: a far, blurred woman under the gate lamp holding a bundle). Footprints are engine decals from `TX_SNOWPRINT`, forming one at a time from the 门斗 toward the lamp.
- **Sound:** `OUT_WIND_RETURN`, `AMB_DAWN_OUT`, a soft `FS_SNOW_CRUNCH` per print, M01 and X10; behind the player the floors light up (`OS_TUBE_CLUNK_ON` ×6 rising, az 0, el 20→60).

---

## 5. Close-up and texture index

| ID | Location | Generated with reference | What | Reached from | E / N |
|---|---|---|---|---|---|
| `C_LOCKER` | 302 | `V_302_DOOR` | Inside the locker door: blank laminated sheet, tape strips | `I_LOCKER` | E |
| `C_BED6` | 302 | `V_302_RIGHT` | Bed 6's frosted slats, mat, suitcases | V_302_RIGHT, V_302_WINDOW (23:00) | E |
| `C_GLASS` | Hall | `V_HALL_DOORS` | Frosted inner glass at face height, chain | V_HALL_DOORS | E |
| `C_GLASS_PALMS` | Hall | `C_GLASS` (2K edit) | Two palms on the glass from outside (JS2) | JS2 | E |
| `C_BOOK` | Office | `V_OFF_DESK` | The open 点名册, blank columns, pen, tally counter | V_OFF_DESK | E |
| `C_CCTV` | Office | `V_OFF_DESK` | CRT bezel with a blank four-way split | V_OFF_DESK | E |
| `C_LOSTFOUND` | Laundry | `V_LAUNDRY` | The open cabinet, the coat in a 化肥袋, a blank tag | V_LAUNDRY | E |
| `C_BUNKTAG` | Basement | `V_B1_BUNKS` | A ladder rung's bare wood and a bunk tag | V_B1_BUNKS | E |
| `C_414_DESK6` | 414 | `VAR_414_RIGHT` | Desk 6's drawer, the frozen mug's base, prints | V_414_RIGHT | E |
| `C_TIN` | 414 | `C_414_DESK6` | The drawer out, the tin open, blank documents | `I_DRAWER_414` | E |
| `C_TEXTBOX` | 414 | `VAR_414_LEFT` | Textbooks with name-shaped holes cut from every cover | V_414_LEFT | E |
| `C_ROOF_EDGE` | Rooftop | `V_ROOF`, `V_EXT_PORCH` | Straight down to the step, the thermos, the clean rectangle | V_ROOF | E |
| `C_BED6_NET` | 302 | `C_BED6` | Bed 6 with the 1999 net, from the ladder | V_302_RIGHT (00:00+) | N |
| `C_DESK4` | 302 | `V_302_RIGHT` | 周宁's desk: thermos, 暖水袋, 错题本 | V_302_RIGHT | N |

Crop close-ups (0 credits): `C_BOARD` (of V_C_WEST), door card (V_C_DOOR), slipper row and door gap (V_302_DOOR), cup ledge (V_WR_TAPS), framed 守则, 历任校领导 and the slip (V_HALL_WINDOW), key board (V_OFF_BACK), bunk tags and the archive box (V_B1_BUNKS), calendar and countdown card (V_414_WINDOW), the 414 wall (V_414_LEFT).

Textures for the document reader and overlays: `TX_LAMINATE` (守则), `TX_LEDGER` (点名册 pages, duty log, recopied archive month), `TX_PAPER_OLD` (letters, the torn page, the note, the forged form, the December 1998 page), `TX_GRID` (作文本), `TX_CARDSTOCK` (学籍卡, envelope), `TX_CURTAIN` (the lying-in-bed frame), `TX_SNOWPRINT` (footprint decal). Nice: `TX_NEWSPRINT` (县报 clipping), `TX_REDNOTE` (red-notebook pages; Essential uses `TX_PAPER_OLD` with a red edge tint).

---

## 6. Story-state matrix (what changes, and with which asset)

| State / hour | Visual change | Asset (credits only where an edit exists) |
|---|---|---|
| 22:50 → 23:00 | Lights on → dark layer | lit masters; shader |
| 23:30 check | Beam through the pane, resting on bed 6 | engine light; `TX_CURTAIN` lying frame |
| 00:00 | Net on bed 6; 6th slippers; 6th cup; loop states | `VAR_302_WIN_NET`, `VAR_302_RIGHT_NET`, `VAR_302_DOOR_SLIP6`, `VAR_WR_TAPS_CUP6`; engine signs and board; `VAR_C_WEST_1999` |
| 00:00 mirror | The second shape | `VAR_WR_MIRROR_TWO` |
| 01:00 | Wind dead (loops stop); silhouette in the net (dark only); gates open; office empty, hook empty | loops held; `DRK_302_WIN_SIL`, `DRK_302_RIGHT_SIL`; `VAR_C_EAST_GATEOPEN`, `VAR_ST_GATE_OPEN`; `VAR_OFF_BACK_NOKEY`; `LT_ST_GATE_4F_PRINTS` |
| 02:00 | Handle turns; 1999 glimpse if opened; prints forming; JS2; key back | `S_HANDLE`; `VAR_C_WEST_1999`; engine reveal of `VAR_ST_DOWN_PRINTS`; `C_GLASS_PALMS`; base `V_OFF_BACK` |
| 03:00 | Prints complete; 王小雨 out; doors ajar; stall shut; roof open; 4F open; 414 | `VAR_C_EAST_PRINTS`, `VAR_ST_DOWN_PRINTS`, `VAR_302_RIGHT_PRINTS`, `VAR_302_LEFT_XY_OUT`, `VAR_WC_STALL_SHUT`, `VAR_ST_UP_6F_OPEN`, `VAR_ST_GATE_4F_OPEN`, 4F and 414 edits |
| 04:44 | Slippers point at the door; 4F straight; JS3 flash; late-route drawer | `VAR_302_DOOR_SLIPDOOR`; engine; `VAR_414_RIGHT_DRAWER` |
| Erasure ≥ 1 | Pink slippers gone; CCTV double; door card | `VAR_302_DOOR_NOPINK`; `FEED_C3_DOUBLE`; engine |
| `bed6_curtain_pulled` | Net collapsed | `VAR_302_WIN_NETDOWN`, `VAR_302_RIGHT_NETDOWN` |
| `toilet_fake = followed` | 周宁's curtain closed | `VAR_302_RIGHT_BED4SHUT` |
| Ending 1 | Keys on the ledge; chain off; doors open; dawn step; mother; coda | `VAR_HALL_WINDOW_KEYS`, `VAR_HALL_DOORS_DAWN`, `SC_FRONTDOOR`, `VAR_HALL_DOORS_OPEN`, `VAR_EXT_DAWN`, `VAR_EXT_MOTHER`, `VAR_302_RIGHT_DAWN` |
| Ending 2a / 2b | Bed 4 bare (2b: bed 6 made up); CCTV morning | `VAR_302_RIGHT_END2A`, `VAR_302_RIGHT_END2B`, `FEED_C3_MORNING` |
| Ending 3 / loops | Lights snap on; net hung from 22:50; frost handprint | lit masters; `VAR_302_*_NET`; shader |

---

## 7. Clip reuse

Every generated transition and the graph edges it serves, as built. Push-steps and walks (302↔balcony once the net is up, 水房↔厕所, hall↔laundry, 6F↔rooftop, the office exit, 4F and 414) and procedural turns cost nothing. 3F footage is never reused on 4F or in 414.

| Clip | Start → end still | Edges served | Derived copies |
|---|---|---|---|
| `T_DOOR_IN` | `V_C_DOOR` → `V_302_WINDOW` | 302 entry | `T_DOOR_IN_N` (fades to black: arrival at bed 6's net states) |
| `T_DOOR_OUT` | `V_302_DOOR` → `V_C_EAST` | leave 302 | `T_DOOR_OUT_N` (fades to black: arrival at the open floor gate from 01:00) |
| `T_C_WALK_W` | `V_C_WEST` → `V_WR_TAPS` | to the 水房; every 3F loop lap | `T_C_WALK_W_LAP` (first 1.6 s, fade to black) |
| `T_C_WALK_E` | `V_WR_OUT` → `V_C_DOOR` | 水房 back to 302's door | retimed 3 s by the normal build |
| `T_C_TO_ST` | `V_C_EAST` → `V_ST_DOWN` | 3F → stairs | — |
| `T_ST_TO_C` | `V_ST_GATE` → `V_C_WEST` | stairs → 3F | — |
| `T_ST_DOWN` | `V_ST_DOWN` → `V_ST_DOWN` | 6→5, 5→4, 4→3, 3→2, 2→1 (hall) | `T_ST_DOWN_FAST` (2.2 s, compressed descents); `T_ST_DOWN_1F` / `T_ST_DOWN_FAST_1F` (fade to black onto the 1F landing) |
| `T_ST_UP` | `V_ST_UP` → `V_ST_UP` | 1→2, 2→3, 3→4, 4→5, 5→6 | `T_ST_UP_FAST` (2.2 s); `T_ST_UP_G` (fades in from black: B1→1) |
| `T_HALL_OFFICE` | `V_HALL_WINDOW` → `V_OFF_BACK` | into the office (out is a walk) | — |
| Nice `T_GATE_4F` | `VAR_ST_GATE_4F` → `VAR_4F_WEST` | unlocking the 4F gate (once open, a walk) | — |
| Nice `T_BAL_DOOR` | `V_302_WINDOW` → `V_BAL` | 302 → balcony before the net is up | — |
| Nice `T_B1_DESCENT` | `VAR_ST_DOWN_1F` → `V_B1_BUNKS` | 1F → basement | — |
| `S_TURN` (story) | `VAR_C_WEST_1999` → `V_C_EAST` | the JS1 turn on 3F | — |

Floors 2, 5 and 6 never need a still of their own: they are the same landing stills with an engine floor number, and their corridors are only glimpsed through chained gates.

---

## 8. DESIGN.md code cross-reference

| DESIGN code | Here |
|---|---|
| M01 / M02 / M03 / M04 | `V_302_DOOR` / `V_302_LEFT` / `V_302_RIGHT` / `V_302_WINDOW` |
| M05 | `V_BAL` |
| M06 / M07 / M08 | `V_C_EAST` / `V_C_WEST` / `V_C_DOOR` (plus new `V_WR_OUT`) |
| M09 / M10 / M11 | `V_WR_TAPS` / `V_WR_MIRROR` / `V_WC_STALLS` |
| M12 | `V_LAUNDRY` |
| M13 / M14 | `V_ST_UP` / `V_ST_DOWN` (plus new `V_ST_GATE`) |
| M15 / M16 | `V_HALL_DOORS` / `V_HALL_WINDOW` |
| M17 | `V_OFF_DESK` (plus new `V_OFF_BACK`) |
| M18 / M19 | `V_B1_STAIRS` (now an edit, `VAR_B1_STAIRS`) / `V_B1_BUNKS` |
| M20 | `V_414_*` (four edits of 302's views) |
| M21 / M22 | `V_ROOF` / `C_ROOF_EDGE` |
| M23 | `V_EXT_PORCH` |
| M24 / M25 | `FEED_HALL` / `FEED_C3` |
| T01 / T02 / T03 / T04 | `T_DOOR_IN` / `T_DOOR_OUT` / `T_C_WALK_W` / `T_C_WALK_E` |
| T05 / T06 | `T_ST_UP` / `T_ST_DOWN` |
| T07 | `T_ST_TO_C` (and its partner `T_C_TO_ST`). DESIGN §6.1's "414 → stairwell (T07 reversed)" becomes two walks (414 → `V_4F_EAST` → the gate), then `T_ST_DOWN_FAST` floor by floor and `T_HALL_OFFICE`: well under a minute against 12.3 real minutes. |
| T08 | `T_HALL_OFFICE` |
| T09 / T10 | Nice `T_GATE_4F` (unlocking; a walk once open) / a walk to the roof (`T_ROOF_DOOR` was never made) |
| S01 / S04 / S06 | `S_TURN` / `S_HANDLE` / `S_CCTV_1999` |
| L01 / L02 / L03 | `L_302_TREE_SLOW` (a 1.5× slower retime of `L_302_TREE`) / `L_BAL_CLOTHES` / `L_BED6_NET_PP` |
| I01 / I02 | `I_LOCKER` / `I_DRAWER_414` |
| X01 (the ending clip) | `SC_FRONTDOOR` |
