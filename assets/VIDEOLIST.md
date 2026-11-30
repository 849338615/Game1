# VIDEOLIST: 《应到六人》 video clips

The production brief for every clip in ASSET_PLAN §4 and WORLD §7: ambient loops, transitions, interactions, story clips, CCTV clips, and the derived clips built from them at no cost. Stills are in `assets/SHOTLIST.md` (start and end frames, regions, composites).

- **Sources (binding):** `docs/ASSET_CONVENTIONS.md` (paths, manifests, region rules, transitions), `docs/WORLD.md` (§3 graph, §4 views, §7 clip reuse), `docs/ASSET_PLAN.md` §4 (inventory, E/N, models, credits), `docs/DECISIONS.md` §2–3 (prices, free techniques).
- **Status (polish round 3):** generation is finished and the asset budget is closed. 30 generated clips and 14 derived clips are in the game (`assets:check`: 44 / 44 real). Seven planned clips were never made and have content fallbacks (§3.7). Later fixes are build-time only: derived clips, loop seam blends and brightness matching, and frame-by-frame clean-ups of `T_DOOR_OUT`, `I_LOCKER` and `S_WR_SHAPE` (docs/ASSET_CONVENTIONS.md, "Build-time processing"). *Original status:* nothing generated yet; a clip can only be generated once its start and end stills are accepted.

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
| reverse | `derive.reverseOf`: frames in reverse order. *The game uses none: a reversed walk reads as walking backwards (POLISH_TODO 1).* |
| ping-pong | `derive.pingpongOf`: forward then reversed (double length), for loops that must breathe without a seam. *Only `L_BED6_NET_PP`: anything else visibly rewinds.* |
| retime | `derive.retimeOf`: played faster or slower to the clip's game duration (`speed` is ignored). Slow-downs over 10 % are frame-blended, and a retimed or trimmed loop gets the 8-frame seam blend. |
| G-DARK | Graded dark reuse for 4F, 414 and B1: brightness −0.35, contrast ×1.15, saturation 0.5, about 800 K cooler, a radial flashlight vignette (full level in a centred ellipse 60 % × 50 % of the frame, 15 % at the corners), +2 % grain. ffmpeg sketch: `eq=brightness=-0.35:contrast=1.15:saturation=0.5,colortemperature=temperature=5500,vignette=angle=PI/3.2,noise=alls=6:allf=t`. |
| HANDOFF-OUT | Darkness handoff into an unlit place: the last 0.6 s fades linearly to black (`fade=t=out:st=<D−0.6>:d=0.6`); the destination still fades up under the flashlight. |
| HANDOFF-IN | Graded start out of an unlit place: the first 0.6 s rises from black, and G-DARK eases out to no grade by 60 % of the clip. |
| TRIM-LAP | Keep 0–1.6 s of the retimed clip; the engine holds black for 0.8 s after it (the loop-lap blackout, WORLD §4.3). |
| SUB-REGION | Use a smaller rect inside a region clip, played once (the one-shirt beat). |

**As built:** `derive` gained `gradeOf` (an identity op for graded copies), `grade` (`exposure`, `saturation`, `tint`, `fadeIn`, `fadeOut`) and `trim` (CONTENT_GUIDE §12.1), which cover HANDOFF-OUT / HANDOFF-IN and TRIM-LAP. G-DARK reuses are gone (3F footage under the torch read as 3F, so 4F, 414 and the 4F gate use walks), and SUB-REGION was never built (a derived clip cannot change its region). Every built loop's frame 0 is also brightness-matched to its still.

---

## 3. Clip tables

Start / end frames are SHOTLIST IDs; "A + B" = the composite of still A with patch B applied. Game durations follow ASSET_CONVENTIONS (transitions 1.8–3 s).

### 3.1 Ambient loops (ASSET_PLAN §4.1)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| L_302_TREE | assets/video/l_302_tree.mp4 | E | Seedance 2.5 720p | crop of V_302_WINDOW | same crop | 4 s | 4 s (played as L_302_TREE_SLOW, 6 s) | region [0.3725, 0.2651, 0.6075, 0.6847], 3:4 (1128x1504 px of the 4K raw, measured on the accepted still); the window panes with the tree (WORLD rect missed the lower panes) | 1,760 |
| L_BAL_CLOTHES | assets/video/l_bal_clothes.mp4 | E | Seedance 2.5 720p | crop of V_BAL | same crop | 4 s | 4 s loop | region [0.0, 0.0, 1.0, 0.7533], 16:9 (4800x2700 px of the 4K raw, measured on the accepted still); full width so only the bottom edge needs a feather | 1,760 |
| L_BED6_NET | assets/video/l_bed6_net.mp4 | E | Seedance 2.5 720p | crop of V_302_RIGHT + VAR_302_RIGHT_NET | same crop | 4 s | 4 s (played as L_BED6_NET_PP, 8 s) | region [0.06, 0.06, 0.54, 0.5421], 4:3 (2304x1728 px of the 4K raw, measured on the accepted still); bed 6's net (the net is wider than tall on the master) | 1,760 |
| L_302_CURTAINS | assets/video/l_302_curtains.mp4 | N | Seedance 2.5 720p | crop of V_302_LEFT | same crop | 4 s | 4 s loop | region [0.0, 0.0, 1.0, 0.5739], 21:9 (4800x2057 px of the 4K raw, measured on the accepted still); stops above the desk-2 snack bags | 1,760 |
| L_WR_DRIP | assets/video/l_wr_drip.mp4 | N | Seedance 2.0 Mini 720p | crop of V_WR_TAPS | same crop | 4 s | 4 s loop | region [0.205, 0.5499, 0.435, 0.858], 1:1 (1104x1104 px of the 4K raw, measured on the accepted still); the verdigris tap (second from the camera) and the trough floor | 560 |
| L_WR_TAPRUN | assets/video/l_wr_taprun.mp4 | N | Seedance 2.0 Mini 720p | crop of V_WR_TAPS | none: start keyframe only (§5 note 10) | 4 s | 4 s loop | region [0.205, 0.5499, 0.435, 0.858], 1:1 (1104x1104 px of the 4K raw, measured on the accepted still); same rect as L_WR_DRIP | 560 |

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
| T_BAL_DOOR | assets/video/t_bal_door.mp4 | N | Seedance 2.5 1080p | V_302_WINDOW | V_BAL | 4 s | 2.4 s | full frame | 3,160 |
| T_B1_DESCENT | assets/video/t_b1_descent.mp4 | N | Seedance 2.5 1080p | VAR_ST_DOWN_1F | V_B1_BUNKS | 4 s | 2.8 s | full frame | 3,160 |

### 3.3 Interaction clips (ASSET_PLAN §4.3)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| I_LOCKER | assets/video/i_locker.mp4 | E | Seedance 2.5 1080p | V_302_DOOR | C_LOCKER | 4 s | 2.0 s | full frame | 3,160 |
| I_DRAWER_414 | assets/video/i_drawer_414.mp4 | E | Seedance 2.5 1080p | C_414_DESK6 | C_TIN | 4 s | 2.4 s | full frame | 3,160 |

### 3.4 Story clips (ASSET_PLAN §4.4, without the CCTV clips)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| S_TURN | assets/video/s_turn.mp4 | E | Seedance 2.5 1080p | VAR_C_WEST_1999 | V_C_EAST | 4 s | 2.0 s | full frame | 3,160 |
| S_HANDLE | assets/video/s_handle.mp4 | E | Seedance 2.5 720p | crop of V_302_DOOR | same crop | 4 s | 4.0 s | region [0.45, 0.4799, 0.585, 0.6607], 1:1 (648x648 px of the 4K raw, measured on the accepted still); lever, lock plate and bolt | 1,760 |
| SC_FRONTDOOR | assets/video/sc_frontdoor.mp4 | E | Seedance 2.5 1080p | VAR_HALL_DOORS_DAWN | VAR_HALL_DOORS_OPEN | 5 s | 5.0 s | full frame | 3,950 |
| S_FIGURE_FAR | assets/video/s_figure_far.mp4 | N | Seedance 2.5 720p | crop of V_C_WEST | same crop | 4 s | 4.0 s | region [0.41, 0.3301, 0.59, 0.5711], 1:1 (864x864 px of the 4K raw, measured on the accepted still); far end incl. the whole wash-room doorway | 1,760 |
| S_NET_SIL | assets/video/s_net_sil.mp4 | N | Seedance 2.5 720p | crop of V_302_RIGHT + DRK_302_RIGHT_SIL (dark layer) | same crop | 4 s | 4.0 s | region [0.06, 0.06, 0.54, 0.5421], 4:3 (2304x1728 px of the 4K raw, measured on the accepted still); same rect as L_BED6_NET | 1,760 |
| S_WR_SHAPE | assets/video/s_wr_shape.mp4 | N | Seedance 2.5 720p | crop of V_WR_MIRROR + VAR_WR_MIRROR_TWO | same crop | 4 s | 4.0 s | region [0.42, 0.25, 0.72, 0.6518], 1:1 (1440x1440 px of the 4K raw, measured on the accepted still); the reflected doorway with the frosted shape and the crack | 1,760 |
| S_BASIN | assets/video/s_basin.mp4 | N | Seedance 2.5 720p | crop of VAR_414_LEFT | crop of VAR_414_LEFT + VAR_414_LEFT_BASINDOWN | 4 s | 3.0 s | region [0.47, 0.1501, 0.92, 0.9537], 3:4 (2160x2880 px of the 4K raw, measured on the accepted still); widened from the planned 9:16 so the landed basin stays inside | 1,760 |

### 3.5 CCTV clips (ASSET_PLAN §4.4, DESIGN §11)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| S_CCTV_1999 | assets/video/s_cctv_1999.mp4 | E | MiniMax H3 Max 768p | FEED_HALL_1999 | FEED_HALL_1999 | 5 s | 5.0 s | full feed (shown inside C_CCTV ch1) | 400 |
| S_CCTV_DOUBLE | assets/video/s_cctv_double.mp4 | E | MiniMax H3 Max 768p | FEED_C3 | FEED_C3 | 5 s | 5.0 s, repeats | full feed (ch2) | 400 |
| S_CCTV_END2 | assets/video/s_cctv_end2.mp4 | N | MiniMax H3 Max 768p | FEED_C3_MORNING | FEED_C3_MORNING | 5 s | 5.0 s, repeats | full feed (ch2) | 400 |

### 3.6 Derived clips (0 credits, never generated; built by `assets:build`)

| ID | File | E/N | Model | Start frame | End frame | Gen length | Game duration | Region | Credits |
|---|---|---|---|---|---|---|---|---|---|
| L_302_TREE_SLOW | assets/video/l_302_tree_slow.mp4 | E | derived: retime of L_302_TREE (×1.5 slower, frame-blended; keeps the forward seam, no rewinding) | crop of V_302_WINDOW | same | — | 6.0 s loop | as L_302_TREE | 0 |
| L_BED6_NET_PP | assets/video/l_bed6_net_pp.mp4 | E | derived: ping-pong of L_BED6_NET | crop of V_302_RIGHT + VAR_302_RIGHT_NET | same | — | 8.0 s loop | as L_BED6_NET | 0 |
| L_WR_TAPRUN_LOOP | assets/video/l_wr_taprun_loop.mp4 | N | derived: trim 1.0–4.0 s of L_WR_TAPRUN (the steady stream, §5 note 10), seam-blended | crop of V_WR_TAPS | same | — | 3.0 s loop | as L_WR_TAPRUN | 0 |
| T_ST_DOWN_FAST | assets/video/t_st_down_fast.mp4 | E | derived: retime of T_ST_DOWN | V_ST_DOWN | V_ST_DOWN | — | 2.2 s per floor | full frame | 0 |
| T_ST_UP_FAST | assets/video/t_st_up_fast.mp4 | E | derived: retime of T_ST_UP | V_ST_UP | V_ST_UP | — | 2.2 s per floor | full frame | 0 |
| T_C_WALK_W_LAP | assets/video/t_c_walk_w_lap.mp4 | E | derived: TRIM-LAP of T_C_WALK_W (3F loop laps) | V_C_WEST | black (engine) | — | 1.6 s | full frame | 0 |
| T_ST_UP_G | assets/video/t_st_up_g.mp4 | E | derived: HANDOFF-IN of T_ST_UP (B1 to 1F) | VAR_B1_STAIRS | V_ST_UP (1F) | — | 2.8 s | full frame | 0 |
| S_CCTV_1999_M | assets/video/s_cctv_1999_m.mp4 | E | derived: colour-matched grade of S_CCTV_1999 (to feed_hall_1999) | FEED_HALL_1999 | same | — | 5.0 s | full feed | 0 |
| S_CCTV_DOUBLE_M | assets/video/s_cctv_double_m.mp4 | E | derived: colour-matched grade of S_CCTV_DOUBLE (to feed_c3) | FEED_C3 | same | — | 5.0 s | full feed | 0 |
| S_CCTV_END2_M | assets/video/s_cctv_end2_m.mp4 | N | derived: colour-matched grade of S_CCTV_END2 (to feed_c3_morning) | FEED_C3_MORNING | same | — | 5.0 s | full feed | 0 |
| T_DOOR_IN_N | assets/video/t_door_in_n.mp4 | E | derived: HANDOFF-OUT (dark tail) of T_DOOR_IN, for arrivals at the bed-6 net / silhouette states | V_C_DOOR | V_302_WINDOW (net variants) | — | 2.6 s | full frame | 0 |
| T_DOOR_OUT_N | assets/video/t_door_out_n.mp4 | E | derived: HANDOFF-OUT (dark tail) of T_DOOR_OUT, for arrivals at the open floor gate (01:00+) | V_302_DOOR | VAR_C_EAST_GATEOPEN | — | 2.6 s | full frame | 0 |
| T_ST_DOWN_1F | assets/video/t_st_down_1f.mp4 | E | derived: HANDOFF-OUT (dark tail) of T_ST_DOWN, for the 1F landing (basement flight) | V_ST_DOWN | VAR_ST_DOWN_1F | — | 2.8 s | full frame | 0 |
| T_ST_DOWN_FAST_1F | assets/video/t_st_down_fast_1f.mp4 | E | derived: HANDOFF-OUT (dark tail) of T_ST_DOWN_FAST, for the 1F landing | V_ST_DOWN | VAR_ST_DOWN_1F | — | 2.2 s | full frame | 0 |

`T_C_WALK_E` is retimed to 3 s by the normal build retime (its game duration); it needs no derived ID. `T_C_WALK_W_LAP` is the first 1.6 s of `T_C_WALK_W` with a 0.4 s fade to black (`endFade` 0.8 in content). The derived clips are built from the built source file, so they inherit its clean-ups. The 414 door (both ways) and the open 4F gate are procedural walks with door foley, so the reused 3F footage never shows under the torch. Engine-only effects that are not clips: the JS1 flare, the JS3 tube flashes on `V_4F_EAST`, the frozen first frame of `L_302_TREE` from 01:00, procedural turns, push-steps, door shakes, snow, steam and breath.

---

### 3.7 Planned, never made (content fallbacks)

These rows were removed from the tables above when the asset budget closed; their prompts stay in §6 for reference.

- **T_ROOF_DOOR** (Nice transition, 6F → roof): the roof door is a walk (`x_st_roof` / `x_roof_door`).
- **I_NET_PULL** (Nice): pulling bed 6's net is a cut to `VAR_302_RIGHT_NETDOWN` with `OB_NET_RUSTLE`.
- **I_CURTAIN_PULL** (Nice): pulling a roommate's curtain is a dissolve to `VAR_302_LEFT_PULLED` with a rustle.
- **S_TURN_4F** (Nice): the 4F turn-back is a fade (no 3F footage on 4F).
- **S_JS2_PALMS** (Nice): JS2 is the `C_GLASS_PALMS` jump-scare image with a shake (scares off: the prints bloom slowly).
- **S_BAL_ONESHIRT** (derived SUB-REGION): never built; the balcony holds still after 01:00.
- **T_ST_DOWN_G** (derived): not needed; the generated `T_B1_DESCENT` covers 1F → B1.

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

*(Planning totals, kept as written; §3.7 lists what was not made.)* These agree with ASSET_PLAN §4 and §6: loops 5,280 / 2,880; transitions 28,440 / 12,640; interactions 6,320 / 6,320; story + CCTV 9,670 / 13,760 (ASSET_PLAN counts the CCTV clips as story clips); drafts 6,800 / 5,200. With SHOTLIST's images (11,928 / 1,062 with contingency) the visual total is 78,380 Essential and 48,982 Nice; adding ASSET_PLAN's audio (6,759 / 3,750) gives its grand totals of 85,139 and 52,732.

---

## 5. Deviations and notes

1. **Ping-pong IDs.** WORLD marks `L_302_TREE` and `L_BED6_NET` as ping-pong. The generated 4-s clips keep those IDs; the game loops are derived: `L_BED6_NET_PP` (ping-pong) and, since polish round 1, `L_302_TREE_SLOW` (a 1.5× slower forward retime with a seam blend; `L_302_TREE_PP` visibly rewound and was removed).
2. **Derived clips added.** WORLD §3/§7 name the graded, reversed and retimed uses but give them no IDs. The 16 derived IDs besides `S_BAL_ONESHIRT` are proposed here; the asset check will list them as unknown until content uses them.
3. **Composite start frames.** `T_C_TO_ST` and `T_ST_TO_C` can only play once the gate is open (01:00+), so their start frames are the masters with the gate-open patches applied; ASSET_PLAN names the bare masters. Likewise `L_BED6_NET` starts on the net composite, and the Nice clips start on their patch composites.
4. **Region snaps.** WORLD's regions for `L_302_TREE` (1.30:1), `L_BAL_CLOTHES` (1.44:1) and `S_HANDLE` (1.11:1) are not supported aspects; the snapped rects above are proposals. `L_BED6_NET` is already 3:4.
5. **Long walks.** `T_C_WALK_W` and `T_C_WALK_E` cover about 45 m in a 4-s generation (2.8–3 s in game). The prompts ask for a steady, time-compressed walk without speed ramps; the MiniMax draft decides whether this reads well before the 3,160-credit final. If not, generate 6 s (+1,580, needs approval) or let the engine crossfade the last third.
6. **`S_CCTV_1999` timing.** DESIGN has the 宿管 stand at the door for about 3 s; in a 5-s clip she walks in, stands about 1.4 s, and walks back. A longer MiniMax clip (up to 15 s) costs more; price it with `simulate_cost` if the 5-s version feels rushed.
7. **MiniMax audio.** MiniMax H3 Max always generates sound; the build strips audio from every clip, and all sound is CC0/generated foley from AUDIOLIST.
8. **People in clips.** Only `S_CCTV_1999` (a young 宿管 from behind, face lost in blur, and a small indistinct hand), `S_CCTV_DOUBLE` and `S_CCTV_END2` (the red-scarf girl and passing girls, low detail), and the Nice `S_FIGURE_FAR`, `S_NET_SIL`, `S_WR_SHAPE` and `S_JS2_PALMS` (silhouette, frost shape and palms) may show a figure, all as DESIGN §2.4 and §11 allow. Every other clip has no person, hand or shadow.
9. **Turn directions** (fixed by the stills, binding for the §6 beats). `T_C_TO_ST` turns **left** onto the down flight: in `V_ST_GATE` the floor-number panel is right of the grille and in `V_ST_DOWN` it is on the left wall, so the down flight runs along the gate wall. `T_ST_DOWN` and `T_ST_UP` make two **right** U-turns per floor, one at the half-landing and one on the floor landing, to come back onto the same view (SHOTLIST §5 item 15). `T_DOOR_OUT`, `T_C_WALK_W` and `T_C_WALK_E` turn **right**; `T_ROOF_DOOR` turns **left** (the hut door ends at the left edge of `V_ROOF`). `S_TURN` and `S_TURN_4F` turn **right**, so the 1999-to-2019 change hides in the blur across the notice board and 414's open door enters last, at the right.
10. **`L_WR_TAPRUN` has no end keyframe.** Its start frame (the `V_WR_TAPS` crop) shows the tap closed, so a matching end frame would make the stream vanish. It is generated from `keyframes.start` alone: the tap opens in the first 0.5 s and then runs steadily. The build loops 1.0–4.0 s with a crossfaded seam (a trim, the same build gap as §2); the engine may play the first second once as the tap is turned on.
11. **Figures in the shared blocks.** In the clips that note 8 allows a figure in (`S_JS2_PALMS`, `S_FIGURE_FAR`, `S_NET_SIL`, `S_WR_SHAPE`), the block's no-people sentence is replaced by one naming that figure, as SHOTLIST does with its NEG block; the rest of the block is verbatim. MOTION-CCTV has no people sentence, so the CCTV beats say which figures may appear.
12. **`S_CCTV_END2` loop.** Its start and end frame are the same still with two girls mid-stride, so the prompt has the first pair walk out of frame while a second pair walks into their places by 5 s. If the model cannot land it, accept a clip that ends close to the start and let the build crossfade the repeat.
13. **`T_ST_TO_C` light.** `V_ST_GATE` shows the corridor dim beyond the grille, while `V_C_WEST` has every tube lit. The prompt makes the corridor read brighter once the camera is inside, with no tube switching on. Check it on the draft; if it pops, colour-match the first second at build.
14. **In-place clips with the walk block.** `I_NET_PULL`, `I_CURTAIN_PULL`, `SC_FRONTDOOR` and `S_JS2_PALMS` start and end at the same camera position. Their beats keep the camera in place (a half-step lean and back for the two pulls, a small flinch for the palms), and MOTION-WALK still applies for the look, the no-morph rule and the frame matching.
15. **Counts and credits** are unchanged from ASSET_PLAN.

---

## 6. Motion prompts

One section per generated clip (35), in the order of §3. Derived clips (§3.6) have no prompt. Each prompt names the start and end frames, then the beats with approximate times within the generated length, then the shared block.

- **Header line:** start and end frames (SHOTLIST IDs; "A + B" is the composite of still A with patch B applied, "crop of" is a region crop per §0), E/N, model and settings, the shared block, the game duration and the derived clips that reuse the result. A **Note** line, where present, is a check for the reviewer and is not sent.
- **Prompt:** the fenced text is sent verbatim as `prompt`. Pass the keyframes with `name: "start frame"` and `name: "end frame"`, which is how the prompts refer to them. The frames are also described in words, because keyframes cannot be combined with `references[]` (§0).
- **Times** are for the final's generated length (4 s; 5 s for `SC_FRONTDOOR` and the CCTV clips). The 5-s MiniMax draft uses the same prompt unchanged; on the draft, judge only the camera path, the frame matching and the people and text rules.
- **Directions** are frame directions (left and right as the camera sees them), consistent with SHOTLIST §2.17. Turn directions are fixed in §5 note 9.
- **Shared blocks** are copied verbatim from §1. The one exception: in the clips §5 note 8 allows a figure in, the block's no-people sentence names that figure (§5 note 11).
- Every prompt is under 7,000 characters, the MiniMax H3 Max limit (Seedance 2.5 takes 30,000).

## 6.1 Prompts: Ambient loops (§3.1)

### L_302_TREE

Start = end: crop of `V_302_WINDOW` at the window region (snap [0.30, 0.12, 0.72, 0.54], 4:3; confirm on the master) · E · Seedance 2.5 720p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: 4 s, played as the ping-pong `L_302_TREE_PP` (8 s); from 01:00 the engine holds its first frame.

Note: the clip is played forwards and backwards, so every motion must read the same in reverse (sway and swirl, nothing that only falls one way).

```text
Start frame and end frame: the same crop of a photograph taken inside a lit dormitory room at night: an old double window with white-painted wooden sashes and many small panes, frost ferns in the lower corners of the glass, faded yellow cotton curtains bunched at the sides; outside, blue-black night and the bare black branches of a tree, lit faintly from below by a yellow lamp.

Beats (4 s): 0.0-4.0 s: a gusty winter wind moves the tree outside the glass in two or three gusts: the thin outer twigs whip and the larger branches sway slowly, a little out of step with each other; a few fine snowflakes swirl past in the gusts, turning and eddying rather than falling one way. By 4.0 s every branch has swung back to exactly where it was at the start. The window frame, the panes, the frost ferns, the curtains, the reflections on the glass and everything inside the room stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### L_BAL_CLOTHES

Start = end: crop of `V_BAL` at the laundry region (snap [0.00, 0.00, 0.70, 0.70], 4:3) · E · Seedance 2.5 720p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: 4 s loop, 23:00–00:59; source of the derived `S_BAL_ONESHIRT`.

Note: the build cuts one tracksuit jacket out of this clip for `S_BAL_ONESHIRT`, so at least one blue-and-white tracksuit jacket must swing clearly on its own hanger, apart from its neighbours.

```text
Start frame and end frame: the same crop of a night photograph taken from a small open balcony on the third floor: two sagging wire washing lines hung with laundry on plastic hangers and pegs (a dark navy padded jacket, a black padded jacket, two blue-and-white school tracksuit jackets, long dark trousers, a grey sweater) hanging like standing people, lit hard by a phone flashlight from the camera; behind and below them, three floors down, a snowed yard in darkness.

Beats (4 s): 0.0-4.0 s: a cold, gusty night wind: the garments sway and twist on their hangers, the empty sleeves lift and drop, the trouser legs swing, the hems flutter; the two sagging lines bounce gently in the gusts. Each garment moves a little out of step with the others: the heavy padded jackets swing slowly, the tracksuit jackets and the sweater more freely, each tracksuit jacket on its own. A few snowflakes are blown sideways through the beam. The hangers stay hooked on the lines and nothing falls. By 4.0 s every garment, hanger and line has swung back to exactly where it was at the start. The yard below, the snow on the ground and the light stay perfectly still; the light does not flicker; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### L_BED6_NET

Start = end: crop of `V_302_RIGHT` + `VAR_302_RIGHT_NET` at the net region (WORLD [0.02, 0.05, 0.34, 0.62], 3:4) · E · Seedance 2.5 720p, 4 s, `aspectRatio: "3:4"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: played as the ping-pong `L_BED6_NET_PP` (8 s), 00:00–05:29.

Note: ping-pong, so the breath must be even both ways; no gust, no flapping.

```text
Start frame and end frame: the same crop of a photograph of a lit dormitory room: a bare upper bunk on a pale grey-green steel frame by the window, enclosed by an old square mosquito net of yellowed white cotton gauze, closed, darned in two places, its hem hanging just below the wooden slats; through the gauze, the faint shapes of a rolled mat and two suitcases; a few frost crystals on the hem nearest the window; an empty, dusty desk below.

Beats (4 s): 0.0-2.0 s: the net breathes in: the gauze on the side facing the camera draws very slowly inward by a few centimetres, as if air were being drawn in behind it; the soft folds deepen and the hem lifts a finger's width. 2.0-4.0 s: it breathes out: the gauze swells back just as slowly and settles exactly as at the start. One slow, shallow, even breath; no gust, no flapping. The steel frame, the slats, the shapes behind the gauze, the desk, the wall, the light and the frost crystals stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### L_302_CURTAINS

Start = end: crop of `V_302_LEFT` at the curtain region (planned [0.00, 0.00, 1.00, 0.75], 16:9) · N · Seedance 2.5 720p, 4 s, `aspectRatio: "16:9"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: 4 s loop, all hours.

```text
Start frame and end frame: the same crop of a photograph of a lit dormitory room: three upper bunks side by side on pale grey-green steel frames, each enclosed by a closed cloth bed curtain (left: plain navy-blue cotton; middle: pink with a small white flower print; right, nearest the window: grey-and-white gingham check); towels and plastic bags on the rails, desks below.

Beats (4 s): 0.0-4.0 s: a faint cold draught from the window at the right moves the curtains. The gingham curtain nearest the window bellies inward and outward very gently, a slow ripple running along its hem; the pink curtain moves less, a beat later; the navy curtain at the left barely stirs at its lower edge. It is a slow, even breathing of the cloth, never a gust, and nothing moves behind the curtains. By 4.0 s every fold is back exactly where it was at the start. The bunk frames, rails, ladders, towels, bags, desks, walls and light stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### L_WR_DRIP

Start = end: crop of `V_WR_TAPS` at one tap and the trough below it (region TBD, 1:1) · N · Seedance 2.0 Mini 720p, 4 s, `aspectRatio: "1:1"` (no draft) · Block: MOTION-LOCKED · Game: 4 s loop, all hours.

```text
Start frame and end frame: the same crop of a photograph of a school wash room: one old chrome-plated brass tap, a little green with verdigris, on a pipe above a waist-high grey terrazzo trough; wet white tiles behind; a shallow film of water in the trough; lit by a bare fluorescent tube.

Beats (4 s): a slow, regular drip from the tap's mouth, three drops in the clip. 0.0-1.3 s: a drop slowly swells at the tip of the tap, catching the tube light, then falls into the trough with a tiny splash and a ring of ripples. 1.3-2.6 s: a second drop swells and falls the same way. 2.6-4.0 s: a third drop swells and falls, and at 4.0 s the tip of the tap looks exactly as it did at 0.0 s, so the loop is seamless. The ripples spread and fade in the shallow water. The tap, the pipe, the tiles, the trough and the light stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### L_WR_TAPRUN

Start: crop of `V_WR_TAPS`, the same tap and rect as `L_WR_DRIP` (1:1) · End: **none** (§5 note 10) · N · Seedance 2.0 Mini 720p, 4 s, `aspectRatio: "1:1"` (no draft) · Block: MOTION-LOCKED · Game: 4 s loop while a tap is left running; the build loops 1.0–4.0 s with a crossfaded seam.

Note: send only `keyframes.start`.

```text
Start frame: a crop of a photograph of a school wash room: one old chrome-plated brass tap, a little green with verdigris, on a pipe above a waist-high grey terrazzo trough; wet white tiles behind; a shallow film of water in the trough; lit by a bare fluorescent tube. The tap is closed.

Beats (4 s): 0.0-0.5 s: the tap opens by itself and water starts to run. 0.5-4.0 s: a thin, steady stream of clear water, about as thick as a pencil, runs from the tap's mouth into the trough without a break, glinting in the tube light, splashing where it lands and spreading in quick ripples across the shallow water toward the drain; the flow stays exactly the same strength from 1.0 s to the end, so any second of it can be looped. The tap, the pipe, the tiles, the trough and the light stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

## 6.2 Prompts: Transitions (§3.2)

### T_DOOR_IN

Start: `V_C_DOOR` · End: `V_302_WINDOW` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.6 s; also `T_DOOR_IN_G` (414 entry: graded, fades to black over the last 0.6 s).

```text
Start frame: a lit school dormitory corridor at night; the camera stands with its back to the corridor wall, facing a pale green-grey wooden dormitory door straight on, 2 m away: a small glass pane at head height glowing faintly through a thin floral cloth, an aluminium lever handle on the right, a red felt pennant on a nail, white tiles either side.

End frame: inside that room, a cramped six-bed girls' dormitory lit by one bare ceiling tube. The camera stands in the aisle a little past the first pair of bunks, looking down the room to the window wall: bunk-over-desk units in pale grey-green steel along both walls, closed bed curtains, a bare bunk at the upper right, a wide old window with a bare tree outside, a radiator under it, a narrow glass balcony door to its right.

Beats (4 s): 0.0-0.5 s: the camera starts exactly on the door and steps toward it. 0.5-1.3 s: as it comes within arm's length the door unlatches and swings inward, away from the camera, pivoting on its hinges at its left edge, opening onto the lit room. 1.3-2.2 s: the camera passes through the doorway: the open door and its frame slide past on the left, the tall grey steel lockers just inside slide past on the right, and the two rows of bunks open up ahead. 2.2-3.4 s: it walks straight down the aisle between the rows, past the first pair of bunks (a closed navy curtain on the left, a sky-blue curtain tied open on the right), the window growing larger. 3.4-4.0 s: it slows and stops, level, facing the window, settling exactly on the end frame.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_DOOR_OUT

Start: `V_302_DOOR` · End: `V_C_EAST` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.6 s; also `T_DOOR_OUT_G` (leave 414: graded, fades to black).

```text
Start frame: inside a lit six-bed girls' dormitory, the camera stands in the aisle near the window end, looking back at the door wall about 4 m away: the pale green-grey door slightly right of centre, its lever handle on its left side at the centre of the frame, a line of light under it, a small brown loudspeaker box above it, two tall grey steel lockers to its left, a broom in the corner to its right, a row of plastic slippers on the floor in front of it, bunks with curtains along both walls.

End frame: the lit school corridor outside, the camera in the middle of it, looking along its near end about 12 m away: white tiled lower walls, pale green-grey doors on both sides, bare tubes on the ceiling, and across the end a floor-to-ceiling grille of dark green iron bars, chained, with a green exit-sign box above it and a stair landing beyond.

Beats (4 s): 0.0-0.4 s: the camera starts exactly on the door wall and walks toward the door. 0.4-1.5 s: it walks up the aisle between the bunks; the slipper row slides down out of the bottom of the frame; the lockers grow on the left. 1.5-2.1 s: the door unlatches and swings open toward the camera, pivoting on its hinges at its right edge and folding back to the right, revealing the bright corridor. 2.1-2.8 s: the camera steps through the doorway on the handle side, out into the middle of the corridor, and begins to turn right. 2.8-3.6 s: the corridor swings round from the right: white tiles and doors sweep past until the camera faces along the corridor toward the iron gate at its near end. 3.6-4.0 s: it slows and stops, level, settling exactly on the end frame. The slippers are not kicked or moved.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_C_WALK_W

Start: `V_C_WEST` · End: `V_WR_TAPS` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.8 s; `T_C_WALK_W_LAP` and `T_C_WALK_W_4F` keep only the first 1.6 s of the retimed clip (about 0–2.3 s of the generation).

Note: for the lap trims, the first 2.3 s must be a straight, centred walk with the wash-room doorway still well ahead; reject a draft that turns early or ramps its speed (§5 note 5).

```text
Start frame: a long, lit school dormitory corridor at night, seen from its middle, looking toward its far end about 45 m away: white tiled lower walls, pale green-grey doors on both sides receding in one-point perspective, a line of bare ceiling tubes, a notice board close on the right-hand wall, a green exit-sign box halfway down and another far away, and at the end the open doorway of a wash room with white tile and a lit tube.

End frame: inside that wash room, just inside its doorway, facing along the room: a long waist-high grey terrazzo trough with a row of old brass taps running away along the left wall, a narrow tiled ledge with cups and toothbrushes above it, the end of a wall mirror at the left edge, wet grey floor tiles, a frosted window at the far end with one pane replaced by cardboard, one bare tube over the trough.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and sets off. 0.3-2.6 s: it walks straight down the middle of the corridor at one steady pace, time-compressed so that the long corridor goes by quickly but evenly, with no speed-up and no slow-down: the notice board slides out of the frame on the right, doors and tube pools stream past on both sides, the first exit sign passes overhead, and the far doorway grows steadily larger; the corridor stays straight and the doorway stays centred. 2.6-3.3 s: it reaches the end, passes under the last exit sign and through the open doorway onto the wet tiles, turning right as it enters. 3.3-3.7 s: the wash room swings into view: the trough and its taps along the left wall, the frosted window ahead. 3.7-4.0 s: it slows and stops, settling exactly on the end frame. The corridor never stretches, repeats or bends.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_C_WALK_E

Start: `V_WR_OUT` · End: `V_C_DOOR` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 3.0 s (normal retime).

Note: a 45-m walk in 4 s, as `T_C_WALK_W` (§5 note 5).

```text
Start frame: the camera stands in the doorway of a wash room at the end of a long, lit dormitory corridor, looking straight back along the whole corridor, about 60 m: a green exit-sign box close overhead, another halfway down, a third small one over the far end, where the corridor is closed by dark green iron bars; doors on both sides, a line of tubes, the terrazzo floor shining; a small notice board far away on the left-hand wall; a blue mop bucket by a door on the right; the wet tiled threshold at the bottom edge.

End frame: the camera stands with its back to the left-hand corridor wall, facing one pale green-grey dormitory door on the opposite wall straight on, 2 m away: a small glass pane at head height glowing through a thin floral cloth, an aluminium lever handle on the right, a red felt pennant, white tiles either side.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame, steps over the threshold and sets off. 0.3-2.9 s: it walks straight down the middle of the corridor at one steady, time-compressed pace, with no speed-up and no slow-down: the exit sign overhead passes out of the top of the frame, the mop bucket slides past on the right, the second exit sign passes overhead, the notice board grows on the left, and the iron grille at the far end grows but stays far away. 2.9-3.6 s: level with the notice board it slows, drifts across to the left-hand wall and turns right to face the door opposite. 3.6-4.0 s: it settles, straight on to the door, exactly on the end frame. The corridor never stretches, repeats or bends.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_C_TO_ST

Start: `V_C_EAST` + `VAR_C_EAST_GATEOPEN` · End: `V_ST_DOWN` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.6 s; also `T_C_TO_ST_G` (4F, graded) and `T_C_TO_ST_G_FAST` (1.5 s).

```text
Start frame: a lit school corridor at night, seen from its middle, looking toward its near end about 12 m away: white tiled lower walls, doors on both sides, a red fire-extinguisher box on the left, and across the end a grille of dark green iron bars whose middle gate leaf stands half open toward the landing beyond, a galvanised chain hanging loose with an open padlock, a green exit-sign box above it; through the bars, a stair landing with a sky-blue dado and the grey glow of a frosted stairwell window.

End frame: the camera stands on that stair landing at the head of a flight going down, tilted slightly downward: about ten worn concrete steps descend to a half-landing with a tall frosted window glowing cold grey; a dark green iron balustrade with a wooden handrail on the right; on the left wall a sky-blue dado, a small blank white panel with a thin red border, a red fire-hose cabinet; a tube overhead.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and walks toward the gate. 0.3-1.8 s: it walks straight down the corridor at a steady pace; the fire box slides past on the left; the gate grows and the exit sign rises out of the top of the frame. 1.8-2.6 s: it passes through the open gate leaf onto the landing; the iron bars slide past close on either side. 2.6-3.5 s: on the landing it turns left to the head of the down flight, tilting slightly downward: the blue-dado wall comes round on the left, the balustrade on the right, the steps falling away toward the half-landing window. 3.5-4.0 s: it slows and stops, settling exactly on the end frame. The gate leaf and the loose chain do not move.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_ST_TO_C

Start: `V_ST_GATE` + `VAR_ST_GATE_OPEN` · End: `V_C_WEST` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.4 s; also `T_ST_TO_C_G` (stairs to 4F, graded, fades to black).

Note: the corridor beyond the grille is dim in `V_ST_GATE` and fully lit in `V_C_WEST`; check that the light change reads as the camera entering, not as tubes switching on (§5 note 13).

```text
Start frame: the camera stands on a stair landing facing the mouth of a dormitory corridor straight on: a floor-to-ceiling grille of dark green iron bars fills most of the frame, its middle gate leaf standing half open toward the camera, a galvanised chain hanging loose with an open padlock; beyond the bars the corridor recedes, white tiled lower walls and pale green-grey doors; a green exit-sign box above the grille; a blank white panel with a thin red border on the landing wall at the right.

End frame: the camera stands in the middle of that corridor, about 12 m in, looking along it toward its far end about 45 m away: doors on both sides receding in one-point perspective, a line of bare ceiling tubes all lit, a notice board close on the right-hand wall, the edge of a door frame at the near left, exit-sign boxes halfway down and far away, the doorway of a wash room at the end.

Beats (4 s): 0.0-0.4 s: the camera starts exactly on the start frame and steps toward the open leaf. 0.4-1.3 s: it passes through the gap beside the open leaf; the iron bars slide past close on either side and the exit sign passes overhead. 1.3-3.4 s: it walks straight on down the middle of the corridor at a steady pace; inside, the corridor is brighter than it looked through the bars, its tubes overhead all lit as in the end frame, with no tube flickering or switching on; doors pass on both sides and the notice board comes up on the right. 3.4-4.0 s: level with the notice board it slows and stops, facing straight down the corridor, settling exactly on the end frame. The gate leaf and the chain do not move.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_ST_DOWN

Start: `V_ST_DOWN` · End: `V_ST_DOWN` (one floor lower) · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.8 s; also `T_ST_DOWN_FAST` (2.2 s per floor) and `T_ST_DOWN_G` (1F to B1).

Note: the floor number is engine text; the panel must stay blank all the way down.

```text
Start frame: the camera stands on a floor landing at the head of a flight going down, tilted slightly downward: about ten worn cast-concrete steps descend to a half-landing where a tall frosted window glows cold grey; a dark green iron balustrade with a worn wooden handrail runs along the stair well on the right; on the left wall a sky-blue dado with scuffed white paint above, a small blank white panel with a thin red border, a red fire-hose cabinet, a small green exit-arrow box; a bare tube overhead.

End frame: exactly the same view, one floor lower.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and steps down. 0.3-1.4 s: it walks down the ten steps at an even pace, the balustrade on the right, the frosted window growing ahead. 1.4-2.1 s: on the half-landing it turns right, round the end of the balustrade, doubling back; the frosted window sweeps past on the left. 2.1-3.1 s: it walks down the second flight to the floor landing below, the balustrade still on the right. 3.1-3.7 s: on that landing it turns right again, round the end of the balustrade, to the head of the next flight down. 3.7-4.0 s: it settles exactly on the end frame. The stairs, walls and windows are identical on every floor; the white panel stays blank.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_ST_UP

Start: `V_ST_UP` · End: `V_ST_UP` (one floor higher) · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.8 s; also `T_ST_UP_FAST` (2.2 s per floor) and `T_ST_UP_G` (B1 to 1F, graded start).

Note: as `T_ST_DOWN`, the panel stays blank.

```text
Start frame: the camera stands on a floor landing at the foot of a flight going up, tilted slightly upward: about ten worn cast-concrete steps rise to a half-landing where a tall frosted window glows cold grey; a dark green iron balustrade with a worn wooden handrail on the right; on the left wall a sky-blue dado with scuffed white paint above and a small blank white panel with a thin red border; a bare tube overhead.

End frame: exactly the same view, one floor higher.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and steps up. 0.3-1.4 s: it climbs the ten steps at an even pace, the balustrade on the right, the frosted window growing ahead. 1.4-2.1 s: on the half-landing it turns right, round the end of the balustrade, doubling back; the frosted window sweeps past on the left. 2.1-3.1 s: it climbs the second flight to the floor landing above, the balustrade still on the right. 3.1-3.7 s: on that landing it turns right again, round the end of the balustrade, to the foot of the next flight up. 3.7-4.0 s: it settles exactly on the end frame. The stairs, walls and windows are identical on every floor; the white panel stays blank.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_HALL_OFFICE

Start: `V_HALL_WINDOW` · End: `V_OFF_BACK` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.2 s; reversed as `T_HALL_OFFICE_R` (the exit).

Note: the reverse plays as stepping back out while the door swings shut, so the walk and the door's swing must be smooth and even.

```text
Start frame: a ground-floor entrance hall lit by a bare tube; the camera stands in the middle of the hall facing its long side wall. From left to right: a black-framed glazed sheet, a small sliding service window with warm lamplight behind it, a closed pale green-grey office door with a lever handle near the centre, a dark-red board with small blank brass plates above a wooden bench, a laundry door, and a chained dark green grille at the right edge.

End frame: inside that office, just inside the door, facing its back wall in warm, uneven desk-lamp light. From left to right: a doorway hung with a faded cream curtain printed with red peonies, a round electric heater glowing orange on the floor in front of it, a white enamel basin on an iron stand, a plywood key board with two rows of hooks and keys just left of centre, a blank wall calendar, an army-green padded greatcoat on a hook, a green thermos on a stool.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and steps toward the office door. 0.3-1.2 s: it crosses the hall toward the door; the service window slides out of the frame on the left and the red board on the right. 1.0-1.8 s: the door unlatches and swings inward, away from the camera, opening on the warm, lamp-lit office and the orange glow of the heater. 1.8-2.6 s: it steps through the doorway; the door edge slides past at the side and the cold tube light of the hall gives way to the warm lamp light. 2.6-3.4 s: just inside, it stops and faces the back wall, the key board just left of centre. 3.4-4.0 s: it settles exactly on the end frame. The back-room curtain hangs closed and still; the office is empty.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_GATE_4F

Start: `VAR_ST_GATE_4F` · End: `VAR_4F_WEST` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.6 s (Essential: crossfade + `T_ST_TO_C_G`).

```text
Start frame: a stair landing lit by its own tube, facing the mouth of a sealed corridor: a floor-to-ceiling grille of dark green iron bars, its middle gate leaf shut, two heavy galvanised chains and two padlocks wound through it, yellowed blank paper seal strips pasted across the bars in an X and a band, a blank white board with a red border wired on at chest height, dust drifts on the landing floor; beyond the bars the corridor is pitch dark except for the faint green glow of an exit-sign box.

End frame: inside that sealed corridor, about 12 m in, looking along it, lit only by the phone's own flashlight from the camera: a hard oval of cold white light in the centre, deep black around it; dead ceiling tubes, two hanging loose; blank paper seal strips pasted diagonally across every door; dust on the floor; red-and-white tape across a crack further down; faint green battery exit signs.

Beats (4 s): 0.0-0.4 s: the camera starts exactly on the start frame and steps up to the gate. 0.4-1.4 s: the two padlocks drop open by themselves and both chains slither off the bars and fall in a heap at the foot of the gate; the paper seal strips tear down the middle and curl back; the gate leaf swings slowly toward the camera, opening a gap, the blank board swinging with it. 1.4-2.2 s: the camera slips sideways through the gap, the bars sliding past very close; as it passes the grille the landing light falls away behind it and the phone flashlight's hard white oval becomes the only light, dust specks glinting in the beam. 2.2-3.4 s: it walks forward along the dead corridor at a careful pace over the dust. 3.4-4.0 s: it slows and stops in the middle of the corridor, settling exactly on the end frame. No tube lights up.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_ROOF_DOOR

Start: `VAR_ST_UP_6F` + `VAR_ST_UP_6F_OPEN` · End: `V_ROOF` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.6 s (Essential: push-step).

Note: `V_ROOF` has unbroken snow; the camera's own tracks must stay out of frame.

```text
Start frame: the camera stands at the foot of the last flight of a stairwell, tilted slightly upward: about ten worn concrete steps rise to a grey steel roof door, standing ajar by a finger's width with a thin line of cold blue-grey light down its edge, an old padlock hanging open from its hasp, a line of blown snow on the top step; a dark green balustrade on the right, a sky-blue dado on the left, a tube overhead.

End frame: outside on a flat roof at night, a few steps out from the stair hut, facing out across the roof: an unbroken sheet of fresh snow, a low snow-capped parapet, two rusted water tanks at the left, a broadcast horn loudspeaker on a pole, the stair hut's open steel door at the left edge with warm yellow light falling onto the snow, a few far town lights and a dark sports field beyond, snow falling straight down.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and steps onto the first step. 0.3-1.6 s: it climbs the ten steps at an even pace toward the door, the line of light down its edge growing. 1.6-2.3 s: the steel door swings outward, away from the camera, scraping through the snow on the threshold, opening on the night; cold air and a few flakes come in. 2.3-3.1 s: the camera steps over the threshold onto the snow-covered roof. 3.1-3.7 s: it takes two steps out through the fresh snow and turns left to face across the roof; the water tanks come round on the left and the hut's open door and its yellow light end up at the left edge; the snow ahead stays untouched and the camera's own tracks stay out of frame behind it. 3.7-4.0 s: it settles exactly on the end frame. The snow falls straight down; there is no wind.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_BAL_DOOR

Start: `V_302_WINDOW` · End: `V_BAL` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.4 s (Essential: push-step).

```text
Start frame: a cramped six-bed girls' dormitory lit by one bare ceiling tube; the camera stands in the aisle a little past the first pair of bunks, looking down the room to the window wall: bunk-over-desk units along both walls, a bare bunk at the upper right, a wide old double window with frost in its corners and a bare tree outside, a radiator under it with a towel, a narrow aluminium-framed glass balcony door to the right of the window, partly behind the bare bunk's end frame, a sagging clothes wire with hangers.

End frame: outside on the small open balcony at night, at the rusted rail, looking out and slightly down: two sagging washing lines of hanging laundry (dark padded jackets, blue-and-white school tracksuit jackets, long trousers, a grey sweater) across the upper two-thirds of the frame, lit hard by the phone flashlight; the rail with a ridge of snow across the lower part; three floors below, a snowed yard, the snow-covered porch roof and a warm caged lamp at the lower left, a dark sports field and a far gate lamp at the right; snow falling straight down.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and walks toward the window wall. 0.3-1.3 s: it walks down the aisle and bears right toward the narrow glass balcony door, passing the end of the bare bunk on the right; the clothes wire passes overhead. 1.3-1.9 s: the sliding glass door slides aside to the left by itself, frost on its glass, opening on the black night. 1.9-2.8 s: the camera steps out through the doorway onto the snowy concrete of the balcony, beside the hanging laundry; the room's tube light falls away behind it and the phone flashlight lights the laundry hard. 2.8-3.5 s: it moves to the rail, turns a little to the left and looks out and slightly down over the yard, the porch lamp coming into view at the lower left. 3.5-4.0 s: it settles exactly on the end frame. The laundry hangs almost still; snow falls straight down.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### T_B1_DESCENT

Start: `VAR_ST_DOWN_1F` · End: `V_B1_BUNKS` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.8 s (Essential: `T_ST_DOWN_G`).

```text
Start frame: a ground-floor landing at the head of a flight going down to a basement: a dark green iron grille gate stands wide open against the wall, its chain hanging; rough, chipped, unpainted concrete steps descend between bare grey cement walls with damp stains into darkness; a dead bare bulb hangs on a cord at the bottom; a small blank white panel with a thin red border on the wall at the top; the landing tube lights only the top steps.

End frame: the basement storage at the foot of those stairs, lit only by the phone flashlight held at the camera: a hard oval of cold white light in the centre, deep black around it; old iron bunk frames with chipped dark blue-green paint stacked three high along both sides, receding into the dark; brown cardboard archive boxes on a lower bunk at the right and a wooden ladder leaning on a stack; grey insulated pipes along the ceiling; a heavy rusted grey-green iron door at the left; cobwebs; dust in the beam.

Beats (4 s): 0.0-0.3 s: the camera starts exactly on the start frame and steps to the open gate. 0.3-1.0 s: it passes the open gate and starts down the steps. 1.0-2.6 s: it walks down the straight flight at a careful, even pace; the landing light fades behind it and the phone flashlight's hard white oval takes over, sliding over the damp cement walls and the pipes; the dead bulb on its cord passes overhead and stays dark. 2.6-3.3 s: it steps off the last step onto the damp basement floor and walks a few steps straight ahead. 3.3-4.0 s: the beam settles on the stacked bunks receding into the dark, the iron door at the left, and the camera stops exactly on the end frame. No lamp comes on.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

## 6.3 Prompts: Interaction clips (§3.3)

### I_LOCKER

Start: `V_302_DOOR` · End: `C_LOCKER` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.0 s; reversed as `I_LOCKER_R` (closing, 1.8 s).

```text
Start frame: inside a lit six-bed girls' dormitory, the camera stands in the aisle near the window end, looking back at the door wall about 4 m away: the pale green-grey door slightly right of centre with a line of light under it, a small brown loudspeaker box above it, two tall grey steel locker cabinets side by side to its left, each with three stacked doors, a row of plastic slippers on the floor in front of the door, bunks with curtains along both walls.

End frame: a close-up at eye height, about half a metre from the top compartment of a grey steel locker: its small door has swung almost fully open on hinges at its right edge, so the door's inner face is seen nearly square-on, filling the right two-thirds of the frame, with a blank yellowed laminated sheet taped to it with beige masking tape and a pink towel on a hook below; at the left, the open compartment with folded clothes, a toiletry bag and a hairbrush.

Beats (4 s): 0.0-0.4 s: the camera starts exactly on the start frame and walks toward the lockers to the left of the door. 0.4-1.8 s: it walks up the aisle and bears left to the right-hand cabinet, the one nearest the door, until its top door fills the middle of the frame. 1.8-2.8 s: about a metre away it pauses while that top door unlatches with a small jolt and swings open toward the camera on its right-hand hinges, round to the right, until it stands almost fully open. 2.8-3.6 s: the camera leans in to about half a metre and turns slightly right to face the inner face of the door and the blank sheet square-on. 3.6-4.0 s: it settles exactly on the end frame. The other locker doors stay shut; the sheet stays blank.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### I_DRAWER_414

Start: `C_414_DESK6` · End: `C_TIN` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.4 s.

```text
Start frame: a close-up at seated height in a dark, sealed storeroom lit only by the phone flashlight held at the camera: the front of an old wooden desk with peeling yellow paint, a shallow drawer in the middle with a small brass pull, shut; at the top edge, the base of a white enamel mug with a skin of ice and frost round its foot; the edge of a pulled-out wooden chair at the left; small fresh cloth-shoe prints in the dust on the floor below.

End frame: looking straight down into that drawer, now pulled out: an old rectangular biscuit tin inside it with its lid off and set aside, the lid's printed design faded and illegible; in the tin, laid flat and separate: a buff ruled card, a folded sheet of old letter paper, a small note, a yellowed envelope, a thin red-covered notebook and a small newspaper clipping, every surface blank.

Beats (4 s): 0.0-0.5 s: the camera starts exactly on the start frame and holds on the drawer. 0.5-1.5 s: the drawer slides out toward the camera by itself, stiff and juddering a little on its wooden runners; a biscuit tin comes into view inside it. 1.5-2.6 s: the camera rises and tilts down until it looks straight down into the open drawer. 2.6-3.4 s: the tin's lid lifts off by itself and slides aside within the drawer, revealing the flat papers inside. 3.4-4.0 s: it settles exactly on the end frame. The mug and the chair stay where they are; nothing is written on anything.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### I_NET_PULL

Start: `V_302_RIGHT` + `VAR_302_RIGHT_NET` · End: `V_302_RIGHT` + `VAR_302_RIGHT_NETDOWN` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.0 s (Essential: hard cut + `OB_NET_RUSTLE`).

Note: the camera ends where it started (§5 note 14).

```text
Start frame: a cramped girls' dormitory lit by a bare tube; the camera stands in the aisle facing the long right-hand wall with an ultra-wide lens: three bunk-over-desk units side by side. At the left, by the window, a bare bunk enclosed by an old closed mosquito net of yellowed white gauze; in the middle, a bunk behind a closed faded olive-green curtain; at the right, a bunk with a pale sky-blue dotted curtain tied open, a red knitted scarf on the chair below.

End frame: the same view; the net has fallen and lies collapsed on the bare bunk's slats in a small curled outline, white frost on the slats around it, no strings left hanging from the frame.

Beats (4 s): 0.0-0.6 s: the camera starts exactly on the start frame and holds. 0.6-1.3 s: it leans about half a step toward the netted bunk at the left. 1.3-1.8 s: the near side of the net is tugged sharply outward from below, as if pulled, and the strings at its top corners snap free of the frame. 1.8-2.6 s: the whole net slumps and drops onto the slats, the gauze settling into a small curled outline as if it had draped over someone lying curled up who is no longer there; a few frost crystals scatter. 2.6-3.4 s: the camera eases back to exactly where it started. 3.4-4.0 s: it holds still on the end frame. The other curtains do not move.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### I_CURTAIN_PULL

Start: `V_302_LEFT` · End: `V_302_LEFT` + `VAR_302_LEFT_PULLED` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.0 s (Essential: rustle + R09).

Note: the camera ends where it started (§5 note 14). Reject any head, hair, face or hand under the quilt.

```text
Start frame: a cramped girls' dormitory lit by a bare tube; the camera stands in the aisle facing the long left-hand wall with an ultra-wide lens: three bunk-over-desk units side by side, each bunk enclosed by a closed curtain: plain navy-blue at the left (the door end), pink with a small white flower print in the middle, grey-and-white gingham at the right (the window end); desks below with textbooks, thermoses and basins.

End frame: the same view; the navy-blue curtain at the left has been pulled aside along its rail and bunched at one end; inside, in shadow, a navy quilt over a shape completely under the covers, and a phone face-down on the pillow.

Beats (4 s): 0.0-0.6 s: the camera starts exactly on the start frame and holds. 0.6-1.4 s: it leans about half a step toward the navy-curtained bunk at the left. 1.4-2.2 s: the navy curtain jerks aside along its rail by itself, its rings sliding, the cloth bunching at one end; the shadowed bunk inside is revealed: a quilt over a shape completely under the covers, which stays still. 2.2-3.4 s: the camera eases back to exactly where it started while the curtain swings and settles. 3.4-4.0 s: it holds still on the end frame. The pink and gingham curtains do not move; nothing but the quilt shows in the bunk.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

## 6.4 Prompts: Story clips (§3.4)

### S_TURN

Start: `VAR_C_WEST_1999` · End: `V_C_EAST` · E · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.0 s (JS1; the flare and D01 are engine); also `S_TURN_G` (the 4F turn, graded).

Note: the change from 1999 to 2019 must happen only inside the motion blur; reject a draft where a wall visibly changes while in focus.

```text
Start frame: a school dormitory corridor in 1999, seen from its middle, looking toward its far end: glossy dark-green oil paint on the lower walls with a black line along its top, yellowed cracked plaster above, dark ochre-brown doors with small transom windows, older bare tubes on wooden battens, fewer of them lit, dim yellowish light with dark gaps between the pools, faded red paper slogan strips high on the walls, a plain wooden notice board close on the right.

End frame: the same corridor in 2019, looking the other way, toward its near end about 12 m away: white tiled lower walls, pale green-grey doors, bare tubes all lit in flat, cold light, a red fire-extinguisher box on the left, and across the end a grille of dark green iron bars with a chain and padlock, a green exit-sign box lit above it, a stair landing beyond.

Beats (4 s): 0.0-0.6 s: the camera holds on the dim 1999 corridor, drifting very slightly, as if listening to something behind it. 0.6-1.0 s: it begins to turn to the right. 1.0-2.6 s: it swings round through a half-turn, quickest in the middle: the notice board and the doors on the right-hand wall streak past in motion blur, and only inside that blur does the dim yellow 1999 light give way to the flat cold light of 2019; no surface changes while it is in focus. 2.6-3.4 s: the turn slows as the near end of the corridor comes round: the iron gate, the lit green exit sign, the fire box on the left. 3.4-4.0 s: it settles exactly on the end frame. The corridor behind is empty; nobody stands there.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### S_HANDLE

Start = end: crop of `V_302_DOOR` at the handle (snap [0.455, 0.49, 0.56, 0.63], 1:1) · E · Seedance 2.5 720p, 4 s, `aspectRatio: "1:1"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: 4.0 s (02:00 knock).

```text
Start frame and end frame: the same crop of a photograph taken inside a lit dormitory room: an aluminium lever handle on a pale green-grey wooden door, the paint worn to bare wood around it, the handle at rest, level.

Beats (4 s): 0.0-0.8 s: nothing moves. 0.8-1.8 s: the lever handle presses slowly downward by itself, as if tried from the other side of the door, about halfway (some 30 degrees), with a slight tremor. 1.8-2.6 s: it holds there, trembling very slightly. 2.6-3.1 s: it is let go and springs back up to level, wobbling once on its spring. 3.1-4.0 s: nothing moves; the handle rests exactly as at the start. The door itself stays shut and does not move; the paint, the wood and the light stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### SC_FRONTDOOR

Start: `VAR_HALL_DOORS_DAWN` · End: `VAR_HALL_DOORS_OPEN` · E · Seedance 2.5 1080p, 5 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 5.0 s (ending 1 hero).

Note: the camera stays where it stands (§5 note 14). Nobody may appear in the porch or on the steps.

```text
Start frame: a ground-floor entrance hall at dawn, the hall tube still on; the camera stands in the middle of the hall facing a pair of aluminium-framed glass inner doors, closed, frost along their edges; a heavy chain and padlock lie heaped on the floor tiles in front of them; beyond the glass, a small glassed porch with its outer doors open, the caged porch bulb glowing weakly, cold blue pre-dawn light, three snowed steps and an old red thermos flask on the top step; a quilted army-green padded door curtain tied back at the left; a black rubber mat.

End frame: the same view; both glass doors have swung fully open outward, away from the camera, into the porch; a fan of blown snow lies across the floor tiles toward the camera; the padded curtain at the left lifts in the wind; cold blue dawn light floods in; the chain still lies heaped on the tiles; the thermos still stands on the step.

Beats (5 s): 0.0-0.8 s: stillness; the camera holds, handheld, breathing gently. 0.8-1.0 s: the two doors shudder slightly in their frames. 1.0-2.8 s: both glass doors swing slowly outward together by themselves, away from the camera, into the porch, until they stand fully open. 1.8-4.2 s: the first wind of the night comes in: a gust drives fine snow across the tiles toward the camera in a long fan; the padded curtain at the left lifts and sways; snow swirls in the porch; the cold blue light spreads across the floor. 4.2-5.0 s: the doors rest fully open, the snow keeps drifting in more gently, and everything settles exactly on the end frame. The camera stays where it stands the whole time, with only a faint natural sway. The heaped chain does not move; the thermos stays on the step; the porch and the steps stay empty.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### S_TURN_4F

Start: `VAR_4F_WEST` + `VAR_4F_WEST_TORN` · End: `VAR_4F_EAST` + `VAR_4F_EAST_AJAR` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK · Game: 2.0 s (Essential: `S_TURN_G`).

```text
Start frame: a dead, sealed dormitory corridor at night, seen from its middle, looking toward its far end, lit only by the phone flashlight from the camera: a hard oval of cold white light, deep black around it; dead tubes, two hanging loose; yellowed blank paper seal strips across every door, the one on the second door on the left torn through and hanging; dust; a crack with red-and-white tape further down; faint green battery exit signs.

End frame: the same corridor looking the other way, toward its near end, in the same flashlight: the iron grille gate at the end standing ajar, two chains and padlocks piled at its foot, a faint green exit sign above it, the faint grey glow of a stairwell window beyond; on the right, the nearest door stands ajar about 20 cm onto pure black, its paper seal torn down the middle, small cloth-shoe prints in the dust leading into the gap.

Beats (4 s): 0.0-0.8 s: the camera holds on the dark corridor, the beam trembling very slightly, as if listening to something behind it. 0.8-1.2 s: it begins to turn to the right. 1.2-2.8 s: it swings round through a half-turn, quickest in the middle; the flashlight oval sweeps across the sealed doors and dusty walls on the right-hand side, the darkness swallowing everything outside the beam. 2.8-3.5 s: the turn slows as the near end comes round: the ajar gate and its piled chains, and last, at the right, the door standing open onto black with the prints in the dust leading in. 3.5-4.0 s: it settles exactly on the end frame. No light comes on; nobody stands in the corridor or in the doorway.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video: no people, no hands, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### S_JS2_PALMS

Start: `C_GLASS` · End: `C_GLASS_PALMS` · N · Seedance 2.5 1080p, 4 s, `aspectRatio: "4:3"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-WALK (figure: the two palms) · Game: 4.0 s, slam at 2.4 s (Essential: engine cut to `C_GLASS_PALMS` + shake).

Note: only the two palms, nothing beyond the wrists (§5 note 8). The slam must land at 2.4 s ± 0.2 s; the content cue is keyed to it.

```text
Start frame: a close-up at face height against a frosted glass inner door at night: thick white frost ferns grow in from the edges and corners, thinning to a clearer centre; a heavy galvanised chain crosses the frame horizontally between two vertical steel push handles, a brass padlock hanging from it; through the clear centre, out of focus, the dark glassed porch beyond and the warm yellow blur of a caged bulb; faint reflections of a tube on the glass.

End frame: the same close-up; two small palms are pressed flat against the outside of the glass at face height, fingers spread: two dark, blurred hand shapes seen through the frost, with sharper prints where the skin touches the glass, the frost melting in a faint halo round them, nothing visible beyond the wrists; the chain hangs slightly askew.

Beats (4 s): 0.0-2.0 s: stillness; the camera holds close to the glass, handheld, barely moving; the porch beyond stays dark and empty. 2.0-2.4 s: the faintest darkening moves in the blur beyond the glass. 2.4 s: two small palms slam flat against the outside of the glass at face height, both at once; the glass shudders and the chain jumps and swings against it. 2.4-2.6 s: the camera flinches back a few centimetres and returns. 2.6-3.2 s: the chain swings, slows and comes to hang slightly askew. 3.2-4.0 s: the palms stay pressed flat and still while the frost round them begins to melt in a faint halo; the camera settles exactly on the end frame. No arm, face or body appears behind the palms.

First-person point of view, filmed on a 2019 smartphone held at eye height (1.55 m) by someone walking at an unhurried pace: a gentle natural bob, no shake, no jerks. One smooth, continuous camera path with no cuts: the video starts exactly on the start frame and ends exactly on the end frame, slowing and holding still on it for the last few frames. Nobody is in the video apart from the two palms described: no faces, no bodies, no arms, no feet, no shadow of a person; doors and objects move on their own as described. Nothing morphs, melts, bends, appears or disappears except what is described; walls, doors, furniture, signs and lights keep their shape and position. No text appears anywhere. Keep the light, colour, grain and harsh, documentary look of the frames throughout. Silent.
```

### S_FIGURE_FAR

Start = end: crop of `V_C_WEST` at the far end (planned [0.42, 0.28, 0.58, 0.49], 1:1) · N · Seedance 2.5 720p, 4 s, `aspectRatio: "1:1"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED (figure: the small silhouette) · Game: 4.0 s (loop lap 2; Essential: sound only).

```text
Start frame and end frame: the same crop of a photograph of a long, lit school corridor: its far end, about 40 m away, small and soft with distance: the last doors on both sides, a green exit-sign box over the end, and the open doorway of a wash room with white tile and a lit tube inside.

Beats (4 s): 0.0-1.2 s: nothing moves. 1.2-2.6 s: a small dark figure, the size of a teenage girl at that distance, in a dark padded jacket, crosses the far end of the corridor from left to right at a slow, slightly shuffling walk, silhouetted against the lit tile of the wash-room doorway: it comes out from behind the left edge of the doorway and passes out of sight behind its right edge. It never turns toward the camera; it is only a dark shape softened by distance and grain, with no face and no features. 2.6-4.0 s: nothing moves; the corridor end is exactly as at the start. The doors, tiles, sign and light stay perfectly still and the light does not flicker; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. Apart from the small dark figure described, no people, no faces, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### S_NET_SIL

Start = end: crop of `V_302_RIGHT` + `DRK_302_RIGHT_SIL` at the net region (the `L_BED6_NET` rect, 3:4) · N · Seedance 2.5 720p, 4 s, `aspectRatio: "3:4"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED (figure: the silhouette) · Game: 4.0 s, dark layer only, 01:00–02:59 (Essential: the still silhouette).

```text
Start frame and end frame: the same crop of a photograph of a dormitory room at night with every light off: near-black, crushed and noisy; an upper bunk by the window enclosed by an old mosquito net, a faint cold blue glow from the window behind it passing through the thin gauze; inside the net, against that glow, the soft dark outline of a small seated figure with its knees drawn up and its arms round them, head bowed: a silhouette only.

Beats (4 s): 0.0-1.2 s: nothing moves but the faintest breathing stir of the gauze. 1.2-2.2 s: the silhouette's bowed head lifts a little and turns a few degrees toward the camera, as if it has noticed being watched; the gauze shifts softly with it. 2.2-3.0 s: it stays like that, utterly still. 3.0-3.8 s: it slowly lowers its head back into exactly the same bowed position. 3.8-4.0 s: nothing moves. The outline stays soft and blurred behind the gauze throughout: no face, no features, no hands, no skin, no detail. The bunk frame, the window glow and the darkness stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. Apart from the blurred silhouette behind the gauze, no people, no faces, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### S_WR_SHAPE

Start = end: crop of `V_WR_MIRROR` + `VAR_WR_MIRROR_TWO` at the crack (planned [0.56, 0.12, 0.935, 0.62], 1:1) · N · Seedance 2.5 720p, 4 s, `aspectRatio: "1:1"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED (figure: the frosted shape) · Game: 4.0 s (mirror test; Essential: the still shape).

```text
Start frame and end frame: the same crop of a photograph of a cracked wall mirror in a lit school wash room: its silver backing spotted at the edges, toothpaste flecks; one long diagonal crack runs across it; in the reflection, the open doorway of the wash room and a strip of dark corridor with a small green exit-sign glow; inside the crack, just behind the reflected doorway, a small, frosted, blurred standing silhouette, grey-white, head slightly bowed, as if seen through ice.

Beats (4 s): 0.0-1.0 s: nothing moves. 1.0-2.4 s: the frosted shape in the crack leans very slowly to one side, toward the crack's edge, its bowed head tilting as if listening; the crack line still cuts across it. 2.4-3.4 s: it eases back, just as slowly, into exactly its first posture. 3.4-4.0 s: nothing moves. The shape stays frosted and blurred, posture only: no face, no features, no hands. The mirror, the crack, the reflected doorway and the corridor glow stay exactly the same; nothing else appears in the reflection and the camera is never reflected; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. Apart from the frosted shape in the mirror, no people, no faces, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

### S_BASIN

Start: crop of `VAR_414_LEFT` · End: crop of `VAR_414_LEFT` + `VAR_414_LEFT_BASINDOWN` (planned [0.55, 0.10, 0.92, 0.98], 9:16) · N · Seedance 2.5 720p, 4 s, `aspectRatio: "9:16"` (draft: MiniMax H3 Max 768p, 5 s) · Block: MOTION-LOCKED · Game: 3.0 s (414, about 03:20; Essential: sound + `VAR_414_LEFT_BASINDOWN`).

```text
Start frame: a crop of a photograph of a dark, sealed storeroom lit only by a phone flashlight from the camera: the side of an old two-tier iron bunk painted dark blue-green, piled with boxes and rolled bedding; a white enamel wash basin with a red rim, a hand-painted red mark on its side, balanced half over the edge of the top tier; a dusty concrete floor below.

End frame: the same crop; the basin lies upside down on the dusty floor below, a scuffed mark in the dust where it landed; the bunk edge where it stood is bare.

Beats (4 s): 0.0-0.8 s: nothing moves. 0.8-1.4 s: the basin tips slowly over the edge of the top tier by itself, as if its balance had finally gone. 1.4-1.9 s: it falls, turning over once. 1.9-2.4 s: it strikes the floor rim-first, bounces a little and rocks, its rim rattling on the concrete, a puff of dust rising. 2.4-3.2 s: the rocking dies away and it settles upside down. 3.2-4.0 s: nothing moves except the last dust settling in the beam; it ends exactly on the end frame. The bunk, the boxes, the bedding, the light and the shadows stay perfectly still; the edges of the frame never move, so the clip can be masked back into the photograph.

Locked-off camera on a tripod: no camera movement, no zoom, no shake. Only the element described moves, subtly and physically; everything else in the frame stays perfectly still. The last frame returns exactly to the first frame unless an end frame is given. No people, no hands, no text. Keep the grain, light and colour of the frame. Silent.
```

## 6.5 Prompts: CCTV clips (§3.5)

### S_CCTV_1999

Start = end: `FEED_HALL_1999` · E · MiniMax H3 Max 768p, 5 s, `aspectRatio: "4:3"` (no draft; audio discarded) · Block: MOTION-CCTV · Game: 5.0 s (CCTV #3 at 02:00, #5 at 04:44).

Note: figures allowed (§5 note 8): the young 宿管 from behind, her face lost in blur, and a small indistinct hand. Timing as §5 note 6.

```text
Start frame and end frame: the same still from an old analog security camera mounted high above a door on the side wall of a 1999 ground-floor entrance hall, looking diagonally down across the hall to a pair of old wooden-framed glass inner doors with a chain on their handles; beyond the glass, a small glassed porch with a dark corner, and outside a caged bulb blooming white; dark-green painted lower walls, yellowed plaster, dim yellow light, a plain blank banner over the stair opening at the left; low resolution, noise, near-monochrome; nobody in it.

Beats (5 s): 0.0-0.3 s: the empty hall. 0.3-1.6 s: a young woman in a long grey padded coat, seen only from behind, enters from the bottom edge of the frame, from beneath the camera, and walks across the hall to the inner doors, a small torch in her hand throwing a pale beam ahead. 1.6-3.0 s: she stands at the glass, still, the beam pointed through it into the dark corner of the porch; there, low down, a small pale hand lifts slowly and stays raised, only a smudge of grey in the noise. 3.0-4.6 s: the small hand lowers back into the dark; she turns and walks back toward the camera, her face lost in motion blur and noise, and passes out of the bottom edge of the frame beneath the camera. 4.6-5.0 s: the empty hall again, exactly as at the start. Only these figures appear: the woman, whose face is never readable, and the small hand. Nothing else moves.

Fixed security camera: no camera movement at all. Analog low-resolution footage exactly like the frame: video noise, faint scan lines, washed-out near-monochrome, smeared detail; no timestamp, no channel name, no text. The video starts and ends exactly on the given frame.
```

### S_CCTV_DOUBLE

Start = end: `FEED_C3` · E · MiniMax H3 Max 768p, 5 s, `aspectRatio: "4:3"` (no draft; audio discarded) · Block: MOTION-CCTV · Game: 5.0 s, repeated (CCTV #5, 04:44).

Note: figure allowed (§5 note 8): the red-scarf girl, low detail; her face must never show.

```text
Start frame and end frame: the same still from an old analog security camera high on the ceiling at the end of a third-floor dormitory corridor at night, looking down the whole corridor: doors on both sides receding into grey; the second door on the left, in the near-middle distance, with a small dark triangular pennant on it; a notice board on the right-hand wall opposite it; only two ceiling tubes lit, one near that door and one far away, glowing blobs, the stretches between them dim; the terrazzo reflecting them; empty.

Beats (5 s): 0.0-0.5 s: the empty corridor. 0.5-1.4 s: a teenage girl in a grey fleece jacket and a red knitted scarf, the scarf the only dull spot of colour, comes out of the dim stretch beyond the second door on the left, walking briskly toward the camera with her head down; she passes through the pool of light outside that door without looking at it. 1.4-4.2 s: she keeps walking straight up the corridor toward the camera at the same brisk pace, growing larger; as she comes close beneath the high camera only the top of her head, her shoulders and the scarf are seen, never her face. 4.2-4.6 s: she passes out of the bottom edge of the frame beneath the camera. 4.6-5.0 s: the empty corridor again, exactly as at the start. Only this one figure appears and her face is never visible. Nothing else moves.

Fixed security camera: no camera movement at all. Analog low-resolution footage exactly like the frame: video noise, faint scan lines, washed-out near-monochrome, smeared detail; no timestamp, no channel name, no text. The video starts and ends exactly on the given frame.
```

### S_CCTV_END2

Start = end: `FEED_C3_MORNING` · N · MiniMax H3 Max 768p, 5 s, `aspectRatio: "4:3"` (no draft; audio discarded) · Block: MOTION-CCTV · Game: 5.0 s, repeated (ending 2; Essential: the still).

Note: figures allowed (§5 note 8): the red-scarf girl and passing girls, low detail. The loop is landed by a second pair of girls (§5 note 12).

```text
Start frame and end frame: the same still from an old analog security camera high on the ceiling at the end of a third-floor dormitory corridor, in the morning: every ceiling tube lit, grey daylight falling from open doorways; a girl in a grey fleece jacket and a red scarf stands at the second door on the left, facing it, her back to the camera, very still; two other girls in blue-and-white school tracksuits, each carrying a plastic wash basin, walk past her mid-stride, motion-blurred, faces unreadable.

Beats (5 s): 0.0-5.0 s: the girl in the red scarf stands perfectly still at the door the whole time, facing it, never turning. 0.0-3.0 s: the two girls with basins walk on along the corridor in the direction they are already going, at an ordinary morning pace, and leave the frame; neither looks at the girl at the door. 2.0-5.0 s: two more girls in the same tracksuits, carrying basins, come along the corridor from the direction the first two came from and walk the same way, so that at 5.0 s they are exactly where the first two were at the start, mid-stride, and the frame matches the start again. Only these figures appear, all low detail, their faces never readable. Nothing else moves.

Fixed security camera: no camera movement at all. Analog low-resolution footage exactly like the frame: video noise, faint scan lines, washed-out near-monochrome, smeared detail; no timestamp, no channel name, no text. The video starts and ends exactly on the given frame.
```
