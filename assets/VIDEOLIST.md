# VIDEOLIST: 《应到六人》 video clips

The production brief for every clip in ASSET_PLAN §4 and WORLD §7: ambient loops, transitions, interactions, story clips, CCTV clips, and the derived clips built from them at no cost. Stills are in `assets/SHOTLIST.md` (start and end frames, regions, composites).

- **Sources (binding):** `docs/ASSET_CONVENTIONS.md` (paths, manifests, region rules, transitions), `docs/WORLD.md` (§3 graph, §4 views, §7 clip reuse), `docs/ASSET_PLAN.md` §4 (inventory, E/N, models, credits), `docs/DECISIONS.md` §2–3 (prices, free techniques).
- **Status:** nothing generated yet. A clip can only be generated once its start and end stills are accepted.

## 0. How to generate

**Models (slugs from `video_models_list`)**

| Name used here | `slug` | Settings | Price |
|---|---|---|---|
| Seedance 2.5 1080p | `bytedance-seedance-pro-2.5` | `resolution: "1080p"`, `duration: 4` (5 for `SC_FRONTDOOR`), `aspectRatio: "4:3"`, `withSoundEffects: false` | 4 s = 3,160; 5 s = 3,950 |
| Seedance 2.5 720p | `bytedance-seedance-pro-2.5` | `resolution: "720p"`, `duration: 4`, `aspectRatio` = the region's aspect, `withSoundEffects: false` | 4 s = 1,760 |
| Seedance 2.0 Mini 720p | `bytedance-seedance-mini-2.0` | `resolution: "720p"`, `duration: 4`, region aspect, `withSoundEffects: false` | 4 s = 560 |
| MiniMax H3 Max 768p | `minimax-video-3_0-max` | `resolution: "768p"`, `duration: 5` (minimum), `aspectRatio: "4:3"`; sound effects are forced on by the model and cannot be disabled, so the audio is discarded at build | 5 s = 400 |

- **Keyframes:** `keyframes: { start: {type: "image", url: <creation id>}, end: {type: "image", url: <creation id>} }`. Keyframes cannot be combined with `references[]` on these models, so everything the clip needs to know is in the prompt.
- **Frames that are composites or crops** (a master with a patch applied, or a region crop) are built locally from the 4K raws, saved as JPEG q92 (Seedance accepts at most 6000 px a side and about 30 MB) under `assets/src/work/`, and uploaded with `creations_upload_image`. A full-frame still that is already a creation can be used by its identifier; if its PNG is too large for the model, upload a JPEG copy instead.
- **Draft pass:** every Seedance 2.5 clip is first drafted once on MiniMax H3 Max 768p, 5 s, with the same keyframes and prompt (400). Check motion and frame matching on the draft; then generate the final. Mini and MiniMax finals are not drafted (ASSET_PLAN §1).
- **Budget and slots:** price each batch with `simulate_cost` first. Keep at most 8 video generations in flight (slots are shared with another agent).

**Review (reject and re-roll; at most 3 attempts per clip, then accept the best and note the flaw)**
- `video_view_frames`: the first frame matches the start still and the last frame matches the end still (framing, light, colour); nothing morphs, melts or pops; walls, doors and signs keep their shape; one continuous camera path.
- No people, hands or bodies (only the CCTV clips and the Nice silhouette clips may show the figures their prompt allows; faces never); no text or Latin letters; no gore.
- The look stays a real 2019 smartphone (or analog CCTV) picture: grain, harsh flat light, no cinematic grade.
- Accepted: `creations_register_download`, then `curl` to `assets/src/assets/video/<id>.mp4`; check it plays and has the expected length. Merge an entry into `assets/manifest/video.json` (read, merge, write back; never drop others' entries) with `file`, `creation`, `webUrl`, `model`, `credits`, `prompt`, `refs` (start and end frame ids), `region`, `durationSec` (game duration), `notes`.
- `npm run assets:build` retimes each clip to its game duration, crops region clips, fixes loop seams, builds derived clips, and writes `docs/reports/frame-match.md` (stills: ok ≥ 0.90 SSIM; loop seams: ok ≥ 0.97). A "POOR" match means re-roll or colour-match.

**Region clips.** The start (and end) frame is a crop of the 4K still at the region rect. The crop's pixel aspect, `((x1-x0)*4)/((y1-y0)*3)`, must be one the model supports (16:9, 4:3, 1:1, 3:4, 9:16; Seedance also takes 21:9). Generate at that aspect, then record the exact region in `video.json` and give it to content (`clips.json` `region` and the view's `loop.region`). WORLD's planned regions that are not an exact supported aspect are snapped below; confirm every region on the accepted master.

## 1. Shared motion blocks

Every motion prompt in §6 is assembled from one of these blocks plus the clip's own beats. They are written out in full in §6.

**MOTION-WALK (transitions and interactions)**
```
First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

**MOTION-LOCKED (loops and region story beats)**
```
Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

**MOTION-CCTV (security-camera clips)**
```
Fixed security camera: no camera movement at all. Analog low-resolution footage exactly like the frame: video noise, faint scan lines, washed-out near-monochrome, smeared detail; no timestamp, no channel name, no text. The video starts and ends exactly on the given frame.
```

## 2. Derivations and grades (derived clips, 0 credits)

| Operation | Definition |
|---|---|
| reverse | `derive.reverseOf`: frames in reverse order. |
| ping-pong | `derive.pingpongOf`: forward then reversed (double length), for loops that must breathe without a seam. |
| retime | `derive.retimeOf` (+ `speed`): played faster or slower to a new game duration. |
| G-DARK | Graded dark reuse for 4F, 414 and B1: brightness −0.35, contrast ×1.15, saturation 0.5, about 800 K cooler, a radial flashlight vignette (full level in a centred ellipse 60 % × 50 % of the frame, 15 % at the corners), +2 % grain. ffmpeg sketch: `eq=brightness=-0.35:contrast=1.15:saturation=0.5,colortemperature=temperature=5500,vignette=angle=PI/3.2,noise=alls=6:allf=t`. |
| HANDOFF-OUT | Darkness handoff into an unlit place: the last 0.6 s fades linearly to black (`fade=t=out:st=<D−0.6>:d=0.6`); the destination still fades up under the flashlight. |
| HANDOFF-IN | Graded start out of an unlit place: the first 0.6 s rises from black, and G-DARK eases out to no grade by 60 % of the clip. |
| TRIM-LAP | Keep 0–1.6 s of the retimed clip; the engine holds black for 0.8 s after it (the loop-lap blackout, WORLD §4.3). |
| SUB-REGION | Use a smaller rect inside a region clip, played once (the one-shirt beat). |

**Build gap (for the engine/tools agent):** the content schema's `derive` supports only `reverseOf`, `pingpongOf`, `retimeOf` and `speed`. G-DARK, HANDOFF-OUT/IN, TRIM-LAP and SUB-REGION need new build operations (for example `derive.grade`, `derive.fade`, `derive.trim`, a derived `region`) in `assets:build`, or the engine must apply them at playback. Until then the engine can play the source clip with a playback grade. This list does not edit `src/` or `scripts/`.

---

## 3. Clip tables

Start / end frames are SHOTLIST IDs; "A + B" = the composite of still A with patch B applied. Game durations follow ASSET_CONVENTIONS (transitions 1.8–3 s).

### 3.1 Ambient loops (ASSET_PLAN §4.1)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| L_302_TREE | assets/video/l_302_tree.mp4 | E | Seedance 2.5 720p | crop of V_302_WINDOW | same crop | 4 s | 4 s (played as L_302_TREE_PP, 8 s) | region: TBD after masters, aspect 4:3; the window with the bare tree (WORLD [0.30, 0.12, 0.72, 0.55] is 1.30:1, snap to [0.30, 0.12, 0.72, 0.54]) | 1,760 |
| L_BAL_CLOTHES | assets/video/l_bal_clothes.mp4 | E | Seedance 2.5 720p | crop of V_BAL | same crop | 4 s | 4 s loop | region: TBD after masters, aspect 4:3; the two lines of laundry (WORLD [0.00, 0.00, 0.70, 0.65] is 1.44:1, snap to [0.00, 0.00, 0.70, 0.70]) | 1,760 |
| L_BED6_NET | assets/video/l_bed6_net.mp4 | E | Seedance 2.5 720p | crop of V_302_RIGHT + VAR_302_RIGHT_NET | same crop | 4 s | 4 s (played as L_BED6_NET_PP, 8 s) | region: TBD after masters, aspect 3:4; bed 6's net (WORLD [0.02, 0.05, 0.34, 0.62] is 0.75:1) | 1,760 |
| L_302_CURTAINS | assets/video/l_302_curtains.mp4 | N | Seedance 2.5 720p | crop of V_302_LEFT | same crop | 4 s | 4 s loop | region: TBD after masters, aspect 16:9; the three closed curtains across the top (planned [0.00, 0.00, 1.00, 0.75]) | 1,760 |
| L_WR_DRIP | assets/video/l_wr_drip.mp4 | N | Seedance 2.0 Mini 720p | crop of V_WR_TAPS | same crop | 4 s | 4 s loop | region: TBD after masters, aspect 1:1; one tap and the trough below it | 560 |
| L_WR_TAPRUN | assets/video/l_wr_taprun.mp4 | N | Seedance 2.0 Mini 720p | crop of V_WR_TAPS | same crop | 4 s | 4 s loop | region: TBD after masters, aspect 1:1; the same tap as L_WR_DRIP | 560 |

### 3.2 Transitions (ASSET_PLAN §4.2, WORLD §7)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| T_DOOR_IN | assets/video/t_door_in.mp4 | E | Seedance 2.5 1080p | V_C_DOOR | V_302_WINDOW | 4 s | 2.6 s | full frame | 3,160 |
| T_DOOR_OUT | assets/video/t_door_out.mp4 | E | Seedance 2.5 1080p | V_302_DOOR | V_C_EAST | 4 s | 2.6 s | full frame | 3,160 |
| T_C_WALK_W | assets/video/t_c_walk_w.mp4 | E | Seedance 2.5 1080p | V_C_WEST | V_WR_TAPS | 4 s | 2.8 s | full frame | 3,160 |
| T_C_WALK_E | assets/video/t_c_walk_e.mp4 | E | Seedance 2.5 1080p | V_WR_OUT | V_C_DOOR | 4 s | 3.0 s | full frame | 3,160 |
| T_C_TO_ST | assets/video/t_c_to_st.mp4 | E | Seedance 2.5 1080p | V_C_EAST + VAR_C_EAST_GATEOPEN | V_ST_DOWN | 4 s | 2.6 s | full frame | 3,160 |
| T_ST_TO_C | assets/video/t_st_to_c.mp4 | E | Seedance 2.5 1080p | V_ST_GATE + VAR_ST_GATE_OPEN | V_C_WEST | 4 s | 2.4 s | full frame | 3,160 |
| T_ST_DOWN | assets/video/t_st_down.mp4 | E | Seedance 2.5 1080p | V_ST_DOWN | V_ST_DOWN | 4 s | 2.8 s | full frame | 3,160 |
| T_ST_UP | assets/video/t_st_up.mp4 | E | Seedance 2.5 1080p | V_ST_UP | V_ST_UP | 4 s | 2.8 s | full frame | 3,160 |
| T_HALL_OFFICE | assets/video/t_hall_office.mp4 | E | Seedance 2.5 1080p | V_HALL_WINDOW | V_OFF_BACK | 4 s | 2.2 s | full frame | 3,160 |
| T_GATE_4F | assets/video/t_gate_4f.mp4 | N | Seedance 2.5 1080p | VAR_ST_GATE_4F | VAR_4F_WEST | 4 s | 2.6 s | full frame | 3,160 |
| T_ROOF_DOOR | assets/video/t_roof_door.mp4 | N | Seedance 2.5 1080p | VAR_ST_UP_6F + VAR_ST_UP_6F_OPEN | V_ROOF | 4 s | 2.6 s | full frame | 3,160 |
| T_BAL_DOOR | assets/video/t_bal_door.mp4 | N | Seedance 2.5 1080p | V_302_WINDOW | V_BAL | 4 s | 2.4 s | full frame | 3,160 |
| T_B1_DESCENT | assets/video/t_b1_descent.mp4 | N | Seedance 2.5 1080p | VAR_ST_DOWN_1F | V_B1_BUNKS | 4 s | 2.8 s | full frame | 3,160 |

### 3.3 Interaction clips (ASSET_PLAN §4.3)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| I_LOCKER | assets/video/i_locker.mp4 | E | Seedance 2.5 1080p | V_302_DOOR | C_LOCKER | 4 s | 2.0 s | full frame | 3,160 |
| I_DRAWER_414 | assets/video/i_drawer_414.mp4 | E | Seedance 2.5 1080p | C_414_DESK6 | C_TIN | 4 s | 2.4 s | full frame | 3,160 |
| I_NET_PULL | assets/video/i_net_pull.mp4 | N | Seedance 2.5 1080p | V_302_RIGHT + VAR_302_RIGHT_NET | V_302_RIGHT + VAR_302_RIGHT_NETDOWN | 4 s | 2.0 s | full frame | 3,160 |
| I_CURTAIN_PULL | assets/video/i_curtain_pull.mp4 | N | Seedance 2.5 1080p | V_302_LEFT | V_302_LEFT + VAR_302_LEFT_PULLED | 4 s | 2.0 s | full frame | 3,160 |

### 3.4 Story clips (ASSET_PLAN §4.4, without the CCTV clips)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| S_TURN | assets/video/s_turn.mp4 | E | Seedance 2.5 1080p | VAR_C_WEST_1999 | V_C_EAST | 4 s | 2.0 s | full frame | 3,160 |
| S_HANDLE | assets/video/s_handle.mp4 | E | Seedance 2.5 720p | crop of V_302_DOOR | same crop | 4 s | 4.0 s | region: TBD after masters, aspect 1:1; the door's lever handle (WORLD [0.46, 0.50, 0.56, 0.62] is 1.11:1, snap to [0.455, 0.49, 0.56, 0.63]) | 1,760 |
| SC_FRONTDOOR | assets/video/sc_frontdoor.mp4 | E | Seedance 2.5 1080p | VAR_HALL_DOORS_DAWN | VAR_HALL_DOORS_OPEN | 5 s | 5.0 s | full frame | 3,950 |
| S_TURN_4F | assets/video/s_turn_4f.mp4 | N | Seedance 2.5 1080p | VAR_4F_WEST + VAR_4F_WEST_TORN | VAR_4F_EAST + VAR_4F_EAST_AJAR | 4 s | 2.0 s | full frame | 3,160 |
| S_JS2_PALMS | assets/video/s_js2_palms.mp4 | N | Seedance 2.5 1080p | C_GLASS | C_GLASS_PALMS | 4 s | 4.0 s (slam at 2.4 s) | full frame | 3,160 |
| S_FIGURE_FAR | assets/video/s_figure_far.mp4 | N | Seedance 2.5 720p | crop of V_C_WEST | same crop | 4 s | 4.0 s | region: TBD after masters, aspect 1:1; the far end of the corridor (planned [0.42, 0.28, 0.58, 0.49]) | 1,760 |
| S_NET_SIL | assets/video/s_net_sil.mp4 | N | Seedance 2.5 720p | crop of V_302_RIGHT + DRK_302_RIGHT_SIL (dark layer) | same crop | 4 s | 4.0 s | region: TBD after masters, aspect 3:4; the net, as L_BED6_NET | 1,760 |
| S_WR_SHAPE | assets/video/s_wr_shape.mp4 | N | Seedance 2.5 720p | crop of V_WR_MIRROR + VAR_WR_MIRROR_TWO | same crop | 4 s | 4.0 s | region: TBD after masters, aspect 1:1; the mirror crack (planned [0.56, 0.12, 0.935, 0.62]) | 1,760 |
| S_BASIN | assets/video/s_basin.mp4 | N | Seedance 2.5 720p | crop of VAR_414_LEFT | crop of VAR_414_LEFT + VAR_414_LEFT_BASINDOWN | 4 s | 3.0 s | region: TBD after masters, aspect 9:16; bunk edge down to the floor (planned [0.55, 0.10, 0.92, 0.98]) | 1,760 |

### 3.5 CCTV clips (ASSET_PLAN §4.4, DESIGN §11)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| S_CCTV_1999 | assets/video/s_cctv_1999.mp4 | E | MiniMax H3 Max 768p | FEED_HALL_1999 | FEED_HALL_1999 | 5 s | 5.0 s | full feed (shown inside C_CCTV ch1) | 400 |
| S_CCTV_DOUBLE | assets/video/s_cctv_double.mp4 | E | MiniMax H3 Max 768p | FEED_C3 | FEED_C3 | 5 s | 5.0 s, repeats | full feed (ch2) | 400 |
| S_CCTV_END2 | assets/video/s_cctv_end2.mp4 | N | MiniMax H3 Max 768p | FEED_C3_MORNING | FEED_C3_MORNING | 5 s | 5.0 s, repeats | full feed (ch2) | 400 |

### 3.6 Derived clips (0 credits, never generated; built by `assets:build`)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| L_302_TREE_PP | assets/video/l_302_tree_pp.mp4 | E | derived: ping-pong of L_302_TREE | crop of V_302_WINDOW | same | — | 8.0 s loop | as L_302_TREE | 0 |
| L_BED6_NET_PP | assets/video/l_bed6_net_pp.mp4 | E | derived: ping-pong of L_BED6_NET | crop of V_302_RIGHT + VAR_302_RIGHT_NET | same | — | 8.0 s loop | as L_BED6_NET | 0 |
| S_BAL_ONESHIRT | assets/video/s_bal_oneshirt.mp4 | E | derived: SUB-REGION of L_BAL_CLOTHES (one shirt), retimed to 5 s (speed 0.8), played once | V_BAL | V_BAL | — | 5.0 s | region: TBD inside L_BAL_CLOTHES's region (one school tracksuit jacket) | 0 |
| I_LOCKER_R | assets/video/i_locker_r.mp4 | E | derived: reverse of I_LOCKER | C_LOCKER | V_302_DOOR | — | 1.8 s | full frame | 0 |
| T_HALL_OFFICE_R | assets/video/t_hall_office_r.mp4 | E | derived: reverse of T_HALL_OFFICE | V_OFF_BACK | V_HALL_WINDOW | — | 2.2 s | full frame | 0 |
| T_ST_DOWN_FAST | assets/video/t_st_down_fast.mp4 | E | derived: retime of T_ST_DOWN | V_ST_DOWN | V_ST_DOWN | — | 2.2 s per floor | full frame | 0 |
| T_ST_UP_FAST | assets/video/t_st_up_fast.mp4 | E | derived: retime of T_ST_UP | V_ST_UP | V_ST_UP | — | 2.2 s per floor | full frame | 0 |
| T_C_WALK_W_LAP | assets/video/t_c_walk_w_lap.mp4 | E | derived: TRIM-LAP of T_C_WALK_W (3F loop laps) | V_C_WEST | black (engine) | — | 1.6 s | full frame | 0 |
| T_C_WALK_W_4F | assets/video/t_c_walk_w_4f.mp4 | E | derived: G-DARK + TRIM-LAP of T_C_WALK_W (4F loop laps) | VAR_4F_WEST | black (engine) | — | 1.6 s | full frame | 0 |
| T_DOOR_IN_G | assets/video/t_door_in_g.mp4 | E | derived: G-DARK + HANDOFF-OUT of T_DOOR_IN (414 entry) | VAR_4F_DOOR | VAR_414_WINDOW | — | 2.6 s | full frame | 0 |
| T_DOOR_OUT_G | assets/video/t_door_out_g.mp4 | E | derived: G-DARK + HANDOFF-OUT of T_DOOR_OUT (leave 414; JS3 on arrival) | VAR_414_DOOR | VAR_4F_EAST | — | 2.6 s | full frame | 0 |
| T_C_TO_ST_G | assets/video/t_c_to_st_g.mp4 | E | derived: G-DARK of T_C_TO_ST (4F to the stairs) | VAR_4F_EAST | V_ST_DOWN (4F, dark layer) | — | 2.6 s | full frame | 0 |
| T_C_TO_ST_G_FAST | assets/video/t_c_to_st_g_fast.mp4 | E | derived: retime of T_C_TO_ST_G (04:44 late route) | VAR_4F_EAST | V_ST_DOWN (4F) | — | 1.5 s | full frame | 0 |
| T_ST_TO_C_G | assets/video/t_st_to_c_g.mp4 | E | derived: G-DARK + HANDOFF-OUT of T_ST_TO_C (stairs to 4F) | VAR_ST_GATE_4F + VAR_ST_GATE_4F_OPEN | VAR_4F_WEST | — | 2.4 s | full frame | 0 |
| T_ST_DOWN_G | assets/video/t_st_down_g.mp4 | E | derived: G-DARK ramped in over the second half + HANDOFF-OUT, of T_ST_DOWN (1F to B1) | VAR_ST_DOWN_1F | V_B1_BUNKS | — | 2.8 s | full frame | 0 |
| T_ST_UP_G | assets/video/t_st_up_g.mp4 | E | derived: HANDOFF-IN of T_ST_UP (B1 to 1F) | VAR_B1_STAIRS | V_ST_UP (1F) | — | 2.8 s | full frame | 0 |
| S_TURN_G | assets/video/s_turn_g.mp4 | E | derived: G-DARK of S_TURN (the 4F turn) | VAR_4F_WEST + VAR_4F_WEST_TORN | VAR_4F_EAST + VAR_4F_EAST_AJAR | — | 2.0 s | full frame | 0 |

`T_C_WALK_E` is retimed to 3 s by the normal build retime (its game duration); it needs no derived ID. Engine-only effects that are not clips: the JS1 flare, the JS3 tube flashes on `V_4F_EAST`, the frozen first frame of `L_302_TREE` from 01:00, procedural turns, push-steps, door shakes, snow, steam and breath.

---

## 4. Totals

| Section | Essential clips | Nice clips | Essential credits | Nice credits |
|---|---|---|---|---|
| §3.1 Ambient loops | 3 | 3 | 5,280 | 2,880 |
| §3.2 Transitions | 9 | 4 | 28,440 | 12,640 |
| §3.3 Interactions | 2 | 2 | 6,320 | 6,320 |
| §3.4 Story clips | 3 | 6 | 8,870 | 13,360 |
| §3.5 CCTV clips | 2 | 1 | 800 | 400 |
| **Generated finals** | **19** | **16** | **49,710** | **35,600** |
| §3.6 Derived clips | 17 | 0 | 0 | 0 |
| Draft pass (MiniMax H3 Max, 400 per Seedance 2.5 clip) | 17 drafts | 13 drafts | 6,800 | 5,200 |
| Retake contingency (20 % of video finals) | | | 9,942 | 7,120 |
| **Video total** | | | **66,452** | **47,920** |

These agree with ASSET_PLAN §4 and §6: loops 5,280 / 2,880; transitions 28,440 / 12,640; interactions 6,320 / 6,320; story + CCTV 9,670 / 13,760 (ASSET_PLAN counts the CCTV clips as story clips); drafts 6,800 / 5,200. With SHOTLIST's images (11,928 / 1,062 with contingency) the visual total is 78,380 Essential and 48,982 Nice; adding ASSET_PLAN's audio (6,759 / 3,750) gives its grand totals of 85,139 and 52,732.

---

## 5. Deviations and notes

1. **Ping-pong IDs.** WORLD marks `L_302_TREE` and `L_BED6_NET` as ping-pong. The generated 4-s clips keep those IDs; the ping-pong game loops are the derived `L_302_TREE_PP` and `L_BED6_NET_PP`, which the views' `loop.clip` should reference.
2. **Derived clips added.** WORLD §3/§7 name the graded, reversed and retimed uses but give them no IDs. The 16 derived IDs besides `S_BAL_ONESHIRT` are proposed here; the asset check will list them as unknown until content uses them.
3. **Composite start frames.** `T_C_TO_ST` and `T_ST_TO_C` can only play once the gate is open (01:00+), so their start frames are the masters with the gate-open patches applied; ASSET_PLAN names the bare masters. Likewise `L_BED6_NET` starts on the net composite, and the Nice clips start on their patch composites.
4. **Region snaps.** WORLD's regions for `L_302_TREE` (1.30:1), `L_BAL_CLOTHES` (1.44:1) and `S_HANDLE` (1.11:1) are not supported aspects; the snapped rects above are proposals. `L_BED6_NET` is already 3:4.
5. **Long walks.** `T_C_WALK_W` and `T_C_WALK_E` cover about 45 m in a 4-s generation (2.8–3 s in game). The prompts ask for a steady, time-compressed walk without speed ramps; the MiniMax draft decides whether this reads well before the 3,160-credit final. If not, generate 6 s (+1,580, needs approval) or let the engine crossfade the last third.
6. **`S_CCTV_1999` timing.** DESIGN has the 宿管 stand at the door for about 3 s; in a 5-s clip she walks in, stands about 1.4 s, and walks back. A longer MiniMax clip (up to 15 s) costs more; price it with `simulate_cost` if the 5-s version feels rushed.
7. **MiniMax audio.** MiniMax H3 Max always generates sound; the build strips audio from every clip, and all sound is CC0/generated foley from AUDIOLIST.
8. **People in clips.** Only `S_CCTV_1999` (a young 宿管 from behind, face lost in blur, and a small indistinct hand), `S_CCTV_DOUBLE` and `S_CCTV_END2` (the red-scarf girl and passing girls, low detail), and the Nice `S_FIGURE_FAR`, `S_NET_SIL`, `S_WR_SHAPE` and `S_JS2_PALMS` (silhouette, frost shape and palms) may show a figure, all as DESIGN §2.4 and §11 allow. Every other clip has no person, hand or shadow.
9. **Counts and credits** are unchanged from ASSET_PLAN.

---

## 6. Motion prompts

One section per generated clip (35). Derived clips have no prompt. Each prompt names the start and end frames, then the beats with approximate times within the generated length, then the shared block.

