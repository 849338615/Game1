# Asset conventions (binding for asset generation and content authoring)

IDs come from docs/WORLD.md and docs/ASSET_PLAN.md. **File name = the ID in lower case.** The paths are flat, with no per-location folders.

## Paths

| Kind | Raw download (git-ignored) | Game file (referenced by content, committed) |
|---|---|---|
| Still / edit / close-up / feed / texture (`V_`, `VAR_`, `DRK_`, `LT_`, `C_`, `FEED_`, `TX_`) | `assets/src/assets/img/<id>.png` | `assets/img/<id>.webp` (2048×1536, or 2048 on the long side for non-4:3 textures) |
| Engine crop close-up (e.g. `C_BOARD`), cut locally from a 4K raw | `assets/src/assets/img/<id>.png`, produced by `npm run assets:crops` from `assets/crops.json` | `assets/img/<id>.webp` |
| Depth map (masters, the 4F/414 views and close-ups only; variants reuse their base's map) | `assets/src/assets/depth/<id>.png` | `assets/depth/<id>.png` |
| Video clip (`L_`, `T_`, `I_`, `S_`, `SC_`) | `assets/src/assets/video/<id>.mp4` | `assets/video/<id>.mp4` |
| Derived clip (reversed, ping-pong or retimed): never generated, built by `assets:build` | (none) | `assets/video/<id>.mp4` |
| Sound (`AMB_`, `OS_`, `FS_`, `MV_`, `DR_`, `OB_`, `BR_`, `EL_`, `OUT_`, `GS_`) and music (`M_`) | `assets/src/assets/audio/<id>.<wav/mp3>` | `assets/audio/<id>.m4a` |
| Voice line (DESIGN §12 IDs: `V01`, `X09`, `R10`…) | `assets/src/assets/audio/vo/<id>.<wav/mp3>` | `assets/audio/vo/<id>.m4a` |

All raw stills are 4:3 at 4K (4800×3584 or similar), except textures and close-ups generated at 2K. `npm run assets:build` converts each raw file into its game file. This works whenever content references the game path. Before content references it, the raw file just waits.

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

## Region clips

A masked loop or region clip is generated from a crop of its parent still. The crop's pixel aspect must be one the video model supports (16:9, 4:3, 1:1, 3:4 or 9:16). For a region `[x0,y0,x1,y1]` in fractions of a 4:3 frame, the pixel aspect is `((x1-x0)*4) / ((y1-y0)*3)`. Record the exact region in the manifest. Content uses the same region in `clips.json` (`region`) and in the view's `loop.region`.

## Transitions

A transition's first frame is the master of its start view and its last frame is the master of its destination view (or the variant named in VIDEOLIST). Generate it 4 to 5 s long. `assets:build` retimes it to the clip's `duration` in content (1.8 to 3 s).

## Text

Never bake story-critical Chinese text into an image: signs that matter, door cards, documents and screens are engine text. Generated images must also contain no Latin letters or readable English. Prompts ask for blank or illegible signage.
