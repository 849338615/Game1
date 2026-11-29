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
   - Breath fog in cold places (balcony, rooftop, hall by the inner doors, 4F). It stops at erasure ≥ 2 per DESIGN §5.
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
