# Engine architecture

Read this before touching engine code. Also read docs/TECH_PLAN.md, which covers the reasoning behind these choices.

## Contracts are law

- `src/content/schema.ts` defines the content data types and zod schemas. Every asset path, story beat and string lives in `content/**.json`.
- `src/core/contracts.ts` defines the module interfaces: Renderer, AudioEngine, UI, StoryEngine, ActionHost, EventBus, ResolvedView, GameState and Settings.
- Modules talk to each other **only** through these interfaces and the event bus (`src/core/bus.ts`).
- **Do not edit either file.** If a contract really blocks you, you may add an *optional* field or method, but never rename or remove anything. List every change in your final report.

## Module ownership (one owner per directory)

| Directory | Owner | Implements |
|---|---|---|
| `src/render/` | render agent | `Renderer` (WebGL2 compositor, video pool, image cache, text overlay, CCTV look, effects, turn, flashlight) |
| `src/audio/` | audio agent | `AudioEngine` (Web Audio graph, HRTF, procedural impulse responses, occlusion, ambience, scheduler, tension, PA chain, voice, iOS handling) |
| `src/ui/` | UI agent | `UI` (Preact overlays: title, phone, chat, notes, document reader, subtitles, choice, trace, notifications, settings, endings, rotate overlay, loading) and `src/ui/platform.ts` (fullscreen, wake lock, motion permission, gesture prevention) |
| `src/core/` (besides contracts and bus) | core agent | `StoryEngine`, `Game` controller (navigation, input, orchestration, preloading), save/load, `src/main.ts` bootstrap |
| `scripts/`, `tests/` | tools agent | placeholders, asset build, asset check, content check (+ reference integrity + Latin-letter lint), font subsetting, headless story runner |
| `src/dev/` | dev agent | hotspot editor, sound radar, hour/view jump, flag inspector, asset overlay (lazy-loaded only when `?dev` is present) |

You may read any file. Write only inside your own directory, plus your own tests. The only exception is the core agent, which writes `src/main.ts`, `index.html` and `vite.config.ts`.

## Runtime flow

1. `main.ts` loads the bundled content (`loadBundledContent()`) and validates it in dev, then creates the bus, Renderer, AudioEngine, UI, StoryEngine and Game.
2. On the title screen, the tap that starts or continues the game calls `audio.unlock()`, requests motion permission and fullscreen, and acquires the wake lock, all inside that same gesture.
3. `Game.enterView(id)` performs these steps:
   1. Resolve the view's variants against the state into a `ResolvedView`.
   2. Ask the renderer to show it.
   3. Tell audio the location, the yaw and the view sounds.
   4. Preload every exit's clip and target still, and release assets more than 2 hops away.
   5. Emit `enterView` and `enterLocation` triggers.
4. **Taps** go through `renderer.screenToFrame`. Hotspots and exits are hit-tested first (`needsLight` hotspots also require `renderer.isLit`). Then come turn zones: the left 12% of the frame, the right 12%, and the bottom 10% for back. On a close-up, the bottom zone or the back button returns.
5. **Exits:**
   1. Run the exit's `actions`. Flag changes they make are re-resolved on the arrival, never on the departure view (so loop-lap flags can be set here).
   2. Call `renderer.transition(clip, to, { onStart })`. `onStart` schedules the clip's `cues` on the audio clock, and footsteps go to audio (unless the clip has `footsteps: false`). A clipless move calls `renderer.move(to, style, { focus })` with the exit area's centre.
   3. Enter the target view (a move into the same view is a revisit: dwell restarts) and, in beats mode, advance the clock.
6. **Turns:** call `renderer.turn(...)` and `audio.setYaw(...)` over the same duration, at about 450 ms. The content sound `turn` plays if defined. Turns cost no time.
7. **Story:** the StoryEngine matches triggers to events, and the sequencer awaits blocking actions through the `ActionHost`, which is implemented by Game. Flag changes trigger `audio.refresh()` and a re-resolve of the current view. If the view's picture or its scene layers changed, the renderer re-shows it: a cross-dissolve of the largest `fade` among the variants that switched (`0` = cut, default 450 ms); a change of text or layers only updates in place.
   - Background triggers run concurrently with the serialized queue; condition triggers fire on false → true edges (checked at 4 Hz and right after anything they read changes). See the header of `src/core/story.ts`.
   - Choices are shown one at a time: a second choice waits until the first is answered.

### Clock rules

- Game minutes count from 23:00; negative minutes are before it (the prologue starts at −10 = 22:50; floor −120).
- **Beats mode** (default): a clip exit adds `game.clock.exit` minutes (default 2), a clipless move `pushStep` (default 1), a close-up or a hotspot document `closeup` (default 0); `Exit.minutes` overrides. With `idleSec`, one minute passes per `idleSec` real seconds without a minute change. All of these are *capped* advances: they stop at `min(next chapter − holdBefore (default 1), state.hold)`. The `hold` action sets or releases `state.hold`; a chapter change clears it. Explicit `time` actions without `cap`, `chapter` and the realtime clock ignore the cap.
- **Realtime mode** (`clock realtime`, from 04:44): `clockRate` game minutes per real minute; the HUD clock (`UI.setHudClock`) shows while it runs.
- **Timers** (`state.timers`, seconds) run while the story is not paused: `chapter` (reset on every chapter change), `night`, and any started with the `timer` action.
- **Pausing:** the story's clocks, timers, idle advances and condition checks stop while the page is hidden or the settings panel is open during play (`ui:pause`), and while a session's first picture is coming up, and stay stopped until every reason is gone. Endings and the title screen pause too, and also halt the story (`StoryRuntime.halt()`): running sequences and background triggers stop, and the choice, trace, document or hour card they were waiting on is dismissed (`UI.dismiss`), so nothing plays or moves behind the ending card or the title.

### Bus events from the UI

- `ui:pause { paused }`: the settings panel opened / closed during play.
- `ui:doc { doc }`: open a document the player holds (Notes reread, a chat message with `doc`); Game opens it with a fresh document context (current light, marks, handwriting samples).
- `ui:chatReply { message, index }`: a reply chip under a chat message; answered once per night (`state.replies`), Game pushes the reply message and runs its actions.

## iPad Safari rules (everyone)

- **Touch:** use pointer events with `touch-action: none` on the game surface. Never rely on hover. Hit targets must be at least 44 px.
- **Full screen and overscroll:** the page never scrolls or zooms. Use `position: fixed` and `overscroll-behavior: none`, and prevent `gesturestart`.
- **Safe areas:** UI respects `env(safe-area-inset-*)`.
- **Audio:**
  - Create or resume the `AudioContext` inside a user gesture.
  - Set `navigator.audioSession.type = 'playback'` where available.
  - Recover from the `interrupted` state.
  - Decode only short sounds; stream long beds through media elements.
- **Video:**
  - Use `muted playsinline` and `preload="auto"` elements.
  - Keep at most 6 elements with a `src` at once.
  - Release with `removeAttribute('src'); load()`.
  - Never negative `playbackRate`; reversed clips are separate files.
  - Never let a black frame show.
- **Memory:** stills at 2048×1536 are about 12.6 MB each as textures. Budget about 160 MB of textures, and use LRU caching.
- **Paths:** pass every content path through `assetUrl()` (`src/core/assets.ts`). The app is deployed under a sub-path.
- **Text:** no Latin letters in any player-visible string. Game text comes from content; UI strings come from `game.strings`.

## Testing

- `npm run typecheck`, `npm test` (Vitest), and `npm run check:content`.
- **Browser checks:** Playwright Chromium is pre-installed (`require('playwright')`; `chromium.launch()` needs no options). Emulate an iPad in landscape with `viewport {width: 1180, height: 820}`, `hasTouch: true` and `isMobile: true`. Start Vite on your own port (`npx vite --port <unique> --strictPort`) to avoid colliding with other agents. Stop it when you're done.
- **Placeholders:** `npm run placeholders` makes stand-in files for every referenced asset, so the game runs before any real assets exist.
