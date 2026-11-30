# Testing on a real iPad

A checklist for the developer. Automated tests cover the logic, every ending route (headless) and an iPad-sized browser smoke test, but not real hardware: audio routing, Safari quirks, memory and touch feel only show on the device. Use headphones.

URL: https://849338615.github.io/Game1/ (add `?dev` for the jump tools)

## 1. Install and full screen
- [ ] Safari → Share → **Add to Home Screen**. The icon and the name 应到六人 appear.
- [ ] Open it from the Home Screen: no Safari bars, nothing under the status bar or the Home indicator, the picture fills the screen.
- [ ] In Safari (not installed): the title's 全屏 button works, or hides itself where Safari has no full screen.
- [ ] Nothing scrolls or bounces when you drag anywhere; no double-tap zoom; no text selection or callout on a long press.

## 2. Rotation
- [ ] Portrait shows the rotate prompt 「请把设备横过来」 and the game pauses behind it.
- [ ] Back to landscape: the prompt leaves and the view is still right (both landscape directions).

## 3. Audio
- [ ] The first tap (开始 / 继续) starts the sound: ambience, then the radio at 23:00.
- [ ] Headphones: the 3D sounds sit where they should (the knock at the door is in front, the radiator to the right).
- [ ] **Silent switch / silent mode on**: decide whether audio should still play (Web Audio usually ignores it; voice lines must still play if the ambience does).
- [ ] Volume sliders in Settings change each bus; subtitles toggle works; every voice line shows a subtitle and audio-only cues show 〔caption〕 tags.
- [ ] Interruptions: take a call, open Control Center, lock the screen, switch apps. On return the game is paused or resumes cleanly, and the sound comes back (no silence until reload).
- [ ] Unplug the headphones mid-night: no crash; sound moves to the speaker.

## 4. Performance and power
- [ ] Transitions play smoothly (no black frames, no pop at the end of a walk), the flashlight follows the finger without lag.
- [ ] **Low Power Mode on**: still playable; quality 自动 drops gracefully; video loops still play.
- [ ] Play for 30 minutes without reloading (walk through every floor): no reload by Safari ("A problem repeatedly occurred"), no growing stutter. With `?dev`, the renderer stats stay flat.
- [ ] The screen does not dim or lock during long waits (wake lock or the keep-awake video).

## 5. Every ending
Use `?dev` → jump to skip, but play each ending's last hour by hand.
- [ ] **Ending 1** (照着写 the name, answer at 05:30, open the door): the trace accepts real finger writing; the ending text plays in full and 回到标题 appears.
- [ ] **Ending 2a** (counted absent three times): the erasure stages show (breath fog stops, chat drops you), the ending plays.
- [ ] **Ending 2b** (the name written, no answer at 05:30).
- [ ] **Ending 3 → the loop night**: the loop starts at 22:50 with the remembered notes; play the loop to ending 1.
- [ ] Jump scares **on**: exactly three, each once. Jump scares **off** (Settings): each has its quiet fallback and the night still works.

## 6. Saves
- [ ] Quit to the title from Settings mid-hour → 继续 restores the same view, hour, flags, notes and chat.
- [ ] Kill the app from the app switcher mid-hour → reopen → 继续 works.
- [ ] After an ending, the title offers a new night; endings seen are remembered.

## 7. Updating after a new deploy
The service worker caches the app shell; media are cached on first use.
- [ ] After `npm run deploy`, open the installed app: the new version loads on the second launch at the latest (close it fully from the app switcher and reopen).
- [ ] A saved night from the old version still continues (or is refused with a clear message if the save format changed).
- [ ] Offline after one full play: the app opens and plays rooms already visited.

Write down any problem with the iPad model, iPadOS version, the hour and view (with `?dev` the HUD shows them) and a screenshot.
