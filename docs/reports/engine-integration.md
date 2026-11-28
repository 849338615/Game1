# Engine integration report

Date: 2026-11-28. Scope: the six engine modules (render, audio, core, UI, tools, dev) wired into one game and checked
end to end on the sample content, as an iPad in landscape, against both the dev server and the production PWA build.

## Status

Every gate passes:

| Gate | Command | Result |
|---|---|---|
| Content check | `npm run check:content` | ok, 0 errors, 0 warnings (the 5 "unused sound" warnings are gone, see fix 8) |
| Typecheck | `npx tsc --noEmit` | clean, whole project |
| Unit tests | `npm test` | 16 files, 272 tests pass |
| Production build | `npm run build` (content check + tsc + `vite build` + PWA) | ok; service worker precaches 14 entries (706 KiB), dev chunk excluded |
| Placeholders | `npm run placeholders` | 32 referenced assets, all placeholders up to date |
| Fonts | `public/fonts/*.woff2` | all 5 subsets present (no re-run needed) |
| Smoke test | `node tests/e2e/smoke.mjs` | passes in dev (vite, port 5310) and production (vite preview, port 5311), including a slow-network cold start |
| Module browser suites | `tests/{core,ui,render,dev,audio}/*.e2e.mjs` | re-run after the integration changes: all pass |

The smoke test also passes on the DOM fallback renderer: `node tests/e2e/smoke.mjs --dev --query=render=dom`.

## The smoke test (`tests/e2e/smoke.mjs`)

Playwright Chromium, iPad landscape (1180×820, `hasTouch`, `isMobile`, `deviceScaleFactor: 2`). It builds the app,
starts both servers itself on 5310 / 5311 (with `--strictPort`; `SMOKE_DEV_URL` / `SMOKE_PROD_URL` reuse running
ones), runs the route on each and stops them. Every step is a real touch: taps, plus CDP touch events for the beam
drag. The route is derived from `content/` (start view, a hotspot whose close-up holds a document, the trigger on
closing it, an exit with a transition clip, turns, the start chat message), so it keeps working once the real
content replaces the sample. Steps that don't apply to the content are skipped with a note, not failed.

The player's position is read from the autosave, which works in production where the dev hooks don't exist; the dev
run adds checks through `window.__dorm7` (renderer composited the clip, the beam's frame position, audio bus level,
fired triggers, restored flags). Frames are analysed with sharp (99th-percentile luminance of the central 80 %).

Route and checks:

1. Title: start button, no rotate overlay, no page scroll, no Latin letters; in production the manifest is linked and
   the service worker registers.
2. Tap start: the title leaves, the tap enters fullscreen, the opening subtitle shows, the start view is entered and
   autosaved, audio is unlocked and reaches the master bus, the frame centre maps to the screen centre, and the
   canvas is not black once the fade-in ends.
3. The locker hotspot opens the close-up (with the back button) after its interaction clip, and the rules document
   opens on paper. Its text shows, all three handwriting fonts loaded, and it has no Latin letters.
4. Closing the document fires `docClosed`: the PA voice line's subtitle (宿管：三零二，点名。) appears.
5. The back button returns to the room. Turning to the window view finds its masked loop video playing, then turns back.
6. Door exit: the transition clip plays to its end. 10–11 screenshots are sampled during it and none is black (darkest
   p99 ≈ 48 against a black threshold of 8). The corridor is entered and the clock advances.
7. Left and right turns in the corridor, sampled for black frames.
8. Phone: opens, the chat app shows 302的，都在吗 in the class thread, no Latin letters, and a tap beside it closes it
   without moving the player.
9. Flashlight: the quick button switches it on and a finger drag moves the lit spot. The brightness of a 140 px box
   follows the beam, and in dev the beam's frame position matches the finger. A drag never navigates.
10. Fullscreen lost, as an iPad swipe-down would do: the next tap on the game goes back to fullscreen without moving
    the player.
11. Settings: the jump-scare switch turns off, is persisted and is seen by the game. No Latin letters.
12. Reload: the title offers 继续. Continue restores the view, the flashlight, the settings and the story flags, and in
    production the page is now controlled by the service worker.
13. 回到标题 in settings: back on the title, location sound stops. Continue again: same view, sound comes back.
14. Portrait shows the rotate overlay (请将设备横置); back to landscape removes it, still with no scroll.
15. No console errors and no failed requests, both checked throughout.
16. Slow network: a fresh context with images and video delayed by 3 s. The loading indicator covers the wait, then
    the first view renders.

Screenshots from the production run are in `docs/screenshots/smoke-prod-NN-<step>.png`. The dev run's near-identical
ones go to `$TMPDIR/dorm7-smoke` unless `SMOKE_SHOTS=all`. Film grain makes each PNG about 0.6 MB, even palettised.

## What was fixed or changed during integration

No contract changes: `src/core/contracts.ts` and `src/content/schema.ts` are untouched. Cross-module edits, all small:

1. **The service worker precached the dev tools.** `vite.config.ts`: `app/dev-*.js` / `app/dev-*.css` were added to
   workbox `globIgnores`. Players no longer download the 81 KB dev chunk; `?dev` still lazy-loads it on demand.
2. **Fragile content import.** `src/content/loader.ts` now uses `import.meta.glob(..., { import: 'default' })`, so the
   loader gets plain JSON whatever Vite's `json.namedExports` setting is. The core agent's `namedExports: false`
   stays: it keeps the bundle from duplicating every top-level key.
3. **`showLoading` was never called.** On a cold start over a slow connection the screen stayed black after the
   title with no feedback. `src/core/game.ts` now shows the UI's loading indicator if the first picture of a
   session takes more than 700 ms, and always hides it. Fast loads never flash it.
4. **Title warm-up.** New `Game.warm()`, called by `src/core/bootstrap.ts` when the title appears, preloads the first
   picture (the saved view, else the start view) while the player reads the title.
5. **Accidental fullscreen exit on iPad.** In Safari, a swipe down from the top edge, easy to do while dragging the
   beam, leaves element fullscreen. `bootstrap.ts` now re-requests fullscreen on the next tap on the game surface. It
   stops after the player has left fullscreen 3 times, and never runs in standalone (home-screen) mode.
   `PlatformHelpers` gained an optional `isFullscreen()`, which `src/main.ts` passes from `src/ui/platform.ts`.
6. **UI sounds never played.** `ui_flashlight` and `ui_phone` are defined in content but nobody played them.
   `game.ts` now plays them when the flashlight actually switches and when the phone opens, only if the content
   defines them.
7. **Dev minute jump.** `src/core/devhooks.ts` gained the optional `setMinute(m)` the dev agent asked for. Forward
   moves fire minute and chapter triggers; backward moves re-enter the earlier chapter. The Jump panel picks it up
   automatically.
8. **Content-check noise.** `scripts/lib/integrity.ts` exports `ENGINE_SOUND`. The ids the engine plays by name
   (`heartbeat`, `player_breath`, `ui_flashlight`, `ui_phone`, `step_*`, `ir_*`) no longer warn as unused; other
   unused sounds still do.
9. **Two sets of `@font-face` rules.** `src/ui/styles/fonts.css` hard-coded the sample's five font files, and
   `src/core/fonts.ts` generated them again from `game.hands`. The UI copy was removed, so the content-generated
   rules are the only source and keep the UI's `font-display: block`. The CSS font stacks stay. `tests/pages/ui.tsx`
   now installs the fonts like the game does.
10. **English boot errors.** The fatal start-up panel (`bootstrap.ts`) now leads with a Chinese headline for the
    player, with the technical detail below it.
11. **Agreed meaning of `ui:menu`.** The UI's menu button opens settings, and settings' 回到标题 emits `ui:menu`, which
    core treats as save and return to the title. No code change: the two modules already agree, and the smoke test
    covers it.

New tests: `tests/e2e/smoke.mjs` (browser) and `tests/e2e/integration.test.ts` (8 unit tests). They cover the UI
sounds, `ENGINE_SOUND`, `setMinute`, the default-export loader, the loading indicator timing, the warm-up, and the
font rules.

## Other things exercised (exploratory, not in the smoke test)

- **Missing assets.** The door transition, the corridor still, the corridor ambience, the PA voice file and the
  locker clip were all made to return 404:
  - the locker clip is skipped and the close-up still opens;
  - the subtitle still shows without the voice;
  - the exit falls back to a walk and arrives in about 2.4 s;
  - the corridor shows the neutral dark texture, and the player can keep turning.

  The only console errors are the browser's own 404 lines; every module logs a single warning. The renderer
  retries a failed image after a delay, by design, so a missing file is requested again now and then.
- **Navigation soak.** 8 door round trips: at most 3 videos with a source, a steady 61 MB of textures, no errors.
- **Title flow.** Quit to the title and continue, then quit again and start a new game (two taps to confirm). The new
  game resets the clock, flags and chat.

## Remaining known issues

- **Headless rendering.** Chromium uses software WebGL here (10–20 fps), so auto quality settles on low or medium.
  Performance numbers mean nothing until they're measured on an iPad.
- **Limited route.** The sample content has no choice, trace, CCTV, jump scare or ending. Those paths are covered only
  by the module suites (UI browser suite, core unit tests with stubs and the headless story runner). Extend the smoke
  route when the real content lands.
- **Warm-up for 继续.** It resolves the saved view against a fresh state. If a variant changes that view's still, one
  wrong picture is preloaded; it's evicted by the LRU and does no other harm.
- **Carried over from the module reports:**
  - **Audio:**
    - if Safari closes the audio context, the game goes silent;
    - streamed sounds ignore `delay`;
    - the placeholder heartbeat and breathing files decode to about 7 MB each. Real loops should be short and mono.
  - **Render:** the DOM fallback has no parallax, no ambient mask, and its loop isn't lit inside the beam.
  - **UI:**
    - the incoming-call screen is visual only;
    - after 继续, kept documents reopen from the notes app as plain text until the story opens them again.
  - **Core:** a long non-cutscene sequence delays the events queued behind it.
  - **Dev tools:** areas under a dev panel can't be hit-tested.
- **Low Power Mode.** The renderer lets pooled videos play inside the first four gestures, but only the elements that
  have a source at that moment.
- **When the full content lands:**
  - run `npm run placeholders -- --prune` and `npm run fonts`;
  - rerun `node tests/e2e/smoke.mjs`.

## Needs a real iPad to verify

- **Fullscreen:**
  - the start tap enters element fullscreen: unprefixed on iPadOS 16.4+, `webkitRequestFullscreen` on older versions;
  - the swipe-down exit, and re-entry on the next tap;
  - the motion-permission prompt in the same gesture doesn't cancel fullscreen;
  - when not in fullscreen, Safari's left-edge back swipe can leave the page. This can't be prevented from the page.
- **Home-screen install:**
  - standalone launch with the black-translucent status bar and safe areas;
  - icons, and the launch screen (there are no `apple-touch-startup-image` files yet);
  - offline replay: app shell precached, media cached on first play, video served from the cache with range requests.
- **Audio:**
  - unlock on `touchend`;
  - the silent switch with `audioSession.type = 'playback'`;
  - interruptions: calls, Siri, Control Center, lock screen, unplugging headphones;
  - HRTF quality.
- **Video:**
  - WebGL2 textures from hidden `<video>` elements: WebKit may pause videos it thinks are invisible;
  - no black frame on real transitions;
  - the cost of uploading 1440×1080 frames on an A12;
  - HEVC selection;
  - Low Power Mode refusing autoplay.
- **Memory:** a 90-minute soak, the texture budget (about 160 MB), at most 6 video elements, no tab reloads under
  pressure.
- **Performance:** auto quality on an A12 iPad compared with M-series iPads, 120 Hz ProMotion, and the 2732 px
  backing store on the 12.9-inch Pro.
- **Wake lock:** the native API (iOS 18.4+ in home-screen apps), and the keep-awake video fallback on older systems.
- **Orientation:** rotating while in fullscreen, Split View and Stage Manager windows. A narrow window shows the
  rotate overlay.
- **Input and text:**
  - trackpad, mouse and Apple Pencil;
  - three-finger system gestures alongside the dev tools' three-finger tap;
  - the subset handwriting fonts in Safari.
