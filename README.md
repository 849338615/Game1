# 应到六人 · 大寒点名

A first-person, point-and-click Chinese horror game for iPad, in Simplified Chinese. It runs as a full-screen web app (PWA).

**Play:** https://849338615.github.io/Game1/ (on an iPad: Share → Add to Home Screen, then open it from the Home Screen for full screen). Headphones are strongly recommended.

On the night of 大寒, 周宁 lies awake in room 302 of Building 7, the old girls' dorm, the winter before it is torn down. At 23:00 the 宿管 calls the roll over the PA. Five girls live in 302. Six voices answer 到. Between 23:00 and 05:30 the building replays a night from 1999, hour by hour. Three endings, plus a loop night that remembers what you learned. 60–90 minutes. No game over, three earned jump scares (they can be switched off), a great deal of silence.

## Controls

| Do | How |
|---|---|
| Look at / use something | Tap it |
| Turn left / right | Tap the left or right edge of the screen |
| Turn around | Tap the bottom-centre strip |
| Leave a close-up | The back arrow at the bottom centre |
| Flashlight | The button bottom right (or the phone's flashlight app). Drag to move the beam |
| Phone (chat, notes, flashlight) | The phone button bottom right |
| Answer a roll call / make a choice | Tap one of the buttons when they appear. Staying silent is also a choice |
| Settings | The menu button, top right: volumes, subtitles, jump scares (惊吓镜头), show interactive areas (显示可互动区域), motion parallax, quality, full screen, back to title |

The game saves on its own. 继续 on the title screen continues the night where you left it.

## Dev mode

Add `?dev` to the URL (`…/Game1/?dev`). It installs `window.__dorm7` (state, flags, clock, jump to any view or hour, tap emulation) and a dev overlay (toggle with the backtick key on a keyboard):

- **jump**: any location, view or hour
- **flags**: read and set story flags
- **hotspots**: draw and edit hotspot / exit areas over the real picture, copy them as JSON
- **radar**: the 3D audio sources around the listener
- **assets**: which assets are real or placeholder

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

## How it is built

- `src/`: the engine. TypeScript, Preact UI, WebGL2 compositor (cover-fit 4:3 stills, depth parallax, a dark layer revealed by the flashlight, region loops, procedural snow / dust / steam / frost / tube light, CCTV), a Web Audio engine (HRTF 3D sources, occlusion, ducking, voice lines with subtitles), and a data-driven story engine (triggers, conditions, actions, timers, the beats clock).
- `content/`: the whole game as JSON: locations and views, story triggers per hour, documents, chat, voice lines, sounds and clips. `docs/CONTENT_GUIDE.md` is the authoring reference.
- `docs/`: `DESIGN.md` (story and rules), `WORLD.md` (the building), `CONTENT_PLAN.md` (the ID registry), `ENGINE_ADDITIONS.md`, `CONTENT_ISSUES.md` (review log), `IPAD_TESTING.md`.
- `tests/playthroughs/`: scripted routes run headless against the real content in `npm test`.

### Asset pipeline

Stills, depth maps, video clips, sounds and voice lines were generated once and are recorded in `assets/manifest/{images,video,audio}.json` (prompt, model, creation id). The raw files live in `assets/src/assets/` (git-ignored); the game files in `public/assets/` are committed.

`npm run assets:build` turns raw files into game files: WebP 2048×1536 stills, H.264 clips, normalised AAC audio. It also builds the derived files from existing raws only: retimed, trimmed, graded and seam-blended loops, close-up crops (`assets/crops.json`, `npm run assets:crops`), retouched stills and clips (`scripts/lib/retouch.ts`), composite variants, footsteps cut from longer recordings, and voice pre-rolls. It is incremental: a second run rebuilds nothing. See `docs/ASSET_CONVENTIONS.md`.

## Credits

Fonts, all under the SIL Open Font License 1.1, subset to the game's characters (`npm run fonts`):

- Noto Serif SC (Google, Adobe): print, the book
- LXGW WenKai 霞鹜文楷 (LXGW)
- Long Cang 龙藏体, Ma Shan Zheng 马善政楷书, Zhi Mang Xing 志莽行书, Liu Jian Mao Cao 刘建毛草 (Google Fonts)
- Xiaolai SC 小赖字体 (LXGW)

The images, video, sound effects, music and voices were generated for this game.
