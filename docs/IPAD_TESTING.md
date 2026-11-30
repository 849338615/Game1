# Testing on a real iPad (and phones)

A checklist for the developer. Section 8 covers phones in landscape. Automated tests cover the logic, every ending route (headless) and an iPad-sized browser smoke test, but not real hardware: audio routing, Safari quirks, memory and touch feel only show on the device. Use headphones.

URL: https://849338615.github.io/Game1/ (add `?dev` for the jump tools)

## 1. Install and full screen
- [ ] Safari → Share → **Add to Home Screen**. The black icon and the name 应到六人 appear (the name comes from `content/game.json` through `vite.config.ts`).
- [ ] The title screen in Safari shows the hint 「在分享菜单里选“添加到主屏幕”，就能全屏玩」; the installed app does not.
- [ ] Open it from the Home Screen: no Safari bars, nothing under the status bar or the Home indicator, the picture fills the screen.
- [ ] In Safari (not installed): the title's 全屏 chip works, or is absent where Safari has no element full screen. The first tap on 开始 / 继续 also asks for full screen.
- [ ] Swipe down from the top edge to leave full screen: the next tap on the game goes back to full screen; after the third exit the game stops insisting.
- [ ] Nothing scrolls or bounces when you drag anywhere; no double-tap zoom; no text selection or callout on a long press.

## 2. Rotation
- [ ] Portrait shows the rotate prompt 「请把设备横过来」 over everything, with no Latin text. The game is **not** paused behind it (sound, the story clock and timed choices keep going; a timed 04:44 call that runs out counts as the safe 不出声). Note it if that feels wrong on the device.
- [ ] Rotation lock on in Control Center while holding the iPad in landscape: the game stays in landscape.
- [ ] Back to landscape: the prompt leaves and the view is still right (both landscape directions).

## 3. Audio
### Unlock
- [ ] Nothing plays on the title screen before a tap. The first tap (开始 / 继续) unlocks audio: ambience at once, the radio and the roll call at 23:00.
- [ ] If the first sound is missing, any later tap must bring it (the engine retries on every touch).

### Headphones and the silent switch
- [ ] Headphones (wired and AirPods): the 3D sounds sit where they should (the knock at the door is in front, the radiator to the right); turning the view moves them.
- [ ] Unplug the headphones / take the AirPods out mid-night: no crash; sound moves to the speaker. Plug them back in: sound moves back.
- [ ] **Silent mode on** (side switch on older iPads, the bell in Control Center on newer ones): the engine sets `navigator.audioSession.type = 'playback'`, so on iPadOS 16.4 and later the game should still play every bus (ambience, effects, voices). On older iPadOS, Web Audio may be muted: check that voice lines and ambience are either both heard or both muted (never voices missing alone), and that subtitles still carry every line.
- [ ] Volume sliders in Settings change each bus; subtitles toggle works; every voice line shows a subtitle and audio-only cues show 〔caption〕 tags.

### Interruptions
Hiding the page (lock, app switch, Home) pauses the game clock, saves, holds all media and suspends audio; showing it resumes. An iOS audio interruption (call, FaceTime, Siri, alarm) leaves the context `interrupted`: the engine retries after 0.4 s, and otherwise on the next touch.
- [ ] Take a phone or FaceTime call mid-hour (call the iPad from another device), decline, then accept and hang up: sound returns within a second or on the next tap; no silence until reload; a looping video is still moving.
- [ ] Pull down Control Center (and Notification Center) during a voice line, then dismiss it: no stuck or doubled audio, the subtitle state is sane.
- [ ] Play music from another app, then return: the game's audio comes back (the other app may pause).
- [ ] Lock the screen for a minute, unlock: the game is where it was, the in-game clock did not run on, sound resumes.
- [ ] Switch apps during a transition clip and during the 04:44 real-time stretch: on return the clip finishes or the view is correct, nothing is black.

## 4. Performance and power
- [ ] Transitions play smoothly (no black frames, no pop at the end of a walk), the flashlight follows the finger without lag.
- [ ] **Low Power Mode on** (Settings → Battery): still playable. Safari caps animation at 30 fps, so quality 自动 may step down (check 画质 and, with `?dev`, the assets panel's quality); the picture stays sharp enough to read documents.
- [ ] In Low Power Mode, Safari may refuse to autoplay video: transition clips, window and region loops, CCTV feeds and the jump-scare clips must still play (the engine re-blesses media on every tap). Note any loop that stays frozen.
- [ ] Low battery (≤ 20%) and charging do not change anything visible.
- [ ] **Memory: play for 30 minutes without reloading**, walking every floor, opening documents and the phone, using CCTV and the flashlight. No reload by Safari ("A problem repeatedly occurred" / the page going white and restarting), no growing stutter, no sound dropping out. With `?dev`, the assets panel's renderer stats (textures, texture MB, videos) rise and fall with the views but do not keep growing; `window.__dorm7.rendererStats()` gives the same numbers from Safari's Web Inspector on a Mac.
- [ ] Repeat the 30 minutes on the oldest iPad you have (and with quality forced to 高).
- [ ] The screen does not dim or lock during long waits (wake lock or the keep-awake video).

## 5. Every ending
Use `?dev` → jump to skip, but play each ending's last hour by hand.
- [ ] **Ending 1** (照着写 the name, answer at 05:30, open the door): the trace accepts real finger writing; the ending text plays in full and 回到标题 appears.
- [ ] **Ending 2a** (erasure reaches 3 and the name is not written; quickest: answer 答到 to two of the 04:44 full-name calls, or choose 不出声 at 05:30): the erasure stages show (the door card blanks, breath fog stops, the chat drops you), the 查无此人 ending plays.
- [ ] **Ending 2b** (the name written in the book, then 不出声 at 05:30): the 「她被点到了。你没有。」 card and the whisper.
- [ ] **Ending 3** (the name never written, erasure below 3) → **the loop night**: the loop starts at 22:50 with the new pencil line on the rules and the remembered notes, without the opening title cards; the bed offers 躺下，等到下一个整点 for hours already solved. Play the loop to ending 1.
- [ ] Every ending ends with credits and 回到标题; the voice, the subtitles and the final text are in sync.
- [ ] Jump scares **on**: exactly three, each once. Jump scares **off** (Settings): each has its quiet fallback and the night still works.

## 6. Saves
- [ ] Quit to the title from Settings mid-hour → 继续 restores the same view, hour, flags, notes and chat.
- [ ] Kill the app from the app switcher mid-hour → reopen → 继续 works (the autosave is written a second after every move and when the page hides).
- [ ] A new game from the title with a save present needs a second tap (「再点一次，从头开始」).
- [ ] Settings (volumes, jump scares, hints, quality) survive a reload and a new night.
- [ ] After an ending, the title offers a new night; endings seen are remembered.
- [ ] Saves live in Safari's storage for the installed app (separate from Safari tabs). Deleting the Home Screen icon deletes them.

## 7. Updating after a new deploy
The service worker (`vite-plugin-pwa`, auto-update, `skipWaiting` + `clientsClaim`) precaches the app shell and fonts; stills, clips and sounds are cached on first use in caches named after a hash of `public/assets`. The running page is never swapped under the player: the launch that finds the new service worker still runs the old code, the next launch runs the new code. GitHub Pages may serve the old `sw.js` for up to 10 minutes after a deploy.
- [ ] After `npm run deploy`, wait 10 minutes, open the installed app, close it fully from the app switcher, reopen: the new version runs (check a changed string or picture; with Safari's Web Inspector, Application → Service Workers shows the new one active).
- [ ] If the deploy changed any media file (a retouched still keeps its file name), the new picture shows on the second launch, not the old cached one; Web Inspector → Storage → Cache Storage holds only one `dorm7-media-…` and one `dorm7-images-…` (the old ones are deleted about five seconds after launch).
- [ ] A saved night from the old version still continues. If the save no longer fits (a newer save version, or its view was removed), 继续 is simply not offered and 开始 starts a new night; there is no message.
- [ ] Offline after one full play: the app opens and plays rooms already visited.

## 8. Phones in landscape (iPhone, Android)
The game is laid out for the iPad; on a phone (any screen under 500 px tall in landscape) the UI switches to compact sizes, the picture keeps its 4:3 shape with dark side bars, and the corner buttons move into the bars when they are wide enough. Test at least one small phone (iPhone SE, 667×375) and one with a Dynamic Island (iPhone 15 / Pro Max), plus an Android phone.
- [ ] **iPhone Safari**: the title shows no 全屏 chip, only the hint 「在分享菜单里选“添加到主屏幕”，就能全屏玩」. Share → Add to Home Screen → the icon and the name 应到六人; opened from the Home Screen there are no Safari bars and no hint.
- [ ] **Android Chrome**: the first tap on 开始 / 继续 goes full screen and the screen stays in landscape when the phone is turned (orientation lock); the 全屏 chip is shown before that. Installed from Chrome's menu (添加到主屏幕 / Install app) it opens full screen in landscape.
- [ ] Portrait shows the rotate prompt; turning back to landscape (both directions, the notch on the left and on the right) restores the view.
- [ ] Nothing sits under the notch / Dynamic Island, the rounded corners or the Home indicator: 菜单 at the top and 手电 / 手机 at the bottom of the right bar, the clock at the top and 返回 at the bottom of the left bar (on the iPhone SE, whose bars are narrow, they stay in the corners over the picture). Every button is easy to hit with a thumb.
- [ ] Subtitles, chat banners and the choice buttons are readable and do not overlap the buttons; a four-option choice fits.
- [ ] The opening title cards and the hour cards: the sentence line fits and reads easily.
- [ ] The phone opens as a panel on the right: chat bubbles read without effort, the reply chips are big enough, notes (also the handwritten ones) are legible; 返回 in each app goes back up (there is no home bar); tapping the picture beside the panel closes it.
- [ ] Documents: the 宿舍守则 opens at reading size; the smallest pencil lines (程露's notes, 许静's faint lines) and the 仃 in 「响仃了也不要下楼」 are readable without zooming on the iPhone SE. Scroll with a finger; pinch zooms smoothly and the text is sharp after the pinch; 整页 shows the whole sheet, 放大 returns. Pencil marks (tap a line), 对照 (pick a sample, read the verdict) and the page arrows / swipes on the duty log and the red notebook (page count 1 / 21) all work.
- [ ] 照着写: the sheet fills the screen, the writing box is big enough to trace with a finger, 重写 works, and the name is accepted.
- [ ] Settings: every control is reachable (the sheet scrolls if the screen is very short); 回到标题 and 返回 are in the top row.
- [ ] The ending: heading, every line, the credits and 回到标题 fit without overlapping.
- [ ] In Safari with the bars showing (not installed), nothing at the bottom is cut off by the toolbar.

Write down any problem with the iPad or phone model, OS version, the hour and view (with `?dev`, the dev overlay's jump panel shows them; toggle it with the DEV button or a three-finger tap) and a screenshot.
