# Decisions and production constraints

These come from the Q&A with the user (2026-11-28) and from the orchestrator. Treat them as binding unless a note says "suggestion".

## 1. The user's answers

1. **Head count.** Room 302 tonight holds 5 people in total: 周宁 plus 4 roommates. It is a 6-bed 上床下桌 room. One bed is bare and unclaimed: it was 许静's bed. When six voices answer roll call, one voice is too many.
2. **Girls' dormitory.** Building 7 is a girls' dorm and 周宁 is a girl. The 宿管 is a woman, and all roommates and voices are female.
3. **Tonight is January 2019,** during winter-break 补课 for 高三. The 宿管 who was on duty the night 许静 died (winter 1998–99) is on duty again tonight. It is her last winter: Building 7 is demolished after the break and she retires. She is the living face of the cover-up. The player hears her on the PA and finds traces of her in her office (warm tea, the radio on, her coat), but never sees her clearly. She is never a monster or a jump-scare villain; she is human horror. Era details: smartphones (2019), a generic chat app with no real brand, a 4G signal that drops in places, coal or district heating with radiators.
4. **Assets.** Build placeholders plus SHOTLIST, VIDEOLIST and AUDIOLIST, with prompts that work in any tool. Later, with the user's OK for each batch, assets may be generated through the Magnific connector in this session. Asset lists name the recommended Magnific model per asset type and estimate credits.

## 2. Magnific pricing (exact quotes, 2026-11-28; balance about 465,700 credits)

| Asset | Model | Credits |
|---|---|---|
| Still, 4K, 4:3 (covers the 2732x2048 source) | Nano Banana 2.1 | 145 |
| Image edit of an existing still, 4K | Nano Banana 2.1 + 1 reference | 145 |
| Image edit at 2K (for close-ups and documents) | Nano Banana 2.1 + 1 reference | 65 |
| Depth map | images_depth_map | 5 |
| Video, Seedance 2.5, 1080p, 4:3, with first and last frame | per second 790; **4 s = 3,160**; 5 s = 3,950 | |
| Video, Seedance 2.5, 720p | per second 440; 4 s = 1,760 | |
| Video, Seedance 2.0 Fast, 720p | per second 235 | |
| Video, Seedance 2.0 Mini, 720p | per second 140; 4 s = 560 | |
| Video, MiniMax H3 Max, 768p, first and last frame, 4:3 | 5 s = 400 (minimum length 5 s) | |
| Chinese TTS line (ElevenLabs voices) | about 6 per short line | |
| Sound effect, 5 s | 25 | |
| Music, 90 s | 1,800 | |

Limits: Seedance clips are at least 4 s and MiniMax clips at least 5 s. Kling has no 4:3, so use Seedance or MiniMax for 4:3 first and last frame clips. The catalog's Chinese voices skew young and some have Taiwanese accents. A northern middle-aged or elderly 宿管 voice will need careful voice choice, voice changing, or voice cloning from a consenting actor. Flag this in the voice lines.

**Implication: video is more than 90% of the credit cost.** Stills, edits and audio are almost free next to it. The budget lever is the number of generated video clips, then their resolution. Suggested tiers: draft every clip once at MiniMax H3 Max (400) to check motion and frame matching. Finals for hero clips at Seedance 2.5 1080p (3,160 per 4 s). Subtle loops at Seedance 2.5 720p (1,760), optionally composited only inside a masked region of the 4K still (see 3.6).

## 3. Free production techniques (0 credits): design the asset plan around them

1. **Turning within a location** is procedural in the engine: a whip pan with directional blur and slide between the two stills, plus cloth and footstep foley. Generated turn clips are reserved for story moments, such as the brief's "turning to look behind you" in the looping corridor.
2. **Reversed clips and ping-pong loops** are rendered with ffmpeg at build time. A reversed walk reads as stepping backwards, so reversal suits backing out of a close-up, stepping back, or a door closing. Entering a room from the corridor should use one generic "corridor → through a dorm door" clip shared by every room door, because all doors look alike. Closing the door behind you is a sound cue.
3. **Retiming** happens at build time: a 4 s generation becomes a 1.8–3 s transition.
4. **The flashlight's dark layer** is derived by default from the lit master in the shader: crushed blacks, cold tint, and a mask for ambient light such as the window, the exit sign, or the CCTV glow. A separate "dark" edit is used only where the ambient light really differs. **Details visible only in the light** (writing, footprints, a face in the grain) are small edits of the lit master.
5. **Depth maps** cost about 5 credits each, or can be made locally. They are not a budget item.
6. **Masked loop regions** (an engine feature): an ambient loop can be limited to a feathered rectangle, such as a window or a curtain, and composited over the full-resolution still. This lets cheaper 720p loops look sharp and keeps the rest of the frame stable.
7. **Shared geometry.** Floors 2, 3, 5 and 6 share the same corridor and stairwell views. The 4th floor is edits of the same views (封条, chains, dust, dead lights). Room 414 can be a variant of 302's views in the 1999 state (old 上下铺, wooden desks), or edits of them. Story variants are always edits.
8. **Story-critical Chinese text is never baked into a generated photo,** because generators garble Chinese characters. Rules sheets, the roll call book, records, notes and chat logs are rendered by the engine: HTML text in handwriting or print fonts, on a paper or ledger texture or on a blank surface in the photo through a perspective transform. Banners and signs in photos can carry generated text, but nothing critical depends on them.
9. **Audio.** Generic foley and ambience come from CC0 libraries. Generate only unique sounds, the PA music, and the Chinese voice lines. Reverb impulse responses are procedural in the engine (0 cost); CC0 impulse responses are optional upgrades.
10. **UI elements are not photo assets:** the phone, the chat app, the clock, notes and the document reader are HTML/CSS. A few small textures (paper, ledger, laminated sheet) count as stills.

## 4. Fixed design constraints (from the brief)

- One night: 23:00 熄灯, 00:00, 01:00, 02:00 (the fake bed check), 03:00, 04:44, 05:30 起床铃. Play time is 60–90 minutes, with autosave.
- At most 3 jump scares, each earned. With jump scares off, each is replaced by a non-startle version of the same beat.
- No game over. Endings 2 and 3 are story endings, not fail screens. Suggestion: ending 3 (the loop) is what happens when 05:30 arrives without the conditions for ending 1 or 2, so it works as a soft retry that keeps knowledge.
- Never fully show 许静.
- No gore. No suicide or self-harm, stated or implied. 许静's death must read unambiguously as being locked out in the cold, caused by rules, a bed check and institutional indifference. Her reason for being outside must be innocent and clear.
- All in-game text is Simplified Chinese. Dev tools are not part of the game and may be in English.
- All content is original. The tone references (烟火, 港诡实录, Detention, P.T.) must not be copied.
- The player uses an iPad in landscape, by touch, with headphones.

## 5. Definitions for the view graph and asset counts

- **Location:** a place, such as 302, the 3rd-floor corridor, or the 水房.
- **View:** one camera direction inside a location, backed by one lit-master still. A location has 1–4 views. Turning between views is procedural (3.1).
- **Exit:** a link from a view to a view in another location. It plays a transition clip, which can be shared, reversed or retimed.
- **Close-up:** a still for an inspected object, such as the inside of the locker, the roll call book, or the CCTV monitor. An interaction clip, such as a locker swinging open, is optional and is marked Essential only when it matters to the story.
- **Variant:** an edit of a still for an hour or story state.
- **Loop:** an ambient video for a view (4 s generation, possibly ping-pong, possibly a masked region).
- **Story clip:** a one-off motion beat, such as a figure crossing the end of the corridor or a curtain moving on its own.
- **Totals categories:** new stills, edits, depth maps, loops, transitions, interaction clips, story clips, CC0 sounds, generated sounds, voice lines (count and total characters), music. Each is marked Essential or Nice to have, with estimated Magnific credits.
