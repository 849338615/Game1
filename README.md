# 应到六人 · 大寒点名

A first-person, point-and-click Chinese horror game for iPad, in Simplified Chinese, also fully playable on phones held sideways (landscape). It runs as a full-screen web app (PWA).

**Play:** https://849338615.github.io/Game1/ (on an iPad or iPhone: Share → Add to Home Screen, then open it from the Home Screen for full screen; iPhone Safari has no full-screen mode of its own, so the title screen shows that hint instead of a 全屏 button. On Android Chrome the first tap on 开始 goes full screen and locks landscape). Headphones are strongly recommended.

On the night of 大寒, 周宁 lies awake in room 302 of Building 7, the old girls' dorm, the winter before it is torn down. At 23:00 the 宿管 calls the roll over the PA. Five girls live in 302. Six voices answer 到. Between 23:00 and 05:30 the building replays a night from 1999, hour by hour. Three endings (the second in two variants), plus a loop night that remembers what you learned. 60–90 minutes for a first night, 25–40 for a loop night. No game over, three earned jump scares (they can be switched off), a great deal of silence.

## How to play

A new night opens with a few black title cards (tap to move on after a second) and starts at 22:50 in room 302. Look around, read the 宿舍守则 and everything else you find, and keep an eye on the phone: the group chat, the teacher's messages and your notes (备忘录) carry half the clues. Time moves as you act (each walk, close-up and idle minute), and each hour the building asks something of you: answer the roll, be in bed for the check, decide whether to open a door or answer a voice. Some of the rules are true and some were planted; the pencil marks (真 / 假 / ？) and the handwriting comparison (对照) in the document reader help you sort them. What you do decides who is counted at 05:30. You cannot die and there is no game over. Ending 3 sends you into a loop night that keeps what you learned (pencil notes, skips through hours you already solved).

## Controls

| Do | How |
|---|---|
| Look at / use something | Tap it |
| Turn left / right | Tap the left or right edge of the screen (the arrow markers at mid-height) |
| Turn around | Tap the 转身 pill at the bottom centre |
| Walk somewhere | Tap the marker on a doorway, corridor or stair (前进, 上楼, 下楼, 开门 …) |
| Leave a close-up | The 返回 button at the bottom centre |
| Flashlight | The 手电 button bottom right (or 手电筒 in the phone). Drag a finger to move the beam |
| Phone (chat, notes, flashlight) | The 手机 button bottom right |
| Read a document | Tap it to open; 用铅笔标记 marks a line 真 / 假 / ？, 对照 compares handwriting, 放下 closes it |
| Answer a roll call / make a choice | Tap one of the buttons when they appear. Staying silent is also a choice |
| Settings | The 菜单 button, top right: five volume sliders, subtitles (字幕), jump scares (惊吓镜头), interaction hints (常显互动提示: on = every marker always; off = navigation markers, object badges only on arriving or after a tap on empty space), motion parallax (体感视差), quality (画质: 自动 / 高 / 中 / 低), full screen, back to title (回到标题) |

The game saves on its own. 继续 on the title screen continues the night where you left it.

### On a phone

Hold the phone sideways (portrait shows 请把设备横过来). The picture keeps its 4:3 shape and leaves dark bars at the sides on most phones; the corner buttons move into them (菜单 top right, 手电 and 手机 bottom right, the clock top left, 返回 bottom left), clear of the notch / Dynamic Island and the Home indicator. The phone opens as a full-height panel on the right. Documents open at a reading size (the smallest handwriting at least 11 px): scroll with a finger, pinch to zoom, 整页 shows the whole sheet and 放大 goes back; the page arrows and the page count sit in the bottom bar, and a sideways swipe still turns the page. Pencil marks and 对照 work as on the iPad. The 照着写 sheet fills the screen so the writing box is big enough for a finger.

## Dev mode

Add `?dev` to the URL (`…/Game1/?dev`, or `http://localhost:5173/?dev`). It installs `window.__dorm7` (state, flags, clock, jump to any view or hour, tap emulation; see `src/core/devhooks.ts`) and a dev overlay in English. Toggle it with the small DEV button at the top left, a three-finger tap on the iPad, or the backtick key on a keyboard:

- **jump**: any location, view or hour
- **flags**: read and set story flags
- **hotspots**: draw and edit hotspot / exit areas over the real picture, copy them as JSON
- **radar**: the 3D audio sources around the listener
- **assets**: which assets are real or placeholder, plus renderer stats (fps, textures, texture MB, videos, quality)

Production players never download the dev chunk.

## Commands

```bash
npm install
npm run dev            # Vite dev server (http://localhost:5173/?dev)
npm run build          # check:content + tsc + vite build → dist/
npm run preview        # serve dist/
npm test               # vitest: engine, UI logic, tools, and 18 headless playthroughs (every ending and soft-lock route)
npm run check:content  # validate content/**.json (schema, references, unreachable views, Latin letters)
npm run assets:check   # every referenced asset exists and is real (add -- --release to fail on placeholders)
npm run deploy         # build and publish dist/ to the gh-pages branch (GitHub Pages)
node tests/e2e/smoke.mjs   # Playwright iPad smoke test against the dev server and the production build
```

`node tests/e2e/smoke.mjs` builds into `dist/` and starts its own servers on ports 5310 and 5311. To test servers that are already running instead (and leave `dist/` alone), pass `SMOKE_DEV_URL=… SMOKE_PROD_URL=…`; `--dev` / `--prod` run one half. The production run's screenshots go to `docs/screenshots/`. `npm run deploy` needs push access to the repository; GitHub Pages serves the `gh-pages` branch.

## How it is built

- `src/`: the engine. TypeScript, Preact UI, WebGL2 compositor (cover-fit 4:3 stills, depth parallax, a dark layer revealed by the flashlight, region loops, procedural snow / dust / steam / frost / tube light, CCTV), a Web Audio engine (HRTF 3D sources, occlusion, ducking, voice lines with subtitles), and a data-driven story engine (triggers, conditions, actions, timers, the beats clock).
- `content/`: the whole game as JSON: locations and views, story triggers per hour, documents, chat, voice lines, sounds and clips. `docs/CONTENT_GUIDE.md` is the authoring reference.
- `docs/`: `DESIGN.md` (story and rules), `WORLD.md` (the building), `CONTENT_PLAN.md` (the ID registry), `ENGINE_ADDITIONS.md`, `CONTENT_ISSUES.md` (review log), `IPAD_TESTING.md` (iPad and phone checklist).
- Phones: the UI switches to compact sizes below 500 px of height (`src/ui/logic/screen.ts`, the `max-height: 500px` sections of `src/ui/styles/*.css`) and reads the renderer's frame layout (`--frame-left` / `--frame-right` / `--frame-width` and `data-gutter` on `<html>`) to put the HUD into wide side gutters.
- `tests/playthroughs/`: scripted routes run headless against the real content in `npm test`.

### Asset pipeline

Stills, depth maps, video clips, sounds and voice lines were generated once and are recorded in `assets/manifest/{images,video,audio}.json` (prompt, model, creation id). The raw files live in `assets/src/assets/` (git-ignored); the game files in `public/assets/` are committed.

`npm run assets:build` turns raw files into game files: WebP 2048×1536 stills, H.264 clips, normalised AAC audio. It also builds the derived files from existing raws only: retimed, trimmed, graded and seam-blended loops, close-up crops (`assets/crops.json`, `npm run assets:crops`), retouched stills and clips (`scripts/lib/retouch.ts`), composite variants, footsteps cut from longer recordings, and voice pre-rolls. It is incremental: a second run rebuilds nothing. See `docs/ASSET_CONVENTIONS.md`. `npm run assets:check -- --release` must pass before a deploy. Generation is finished: fixes are made by processing existing files (ffmpeg, sharp), never by generating new ones.

On the device, the service worker precaches the app shell and fonts and caches media on first use, in caches named after a hash of `public/assets`: a deploy that changes any media file gets fresh media caches, and the old ones are deleted on the next launch (`src/core/mediaCache.ts`).

## Credits

Fonts, all under the SIL Open Font License 1.1, subset to the game's characters (`npm run fonts`):

- Noto Serif SC (Google, Adobe): print, the book
- LXGW WenKai 霞鹜文楷 (LXGW)
- Long Cang 龙藏体, Ma Shan Zheng 马善政楷书, Zhi Mang Xing 志莽行书, Liu Jian Mao Cao 刘建毛草 (Google Fonts)
- Xiaolai SC 小赖字体 (LXGW)

The images, video, sound effects, music and voices were generated for this game.
