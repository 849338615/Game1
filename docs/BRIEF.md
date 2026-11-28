# Original brief (verbatim from the user, 2026-11-28)

I want to build a single-player, first-person, point-and-click Chinese horror game set in a school dormitory, played on iPad. Read this whole brief, ask me anything that's unclear, then propose a plan before writing code.

## The experience
- Point-and-click exploration through photographic scenes: tap to turn, tap doorways to move, tap objects to inspect. Like the realistic haunted-house click games, but much darker.
- Everything visual must look like real photography, and every scene should feel alive with real motion. No 3D engine, no 3D models.
- Simple controls. No combat, no inventory puzzles that need a guide, no game over screens.
- Horror comes from story, wrongness, dread, and sound. Slow burn, rising pressure, almost no release. Jump scares are rare (3 in the whole game at most) and earned.
- One night, about 60 to 90 minutes, autosave.
- Fully Chinese: all UI, notes, chat messages, voice and subtitles in Simplified Chinese. No English anywhere in the game.

## Setting
A county boarding high school (县城寄宿高中) in northern China, deep winter. Dorm Building 7 is an old six-floor block scheduled for demolition. It should feel painfully real to anyone who lived in a Chinese dorm: 上床下桌 iron bunks with privacy curtains (床帘), thermos flasks, buckets and wash basins under beds, slippers lined up by the door, clothes hung on the balcony that look like people at night, a 水房 with a long row of taps and one cracked mirror, squat toilet stalls, green 安全出口 signs, 熄灯 at 23:00, the 宿管 office by the entrance with a roll call book and an old CCTV monitor, red banners about the 高考, a chained and sealed 4th floor with faded 封条.

For tone only, think 烟火 (Firework), 港诡实录, Detention, and P.T.'s looping corridor. All content must be original.

## Story
You are 周宁, a 高三 student who stayed at school over winter break for extra classes. Five roommates are still in room 302. After lights out, the PA crackles on and the 宿管 calls roll for your room. Six names answer. There are only five of you.

Backstory you uncover through notes, records, the chat app, CCTV, and the building itself: in the winter of 1999 a girl named 许静 lived in room 302. She was marked absent during a late-night bed check, the building doors were locked as usual, and she was found the next morning outside the locked entrance, frozen. The school removed her from every record to protect its ranking. The 宿管 on duty that night kept working here for 20 years. 许静 is still waiting to be counted.

The horror is human as much as supernatural: indifference, pressure, a system that erases people. No gore, and no suicide or self-harm anywhere in the story.

Endings:
1. Find 许静's real record and write her name back into the roll call book before the 05:30 wake-up bell. She is counted and the night ends.
2. Follow a false rule and you take her place: in the morning, nobody remembers you, and your name is gone from the roll call.
3. (Optional) A loop ending where the night restarts with small changes.

## Dorm rules (core mechanic)
At the start you find a laminated 宿舍守则 taped inside your locker. Some rules are real, some were added later in different handwriting, and some contradict each other. Working out which are true is the heart of the game. Example rules to build on:
1. 熄灯后不要拉开任何人的床帘。
2. 宿管凌晨两点不会查寝。如果有人敲门说是查寝，不要开门。
3. 水房的镜子里只能有一个人。
4. 如果室友叫你一起去厕所，先数一数床上有几个人。
5. 不要去四楼。
6. 听到有人叫你的全名，不要答应。
Breaking a rule changes the story and triggers consequences, never a game over.

## Structure
The night advances by hour, shown on the player's phone clock: 23:00 熄灯, 00:00, 01:00, 02:00 (the fake bed check), 03:00, 04:44, 05:30 起床铃. Each hour changes the building: new sounds, new image variants, rooms opening or locking.

Locations (about 10 to 12): room 302, the corridor (which sometimes loops), 水房, toilets, stairwell, 宿管 office with CCTV, balcony, laundry area, the sealed 4th floor, room 414, basement storage with stacked old bunks, the rooftop.

## Atmosphere techniques
- Revisits matter: swap in near-identical variants where something has changed. An extra pair of slippers by the door. A sixth toothbrush cup in the 水房. Wet footprints. One more curtain closed than before. A figure at the edge of the frame that's gone the next time you look.
- Phone flashlight: dark views are shown with a draggable flashlight circle that reveals a lit version of the same scene (two layers per view, masked together). Some details only show up in the light.
- The phone also shows the time and a generic chat app (no real brand) with the class group chat, which gets messages from an account that was deleted in 1999.
- CCTV in the 宿管 office shows the corridors live, sometimes showing you somewhere you aren't.
- Never fully show 许静. Glimpses, reflections, shapes behind curtains.
- On top of the video: film grain, vignette, cold breath in the air, slight gyroscope parallax (ask for iOS motion permission).
- Minimal UI: phone, notes, and settings. Hotspots invisible, with a hint toggle. Handwriting-style Chinese font for notes (LXGW WenKai or another open-licensed font), subset to keep files small.

## Motion (scenes must feel alive)
Every view should be a living photograph, not a frozen still. Use real video built from the photos, not 3D:
- Ambient loops: each view has a seamless looping video of its own motion. Clothes swaying on the balcony, bare trees and grass moving in the wind outside the window, a curtain breathing near a cracked window, fluorescent tubes flickering, steam from a thermos, dust drifting in the flashlight beam, snow falling past the rooftop door. The loop's first and last frames must match exactly so it never visibly jumps.
- Transition clips: moving between views plays a short first-person video. Walking down the corridor, the door physically swinging open as you go through, climbing the stairwell, turning to look behind you. Each clip starts on the exact frame of the current view and ends on the exact frame of the next view, so it hands off seamlessly.
- Interaction clips: inspecting things plays motion too. A locker door creaking open, a bunk curtain being pulled aside, a drawer sliding out, a page turning, the phone being lifted.
- Story motion: some clips only play at certain hours or story states. A curtain that moves on its own, a door that's slightly more open than last time, a figure crossing the end of the corridor in the background of an otherwise normal loop.
- Fallback layer: if a view has no video yet, run a 2.5D depth-map parallax on the still (slow camera drift and gyroscope response) so nothing is ever completely static.
- Every clip has synced sound cues (door creak, hinge, footsteps, wind gust) defined with timestamps in the data files, played through the spatial audio engine and not baked into the video.

## Sound (the most important system)
Sound should carry at least half of the horror. Build a real audio engine, not just background tracks:
- Web Audio API with HRTF PannerNode positioning. Every sound has a direction relative to the current view, so turning changes where things are heard. Headphones required; say so on the title screen.
- Per-space reverb using ConvolverNode impulse responses: small dorm room, long tiled corridor, echoing 水房, concrete stairwell, open rooftop.
- Occlusion: sounds behind doors or walls are low-passed and quieter, and they open up when you open the door.
- Layered ambience per location and per hour: fluorescent tube buzz, radiator and pipe knocking, a dripping tap, wind through a broken window, winter wind on the balcony, distant dogs, the building settling.
- Scheduled random one-shots with min and max intervals and no repeats: a bunk creaking above you, curtain rings sliding, slippers shuffling past the door, a thermos cap unscrewing, footsteps on the sealed 4th floor, a basketball bouncing on the empty court at 3am, a phone ringing in the empty 宿管 office.
- Roommate breathing behind their curtains, and one curtain where the breathing doesn't match anyone.
- Foley for every action: door handles, locks, keys, the metal bunk ladder, paper, light switches, the phone, the flashlight click, footsteps that change with the floor surface.
- PA system: crackle, feedback, the roll call voice, and an original broadcast-exercise-style music track that plays at the wrong time of night.
- A dynamic tension system driven by story state and how long you stay in one place: ambience thins out, then drops into near silence before major beats. A faint heartbeat and the player's own breathing rise with tension.
- Chinese voice lines: 宿管 roll call, roommates talking in their sleep, whispers that call 周宁's full name, 许静's voice at the very end.
- iPad handling: unlock audio on the first tap, stream long ambience beds instead of decoding them all into memory, lazy-load per location, and handle Safari audio quirks.

## Tech
- TypeScript + Vite, no game engine. PWA that runs full screen from the home screen, locked to landscape, no zoom or bounce scrolling, Screen Wake Lock on.
- 4:3 landscape stills (2732x2048 source, served as WebP).
- Video playback: muted, playsinline, H.264 or HEVC MP4 sized for iPad. Preload the transition clips for every exit from the current view so moves feel instant. Swap between loop, transition, and the next loop with no flash or black frame. Keep a memory budget so Safari doesn't drop videos, and unload clips for distant locations.
- All content in data files. For each view: its still, ambient loop, exits with transition clips, hotspots as % coordinates, interaction clips, flags, story-state and hour variants, sound placements (direction, distance, space, occlusion), sound cue timestamps, and voice lines with subtitles. I should be able to swap any image, clip or sound without touching engine code.
- Dev mode: hotspot editor (drag to draw, copy JSON), a sound placement view that shows where each sound sits around the player, a jump-to-hour menu, and a flag inspector.
- Settings: master, ambience, effects and voice volume, subtitles on/off, jump scares on/off.

## Assets
You can't make photos, video, or audio, so:
- Generate placeholders so the game is fully playable before real assets exist: dark frames labeled with the filename, placeholder clips (a simple crossfade or zoom between the two stills), and placeholder tones.
- Write assets/SHOTLIST.md listing every image: ID, filename, location, angle, hour, which images must match each other, the dark and lit versions, variants, and a complete image-generation prompt. All prompts share one style block: real photograph, Chinese county school dorm, night, harsh fluorescent or phone flashlight only, high-ISO grain, worn paint, cold color, no CGI look.
- Write assets/VIDEOLIST.md listing every clip: ID, filename, type (loop, transition, interaction, story), duration, start frame and end frame (by SHOTLIST ID), what moves, and a complete image-to-video prompt. Transitions must use first-frame and last-frame conditioning so they match the stills exactly.
- Write assets/AUDIOLIST.md listing every sound: ID, filename, loop or one-shot, location, a description, Freesound (CC0) search terms, and a generation prompt. Voice lines include the full Chinese script with direction notes.
- Real files drop in with the same filenames, no code changes.

## Asset budget
Assets will be generated with paid credits, so design the SHOTLIST, VIDEOLIST and AUDIOLIST to need as few unique assets as possible:
- Reuse aggressively. Dorm doors, corridors and rooms on different floors look nearly identical, so one door-opening transition, one corridor walk, and one stairwell climb can serve many locations.
- Coming back through a door plays the forward clip reversed or uses a matching reverse view, not a new clip.
- Ambient loops are 3 to 5 seconds and can ping-pong (play forward then backward) when the motion allows.
- Only views with meaningful motion (wind, curtains, flicker, story moments) get video. Everything else uses the depth-map parallax fallback.
- Story variants are listed as small edits to an existing image (add slippers, open a curtain), not new shots.
- Mark every asset as Essential or Nice to have, and show the totals per type (stills, edits, loops, transitions, sounds) so I can cut before generating.
- Prefer CC0 sounds for generic foley and ambience; list only unique sounds and Chinese voice lines for generation.

## Build order
1. Full story outline, hour-by-hour beat sheet, rules (which are true and which are false), location map, scare schedule, and asset totals for my approval.
2. Engine with placeholders: navigation, video loops and transitions, flashlight, phone, 2 locations.
3. Audio engine: spatial audio, reverb, occlusion, ambience layers, one-shot scheduler, tension system.
4. All content, hour by hour.
5. Polish, plus an iPad Safari testing checklist.
