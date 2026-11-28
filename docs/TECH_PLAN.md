# Technical plan

Scope: build-order steps 2–5. Story, world and assets are covered in DESIGN.md, WORLD.md and ASSET_PLAN.md.

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| Language and build | TypeScript 5 + Vite | As briefed. Fast dev server, simple static output. |
| Engine | Framework-free TS modules | No game engine. Each module (render, video, audio, story, save) can be tested on its own. |
| Overlay UI (phone, notes, settings, dev tools) | Preact (about 4 KB) | Components without engine overhead. The engine never depends on it. |
| Content validation | zod schemas, plus a generated JSON Schema for editor autocomplete | A broken data file fails the build with a readable error, not a black screen on the iPad. |
| PWA | vite-plugin-pwa (Workbox) | Manifest, offline app shell, per-location asset caching with range requests for video. |
| Tests | Vitest (logic), Playwright Chromium (smoke), a headless story runner (see 9) | Story reachability is tested automatically, not by hand. |
| Asset pipeline | Node scripts calling ffmpeg (6.1 in this container) and sharp | Placeholders, transcodes, reversal, ping-pong, retiming, frame-match checks. |

## 2. Rendering: one WebGL2 compositor

All visuals draw to a single full-screen `<canvas>` (4:3, letterboxed or cover-cropped on non-4:3 iPads). Video frames and stills are textures.

**Per frame, in one shader pass (two on low-end devices):**
1. **Base layer:** the current view, either a still (WebP decoded to an `ImageBitmap`) or the current video frame (uploaded only when `requestVideoFrameCallback` reports a new frame).
2. **Masked loop region (optional):** a loop video blended inside a feathered rectangle over the full-resolution still (DECISIONS.md 3.6).
3. **Depth parallax fallback:** for views without a loop, the UVs are offset by `depth × (slow drift + gyro + touch)`. Depth maps are single-channel textures.
4. **Story overlay (optional):** a second video, such as a figure crossing the corridor's end, composited inside its own region.
5. **Darkness and flashlight:** `mix(darkGrade(c), litGrade(c), flashlightMask)`. The flashlight is a soft radial falloff with slight flicker that follows the finger. The dark grade crushes blacks, tints cold, and keeps an optional per-view ambient-light mask (window, exit sign, CCTV glow). A view can instead supply a real dark edit texture. Light-only detail edits are revealed only inside the beam.
6. **Post:** animated film grain, vignette, slight chromatic fringing, cold breath fog (a noise sprite triggered by breath events), crossfades, and the procedural whip pan (directional blur plus slide) for turns.

**Why WebGL and not stacked DOM videos:** one video can serve both the dark and the lit layer, so there are no two copies drifting out of sync. Parallax needs a shader anyway. Most importantly, the compositor keeps showing the last good frame until the next clip has actually decoded a frame. That is how "no flash or black frame" is guaranteed rather than hoped for.

**Swap sequence (loop → transition → next loop):**
1. On tap, the exit's transition clip is already preloaded and paused at frame 0.
2. `play()` starts it. On the first `requestVideoFrameCallback` it becomes the base layer, with a 150–250 ms crossfade from the current loop frame. The loop may be mid-motion, while the clip starts on the still.
3. Near the end, the next view's loop has been seeked to 0 and decoded. At the clip's last frame (which matches the next still), the base switches with a 100–150 ms crossfade. This hides small colour drift between generated video and stills.
4. Preloading for the new view's exits starts. Clips for distant views are released.

**In-scene text** (rule sheets, the roll call book on the desk, labels) is a DOM layer over the canvas, positioned with CSS `matrix3d` from four corner points in the view data. It moves with the same parallax offset. Hotspots are hit-tested in JS against rectangles or polygons in % of the 4:3 frame. Hint mode draws their outlines faintly.

**Fallback:** if WebGL2 fails or is too slow, a reduced DOM renderer runs. It uses `<img>`/`<video>` layers, a CSS-mask flashlight and no parallax.

## 3. Video

- **Encoding:** 1440×1080, 30 fps, H.264 High (CRF about 20, `+faststart`, no audio track), plus an optional HEVC (`hvc1`) copy chosen through `canPlayType`. Loops limited to a masked region are cropped to that region, so they are smaller and cheaper to decode.
- **Element pool:** at most 6 `<video muted playsinline preload="auto">` elements hold a source at once: the current loop, a story overlay, and up to 4 preloaded exits. A released element gets `removeAttribute('src'); load()` so Safari frees the decoder.
- **Preload policy:** every exit of the current view is preloaded to `canplaythrough`, paused at frame 0. Each location's stills are kept for one hop on the view graph, and everything is evicted beyond two hops.
- **Reverse and ping-pong:** baked by ffmpeg at build time as separate files. Safari's negative `playbackRate` is unreliable, and this costs no credits.
- **Sound cues** are not in the video file. Each clip in the data has `cues: [{t: 0.42, sound: "door_creak_01", at: {az: 10, dist: 1.2}}]`, scheduled on the audio clock from the moment the first frame is presented.

**Spike to run first in step 2:** WebGL video textures on iPad Safari, with the video elements hidden behind the canvas. WebKit can pause muted autoplay video it considers invisible. If that bites, the videos stay in the DOM under a transparent canvas region. Also measure the upload cost of 1440×1080 frames on an A12 iPad.

## 4. Memory budget (Safari tab, 3–4 GB iPads)

| Pool | Budget | Policy |
|---|---|---|
| Still textures (2048×1536 RGBA ≈ 12.6 MB each) | ≤ 160 MB | Current location plus neighbours' entry views, LRU |
| Depth maps (R8 ≈ 3 MB) | ≤ 30 MB | With their stills |
| Video elements with a source | ≤ 6 | Pool above |
| Decoded audio buffers (short one-shots, mono 48 kHz) | ≤ 40 MB | Per-location lazy load, LRU |
| Streamed beds (`<audio>` → MediaElementSource) | ≤ 4 concurrent | Long ambience is never decoded whole |

Stills are served at 2048 px wide by default, with 2732 px for 12.9-inch Pros (device-picked). A dev overlay shows live counts against the budget.

## 5. Audio engine

```
source ─► line gain ─► occlusion (lowpass + gain) ─► PannerNode (HRTF) ─┬─► bus (amb | sfx | voice | music) ─► master ─► limiter ─► out
                                                                       └─► reverb send ─► Convolver[current space] ─► bus
```

- **Positioning:** each placement is in location-local polar form `{az, el, dist}` relative to the location's north. On each turn the listener orientation is animated during the whip pan, so sounds visibly swing around the head. The player is always at the origin.
- **Spaces:** small room, tiled corridor, 水房, stairwell, rooftop, office and basement. Each has a procedural impulse response: stereo noise with frequency-dependent decay, pre-delay and early reflections, tuned per space (for example room RT60 0.4 s, corridor 1.6 s with flutter, 水房 2.2 s bright, stairwell 2.8 s). Two convolvers crossfade when you change space. Real impulse-response files can override any space from data.
- **Occlusion:** linked to door and wall state in data (`occlusion: {door: "door_302"}`). Closed door → lowpass about 900 Hz and −8 dB; wall → about 400 Hz and −14 dB. Opening the door ramps it open with `setTargetAtTime`.
- **Ambience:** layered beds per location and hour, each with a tension range in which it fades. As tension rises the layers thin out, down to near silence before major beats.
- **One-shot scheduler:** pools per location and hour, each `{files[], minGap, maxGap, azRange, distRange, noRepeat: N, when: condition}`, scheduled on `AudioContext.currentTime`.
- **Breathing:** one bed per roommate at her bed's position, with slightly different rates and a sleep-talk pool. The anomalous curtain has its own track, which syncs with the player's breathing at high tension.
- **Tension system:** `tension = beatBase + dwell(timeInPlace) + events`, eased. It drives ambience thinning, heartbeat gain and rate, the player's breathing, a sub-bass drone, and scripted "drop to silence" moments.
- **PA chain:** bandpass 300–3400 Hz → soft waveshaper → small room IR, from the PA speaker positions in each location. Crackle and feedback are one-shots. The broadcast-exercise music plays through this chain.
- **Voice and subtitles:** each voice line has timed subtitle cues. Subtitles can be turned off in settings.
- **iPad handling:**
  - `AudioContext.resume()` plus a silent buffer on the first `touchend`.
  - `navigator.audioSession.type = 'playback'` so the silent switch does not mute the game.
  - Recovery from the `interrupted` state on `visibilitychange` and the next touch.
  - Short loops (under about 20 s) decoded for sample-accurate looping. Long beds streamed and crossfaded between two elements near the end, because `<audio loop>` is not gapless.
  - Positional sounds are mono. Format is AAC (.m4a) for everything.

## 6. Content data (JSON, validated)

```
content/
  game.json            hours, start state, default settings
  locations/*.json     one file per location: views, hotspots, exits, variants, loops, sound placements
  clips.json           every clip: file, duration, derivations (reverseOf, pingpong, retime), cue timestamps
  sounds.json          every sound: file, bus, loop, gain, streaming or decoded
  story/*.json         triggers, beats and actions per hour; documents; chat script; voice lines with subtitles
  strings.zh.json      UI strings
```

A view, abbreviated:

```json
{
  "id": "V_302_DOOR",
  "still": "img/302/v_302_door.webp",
  "depth": "img/302/v_302_door.depth.png",
  "dark": { "mode": "shader", "ambientMask": "img/302/v_302_door.amb.png" },
  "loop": { "clip": "L_302_DOOR", "region": [0.62, 0.05, 0.98, 0.55] },
  "turn": { "left": "V_302_BUNKS_L", "right": "V_302_BUNKS_R", "back": "V_302_WINDOW" },
  "exits": [
    { "hotspot": [0.38, 0.12, 0.62, 0.95], "to": "V_C3_302", "clip": "T_DORMDOOR_OUT", "when": { "not": { "flag": "door_302_locked" } } }
  ],
  "hotspots": [
    { "id": "locker", "rect": [0.05, 0.30, 0.22, 0.88], "closeup": "C_LOCKER_OPEN", "clip": "I_LOCKER_OPEN" }
  ],
  "variants": [
    { "when": { "hour": ">=01:00" }, "still": "img/302/v_302_door.slippers6.webp" }
  ],
  "sounds": [
    { "sound": "amb_room_302", "space": "room" },
    { "sound": "breath_roommate_2", "at": { "az": -40, "el": 20, "dist": 2.5 }, "occlusion": { "curtain": 0.3 } }
  ]
}
```

- **Conditions** are JSON (`all`, `any`, `not`, `flag`, `hour`, `visited`, `rule`), never string `eval`.
- **Actions:** `setFlag`, `playSound`, `playClip`, `say` (a voice line with subtitle), `chat`, `advanceHour`, `tension`, `lockExit`, `loopCorridor`, `jumpScare`, `ending`. A small sequencer runs timed action lists.
- **Swapping assets:** every file path lives in data. Dropping a real file in under the same name replaces the placeholder with no code change. `npm run assets:check` lists, for every referenced file, whether it is real, a placeholder or missing, and cross-checks SHOTLIST, VIDEOLIST and AUDIOLIST IDs in both directions.

## 7. Asset pipeline

- `npm run placeholders` makes a placeholder for every referenced asset that has no real file:
  - **Stills:** dark blue-grey frames with the filename, view ID and a 10% grid, so hotspot editing works on placeholders.
  - **Depth maps:** a soft radial gradient.
  - **Transitions:** an ffmpeg zoom-and-crossfade from the start still to the end still, so the handoff logic is exercised.
  - **Loops:** a slow ping-pong drift with a matched first and last frame.
  - **Audio:** synthesized tones. Beds are filtered noise, one-shots are short blips with a pitch per category, and voice lines are a soft pulse pattern with their real subtitles.
- `npm run assets:build` processes raw generated files in `assets/src/` into `public/assets/`:
  - WebP stills at 2048 and 2732 px.
  - Depth maps.
  - Video normalized to 30 fps 1440×1080 H.264 (plus HEVC).
  - Retiming, trimming, reversal, ping-pong.
  - A loop-seam fix that crossfades the last frames into the first.
  - AAC audio with loudness normalization (−23 LUFS for beds, −16 for voice).
  - Fonts subset per typeface to the exact characters used in content, written as WOFF2.
- **Frame-match report:** the first and last frames of every transition are compared against their stills (SSIM via ffmpeg). Any clip that won't hand off cleanly is flagged before it reaches the game.
- **Magnific batches** (with your OK each time): first a small test set to lock the look and confirm frame matching, then location by location. Each batch is priced with the cost simulator before it runs.

## 8. Fonts and "no English"

- **UI:** the system PingFang SC, which costs zero bytes.
- **Printed school documents:** Noto Serif SC (OFL), subset.
- **Handwriting:** each rule author gets a distinct open-licensed hand, so handwriting is a real clue. Candidates are LXGW WenKai, Ma Shan Zheng, Zhi Mang Xing, Long Cang and Liu Jian Mao Cao, all OFL. Each is about 20–80 KB after subsetting.
- **Language lint:** the build fails if any player-visible string contains Latin letters. This covers CCTV labels too ("监控 03", not "CAM 03"). Dev tools are excluded, because they are not part of the game.

## 9. Story runner and tests

- **Headless story runner:** executes the beat and trigger data with scripted choice sequences and asserts that:
  - every ending is reachable;
  - no state soft-locks (some ending is always still reachable);
  - every view is reachable when it should be;
  - every referenced asset, flag and line exists.
  It runs in CI on every content change.
- **Unit tests:** conditions, scheduler (gaps, no-repeat), tension maths, save and load migrations.
- **Smoke test:** Playwright on placeholders: boot, navigate, flashlight, phone, save and continue.
- **Real device:** the iPad Safari checklist in step 5 (outline in section 12).

## 10. Dev mode

This is stripped from production builds and opened with `?dev`. Its UI is in English because it is not part of the game.

- **Hotspot editor:** drag to draw a rectangle or polygon over the view, name it, and copy JSON. Existing hotspots are shown and can be edited.
- **Sound radar:** a top-down view around the player showing every active source at its azimuth and distance. It shows bus colour, an occluded marker, live level meters, and click to solo or mute. A rotating listener cone appears during turns.
- **Jump to hour, jump to view,** and a free-roam toggle that ignores locks.
- **Flag inspector:** live values you can edit, plus a trigger and action log with timestamps.
- **Asset overlay:** shows whether the asset is real or a placeholder, frame-match warnings, and memory against the budget.

## 11. PWA and iPad

- **Manifest:** `display: fullscreen`, `orientation: landscape`, icons, black theme, `apple-mobile-web-app-capable`, and a black-translucent status bar.
- **Orientation:** iOS ignores the manifest's orientation, so a portrait overlay ("请将设备横置") blocks play until the iPad is rotated.
- **No zoom or bounce:** fixed body, `touch-action: none`, `overscroll-behavior: none`, no text selection or callouts, `gesturestart` prevented, and a viewport with `user-scalable=no, viewport-fit=cover`.
- **Wake lock:** `navigator.wakeLock` is re-acquired on `visibilitychange`. It is supported in home-screen web apps from iOS 18.4. Older devices fall back to the usual muted-video keep-awake trick.
- **Motion:** `DeviceOrientationEvent.requestPermission()` from a button on the title screen. Smoothed, clamped parallax, with touch-drag parallax as a fallback.
- **Title screen:** "请佩戴耳机", the motion permission button, continue or new game, and settings.
- **Offline:** the app shell is precached. Assets are cached per location as they are played, with an optional "download everything" switch in settings. Video uses range requests.
- **Hosting:** any static HTTPS host. Expect roughly 250–400 MB of assets. Cloudflare Pages + R2 or Netlify both work, and GitHub Pages works if the assets stay under its limits.

## 12. Milestones

**Step 2: engine with placeholders, 2 locations (302 and the 3rd-floor corridor)**
1. Spikes: WebGL video texture on iPad, video element visibility rules, frame upload cost, memory ceiling.
2. Project scaffold, zod schemas, content loader, condition engine, save system.
3. Compositor: stills, depth parallax, loops with masked regions, transitions with seamless swap, procedural turns, flashlight, grain, vignette, breath.
4. Hotspots, close-ups, the document reader with handwriting fonts, the phone (clock, chat, flashlight), settings.
5. Placeholder generator, asset check, dev mode (hotspot editor, hour jump, flag inspector).
6. Deploy a test URL you can open on the iPad and add to the home screen.

**Step 3: audio engine.** Graph and buses, HRTF placement with listener rotation, procedural impulse responses and space crossfades, occlusion linked to doors, ambience layers, one-shot scheduler, breathing, tension system, PA chain, voice with subtitles, iOS unlock, silent switch and interruptions, the sound radar.

**Step 4: all content, hour by hour.** Every location and view, the story beats from DESIGN.md, chat, CCTV, documents, voice lines. Then SHOTLIST, VIDEOLIST and AUDIOLIST with full prompts, and the Magnific test batch with your approval.

**Step 5: polish and testing.** Performance passes and memory soak tests (90 minutes without dropping a video), the jump-scares-off path, subtitles, accessibility of hints, and the iPad Safari checklist:
- home-screen install;
- audio unlock and the silent switch;
- Control Center, Siri, calls and lock-screen interruptions;
- headphone unplugging;
- orientation;
- wake lock;
- motion permission denied and allowed;
- no flash on any transition;
- long-session memory;
- offline replay;
- low-power mode;
- older A12 iPad performance.

## 13. Risks and how they're handled

| Risk | Mitigation |
|---|---|
| Generated transitions don't land exactly on the stills | First- and last-frame conditioning, the SSIM report, a 100–250 ms engine crossfade, and an optional colour-match pass in the pipeline |
| Safari drops or pauses videos | 6-element pool, release on evict, the visibility spike first, the DOM fallback renderer |
| Generators garble Chinese text | Critical text is never baked into images; the engine renders it (DECISIONS.md 3.8) |
| Northern elderly 宿管 voice missing from the TTS catalog | Voice-change or clone a consenting actor, or record a real voice. The list flags this |
| Budget creep | Video dominates cost, so the totals table counts clips first; draft at 400 credits per clip before any 3,160-credit final |
| Work lost when the cloud container is reclaimed | Push to a GitHub repo once one is connected |
