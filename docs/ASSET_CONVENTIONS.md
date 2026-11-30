# Asset conventions (binding for asset generation and content authoring)

IDs come from docs/WORLD.md and docs/ASSET_PLAN.md. **File name = the ID in lower case.** The paths are flat, with no per-location folders.

## Paths

| Kind | Raw download (git-ignored) | Game file (referenced by content, committed) |
|---|---|---|
| Still / edit / close-up / feed / texture (`V_`, `VAR_`, `DRK_`, `LT_`, `C_`, `FEED_`, `TX_`) | `assets/src/assets/img/<id>.png` | `assets/img/<id>.webp` (2048×1536, or 2048 on the long side for non-4:3 textures) |
| Engine crop close-up (e.g. `C_BOARD`), cut locally from a 4K raw | `assets/src/assets/img/<id>.png`, produced by `npm run assets:crops` from `assets/crops.json` | `assets/img/<id>.webp` |
| Depth map (masters, the 4F/414 views and close-ups only; variants reuse their base's map) | `assets/src/assets/depth/<id>.png` | `assets/depth/<id>.png` |
| Video clip (`L_`, `T_`, `I_`, `S_`, `SC_`) | `assets/src/assets/video/<id>.mp4` | `assets/video/<id>.mp4` |
| Derived clip (retimed, trimmed, graded, ping-pong; reversed is supported but the game uses none): never generated, built by `assets:build` | (none) | `assets/video/<id>.mp4` |
| Composite still (no raw of its own: another raw plus build-time patches, see below) | (none; `COMPOSITE_BASE` names the raw it starts from) | `assets/img/<id>.webp` |
| Derived sound (a cut or a pre-rolled copy of an existing raw, see below) | (none; `AUDIO_CUTS` / `AUDIO_PREROLLS` name the raw) | `assets/audio/<id>.m4a`, `assets/audio/vo/<id>.m4a` |
| Sound (`AMB_`, `OS_`, `FS_`, `MV_`, `DR_`, `OB_`, `BR_`, `EL_`, `OUT_`, `GS_`) and music (`M_`) | `assets/src/assets/audio/<id>.<wav/mp3>` | `assets/audio/<id>.m4a` |
| Voice line (DESIGN §12 IDs: `V01`, `X09`, `R10`…) | `assets/src/assets/audio/vo/<id>.<wav/mp3>` | `assets/audio/vo/<id>.m4a` |

All raw stills are 4:3 at 4K (4800×3584 or similar), except textures and close-ups generated at 2K. `npm run assets:build` converts each raw file into its game file. This works whenever content references the game path. Before content references it, the raw file just waits.

**The asset budget is closed.** No new generation: every fix is made with content, engine code, crops, or the build-time processing below, applied to files that already exist. `npm run assets:build` (with `--force` if needed) reproduces every game file, derived ones included, from `assets/src`.

## Manifests (committed; the raw files are not)

Generated items are recorded so they can be downloaded again if the container is lost:
- `assets/manifest/images.json`
- `assets/manifest/video.json`
- `assets/manifest/audio.json`

Each manifest is a JSON object keyed by asset ID:
```json
{ "V_302_WINDOW": { "file": "assets/src/assets/img/v_302_window.png", "creation": "<creation id>", "webUrl": "https://www.magnific.com/app/creation/…", "model": "imagen-nano-banana-2-1 4k", "credits": 145, "prompt": "…", "refs": ["V_302_DOOR"], "region": null, "notes": "" } }
```

Optional fields:
- `region`: `[x0,y0,x1,y1]` as fractions of the 4:3 frame, used for masked loops and region clips.
- `durationSec`: for clips.
- `voice`: for voice lines.
- `hotspotHints`: free-text notes on where things are in the frame.

## Build-time processing (existing files only)

`npm run assets:build` does more than convert. Everything below is code and data in `scripts/`, so a rebuild reproduces it.

- **Centre crop.** Every image role (still, variant, dark edit, light-only cut-out, feed, depth map, mask) is cover-cropped to 4:3 about the centre, so a still and all its edits stay registered. Polygons and regions are fractions of the built 4:3 frame.
- **Region clips.** A clip whose `assets/manifest/video.json` entry has a `region` was generated from that crop and is only scaled; any other clip with a content `region` is a full frame and is cropped to it. Keep the manifest `region` accurate.
- **Loops.** Built loops get an 8-frame tail-into-head seam blend; trimmed or retimed derived loops get the same seam; slow-downs (more than 10 %) are frame-blended. Then every loop's frame 0 is measured against its still's region and re-encoded with a per-channel gain when it is off by more than 1.5 % (`matchLoopToStill`; bump `LOOP_MATCH_VERSION` in `scripts/build-assets.ts` to re-match all loops).
- **Build-time clean-ups** (`scripts/lib/retouch.ts`): generation faults removed with the files' own pixels, in memory, before the resize (the raws in `assets/src` stay untouched).
  - `RETOUCH`: game path of a still → ops, applied in order. `VIDEO_RETOUCH`: game path of a clip → ops applied frame by frame after the clip is built; a polygon can follow the camera with keyframes (`scripts/lib/retouch-tracks.json`, tracked on the built clips). Bump `RETOUCH_VERSION` after changing the ops' code so every retouched file is re-signed.
  - Ops: `clothFill` (erase pale pseudo-character strokes on red cloth and keep the cloth and its tears; `darkBelow` for greyscale CCTV footage, where cloth is every pixel darker than a threshold), `strokeFill` (thin pale strokes such as a hanging cable), `pasteFrom` (copy another raw of the same framing inside a feathered polygon; `match: true` fits each channel inside the polygon, `match: 'ring'` on a ring outside it when the thing removed fills the polygon; `offset` clones the same image one tile along, e.g. a different floor tile), `blurMix`, and `relightFrom` (replace the whole image with another raw of the same framing relit to this one, so a separately generated dark edit keeps its light but takes the lit still's objects; used for `drk_bal`). `warpX` re-spaces columns above a seam row (piecewise-linear, frame fractions; grey depth maps take it too, and clips read source columns outside their region from a `fill` still): `BED5_WIDE` widens bed 5's green curtain in the whole V_302_RIGHT family, which the generator drew at half a bunk's width, and moves bed 6 over its own desk; `NET_SAG` pastes the netless still back where bed 6's net sagged under bed 5.
  - `COMPOSITE_BASE`: a still with no raw of its own is built from another raw plus its `RETOUCH` ops (two disjoint patch edits shown together: `VAR_302_DOOR_SLIP6_NOPINK`, `VAR_302_DOOR_SLIPDOOR_NOPINK`, `VAR_302_RIGHT_BOTTLE_PRINTS`, `VAR_302_RIGHT_NETDOWN_PRINTS`).
  - What is cleaned now: the fake banner glyphs on `VAR_4F_WEST(_TORN)` and the 4F feeds; the phone-charger cable from bed 4 on the 302 door and right-wall stills and on `T_DOOR_OUT` / `I_LOCKER` (and so on their derived copies); the full figure in `VAR_WR_MIRROR_TWO` / `S_WR_SHAPE`, reduced to a faint head-and-shoulders smudge; bed 6's net pasted into the prints and bed-4-shut stills; the laundry of `drk_bal` relit from `v_bal`.
  - **A re-generated raw for any listed file needs its polygons (and tracks) checked again**, since they are measured on the current pictures.
- **Derived audio** (`scripts/lib/derived-audio.ts`): `AUDIO_CUTS` cut a span out of an existing raw (with short fades) before the normal audio build: the six `step_<surface>` footsteps (one step each, out of `FS_SLIPPER_TILE`, `FS_STAIRS_UP`, `FS_WET_TILE`, `FS_DUST_STEP`, `FS_SNOW_CRUNCH`, `FS_STAIRS_DOWN`) and `vo/a01` (from 后半夜, 2.80 s into the raw). `AUDIO_PREROLLS` put a built pre-roll in front of a take: `vo/v17` gets 6.0 s of the take's own two breaths over its room tone. When a cut or pre-roll changes a voice line's timing, shift its words in `assets/voice_timings.json` to match.
- **Crops** (`assets/crops.json`, `npm run assets:crops`): engine close-ups cut from 4K raws; `aspect` fits a non-4:3 rect, `overlay` composites a texture, `depthFrom` borrows another view's depth map (`C_BED6_NETDOWN` uses `V_302_RIGHT`'s). After a re-crop, re-measure the close-up's quads, hotspots and regions on the new picture.

## Region clips

A masked loop or region clip is generated from a crop of its parent still. The crop's pixel aspect must be one the video model supports (16:9, 4:3, 1:1, 3:4 or 9:16). For a region `[x0,y0,x1,y1]` in fractions of a 4:3 frame, the pixel aspect is `((x1-x0)*4) / ((y1-y0)*3)`. Record the exact region in the manifest. Content uses the same region in `clips.json` (`region`) and in the view's `loop.region`.

## Transitions

A transition's first frame is the master of its start view and its last frame is the master of its destination view (or the variant named in VIDEOLIST). Generate it 4 to 5 s long. `assets:build` retimes it to the clip's `duration` in content (1.8 to 3 s).

## Text

Never bake story-critical Chinese text into an image: signs that matter, door cards, documents and screens are engine text. Generated images must also contain no Latin letters or readable English. Prompts ask for blank or illegible signage.
