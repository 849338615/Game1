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
