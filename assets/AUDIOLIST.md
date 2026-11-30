# AUDIOLIST: 《应到六人》 audio production list

Companion to ASSET_PLAN §5 (inventory), DESIGN §3, §9 and §12 (haunting logic, scares, the 70 lines), WORLD §4 (what plays where) and TECH_PLAN §5 (the audio engine). Paths and manifests follow ASSET_CONVENTIONS.md, which is binding.

**Status (polish round 3): generation is finished and the asset budget is closed.** Everything below was generated as listed except where a row says otherwise; later fixes are build-time cuts and pre-rolls of existing raws (§2.5, §3.3, `scripts/lib/derived-audio.ts`), never new generation. *Original status:* **the production list is complete. Writing it generated nothing.** Generation by the asset agents began on 2026-11-28. Their takes land in `assets/src/assets/audio/takes/` and `assets/src/assets/audio/vo/takes/`, with a take ledger at `vo/takes/ledger.jsonl`. An ID counts as done only when it has an entry in `assets/manifest/audio.json` **and** a valid raw file (§1.6). Prices were checked with `simulate_cost` on 2026-11-28 and re-checked at 23:45 UTC that day, when the balance was 462,314 credits: a 30 s SFX costs 150, a 5 s SFX × 3 takes costs 75, a 23-character Gemini line costs 6 and a Lyria 3 Pro piece costs 160. The catalogue was re-read with `audio_voices_list` at the same time and the casting in §3 still holds. Each batch still needs the user's OK before it runs (DECISIONS §1.4).

**What changed from ASSET_PLAN §5:**
- The 106 "CC0" sounds of §5.1 are **generated with Magnific SFX** instead, because this environment cannot reach CC0 libraries. All are Essential, one take each, priced at the SFX rate (5 credits per second; 25 per 5 s). Beds are 30 s, the generator's maximum.
- Two Essential footstep sounds are **added** for the 1999 echoes (`FS_1999_SLIPPERS`, `FS_1999_COTTON`): dry steps on cement and plaster, no echo. `FS_LEATHER_SHOES` and `FS_GIRLS_RUN` are used only in 1999 echoes, so they are specified dry on plaster too. One optional Nice bed is added (`AMB_TAPE_HISS`) in case the engine has no procedural tape hiss.
- The 19 `GS_` sounds of §5.2 are kept as approved (5 s, 3 takes, 75 each).
- Voice uses catalogue voices only (ElevenLabs and Google Gemini catalogue). Nobody is cloned. The voice-conversion estimate of §5.3 is replaced by a free ffmpeg treatment for 2019 韩, with a priced voice-change pass held as contingency.
- Measured prices are lower than the §5 estimates: TTS costs 2 credits per started 10 characters of input; Google Lyria 3 Pro music costs 160 per piece against 1,800 for a 90 s ElevenLabs piece.

## Credit summary

| Block | Items | Essential | Nice |
|---|---|---|---|
| Sounds: former CC0 set (106) + 2 added 1999 footsteps, 1 take each | 108 | 5,490 | — |
| Sounds: `GS_` set from §5.2 (5 s × 3 takes) | 17 E + 2 N | 1,275 | 150 |
| Sounds: added Nice bed `AMB_TAPE_HISS` | 1 | — | 150 |
| Voice: 71 lines, TTS with takes (X09 and X10 ×4, nine hero lines ×2) | 71 | 536 | — |
| Voice: X02 voice-change pass (~1 s) | 1 | 4 | — |
| Voice: casting audition (§3.4) | 5 clips | 30 | — |
| Music: M_EXERCISE (E) and M_END_THEME (N), 2 Lyria 3 Pro takes each | 2 | 320 | 320 |
| **Total** | | **7,655** | **620** |

Essential + Nice: **8,275** credits. ASSET_PLAN §5 had 6,759 Essential and 3,750 Nice for audio. Generating the former CC0 set adds 5,490; the measured music price (−3,280 Essential) and TTS price (−1,314, counting the dropped conversion estimate) absorb most of it. Contingency, spent only if needed, is listed in §5.

## 1. Delivery spec

### 1.1 Formats and paths

| | Raw (git-ignored) | Game file (committed, made by `npm run assets:build`) |
|---|---|---|
| Sound or music | `assets/src/assets/audio/<id lower>.<wav/mp3>` | `assets/audio/<id lower>.m4a` |
| Voice line | `assets/src/assets/audio/vo/<id lower>.<wav/mp3>` | `assets/audio/vo/<id lower>.m4a` |
| Extra takes (several per ID) | `assets/src/assets/audio/takes/<id lower>_t<n>.mp3`, `assets/src/assets/audio/vo/takes/<id lower>_t<n>.mp3` | none |

- **Exactly one raw file per ID.** Takes go in `takes/`. The chosen take is copied to the raw path unchanged (`.mp3`), or written there as `.wav` when it is processed (trimmed, sliced or treated).
- **Sample rate: 48 kHz.** Downloads are kept at whatever the provider sends (usually 44.1 kHz MP3). Processed raws are written as 48 kHz, 24-bit WAV. The build resamples everything to 48 kHz, the iPad's output rate.
- **Game format: AAC-LC `.m4a`** (TECH_PLAN §5). Mono files at 96 kb/s, stereo files at 160 kb/s.
- **Channels.** Positional sounds and every voice line are **mono**: all `OS_`, `FS_`, `MV_`, `DR_`, `OB_`, `BR_`, `EL_`, `OUT_` and most `GS_`. Beds and music are **stereo**, as are the non-positional drones (`GS_DRONE_LOW`, `GS_DRONE_HIGH`, `GS_LOOP_PRESSURE`). Nine beds that WORLD §4 places at a direction (marked "mono, placed" in §2) are folded to mono by the build (`pan=mono|c0=0.5*c0+0.5*c1`). The fold must stay within 3 dB of the stereo loudness, with no phasey cancellation.
- **Mono fold-down of generated one-shots.** The SFX generator returns stereo. The build folds to mono and checks that the mono loudness is within 3 dB of the left channel.

### 1.2 Dry

The engine adds its own HRTF, per-space convolution reverb, occlusion, distance, PA filtering (300–3,400 Hz, waveshaper, small-room IR) and phone filtering (TECH_PLAN §5). So:
- **One-shots, footsteps, loops and all voice lines are DRY:** close perspective, no room reverb, no PA or phone colour baked in. Every prompt says "close-miked, dry, no reverb".
- **Exceptions:** beds carry their own space, because the bed *is* the room. Four sounds have their distance baked in because air absorption is part of the sound, but still no long tail: `OS_DOG_BARK_FAR`, `OS_BASKETBALL`, `OS_DOOR_FAR`, `DR_IRON_DOOR_FAR`. Outdoor sounds are naturally dry.
- **1999 echoes** (DESIGN §3.1 rule 9) are generated dry like everything else, but their footsteps are a different material: bare painted cement and plaster walls, not 2019 glazed tile (`FS_1999_SLIPPERS`, `FS_1999_COTTON`, `FS_LEATHER_SHOES`, `FS_GIRLS_RUN`, `GS_KNOCK_CHECK`). The year signature is applied at runtime: the reverb send is bypassed (no echo) and a faint tape hiss sits behind. The hiss should be procedural (band-passed noise at about −42 dBFS with slow wow). `AMB_TAPE_HISS` (Nice) is a generated fallback.
- Stage cues written in the DESIGN script, such as （电流声） and （笔声）, are **not spoken**. The build lays the matching sound (`EL_PA_CRACKLE`, `OB_PEN_WRITE`) into the voice file at that point.

### 1.3 Loudness

The build normalises (`loudnorm`, two-pass) to these targets. True peak is always at or below −1 dBTP.

| Bus | Target | Measured how |
|---|---|---|
| Beds (`AMB_`, drones, `GS_LOOP_PRESSURE`) | **−23 LUFS** integrated | whole file |
| SFX (everything else in §2) | **−18 LUFS** | integrated for files of 3 s or more; for shorter one-shots, the momentary maximum (400 ms window) |
| Voice (all of §3) | **−16 LUFS** integrated | after trimming head and tail silence |
| Music | −18 LUFS integrated (its own bus; the PA chain then filters it) | whole file |

Raw acceptance (before normalisation): sample peak at or below −0.3 dBFS (no clipping); integrated loudness between −35 and −10 LUFS, so normalisation never lifts the noise floor more than about 12 dB; noise floor of one-shots and voice at or below −60 dBFS. Relative levels between sounds are set in content (`gain`), not baked into files.

### 1.4 Seamless loops

- **Beds: 30 s,** the longest the generator allows, requested with `loop: true`. The engine streams them and crossfades two elements near the end (TECH_PLAN §5), so a bed needs a clean seam, not sample accuracy.
- **Short loops (10–20 s; `kind = loop`)** are decoded and looped sample-accurately. The seam must be inaudible: the cut sits on a zero crossing, the RMS of the first and last 100 ms is within 2 dB, and nothing transient sits within 250 ms of either end.
- **No fades** at either end of a loop. **No distinctive events** inside beds (a cough, one loud bark, a door), because they repeat every 30 s; events belong to the one-shot pools. `AMB_DOGS_DISTANT` keeps its barks faint and many.
- If the generated seam clicks or jumps, the build's loop-seam fix applies: an equal-power crossfade of the last 1.5 s into the first 1.5 s (the file gets 1.5 s shorter).
- **AAC priming:** AAC adds encoder delay. The build must write the edit list (ffmpeg's mp4 muxer does) and the gapless check below must pass **on the .m4a**, not only on the raw file.

### 1.5 Generation parameters (Magnific)

| Tool | Use | Price (measured) | Notes |
|---|---|---|---|
| `audio_sfx_generate` | all of §2 | **5 credits per second** (1 s = 5, 5 s = 25, 30 s = 150); `variations` bill per take | `durationSeconds` 1–30. `loop: true` for beds and loops. `promptInfluence` as listed per sound (0.4–0.7). Prompts at most 450 characters. |
| `audio_tts` | §3 | **2 credits per started 10 characters** of `text`, counting punctuation and inline tags; `systemInstruction` is free | ElevenLabs `eleven_v4`: inline [tags]. Gemini `sonic_boom`: direction in `systemInstruction`, inline events only (`<sigh>`, `<breath>`, `<cough>`, `<short pause>`). |
| `audio_voice_change` | X02; 韩 contingency | **4 credits per second** of input (measured: a 4 s clip costs 16) | Target must be an ElevenLabs voice. |
| `audio_music_generate` | §4 | `google-lyria-3-pro` **160** per piece (30–180 s, length chosen by the model); ElevenLabs music v2 at 90 s **1,800** | Lyria first; ElevenLabs only as the fallback when an exact 90 s is required. |
| `audio_clean_speech` | not planned | 120 for a 4 s clip | TTS output is already clean; use only on a take with audible artefacts. |
| `audio_timing_get` | §3 checks | free | Word timings, used for the script check, X09/X10 selection and the VX01 retime. |

### 1.6 Workflow

0. **Resume before you spend.** Read `assets/manifest/*.json` and list the raw files. Skip every ID that has both a manifest entry and a raw file that passes §1.7. If takes exist for an ID but no manifest entry does, check those takes first: the ledger (`vo/takes/ledger.jsonl`) and `creations_search` / `creations_list` give their creation ids. Then choose a take, register it, and only then regenerate whatever is still missing. Never pay twice for an ID.
1. Call `magnific_start` once. Audio slots are shared with another agent: keep **at most 2 audio generations in flight**. A `variations: 3` call may hold more than one slot, so check `inUse` before sending the next.
2. Generate, then `creations_wait`, then `creations_register_download`, then curl the URL to the takes or raw path (§1.1).
3. Run the checks in §1.7. Choose the take. Copy or process it to the raw path.
4. Merge an entry into `assets/manifest/audio.json`: read the file, add or replace only your own IDs, and never drop another agent's entries. Format:

```json
{ "X09": { "file": "assets/src/assets/audio/vo/x09.wav", "creation": "<creation id of the chosen take>", "webUrl": "https://www.magnific.com/app/creation/…", "model": "eleven_v4", "voice": "Qingyu Chen (934)", "credits": 24, "text": "[soft, clear voice] 到。", "durationSec": 0.82, "notes": "take 3 of 4 (t1–t4: <ids>); trimmed" },
  "AMB_ROOM_NIGHT": { "file": "assets/src/assets/audio/amb_room_night.mp3", "creation": "<id>", "webUrl": "…", "model": "elevenlabs-sfx loop 30 s", "credits": 150, "prompt": "…", "durationSec": 30.0, "notes": "" } }
```

`credits` is everything spent on that ID, including rejected takes. Sounds record `prompt`; voice lines record `text` (the exact TTS input), `voice` and, for Gemini lines, the `systemInstruction` in `notes`.

### 1.7 Technical acceptance (machine checks: the generating agent cannot listen)

```sh
f=assets/src/assets/audio/amb_room_night.mp3
ffprobe -v error -show_entries format=duration:stream=sample_rate,channels -of default=nw=1 "$f"   # length, rate, channels
ffmpeg -nostats -i "$f" -af silencedetect=noise=-50dB:d=0.3 -f null - 2>&1 | grep silence_      # dropouts, head/tail silence
ffmpeg -nostats -i "$f" -af ebur128=peak=true -f null - 2>&1 | tail -12                         # I, LRA, true peak
ffmpeg -nostats -i "$f" -af astats=metadata=0 -f null - 2>&1 | grep -E 'Peak level|Peak count|Flat factor'  # clipping
ffmpeg -i "$f" -af "pan=mono|c0=0.5*c0+0.5*c1,ebur128" -f null - 2>&1 | grep ' I:'             # mono fold (placed beds, one-shots)
# loop seam: RMS of the first and last 100 ms, then an A/B join to scan for a gap
ffmpeg -i "$f" -af atrim=0:0.1,astats -f null - 2>&1 | grep 'RMS level' | head -1
ffmpeg -sseof -0.1 -i "$f" -af astats -f null - 2>&1 | grep 'RMS level' | head -1
```

| Check | Pass |
|---|---|
| Duration | within ±0.5 s of the request (beds and loops); one-shots may be trimmed |
| Silence | beds and loops: no silence longer than 0.5 s anywhere; one-shots: head silence trimmed to at most 20 ms, natural tail; voice: no internal gap longer than 1.5 s except where the script has …… |
| Clipping | sample peak at or below −0.3 dBFS and Peak count at most 2; reject, not limit, a clipped take |
| Loudness | raw integrated level −35 to −10 LUFS; true peak below 0 dBTP |
| Loop seam | first and last 100 ms RMS within 2 dB; the A/B join shows no silence; the same test passes on the encoded .m4a |
| Speech words | `audio_timing_get` words, joined and stripped of punctuation, equal the script (〇 read as 零). For a line with no timings (Gemini may not return them): duration within 0.6–1.6 × the estimate of 4 syllables per second, and the silencedetect segments match the script's pauses |
| Speech content | no tag read aloud (for example the word "hoarse" spoken in English), no English, no extra syllables |

A human listening pass is still required for accent (mainland, not Taiwanese) and performance. §3.4 schedules it as the first voice batch.

## 2. Sounds

File = `assets/audio/<id lower>.m4a`; raw = `assets/src/assets/audio/<id lower>.<wav/mp3>`. Credits = one take at 5 credits per second, except the `GS_` set (3 takes). **Sequence** sounds (footsteps, drips, knocks) are generated as one take holding several events, and the whole file is kept at the ID's path. The planned silencedetect slicing into `_01`, `_02`… was not built; the engine's footsteps use single steps cut from the sequences at fixed spans instead (§2.5).

By kind (former CC0 set + 2 additions): bed 19 (2,850 credits), one-shot 76 (1,635 credits), loop 13 (1,005 credits).

### 2.1 Former CC0 set, now generated (106 + 2 added; all Essential)

| ID | File | E/N | Kind (bed / one-shot / loop) | Length | Credits |
|---|---|---|---|---|---|
| `AMB_ROOM_NIGHT` | `assets/audio/amb_room_night.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_ROOM_DAWN` | `assets/audio/amb_room_dawn.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_TUBE_HUM` | `assets/audio/amb_tube_hum.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_CORRIDOR_AIR` | `assets/audio/amb_corridor_air.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_WASH_DRIP` | `assets/audio/amb_wash_drip.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_WC_CISTERN` | `assets/audio/amb_wc_cistern.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_STAIR_DRAFT` | `assets/audio/amb_stair_draft.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_HALL_DOORGAP` | `assets/audio/amb_hall_doorgap.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_OFFICE` | `assets/audio/amb_office.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_RADIO_COUNTY` | `assets/audio/amb_radio_county.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_BOILER` | `assets/audio/amb_boiler.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_BASEMENT` | `assets/audio/amb_basement.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_DEAD_AIR` | `assets/audio/amb_dead_air.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_WIND_STRONG` | `assets/audio/amb_wind_strong.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_WIND_WEAK` | `assets/audio/amb_wind_weak.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_SNOW_STILL` | `assets/audio/amb_snow_still.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `AMB_DOGS_DISTANT` | `assets/audio/amb_dogs_distant.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_DAWN_OUT` | `assets/audio/amb_dawn_out.m4a` | E | bed (mono, placed) | 30 s loop | 150 |
| `AMB_LAUNDRY` | `assets/audio/amb_laundry.m4a` | E | bed (stereo) | 30 s loop | 150 |
| `OS_PIPE_KNOCK` | `assets/audio/os_pipe_knock.m4a` | E | one-shot (mono) | 6 s, sequence | 30 |
| `OS_RADIATOR_TICK` | `assets/audio/os_radiator_tick.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OS_SETTLE_CREAK` | `assets/audio/os_settle_creak.m4a` | E | one-shot (mono) | 5 s | 25 |
| `OS_TUBE_FLICKER` | `assets/audio/os_tube_flicker.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OS_TUBE_CLUNK_ON` | `assets/audio/os_tube_clunk_on.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OS_BREAKER_CLUNK` | `assets/audio/os_breaker_clunk.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OS_WATER_HAMMER` | `assets/audio/os_water_hammer.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OS_DRIP_SINGLE` | `assets/audio/os_drip_single.m4a` | E | one-shot (mono) | 4 s, sequence | 20 |
| `OS_WINDOW_RATTLE` | `assets/audio/os_window_rattle.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OS_WIND_GUST` | `assets/audio/os_wind_gust.m4a` | E | one-shot (mono) | 6 s | 30 |
| `OS_DOG_BARK_FAR` | `assets/audio/os_dog_bark_far.m4a` | E | one-shot (mono) | 5 s | 25 |
| `OS_BASKETBALL` | `assets/audio/os_basketball.m4a` | E | one-shot (mono) | 8 s | 40 |
| `OS_DOOR_FAR` | `assets/audio/os_door_far.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OS_SNOW_SLIDE` | `assets/audio/os_snow_slide.m4a` | E | one-shot (mono) | 3 s | 15 |
| `FS_SLIPPER_TILE` | `assets/audio/fs_slipper_tile.m4a` | E | one-shot (mono) | 8 s, sequence | 40 |
| `FS_STAIRS_UP` | `assets/audio/fs_stairs_up.m4a` | E | one-shot (mono) | 8 s, sequence | 40 |
| `FS_STAIRS_DOWN` | `assets/audio/fs_stairs_down.m4a` | E | one-shot (mono) | 8 s, sequence | 40 |
| `FS_WET_TILE` | `assets/audio/fs_wet_tile.m4a` | E | one-shot (mono) | 6 s, sequence | 30 |
| `FS_SNOW_CRUNCH` | `assets/audio/fs_snow_crunch.m4a` | E | one-shot (mono) | 6 s, sequence | 30 |
| `FS_COTTON_SHUFFLE` | `assets/audio/fs_cotton_shuffle.m4a` | E | one-shot (mono) | 8 s, sequence | 40 |
| `FS_LEATHER_SHOES` | `assets/audio/fs_leather_shoes.m4a` | E | one-shot (mono) | 8 s | 40 |
| `FS_GIRLS_RUN` | `assets/audio/fs_girls_run.m4a` | E | one-shot (mono) | 5 s | 25 |
| `FS_SLIPPERS_PASS` | `assets/audio/fs_slippers_pass.m4a` | E | one-shot (mono) | 6 s | 30 |
| `FS_BUNK_LADDER` | `assets/audio/fs_bunk_ladder.m4a` | E | one-shot (mono) | 4 s | 20 |
| `FS_DUST_STEP` | `assets/audio/fs_dust_step.m4a` | E | one-shot (mono) | 8 s, sequence | 40 |
| `MV_BED_CREAK` | `assets/audio/mv_bed_creak.m4a` | E | one-shot (mono) | 4 s | 20 |
| `MV_CLOTH_TURN` | `assets/audio/mv_cloth_turn.m4a` | E | one-shot (mono) | 2 s | 10 |
| `MV_DUVET_RUSTLE` | `assets/audio/mv_duvet_rustle.m4a` | E | one-shot (mono) | 4 s | 20 |
| `FS_1999_SLIPPERS` | `assets/audio/fs_1999_slippers.m4a` | E | one-shot (mono) | 8 s | 40 |
| `FS_1999_COTTON` | `assets/audio/fs_1999_cotton.m4a` | E | one-shot (mono) | 8 s | 40 |
| `DR_DORM_OPEN` | `assets/audio/dr_dorm_open.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_DORM_CLOSE` | `assets/audio/dr_dorm_close.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_HANDLE_TURN` | `assets/audio/dr_handle_turn.m4a` | E | one-shot (mono) | 2 s | 10 |
| `DR_LOCKER` | `assets/audio/dr_locker.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_DRAWER_WOOD` | `assets/audio/dr_drawer_wood.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_GATE_IRON` | `assets/audio/dr_gate_iron.m4a` | E | one-shot (mono) | 4 s | 20 |
| `DR_CHAIN_RATTLE` | `assets/audio/dr_chain_rattle.m4a` | E | one-shot (mono) | 4 s | 20 |
| `DR_PADLOCK` | `assets/audio/dr_padlock.m4a` | E | one-shot (mono) | 2 s | 10 |
| `DR_KEYS_JINGLE` | `assets/audio/dr_keys_jingle.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_KEY_LOCK` | `assets/audio/dr_key_lock.m4a` | E | one-shot (mono) | 2 s | 10 |
| `DR_STEEL_DOOR` | `assets/audio/dr_steel_door.m4a` | E | one-shot (mono) | 4 s | 20 |
| `DR_SLIDING_DOOR` | `assets/audio/dr_sliding_door.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_SERVICE_WINDOW` | `assets/audio/dr_service_window.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_CURTAIN_RINGS` | `assets/audio/dr_curtain_rings.m4a` | E | one-shot (mono) | 3 s | 15 |
| `DR_IRON_DOOR_FAR` | `assets/audio/dr_iron_door_far.m4a` | E | one-shot (mono) | 5 s | 25 |
| `DR_GLASS_DOOR_RATTLE` | `assets/audio/dr_glass_door_rattle.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OB_THERMOS_CAP` | `assets/audio/ob_thermos_cap.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_THERMOS_POUR` | `assets/audio/ob_thermos_pour.m4a` | E | one-shot (mono) | 5 s | 25 |
| `OB_ENAMEL_CUP` | `assets/audio/ob_enamel_cup.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OB_ENAMEL_BASIN` | `assets/audio/ob_enamel_basin.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OB_HOTWATER_BOTTLE` | `assets/audio/ob_hotwater_bottle.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OB_PAPER_HANDLE` | `assets/audio/ob_paper_handle.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_PAGE_TURN` | `assets/audio/ob_page_turn.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OB_PEN_WRITE` | `assets/audio/ob_pen_write.m4a` | E | one-shot (mono) | 4 s | 20 |
| `OB_PENCIL` | `assets/audio/ob_pencil.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_TIN_OPEN` | `assets/audio/ob_tin_open.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_MUG_SET` | `assets/audio/ob_mug_set.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OB_LIGHT_SWITCH` | `assets/audio/ob_light_switch.m4a` | E | one-shot (mono) | 1 s | 5 |
| `OB_FLASHLIGHT_CLICK` | `assets/audio/ob_flashlight_click.m4a` | E | one-shot (mono) | 1 s | 5 |
| `OB_TAP_RUN` | `assets/audio/ob_tap_run.m4a` | E | loop (mono) | 10 s loop | 50 |
| `OB_TAP_SQUEAK` | `assets/audio/ob_tap_squeak.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OB_STRAW_MAT` | `assets/audio/ob_straw_mat.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_SUITCASE_WHEELS` | `assets/audio/ob_suitcase_wheels.m4a` | E | one-shot (mono) | 5 s | 25 |
| `OB_NET_RUSTLE` | `assets/audio/ob_net_rustle.m4a` | E | one-shot (mono) | 3 s | 15 |
| `OB_PHONE_VIBRATE` | `assets/audio/ob_phone_vibrate.m4a` | E | one-shot (mono) | 2 s | 10 |
| `OB_CAMERA_SHUTTER` | `assets/audio/ob_camera_shutter.m4a` | E | one-shot (mono) | 1 s | 5 |
| `BR_SLEEP_SLOW` | `assets/audio/br_sleep_slow.m4a` | E | loop (mono) | 20 s loop | 100 |
| `BR_SLEEP_SNIFFLE` | `assets/audio/br_sleep_sniffle.m4a` | E | loop (mono) | 20 s loop | 100 |
| `BR_SNORE_SOFT` | `assets/audio/br_snore_soft.m4a` | E | loop (mono) | 20 s loop | 100 |
| `BR_SLEEP_FAINT` | `assets/audio/br_sleep_faint.m4a` | E | loop (mono) | 20 s loop | 100 |
| `BR_TEETH_GRIND` | `assets/audio/br_teeth_grind.m4a` | E | one-shot (mono) | 5 s | 25 |
| `BR_PLAYER_CALM` | `assets/audio/br_player_calm.m4a` | E | loop (mono) | 15 s loop | 75 |
| `BR_PLAYER_TENSE` | `assets/audio/br_player_tense.m4a` | E | loop (mono) | 15 s loop | 75 |
| `BR_HEARTBEAT` | `assets/audio/br_heartbeat.m4a` | E | loop (mono) | 10 s loop | 50 |
| `BR_COUGH_OLD` | `assets/audio/br_cough_old.m4a` | E | one-shot (mono) | 4 s | 20 |
| `BR_THROAT_CLEAR` | `assets/audio/br_throat_clear.m4a` | E | one-shot (mono) | 2 s | 10 |
| `BR_SNORE_OLD` | `assets/audio/br_snore_old.m4a` | E | loop (mono) | 20 s loop | 100 |
| `EL_PA_CRACKLE` | `assets/audio/el_pa_crackle.m4a` | E | one-shot (mono) | 3 s | 15 |
| `EL_PA_FEEDBACK` | `assets/audio/el_pa_feedback.m4a` | E | one-shot (mono) | 3 s | 15 |
| `EL_MIC_TAP` | `assets/audio/el_mic_tap.m4a` | E | one-shot (mono) | 2 s | 10 |
| `EL_RADIO_STATIC` | `assets/audio/el_radio_static.m4a` | E | loop (mono) | 15 s loop | 75 |
| `EL_PHONE_BELL_OLD` | `assets/audio/el_phone_bell_old.m4a` | E | one-shot (mono) | 10 s | 50 |
| `EL_PHONE_PICKUP` | `assets/audio/el_phone_pickup.m4a` | E | one-shot (mono) | 2 s | 10 |
| `EL_DIAL_TONE` | `assets/audio/el_dial_tone.m4a` | E | loop (mono) | 6 s loop | 30 |
| `EL_CRT_HUM` | `assets/audio/el_crt_hum.m4a` | E | loop (mono) | 15 s loop | 75 |
| `EL_SCHOOL_BELL` | `assets/audio/el_school_bell.m4a` | E | one-shot (mono) | 10 s | 50 |
| `EL_HEATER` | `assets/audio/el_heater.m4a` | E | loop (mono) | 15 s loop | 75 |
| `OUT_BOILER_START` | `assets/audio/out_boiler_start.m4a` | E | one-shot (mono) | 10 s | 50 |
| `OUT_WIND_RETURN` | `assets/audio/out_wind_return.m4a` | E | one-shot (mono) | 10 s | 50 |
| | | | | **Subtotal** | **5,490** |

### 2.2 Generated sounds from ASSET_PLAN §5.2 (kept: 5 s, `variations: 3`, 75 each)

| ID | File | E/N | Kind (bed / one-shot / loop) | Length | Credits |
|---|---|---|---|---|---|
| `GS_TALLY_CLICK` | `assets/audio/gs_tally_click.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_TALLY_DOUBLE` | `assets/audio/gs_tally_double.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_KNOCK_XU_GLASS` | `assets/audio/gs_knock_xu_glass.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_KNOCK_XU_WOOD` | `assets/audio/gs_knock_xu_wood.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_PALM_SLAM` | `assets/audio/gs_palm_slam.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_KNOCK_CHECK` | `assets/audio/gs_knock_check.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_CHAIN_DRAW` | `assets/audio/gs_chain_draw.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_FROST_CREEP` | `assets/audio/gs_frost_creep.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_SHIVER_BREATH` | `assets/audio/gs_shiver_breath.m4a` | E | loop (mono; pool of 3 looping takes) | 5 s loop × 3 takes | 75 |
| `GS_SHIVER_SYNC` | `assets/audio/gs_shiver_sync.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_INK_FADE` | `assets/audio/gs_ink_fade.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_DRONE_LOW` | `assets/audio/gs_drone_low.m4a` | E | loop (stereo) | 5 s loop × 3 takes | 75 |
| `GS_DRONE_HIGH` | `assets/audio/gs_drone_high.m4a` | E | loop (stereo) | 5 s loop × 3 takes | 75 |
| `GS_FLARE_STINGER` | `assets/audio/gs_flare_stinger.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_PA_CHIME` | `assets/audio/gs_pa_chime.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_WIND_DIES` | `assets/audio/gs_wind_dies.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_GLASS_FINGER` | `assets/audio/gs_glass_finger.m4a` | E | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_NET_SIGH` | `assets/audio/gs_net_sigh.m4a` | N | one-shot (mono) | 5 s × 3 takes | 75 |
| `GS_LOOP_PRESSURE` | `assets/audio/gs_loop_pressure.m4a` | N | loop (stereo) | 5 s loop × 3 takes | 75 |
| | | | | **Subtotal** | **E 1,275 · N 150** |

For the `GS_` set, keep the best take at the ID's path. `GS_SHIVER_BREATH` keeps all three takes (`gs_shiver_breath_01…03`) as a non-repeating pool, so the all-night breath never loops audibly. `GS_KNOCK_XU_*` must keep the 咚、咚咚 rhythm, one knock then two quick ones; reject any take that doesn't.

### 2.3 Added Nice item

| ID | File | E/N | Kind (bed / one-shot / loop) | Length | Credits |
|---|---|---|---|---|---|
| `AMB_TAPE_HISS` | `assets/audio/amb_tape_hiss.m4a` | N | bed (stereo) | 30 s loop | 150 |

### 2.4 Prompts

Each entry gives the `audio_sfx_generate` parameters, then the prompt verbatim, then where the sound is used.

### AMB_ROOM_NIGHT
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Room tone of a small concrete dormitory room on a winter night: very faint low building hum, soft still air, a cast-iron radiator hissing quietly, curtained iron bunk beds deadening the space. Steady and very quiet, no voices, no footsteps, no distinct events. Seamless loop.

*Use:* 302 every hour; the base layer of the room.

### AMB_ROOM_DAWN
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Winter dawn inside a small concrete dormitory room: quiet room tone with a faint fluorescent ballast hum, sparrows chirping outside behind closed window glass, a distant boiler rumbling low. Calm, no voices, no distinct events. Seamless loop.

*Use:* 302 at 05:30 and the ending coda.

### AMB_TUBE_HUM
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> Old fluorescent tube lights with magnetic ballasts under a tiled ceiling: steady 50 Hz mains hum and thin electrical buzz with tiny irregular crackles, constant. No other sounds. Seamless loop.

*Use:* 302 before 23:00, corridor, 水房, hall; placed overhead.

### AMB_CORRIDOR_AIR
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Empty long school dormitory corridor with tiled walls and a terrazzo floor on a winter night: hollow low air tone, a faint cold draft, a distant building hum, nothing moving. No footsteps, no voices. Seamless loop.

*Use:* 3F corridor and its 2F/5F/6F stand-ins.

### AMB_WASH_DRIP
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> Communal wash room with a long tiled concrete trough and a row of old brass taps: slow irregular drips into the trough, a faint trickle in the drain, cold tiled room tone. No running water, no voices. Seamless loop.

*Use:* 水房 all hours.

### AMB_WC_CISTERN
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> An old high-level toilet cistern behind a tiled concrete wall, slowly hissing as it refills, a faint water trickle in the pipes, muffled and steady. Seamless loop.

*Use:* 水房, through the toilet wall (az 180).

### AMB_STAIR_DRAFT
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Concrete stairwell of an old dormitory at night: a cold draft whistling faintly through a gap in a steel window frame, low hollow air, a distant building hum far below. No footsteps. Seamless loop.

*Use:* stairwell bed; through the 3F gate (az 90).

### AMB_HALL_DOORGAP
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Ground-floor entrance hall of a dormitory at night in still air: the low hum of a porch lamp heard through glass doors and thin cold air hissing through the rubber door seals, quiet tiled hall tone. No wind gusts, no voices. Seamless loop.

*Use:* 1F hall from 01:00 (no wind).

### AMB_OFFICE
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Small cluttered caretaker's office at night: close quiet room tone, a radiator ticking softly now and then, a faint electrical hum, a padded army coat and stacks of paper deadening the room. No voices, no radio. Seamless loop.

*Use:* 宿管 office all hours.

### AMB_RADIO_COUNTY
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> A cheap red transistor radio on a desk tuned to a weak AM county station: a low indistinct murmur of a Mandarin talk programme, words unintelligible, faint static and slowly drifting interference. Seamless loop.

*Use:* office desk radio (az 90, 1 m); hall through the window.

### AMB_BOILER
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> Coal-fired boiler room heard through a heavy iron door: a deep steady burner roar, low rumble, occasional soft metallic ticking of hot pipes, muffled by the door. Seamless loop.

*Use:* basement, behind the boiler-room door (az 90, 8 m).

### AMB_BASEMENT
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Damp concrete basement storeroom full of stacked iron bunks: dull close air, a muffled low hum from pipes overhead, very still and heavy. No drips, no voices. Seamless loop.

*Use:* basement storage.

### AMB_DEAD_AIR
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.5` · 150 credits  
> A sealed, abandoned floor of a building in deep winter: almost total silence, an extremely low cold air tone with the faintest hiss, no hum, no machines, nothing moving. Dead stillness. Seamless loop.

*Use:* sealed 4F and 414.

### AMB_WIND_STRONG
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Strong winter night wind outside a dormitory window: steady blowing with rising and falling gusts, whistling past window frames and bare poplar branches, fine dry snow ticking on glass. Seamless loop.

*Use:* until 00:00; through the 302 glass (az 180) and direct on the balcony.

### AMB_WIND_WEAK
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Light winter night breeze outside a building: a soft low steady wind with an occasional gentle gust through bare branches, calmer and thinner than a storm. Seamless loop.

*Use:* 00:00 hour; through glass and on the balcony.

### AMB_SNOW_STILL
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Windless snowy winter night above a small northern Chinese county town: deep quiet, snow falling straight with a faint soft hush, a very distant low town hum, no wind at all. Seamless loop.

*Use:* balcony and rooftop from 01:00.

### AMB_DOGS_DISTANT
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Village dogs barking now and then very far away across snowy fields on a cold, windless night, faint and spread out, long quiet gaps between barks. Seamless loop.

*Use:* 302 through glass (az 160), balcony, rooftop.

### AMB_DAWN_OUT
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Winter dawn outdoors at a school: sparrows chirping in bare trees, very cold still air, the low rumble of a distant boiler chimney, faint far-off traffic. No voices. Seamless loop.

*Use:* 05:30 through the 302 glass (az 180); ending 1 outside.

### AMB_LAUNDRY
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.4` · 150 credits  
> Small tiled laundry room at night: the steady low hum of an old twin-tub washing machine on standby, slow water drips into an enamel basin, cold room tone. Seamless loop.

*Use:* laundry all hours.

### OS_PIPE_KNOCK
`durationSeconds: 6` · `loop: false` · `promptInfluence: 0.5` · 30 credits  
> Three dull metallic knocks inside a cast-iron radiator pipe as hot water surges, thermal-expansion clanks with gaps between them, close-miked, dry, no reverb.

*Use:* every 35-45 s; three hits sliced from one take.

### OS_RADIATOR_TICK
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> Small irregular ticks and light metallic pings of a cast-iron radiator cooling, close-miked, dry, no reverb.

*Use:* office, 302.

### OS_SETTLE_CREAK
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> An old brick-and-concrete building settling in deep cold: one low structural creak, then a faint dry crack in a plaster wall, close-miked, dry, no reverb.

*Use:* corridor, stairwell, hall, 4F, 414.

### OS_TUBE_FLICKER
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A failing fluorescent tube flickering: rapid buzzing stutters and ballast clicks settling into a thin buzz, close-miked, dry, no reverb.

*Use:* corridor tubes; 4F exit signs.

### OS_TUBE_CLUNK_ON
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> An old fluorescent ceiling light switching on: starter click, two stuttering flickers with a ballast thunk, then a steady hum, close-miked, dry, no reverb.

*Use:* 05:30 tubes on; JS3 bursts; reversed as the loop black-out thunk.

### OS_BREAKER_CLUNK
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A heavy old electrical circuit breaker thrown off: one loud mechanical clunk and the fluorescent hum cutting dead, close-miked, dry, no reverb.

*Use:* 23:00 熄灯.

### OS_WATER_HAMMER
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Water hammer in old galvanised steel plumbing: a sharp metallic bang and a shudder running along a pipe inside a tiled wall, close-miked, dry, no reverb.

*Use:* 水房, laundry.

### OS_DRIP_SINGLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> Separate single water drops falling from a brass tap into a shallow puddle in a concrete trough, four drips with gaps, close-miked, dry, no reverb.

*Use:* 水房, laundry, basement; single drops sliced.

### OS_WINDOW_RATTLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A loose pane rattling in an old steel window frame as a gust presses on it, heard from inside the room, no wind noise, close-miked, dry, no reverb.

*Use:* 302 until 01:00.

### OS_WIND_GUST
`durationSeconds: 6` · `loop: false` · `promptInfluence: 0.4` · 30 credits  
> One strong winter wind gust rising and falling outside, whistling past the corner of a building and through bare branches, no rain.

*Use:* 302 and balcony until 01:00.

### OS_DOG_BARK_FAR
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> A single village dog barking three times far away across a snowy field at night, distant and faint, no echo tail.

*Use:* far perspective is part of the sound.

### OS_BASKETBALL
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> A basketball bouncing slowly on a frozen outdoor concrete court, five bounces getting lower, then rolling to a stop, heard from a distance, no echo tail.

*Use:* 03:00, empty court far below; far perspective.

### OS_DOOR_FAR
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A wooden dormitory door slowly easing shut by itself with a soft latch click, heard from down a corridor, short natural decay, no long reverb.

*Use:* 03:00, a door easing shut in an empty room; far perspective.

### OS_SNOW_SLIDE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A clump of snow sliding off a concrete window sill and landing softly on snow below, a soft whump, close, outdoor, no reverb.

*Use:* balcony, 414, rooftop.

### FS_SLIPPER_TILE
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> Footsteps of a teenage girl in soft plastic slippers walking slowly on glazed ceramic floor tiles, eight separate steps with a light slap and scuff, close-miked, dry, no reverb.

*Use:* the player's 2019 steps; sequence sliced into single steps.

### FS_STAIRS_UP
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> A girl in plastic slippers walking up concrete stairs with terrazzo treads, steady steps and a slight scuff on each tread, close-miked, dry, no reverb.

*Use:* stair transitions; sequence.

### FS_STAIRS_DOWN
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> A girl in plastic slippers walking down concrete stairs with terrazzo treads, a slightly heavier landing on each tread, close-miked, dry, no reverb.

*Use:* stair transitions; sequence.

### FS_WET_TILE
`durationSeconds: 6` · `loop: false` · `promptInfluence: 0.5` · 30 credits  
> Slow footsteps in plastic slippers on wet ceramic tiles, a small squelch and slap with each step, water on the floor, close-miked, dry, no reverb.

*Use:* 水房 floor; sequence.

### FS_SNOW_CRUNCH
`durationSeconds: 6` · `loop: false` · `promptInfluence: 0.5` · 30 credits  
> Slow footsteps on fresh dry snow, a soft deep crunch with each step, very cold still air, close, outdoor, no reverb.

*Use:* ending 1, one per print; sequence.

### FS_COTTON_SHUFFLE
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> A woman in her fifties in soft cotton-soled cloth shoes shuffling with a slight limp on a concrete floor, a quiet uneven scrape-and-pat rhythm, close-miked, dry, no reverb.

*Use:* 2019 韩 (23:40 4F crossing, 01:40, 23:30 check); sequence.

### FS_LEATHER_SHOES
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.6` · 40 credits  
> A man's hard leather-soled shoes striding firmly along a bare painted cement floor in a plaster-walled corridor, sharp heel strikes, completely dry and dead, no echo, no reverb at all.

*Use:* 1999 ONLY (杜建国 in the loop, JS1): dry plaster version.

### FS_GIRLS_RUN
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.6` · 25 credits  
> A teenage girl running fast in cloth shoes on a bare cement floor between plaster walls, quick slapping steps, completely dry and dead, no echo, no reverb at all.

*Use:* 1999 ONLY (E01, young 刘红霞): dry plaster version.

### FS_SLIPPERS_PASS
`durationSeconds: 6` · `loop: false` · `promptInfluence: 0.5` · 30 credits  
> A girl in plastic slippers shuffling past at walking pace, six soft scuffing steps going by, close-miked, dry, no reverb.

*Use:* past the 302 door (occluded by the engine).

### FS_BUNK_LADDER
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> Climbing the short iron ladder of a metal bunk bed in socks, three creaking metal rungs and a groan of the frame, close-miked, dry, no reverb.

*Use:* climbing bed 4.

### FS_DUST_STEP
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.5` · 40 credits  
> Slow cautious footsteps in plastic slippers on a dusty, gritty concrete floor, sand and grit crunching softly under each step, close-miked, dry, no reverb.

*Use:* 4F and 414; sequence.

### MV_BED_CREAK
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> An iron bunk bed creaking as someone turns over on a thin mattress, metal joints groaning and wooden slats flexing, close-miked, dry, no reverb.

*Use:* 302 bunks, office cot, basement bunks.

### MV_CLOTH_TURN
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.5` · 10 credits  
> A quick rustle of a padded winter jacket over a fleece as a person turns around, a short whoosh of fabric, close-miked, dry, no reverb.

*Use:* every procedural turn.

### MV_DUVET_RUSTLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A heavy cotton quilt rustling as someone shifts restlessly in bed, soft fabric movement, close-miked, dry, no reverb.

*Use:* 302 at 04:44.

### FS_1999_SLIPPERS
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.6` · 40 credits  
> Two teenage girls in plastic slippers walking slowly side by side on a bare painted cement floor in a plaster-walled corridor, soft overlapping steps, completely dry and dead, no echo, no reverb at all.

*Use:* ADDED: 1999 echo steps, two girls (loop laps 2-3); dry plaster.

### FS_1999_COTTON
`durationSeconds: 8` · `loop: false` · `promptInfluence: 0.6` · 40 credits  
> A woman in her thirties in cotton-soled cloth shoes walking briskly on a bare cement floor between plaster walls, soft quick pats, completely dry and dead, no echo, no reverb at all.

*Use:* ADDED: young 韩's 1999 steps (02:00 knock rounds, Y01-Y03); dry plaster.

### DR_DORM_OPEN
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A painted wooden dormitory door with a steel lever handle opening: latch clack and a dry hinge creak, close-miked, dry, no reverb.

*Use:* dorm doors.

### DR_DORM_CLOSE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A painted wooden dormitory door pulled shut: a soft swing and a firm latch click, close-miked, dry, no reverb.

*Use:* dorm doors.

### DR_HANDLE_TURN
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A steel lever door handle slowly pressed down halfway and released, the latch rattling inside a wooden door, close-miked, dry, no reverb.

*Use:* 02:00 handle (S_HANDLE); locked office door.

### DR_LOCKER
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A thin sheet-steel locker door opening: a rattling metal panel and a small hinge squeak, close-miked, dry, no reverb.

*Use:* 302 locker (I_LOCKER).

### DR_DRAWER_WOOD
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> An old wooden desk drawer dragged open, sticky wood-on-wood scrape, a few things shifting inside, close-miked, dry, no reverb.

*Use:* 414 desk 6, office drawer.

### DR_GATE_IRON
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A heavy iron-bar stairwell gate swinging on rusty hinges, a long metallic groan ending in a clank, close-miked, dry, no reverb.

*Use:* floor gates.

### DR_CHAIN_RATTLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A heavy steel chain rattling and clinking against iron bars, links shaking and settling, close-miked, dry, no reverb.

*Use:* gates, the front-door chain at 04:45.

### DR_PADLOCK
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A brass padlock unlocked and its shackle snapped open, a small heavy metallic clack, close-miked, dry, no reverb.

*Use:* 4F gate, front door.

### DR_KEYS_JINGLE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A large ring of old iron and brass keys jingling at the hip of someone walking, close-miked, dry, no reverb.

*Use:* 韩's key ring on a red string.

### DR_KEY_LOCK
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A key pushed into an old padlock and turned, two stiff mechanical clicks, close-miked, dry, no reverb.

*Use:* 4F gate key.

### DR_STEEL_DOOR
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A heavy steel roof-access door shoved open, a scraping threshold, a metallic boom and creak, close-miked, dry, no reverb.

*Use:* rooftop door.

### DR_SLIDING_DOOR
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> An aluminium-framed glass balcony door sliding open on a gritty track, the glass rattling in its frame, close-miked, dry, no reverb.

*Use:* 302 balcony door.

### DR_SERVICE_WINDOW
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A small glass service window sliding sideways in a wooden frame, a glass rattle and a wooden squeak, close-miked, dry, no reverb.

*Use:* office service window; ending 1 keys.

### DR_CURTAIN_RINGS
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Metal curtain rings sliding along a steel rod, a quick scraping run of rings as a bed curtain is drawn, close-miked, dry, no reverb.

*Use:* 302 bed curtains; office back-room curtain at 05:25.

### DR_IRON_DOOR_FAR
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> A heavy iron door slamming shut far away inside a concrete building, a deep distant boom, short natural decay.

*Use:* far perspective is part of the sound.

### DR_GLASS_DOOR_RATTLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> Aluminium-framed glass double doors chained shut, shaken from outside so the glass rattles and the chain clanks against the push handles, close-miked, dry, no reverb.

*Use:* 1F inner doors, 02:00 descent.

### OB_THERMOS_CAP
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Unscrewing the plastic cap and pulling the cork stopper of an old Chinese bamboo-cased hot-water thermos, a squeak and a soft pop, close-miked, dry, no reverb.

*Use:* 302 at 23:00; the thermos.

### OB_THERMOS_POUR
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> Pouring hot water from a thermos flask into a rubber hot-water bottle, a gurgling stream, close-miked, dry, no reverb.

*Use:* filling the 暖水袋.

### OB_ENAMEL_CUP
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.5` · 10 credits  
> An enamel tin mug set down on a concrete ledge, a light clinking ring, close-miked, dry, no reverb.

*Use:* 水房 cup ledge.

### OB_ENAMEL_BASIN
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> An enamel washbasin sliding off a top bunk and clattering onto a concrete floor, a metallic ring and wobble spinning to a stop, close-miked, dry, no reverb.

*Use:* 414 at 03:20, the basin falls.

### OB_HOTWATER_BOTTLE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A filled rubber hot-water bottle squeezed and slid under a cotton quilt, water sloshing and soft rubber squeaks, close-miked, dry, no reverb.

*Use:* 暖水袋 under bed 6's net.

### OB_PAPER_HANDLE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Picking up an old sheet of thin paper, a soft crinkle and flutter, close-miked, dry, no reverb.

*Use:* documents.

### OB_PAGE_TURN
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.5` · 10 credits  
> A single page of an old cloth-bound ledger turned, a crisp paper flip, close-miked, dry, no reverb.

*Use:* ledgers, the book.

### OB_PEN_WRITE
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> Writing with a blue ballpoint pen in a ledger, firm scratchy strokes pressed hard into the paper, close-miked, dry, no reverb.

*Use:* the climax writing; Y02 pen stroke.

### OB_PENCIL
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Writing with a pencil on paper, soft graphite scratching, close-miked, dry, no reverb.

*Use:* 周宁's pencil notes.

### OB_TIN_OPEN
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> Prying the lid off an old rusty biscuit tin, a metal pop and scrape, close-miked, dry, no reverb.

*Use:* the biscuit tin in 414.

### OB_MUG_SET
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.5` · 10 credits  
> An enamel mug with a skin of ice set down on a wooden desk, a dull clunk and a tiny ice crack, close-miked, dry, no reverb.

*Use:* 414 frozen tea mug.

### OB_LIGHT_SWITCH
`durationSeconds: 1` · `loop: false` · `promptInfluence: 0.6` · 5 credits  
> An old wall rocker light switch clicked once, a sharp plastic snap, close-miked, dry, no reverb.

*Use:* wall switches.

### OB_FLASHLIGHT_CLICK
`durationSeconds: 1` · `loop: false` · `promptInfluence: 0.6` · 5 credits  
> A small torch push-button switch clicked on, a tiny firm plastic click, close-miked, dry, no reverb.

*Use:* flashlight toggle (UI).

### OB_TAP_RUN
`durationSeconds: 10` · `loop: true` · `promptInfluence: 0.5` · 50 credits  
> A brass tap running a thin steady stream of water into a concrete trough, a constant splash, close-miked, dry, no reverb. Seamless loop.

*Use:* 水房 tap left running.

### OB_TAP_SQUEAK
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> An old brass tap handle turned with a rusty metallic squeak, close-miked, dry, no reverb.

*Use:* 水房 taps.

### OB_STRAW_MAT
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A rolled straw sleeping mat touched and pressed, dry straw crackling and rustling, close-miked, dry, no reverb.

*Use:* bed 6's rolled straw mat.

### OB_SUITCASE_WHEELS
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> A small wheeled suitcase rolled across a tiled floor, plastic wheels rumbling over the tile joints, close-miked, dry, no reverb.

*Use:* ending 2 morning.

### OB_NET_RUSTLE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A thin old cotton mosquito net brushed and pulled aside, a soft gauzy fabric rustle, close-miked, dry, no reverb.

*Use:* bed 6's 1999 net.

### OB_PHONE_VIBRATE
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A smartphone vibrating on a wooden desk, two short buzzes, close-miked, dry, no reverb.

*Use:* phone UI, chat arrivals.

### OB_CAMERA_SHUTTER
`durationSeconds: 1` · `loop: false` · `promptInfluence: 0.6` · 5 credits  
> A smartphone camera shutter click, one soft synthetic snap, close-miked, dry, no reverb.

*Use:* phone photo.

### BR_SLEEP_SLOW
`durationSeconds: 20` · `loop: true` · `promptInfluence: 0.5` · 100 credits  
> A teenage girl asleep: slow, even breathing through the nose with a faint whistle on each exhale, steady rhythm, close-miked, dry, no reverb. Seamless loop.

*Use:* bed 1, 李佳怡: slow, faint nasal whistle.

### BR_SLEEP_SNIFFLE
`durationSeconds: 20` · `loop: true` · `promptInfluence: 0.5` · 100 credits  
> A teenage girl with a cold asleep: quick light breaths with small sniffles through a blocked nose, close-miked, dry, no reverb. Seamless loop.

*Use:* bed 2, 王小雨: quick, sniffly.

### BR_SNORE_SOFT
`durationSeconds: 20` · `loop: true` · `promptInfluence: 0.5` · 100 credits  
> A teenage girl lightly snoring with a soft rhythmic purr, gentle and steady, close-miked, dry, no reverb. Seamless loop.

*Use:* bed 3, 孙婷: soft rhythmic snore.

### BR_SLEEP_FAINT
`durationSeconds: 20` · `loop: true` · `promptInfluence: 0.5` · 100 credits  
> A girl asleep breathing almost silently: very faint shallow breaths with a tiny catch on each in-breath, close-miked, dry, no reverb. Seamless loop.

*Use:* bed 5, 马晓蕾: almost inaudible, catch on the in-breath.

### BR_TEETH_GRIND
`durationSeconds: 5` · `loop: false` · `promptInfluence: 0.5` · 25 credits  
> A sleeping girl grinding her teeth, short gritty scrapes of enamel, close-miked, dry, no reverb.

*Use:* bed 3 after 02:00.

### BR_PLAYER_CALM
`durationSeconds: 15` · `loop: true` · `promptInfluence: 0.5` · 75 credits  
> A young woman breathing calmly and quietly through the nose close to the microphone, steady, close-miked, dry, no reverb. Seamless loop.

*Use:* the player (global, non-positional).

### BR_PLAYER_TENSE
`durationSeconds: 15` · `loop: true` · `promptInfluence: 0.5` · 75 credits  
> A frightened young woman breathing fast and shallow through the mouth, trembling exhales, trying to stay silent, close-miked, dry, no reverb. Seamless loop.

*Use:* the player under tension.

### BR_HEARTBEAT
`durationSeconds: 10` · `loop: true` · `promptInfluence: 0.5` · 50 credits  
> A human heartbeat heard from inside the body, a deep soft double thump at a resting pace, dry. Seamless loop.

*Use:* tension system (the engine varies rate).

### BR_COUGH_OLD
`durationSeconds: 4` · `loop: false` · `promptInfluence: 0.5` · 20 credits  
> A woman in her fifties with a smoker's chest cough: two raspy hacking coughs and a rough throat clear, close-miked, dry, no reverb.

*Use:* 韩, 2019: smoker's cough.

### BR_THROAT_CLEAR
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A woman in her fifties clearing her throat once before speaking into a microphone, raspy, close-miked, dry, no reverb.

*Use:* 韩's real-roll-call signature, before the PA voice.

### BR_SNORE_OLD
`durationSeconds: 20` · `loop: true` · `promptInfluence: 0.5` · 100 credits  
> A woman in her fifties snoring in deep sleep, slow heavy rasping snores, close-miked, dry, no reverb. Seamless loop.

*Use:* 韩 asleep behind the back-room curtain.

### EL_PA_CRACKLE
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A school public-address loudspeaker switching on: an electrical crackle, a pop and a low hum, no voice.

*Use:* every PA opening; hour ritual.

### EL_PA_FEEDBACK
`durationSeconds: 3` · `loop: false` · `promptInfluence: 0.5` · 15 credits  
> A brief high microphone feedback squeal from a cheap PA amplifier, rising then cut off, no voice.

*Use:* PA chain (kept low).

### EL_MIC_TAP
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> A finger tapping a desk microphone twice, two dull thumps through an amplifier, no voice.

*Use:* PA open.

### EL_RADIO_STATIC
`durationSeconds: 15` · `loop: true` · `promptInfluence: 0.5` · 75 credits  
> An old transistor radio between stations: steady hiss and crackling static with faint whistles, no speech, no music. Seamless loop.

*Use:* office radio after sign-off; hall swells.

### EL_PHONE_BELL_OLD
`durationSeconds: 10` · `loop: false` · `promptInfluence: 0.6` · 50 credits  
> An old office desk telephone with a mechanical bell: one faint single bell tick, a pause, then two normal rings with a long gap between them, close-miked, dry, no reverb.

*Use:* 01:10 and 03:33 call: a tick, then normal rings.

### EL_PHONE_PICKUP
`durationSeconds: 2` · `loop: false` · `promptInfluence: 0.6` · 10 credits  
> An old telephone handset lifted from its cradle, a plastic clack and the hook switch clicking up, close-miked, dry, no reverb.

*Use:* picking up the call.

### EL_DIAL_TONE
`durationSeconds: 6` · `loop: true` · `promptInfluence: 0.7` · 30 credits  
> A continuous steady telephone dial tone, one pure 450 Hz tone with no breaks, as heard from a handset earpiece. Seamless loop.

*Use:* after Y04; mainland dial tone is a continuous 450 Hz tone.

### EL_CRT_HUM
`durationSeconds: 15` · `loop: true` · `promptInfluence: 0.5` · 75 credits  
> An old CRT security monitor running: a faint high flyback whine over a low electrical hum and light static, steady, close-miked, dry, no reverb. Seamless loop.

*Use:* office CCTV monitor.

### EL_SCHOOL_BELL
`durationSeconds: 10` · `loop: false` · `promptInfluence: 0.6` · 50 credits  
> An old electric school bell with a steel clapper ringing continuously for eight seconds, harsh and loud, then stopping, close-miked, dry, no reverb.

*Use:* 05:30 起床铃.

### EL_HEATER
`durationSeconds: 15` · `loop: true` · `promptInfluence: 0.5` · 75 credits  
> A small electric bowl heater running: a faint electrical buzz with small ticks of the hot element, close-miked, dry, no reverb. Seamless loop.

*Use:* office 小太阳 heater.

### OUT_BOILER_START
`durationSeconds: 10` · `loop: false` · `promptInfluence: 0.5` · 50 credits  
> A coal-fired boiler starting up at dawn, heard from inside a building upstairs: a deep whoomp of ignition, then a growing low roar as the blower fan comes up.

*Use:* 05:30, from below (el -60).

### OUT_WIND_RETURN
`durationSeconds: 10` · `loop: false` · `promptInfluence: 0.5` · 50 credits  
> The first wind of a winter morning rushing in through a doorway that has just opened, a cold gust carrying loose snow, building and then settling into a steady breeze.

*Use:* ending 1, the doors open: the first wind since 01:00.

### AMB_TAPE_HISS
`durationSeconds: 30` · `loop: true` · `promptInfluence: 0.6` · 150 credits (Nice)  
> Faint hiss of an old cassette tape playing silence: soft steady tape noise with slight wow and flutter, no music, no voices, no clicks. Seamless loop.

*Use:* ADDED (Nice): the 1999 year signature, only if the engine has no procedural hiss.

### GS_TALLY_CLICK
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A single firm click of a handheld metal tally counter, a crisp mechanical clack, close-miked, dry, no reverb, then silence.

*Use:* 23:30 check, re-entering 302 at erasure 0, office desk.

### GS_TALLY_DOUBLE
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Two quick firm clicks of a handheld metal tally counter in rapid succession, crisp mechanical clacks, close-miked, dry, no reverb.

*Use:* mirror test: counted twice.

### GS_KNOCK_XU_GLASS
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Knuckles knocking on a thick frosted glass door from outside: one knock, a short pause, then two quick knocks, soft but clear, close-miked, dry, no reverb.

*Use:* 咚、咚咚 on glass; 02:00 descent and front door.

### GS_KNOCK_XU_WOOD
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Knocking from inside a closed wooden desk drawer: one knock, a short pause, then two quick knocks, hollow small wooden thuds, close-miked, dry, no reverb.

*Use:* 咚、咚咚 inside a wooden drawer; 414, 4F lap 3, office 04:44.

### GS_PALM_SLAM
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Two open palms slamming hard against a chained glass door from outside, a loud flat smack on glass, the doors jolting and a heavy steel chain jumping and clanking, close-miked, dry.

*Use:* JS2.

### GS_KNOCK_CHECK
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Three even, moderate knuckle knocks on a painted wooden dormitory door, evenly spaced and matter-of-fact, completely dry and dead, no echo, no reverb.

*Use:* 02:00 knock, then along empty rooms; 1999, dry.

### GS_CHAIN_DRAW
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A heavy steel chain slowly pulled out through two metal door push-handles, links hissing and scraping, then dropping and clattering onto a tiled floor, close-miked, dry.

*Use:* ending 1.

### GS_FROST_CREEP
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> Frost crystallising across a cold tiled floor: very fine crackling and tiny ice ticks spreading slowly, delicate and close, dry, no reverb.

*Use:* 01:58 drain, frost under the door.

### GS_SHIVER_BREATH
`durationSeconds: 5` · `loop: true` · `variations: 3` · 75 credits (Essential)  
> A cold girl shivering under a thin cotton net: shallow trembling breaths with faint teeth chattering, quiet, close-miked, dry, no reverb. Seamless loop.

*Use:* bed 6 from 00:00. Each take loops, and the three takes form a non-repeating pool (the engine switches takes at a loop boundary), so the all-night breath never repeats audibly.

### GS_SHIVER_SYNC
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A shivering girl holds her breath for a moment, releases it in a trembling exhale, then holds again, faint teeth chattering, close-miked, dry, no reverb.

*Use:* tension >= 7: holds when the player holds.

### GS_INK_FADE
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A soft hiss of ink soaking into damp paper and fading away, a faint wet sizzle dying into silence, close-miked, dry.

*Use:* writing from memory.

### GS_DRONE_LOW
`durationSeconds: 5` · `loop: true` · `variations: 3` · 75 credits (Essential)  
> A deep sub-bass tension drone: a slow pulsing low rumble around 40 Hz with faint harmonic grit, steady, no melody, no hits. Seamless loop.

*Use:* tension system, global.

### GS_DRONE_HIGH
`durationSeconds: 5` · `loop: true` · `variations: 3` · 75 credits (Essential)  
> A high thin cold-air tension tone: a faint glassy whistle like freezing air through a crack, steady, no melody, no hits. Seamless loop.

*Use:* tension system, global.

### GS_FLARE_STINGER
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A sudden bright whoosh like a flashlight flaring into the eyes, ending in one hard low impact hit, a sharp short stinger, dry.

*Use:* JS1, under D01.

### GS_PA_CHIME
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A two-tone public-address chime, ding then dong, a descending major third on a soft electronic bell, clean, dry, no reverb.

*Use:* real-roll-call signature (23:00, 05:30, endings).

### GS_WIND_DIES
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> The last winter wind gust exhaling slowly outside a window and dying away into complete dead calm.

*Use:* 01:00 hour card.

### GS_GLASS_FINGER
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Essential)  
> A fingertip slowly squeaking across a fogged wet mirror, writing a few short strokes, close-miked, dry.

*Use:* mirror: 楼下 written in the fog.

### GS_NET_SIGH
`durationSeconds: 5` · `loop: false` · `variations: 3` · 75 credits (Nice)  
> An old cotton mosquito net settling slowly, a soft fabric sigh as if something breathed out, close-miked, dry.

*Use:* bed 6 at tension peaks.

### GS_LOOP_PRESSURE
`durationSeconds: 5` · `loop: true` · `variations: 3` · 75 credits (Nice)  
> An ear-pressure tone: a low muffled hum that slowly swells like ears blocking under pressure, no melody. Seamless loop.

*Use:* 3F and 4F loops, rises each lap (engine gain).

### 2.5 Derived footsteps (0 credits; cut by `npm run assets:build`)

The engine plays `step_<surface>` for turns, walks and exit clips (CONTENT_GUIDE §13.6), one step at a time, so each file must hold exactly one step. They are cut from the generated sequences (`scripts/lib/derived-audio.ts` › `AUDIO_CUTS`: a span picked at an onset with a quiet lead-in and the step's whole decay, a short fade-out, then the normal loudness and mono build). The source sequences stay in §2.1 as raws; `assets:check` lists `FS_SLIPPER_TILE`, `FS_STAIRS_UP`, `FS_STAIRS_DOWN`, `FS_WET_TILE` and `FS_DUST_STEP` as "not in content" because content uses only their cuts.

| ID | File | Cut from | Span (s of the raw) | Surface |
|---|---|---|---|---|
| `step_tile` | `assets/audio/step_tile.m4a` | `FS_SLIPPER_TILE` | 5.90–6.50 | tile and terrazzo (302, corridor, hall, office, laundry) |
| `step_stairs` | `assets/audio/step_stairs.m4a` | `FS_STAIRS_UP` | 1.55–2.10 | the stairwell |
| `step_wet` | `assets/audio/step_wet.m4a` | `FS_WET_TILE` | 0.07–0.60 | 水房 |
| `step_dust` | `assets/audio/step_dust.m4a` | `FS_DUST_STEP` | 2.70–3.30 | 4F, 414 |
| `step_snow` | `assets/audio/step_snow.m4a` | `FS_SNOW_CRUNCH` | 1.69–2.20 | balcony, roof, outside |
| `step_concrete` | `assets/audio/step_concrete.m4a` | `FS_STAIRS_DOWN` | 4.64–5.12 | the basement |

## 3. Voice

### 3.1 What the catalogue offers (from `audio_voices_list`, 2026-11-28)

- **ElevenLabs, language "Chinese": 18 voices.** The metadata gives only gender, an age band (young or middle-aged; none are old) and a free-text description. **No voice is explicitly tagged mainland.** Jiayi Liang (1218) comes closest, described as "Local Mandarin female".
  - **Excluded, tagged Taiwanese:** Chen Jie (362), Jiayi Tang (1137), Liu Mei (389), Meiling Xu (1402), Meiling Zhang (1401), Wang Tao (391, "Traditional Chinese voice with a youthful Taiwanese accent") and Xinyi Zhang (1309).
  - **Excluded, accent risk:** Chan Ka-Ho (786) has a Cantonese-romanised name and Tan Wei Ming (791) a Hokkien/Malaysian-romanised one. Both may carry a Hong Kong or Southeast Asian Mandarin accent.
  - **Usable** (pinyin names, no regional tag): female young Jiayi Liang 1218, Jiayi Zhang 1387, Liu Zihan 787, Qingyu Chen 934, Wei Zhang 110, Yuhan Zhang 964; female middle-aged Qingyu Xu 1306 and Ruoxi Zhang 925; male young Haoran Chen 1358.
- **Google (Gemini TTS): 30 voices** marked `supportsAllLanguages`, with age bands young, middle-aged and old. Gemini TTS takes accent, age and texture as sustained direction (`systemInstruction`), and its Mandarin is expected to be mainland standard; the audition (§3.4) confirms it. **This is where the older and male voices come from:** Gacrux (707, female middle-aged, "Mature and experienced"), Algenib (696, male old, "Gravelly texture"), Alnilam (698, male middle-aged, "Firm and strong") and Sulafat (719, female middle-aged, "Warm and welcoming").
- **The ElevenLabs Chinese catalogue has no voice tagged old. Its two middle-aged women are described as warm and conversational, not raspy, and it has no usable mainland man past his twenties.** That confirms the DECISIONS §2 flag. No clone is used; everything below is a catalogue voice, sometimes with voice changing between catalogue voices.

### 3.2 Casting

| Role | Voice (name, id) | Model | Lines | Reason |
|---|---|---|---|---|
| 韩桂芝 (2019) | Gacrux (707) | Gemini 3.8 TTS (`sonic_boom`) | V01…V24 (20 lines) | One base voice for every 韩 (DESIGN §2.3, §3.1 rule 2). Gacrux is the catalogue's mature woman, and Gemini direction can set 54 or 34, a northern county accent and rasp from the same voice. The 2019 treatment is in §3.3. Fallback base: Ruoxi Zhang (925, ElevenLabs, "warm, low-pitched", middle-aged). |
| 韩桂芝 (1999, young) | Gacrux (707) | Gemini 3.8 TTS (`sonic_boom`) | Y01, Y02, Y03, Y04, E02 | Same voice as 2019, directed 20 years younger and crisper, with no pitch treatment (§3.3). |
| The book (young 韩, flat) | Gacrux (707) | Gemini 3.8 TTS (`sonic_boom`) | C01, C02, C03, C04, C05 | Same young-韩 voice, directed flat and mechanical: the book has no will (§3.1 rule 2). |
| 杜建国 | Alnilam (698) | Gemini 3.8 TTS (`sonic_boom`) | D01 | No usable ElevenLabs mainland man in his 40s (362 and 391 are Taiwanese; 786 is a Cantonese-name risk). "Firm and strong" suits a bark. |
| 庞大夫 | Algenib (696) | Gemini 3.8 TTS (`sonic_boom`) | P01 | The catalogue's only old male, "Gravelly texture". A rural Hebei accent is asked for in direction; it is heard through the phone filter. |
| 李秀兰 | Sulafat (719) | Gemini 3.8 TTS (`sonic_boom`) | M01 | Warm middle-aged woman, clearly distinct from Gacrux, so the mother is never confused with 韩. |
| 刘红霞 (1999, young) | Leda (711) | Gemini 3.8 TTS (`sonic_boom`) | E01 | Keeps the six ElevenLabs girls' voices for 2019 only, so no 1999 echo sounds like a living roommate. |
| 许静 | Qingyu Chen (934) | ElevenLabs v4 (`eleven_v4`) | X01…X12 (11 lines) | "Clear, gentle, and bright": the clarity X09 needs, a gentle shy register, and hoarseness added by tags on the cold lines. |
| 周宁 | Yuhan Zhang (964) | ElevenLabs v4 (`eleven_v4`) | ZN01 | "Calm and natural": a quiet, steady "到". Close in register to 许静, so X02 can land between them (§3.3). |
| 李佳怡 | Jiayi Liang (1218) | ElevenLabs v4 (`eleven_v4`) | R01, R13, R15, R22, R25 | The only voice described as "Local Mandarin". Crisp and correct for the 学习委员. |
| 王小雨 | Liu Zihan (787) | ElevenLabs v4 (`eleven_v4`) | R02, R05, R10, R11, R12, R17 | Young, relaxed and chatty, "like chatting with a friend": the ghost-story gossip. Sniffles come from tags. |
| 孙婷 | Jiayi Zhang (1387) | ElevenLabs v4 (`eleven_v4`) | R03, R06, R09, R14, R18, R19 | A trained drama actress with news delivery: range for deadpan dryness (R06, R09) and the urgent phone shout (R19). |
| 马晓蕾 | Wei Zhang (110) | ElevenLabs v4 (`eleven_v4`) | R04, R16, R20, R21, R23 | Calm and soothing: the softest voice for barely audible lines and the sleep-talk. |
| 播音员 (county radio) | Haoran Chen (1358) | ElevenLabs v4 (`eleven_v4`) | A01, A02, VX01 | A male announcer, so the radio is never mistaken for 韩's PA when both reach the player filtered through the building. ElevenLabs returns word timings for the VX01 retime. Fallback: Gemini Charon (702) with "mainland China county radio announcer, standard broadcast Putonghua". |

**Base `systemInstruction` per Gemini role** (sent as comma-separated descriptors; the line table's direction is appended for that line):

- 韩桂芝 (2019): `Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone`
- 韩桂芝 (1999, young): `Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone`
- The book (young 韩, flat): `Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone`
- 杜建国: `Man in his forties, northern mainland Mandarin, hard, loud, barking, authoritarian school official, furious, close dry microphone`
- 庞大夫: `Man in his fifties, rural northern Mandarin with a countryside Hebei accent, gravelly, kind, worried, speaking into an old telephone, a little loud as if the line is bad, close dry microphone`
- 李秀兰: `Rural northern woman in her late forties, mainland Mandarin, warm, tender, out of breath from hurrying through deep snow, calling softly, close dry microphone`
- 刘红霞 (1999, young): `Girl aged 17, mainland Mandarin, running and shouting, desperate, breathless, close dry microphone`

ElevenLabs roles take their direction as inline tags (shown in the line table), with `stability` as given: 许静 stability 0.4 (hoarse lines), 0.5 (X09-X12); 周宁 stability 0.5; 李佳怡 stability 0.5; 王小雨 stability 0.4; R10 0.9; 孙婷 stability 0.5; 马晓蕾 stability 0.5; 播音员 (county radio) stability 0.7. `similarityBoost` stays at the default 0.75; `useSpeakerBoost` is on.

### 3.3 One voice for 韩桂芝 at 54 and at 34, and other conversions

The catalogue has no raspy northern woman in her fifties, so 韩 is built from one base voice (Gacrux 707) in three layers. The first two are free.

1. **Direction.** 2019 lines: "aged 54, low raspy smoker's voice, flat, tired". 1999 lines and the book: "aged 34, crisp, brisk" or "flat monotone". The same speaker and accent descriptors are used in both, so they read as one woman.
2. **A mild ffmpeg treatment on the 2019 lines only:** down 1 semitone with formants preserved, so she sounds heavier rather than artificial; chest up, presence and air down, so she sounds older and duller; light compression and soft saturation for grit. The 1999 lines get a slight presence lift and no pitch change, so the 20-year gap is audible.

```sh
# 2019 韩 (V01–V24): chosen take -> processed raw
ffmpeg -i assets/src/assets/audio/vo/takes/v08_t1.mp3 -af "rubberband=pitch=0.9439:formant=preserved,highpass=f=80,equalizer=f=250:t=q:w=1.0:g=2,equalizer=f=3200:t=q:w=1.2:g=-2.5,highshelf=f=8000:g=-3,acompressor=threshold=-20dB:ratio=2.5:attack=5:release=120,asoftclip=type=tanh:threshold=0.85" -ar 48000 -ac 1 -c:a pcm_s24le assets/src/assets/audio/vo/v08.wav
# 1999 韩 and the book (Y01–Y04, E02, C01–C05)
ffmpeg -i assets/src/assets/audio/vo/takes/y01_t1.mp3 -af "highpass=f=90,equalizer=f=4000:t=q:w=1.5:g=1.5" -ar 48000 -ac 1 -c:a pcm_s24le assets/src/assets/audio/vo/y01.wav
```

   If 2019 still reads too young, go to at most −1.5 semitones (`pitch=0.917`), or use `formant=shifted` for a darker timbre. Go no further: beyond that it sounds processed.
3. **Contingency: voice change for texture.** If the audition shows 2019 韩 smooth rather than raspy, re-speak the chosen 2019 takes with `audio_voice_change` into **Vivienne Ashford (1304)**, an ElevenLabs catalogue voice described as having "a smoky resonance and texture" (`similarityBoost` 0.55, `stability` 0.4). Speech-to-speech keeps the Mandarin performance, timing and accent of the source and changes only the timbre. Then apply step 2 without the pitch shift. Estimate: about 84 s of 2019 speech × 4 = **336 credits**. Check the exact price with `simulate_cost` on the real takes first.

**X02 (许静 in 周宁's slot, "almost her voice").** Generate the line in 周宁's voice (Yuhan Zhang 964, `[hoarse] 到。`). Re-speak it with `audio_voice_change` into 许静's voice (Qingyu Chen 934) at `similarityBoost: 0.5`, so it lands between the two voices. Cost: 4 TTS + about 4 for the change.

**V17's 8 s of breath on the mic.** The Gemini direction asks for audible unsteady breathing, and the line starts with `<breath>`. *As built (polish round 3):* the build puts a 6.0 s pre-roll in front of the 6.43 s take (`scripts/lib/derived-audio.ts` › `AUDIO_PREROLLS`), made only from the take itself: its room tone (0.55–1.55 s, ping-ponged so the bed has no seam) with its two breaths placed over it (breath A = 0–0.5 s, B = 4.25–4.85 s: A×0.7 at 0.35 s, B×0.4 at 1.95 s, A×0.8 at 3.25 s at 0.95 speed, A×0.6 at 4.55 s at 1.04, B×0.22 at 5.30 s at 0.97), then the untouched take. The built `v17.m4a` is 12.43 s and 六号床 starts at 7.9 s; `assets/voice_timings.json` › V17 is shifted by +6.0 s. The 50-credit SFX contingency was not used.

**V13 split at the chip.** Generate part a and part b as two calls, each with its own `systemInstruction` (two `V13` rows with `"part"` in §3.7). The build joins them with 2.0 s of silence into `v13.m4a` and records two cue ranges, so the engine can play part a, wait for [三〇二的], then play part b.

### 3.4 Order, takes and selection

1. **Casting audition (30 credits; human listening required).** V08 and Y01 on Gacrux (707) and on the fallback Ruoxi Zhang (925, as `[tired] [raspy]` / `[crisp]` tags), plus VX01 on Gemini Charon (702) against Haoran Chen. The first lines of every other voice (R01–R04, ZN01, X01) form the second step. A listener confirms **mainland 普通话, no Taiwanese features** before the batch runs: retroflex zh/ch/sh/r clearly present, neutral tones present (门锁了, 喊呢, 是你吗), 儿化 where the script writes it (今儿, 这天儿), and no Taiwanese lilt.
2. Everything else, one take each, except as shown in the table: **two takes** for V09, V17, V19, V20, D01, M01, X01, ZN01 and VX01 (hero lines, or lines that repeat and need to alternate); **four takes each for X09 and X10, recorded last.**
3. **Choosing X09 and X10:** run `audio_timing_get` on all four takes. Keep takes whose word is exactly 到 or 嗯, with a clean onset (no breath click or noise in the first 50 ms) and no tail artefact (silencedetect after the word ends), and no tag read aloud. Then prefer by length: X09 "到" spoken 0.35–0.6 s, unhurried; X10 "嗯" 0.3–0.7 s, falling. A human makes the final pick from at most two finalists. If all four fail, re-roll two more (+12 credits per line).
4. Any line whose words do not match the script is re-rolled once at the same settings, then once with `stability` +0.1 (ElevenLabs) or a shorter `systemInstruction` (Gemini).

### 3.5 Text normalisation and pronunciation

- **TTS input differs from the subtitle in these ways only:** 〇 becomes 零 (三〇二 is read sān líng èr, digit by digit, never 三百零二); stage cues in （） are removed; tags or events are added. Subtitles keep the DESIGN text exactly.
- **Check these readings** in the timing words or by ear, and fix with IPA in slashes (both models accept `/…/`) if wrong:
  - 应到 = yīng dào (V08, V19, V22–V24), not yìng;
  - 处分 = chǔfèn (R15, R17);
  - 背个处分 = bēi (R17);
  - 答到 / 答应 = dá dào / dāying (C05, R19, R22, E02);
  - 嗯 = a nasal ǹg (X10), never ēn;
  - 寻思 = xúnsi (V13);
  - 黑夜 is northern colloquial for "tonight" in 今儿黑夜 / 那天黑夜 (P01, V13); keep it.
- 一、二、三、四、五 in VX01 and Y02 are counting yī èr sān sì wǔ, with no tone sandhi on 一.

### 3.6 Line table (71 lines)

Credits = per take × takes. Direction gives the performance; for ElevenLabs lines the inline tags are already in the TTS input (§3.7). For Gemini lines the descriptors after **sys+** are appended to the role's base `systemInstruction`.

| ID | File | Speaker | Text | Direction | Credits |
|---|---|---|---|---|---|
| V01 | `assets/audio/vo/v01.m4a` | 韩 (PA) | （电流声）喂，喂。都上床啊，马上熄灯。三〇二，准备点名。 | 22:58, PA chain and radio behind at runtime. （电流声） is EL_PA_CRACKLE laid in at the head by the build, not spoken. **sys+** routine, bored, into a desk microphone. Voice: Gacrux 707. | 6 |
| V02 | `assets/audio/vo/v02.m4a` | 韩 (PA) | 三〇二，点名。 | Real signature: GS_PA_CHIME, then BR_THROAT_CLEAR, then this (the build sequences them). **sys+** formal, flat, official. Voice: Gacrux 707. | 2 |
| V03 | `assets/audio/vo/v03.m4a` | 韩 (PA) | 李佳怡。 | One clip per name, read off the list in bed order; reused at 05:30 and in ending 2. **sys+** reading a name off a list, flat, falling pitch. Voice: Gacrux 707. | 2 |
| V04 | `assets/audio/vo/v04.m4a` | 韩 (PA) | 王小雨。 | One clip per name, read off the list in bed order; reused at 05:30 and in ending 2. **sys+** reading a name off a list, flat, falling pitch. Voice: Gacrux 707. | 2 |
| V05 | `assets/audio/vo/v05.m4a` | 韩 (PA) | 孙婷。 | One clip per name, read off the list in bed order; reused at 05:30 and in ending 2. **sys+** reading a name off a list, flat, falling pitch. Voice: Gacrux 707. | 2 |
| V06 | `assets/audio/vo/v06.m4a` | 韩 (PA) | 周宁。 | One clip per name, read off the list in bed order; reused at 05:30 and in ending 2. **sys+** reading a name off a list, flat, falling pitch. Voice: Gacrux 707. | 2 |
| V07 | `assets/audio/vo/v07.m4a` | 韩 (PA) | 马晓蕾。 | One clip per name, read off the list in bed order; reused at 05:30 and in ending 2. **sys+** reading a name off a list, flat, falling pitch. Voice: Gacrux 707. | 2 |
| V08 | `assets/audio/vo/v08.m4a` | 韩 (PA) | ……三〇二，应到五人，实到五人。睡觉。 | A long tired hum first (the sigh event); tired, refusing. Check 应 is read yīng. **sys+** begins with a long tired hum, tired, refusing, final. **events** `<sigh>`. Voice: Gacrux 707. | 6 |
| V09 | `assets/audio/vo/v09.m4a` | 韩 (PA) | ……周宁？ | Repeats while the prompt waits (23:00, 05:30). Two takes so repeats alternate. **sys+** questioning, waiting, a little impatient. Voice: Gacrux 707. | 4 (2 × 2) |
| V10 | `assets/audio/vo/v10.m4a` | 韩 | ……又一年了。那张纸，我要是扔进炉子里，也就啥都没了。我没扔。我留着呢，静静。……留着有啥用。 | 01:00-01:40 through the boiler-room door; heavy occlusion at runtime; a cough after. **sys+** talking to herself, quiet, bitter, grieving, muttering. **events** `<cough>`. Voice: Gacrux 707. | 12 |
| V13 | `assets/audio/vo/v13.m4a` | 韩 | ……谁在那儿？……三〇二的。那天黑夜，是我让她出去的，我说给她留门。主任来了，我说不知道。她敲门，我听见了。我寻思等主任走远了，十二点就给她开……后来就没敢。……二十年了。 | 04:44+, through the back-room curtain. Generate as two calls split at the chip [三〇二的] (part a = ……谁在那儿？); the build joins them with 2.0 s of silence into one file and records the cue offsets. **sys+** part a: startled, wary; part b: confessing, ashamed, slow, voice breaking. Voice: Gacrux 707. | 18 |
| V15 | `assets/audio/vo/v15.m4a` | 韩 | ……写上了？……许静。……回去吧，要点名了。 | 05:25 if the player is in the office; she sees the book. **sys+** stunned, very quiet, then gentle and tired. Voice: Gacrux 707. | 6 |
| V16 | `assets/audio/vo/v16.m4a` | 韩 (PA) | 起床了。各宿舍点名。三〇二。 | 05:30, after the bell; chime and throat-clear sequenced by the build. **sys+** morning routine announcement, flat, tired. Voice: Gacrux 707. | 4 |
| V17 | `assets/audio/vo/v17.m4a` | 韩 (PA) | ……六号床。……许静。 | Endings 1 and 2b; 8 s of breath on the mic first (built: a 6.0 s pre-roll from the take's own breaths, §3.3; file 12.43 s, 六号床 at 7.9 s), radio off. Hero line. **sys+** audible unsteady breathing before speaking, very quiet, trembling, saying a name she has not said in twenty years. **events** `<breath>` `<breath>`. Voice: Gacrux 707. | 12 (2 × 6) |
| V19 | `assets/audio/vo/v19.m4a` | 韩 (PA) | ……三〇二，应到六人，实到六人。 | Ending 1; her voice breaks on the last 六. Hero line. **sys+** voice cracking and breaking on the last word, holding back tears. Voice: Gacrux 707. | 8 (2 × 4) |
| V20 | `assets/audio/vo/v20.m4a` | 韩 | ……我开不了。你开吧。 | Ending 1; UNFILTERED, close, through the open service window: the only clean 2019 韩 line. Hero line. **sys+** close, exhausted, ashamed, very quiet, simple. Voice: Gacrux 707. | 8 (2 × 4) |
| V21 | `assets/audio/vo/v21.m4a` | 韩 (PA) | 四号床……空床。 | Ending 2; puzzled, then certain. **sys+** puzzled, then certain, flat. Voice: Gacrux 707. | 2 |
| V22 | `assets/audio/vo/v22.m4a` | 韩 (PA) | 三〇二，应到四人，实到四人。 | Ending 2a. **sys+** routine, flat, untroubled. Voice: Gacrux 707. | 4 |
| V23 | `assets/audio/vo/v23.m4a` | 韩 (PA) | 三〇二，应到五人，实到五人。 | Ending 2b. **sys+** routine, flat. Voice: Gacrux 707. | 4 |
| V24 | `assets/audio/vo/v24.m4a` | 韩 (PA) | 三〇二，应到五人，实到…… | Ending 3; unfinished, trails off. **sys+** tired, trailing off unfinished, voice fading. Voice: Gacrux 707. | 4 |
| Y01 | `assets/audio/vo/y01.m4a` | 1999 韩 (young) | 查寝。三〇二，开门。杜主任让查的。 | 02:00 at the door; no PA, no radio, echo-less steps (FS_1999_COTTON). **sys+** outside a door, businesslike, cold, a little defensive. Voice: Gacrux 707. | 4 |
| Y02 | `assets/audio/vo/y02.m4a` | 1999 韩 | 一、二、三、四、五……六号，许静——（笔声）缺。 | 02:00, refused. The pen stroke (OB_PEN_WRITE) is laid into the pause by the build; widen the pause to ~1.2 s. **sys+** counting heads by rote, flat, a hesitation before the sixth name, then curt. **events** `<short pause>`. Voice: Gacrux 707. | 8 |
| Y03 | `assets/audio/vo/y03.m4a` | 1999 韩 | 三〇二，缺一人。 | 02:00, door opened. **sys+** curt, recording an absence. Voice: Gacrux 707. | 2 |
| Y04 | `assets/audio/vo/y04.m4a` | 1999 韩 | ……到了。 | 01:10, in the earpiece (phone filter at runtime): a quick lie. **sys+** a quick lie into a telephone, flat, avoiding. Voice: Gacrux 707. | 2 |
| E02 | `assets/audio/vo/e02.m4a` | 1999 韩 | 回去睡觉！再闹扣分！谁叫你们都别答应，答应了就是串通夜不归宿！ | Loop 1 echo, shouted up the stairwell from below; echo-less at runtime. **sys+** shouting up a stairwell, angry, frightened underneath, scolding. Voice: Gacrux 707. | 8 |
| C01 | `assets/audio/vo/c01.m4a` | The book (young 韩, flat) | 三〇二，周宁。 | 04:44; no chime, no radio, no room tone, unlabelled; the engine filters it less each time. Voice: Gacrux 707. | 2 |
| C02 | `assets/audio/vo/c02.m4a` | The book (young 韩, flat) | 周宁。 | 04:44; no chime, no radio, no room tone, unlabelled; the engine filters it less each time. Voice: Gacrux 707. | 2 |
| C03 | `assets/audio/vo/c03.m4a` | The book (young 韩, flat) | 周宁，到我这儿来一趟。 | 04:44; no chime, no radio, no room tone, unlabelled; the engine filters it less each time. Voice: Gacrux 707. | 4 |
| C04 | `assets/audio/vo/c04.m4a` | The book (young 韩, flat) | 周宁，你在哪个屋？ | 04:44; no chime, no radio, no room tone, unlabelled; the engine filters it less each time. Voice: Gacrux 707. | 2 |
| C05 | `assets/audio/vo/c05.m4a` | The book (young 韩, flat) | 周宁，答到。 | 04:44; no chime, no radio, no room tone, unlabelled; the engine filters it less each time. Voice: Gacrux 707. | 2 |
| D01 | `assets/audio/vo/d01.m4a` | 杜建国 | 三〇二！人呢？！记上——夜不归宿！锁门！ | JS1, under GS_FLARE_STINGER; echo-less. Hero line. Voice: Alnilam 698. | 8 (2 × 4) |
| P01 | `assets/audio/vo/p01.m4a` | 庞大夫 | 喂？七号楼不？我家属院老庞。今儿黑夜三〇二有个女娃，叫许静，来给同学拿退烧药，我不在家，叫她等了老半天。药我搁信封里了，一次一片。她提了两壶开水回去的，到了没？……这天儿零下二十多度，你可给她开开门啊。……喂？大姐？ | 01:10 / 03:33; phone filter and tape hiss at runtime. Voice: Algenib 696. | 22 |
| M01 | `assets/audio/vo/m01.m4a` | 李秀兰 | 静静……妈来了。快，穿上。 | Ending 1; far, warm, out of breath (distance by the engine). Voice: Sulafat 719. | 8 (2 × 4) |
| E01 | `assets/audio/vo/e01.m4a` | 1999 刘红霞 (young) | 阿姨！许静在外面！ | Loop 1 echo; running on plaster (FS_GIRLS_RUN), echo-less. Voice: Leda 711. | 2 |
| X01 | `assets/audio/vo/x01.m4a` | 许静 | 到。 | 23:00; hoarse, close, from bed 6, not the PA. **tags** `[hoarse]` `[shivering]`. Voice: Qingyu Chen 934. | 12 (2 × 6) |
| X02 | `assets/audio/vo/x02.m4a` | 许静 | 到。 | 23:00 when 周宁 is silent: in 周宁's slot, almost her voice. Plan: TTS in 周宁's voice (964), then audio_voice_change to 许静 (934) at similarityBoost 0.5 so it lands between them. **tags** `[hoarse]`. Voice: TTS Yuhan Zhang 964 → change to Qingyu Chen 934. | 4 + ~4 change |
| X03 | `assets/audio/vo/x03.m4a` | 许静 | ……三〇二的？ | JS2; through glass, pleading, never menacing. **tags** `[hoarse]` `[pleading]`. Voice: Qingyu Chen 934. | 6 |
| X04 | `assets/audio/vo/x04.m4a` | 许静 | ……我叫许静。 | Through glass. **tags** `[hoarse]` `[softly]`. Voice: Qingyu Chen 934. | 6 |
| X05 | `assets/audio/vo/x05.m4a` | 许静 | 我去给晓燕拿药了。阿姨说给我留门的。 | Through glass; still trusting. **tags** `[hoarse]` `[trusting]`. Voice: Qingyu Chen 934. | 8 |
| X06 | `assets/audio/vo/x06.m4a` | 许静 | ……门锁了。 | Through glass; a small voice. **tags** `[hoarse]` `[small voice]`. Voice: Qingyu Chen 934. | 6 |
| X08 | `assets/audio/vo/x08.m4a` | 许静 | 阿姨……查寝了吗？我在这儿呢。您给我记上。 | CCTV speaker; double-filtered at runtime. **tags** `[hoarse]` `[shivering]`. Voice: Qingyu Chen 934. | 10 |
| X09 | `assets/audio/vo/x09.m4a` | 许静 | 到。 | Ending 1 and 2b; CLEAR, close, unfiltered, not hoarse. THE most important line: 4 takes, record last; choose by timing (onset, length 0.35-0.6 s) and cleanliness. **tags** `[soft, clear voice]`. Voice: Qingyu Chen 934. | 24 (4 × 6) |
| X10 | `assets/audio/vo/x10.m4a` | 许静 | 嗯。 | Ending 1; to her mother, very small. 4 takes, record last; reject any take read as ēn or with a spelled-out vowel. **tags** `[very small, tender voice]`. Voice: Qingyu Chen 934. | 24 (4 × 6) |
| X11 | `assets/audio/vo/x11.m4a` | 许静 | ……我记得你。周宁。 | Ending 2, whisper over the final card. **tags** `[whispers]`. Voice: Qingyu Chen 934. | 6 |
| X12 | `assets/audio/vo/x12.m4a` | 许静 | 我叫许静。言午许，不是双人徐。小学老师总写错，我就一回一回地改…… | Loop 2 echo over the PA; reading her composition aloud, shy, clear (not hoarse). **tags** `[shy]` `[reading aloud]`. Voice: Qingyu Chen 934. | 12 |
| ZN01 | `assets/audio/vo/zn01.m4a` | 周宁 | 到。 | The player's answer at every roll call. Two takes (alternate). **tags** `[quiet, steady voice]`. Voice: Yuhan Zhang 964. | 12 (2 × 6) |
| R01 | `assets/audio/vo/r01.m4a` | 李佳怡 | 到。 | Roll calls; crisp. **tags** `[crisp]`. Voice: Jiayi Liang 1218. | 2 |
| R02 | `assets/audio/vo/r02.m4a` | 王小雨 | 到。 | Roll calls; sniffly. **tags** `[sniffles]`. Voice: Liu Zihan 787. | 4 |
| R03 | `assets/audio/vo/r03.m4a` | 孙婷 | 到。 | Roll calls; bored. **tags** `[bored, flat]`. Voice: Jiayi Zhang 1387. | 4 |
| R04 | `assets/audio/vo/r04.m4a` | 马晓蕾 | 到。 | Roll calls; barely audible. **tags** `[barely audible whisper]`. Voice: Wei Zhang 110. | 6 |
| R05 | `assets/audio/vo/r05.m4a` | 王小雨 | 你们知道不，七号楼开春就拆了，听说四楼以前…… | Prologue; rumour opener, cut off. **tags** `[quick, hushed, excited]`. Voice: Liu Zihan 787. | 10 |
| R06 | `assets/audio/vo/r06.m4a` | 孙婷 | 又来了。 | Prologue. **tags** `[dry, bored]`. Voice: Jiayi Zhang 1387. | 4 |
| R09 | `assets/audio/vo/r09.m4a` | 孙婷 | 要死啊……干嘛？ | Curtain pulled (any roommate uses rustle plus this line or a groan). **tags** `[groggy, annoyed]`. Voice: Jiayi Zhang 1387. | 6 |
| R10 | `assets/audio/vo/r10.m4a` | "王小雨" (the book, borrowed voice) | 周宁……陪我去趟厕所呗…… | 00:20, from the door direction; too even (stability 0.9). Uses 周宁, which the real 王小雨 never does. **tags** `[flat, even monotone]`. Voice: Liu Zihan 787. | 8 |
| R11 | `assets/audio/vo/r11.m4a` | 王小雨 | 宁宁……你醒着没……我真憋不住了，陪我去趟厕所呗。 | 03:00, real; from beside you, out of bed (stability 0.4). **tags** `[whispers]` `[urgent, embarrassed]`. Voice: Liu Zihan 787. | 12 |
| R12 | `assets/audio/vo/r12.m4a` | 王小雨 | 我表姐说，那个女生姓徐，双人徐……冻死在楼门口的。学校说她跟社会上的人跑了，谁知道呢。表姐还说，韩姨每年这天半夜都上四楼。 | 03:00, through the stall wall. **tags** `[hushed, gossiping]`. Voice: Liu Zihan 787. | 18 |
| R13 | `assets/audio/vo/r13.m4a` | 李佳怡 | ……查寝？开门啊…… | 02:00, half asleep. **tags** `[half asleep, mumbling]`. Voice: Jiayi Liang 1218. | 8 |
| R14 | `assets/audio/vo/r14.m4a` | 孙婷 (sleep) | ……是许静，在楼下喊呢…… | 01:55 replay. **tags** `[sleep-talking, mumbling]`. Voice: Jiayi Zhang 1387. | 8 |
| R15 | `assets/audio/vo/r15.m4a` | 李佳怡 (sleep) | 主任说了……谁开门……一样处分…… | 01:55 replay. Check 处分 = chǔfèn. **tags** `[sleep-talking, mumbling]`. Voice: Jiayi Liang 1218. | 10 |
| R16 | `assets/audio/vo/r16.m4a` | 马晓蕾 (sleep) | 她会冻坏的…… | 01:55 replay. **tags** `[sleep-talking, barely audible]`. Voice: Wei Zhang 110. | 8 |
| R17 | `assets/audio/vo/r17.m4a` | 王小雨 (sleep) | 高考前背个处分，你就完了…… | 01:55 replay; then all four turn over at once. Check 背 = bēi, 处分 = chǔfèn. **tags** `[sleep-talking, mumbling]`. Voice: Liu Zihan 787. | 8 |
| R18 | `assets/audio/vo/r18.m4a` | 孙婷 | 老周？……是你吗？ | 03:00 recovery (erasure >= 1). **tags** `[whispers, uncertain]`. Voice: Jiayi Zhang 1387. | 8 |
| R19 | `assets/audio/vo/r19.m4a` | 孙婷 (phone) | 老周！别答应！那不是韩姨！ | 04:44, first answer; phone filter at runtime. **tags** `[urgent, shouting]`. Voice: Jiayi Zhang 1387. | 8 |
| R20 | `assets/audio/vo/r20.m4a` | 马晓蕾 (sleep) | ……静静，你冷不冷……把我被子拿去…… | 03:00. **tags** `[sleep-talking, barely audible, worried]`. Voice: Wei Zhang 110. | 12 |
| R21 | `assets/audio/vo/r21.m4a` | 马晓蕾 (sleep) | ……六号床，回来了？ | Erasure 2, as you pass. **tags** `[sleep-talking, barely audible]`. Voice: Wei Zhang 110. | 10 |
| R22 | `assets/audio/vo/r22.m4a` | 李佳怡 | 宁宁！答到啊！ | 05:30 if hesitating; a hiss. **tags** `[urgent whisper]`. Voice: Jiayi Liang 1218. | 6 |
| R23 | `assets/audio/vo/r23.m4a` | 马晓蕾 | ……六号床那边，不冷了。 | Ending 1 coda. **tags** `[soft, relieved]`. Voice: Wei Zhang 110. | 6 |
| R25 | `assets/audio/vo/r25.m4a` | 李佳怡 | 咱屋一直四个人啊。 | Ending 2. **tags** `[puzzled, matter-of-fact]`. Voice: Jiayi Liang 1218. | 8 |
| A01 | `assets/audio/vo/a01.m4a` | 播音员 | ……后半夜风力减弱，无风，最低气温零下二十二度…… | 23:50, through the floor (radio filter at runtime). Generated with the full forecast 「……今天夜间到明天白天，晴，后半夜……」; the build cuts the raw at 2.80 s, in the silence before 后 (`AUDIO_CUTS`, 10 ms fade-in), because 晴 contradicted the snow: the game file is 4.19 s and `voice_timings.json` starts at 后. **tags** `[calm radio announcer]`. Voice: Haoran Chen 1358. | 12 |
| A02 | `assets/audio/vo/a02.m4a` | 播音员 | ……本台今天的节目全部播送完毕，感谢您的收听，明天早上五点三十分再见。 | 01:00; reused in ending 3. **tags** `[calm radio announcer, warm]`. Voice: Haoran Chen 1358. | 14 |
| VX01 | `assets/audio/vo/vx01.m4a` | 播音员 (exercise count) | 一、二、三、四、五……五……五…… | M_EXERCISE count, PA chain. Even beats, then 五 sticks with growing gaps and flattening pitch; never reaches 六. The build re-times each number onto the music's beat grid from audio_timing_get. Two takes. **tags** `[crisp, rhythmic count]`. Voice: Haoran Chen 1358. | 20 (2 × 10) |
| | | | | **TTS subtotal** | **536** |

### 3.7 Exact TTS inputs (for the generating agent)

One JSON object per call: model, voice id, exact `text`, the full `systemInstruction` for Gemini lines, `stability` for ElevenLabs lines, and takes. V13 is two calls (`"part": "a"` and `"b"`), joined by the build. Notation follows `audio_tts_direction` (re-read 2026-11-28). For `sonic_boom`, `text` holds only the script and the inline events `<breath>`, `<sigh>`, `<cough>` and `<short pause>`; any other word in it is read aloud, and all direction goes in `systemInstruction`. For `eleven_v4`, direction is inline `[tags]` that describe something heard.

```jsonl
{"id": "V01", "model": "sonic_boom", "voiceId": 707, "text": "喂，喂。都上床啊，马上熄灯。三零二，准备点名。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, routine, bored, into a desk microphone"}
{"id": "V02", "model": "sonic_boom", "voiceId": 707, "text": "三零二，点名。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, formal, flat, official"}
{"id": "V03", "model": "sonic_boom", "voiceId": 707, "text": "李佳怡。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, reading a name off a list, flat, falling pitch"}
{"id": "V04", "model": "sonic_boom", "voiceId": 707, "text": "王小雨。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, reading a name off a list, flat, falling pitch"}
{"id": "V05", "model": "sonic_boom", "voiceId": 707, "text": "孙婷。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, reading a name off a list, flat, falling pitch"}
{"id": "V06", "model": "sonic_boom", "voiceId": 707, "text": "周宁。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, reading a name off a list, flat, falling pitch"}
{"id": "V07", "model": "sonic_boom", "voiceId": 707, "text": "马晓蕾。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, reading a name off a list, flat, falling pitch"}
{"id": "V08", "model": "sonic_boom", "voiceId": 707, "text": "<sigh> ……三零二，应到五人，实到五人。睡觉。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, begins with a long tired hum, tired, refusing, final"}
{"id": "V09", "model": "sonic_boom", "voiceId": 707, "text": "……周宁？", "takes": 2, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, questioning, waiting, a little impatient"}
{"id": "V10", "model": "sonic_boom", "voiceId": 707, "text": "……又一年了。那张纸，我要是扔进炉子里，也就啥都没了。我没扔。我留着呢，静静。……留着有啥用。<cough>", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, talking to herself, quiet, bitter, grieving, muttering"}
{"id": "V13", "part": "a", "model": "sonic_boom", "voiceId": 707, "text": "……谁在那儿？", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, startled, wary, calling out quietly from behind a curtain"}
{"id": "V13", "part": "b", "model": "sonic_boom", "voiceId": 707, "text": "……三零二的。那天黑夜，是我让她出去的，我说给她留门。主任来了，我说不知道。她敲门，我听见了。我寻思等主任走远了，十二点就给她开……后来就没敢。……二十年了。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, confessing, ashamed, slow, voice breaking"}
{"id": "V15", "model": "sonic_boom", "voiceId": 707, "text": "……写上了？……许静。……回去吧，要点名了。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, stunned, very quiet, then gentle and tired"}
{"id": "V16", "model": "sonic_boom", "voiceId": 707, "text": "起床了。各宿舍点名。三零二。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, morning routine announcement, flat, tired"}
{"id": "V17", "model": "sonic_boom", "voiceId": 707, "text": "<breath> ……六号床。<breath> ……许静。", "takes": 2, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, audible unsteady breathing before speaking, very quiet, trembling, saying a name she has not said in twenty years"}
{"id": "V19", "model": "sonic_boom", "voiceId": 707, "text": "……三零二，应到六人，实到六人。", "takes": 2, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, voice cracking and breaking on the last word, holding back tears"}
{"id": "V20", "model": "sonic_boom", "voiceId": 707, "text": "……我开不了。你开吧。", "takes": 2, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, close, exhausted, ashamed, very quiet, simple"}
{"id": "V21", "model": "sonic_boom", "voiceId": 707, "text": "四号床……空床。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, puzzled, then certain, flat"}
{"id": "V22", "model": "sonic_boom", "voiceId": 707, "text": "三零二，应到四人，实到四人。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, routine, flat, untroubled"}
{"id": "V23", "model": "sonic_boom", "voiceId": 707, "text": "三零二，应到五人，实到五人。", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, routine, flat"}
{"id": "V24", "model": "sonic_boom", "voiceId": 707, "text": "三零二，应到五人，实到……", "takes": 1, "systemInstruction": "Woman aged 54, northern mainland Mandarin, clipped county accent, low raspy smoker's voice, flat, tired, unhurried, close dry microphone, tired, trailing off unfinished, voice fading"}
{"id": "Y01", "model": "sonic_boom", "voiceId": 707, "text": "查寝。三零二，开门。杜主任让查的。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone, outside a door, businesslike, cold, a little defensive"}
{"id": "Y02", "model": "sonic_boom", "voiceId": 707, "text": "一、二、三、四、五……六号，许静——<short pause> 缺。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone, counting heads by rote, flat, a hesitation before the sixth name, then curt"}
{"id": "Y03", "model": "sonic_boom", "voiceId": 707, "text": "三零二，缺一人。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone, curt, recording an absence"}
{"id": "Y04", "model": "sonic_boom", "voiceId": 707, "text": "……到了。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone, a quick lie into a telephone, flat, avoiding"}
{"id": "E02", "model": "sonic_boom", "voiceId": 707, "text": "回去睡觉！再闹扣分！谁叫你们都别答应，答应了就是串通夜不归宿！", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, clipped county accent, crisp, brisk, firm dormitory supervisor, close dry microphone, shouting up a stairwell, angry, frightened underneath, scolding"}
{"id": "C01", "model": "sonic_boom", "voiceId": 707, "text": "三零二，周宁。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone"}
{"id": "C02", "model": "sonic_boom", "voiceId": 707, "text": "周宁。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone"}
{"id": "C03", "model": "sonic_boom", "voiceId": 707, "text": "周宁，到我这儿来一趟。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone"}
{"id": "C04", "model": "sonic_boom", "voiceId": 707, "text": "周宁，你在哪个屋？", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone"}
{"id": "C05", "model": "sonic_boom", "voiceId": 707, "text": "周宁，答到。", "takes": 1, "systemInstruction": "Woman aged 34, northern mainland Mandarin, flat monotone, perfectly even pitch, no emotion, no breath sounds, mechanical, reading from a list, close dry microphone"}
{"id": "D01", "model": "sonic_boom", "voiceId": 698, "text": "三零二！人呢？！记上——夜不归宿！锁门！", "takes": 2, "systemInstruction": "Man in his forties, northern mainland Mandarin, hard, loud, barking, authoritarian school official, furious, close dry microphone"}
{"id": "P01", "model": "sonic_boom", "voiceId": 696, "text": "喂？七号楼不？我家属院老庞。今儿黑夜三零二有个女娃，叫许静，来给同学拿退烧药，我不在家，叫她等了老半天。药我搁信封里了，一次一片。她提了两壶开水回去的，到了没？……这天儿零下二十多度，你可给她开开门啊。……喂？大姐？", "takes": 1, "systemInstruction": "Man in his fifties, rural northern Mandarin with a countryside Hebei accent, gravelly, kind, worried, speaking into an old telephone, a little loud as if the line is bad, close dry microphone"}
{"id": "M01", "model": "sonic_boom", "voiceId": 719, "text": "静静……妈来了。快，穿上。", "takes": 2, "systemInstruction": "Rural northern woman in her late forties, mainland Mandarin, warm, tender, out of breath from hurrying through deep snow, calling softly, close dry microphone"}
{"id": "E01", "model": "sonic_boom", "voiceId": 711, "text": "阿姨！许静在外面！", "takes": 1, "systemInstruction": "Girl aged 17, mainland Mandarin, running and shouting, desperate, breathless, close dry microphone"}
{"id": "X01", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [shivering] 到。", "takes": 2, "stability": 0.4}
{"id": "X02", "model": "eleven_v4", "voiceId": 964, "text": "[hoarse] 到。", "takes": 1, "stability": 0.4, "then": {"tool": "audio_voice_change", "voiceId": 934, "similarityBoost": 0.5}}
{"id": "X03", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [pleading] ……三零二的？", "takes": 1, "stability": 0.4}
{"id": "X04", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [softly] ……我叫许静。", "takes": 1, "stability": 0.4}
{"id": "X05", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [trusting] 我去给晓燕拿药了。阿姨说给我留门的。", "takes": 1, "stability": 0.4}
{"id": "X06", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [small voice] ……门锁了。", "takes": 1, "stability": 0.4}
{"id": "X08", "model": "eleven_v4", "voiceId": 934, "text": "[hoarse] [shivering] 阿姨……查寝了吗？我在这儿呢。您给我记上。", "takes": 1, "stability": 0.4}
{"id": "X09", "model": "eleven_v4", "voiceId": 934, "text": "[soft, clear voice] 到。", "takes": 4, "stability": 0.5}
{"id": "X10", "model": "eleven_v4", "voiceId": 934, "text": "[very small, tender voice] 嗯。", "takes": 4, "stability": 0.5}
{"id": "X11", "model": "eleven_v4", "voiceId": 934, "text": "[whispers] ……我记得你。周宁。", "takes": 1, "stability": 0.5}
{"id": "X12", "model": "eleven_v4", "voiceId": 934, "text": "[shy] [reading aloud] 我叫许静。言午许，不是双人徐。小学老师总写错，我就一回一回地改……", "takes": 1, "stability": 0.5}
{"id": "ZN01", "model": "eleven_v4", "voiceId": 964, "text": "[quiet, steady voice] 到。", "takes": 2, "stability": 0.5}
{"id": "R01", "model": "eleven_v4", "voiceId": 1218, "text": "[crisp] 到。", "takes": 1, "stability": 0.5}
{"id": "R02", "model": "eleven_v4", "voiceId": 787, "text": "[sniffles] 到。", "takes": 1, "stability": 0.4}
{"id": "R03", "model": "eleven_v4", "voiceId": 1387, "text": "[bored, flat] 到。", "takes": 1, "stability": 0.5}
{"id": "R04", "model": "eleven_v4", "voiceId": 110, "text": "[barely audible whisper] 到。", "takes": 1, "stability": 0.5}
{"id": "R05", "model": "eleven_v4", "voiceId": 787, "text": "[quick, hushed, excited] 你们知道不，七号楼开春就拆了，听说四楼以前……", "takes": 1, "stability": 0.4}
{"id": "R06", "model": "eleven_v4", "voiceId": 1387, "text": "[dry, bored] 又来了。", "takes": 1, "stability": 0.5}
{"id": "R09", "model": "eleven_v4", "voiceId": 1387, "text": "[groggy, annoyed] 要死啊……干嘛？", "takes": 1, "stability": 0.5}
{"id": "R10", "model": "eleven_v4", "voiceId": 787, "text": "[flat, even monotone] 周宁……陪我去趟厕所呗……", "takes": 1, "stability": 0.9}
{"id": "R11", "model": "eleven_v4", "voiceId": 787, "text": "[whispers] [urgent, embarrassed] 宁宁……你醒着没……我真憋不住了，陪我去趟厕所呗。", "takes": 1, "stability": 0.4}
{"id": "R12", "model": "eleven_v4", "voiceId": 787, "text": "[hushed, gossiping] 我表姐说，那个女生姓徐，双人徐……冻死在楼门口的。学校说她跟社会上的人跑了，谁知道呢。表姐还说，韩姨每年这天半夜都上四楼。", "takes": 1, "stability": 0.4}
{"id": "R13", "model": "eleven_v4", "voiceId": 1218, "text": "[half asleep, mumbling] ……查寝？开门啊……", "takes": 1, "stability": 0.5}
{"id": "R14", "model": "eleven_v4", "voiceId": 1387, "text": "[sleep-talking, mumbling] ……是许静，在楼下喊呢……", "takes": 1, "stability": 0.5}
{"id": "R15", "model": "eleven_v4", "voiceId": 1218, "text": "[sleep-talking, mumbling] 主任说了……谁开门……一样处分……", "takes": 1, "stability": 0.5}
{"id": "R16", "model": "eleven_v4", "voiceId": 110, "text": "[sleep-talking, barely audible] 她会冻坏的……", "takes": 1, "stability": 0.5}
{"id": "R17", "model": "eleven_v4", "voiceId": 787, "text": "[sleep-talking, mumbling] 高考前背个处分，你就完了……", "takes": 1, "stability": 0.4}
{"id": "R18", "model": "eleven_v4", "voiceId": 1387, "text": "[whispers, uncertain] 老周？……是你吗？", "takes": 1, "stability": 0.5}
{"id": "R19", "model": "eleven_v4", "voiceId": 1387, "text": "[urgent, shouting] 老周！别答应！那不是韩姨！", "takes": 1, "stability": 0.5}
{"id": "R20", "model": "eleven_v4", "voiceId": 110, "text": "[sleep-talking, barely audible, worried] ……静静，你冷不冷……把我被子拿去……", "takes": 1, "stability": 0.5}
{"id": "R21", "model": "eleven_v4", "voiceId": 110, "text": "[sleep-talking, barely audible] ……六号床，回来了？", "takes": 1, "stability": 0.5}
{"id": "R22", "model": "eleven_v4", "voiceId": 1218, "text": "[urgent whisper] 宁宁！答到啊！", "takes": 1, "stability": 0.5}
{"id": "R23", "model": "eleven_v4", "voiceId": 110, "text": "[soft, relieved] ……六号床那边，不冷了。", "takes": 1, "stability": 0.5}
{"id": "R25", "model": "eleven_v4", "voiceId": 1218, "text": "[puzzled, matter-of-fact] 咱屋一直四个人啊。", "takes": 1, "stability": 0.5}
{"id": "A01", "model": "eleven_v4", "voiceId": 1358, "text": "[calm radio announcer] ……今天夜间到明天白天，晴，后半夜风力减弱，无风，最低气温零下二十二度……", "takes": 1, "stability": 0.7}
{"id": "A02", "model": "eleven_v4", "voiceId": 1358, "text": "[calm radio announcer, warm] ……本台今天的节目全部播送完毕，感谢您的收听，明天早上五点三十分再见。", "takes": 1, "stability": 0.7}
{"id": "VX01", "model": "eleven_v4", "voiceId": 1358, "text": "[crisp, rhythmic count] 一、二、三、四、五……五……五……", "takes": 2, "stability": 0.7}
```

## 4. Music

| ID | File | E/N | Model | Length | Credits |
|---|---|---|---|---|---|
| `M_EXERCISE` | `assets/audio/m_exercise.m4a` (raw `assets/src/assets/audio/m_exercise.mp3`) | E | `google-lyria-3-pro`, 2 takes; fallback ElevenLabs music v2, 90 s, `instrumental: true` | about 90 s | 320 (fallback +1,800) |
| `M_END_THEME` | `assets/audio/m_end_theme.m4a` (raw `assets/src/assets/audio/m_end_theme.mp3`) | N | `google-lyria-3-pro`, 2 takes; same fallback | about 90 s | 320 (fallback +1,800) |

Lyria 3 Pro chooses its own length (30–180 s). Any take of 60–150 s is accepted and trimmed or looped at bar lines by the build. Use the ElevenLabs fallback (exact `durationSeconds: 90`) only if neither Lyria take works. Check the music with the §1.7 commands. Also check that the tempo is steady, because the VX01 retime depends on it: read the snare onsets from `silencedetect` at −30 dB on a high-passed copy, and check that they are evenly spaced.

### M_EXERCISE
`model: google-lyria-3-pro` (fallback `elevenlabs-music-generation-v2`, `durationSeconds: 90`, `instrumental: true`)

> Newly composed, original instrumental march to accompany group morning exercises in a school yard: simple, square and cheerful, with a slightly old-fashioned 1990s band-recording sound. The melody must be new: do not quote, imitate or resemble any existing piece, anthem, march, children's song or well-known melody. Bright, brisk and optimistic, strict 2/4 march at 120 BPM, B-flat major, no tempo changes, no rubato, no fade-in. Instruments: bright brass band (trumpets, trombones, tuba), an upright piano playing staccato chords on every beat and doubling the bass, snare drum and bass drum, a little glockenspiel. Form, about 90 seconds (one bar is one second): a 4-bar brass fanfare; then four 20-bar sections, each opening with 4 bars of only snare, bass drum and staccato piano chords, leaving clear room for a spoken count over the top, followed by 16 bars of full brass melody; a 2-bar ending on the tonic chord (86 bars in all). Square 8-beat phrases. A mid-range-heavy mix that still reads through a small loudspeaker. Instrumental only: no vocals, no singing, no spoken words, no counting voice, no lyrics.

*Use:* JS3, the blast from every PA at once; the 04:44 swell from far below (JS3 off); the ending 3 echo. It always plays through the PA chain. **VX01 sits in the 4-bar gaps:** the build places each counted number on a beat of the first gap after the fanfare, using `audio_timing_get` word starts. For the stuck count, it repeats the beat-5 slice of the music (half a bar) under each 五……, so music and voice stick together and never reach 六. No lyrics, and no announcer phrase such as "第×套…现在开始": the count is our own line.

### M_END_THEME (Nice)
`model: google-lyria-3-pro` (fallback `elevenlabs-music-generation-v2`, `durationSeconds: 90`, `instrumental: true`)

> Quiet solo piano piece for the dawn after a long winter night, about 90 seconds. One upright piano, close and intimate, soft felt touch, a little natural room air and no reverb wash. Slow and rubato around 60 BPM, sparse: a simple singable right-hand melody with a gentle pentatonic colour, over open fifths and slow broken chords. Mood: grief turning into relief; tender, restrained, and quietly hopeful at the end, like snow light at sunrise. It begins from near silence, never rises above mezzo-piano, and ends on a sustained major chord left to ring out. No strings, no pads, no percussion, no vocals, no well-known melody.

Alternative (erhu), if the director prefers it: *"A solo erhu played very softly and slowly over a low sustained open-fifth drone on a second erhu, about 90 seconds, dawn after a winter night, restrained grief turning to relief, simple folk-like pentatonic melody, no vibrato excess, no percussion, no orchestra, no vocals, ends on a long held note."*

*Use:* ending 1, under the final text (silence and wind replace it if cut, ASSET_PLAN §7 row 17).

## 5. Totals

| | Essential | Nice |
|---|---|---|
| Sounds (§2.1: 108) | 5,490 | — |
| `GS_` sounds (§2.2) | 1,275 | 150 |
| `AMB_TAPE_HISS` (§2.3) | — | 150 |
| Voice TTS (§3.6) | 536 | — |
| X02 voice change | 4 | — |
| Casting audition | 30 | — |
| Music (§4), 2 Lyria takes each | 320 | 320 |
| **Total** | **7,655** | **620** |

**Essential 7,655 + Nice 620 = 8,275 credits.**

**Contingency** (spend only on need, each with its own OK):

| Item | Credits |
|---|---|
| 2019 韩 texture pass by voice change into Vivienne Ashford 1304 (§3.3 step 3), about 84 s | 336 |
| V17 breath pre-roll SFX (§3.3) | 50 |
| M_EXERCISE fallback, ElevenLabs music v2 at 90 s | 1,800 |
| M_END_THEME fallback (Nice) | 1,800 |
| Re-rolls, 20% of sounds and TTS | 1,461 |
| **All contingency** | **5,447** |

Worst case, with everything Essential + Nice and all contingency: 13,722 credits.

## 6. Production order and open points

1. **Casting audition** (§3.4, 30 credits). Wait for a human accent check before step 4.
2. **Sounds in pairs** (at most 2 in flight): beds first (they set the world), then the `GS_` set, then one-shots by location in WORLD order.
3. **1999 set together:** `FS_1999_SLIPPERS`, `FS_1999_COTTON`, `FS_LEATHER_SHOES`, `FS_GIRLS_RUN`, `GS_KNOCK_CHECK`. Check that none has a reverb tail: the last event's decay should fall 40 dB within 0.3 s, which silencedetect shows.
4. **Voice by role:** roommates and 周宁, then 韩 (2019, 1999, the book), then the single-line adults, then the radio and VX01, and **X09 and X10 last**.
5. **Music last:** M_EXERCISE (after VX01, so the count can be checked against it), then M_END_THEME if Nice is approved.

**Open points:**
- **Accent.** No catalogue voice is explicitly tagged mainland. The choices avoid every Taiwanese-tagged voice and the two romanisation risks, but only a listener can confirm the accent. Nobody in this pipeline can listen.
- **Gemini timings.** `audio_timing_get` may return nothing for Gemini lines. Those lines then use the duration and pause checks in §1.7, and a human check.
- **Distinct 1999 footstep IDs** (`FS_1999_SLIPPERS`, `FS_1999_COTTON`) are new. WORLD §4.3 (loop laps) and §7.4 (02:00 steps) should reference them in content in place of the dry `FS_SLIPPER_TILE`.
- **EL_DIAL_TONE** must be the mainland continuous 450 Hz tone. If the generator gives a foreign dial tone, synthesise it for free: `ffmpeg -f lavfi -i sine=f=450:d=6 -ar 48000 -ac 1 el_dial_tone.wav`.
- **`AMB_RADIO_COUNTY`** must stay unintelligible. Reject any take with clear words, English or Chinese.
