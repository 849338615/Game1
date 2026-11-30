# Polish pass: approved free fixes (0 credits, no Magnific)

The user approved these on 2026-11-29. The polish workflow applies them after the content workflow. **No generation tools may be used.**

1. **No backwards walking.**
   - Replace the reversed clip `T_HALL_OFFICE_R` (leaving the office, where the camera walks backwards) with a forward procedural move: the renderer's walk or push-step move, a crossfade, and door and footstep foley (`DR_DORM_OPEN` or similar, `FS_SLIPPER_TILE`).
   - Do the same for `I_LOCKER_R` (closing the locker): use a crossfade back to `V_302_DOOR` with `DR_LOCKER`.
   - Remove the derived reversed clips from clips.json and VIDEOLIST if nothing else uses them.
2. **No visibly rewinding loops.**
   - The window tree loop (`L_302_TREE_PP`, a ping-pong) visibly rewinds. Replace it with a seamless forward loop: `L_302_TREE`, slowed with a derive `speed` (about 0.6–0.7) so the loop is longer, using the build's crossfade seam. Check the seam in `docs/reports/frame-match.md` and by eye on extracted frames.
   - Keep `L_BED6_NET_PP`: breathing reads naturally forwards and backwards.
3. **Make the still views feel alive with the engine's free effects** (scene layers, overlays and parallax per docs/CONTENT_GUIDE.md and docs/ENGINE_ADDITIONS.md). Apply them with restraint, so stillness after 01:00 stays meaningful (DESIGN §3.1 #10: after the wind dies, anything that moves is wrong).
   - Dust motes inside the flashlight beam in dark views (basement, 4F, 414, stairwell).
   - Subtle fluorescent tube flicker where tubes are lit (corridor and 水房 before 23:00 and at 05:30, the hall and office tubes).
   - Breath fog everywhere at erasure 0–1 (DESIGN §5: it is the erasure-0 marker in every room), except the warm office, stopping at erasure ≥ 2. *(Amended in polish round 2: the first wording limited it to the balcony, rooftop, hall by the inner doors and 4F, which contradicted DESIGN §5; DESIGN wins.)*
   - Snow in every window and exterior view. Wind-blown before 01:00, then falling straight.
   - Steam from the 搪瓷缸 tea and the thermos where DESIGN mentions it.
   - Gentle depth parallax on every view that has a depth map.

## Status (polish round 1, WORLD/ASSET fixer)

1. **Done.** `x_off_out` is a forward walk with `DR_DORM_OPEN` (it keeps the coat clear: area [0.925, 0.05, 1.0, 0.86]);
   `C_LOCKER` has no `backClip`, so backing out is the 450 ms crossfade to `V_302_DOOR`. `I_LOCKER_R` and
   `T_HALL_OFFICE_R` are gone from clips.json, VIDEOLIST and `public/`. Two gaps are logged in CONTENT_ISSUES
   "Polish round 1": the `DR_LOCKER` close needs a `leaveView` trigger in 00_systems.json (story-owned), and
   `FS_SLIPPER_TILE` does not exist (engine steps are silent, D-STEPS). The same walk replaces the reused 3F door and
   gate clips on 4F (the 414 door both ways, the open 4F gate), so the 3F footage never shows under the torch.
2. **Done.** `L_302_TREE_SLOW` (retime of `L_302_TREE` to 6.0 s, ×1.5) replaces the ping-pong on `V_302_WINDOW` and
   `V_302_LYING`; `L_302_TREE_PP` is removed. The build now frame-blends slow-downs (`minterpolate` blend, no 2-1-2-1
   repeats) and gives retimed or trimmed derived loops the same 8-frame seam blend as built loops: frame-match seam
   0.980 (the old ping-pong 0.980, the source 0.974); checked on extracted frames. `L_WR_TAPRUN_LOOP` gets the same
   seam (0.900 → 0.972) and a colour grade to the still. `L_BED6_NET_PP` stays.
3. **Done, with restraint.** Depth parallax was already on every view with a depth map. Added: dust in the stairwell
   (`V_ST_DOWN`, `V_ST_UP`, strength 0.6) and on the basement stairs; snow behind every clear exterior pane
   (`V_302_RIGHT` balcony door, the 水房 transom and right panes around the cardboard, the toilet window, 414's window,
   the laundry window), wind-blown before 01:00 and straight after (`ST_*_STILL` variants); `V_HALL_DOORS` snow now
   only beyond the outer doors, under the frost, windy before 01:00; `V_EXT_PORCH` and the 302 window snow kept to the
   openings; the ending-1 thermos steam rises from its mouth. Tube flicker: one far tube in `V_C_WEST` while the tubes
   are on (22:50, dawn), besides the 水房 tube that flickers all night. The corridor's near tube, the hall and the
   office are left steady on purpose: the engine's only flicker is a failing-tube dropout, the office has no visible
   tube, and a constant flicker would compete with the 3F loop's tube cue. The stairwell windows are frosted glass, so
   they get no snow. Breath fog scope is story-owned (`sys_breath_puff`): the change is logged in CONTENT_ISSUES
   "Polish round 1" for the lead.

## Status (polish rounds 2 and 3)

1. **Footsteps are audible now.** The six `step_<surface>` sounds (tile, stairs, wet, dust, snow, concrete) are cut
   at build time out of the existing step sequences (`scripts/lib/derived-audio.ts`) and defined in sounds.json, so
   the forward walks that replaced the reversed clips (the office exit, the 414 door both ways, the open 4F gate, the
   balcony once the net is up) carry steps as well as their door sound. `DR_LOCKER` plays when backing out of the
   locker (`sys_locker_close`).
2. **Loops.** Every loop's first frame is now brightness-matched to its still at build time, so the bed-6 net, the
   tree, the laundry, the curtains and the drip no longer dim or brighten when the loop fades in.
3. **Life layers.**
   - Tube flicker: the engine gained a `hum` light pattern (a healthy tube: a faint shimmer and a rare short dip). It
     is on the lit corridor states (`ST_C_EAST_LIT`, `ST_C_DOOR_LIT`) and on the hall tubes at dawn; the failing-tube
     `flicker` stays on the 水房 tube and the far `V_C_WEST` tube.
   - Breath fog: everywhere but the office while erasure is below 2 (`sys_breath_puff`, every 7 s), per the amended
     line above.
   - Steam: the office tea runs at strength 1 in a tight rect above the 搪瓷缸 (01:00, and 04:44 until true silence);
     in dark views the engine adds the wisps back after the dark grade, brighter in the beam. The ending-1 thermos
     steam is a grey haze (`#9aa4ae`) so it reads on the pale wall.
   - Frost: the 302 door frost grows from the door gap; the 03:00 hall frost thaws before the dawn door clip.
4. **Moves.** Clips dissolve in from the view on their frame 0, with `startZoom` / `startFade` measured per clip; a
   clip arriving at a variant still holds its last frame and dissolves over 0.6 s instead of morphing. The 4F moves
   no longer reuse 3F footage (lap: a dip to black; turn-back: a fade; gate and 414 door: walks).
