# SHOTLIST: 《应到六人》 stills, edits, crops and depth maps

The production brief for every image asset: 4K lit masters, 2K close-ups, CCTV feeds, document textures, 4K full-frame edits, 2K region patches, engine crop close-ups and depth maps. Video is in `assets/VIDEOLIST.md`.

- **Sources (binding):** `docs/ASSET_CONVENTIONS.md` (paths, manifests, regions), `docs/WORLD.md` (views, cameras, variants, regions), `docs/ASSET_PLAN.md` (inventory, E/N, models, credits), `docs/DESIGN.md` (story). Where WORLD and this list disagree on a layout fact, the deviation is listed in §5 with the reason.
- **Approved look:** Magnific creation `Do4xy27pcl` (https://www.magnific.com/app/creation/Do4xy27pcl), saved at `assets/src/test/style_test_302.png`, called **STYLE_TEST** below. Its *look* is binding. Its *layout* is not: in it the bare bed is by the door and a radiator stands by the door; in the game, bed 6 (bare) is by the **window** on the right-hand wall as you enter, and the only radiator is under the window.
- **Status:** nothing generated yet. Every region marked "planned" is a target for the master's composition; measure the real region on the accepted master and record it in `assets/manifest/images.json` (`region`). Content uses the manifest value.

## 0. How to use this list

**Models and settings**
- Images: `images_generate`, `mode: "imagen-nano-banana-2-1"` (Nano Banana 2.1).
  - 4K masters and full-frame edits: `resolution: "4k"`, `aspectRatio: "4:3"`, 145 credits.
  - Close-ups, feeds, textures and patches: `resolution: "2k"` with reference images, about 65 credits. Patches use the aspect ratio of their crop (§3.6). Portrait document textures use `"3:4"` (allowed by ASSET_CONVENTIONS: "2048 on the long side for non-4:3 textures").
  - References: `references: [{type: "image", identifier: <creation id>}]`. Local files (crops, composites, STYLE_TEST if needed) are imported first with `creations_upload_image` (or `creations_request_upload` + `creations_finalize_upload`); use the returned creation identifier, never a URL.
- Depth maps: `images_depth_map` (Depth Anything 3, grayscale), 5 credits, or made locally for 0.
- Parallel slots are shared with another agent: keep at most 12 image generations in flight.

**Workflow per asset**
1. Queue → `creations_wait` → `creations_read` and look at the result against the review criteria below. At most 3 attempts per asset; then accept the best and note the flaw in the manifest `notes`.
2. Accepted: `creations_register_download`, then `curl` the download URL to the raw path `assets/src/assets/img/<id>.png` (depth: `assets/src/assets/depth/<id>.png`). Check that it opens and has the expected size (4K 4:3 ≈ 4800×3584; 2K 4:3 ≈ 2400×1792 or the crop's aspect).
3. Merge an entry into `assets/manifest/images.json` (read, merge, write back; never drop entries you did not create): `file`, `creation`, `webUrl`, `model`, `credits`, `prompt`, `refs`, `region`, `notes`, and `hotspotHints` where useful.

**Review criteria (reject and re-roll)**
- Reads as a real 2019 smartphone photo: grain, flat harsh light, worn surfaces. Not CGI, not illustration, no cinematic grade.
- No people, faces or bodies (exceptions only where the prompt says so, all allowed by DESIGN: §5 item 13). No gore.
- No Latin letters or readable English anywhere; Chinese, if any appears, must be illegible or generic. Story text is engine-rendered on blank surfaces.
- Layout matches the orientation sheet (§2.17): which wall, which bed, which side, camera height and direction.
- Same place as its sibling views: curtains, slippers, paint line, fixtures, colours (§2).
- Period-correct northern Chinese county school, 2019 (or 1999 where stated).

**Generation order** (follows ASSET_PLAN §8): look test `V_302_RIGHT`, `V_C_WEST`, `V_HALL_DOORS`, `VAR_302_RIGHT_NET`, `C_BOOK`, one texture, three depth maps; then 302 and 3F; stairwell, hall, office; 水房, balcony, laundry, basement; 4F and 414; rooftop, exterior, endings. A view used as a reference must be accepted before the views that cite it.

**Patch procedure (§2.2 region patches)**
1. Crop the base's 4K raw (or the stacked composite named as base) to the **Crop** rect in §3.6, which contains the region plus context and has a preset aspect ratio. Save it as `assets/src/work/<patch_id>_crop.png` and upload it.
2. Generate a 2K edit with the crop as the only reference and `aspectRatio` = the crop's aspect. The prompt names the region inside the crop.
3. Scale the result back to the crop's pixel size and check it is aligned. The engine composites only the **Region** rect, feathered (24–48 px at 4K). Record the region (full-frame fractions) in the manifest; record the crop rect in `notes`.
4. If the patch seams visibly, redo it as a 4K edit of the full frame (+80 credits; note it).

---

## 1. Shared style block

Every prompt is assembled from these blocks, verbatim, in this order: **S-BASE**, one light block (**S-A / S-A2 / S-B / S-C**), or **S-D** / **S-E** for feeds, close-ups and textures, then the subject, then **NEG**. The master prompts in §6 already contain the expanded text. The block is derived from the approved STYLE_TEST prompt ("Real photograph taken on a 2019 smartphone at night, high ISO, visible luminance grain, slightly soft … harsh, flat, slightly greenish light. Cold color, worn paint, documentary realism, no people, no CGI look, no illustration, no cinematic grading.").

**S-BASE (all photographs)**
```
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour.
```

**(a) S-A: lit interior under fluorescent tubes (22:50 lights-on masters)**
```
Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black.
```

**(a2) S-A2: lamp-lit office (the 宿管 office masters; the ceiling tube is off there at 01:00)**
```
Light: the ceiling tube is off. A desk lamp with a warm bulb throws one hard pool of light; a CRT screen adds a faint cold grey-blue glow; everything outside the pool falls into brown-black shadow with heavy noise.
```

**(b) S-B: unlit interior, phone flashlight at the camera (sealed 4F, 414, the basement, the near laundry on the balcony)**
```
Light: every lamp is off. The only light is the phone's own flashlight, held at the camera at eye height and aimed straight ahead: a hard-edged oval of cold white light in the centre of the frame, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed shadows full of noise, dust specks glinting in the beam, the beam's edge visible on walls and floor.
```

**(c) S-C: exterior, night and dawn**
```
NIGHT: Exterior, a windless winter night at minus twenty degrees: dry fresh snow on every surface, flakes falling straight down, black sky, warm yellow tungsten lamp pools and cold blue-grey snow glow, distant lights small and soft, high-ISO grain and slight softness.
DAWN: Exterior just before sunrise in winter: cold, even blue light, pale grey-blue sky, lamps still on but weak, fresh untouched snow, no wind, the same phone grain.
```

**(d) S-D: analog CCTV (replaces S-BASE for feeds)**
```
A frame grabbed from an old analog security camera on a cheap DVR: the fixed camera is mounted high near the ceiling and looks down at about 40 degrees through a wide-angle lens with strong barrel distortion; very low resolution (about 360 lines) enlarged so details smear; analog video noise, faint horizontal scan lines, slight interlace combing on edges; washed-out, near-monochrome grey with a faint green cast; highlights around lamps bloom and clip; crushed blacks. No timestamp, no channel name, no on-screen text or numbers anywhere: the top and bottom bands of the frame hold only picture (the game adds the overlay).
```

**(e) S-E: close-up and texture photography**
```
CLOSE-UP: Close-up photograph on the same 2019 smartphone, 30–60 cm from the subject, in the same light as its parent view (given in the prompt); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges.
TEXTURE: Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere.
```

**NEG (always last; exceptions are written into the individual prompt)**
```
No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

**Edit preamble (all edits and patches)**
```
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam.
```

---

## 2. Set-dressing bible

Fixed facts every view, close-up, edit and clip must agree on. Directions: the building's long axis runs west–east; the stairwell and entrance are at the east end; 302 is on the south side of 3F.

### 2.1 Global and recurring objects
- **Era:** January 2019, a poor northern county town. Cheap, practical, Chinese-made things; no visible brands or logos. 1999 dressing in §2.15.
- **Text surfaces:** every sign, plate, card, paper, banner and screen is blank (engine text). Exit signs show only the white running-man pictogram and an arrow.
- **Exit signs (安全出口):** green acrylic light boxes about 35 × 14 cm, hung from the ceiling on two short rods at about 2.4 m (or wall-mounted over a door), glowing green; pictogram and arrow only.
- **Floor-number panel:** a white painted rectangle about 40 × 30 cm with a thin red border, at eye height on the landing wall, blank.
- **Paper seals (封条):** strips of thin white paper gone yellow-grey, about 8 cm wide, pasted diagonally across door and frame (or across a grille), edges lifting, blank.
- **Danger barrier:** red-and-white striped plastic tape.
- **Dorm doors:** 0.9 m wooden doors painted pale green-grey, same both sides, worn to bare wood round the handle and the bottom edge; an aluminium lever handle on the latch side; a small glass pane (about 30 × 40 cm) at head height; a small blank aluminium room plate above the pane on the corridor side.
- **Floor gates:** floor-to-ceiling grilles of vertical 2 cm round iron bars at about 12 cm centres, painted dark green, chipped to rust, a hinged leaf in the middle; a heavy galvanised chain wound through leaf and fixed bars, a brass-coloured padlock.
- **The thermos on the step:** an old red plastic-shelled 暖壶 with a cream band and a cork stopper, about 35 cm tall. Same object in `V_HALL_DOORS`, `V_EXT_PORCH`, `V_BAL` (a glint), `C_ROOF_EDGE`, `VAR_302_RIGHT_DAWN`.
- **The porch bulb:** a bare incandescent bulb in a wire cage above the porch's outer doors, warm yellow.
- **Wet prints:** small prints of cotton-soled cloth shoes (布棉鞋), about 23 cm, dark and glistening with melt-water, a slightly shuffling gait. Never bare feet, never a visible shoe. In dust (4F) they are clean pressed prints, not wet.
- **周宁's marker:** a bright red chunky-knit scarf and a grey fleece jacket.
- **韩桂芝's things:** a white enamel 搪瓷缸 with a blue rim and a faded red peony (no characters); a small red portable radio with a silver telescopic antenna; an army-green 军大衣 with a fake-fur collar; a 小太阳 heater (round parabolic reflector, glowing orange coil, chrome guard); keys on a red string; a chrome hand tally counter.
- **许静's 1999 things:** red moulded 1990s plastic slippers (thin soles, one broad strap with small punched holes) rimmed with frost; a square 蚊帐 of yellowed white cotton gauze, darned in two places.

### 2.2 Room 302 (三〇二)
- **Shell:** about 3.4 m wide, 6.2 m long, 3.0 m high. The door is in the corridor (north) wall; the window and balcony door are in the south wall.
- **Beds:** six 上床下桌 units, three per long wall, steel frames painted pale grey-green, bunk at 1.75 m with a low safety rail, a vertical steel ladder at one end; below each, a desk with a yellowish wood-grain top, a small two-shelf bookcase at the back and a stool or folding chair. The rows stop about half a metre short of the window wall.
- **Bed numbers (entering from the door, facing the window):** left (east) wall 1 · 2 · 3 from door to window; right (west) wall 4 · 5 · 6 from door to window. Bed 4 (周宁) is by the door; bed 6 (bare) is by the window.
- **Curtains (床帘), fixed:**

| Bed | Who | Curtain | State in the masters |
|---|---|---|---|
| 1 | 李佳怡 | plain navy-blue cotton | closed |
| 2 | 王小雨 | pink with a small white flower print | closed |
| 3 | 孙婷 | grey-and-white gingham check | closed |
| 4 | 周宁 | pale sky blue with small white dots | tied open at both ends with ribbons: white quilt in a blue floral cover, pillow, a white charging cable over the rail |
| 5 | 马晓蕾 | faded olive-green plain cotton, slightly too short | closed |
| 6 | (bare) | none | bare wooden slats; a rolled yellowed straw mat tied with string at the head; a dark blue cloth suitcase and a maroon hard-shell suitcase; a thin line of white frost on the slat ends at the window wall |

- **Desks:** 1 neat (squared textbook stacks, ruler, pencil case, blue thermos, lamp); 2 messy (snack bags, tissues, a small mirror, towel, pink basin below); 3 a game-console charger, comic books, a mug, a black thermos; 4 (周宁) a green plastic-shelled thermos, a red rubber 暖水袋, a blue-covered 错题本, physics workbooks, a white clamp lamp, the red scarf and grey fleece over a folding chair; 5 textbooks, a pink thermos, a comb, a mug; 6 empty and dusty, no chair, a strip of clear packing tape over a crack in the wall above it. Everywhere: white clamp desk lamps, plastic-shelled thermoses, plastic basins (pink, blue, green), a red bucket, towels and plastic bags on the bunk rails, textbooks with blurred, illegible spines.
- **Slipper row:** cheap plastic bathroom slippers on the floor in front of the door, toes pointing into the room. Seen from the window end (`V_302_DOOR`), left to right: an empty slot (where the red 1999 pair appears), green, light blue, grey, black, **pink (周宁) at the right end**. Row target: x 0.30–0.75, y 0.80–0.98 of `V_302_DOOR`; the pink pair at x 0.64–0.75.
- **Paint:** pale mint-green oil paint on the lower 1.2 m with a darker green line along its top; scuffed off-white whitewash above with grey hand marks; a brown water stain on the ceiling near the window.
- **Floor:** worn grey 30 cm cement tiles with dark blotches; a grime line along the walls.
- **Ceiling light:** one bare 1.2 m fluorescent tube in a plain white batten fitting at the room's centre, running door-to-window.
- **Door (inside):** pale green-grey, lever handle on the **left** (seen from inside), hinges on the right, opens inward. The pane has a thin faded floral cloth on a wire inside, covering it except a narrow strip of clear glass at the handle side. A bright line of corridor light in the gap under the door. A small brown wooden PA loudspeaker box with a dark cloth grille above the door frame, its wire along the wall.
- **Lockers:** two tall grey steel locker cabinets side by side against the door wall, **left of the door** seen from inside (the bed-4 side), each about 0.45 × 1.8 m with three stacked doors (louvre vent, keyhole, blank white paper name slot), dented. 周宁's locker = the **top door of the right-hand cabinet** (nearest the room door), hinged on its right edge, opening outward. A broom and dustpan in the corner right of the door.
- **Window wall:** a wide old double window (inner and outer wooden sashes painted white, many small panes), frost ferns in the lower corners, outside blue-black night and a bare tree lit faintly from below by the porch light; faded yellow cotton curtains bunched at both sides on a wire; a silver-painted cast-iron radiator under the sill with a towel drying on it; right of the window (seen from inside), a narrow aluminium-framed sliding glass balcony door, glass dark with a little frost. A sagging clothes wire across the room near the window with plastic hangers and a pair of socks.

### 2.3 Balcony (阳台)
- Small open balcony on 3F, a rusted iron rail (once dark red) with a ridge of snow on it, a concrete floor with blown snow.
- Two sagging wire washing lines: a dark navy padded jacket, a black padded jacket, two blue-and-white school tracksuit jackets (校服), long dark trousers, a grey sweater, on plastic hangers and pegs, hanging like standing people.
- Below (three floors down): the snowed entrance yard; lower left, the snow-covered porch roof and the yellow pool of the caged bulb, the thermos a tiny red glint on the step; right, the dark sports field (操场) and one far lamp over the school gate.

### 2.4 3F corridor (template for 2F, 5F, 6F)
- About 2.4 m wide, 3.0 m high, 60 m long, double-loaded. Doors in facing pairs about every 3.75 m.
- **Lower walls:** white 15 cm glazed tiles to 1.2 m with a trim row on top, a few cracked or missing, grey grout. **Upper walls:** white paint, scuffed, grey shoulder-height rub marks, flaking near the ceiling.
- **Floor:** grey terrazzo with black and white chips, thin metal divider strips in 1 m squares, a dull worn path down the centre.
- **Tubes:** bare 1.2 m fluorescent tubes in white batten fittings on the ceiling centreline, lengthwise, one per pair of facing doors (about every 4 m); all on at 22:50; tube ends slightly blackened.
- **Notice board:** directly opposite 302 on the north wall, 1.2 × 0.9 m, aluminium frame, faded red header strip (blank), pale cork, two blank white A4 sheets side by side, a few small blank slips, red pushpins.
- **Exit signs:** X1 over the gate (east end), X2 mid-corridor, X3 over the 水房 doorway (west end).
- **Fire box:** a red steel extinguisher box with a small glass window on the north wall just before the gate.
- **Gate:** the floor gate (§2.1) across the east end; beyond it the stair landing (sky-blue dado) and the cold glow of the stairwell window.
- **Mop bucket:** a blue plastic mop bucket with a wringer beside a south-side door about a third of the way west.
- **302's door, corridor side:** handle on the **right**; the pane glows faintly through the floral cloth, with the clear strip on the right; blank aluminium plate above the pane; a clear plastic card sleeve with a blank white card below the pane; a triangular red felt 流动红旗 pennant with a yellow fringe and a wooden rod hanging from a nail on the door right of the pane, its lettering area blank; a faint line of light under the door.
- **The west end:** the corridor ends in the open doorway of the 水房, white tile and a lit tube inside.

### 2.5 水房 and toilets
- **水房:** about 4 m wide, 7 m deep, door from the corridor. White glazed tiles to 1.8 m, white paint above, mould spots near the ceiling, grey water pipes along the walls at ceiling height. Along the **left** wall (facing in): a waist-high grey terrazzo trough with twelve old chrome-plated brass taps (some green with verdigris); above it a narrow tiled ledge holding **five** cups and mugs (two white enamel cups with blue rims, a pink plastic mug, a green plastic mug, a white mug), toothbrushes, unreadable toothpaste tubes. A long wall mirror (about 2 × 0.7 m) over the near end of the trough, spotted silver backing, one long diagonal crack across its right third, toothpaste flecks, a soap dish. Far wall: a frosted window in old white frames, one pane replaced by brown cardboard taped in. Wet grey floor tiles, a shallow drain channel along the trough, a mop and bucket. One bare tube over the trough, on all night.
- **Toilets:** four squat stalls along the left with half-height wooden doors and partitions painted pale green, chipped, all four doors slightly open in the masters; an overhead flush pipe; a high frosted window at the far end; a concrete mop sink with a tap at the right near the door; a plastic bin; wet grey floor tiles with a drain; white tile to 1.8 m; one tube.

### 2.6 Stairwell and floor gates
- Dog-leg stairs: from each floor landing a flight of about ten cast-concrete steps (worn bullnose edges, grime in the corners) to a half-landing, then back. The stair well (with the balustrade) is on the **right** in both `V_ST_DOWN` and `V_ST_UP`.
- **Balustrade:** vertical iron bars painted dark green, a worn varnished wooden handrail cap.
- **Walls:** sky-blue oil-paint dado to 1.1 m, scuffed white above.
- **Half-landing window:** tall, frosted glass, old white wooden frames, one pane cracked, glowing cold grey from the snow outside.
- **Fixtures:** the blank floor-number panel on each landing; a recessed red steel fire-hose cabinet with a small glass window (unlabelled); a small green exit-arrow light box; one bare tube on each landing ceiling (on in the masters).
- **Floor gates:** 2F, 5F, 6F chained; 3F chained until 01:00; 4F chained, a second chain, 封条 across the grille, a blank white warning board with a red border wired on at chest height (the 危房 board).
- **1F:** no gate between the stair foot and the hall; the basement flight goes down behind an iron grille gate standing open, rough unpainted concrete, a dead bare bulb at the bottom.
- **6F:** the last flight ends at a grey steel roof door with a hasp and an old padlock; snow dust under it.

### 2.7 1F hall (门厅) and 门斗
- About 6 × 6 m, 3.2 m high. Grey terrazzo, white tile dado to 1.2 m, scuffed white walls, one or two bare tubes. A long blank red cloth banner tied across the top of the stair opening (engine text).
- **South (`V_HALL_DOORS`):** a pair of aluminium-framed glass inner doors (dull silver), thick frost ferns at the edges and lower corners, vertical tubular steel push handles, a heavy galvanised chain looped through both handles, a brass padlock. Left of the doors, a quilted army-green 棉门帘 tied back to the wall with a cloth strap. A black ribbed rubber mat. Beyond the glass: the glassed 门斗 (about 2 m deep, aluminium frames, single panes, dusty concrete floor with blown snow), its outer doors standing open; outside, the caged porch bulb, three concrete steps under snow, the thermos centred on the top step.
- **West (`V_HALL_WINDOW`), left to right:** the framed 守则 (black-painted wooden frame about 45 × 60 cm, glass, a blank white sheet); the office's sliding glass service window (about 80 × 50 cm, chest height, dull aluminium track, narrow wooden ledge, a small blank paper slip taped inside, warm light behind); the office door (pale green-grey, lever handle, no pane); the 历任校领导 board (dark-red-painted wooden board about 90 × 60 cm with two rows of small blank brass name plates) over a wooden slatted bench; the laundry door (pale green-grey) at the right; at the right edge, the chained dark-green grille closing the 1F corridor.
- **North:** the stairs up. **East:** the basement flight behind its open grille.

### 2.8 宿管 office (值班室)
- About 3 × 4 m; pale green oil paint to 1.2 m, whitewash above; dark red-brown painted concrete floor, worn; ceiling tube off in the masters (S-A2).
- **East wall (`V_OFF_DESK`):** the service window above an old wooden desk with a glass top (blank papers under it). On the desk, left to right: the red radio (antenna up); the cream desk phone with a coiled cord; a dark green metal desk lamp with a warm bulb, on; in the centre in front of the chair, the 点名册 open on blank pale ruled pages, a black ballpoint pen across it, the chrome tally counter beside it; the duty logbook closed (dark blue cloth binding, blank); the 搪瓷缸 of dark jasmine tea; a gooseneck PA microphone on a heavy black base with a small round indicator lamp (unlit; the engine lights it); at the right end, a 14-inch CRT monitor in a yellowed beige case, screen glowing dull grey-blue, split into four empty quadrants by thin pale lines (engine composites the feeds). A shallow desk drawer with a small metal pull below the desktop edge. Through the window: the dim hall, the foot of the stairs at left under the blank red banner.
- **West wall (`V_OFF_BACK`), left to right:** the back-room doorway with a faded cloth curtain (cream with faded red peonies) on a sagging wire, closed; the 小太阳 heater glowing on the floor in front of it; a white enamel basin with a red rim on a three-legged iron stand; just left of centre at eye height, the plywood key board (about 60 × 40 cm, two rows of hooks, keys on rings with small blank paper tags, the 四楼 key on a worn brass tag on the second row); a wall calendar with a blank photo area and blank grid; at the right, the 军大衣 on a wall hook; below it a green metal-shelled thermos on a stool.

### 2.9 Laundry (洗衣房)
- White tile dado, wet grey tiles, one tube, a high frosted window (dark). Two old white twin-tub washing machines with rusted edges and clear lids (unlabelled), hoses to a floor drain; a long concrete sink trough with four taps; wire lines with forgotten towels and a sock; a cardboard box of odd socks; at the right, a tall old wooden cabinet painted brown long ago with a glass-fronted upper door, a small blank white card in the corner of the glass, and behind the glass a bundle in a woven white polypropylene 化肥袋 whose printing has faded beyond reading.
- Inside the cabinet (`C_LOSTFOUND`): the sack folded back from a hand-sewn padded 棉袄 in blue cotton with small white flowers, a manila paper tag tied on with string, blank.

### 2.10 Basement storage (地下室)
- Unlit (S-B). Damp concrete floor with dust; grey insulated pipes along the ceiling; a dead bare bulb on a cord. Old 1990s iron double bunks (chipped dark blue-green paint, rust), dismantled and stacked three high along both sides; small rectangular aluminium asset tags riveted to the nearest frames (blank); brown cardboard archive boxes on a lower bunk on the right, one lid ajar; a wooden ladder leaning on a stack on the right with bare, smooth worn wood on its rungs (for the engine carving); cobwebs; at the left, the boiler room's heavy grey-green iron door, rusted, shut, with a hasp.

### 2.11 Sealed 4F (edits of the 3F corridor)
- Same geometry as 3F. All tubes dead, two hanging loose by one end; exit signs glowing faintly on battery; a 封条 across every door; a long crack across the floor and up the south wall with red-and-white tape strung across the corridor in front of it; a faded red paper slogan strip high on the wall, its characters illegible; dust drifts along the walls, collapsed cardboard boxes, a broken wooden chair; the notice board empty; cobwebs in the fittings. Torch-lit (S-B).
- **414** is the nearest south door seen from mid-corridor facing east (the slot that is 301 on 3F; room numbers are engine text).
- The 4F gate seen from inside (03:00+): leaf ajar, both chains and padlocks piled on the floor.

### 2.12 Room 414 (302's shell in 1999)
- Same shell, window, radiator, balcony door and camera positions as 302. Torch-lit (S-B). No 2019 furniture.
- **Furniture:** old two-tier iron bunks (上下铺) painted dark blue-green, chipped, no curtains, piled with cardboard boxes, rolled bedding tied with string and bundles. **East (left from the door) wall:** two double bunks with about 1.5 m of bare pale plaster wall between them (blank for the engine's writing). **West (right) wall:** one double bunk by the door, then old wooden desks with peeling yellow paint toward the window; **desk 6** is the one at the window end, its wooden chair pulled out.
- **Details:** on desk 6 a white enamel 搪瓷缸 of tea frozen to a skin of ice; small fresh cotton-shoe prints in the dust round the chair; a 1999 paper wall calendar left of the window (blank grid, blank picture area); a small blank standing card on a desk; the window furred with thick ice ferns, the tree's black branches through the clear top panes; the radiator cold and grey with dust; the 九九届 textbook box open on the lower bunk of the left-hand east bunk; a white enamel basin with a red rim and a hand-painted red **6** balanced half over the edge of the right-hand east bunk's top tier; by the door a broom and a small wooden frame holding a blank sheet (the duty roster); the door open on the black corridor.
- Paint: the same green dado, older, duller and cracked; whitewash greyer.

### 2.13 Rooftop (天台)
- Flat roof under an unbroken sheet of fresh snow, no footprints; a low brick parapet capped with snow; two rusted cylindrical steel water tanks on a frame at the left; a school broadcast horn loudspeaker on a steel pole; the stair hut at the east end with its grey steel door open, warm yellow light falling on the snow; beyond the parapet a few town lights, the dark 操场, the far gate lamp; snow falling straight.

### 2.14 Outside the porch
- From inside the 门斗 looking south through its open outer doors (aluminium frames): the caged bulb just above the doorway; three concrete steps under snow; the thermos centred on the top step; the snowed entrance yard sloping away, a bare tree; far off, a single lamp over the school gate haloed in falling snow.
- **Dawn (ending 1):** cold blue light, fresh untouched snow, the thermos gone and a small round ring in the snow where it stood.

### 2.15 1999 dressing rules (`VAR_C_WEST_1999`, `FEED_HALL_1999`, 414)
- No glazed tiles: the lower 1.2 m is glossy dark-green oil paint with a black line on top, chipped; above it yellowed lime plaster with cracks and patches.
- Doors painted dark ochre-brown, small transom windows above them, small painted wooden room plaques (blank).
- Older bare tubes on wooden battens, fewer lit, dimmer and yellower light.
- Long red paper slogan strips high on the walls, characters faded and illegible.
- Old dull exit boxes (unlit). Wooden notice board with a blank sheet.
- Terrazzo darker and more worn.

### 2.16 CCTV feeds
- Cameras: ch1 high above the office door in the hall's west wall, looking diagonally across the hall to the inner doors; ch2 high on the ceiling at the east end of the 3F corridor, looking west, 302 = the **second door on the left**; ch3 high in the corner of the 3F landing, looking down the flight to the 2F–3F half-landing; ch4 the same position as ch2 on 4F, infrared night mode.
- Night state in the feeds: hall tube on; 3F corridor with only two tubes lit (one near 302, one far); stair tube on.
- Figures appear only in `FEED_HALL_SHAPE`, `FEED_C3_DOUBLE`, `FEED_C3_MORNING` and the CCTV clips, always at CCTV distance, low detail, faces unreadable (DESIGN §2, §11).

### 2.17 Orientation sheet (every view)

| View | Camera | Faces | Frame left | Centre | Frame right |
|---|---|---|---|---|---|
| V_302_WINDOW | mid-room just past beds 1 and 4, 1.55 m, main lens | south | east wall: bed 2 pink (near), bed 3 gingham (far, upper left) | the window and tree; radiator | west wall: bed 5 olive (near), bed 6 bare (far, upper right); balcony door behind bed 6's end |
| V_302_DOOR | aisle level with the foot of beds 3 and 6, 1.55 m, main lens | north | west wall: bed 5 olive, bed 4 sky blue (tied open) by the door; lockers left of the door | the door (slightly right of centre, handle at the frame centre), PA box above, slipper row in front | east wall: bed 2 pink, bed 1 navy by the door; broom in the corner |
| V_302_LEFT | aisle, back near the west desks, ultra-wide | east | bed 1 navy (door end); sliver of the door wall | bed 2 pink | bed 3 gingham (window end); edge of the window curtain and radiator |
| V_302_RIGHT | aisle, back near the east desks, ultra-wide | west | bed 6 bare (window end); edge of the balcony door | bed 5 olive | bed 4 sky blue, tied open; side of the locker cabinet |
| V_BAL | at the balcony rail | south-east, down | laundry; porch roof and bulb (lower left) | laundry, yard | laundry; dark 操场, far gate lamp |
| V_C_EAST | mid-corridor outside 302 | east | north: board edge, 313, store door, fire box | gate, X1, landing beyond | south: 301, utility door |
| V_C_WEST | mid-corridor outside 302 | west | south: 302's door-frame edge, 303, 304… mop bucket | 45 m of corridor, X2, X3, 水房 doorway | north: notice board (close), 315… |
| V_C_DOOR | back to the north wall, 2 m from 302's door | south | tiles, wall | 302's door straight on | tiles, wall |
| V_WR_TAPS | just inside the 水房 door | north | trough, taps, cup ledge, mirror end | far frosted window (cardboard pane) | pipes, dimmer wall |
| V_WR_MIRROR | at the trough, 30° to the west wall | west-south-west | mirror | mirror; reflected doorway and dark corridor, X3 glow | crack across the right third |
| V_WR_OUT | in the 水房 doorway | east | north: board far away | 60 m corridor, X3 overhead, X2, X1 over the gate | south: mop bucket |
| V_WC_STALLS | inside the toilet door | along the room | four stalls | high frosted window | mop sink, bin |
| V_ST_DOWN | head of a down flight | down the flight | blue-dado wall, number panel, hose box | flight, half-landing window | balustrade, stair well |
| V_ST_UP | foot of an up flight | up the flight | wall, number panel | flight, half-landing window | balustrade |
| V_ST_GATE | on the landing | the corridor mouth | landing wall | grille, chain, padlock, X1, dark corridor | number panel |
| V_HALL_DOORS | hall centre | south | 棉门帘, toward the basement gate | inner doors, chain, 门斗, step, thermos | office-window spill |
| V_HALL_WINDOW | hall centre | west | framed 守则; service window | office door | 历任校领导 board, bench, laundry door, chained 1F grille |
| V_OFF_DESK | behind the desk chair | east | radio, phone, lamp | 点名册, counter, log, mug; window to the hall | mic, CRT |
| V_OFF_BACK | just inside the office door | west | back-room curtain, heater, basin | key board, calendar | 军大衣, thermos |
| V_LAUNDRY | inside the door | north | twin-tubs | sink trough, lines | lost-and-found cabinet |
| V_B1_BUNKS | foot of the basement stairs | west | boiler-room iron door | stacked bunks receding | archive boxes, ladder |
| V_ROOF | a few steps from the stair hut | south | water tanks; stair-hut door and its light | snow, parapet, horn | town lights, 操场, gate lamp |
| V_EXT_PORCH | inside the 门斗 | south | open door frame | steps, thermos, yard, gate lamp | open door frame |
| V_414_* | as the 302 views | as 302 | 414 furniture per §2.12 | | |
| V_4F_* | as the 3F views | as 3F | 4F dressing per §2.11 | | |

---

## 3. Asset tables

Model shorthand: **NB2.1** = Nano Banana 2.1 (`imagen-nano-banana-2-1`). Refs are creation ids of accepted assets (STYLE_TEST = `Do4xy27pcl`).

### 3.1 §1.1 4K lit masters (23, all Essential)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| V_302_WINDOW | assets/img/v_302_window.webp | E | NB2.1, 4K 4:3 | V_302_RIGHT, V_302_DOOR | 145 |
| V_302_DOOR | assets/img/v_302_door.webp | E | NB2.1, 4K 4:3 | V_302_RIGHT, STYLE_TEST | 145 |
| V_302_LEFT | assets/img/v_302_left.webp | E | NB2.1, 4K 4:3 | V_302_WINDOW, V_302_DOOR | 145 |
| V_302_RIGHT | assets/img/v_302_right.webp | E | NB2.1, 4K 4:3 | STYLE_TEST (look only) | 145 |
| V_BAL | assets/img/v_bal.webp | E | NB2.1, 4K 4:3 | V_302_WINDOW | 145 |
| V_C_EAST | assets/img/v_c_east.webp | E | NB2.1, 4K 4:3 | V_C_WEST | 145 |
| V_C_WEST | assets/img/v_c_west.webp | E | NB2.1, 4K 4:3 | V_302_DOOR (door paint) | 145 |
| V_C_DOOR | assets/img/v_c_door.webp | E | NB2.1, 4K 4:3 | V_C_WEST | 145 |
| V_WR_TAPS | assets/img/v_wr_taps.webp | E | NB2.1, 4K 4:3 | V_C_WEST | 145 |
| V_WR_MIRROR | assets/img/v_wr_mirror.webp | E | NB2.1, 4K 4:3 | V_WR_TAPS | 145 |
| V_WR_OUT | assets/img/v_wr_out.webp | E | NB2.1, 4K 4:3 | V_C_WEST, V_C_EAST | 145 |
| V_WC_STALLS | assets/img/v_wc_stalls.webp | E | NB2.1, 4K 4:3 | V_WR_TAPS | 145 |
| V_ST_DOWN | assets/img/v_st_down.webp | E | NB2.1, 4K 4:3 | V_C_EAST | 145 |
| V_ST_UP | assets/img/v_st_up.webp | E | NB2.1, 4K 4:3 | V_ST_DOWN | 145 |
| V_ST_GATE | assets/img/v_st_gate.webp | E | NB2.1, 4K 4:3 | V_ST_DOWN, V_C_EAST | 145 |
| V_HALL_DOORS | assets/img/v_hall_doors.webp | E | NB2.1, 4K 4:3 | V_C_EAST (tile, terrazzo) | 145 |
| V_HALL_WINDOW | assets/img/v_hall_window.webp | E | NB2.1, 4K 4:3 | V_HALL_DOORS | 145 |
| V_OFF_DESK | assets/img/v_off_desk.webp | E | NB2.1, 4K 4:3 | V_HALL_WINDOW | 145 |
| V_OFF_BACK | assets/img/v_off_back.webp | E | NB2.1, 4K 4:3 | V_OFF_DESK | 145 |
| V_LAUNDRY | assets/img/v_laundry.webp | E | NB2.1, 4K 4:3 | V_HALL_WINDOW, V_WR_TAPS | 145 |
| V_B1_BUNKS | assets/img/v_b1_bunks.webp | E | NB2.1, 4K 4:3 | V_ST_DOWN (paint, light) | 145 |
| V_ROOF | assets/img/v_roof.webp | E | NB2.1, 4K 4:3 | V_EXT_PORCH | 145 |
| V_EXT_PORCH | assets/img/v_ext_porch.webp | E | NB2.1, 4K 4:3 | V_HALL_DOORS | 145 |

Subtotal: 23 × 145 = **3,335** (E).

### 3.2 §1.2 Close-ups (2K)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| C_LOCKER | assets/img/c_locker.webp | E | NB2.1, 2K 4:3 | V_302_DOOR | 65 |
| C_BED6 | assets/img/c_bed6.webp | E | NB2.1, 2K 4:3 | V_302_RIGHT | 65 |
| C_GLASS | assets/img/c_glass.webp | E | NB2.1, 2K 4:3 | V_HALL_DOORS | 65 |
| C_BOOK | assets/img/c_book.webp | E | NB2.1, 2K 4:3 | V_OFF_DESK | 65 |
| C_CCTV | assets/img/c_cctv.webp | E | NB2.1, 2K 4:3 | V_OFF_DESK | 65 |
| C_LOSTFOUND | assets/img/c_lostfound.webp | E | NB2.1, 2K 4:3 | V_LAUNDRY | 65 |
| C_BUNKTAG | assets/img/c_bunktag.webp | E | NB2.1, 2K 4:3 | V_B1_BUNKS | 65 |
| C_414_DESK6 | assets/img/c_414_desk6.webp | E | NB2.1, 2K 4:3 | VAR_414_RIGHT | 65 |
| C_TIN | assets/img/c_tin.webp | E | NB2.1, 2K 4:3 | C_414_DESK6 | 65 |
| C_TEXTBOX | assets/img/c_textbox.webp | E | NB2.1, 2K 4:3 | VAR_414_LEFT | 65 |
| C_ROOF_EDGE | assets/img/c_roof_edge.webp | E | NB2.1, 2K 4:3 | V_ROOF, V_EXT_PORCH | 65 |
| C_BED6_NET | assets/img/c_bed6_net.webp | N | NB2.1, 2K 4:3 | C_BED6, VAR_302_RIGHT_NET | 65 |
| C_DESK4 | assets/img/c_desk4.webp | N | NB2.1, 2K 4:3 | V_302_RIGHT | 65 |

Subtotal: Essential 11 × 65 = **715**; Nice 2 × 65 = **130**.

### 3.3 §1.3 CCTV feed bases (2K, shown at about 360p)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| FEED_HALL | assets/img/feed_hall.webp | E | NB2.1, 2K 4:3 | V_HALL_DOORS, V_HALL_WINDOW | 65 |
| FEED_C3 | assets/img/feed_c3.webp | E | NB2.1, 2K 4:3 | V_C_WEST, V_C_DOOR | 65 |
| FEED_STAIR | assets/img/feed_stair.webp | E | NB2.1, 2K 4:3 | V_ST_DOWN | 65 |

Subtotal: **195** (E).

### 3.4 §1.4 Textures for engine-rendered documents (2K)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| TX_LAMINATE | assets/img/tx_laminate.webp | E | NB2.1, 2K 3:4 | C_LOCKER | 65 |
| TX_LEDGER | assets/img/tx_ledger.webp | E | NB2.1, 2K 4:3 | C_BOOK | 65 |
| TX_PAPER_OLD | assets/img/tx_paper_old.webp | E | NB2.1, 2K 3:4 | C_TIN | 65 |
| TX_GRID | assets/img/tx_grid.webp | E | NB2.1, 2K 3:4 | C_TEXTBOX | 65 |
| TX_CARDSTOCK | assets/img/tx_cardstock.webp | E | NB2.1, 2K 4:3 | C_TIN | 65 |
| TX_CURTAIN | assets/img/tx_curtain.webp | E | NB2.1, 2K 4:3 | V_302_RIGHT | 65 |
| TX_SNOWPRINT | assets/img/tx_snowprint.webp | E | NB2.1, 2K 4:3 | V_EXT_PORCH | 65 |
| TX_NEWSPRINT | assets/img/tx_newsprint.webp | N | NB2.1, 2K 3:4 | C_TIN | 65 |
| TX_REDNOTE | assets/img/tx_rednote.webp | N | NB2.1, 2K 3:4 | C_TIN | 65 |

Subtotal: Essential 7 × 65 = **455**; Nice 2 × 65 = **130**.

### 3.5 §2.1 Full-frame 4K edits (19 Essential, 2 Nice)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| VAR_302_RIGHT_DAWN | assets/img/var_302_right_dawn.webp | E | NB2.1 edit, 4K 4:3 | V_302_RIGHT | 145 |
| VAR_302_RIGHT_END2A | assets/img/var_302_right_end2a.webp | E | NB2.1 edit, 4K 4:3 | V_302_RIGHT | 145 |
| VAR_302_RIGHT_END2B | assets/img/var_302_right_end2b.webp | E | NB2.1 edit, 4K 4:3 | VAR_302_RIGHT_END2A | 145 |
| VAR_C_WEST_1999 | assets/img/var_c_west_1999.webp | E | NB2.1 edit, 4K 4:3 | V_C_WEST | 145 |
| VAR_4F_WEST | assets/img/var_4f_west.webp | E | NB2.1 edit, 4K 4:3 | V_C_WEST | 145 |
| VAR_4F_EAST | assets/img/var_4f_east.webp | E | NB2.1 edit, 4K 4:3 | V_C_EAST, VAR_4F_WEST (dressing) | 145 |
| VAR_4F_DOOR | assets/img/var_4f_door.webp | E | NB2.1 edit, 4K 4:3 | V_C_DOOR, VAR_4F_WEST (dressing) | 145 |
| VAR_ST_GATE_4F | assets/img/var_st_gate_4f.webp | E | NB2.1 edit, 4K 4:3 | V_ST_GATE | 145 |
| VAR_ST_DOWN_1F | assets/img/var_st_down_1f.webp | E | NB2.1 edit, 4K 4:3 | V_ST_DOWN | 145 |
| VAR_ST_UP_6F | assets/img/var_st_up_6f.webp | E | NB2.1 edit, 4K 4:3 | V_ST_UP | 145 |
| VAR_B1_STAIRS | assets/img/var_b1_stairs.webp | E | NB2.1 edit, 4K 4:3 | V_ST_UP, V_B1_BUNKS (materials) | 145 |
| VAR_HALL_DOORS_DAWN | assets/img/var_hall_doors_dawn.webp | E | NB2.1 edit, 4K 4:3 | V_HALL_DOORS | 145 |
| VAR_HALL_DOORS_OPEN | assets/img/var_hall_doors_open.webp | E | NB2.1 edit, 4K 4:3 | VAR_HALL_DOORS_DAWN | 145 |
| VAR_414_WINDOW | assets/img/var_414_window.webp | E | NB2.1 edit, 4K 4:3 | V_302_WINDOW | 145 |
| VAR_414_RIGHT | assets/img/var_414_right.webp | E | NB2.1 edit, 4K 4:3 | V_302_RIGHT, VAR_414_WINDOW (dressing) | 145 |
| VAR_414_LEFT | assets/img/var_414_left.webp | E | NB2.1 edit, 4K 4:3 | V_302_LEFT, VAR_414_WINDOW (dressing) | 145 |
| VAR_414_DOOR | assets/img/var_414_door.webp | E | NB2.1 edit, 4K 4:3 | V_302_DOOR, VAR_414_WINDOW (dressing) | 145 |
| VAR_EXT_DAWN | assets/img/var_ext_dawn.webp | E | NB2.1 edit, 4K 4:3 | V_EXT_PORCH | 145 |
| VAR_EXT_MOTHER | assets/img/var_ext_mother.webp | E | NB2.1 edit, 4K 4:3 | VAR_EXT_DAWN | 145 |
| DRK_BAL | assets/img/drk_bal.webp | N | NB2.1 edit, 4K 4:3 | V_BAL | 145 |
| DRK_ROOF | assets/img/drk_roof.webp | N | NB2.1 edit, 4K 4:3 | V_ROOF | 145 |

Subtotal: Essential 19 × 145 = **2,755**; Nice 2 × 145 = **290**. The first ref is the edited image; a second ref only carries dressing to copy (references do not change the price).

### 3.6 §2.2 Region patches and close-up / feed variants (2K; 35 Essential, 5 Nice)

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| VAR_302_WIN_NET | assets/img/var_302_win_net.webp | E | NB2.1 edit, 2K 4:5 crop | crop of V_302_WINDOW | 65 |
| DRK_302_WIN_SIL | assets/img/drk_302_win_sil.webp | E | NB2.1 edit, 2K 4:5 crop | crop of V_302_WINDOW + VAR_302_WIN_NET | 65 |
| VAR_302_WIN_NETDOWN | assets/img/var_302_win_netdown.webp | E | NB2.1 edit, 2K 4:5 crop | crop of V_302_WINDOW | 65 |
| VAR_302_DOOR_SLIP6 | assets/img/var_302_door_slip6.webp | E | NB2.1 edit, 2K 21:9 crop | crop of V_302_DOOR | 65 |
| VAR_302_DOOR_SLIPDOOR | assets/img/var_302_door_slipdoor.webp | E | NB2.1 edit, 2K 21:9 crop | crop of V_302_DOOR, VAR_302_DOOR_SLIP6 | 65 |
| VAR_302_DOOR_NOPINK | assets/img/var_302_door_nopink.webp | E | NB2.1 edit, 2K 1:1 crop | crop of V_302_DOOR | 65 |
| VAR_302_LEFT_XY_OUT | assets/img/var_302_left_xy_out.webp | E | NB2.1 edit, 2K 4:5 crop | crop of V_302_LEFT | 65 |
| VAR_302_RIGHT_NET | assets/img/var_302_right_net.webp | E | NB2.1 edit, 2K 3:4 crop | crop of V_302_RIGHT, VAR_302_WIN_NET (net look) | 65 |
| DRK_302_RIGHT_SIL | assets/img/drk_302_right_sil.webp | E | NB2.1 edit, 2K 3:4 crop | crop of V_302_RIGHT + VAR_302_RIGHT_NET, DRK_302_WIN_SIL | 65 |
| VAR_302_RIGHT_PRINTS | assets/img/var_302_right_prints.webp | E | NB2.1 edit, 2K 21:9 crop | crop of V_302_RIGHT | 65 |
| VAR_302_DOOR_SLIP6_NOPINK | assets/img/var_302_door_slip6_nopink.webp | derived | built by `assets:build` (`COMPOSITE_BASE` in scripts/lib/retouch.ts), no generation | the slipdoor raw, pink pair removed by a paste from VAR_302_DOOR_NOPINK | 0 |
| VAR_302_DOOR_SLIPDOOR_NOPINK | assets/img/var_302_door_slipdoor_nopink.webp | derived | built by `assets:build` (`COMPOSITE_BASE`), no generation | the slip6 raw, pink pair covered with its own floor (`pasteFrom offset`) | 0 |
| VAR_302_RIGHT_BOTTLE_PRINTS | assets/img/var_302_right_bottle_prints.webp | derived | built by `assets:build` (`COMPOSITE_BASE`), no generation | VAR_302_RIGHT_BOTTLE raw + the prints from VAR_302_RIGHT_PRINTS | 0 |
| VAR_302_RIGHT_NETDOWN_PRINTS | assets/img/var_302_right_netdown_prints.webp | derived | built by `assets:build` (`COMPOSITE_BASE`), no generation | VAR_302_RIGHT_NETDOWN raw + the prints from VAR_302_RIGHT_PRINTS | 0 |
| VAR_C_BED6_NETDOWN | assets/img/c_bed6_netdown.webp | derived | crop by `assets:crops` (assets/crops.json `C_BED6_NETDOWN`), no generation | crop of VAR_302_RIGHT_NETDOWN, depth from V_302_RIGHT | 0 |
| VAR_302_RIGHT_NETDOWN | assets/img/var_302_right_netdown.webp | E | NB2.1 edit, 2K 3:4 crop | crop of V_302_RIGHT, VAR_302_WIN_NETDOWN | 65 |
| VAR_302_RIGHT_BED4SHUT | assets/img/var_302_right_bed4shut.webp | E | NB2.1 edit, 2K 4:5 crop | crop of V_302_RIGHT | 65 |
| VAR_C_EAST_GATEOPEN | assets/img/var_c_east_gateopen.webp | E | NB2.1 edit, 2K 3:4 crop | crop of V_C_EAST | 65 |
| VAR_C_EAST_PRINTS | assets/img/var_c_east_prints.webp | E | NB2.1 edit, 2K 21:9 crop | crop of V_C_EAST + VAR_C_EAST_GATEOPEN | 65 |
| VAR_4F_WEST_TORN | assets/img/var_4f_west_torn.webp | E | NB2.1 edit, 2K 9:16 crop | crop of VAR_4F_WEST | 65 |
| VAR_4F_EAST_AJAR | assets/img/var_4f_east_ajar.webp | E | NB2.1 edit, 2K 9:16 crop | crop of VAR_4F_EAST, VAR_4F_DOOR | 65 |
| VAR_ST_GATE_OPEN | assets/img/var_st_gate_open.webp | E | NB2.1 edit, 2K 1:1 crop | crop of V_ST_GATE | 65 |
| LT_ST_GATE_4F_PRINTS | assets/img/lt_st_gate_4f_prints.webp | E | NB2.1 edit, 2K 4:1 crop | crop of VAR_ST_GATE_4F | 65 |
| VAR_ST_GATE_4F_OPEN | assets/img/var_st_gate_4f_open.webp | E | NB2.1 edit, 2K 5:4 crop | crop of VAR_ST_GATE_4F | 65 |
| VAR_ST_DOWN_PRINTS | assets/img/var_st_down_prints.webp | E | NB2.1 edit, 2K 3:2 crop | crop of V_ST_DOWN | 65 |
| VAR_ST_UP_6F_OPEN | assets/img/var_st_up_6f_open.webp | E | NB2.1 edit, 2K 1:1 crop | crop of VAR_ST_UP_6F | 65 |
| VAR_WR_TAPS_CUP6 | assets/img/var_wr_taps_cup6.webp | E | NB2.1 edit, 2K 16:9 crop | crop of V_WR_TAPS | 65 |
| VAR_WR_MIRROR_TWO | assets/img/var_wr_mirror_two.webp | E | NB2.1 edit, 2K 1:1 crop | crop of V_WR_MIRROR | 65 |
| VAR_WC_STALL_SHUT | assets/img/var_wc_stall_shut.webp | E | NB2.1 edit, 2K 2:3 crop | crop of V_WC_STALLS | 65 |
| VAR_HALL_WINDOW_KEYS | assets/img/var_hall_window_keys.webp | E | NB2.1 edit, 2K 1:1 crop | crop of V_HALL_WINDOW | 65 |
| VAR_OFF_BACK_NOKEY | assets/img/var_off_back_nokey.webp | E | NB2.1 edit, 2K 4:3 crop | crop of V_OFF_BACK | 65 |
| VAR_414_RIGHT_DRAWER | assets/img/var_414_right_drawer.webp | E | NB2.1 edit, 2K 5:4 crop | crop of VAR_414_RIGHT, C_TIN (tin look) | 65 |
| VAR_414_LEFT_BASINDOWN | assets/img/var_414_left_basindown.webp | E | NB2.1 edit, 2K 2:3 crop | crop of VAR_414_LEFT | 65 |
| C_GLASS_PALMS | assets/img/c_glass_palms.webp | E | NB2.1 edit, 2K 4:3 full frame | C_GLASS | 65 |
| FEED_HALL_1999 | assets/img/feed_hall_1999.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_HALL, VAR_C_WEST_1999 (1999 dressing) | 65 |
| FEED_HALL_SHAPE | assets/img/feed_hall_shape.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_HALL_1999 | 65 |
| FEED_C3_DOUBLE | assets/img/feed_c3_double.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_C3 | 65 |
| FEED_C3_MORNING | assets/img/feed_c3_morning.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_C3_DOUBLE | 65 |
| FEED_STAIR_PRINTS | assets/img/feed_stair_prints.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_STAIR | 65 |
| FEED_4F | assets/img/feed_4f.webp | E | NB2.1 edit, 2K 4:3 full frame | FEED_C3, VAR_4F_WEST (dressing) | 65 |
| VAR_302_LEFT_PULLED | assets/img/var_302_left_pulled.webp | N | NB2.1 edit, 2K 4:5 crop | crop of V_302_LEFT | 65 |
| VAR_302_RIGHT_BOTTLE | assets/img/var_302_right_bottle.webp | N | NB2.1 edit, 2K 3:2 crop | crop of V_302_RIGHT + VAR_302_RIGHT_NET | 65 |
| VAR_302_RIGHT_DAWN_BOTTLE | assets/img/var_302_right_dawn_bottle.webp | N | NB2.1 edit, 2K 5:4 crop | crop of VAR_302_RIGHT_DAWN | 65 |
| VAR_WR_TAPS_CUPGONE | assets/img/var_wr_taps_cupgone.webp | N | NB2.1 edit, 2K 16:9 crop | crop of V_WR_TAPS + VAR_WR_TAPS_CUP6 | 65 |
| FEED_4F_EMPTY | assets/img/feed_4f_empty.webp | N | NB2.1 edit, 2K 4:3 full frame | FEED_4F | 65 |

Subtotal: Essential 35 × 65 = **2,275**; Nice 5 × 65 = **325**. "crop of A + B" = crop of the composite of base A with patch B already applied.

**Regions and crops.** Region = the feathered rect the engine composites, as fractions of the full 4:3 frame. "WORLD" = given in WORLD §4 (binding target); "planned" = the composition the master prompt asks for (measure on the master and correct). Crop = the rect cut from the 4K raw as the edit's reference (region + about 3% context, snapped to a Nano Banana preset aspect); recompute with the same rule if the region changes. "In crop" = the region expressed inside the crop, for the prompt.

| Patch | Base (crop source) | Region | Source | Crop | Aspect | In crop |
|---|---|---|---|---|---|---|
| VAR_302_WIN_NET, DRK_302_WIN_SIL, VAR_302_WIN_NETDOWN | V_302_WINDOW (DRK: + WIN_NET) | [0.68, 0.04, 1.00, 0.58] | planned (bed 6 at frame right) | [0.64, 0.01, 1.00, 0.61] | 4:5 | [0.11, 0.05, 1.00, 0.95] |
| VAR_302_DOOR_SLIP6, VAR_302_DOOR_SLIPDOOR | V_302_DOOR | [0.30, 0.80, 0.75, 0.98] | WORLD | [0.27, 0.709, 0.78, 1.00] | 21:9 | [0.06, 0.31, 0.94, 0.93] |
| VAR_302_DOOR_NOPINK | V_302_DOOR | [0.64, 0.82, 0.75, 0.97] | WORLD | [0.61, 0.773, 0.78, 1.00] | 1:1 | [0.18, 0.21, 0.82, 0.87] |
| VAR_302_LEFT_XY_OUT | V_302_LEFT | [0.36, 0.08, 0.66, 0.60] | WORLD | [0.33, 0.04, 0.69, 0.64] | 4:5 | [0.08, 0.07, 0.92, 0.93] |
| VAR_302_RIGHT_NET, DRK_302_RIGHT_SIL, VAR_302_RIGHT_NETDOWN | V_302_RIGHT (DRK: + RIGHT_NET) | [0.00, 0.02, 0.36, 0.66] | WORLD loop rect [0.02, 0.05, 0.34, 0.62] + feather margin | [0.00, 0.00, 0.39, 0.693] | 3:4 | [0.00, 0.03, 0.92, 0.95] |
| VAR_302_RIGHT_PRINTS | V_302_RIGHT | [0.00, 0.70, 0.60, 1.00] | WORLD | [0.00, 0.64, 0.63, 1.00] | 21:9 | [0.00, 0.17, 0.95, 1.00] |
| VAR_302_RIGHT_BED4SHUT | V_302_RIGHT | [0.66, 0.00, 1.00, 0.56] | planned (bed 4 at frame right) | [0.63, 0.00, 1.00, 0.617] | 4:5 | [0.08, 0.00, 1.00, 0.91] |
| VAR_C_EAST_GATEOPEN | V_C_EAST | [0.36, 0.22, 0.64, 0.78] | planned (gate centred) | [0.326, 0.19, 0.674, 0.81] | 3:4 | [0.10, 0.05, 0.90, 0.95] |
| VAR_C_EAST_PRINTS | V_C_EAST + GATEOPEN | [0.25, 0.62, 0.85, 1.00] | planned (floor, gate to lower right) | [0.191, 0.59, 0.909, 1.00] | 21:9 | [0.08, 0.07, 0.92, 1.00] |
| VAR_4F_WEST_TORN | VAR_4F_WEST | [0.12, 0.26, 0.32, 0.80] | planned (second door on the left) | [0.09, 0.222, 0.35, 0.838] | 9:16 | [0.12, 0.06, 0.88, 0.94] |
| VAR_4F_EAST_AJAR | VAR_4F_EAST | [0.70, 0.14, 0.98, 0.96] | planned (nearest door on the right) | [0.629, 0.11, 1.00, 0.99] | 9:16 | [0.19, 0.03, 0.95, 0.97] |
| VAR_ST_GATE_OPEN | V_ST_GATE | [0.18, 0.08, 0.82, 0.96] | planned (grille fills the frame) | [0.147, 0.05, 0.853, 0.99] | 1:1 | [0.05, 0.03, 0.95, 0.97] |
| LT_ST_GATE_4F_PRINTS | VAR_ST_GATE_4F | [0.10, 0.70, 0.90, 1.00] | planned (landing floor) | [0.005, 0.67, 0.995, 1.00] | 4:1 | [0.10, 0.09, 0.90, 1.00] |
| VAR_ST_GATE_4F_OPEN | VAR_ST_GATE_4F | [0.15, 0.08, 0.85, 1.00] | planned (grille + floor) | [0.055, 0.05, 0.945, 1.00] | 5:4 | [0.11, 0.03, 0.89, 1.00] |
| VAR_ST_DOWN_PRINTS | V_ST_DOWN | [0.20, 0.45, 0.85, 1.00] | planned (the steps) | [0.17, 0.369, 0.88, 1.00] | 3:2 | [0.04, 0.13, 0.96, 1.00] |
| VAR_ST_UP_6F_OPEN | VAR_ST_UP_6F | [0.34, 0.04, 0.70, 0.56] | planned (door at the top of the flight) | [0.302, 0.01, 0.738, 0.59] | 1:1 | [0.09, 0.05, 0.91, 0.95] |
| VAR_WR_TAPS_CUP6, VAR_WR_TAPS_CUPGONE | V_WR_TAPS (CUPGONE: + CUP6) | [0.02, 0.30, 0.45, 0.62] | planned (ledge, left third) | [0.00, 0.27, 0.507, 0.65] | 16:9 | [0.04, 0.08, 0.89, 0.92] |
| VAR_WR_MIRROR_TWO | V_WR_MIRROR | [0.56, 0.12, 0.935, 0.62] | planned (crack, right third) | [0.53, 0.08, 0.965, 0.66] | 1:1 | [0.07, 0.07, 0.93, 0.93] |
| VAR_WC_STALL_SHUT | V_WC_STALLS | [0.16, 0.24, 0.42, 0.86] | planned (second stall door) | [0.12, 0.21, 0.46, 0.89] | 2:3 | [0.12, 0.04, 0.88, 0.96] |
| VAR_HALL_WINDOW_KEYS | V_HALL_WINDOW | [0.12, 0.25, 0.42, 0.66] | planned (service window, left of centre) | [0.09, 0.215, 0.45, 0.695] | 1:1 | [0.08, 0.07, 0.92, 0.93] |
| VAR_OFF_BACK_NOKEY | V_OFF_BACK | [0.32, 0.30, 0.48, 0.46] | planned (key board, second row) | [0.29, 0.27, 0.51, 0.49] | 4:3 | [0.14, 0.14, 0.86, 0.86] |
| VAR_414_RIGHT_DRAWER | VAR_414_RIGHT | [0.04, 0.44, 0.40, 0.82] | planned (desk 6, lower left) | [0.01, 0.406, 0.43, 0.854] | 5:4 | [0.07, 0.08, 0.93, 0.92] |
| VAR_414_LEFT_BASINDOWN | VAR_414_LEFT | [0.55, 0.10, 0.92, 0.98] | planned (bunk edge to floor) | [0.503, 0.07, 0.968, 1.00] | 2:3 | [0.10, 0.03, 0.90, 0.98] |
| VAR_302_LEFT_PULLED | V_302_LEFT | [0.00, 0.04, 0.36, 0.62] | planned (bed 1, left) | [0.00, 0.005, 0.39, 0.655] | 4:5 | [0.00, 0.05, 0.92, 0.95] |
| VAR_302_RIGHT_BOTTLE | V_302_RIGHT + RIGHT_NET | [0.06, 0.46, 0.32, 0.68] | planned (net hem) | [0.03, 0.428, 0.35, 0.712] | 3:2 | [0.09, 0.11, 0.91, 0.89] |
| VAR_302_RIGHT_DAWN_BOTTLE | VAR_302_RIGHT_DAWN | [0.04, 0.24, 0.34, 0.56] | planned (bed 6 slats) | [0.01, 0.208, 0.37, 0.592] | 5:4 | [0.08, 0.08, 0.92, 0.92] |

Crops wider than 2,048 px at 4K (`VAR_302_DOOR_SLIP*`, `VAR_302_RIGHT_PRINTS`, `VAR_C_EAST_PRINTS`, `VAR_ST_GATE_OPEN`, `LT_ST_GATE_4F_PRINTS`, `VAR_ST_GATE_4F_OPEN`, `VAR_ST_DOWN_PRINTS`, `VAR_ST_UP_6F_OPEN`, `VAR_WR_TAPS_CUP*`, `VAR_WR_MIRROR_TWO`, `VAR_414_LEFT_BASINDOWN`) come back from a 2K edit slightly softer than the master. That is acceptable for floor prints and dark doorways; if it shows, redo at 4K (+80, note it).

### 3.7 Engine crop close-ups (0 credits)

Cut locally from the 4K raw by `npm run assets:crops` from `assets/crops.json`. Rect = `[x0,y0,x1,y1]` in frame fractions, 4:3, at least 0.285 of the frame width (≥ 1,366 px of the 4,800-px raw, per WORLD §0), filled in by a later agent once the master exists. Only `C_BOARD` is named in WORLD; the other 13 IDs are proposed here. Rects measured on the accepted masters (grid overlay) and recorded in `assets/crops.json` (object form `{ "crops": [...] }`, read by both `scripts/crops.ts` and `scripts/build-crops.ts`); `scripts/crops.ts` fits each rect to exact 4:3 pixels, upscales to 2,048 px wide and cuts the parent's depth map with the same rect into `assets/src/assets/depth/<id>.png`.

| ID | File | Source | Rect | Notes |
|---|---|---|---|---|
| C_BOARD | assets/img/c_board.webp | V_C_WEST | [0.63, 0.19, 0.99, 0.55] | Notice board: engine text (守则 photocopy, 补课 timetable; 1999 量化考核表 in loop lap 1) on the two blank sheets. |
| C_DOORCARD | assets/img/c_doorcard.webp | V_C_DOOR | [0.33, 0.135, 0.75, 0.555] | Door card sleeve, room plate and pennant: engine text and erasure states. |
| C_SLIPROW | assets/img/c_sliprow.webp | V_302_DOOR | [0.32, 0.64, 0.68, 1.00] | Slipper count. Patch-aware: the engine must map `VAR_302_DOOR_SLIP6`, `_SLIPDOOR`, `_NOPINK` into this rect (or the crop script cuts each composite). |
| C_DOORGAP | assets/img/c_doorgap.webp | V_302_DOOR | [0.43, 0.60, 0.72, 0.89] | Gap under the door: engine light, frost creep, "no feet". Must include the bottom 10 cm of the door. |
| C_CUPLEDGE | assets/img/c_cupledge.webp | V_WR_TAPS | [0.00, 0.31, 0.42, 0.73] | Cup count. Patch-aware: `VAR_WR_TAPS_CUP6`, `VAR_WR_TAPS_CUPGONE`. |
| C_RULES_HALL | assets/img/c_rules_hall.webp | V_HALL_WINDOW | [0.00, 0.225, 0.29, 0.515] | Framed 守则: engine text; footer crossed out in the ending-1 coda. |
| C_LEADERS | assets/img/c_leaders.webp | V_HALL_WINDOW | [0.52, 0.28, 0.81, 0.57] | 历任校领导 board: engine text on the blank brass plates. |
| C_SLIP | assets/img/c_slip.webp | V_HALL_WINDOW | [0.25, 0.285, 0.54, 0.575] | The service-window slip "夜里要热水，下楼敲窗。——韩" (engine). Patch-aware for `VAR_HALL_WINDOW_KEYS` if the rect overlaps it. |
| C_KEYBOARD | assets/img/c_keyboard.webp | V_OFF_BACK | [0.335, 0.17, 0.625, 0.46] | Key board tags (engine), the worn 四楼 tag. Patch-aware: `VAR_OFF_BACK_NOKEY`. |
| C_BUNKTAGS | assets/img/c_bunktags.webp | V_B1_BUNKS | [0.17, 0.24, 0.62, 0.69] | Asset tags 七-302-1…6 (engine). |
| C_ARCHIVE | assets/img/c_archive.webp | V_B1_BUNKS | [0.68, 0.52, 1.00, 0.84] | Archive box on the bunk, then the document reader. |
| C_414_CALENDAR | assets/img/c_414_calendar.webp | VAR_414_WINDOW | [0.175, 0.42, 0.46, 0.705] | 1999 calendar crossed off to the 20th (engine). |
| C_414_COUNTDOWN | assets/img/c_414_countdown.webp | VAR_414_WINDOW | [0.67, 0.58, 0.955, 0.865] | Countdown card "距高考还有168天" (engine). |
| C_414_WALL | assets/img/c_414_wall.webp | VAR_414_LEFT | [0.325, 0.205, 0.70, 0.58] (measured on take 9Z5hsUVNYZ; cut once var_414_left.png exists) | The bare plaster wall between the bunks: the six 1999 lines (engine pencil and ballpoint). |

Not in this table: the **lying-state view** (躺下) is a runtime zoom of `V_302_WINDOW` toward bed 6 under the `TX_CURTAIN` overlay, not a pre-cut file, because every bed-6 patch must apply through it.

### 3.8 §3 Depth maps (42 Essential, 2 Nice)

One per view with its own geometry and per close-up; patches and dressing edits reuse their base's map (4F views reuse the 3F corridor maps, per ASSET_PLAN §3). `images_depth_map` on the accepted creation (grayscale, near = bright), or local; raw at `assets/src/assets/depth/<id>.png`.

| ID | File | E/N | Model / res | Refs | Credits |
|---|---|---|---|---|---|
| V_302_WINDOW | assets/depth/v_302_window.png | E | images_depth_map, grayscale | V_302_WINDOW | 5 |
| V_302_DOOR | assets/depth/v_302_door.png | E | images_depth_map, grayscale | V_302_DOOR | 5 |
| V_302_LEFT | assets/depth/v_302_left.png | E | images_depth_map, grayscale | V_302_LEFT | 5 |
| V_302_RIGHT | assets/depth/v_302_right.png | E | images_depth_map, grayscale | V_302_RIGHT | 5 |
| V_BAL | assets/depth/v_bal.png | E | images_depth_map, grayscale | V_BAL | 5 |
| V_C_EAST | assets/depth/v_c_east.png | E | images_depth_map, grayscale | V_C_EAST | 5 |
| V_C_WEST | assets/depth/v_c_west.png | E | images_depth_map, grayscale | V_C_WEST | 5 |
| V_C_DOOR | assets/depth/v_c_door.png | E | images_depth_map, grayscale | V_C_DOOR | 5 |
| V_WR_TAPS | assets/depth/v_wr_taps.png | E | images_depth_map, grayscale | V_WR_TAPS | 5 |
| V_WR_MIRROR | assets/depth/v_wr_mirror.png | E | images_depth_map, grayscale | V_WR_MIRROR | 5 |
| V_WR_OUT | assets/depth/v_wr_out.png | E | images_depth_map, grayscale | V_WR_OUT | 5 |
| V_WC_STALLS | assets/depth/v_wc_stalls.png | E | images_depth_map, grayscale | V_WC_STALLS | 5 |
| V_ST_DOWN | assets/depth/v_st_down.png | E | images_depth_map, grayscale | V_ST_DOWN | 5 |
| V_ST_UP | assets/depth/v_st_up.png | E | images_depth_map, grayscale | V_ST_UP | 5 |
| V_ST_GATE | assets/depth/v_st_gate.png | E | images_depth_map, grayscale | V_ST_GATE | 5 |
| V_HALL_DOORS | assets/depth/v_hall_doors.png | E | images_depth_map, grayscale | V_HALL_DOORS | 5 |
| V_HALL_WINDOW | assets/depth/v_hall_window.png | E | images_depth_map, grayscale | V_HALL_WINDOW | 5 |
| V_OFF_DESK | assets/depth/v_off_desk.png | E | images_depth_map, grayscale | V_OFF_DESK | 5 |
| V_OFF_BACK | assets/depth/v_off_back.png | E | images_depth_map, grayscale | V_OFF_BACK | 5 |
| V_LAUNDRY | assets/depth/v_laundry.png | E | images_depth_map, grayscale | V_LAUNDRY | 5 |
| V_B1_BUNKS | assets/depth/v_b1_bunks.png | E | images_depth_map, grayscale | V_B1_BUNKS | 5 |
| V_ROOF | assets/depth/v_roof.png | E | images_depth_map, grayscale | V_ROOF | 5 |
| V_EXT_PORCH | assets/depth/v_ext_porch.png | E | images_depth_map, grayscale | V_EXT_PORCH | 5 |
| VAR_414_WINDOW | assets/depth/var_414_window.png | E | images_depth_map, grayscale | VAR_414_WINDOW | 5 |
| VAR_414_RIGHT | assets/depth/var_414_right.png | E | images_depth_map, grayscale | VAR_414_RIGHT | 5 |
| VAR_414_LEFT | assets/depth/var_414_left.png | E | images_depth_map, grayscale | VAR_414_LEFT | 5 |
| VAR_414_DOOR | assets/depth/var_414_door.png | E | images_depth_map, grayscale | VAR_414_DOOR | 5 |
| VAR_B1_STAIRS | assets/depth/var_b1_stairs.png | E | images_depth_map, grayscale | VAR_B1_STAIRS | 5 |
| VAR_HALL_DOORS_OPEN | assets/depth/var_hall_doors_open.png | E | images_depth_map, grayscale | VAR_HALL_DOORS_OPEN | 5 |
| VAR_ST_UP_6F | assets/depth/var_st_up_6f.png | E | images_depth_map, grayscale | VAR_ST_UP_6F | 5 |
| VAR_ST_DOWN_1F | assets/depth/var_st_down_1f.png | E | images_depth_map, grayscale | VAR_ST_DOWN_1F | 5 |
| C_LOCKER | assets/depth/c_locker.png | E | images_depth_map, grayscale | C_LOCKER | 5 |
| C_BED6 | assets/depth/c_bed6.png | E | images_depth_map, grayscale | C_BED6 | 5 |
| C_GLASS | assets/depth/c_glass.png | E | images_depth_map, grayscale | C_GLASS | 5 |
| C_BOOK | assets/depth/c_book.png | E | images_depth_map, grayscale | C_BOOK | 5 |
| C_CCTV | assets/depth/c_cctv.png | E | images_depth_map, grayscale | C_CCTV | 5 |
| C_LOSTFOUND | assets/depth/c_lostfound.png | E | images_depth_map, grayscale | C_LOSTFOUND | 5 |
| C_BUNKTAG | assets/depth/c_bunktag.png | E | images_depth_map, grayscale | C_BUNKTAG | 5 |
| C_414_DESK6 | assets/depth/c_414_desk6.png | E | images_depth_map, grayscale | C_414_DESK6 | 5 |
| C_TIN | assets/depth/c_tin.png | E | images_depth_map, grayscale | C_TIN | 5 |
| C_TEXTBOX | assets/depth/c_textbox.png | E | images_depth_map, grayscale | C_TEXTBOX | 5 |
| C_ROOF_EDGE | assets/depth/c_roof_edge.png | E | images_depth_map, grayscale | C_ROOF_EDGE | 5 |
| C_BED6_NET | assets/depth/c_bed6_net.png | N | images_depth_map, grayscale | C_BED6_NET | 5 |
| C_DESK4 | assets/depth/c_desk4.png | N | images_depth_map, grayscale | C_DESK4 | 5 |

Subtotal: Essential 42 × 5 = **210**; Nice 2 × 5 = **10**. Variants that reuse a map: every `VAR_302_*`, `DRK_*`, `LT_*` patch and state edit uses its base view's map; `VAR_4F_WEST`/`_EAST`/`_DOOR` use `V_C_WEST`/`V_C_EAST`/`V_C_DOOR`; `VAR_C_WEST_1999` uses `V_C_WEST`; `VAR_ST_GATE_4F` uses `V_ST_GATE`; `VAR_HALL_DOORS_DAWN` uses `V_HALL_DOORS`; `VAR_EXT_*` use `V_EXT_PORCH`; `C_GLASS_PALMS` uses `C_GLASS`. If parallax tears around the 4F boxes or the open doors, add a map for that edit (5 each, note it).

---

## 4. Totals

| Section | Essential count | Nice count | Essential credits | Nice credits |
|---|---|---|---|---|
| §1.1 4K lit masters | 23 | 0 | 3,335 | 0 |
| §1.2 2K close-ups | 11 | 2 | 715 | 130 |
| §1.3 2K CCTV feed bases | 3 | 0 | 195 | 0 |
| §1.4 2K textures | 7 | 2 | 455 | 130 |
| §2.1 4K full-frame edits | 19 | 2 | 2,755 | 290 |
| §2.2 2K patches and close-up / feed variants | 35 | 5 | 2,275 | 325 |
| Engine crop close-ups | 14 | 0 | 0 | 0 |
| §3 Depth maps | 42 | 2 | 210 | 10 |
| **Finals** | **154** (98 generations + 42 maps + 14 crops) | **13** (11 + 2 maps) | **9,940** | **885** |
| Retake contingency (20%, ASSET_PLAN method) | | | 1,988 | 177 |
| **Images with contingency** | | | **11,928** | **1,062** |

These agree with ASSET_PLAN §6 line by line (3,335 / 715 / 195 / 455 / 2,755 / 2,275 / 210 Essential; 130 / 130 / 290 / 325 / 10 Nice). Images with contingency for Nice (1,062) equal ASSET_PLAN §7 cut-list row 18. All images, Essential + Nice: 10,825 finals, 12,990 with contingency. Video is in VIDEOLIST.

---

## 5. Deviations from WORLD / ASSET_PLAN and notes for later agents

1. **Slipper ownership in `V_302_DOOR`.** WORLD puts 周宁's pink pair "at the right end, nearest bed 4". Facing north from the window end, bed 4 is on the **left** of the frame, so the right end of the row is the bed-1 side. This list keeps WORLD's binding patch regions (the pink pair at x 0.64–0.75, the sixth pair at the left end) and drops "nearest bed 4". The red 1999 pair therefore appears on the bed-4/5/6 side, which suits it.
2. **`V_302_DOOR` lens and distance.** WORLD's slipper region (y 0.80–0.98) and handle region (x 0.46–0.56) only fit a **main lens** (about 26 mm equivalent) at about 4 m from the door, with the door slightly right of centre and its handle at the frame centre. The prompt asks for exactly that. Measure both regions after the master.
3. **Radiator.** Only under the window. STYLE_TEST's radiator by the door must not be copied.
4. **302's door pane.** WORLD calls it "dark (a curtain inside)" from the corridor, yet the 23:30 beam comes through it. Fixed as: a thin floral cloth covering the pane except a narrow clear strip at the handle side (left from inside, right from the corridor).
5. **`V_OFF_DESK` window view.** WORLD says the framed 守则 is seen through the office window, but the framed 守则 hangs on the hall's west wall, the same wall as the window (it is in `V_HALL_WINDOW`). Through the window the prompt shows the dim hall, the stair foot and the blank red banner instead.
6. **Office desk order.** The CRT is placed at the right (south) end of the desk so that its spill comes "from the left" in `V_OFF_BACK`, as WORLD says.
7. **Planned regions.** WORLD gives regions for only 8 patches and loops. The other patch regions in §3.6 are planned targets that the master prompts compose toward; every one must be measured on the accepted master, recorded in the manifest, and used by content from there.
8. **Crop close-ups over patches.** `C_SLIPROW`, `C_CUPLEDGE`, `C_KEYBOARD` (and `C_SLIP` if its rect reaches the window) overlap state patches. A crop cut once from the raw would not show the sixth slippers, the sixth cup or the empty hook. The engine must map active patches into the crop rect (both are fractions of the same master), or the crop script must cut each composite. Flagged for the engine agent; this list does not change the counts.
9. **Crop-close-up IDs.** Only `C_BOARD` is named in WORLD; the 13 other IDs in §3.7 are proposed. The asset check will list them as unknown until content uses them.
10. **Portrait textures.** `TX_LAMINATE`, `TX_PAPER_OLD`, `TX_GRID`, `TX_NEWSPRINT`, `TX_REDNOTE` are 3:4 (A4 and letter sheets); the others are 4:3. ASSET_CONVENTIONS allows non-4:3 textures (2048 on the long side). `TX_CURTAIN` is generated with a black central gap so the engine can key the lying-state window; `TX_SNOWPRINT`'s alpha is made locally from luminance.
11. **Dark edits.** `DRK_302_WIN_SIL` and `DRK_302_RIGHT_SIL` are generated already dark (the room at 01:30, lights off, faint window glow through the net) and are meant to be used as the dark layer in their region with no further shader darkening (or a light one). `DRK_BAL`/`DRK_ROOF` likewise. `LT_ST_GATE_4F_PRINTS` is generated in the lit look of its base, for display inside the beam only.
12. **414 layout.** WORLD describes 414 only per view. §2.12 fixes it so the four edits agree: two double bunks on the east wall with the bare writing wall between them; one double bunk by the door and desks toward the window on the west wall, desk 6 at the window end.
13. **Permitted figures** (all explicitly in DESIGN §2.4, §8.1, §11): the knees-up silhouette in the net (dark layer only), the frosted shape in the mirror crack, two palms on the glass, the small dark shape on ch1, the red-scarf double and the morning girls on ch2 (from behind or blurred), and the far blurred mother. Each prompt states what may show; faces are never shown. No other asset may contain a person.
14. **4F room numbering.** 414 is the nearest south door seen from mid-corridor facing east, as WORLD §4.10 says, although on 3F that slot is 301. Room numbers are engine text, so nothing in the images depends on it.
15. **Stair geometry.** Dog-leg stairs with the well and balustrade on the right in both `V_ST_DOWN` and `V_ST_UP`; this fixes the turn direction in `T_ST_DOWN`/`T_ST_UP` (always a right turn at the half-landing).
16. **The thermos at dawn.** It stays on the step in `VAR_HALL_DOORS_DAWN` and `VAR_HALL_DOORS_OPEN` (the master's state) and is gone in `VAR_EXT_DAWN`, where only its ring remains; it reappears on bed 6 in `VAR_302_RIGHT_DAWN`. This follows WORLD and DESIGN §8.1.
17. **The chain at dawn.** WORLD says the chain is "gone after the player draws it out" and ASSET_PLAN's `SC_FRONTDOOR` says "chain on tile". Both dawn stills therefore show the chain lying heaped on the tiles in front of the doors, off the handles.
18. **Counts and credits** are unchanged from ASSET_PLAN.

---

## 6. Prompts

One section per generated image (masters, close-ups, feeds, textures, full-frame edits, patches). Depth maps (§3.8) and crop close-ups (§3.7) have no prompt. Masters are self-contained; close-ups, feeds and textures are self-contained apart from their references; edits and patches are an edit instruction plus their references. "Refs" lists the references in order; the first is the image being edited where there is one.

## 6.1 Prompts: Masters (§1.1)

### V_302_WINDOW

Refs: V_302_RIGHT, V_302_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. Room 302: a cramped six-bed girls' dormitory room (about 3.4 m wide, 6 m long, 3 m high). Its beds are upper-bunk-over-desk units (上床下桌): steel frames painted pale grey-green, the bunk at 1.75 m with a low safety rail, a vertical steel ladder at one end, and below each bunk a desk with a yellowish wood-grain top, a small two-shelf bookcase at the back and a stool or folding chair. Walls: pale mint-green oil paint on the lower 1.2 m with a darker green line along its top, scuffed off-white whitewash above with grey hand marks. Floor: worn grey 30 cm cement tiles with dark blotches and a grime line along the walls. Ceiling: one bare 1.2 m fluorescent tube in a plain white batten fitting at the centre of the room, switched on. Everyday clutter: white clamp desk lamps, plastic-shelled thermos flasks, plastic wash basins and a red bucket under the desks, towels and plastic bags hanging from the bunk rails, textbooks with blurred, illegible spines. Camera: standing in the middle of the room a little past the first pair of bunks (which are behind the camera), at standing eye height (1.55 m), looking straight down the room toward the window wall, level, phone main lens (about 26 mm equivalent); both rows of bunks recede toward the window in one-point perspective. LEFT-HAND WALL: the nearer upper bunk behind a closed pink curtain with a small white flower print; the far one, by the window (upper left of the frame), behind a closed grey-and-white gingham check curtain. RIGHT-HAND WALL: the nearer upper bunk behind a closed faded olive-green curtain; the far one, by the window (upper right of the frame), is bare: no curtain, bare wooden slats on the steel frame, a rolled yellowed straw mat tied with string, a dark blue cloth suitcase and a maroon hard-shell suitcase on the slats, a thin line of white frost along the slat ends; the desk under it empty and dusty, a strip of clear packing tape over a crack in the wall. Below the other bunks: desks with textbooks, thermoses (pink, blue, black), lamps, basins and a red bucket underneath. THE WINDOW WALL, centred and large: a wide old double window (inner and outer wooden sashes painted white, many small panes) occupying roughly the central 40% of the frame width and the upper half of its height; frost ferns in the lower corners of the glass; outside, blue-black night and the bare black branches of a tree faintly lit from below by a yellow lamp, a few snowflakes; faded yellow cotton window curtains bunched at both sides on a wire; a silver-painted cast-iron radiator under the sill with a towel drying on it; to the right of the window, partly behind the bare bunk's end frame, a narrow aluminium-framed sliding glass balcony door, its glass dark. A sagging clothes wire crosses the room in front of the window with plastic hangers and a pair of socks. A brown water stain on the ceiling near the window. Keep the window and the tree clear and unobstructed; the bare bunk occupies the upper right from about 68% of the frame width to the right edge. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_302_DOOR

Refs: V_302_RIGHT, STYLE_TEST (Do4xy27pcl) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. Room 302: a cramped six-bed girls' dormitory room (about 3.4 m wide, 6 m long, 3 m high). Its beds are upper-bunk-over-desk units (上床下桌): steel frames painted pale grey-green, the bunk at 1.75 m with a low safety rail, a vertical steel ladder at one end, and below each bunk a desk with a yellowish wood-grain top, a small two-shelf bookcase at the back and a stool or folding chair. Walls: pale mint-green oil paint on the lower 1.2 m with a darker green line along its top, scuffed off-white whitewash above with grey hand marks. Floor: worn grey 30 cm cement tiles with dark blotches and a grime line along the walls. Ceiling: one bare 1.2 m fluorescent tube in a plain white batten fitting at the centre of the room, switched on. Everyday clutter: white clamp desk lamps, plastic-shelled thermos flasks, plastic wash basins and a red bucket under the desks, towels and plastic bags hanging from the bunk rails, textbooks with blurred, illegible spines. Camera: standing in the aisle between the two rows near the window end of the room, level with the foot of the last pair of bunks, at standing eye height (1.55 m), looking straight back down the room at the door wall about 4 m away, level, phone main lens (about 26 mm equivalent). The two bunks beside the camera are out of frame. LEFT-HAND WALL, from the left edge toward the door: an upper bunk enclosed by a closed faded olive-green curtain, then, nearest the door, an upper bunk whose pale sky-blue curtain with small white dots is tied open at both ends, showing a white quilt in a blue floral cover, a pillow and a white charging cable hanging down; below them desks with a green thermos, a red rubber hot-water bottle, a red knitted scarf on a chair. RIGHT-HAND WALL, toward the door: an upper bunk behind a closed pink curtain with a small white flower print, then, nearest the door, one behind a closed plain navy-blue curtain; below them desks with textbooks, a towel, a pink basin. THE DOOR WALL: slightly right of the frame centre, a wooden door painted pale green-grey, worn to bare wood along its bottom edge and around its aluminium lever handle, which is on the door's left side and sits at the exact centre of the frame; at head height a small glass pane with a thin faded floral cloth hung on a wire inside, covering it except a narrow strip of clear glass at the handle side; a bright thin line of corridor light in the gap under the door; above the door frame a small brown wooden PA loudspeaker box with a dark cloth grille, its wire running along the wall. Left of the door, against the door wall: two tall grey steel locker cabinets side by side, each with three stacked doors with small louvre vents, keyholes and blank white paper name slots, dented and scuffed. In the corner right of the door: a broom and a dustpan. ON THE FLOOR in front of the door, in the bottom fifth of the frame: a neat row of five pairs of cheap plastic bathroom slippers with their toes pointing into the room toward the camera, from left to right: green, light blue, grey, black, and a pink pair at the right end; at the left end of the row an empty stretch of floor the width of one pair. The row spans from about 30% to 75% of the frame width; the pink pair sits at about 64%-75%. There is no radiator on this wall. Use the reference images only to match materials, colours, light and grain; the camera faces the door, and the bare bunk and the radiator are NOT on this wall, so do not copy the second reference's layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_302_LEFT

Refs: V_302_WINDOW, V_302_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. Room 302: a cramped six-bed girls' dormitory room (about 3.4 m wide, 6 m long, 3 m high). Its beds are upper-bunk-over-desk units (上床下桌): steel frames painted pale grey-green, the bunk at 1.75 m with a low safety rail, a vertical steel ladder at one end, and below each bunk a desk with a yellowish wood-grain top, a small two-shelf bookcase at the back and a stool or folding chair. Walls: pale mint-green oil paint on the lower 1.2 m with a darker green line along its top, scuffed off-white whitewash above with grey hand marks. Floor: worn grey 30 cm cement tiles with dark blotches and a grime line along the walls. Ceiling: one bare 1.2 m fluorescent tube in a plain white batten fitting at the centre of the room, switched on. Everyday clutter: white clamp desk lamps, plastic-shelled thermos flasks, plastic wash basins and a red bucket under the desks, towels and plastic bags hanging from the bunk rails, textbooks with blurred, illegible spines. Camera: standing in the aisle with its back almost against the opposite row of desks, at standing eye height (1.55 m), looking straight at the long wall on the left-hand side of the room, level, phone ultra-wide lens (about 16 mm equivalent), so three bunk-over-desk units stand side by side across the frame. LEFT unit (nearest the door): the bunk enclosed by a closed plain navy-blue cotton curtain; on the desk neat, squared stacks of textbooks, a ruler, a pencil case, a blue thermos, a clamp lamp. MIDDLE unit, centred in the frame: the bunk enclosed by a closed pink curtain with a small white flower print; on the desk snack bags, tissues, a small mirror, a towel hanging, a pink plastic basin underneath. RIGHT unit (nearest the window): the bunk enclosed by a closed grey-and-white gingham check curtain; on the desk a game-console charger, comic books, a mug, a black thermos. Metal ladders, towels on the rails, basins and buckets under the desks. At the far left edge, the door-end wall with a sliver of the pale green-grey door frame. At the far right edge, the window-end wall with the edge of a faded yellow window curtain and the end of a silver radiator. Composition: the three curtains hang across the upper part of the frame; the middle (pink) bunk spans about 36%-66% of the frame width, from near the top to just below the middle. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_302_RIGHT

Refs: STYLE_TEST (Do4xy27pcl), look only · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. Room 302: a cramped six-bed girls' dormitory room (about 3.4 m wide, 6 m long, 3 m high). Its beds are upper-bunk-over-desk units (上床下桌): steel frames painted pale grey-green, the bunk at 1.75 m with a low safety rail, a vertical steel ladder at one end, and below each bunk a desk with a yellowish wood-grain top, a small two-shelf bookcase at the back and a stool or folding chair. Walls: pale mint-green oil paint on the lower 1.2 m with a darker green line along its top, scuffed off-white whitewash above with grey hand marks. Floor: worn grey 30 cm cement tiles with dark blotches and a grime line along the walls. Ceiling: one bare 1.2 m fluorescent tube in a plain white batten fitting at the centre of the room, switched on. Everyday clutter: white clamp desk lamps, plastic-shelled thermos flasks, plastic wash basins and a red bucket under the desks, towels and plastic bags hanging from the bunk rails, textbooks with blurred, illegible spines. Camera: standing in the aisle with its back almost against the opposite row of desks, at standing eye height (1.55 m), looking straight at the long wall on the right-hand side of the room, level, phone ultra-wide lens (about 16 mm equivalent), so three bunk-over-desk units stand side by side across the frame. RIGHT unit (nearest the door): its bunk curtain, pale sky blue with small white dots, is tied open at both ends with ribbons, showing a white quilt in a blue floral cover, a pillow and a white charging cable hanging over the rail; on its desk a green plastic-shelled thermos flask, a red rubber hot-water bottle, a blue-covered exercise notebook, a stack of physics workbooks with illegible covers, a white clamp lamp, and a red chunky-knit scarf with a grey fleece jacket over the back of a folding chair. MIDDLE unit: the bunk enclosed by a closed, slightly too-short faded olive-green cotton curtain; on the desk textbooks, a pink thermos, a comb and a mug. LEFT unit (nearest the window): the bunk is bare: no curtain, bare wooden slats on the steel frame, a rolled yellowed straw mat tied with string at the head end, a dark blue cloth suitcase and a maroon hard-shell suitcase lying on the slats, a thin line of white frost along the slat ends against the window wall; the desk below it is empty and dusty with no chair, and a strip of clear packing tape covers a crack in the wall above it. At the far left edge, the window-end wall with the edge of a narrow aluminium-framed glass balcony door, dark glass with a little frost. At the far right edge, the side of a tall grey steel locker cabinet. Under the desks: plastic wash basins (pink, blue), a red bucket, a pair of trainers. The clear floor in front of the bare bunk runs across the lower left of the frame. Composition: the bare bunk fills roughly the left third of the frame from near the top to just below the middle; the olive curtain the middle third; the open sky-blue bunk and its desk the right third. Use the reference image only for its look (paint colours, light, grain, kind of furniture); its layout is different and must not be copied. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_BAL

Refs: V_302_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: every lamp is off. The only light is the phone's own flashlight, held at the camera at eye height and aimed straight ahead: a hard-edged oval of cold white light in the centre of the frame, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed shadows full of noise, dust specks glinting in the beam, the beam's edge visible on walls and floor. Beyond the balcony: Exterior, a windless winter night at minus twenty degrees: dry fresh snow on every surface, flakes falling straight down, black sky, warm yellow tungsten lamp pools and cold blue-grey snow glow, distant lights small and soft, high-ISO grain and slight softness. A small open balcony on the third floor of the dorm, outside room 302. Camera: standing at the balcony rail, at eye height, facing out and slightly down, phone main lens. Foreground: two sagging wire washing lines across the upper two-thirds of the frame, hung with laundry on plastic hangers and clothes pegs: a dark navy padded jacket, a black padded jacket, two blue-and-white school tracksuit jackets, long dark trousers, a grey sweater, hanging like standing people; the near laundry is lit hard by the phone flashlight. A rusted iron rail (once painted dark red) runs across the lower part of the frame with a ridge of snow on it. Below, three floors down: a snowed entrance yard; at the lower left, the snow-covered roof of the glassed entrance porch and the warm yellow pool of a caged bulb over its door, and on the front step a tiny red glint of a thermos flask; to the right, the dark open expanse of a sports field and, far off, a single lamp over the school gate; snow falling straight down. Composition: the laundry occupies the left two-thirds and upper two-thirds of the frame. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_C_EAST

Refs: V_C_WEST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The corridor: about 2.4 m wide and 3 m high, double-loaded, with identical wooden doors painted pale green-grey in facing pairs about every 3.75 m, each with a small glass pane at head height, an aluminium lever handle and a small blank aluminium plate; lower walls of white 15 cm glazed tiles to 1.2 m with a trim row on top, a few cracked, grey grout; upper walls scuffed white paint with grey shoulder-height rub marks, flaking near the ceiling; floor of grey terrazzo with black and white chips and thin metal divider strips in 1 m squares, a dull worn path down the middle, faint reflections of the tubes; bare 1.2 m fluorescent tubes in white batten fittings on the ceiling centreline, lengthwise, one about every 4 m, all switched on. Exit signs are green light boxes hung from the ceiling on short rods, showing only a white running-man pictogram and an arrow, no characters. Camera: standing in the middle of the corridor outside one room's door, at eye height (1.55 m), looking straight down the corridor toward its near end about 12 m away, level, phone main lens. On the right-hand wall: the next room door, then near the end a narrower utility door. On the left-hand wall: at the extreme left edge the end of an aluminium-framed notice board, then a room door, then near the end a store-room door, and just before the end a red steel fire-extinguisher box with a small glass window (unlabelled). THE END: the corridor is closed by a floor-to-ceiling grille of vertical round iron bars painted dark green, chipped to rust, with a hinged gate leaf in the middle, shut; a heavy galvanised chain wound through the leaf and the fixed bars, a brass-coloured padlock hanging. Above the grille, a green exit-sign light box. Through the bars: a stair landing with a sky-blue painted dado and white walls above, the dark green iron stair balustrade, and the cold grey glow of a frosted stairwell window. A tube pool lights the floor just before the grille. The gate is centred and occupies roughly the central 28% of the frame width. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_C_WEST

Refs: V_302_DOOR (door paint) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The corridor: about 2.4 m wide and 3 m high, double-loaded, with identical wooden doors painted pale green-grey in facing pairs about every 3.75 m, each with a small glass pane at head height, an aluminium lever handle and a small blank aluminium plate; lower walls of white 15 cm glazed tiles to 1.2 m with a trim row on top, a few cracked, grey grout; upper walls scuffed white paint with grey shoulder-height rub marks, flaking near the ceiling; floor of grey terrazzo with black and white chips and thin metal divider strips in 1 m squares, a dull worn path down the middle, faint reflections of the tubes; bare 1.2 m fluorescent tubes in white batten fittings on the ceiling centreline, lengthwise, one about every 4 m, all switched on. Exit signs are green light boxes hung from the ceiling on short rods, showing only a white running-man pictogram and an arrow, no characters. Camera: standing in the middle of the corridor outside one room's door, at eye height (1.55 m), looking straight down the corridor toward its far end about 45 m away, level, phone main lens (about 26 mm equivalent); strong one-point perspective, doors on both sides receding. At the near left edge, the edge of a pale green-grey door frame (the room beside the camera). On the right-hand wall, close to the camera: a 1.2 by 0.9 m aluminium-framed notice board at eye height with a faded red header strip (blank), a pale cork surface, two blank white A4 sheets pinned side by side, a few small blank paper slips and red pushpins. Halfway down, a green exit-sign light box hanging from the ceiling; a second one far away over the end. At the far end, the open doorway of a wash room with a glimpse of white wall tiles and a lit tube. A blue plastic mop bucket with a wringer stands beside a door on the left about a third of the way down. The tubes recede in a line, all on. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_C_DOOR

Refs: V_C_WEST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The corridor: about 2.4 m wide and 3 m high, double-loaded, with identical wooden doors painted pale green-grey in facing pairs about every 3.75 m, each with a small glass pane at head height, an aluminium lever handle and a small blank aluminium plate; lower walls of white 15 cm glazed tiles to 1.2 m with a trim row on top, a few cracked, grey grout; upper walls scuffed white paint with grey shoulder-height rub marks, flaking near the ceiling; floor of grey terrazzo with black and white chips and thin metal divider strips in 1 m squares, a dull worn path down the middle, faint reflections of the tubes; bare 1.2 m fluorescent tubes in white batten fittings on the ceiling centreline, lengthwise, one about every 4 m, all switched on. Exit signs are green light boxes hung from the ceiling on short rods, showing only a white running-man pictogram and an arrow, no characters. Camera: standing with its back against the corridor wall, 2 m from a dormitory door, at eye height (1.55 m), facing the door straight on, level, phone main lens. Centred: a 0.9 m wooden door painted pale green-grey, worn to bare wood around its aluminium lever handle (on the right) and along the bottom edge, in a slightly recessed frame of the same paint, scuffed; at head height a small glass pane that glows faintly through a thin faded floral cloth hung inside, which covers it except for a narrow strip of clear glass at the right; above the pane a small blank aluminium room plate screwed to the door; below the pane, at chest height, a clear plastic card sleeve holding a blank white card; hanging from a nail on the door to the right of the pane, a triangular red felt pennant with a yellow fringe and a wooden rod, its lettering area blank; a dark gap along the door's latch edge and a faint line of light under the door. On either side of the door, the white tile dado to 1.2 m and scuffed white paint above, a light switch, nail holes. The pool of a fluorescent tube just above the top of the frame. Terrazzo floor at the bottom. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_WR_TAPS

Refs: V_C_WEST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. A school wash room (水房) at the end of a dorm corridor, about 4 m wide and 7 m deep. Camera: standing just inside its door, at eye height (1.55 m), facing the far wall, phone main lens. Along the left wall, running away from the camera: a long waist-high trough of grey terrazzo with a row of twelve old chrome-plated brass taps on a pipe, some green with verdigris; above the taps a narrow tiled ledge holding exactly five cups and mugs (two white enamel cups with blue rims, a pink plastic mug, a green plastic mug, a white mug) with toothbrushes, and toothpaste tubes with no readable print; this ledge runs along the left third of the frame at about mid-height; at the extreme left edge, the near end of a long wall mirror. Walls: white glazed tiles to 1.8 m, white paint above, mould spots near the ceiling; grey water pipes along the walls at ceiling height. Far wall: a frosted-glass window in old white wooden frames, one pane replaced by a sheet of brown cardboard taped in. Floor: wet grey tiles with puddles reflecting the light, a shallow drain channel along the foot of the trough, a mop and a bucket. One bare fluorescent tube over the trough, switched on; the right side of the room dimmer. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_WR_MIRROR

Refs: V_WR_TAPS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. Inside the same school wash room. Camera: standing at the trough, at eye height (1.55 m), turned toward the wall above the trough at about 30 degrees from square-on, phone main lens. A long horizontal wall mirror (about 2 m by 0.7 m) above the trough fills most of the frame, its silver backing spotted black at the edges; one long diagonal crack runs across its right third from the upper right to the lower middle-right; toothpaste flecks and water spots; below it the trough's edge, two old chrome taps and a soap dish with a sliver of soap; white tiles. Because of the angle the mirror reflects the room behind the camera: the open doorway of the wash room and, beyond it, a strip of the dark corridor with the small green glow of an exit-sign box (pictogram only). The camera is NOT reflected and no person appears in the reflection. One fluorescent tube overhead, wet tiles. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_WR_OUT

Refs: V_C_WEST, V_C_EAST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The corridor: about 2.4 m wide and 3 m high, double-loaded, with identical wooden doors painted pale green-grey in facing pairs about every 3.75 m, each with a small glass pane at head height, an aluminium lever handle and a small blank aluminium plate; lower walls of white 15 cm glazed tiles to 1.2 m with a trim row on top, a few cracked, grey grout; upper walls scuffed white paint with grey shoulder-height rub marks, flaking near the ceiling; floor of grey terrazzo with black and white chips and thin metal divider strips in 1 m squares, a dull worn path down the middle, faint reflections of the tubes; bare 1.2 m fluorescent tubes in white batten fittings on the ceiling centreline, lengthwise, one about every 4 m, all switched on. Exit signs are green light boxes hung from the ceiling on short rods, showing only a white running-man pictogram and an arrow, no characters. Camera: standing in the doorway of the wash room at the end of the corridor, at eye height (1.55 m), looking straight back down the whole 60 m corridor, level, phone main lens; strong one-point perspective. A green exit-sign light box hangs close overhead at the top of the frame; a second one halfway down; a third, small, over the far end, where the corridor is closed by a grille of dark green iron bars. Doors on both sides, the tubes in a line, the terrazzo floor shining; a small notice board on the left wall far away; a blue mop bucket by a door on the right. At the very bottom edge, the wet tiled threshold of the wash room. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_WC_STALLS

Refs: V_WR_TAPS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. A school dorm toilet room next to the wash room. Camera: standing just inside the toilet-room door, at eye height (1.55 m), looking along the room, phone main lens. On the left: a row of four squat-toilet stalls with half-height wooden doors and partitions painted pale green, chipped and scratched; all four doors stand slightly open inward; the white ceramic squat pans just glimpsed; an overhead flush pipe runs along the wall above them. The second stall's door spans roughly 16%-42% of the frame width. Far end: a high frosted window in old white frames, dark. On the right near the camera: a concrete mop sink with a tap and a mop, a plastic bin. Floor: wet grey tiles with a drain; walls white tile to 1.8 m. One bare tube, switched on. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_ST_DOWN

Refs: V_C_EAST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The stairwell: cast-concrete steps with worn bullnose edges and grime in the corners, in dog-leg flights of about ten steps between each floor landing and a half-landing; the stair well on the right, edged by a balustrade of vertical iron bars painted dark green with a worn varnished wooden handrail cap; walls with a sky-blue oil-paint dado to 1.1 m and scuffed white paint above; at each half-landing a tall frosted-glass window in old white wooden frames, one pane cracked, glowing cold grey from the snow outside; a bare fluorescent tube on each landing ceiling, switched on. Camera: standing on a floor landing at the head of a down flight, at eye height (1.55 m), looking down the flight, phone main lens, tilted slightly downward. About ten steps descend away to the half-landing where the stairs turn back; the tall frosted window on the outer wall at the half-landing glows cold grey. On the right, the dark green balustrade with its wooden cap along the stair well. On the left wall, near the camera, a white painted rectangle about 40 by 30 cm with a thin red border, completely blank (the floor-number panel); further down a recessed red steel fire-hose cabinet with a small glass window, unlabelled; a small green exit-arrow light box (pictogram and arrow only). The landing tube overhead is on; the half-landing is lit more dimly. The steps occupy the lower half and centre of the frame. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_ST_UP

Refs: V_ST_DOWN · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The stairwell: cast-concrete steps with worn bullnose edges and grime in the corners, in dog-leg flights of about ten steps between each floor landing and a half-landing; the stair well on the right, edged by a balustrade of vertical iron bars painted dark green with a worn varnished wooden handrail cap; walls with a sky-blue oil-paint dado to 1.1 m and scuffed white paint above; at each half-landing a tall frosted-glass window in old white wooden frames, one pane cracked, glowing cold grey from the snow outside; a bare fluorescent tube on each landing ceiling, switched on. Camera: standing on a floor landing at the foot of an up flight, at eye height (1.55 m), looking up the flight, phone main lens, tilted slightly upward. About ten steps rise to the half-landing, where the tall frosted window on the outer wall glows cold grey and the stairs turn back. On the right, the dark green balustrade with its worn wooden cap. On the left wall, near the camera, the blank white floor-number panel with a thin red border. The landing tube is on; scuffs and grime on the risers. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_ST_GATE

Refs: V_ST_DOWN, V_C_EAST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The stairwell: cast-concrete steps with worn bullnose edges and grime in the corners, in dog-leg flights of about ten steps between each floor landing and a half-landing; the stair well on the right, edged by a balustrade of vertical iron bars painted dark green with a worn varnished wooden handrail cap; walls with a sky-blue oil-paint dado to 1.1 m and scuffed white paint above; at each half-landing a tall frosted-glass window in old white wooden frames, one pane cracked, glowing cold grey from the snow outside; a bare fluorescent tube on each landing ceiling, switched on. Camera: standing on a floor landing, at eye height (1.55 m), facing the mouth of that floor's corridor straight on, level, phone main lens. A floor-to-ceiling grille of vertical round iron bars painted dark green, chipped to rust, closes the corridor opening and fills most of the frame; in the middle a hinged gate leaf, shut, with a heavy galvanised chain wound through it and the fixed bars and a brass-coloured padlock hanging. Beyond the bars the corridor recedes into dimness: white tile dado, pale green-grey doors, terrazzo, lit only by one fluorescent tube far down and the green glow of an exit-sign box mounted above the grille on the corridor side (pictogram and arrow only). On the landing wall to the right of the grille: the blank white floor-number panel with a thin red border. The landing floor is concrete with grime; the landing tube overhead is on. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_HALL_DOORS

Refs: V_C_EAST (tile, terrazzo) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The ground-floor entrance hall (门厅) of the dorm block in winter, 2019: grey terrazzo floor, white tile dado to 1.2 m, scuffed white walls, a bare fluorescent tube overhead, switched on. Camera: standing in the middle of the hall, at eye height (1.55 m), facing the entrance, level, phone main lens. Centred: a pair of aluminium-framed glass inner doors with dull silver frames, thick white frost ferns along the edges and lower corners of the glass, vertical tubular steel push handles; a heavy galvanised chain is looped several times through both handles and locked with a brass-coloured padlock. Through the glass: a small glassed-in entrance porch (门斗) about 2 m deep with aluminium frames and a dusty concrete floor with blown snow, its outer doors standing open; outside, above the outer doors, a bare bulb in a wire cage glowing warm yellow; three concrete steps under fresh snow; on the top step, small and exactly centred in the doorway, an old red plastic-shelled thermos flask (暖壶) with a cream band and a cork stopper, about 35 cm tall; snow falling straight down in the dark beyond. To the left of the inner doors, a quilted army-green padded door curtain (棉门帘) tied back to the wall with a cloth strap. A black ribbed rubber mat in front of the doors. At the right edge, a faint warm spill of light from an office window. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_HALL_WINDOW

Refs: V_HALL_DOORS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. The same ground-floor entrance hall: grey terrazzo, white tile dado to 1.2 m, scuffed white walls, a bare fluorescent tube on overhead. Camera: standing in the middle of the hall, at eye height (1.55 m), facing the long side wall where the duty office is, level, phone main lens. From left to right: a black-painted wooden frame about 45 by 60 cm behind glass, holding a single blank white sheet; left of the centre, the office's service window at chest height: two sliding glass panes in a dull aluminium track, about 80 by 50 cm, with a narrow wooden ledge, a small blank paper slip taped on the inside of the glass, warm lamplight from the office behind; beside it the office door, painted pale green-grey with an aluminium lever handle, shut; then a dark-red-painted wooden board about 90 by 60 cm with two rows of small blank brass name plates, above a wooden slatted bench against the wall; at the right, the pale green-grey door of a laundry room; at the right edge, beyond it, a glimpse of a dark green iron grille chained shut across a corridor opening. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_OFF_DESK

Refs: V_HALL_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling tube is off. A desk lamp with a warm bulb throws one hard pool of light; a CRT screen adds a faint cold grey-blue glow; everything outside the pool falls into brown-black shadow with heavy noise. A cramped night-duty office (值班室) of the dorm block, 2019: pale green oil paint to 1.2 m, whitewash above, a dark red-brown painted concrete floor. Camera: standing behind the empty desk chair (its wooden back just visible at the bottom edge), at eye height (1.55 m), facing the desk and the service window above it, phone main lens. An old wooden desk under a sheet of glass with a few blank papers beneath. On it, from left to right: a small red portable radio with a round dial and its silver telescopic antenna raised; a cream desk telephone with a coiled cord; a dark green metal desk lamp with a warm bulb, switched on, throwing a hard pool of light; in the centre, in front of the chair, a large ledger lying open on blank pale ruled pages, a black ballpoint pen across it and a chrome hand tally counter beside it; a closed dark blue cloth-bound logbook; a white enamel mug (搪瓷缸) with a blue rim and a faded red peony, full of dark jasmine tea; a gooseneck PA microphone on a heavy black base with a small round indicator lamp, unlit; at the right end, a 14-inch CRT security monitor in a yellowed beige plastic case, its screen glowing dull grey-blue and divided into four empty quadrants by thin pale lines, no image, no text. Below the desktop edge, a shallow desk drawer with a small metal pull. Above the desk, the service window's sliding glass panes; through them the dim entrance hall: terrazzo, the foot of the stairs at the left and a long blank red cloth banner above it. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_OFF_BACK

Refs: V_OFF_DESK · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling tube is off. A desk lamp with a warm bulb throws one hard pool of light; a CRT screen adds a faint cold grey-blue glow; everything outside the pool falls into brown-black shadow with heavy noise. A small round electric heater adds a bright orange glow from low down. The same night-duty office: pale green oil paint to 1.2 m, whitewash above, a worn dark red-brown painted concrete floor. Camera: standing just inside the office door, at eye height (1.55 m), facing the back wall, level, phone main lens. From left to right: a doorway into a back room hung with a faded cloth curtain (cream with faded red peonies) on a sagging wire, closed; on the floor in front of it a round 'little sun' electric heater (小太阳) with a chrome guard, its coil glowing bright orange; a white enamel wash basin with a red rim on a three-legged iron stand; just left of the centre, at eye height, a plywood key board about 60 by 40 cm with two rows of small hooks, keys on rings with small blank paper tags, and on the second row one key on a worn, shiny brass tag; beside it a wall calendar with a blank photo area and a blank grid; at the right, an army-green padded greatcoat (军大衣) with a fake-fur collar hanging on a wall hook; below it a green metal-shelled thermos flask on a stool. The desk lamp behind the camera lights the wall warmly and unevenly; a faint cold grey-blue spill from a monitor comes from the left. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_LAUNDRY

Refs: V_HALL_WINDOW, V_WR_TAPS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: the ceiling fluorescent tubes are switched on, giving harsh, flat, slightly greenish-white light from above; short hard shadows under furniture and inside shelves; the brightness falls off toward the far corners; window glass reads blue-black. A ground-floor dorm laundry room, 2019: white tile dado, scuffed white walls, wet grey floor tiles, one bare fluorescent tube switched on. Camera: standing just inside the door, at eye height (1.55 m), facing the far wall, phone main lens. On the left: two old white twin-tub washing machines with rusted edges and clear plastic lids, no labels, hoses running to a floor drain. Along the far wall: a long concrete sink trough with four taps and a cracked bar of soap; above, wire lines strung under the ceiling with forgotten towels and a single sock; a high frosted window, dark. On the floor a cardboard box of odd socks. On the right: a tall old wooden cabinet painted brown long ago, its upper door glass-fronted, a small blank white card tucked into a corner of the glass, and behind the glass a bundle wrapped in a woven white polypropylene fertiliser sack (化肥袋) whose printing has faded beyond reading. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_B1_BUNKS

Refs: V_ST_DOWN (paint, light) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Light: every lamp is off. The only light is the phone's own flashlight, held at the camera at eye height and aimed straight ahead: a hard-edged oval of cold white light in the centre of the frame, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed shadows full of noise, dust specks glinting in the beam, the beam's edge visible on walls and floor. An unlit basement storage room under the dorm block. Camera: standing at the foot of the basement stairs, at eye height (1.55 m), facing into the storage, phone main lens. Old 1990s iron double bunks with chipped dark blue-green paint and rust, dismantled and stacked three high along both sides, receding into black; on the nearest stack, small rectangular aluminium asset tags riveted to the frames, blank; on a lower bunk on the right, several brown cardboard archive boxes, sagging, one lid ajar; a wooden ladder leaning against a stack on the right, its rungs showing areas of bare, smooth, worn wood; cobwebs between the bars; a dead bare bulb hanging on a cord from the ceiling; grey insulated pipes along the ceiling; on the left, a heavy iron door painted grey-green, rusted, shut, with a hasp (a boiler room); a damp concrete floor with dust. Faint warm light from the stairs behind the camera touches the nearest bars. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_ROOF

Refs: V_EXT_PORCH · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Exterior, a windless winter night at minus twenty degrees: dry fresh snow on every surface, flakes falling straight down, black sky, warm yellow tungsten lamp pools and cold blue-grey snow glow, distant lights small and soft, high-ISO grain and slight softness. The flat roof of the six-storey dorm block. Camera: standing on the roof a few steps out from the stair hut, at eye height (1.55 m), facing out across the roof, phone main lens. An unbroken sheet of fresh snow covers the roof, with no footprints; a low brick parapet capped with snow runs across the frame; at the left, two rusted cylindrical steel water tanks on a frame, capped with snow; at the left edge, the open grey steel door of the stair hut, and a warm yellow wedge of light falling from it across the snow; a school broadcast horn loudspeaker on a steel pole in the middle distance; beyond the parapet the few scattered lights of a small town, the dark flat expanse of a sports field and, far off, a single lamp over the school gate; snow falling straight down, no wind. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### V_EXT_PORCH

Refs: V_HALL_DOORS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Exterior, a windless winter night at minus twenty degrees: dry fresh snow on every surface, flakes falling straight down, black sky, warm yellow tungsten lamp pools and cold blue-grey snow glow, distant lights small and soft, high-ISO grain and slight softness. The dorm's entrance at night. Camera: standing inside the small glassed entrance porch (门斗), at eye height (1.55 m), facing out through its open outer doors, phone main lens. The dull aluminium frames of the open double doors frame the view; above them, just outside, a bare bulb in a wire cage glows warm yellow and lights the steps; three concrete front steps under fresh snow; on the top step, centred, an old red plastic-shelled thermos flask (暖壶) with a cream band and a cork stopper, about 35 cm tall; beyond, a snowed entrance yard sloping away, a bare tree, and at the far end a single lamp over the school gate, haloed in falling snow; black sky; flakes falling straight down. In the foreground, the porch's dusty concrete floor with a dusting of blown snow. Use the reference images only to match the materials, colours, light and grain of the same place; the camera here faces the direction described, so do not copy their layout. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

## 6.2 Prompts: Close-ups (§1.2)

### C_LOCKER

Refs: V_302_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: harsh, flat, slightly greenish fluorescent light from a ceiling tube above and behind the camera. Inside a grey steel dormitory locker: the top compartment of a tall locker cabinet in room 302, its door swung almost fully open (about 160 degrees) so that the door's inner face is seen nearly square-on, filling the right two-thirds of the frame. Taped to the inner face of the door: a yellowed A4 sheet (portrait) sealed in old laminating film, the film slightly cloudy, scratched and bubbled at one corner; the sheet is completely blank, with no print and no handwriting; long strips of beige masking tape are stuck along all four of its edges, overlapping the laminate, plus two extra strips across its bottom margin, all blank. Below the sheet a small steel towel hook with a pink towel. The sheet fills about half the frame height and is evenly lit, without glare across it. On the left third: the open compartment, scratched grey steel inside, folded clothes, a toiletry bag, a hairbrush, a pack of tissues; at the far left edge, the dented edge of the cabinet and the next locker door. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_BED6

Refs: V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: harsh, flat, slightly greenish fluorescent light from a ceiling tube above and behind the camera. Bed 6 in room 302 seen from its ladder: the camera at the level of the slats (about 1.8 m), looking along a bare top bunk: bare wooden slats on a pale grey-green steel frame with a low rail, a rolled yellowed straw mat tied with string at the near end, a dark blue cloth suitcase and a maroon hard-shell suitcase lying on the slats; at the far end, against the window-end wall painted pale mint green below and whitewash above, white frost crystals along the slat ends and on the steel; a strip of clear packing tape on the wall; the edge of a closed olive-green curtain of the next bunk at one side. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_GLASS

Refs: V_HALL_DOORS · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: a hall fluorescent tube behind the camera; warm yellow porch light beyond the glass. Face height against the frosted inner glass door of the dorm's entrance hall: the glass fills the frame; thick white frost ferns grow in from the edges and corners, thinning toward a clearer centre at face height; a heavy galvanised steel chain crosses the frame horizontally, looped through vertical tubular push handles at both sides, a brass-coloured padlock hanging from it; through the clearer centre, out of focus, the dark glassed porch beyond and a warm yellow blur of the caged porch bulb; faint reflections of the hall tube on the glass. The centre of the glass, where hands could press, is clear and unobstructed. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_BOOK

Refs: V_OFF_DESK · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: a warm desk lamp from the upper left, hard and close; the rest dim. Top-down close-up of a large roll-call ledger (点名册) lying open and flat on an old wooden desk under a glass top: two pale cream pages ruled in faint blue horizontal lines and thin red vertical column rules, with a header band and several ruled columns; every header, cell and margin completely blank. A black ballpoint pen lies across the lower right page; a chrome hand tally counter at the right edge of the frame. The open pages fill about 80% of the frame, square to the camera, evenly lit with no glare on the paper. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_CCTV

Refs: V_OFF_DESK · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: a warm desk lamp from the upper left, hard and close; the rest dim. The screen glows on its own. Straight-on close-up of a 14-inch CRT security monitor in a yellowed beige plastic case standing on a desk: the curved glass screen fills the centre two-thirds of the frame, dark grey and glowing faintly, divided into four equal empty quadrants by thin pale lines (a blank four-way split): no image, no text, no numbers, no on-screen display. Faint reflections of the room on the glass; a row of small unlabelled buttons below the screen; dust on the top of the case; the edge of a gooseneck microphone base at one side. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_LOSTFOUND

Refs: V_LAUNDRY · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: a bare fluorescent tube overhead in a laundry room. An old tall wooden cabinet, painted brown long ago, with its glass-fronted upper door swung open: on the middle shelf, a woven white polypropylene fertiliser sack (化肥袋), its printing faded beyond reading, is folded back to show a hand-sewn padded cotton jacket (棉袄) in blue fabric with small white flowers, neatly folded, the stitching visibly hand-made; a small manila paper tag is tied to it with string, completely blank. Other shelves: a forgotten cup, a single glove, a hairband. The open glass door at the edge of the frame. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_BUNKTAG

Refs: V_B1_BUNKS · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: no lamps; only the phone flashlight held at the camera, a hard oval of cold white light, deep black beyond it, crushed noisy shadows, dust in the beam. In a basement storage room, close on the side of an old wooden ladder leaning against a stack of rusted iron bunk frames: one ladder rung shows a smooth, pale, bare area of worn wood about 25 cm long, left plain; beside it, riveted to the bunk's iron frame, a small rectangular aluminium asset tag, scratched and completely blank; rust flakes, cobwebs, dust on everything; black background. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_414_DESK6

Refs: VAR_414_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: no lamps; only the phone flashlight held at the camera, a hard oval of cold white light, deep black beyond it, crushed noisy shadows, dust in the beam. Room 414, a sealed storeroom unchanged since 1999: at seated height, the front of an old wooden desk with peeling yellow paint; a shallow drawer in the middle with a small brass pull, shut; at the top edge of the frame, on the desk edge, the base of a white enamel mug with a skin of ice and white frost around its foot; at the left, the edge of a wooden chair pulled out; on the dusty concrete floor below, small fresh footprints of cotton-soled cloth shoes pressed into the dust. Cold, dust in the beam. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_TIN

Refs: C_414_DESK6 · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: no lamps; only the phone flashlight held at the camera, a hard oval of cold white light, deep black beyond it, crushed noisy shadows, dust in the beam. Top-down close-up: the drawer of an old yellow-painted wooden desk pulled out; inside it, an old rectangular biscuit tin with its lid off and set aside, the lid's printed design faded and illegible; inside the tin, laid flat and clearly separated: a buff card with thin ruled boxes and an empty photo box, a folded sheet of old letter paper, a small note, a yellowed paper envelope, a thin notebook with a red cover, and a small yellowed newspaper clipping showing only blurred grey texture. Every surface is completely blank: no characters, no stamps, no numbers. The items fill most of the frame and lie flat to the camera. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_TEXTBOX

Refs: VAR_414_LEFT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: no lamps; only the phone flashlight held at the camera, a hard oval of cold white light, deep black beyond it, crushed noisy shadows, dust in the beam. An open cardboard box of old 1990s Chinese school textbooks stacked flat on a bunk; on every cover, the same neat rectangle has been cut out with a blade where the name label was, leaving a clean hole that shows the page beneath; covers faded, their printed titles worn and illegible; dust on everything; the box's flaps bent back. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_ROOF_EDGE

Refs: V_ROOF, V_EXT_PORCH · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: night exterior: snow glow, a warm caged bulb far below. From the roof of the six-storey dorm, looking straight down over the snow-capped edge of the brick parapet (at the bottom of the frame): far below, the snow-covered roof of the small glassed entrance porch, the warm yellow pool of its caged bulb on the front steps, and on the top step an old red plastic-shelled thermos flask (暖壶) with a cream band and a cork stopper, about 35 cm tall, tiny; right beside the thermos, one small clean rectangle of bare dark concrete, about 40 by 60 cm, where no snow has settled, its edges crisp; untouched snow everywhere else; flakes falling straight down past the camera. Night, high-ISO grain. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_BED6_NET

Refs: C_BED6, VAR_302_RIGHT_NET · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: harsh, flat, slightly greenish fluorescent light from a ceiling tube above and behind the camera. Bed 6 in room 302 seen from its ladder, as in the first reference, but the bare top bunk is now enclosed by an old square mosquito net (蚊帐) of yellowed white cotton gauze, hung from the corners of the frame and closed, darned in two places, grey with age; through the gauze the dim shapes of the rolled mat and the two suitcases; a few frost crystals on the net's hem nearest the window wall. Nothing inside the net but the luggage. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_DESK4

Refs: V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 mid-range smartphone, handheld, at night. High ISO: visible luminance grain and faint colour noise in the shadows, slightly soft detail, mild vignetting, slight wide-angle barrel distortion, auto white balance drifting a little toward green. Documentary realism: an old county boarding high school in northern China, deep winter, January 2019; the building dates from 1984. Everything is worn and used: scuffed oil paint, grubby whitewash, chipped edges, a dark grime line along the floor, stains, rust, dust. Cold colour. Close-up photograph on the same 2019 smartphone, 30-60 cm from the subject, in the same light as its parent view (given below); natural shallow depth of field, slight grain, honest surface detail: scratches, dust, fingerprints, paper fibre, tape edges. Parent light: harsh, flat, slightly greenish fluorescent light from a ceiling tube above and behind the camera. The desk under the bed-4 bunk in room 302, at desk height: a green plastic-shelled thermos flask, a red rubber hot-water bottle, a blue-covered exercise notebook with a blank cover, a stack of physics workbooks with illegible covers, a white clamp lamp, a pencil case, a phone charger; a red chunky-knit scarf over the back of a folding chair with a grey fleece; the steel ladder of the bunk at the edge of the frame. Match the materials, colours and light of the reference image. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

## 6.3 Prompts: CCTV feed bases (§1.3)

### FEED_HALL

Refs: V_HALL_DOORS, V_HALL_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
A frame grabbed from an old analog security camera on a cheap DVR: the fixed camera is mounted high near the ceiling and looks down at about 40 degrees through a wide-angle lens with strong barrel distortion; very low resolution (about 360 lines) enlarged so details smear; analog video noise, faint horizontal scan lines, slight interlace combing on edges; washed-out, near-monochrome grey with a faint green cast; highlights around lamps bloom and clip; crushed blacks. No timestamp, no channel name, no on-screen text or numbers anywhere: the top and bottom bands of the frame hold only picture (the game adds the overlay). Security camera channel 1 of a dorm block, night: from high above the office door on the side wall of the ground-floor entrance hall, looking diagonally down across the hall to the pair of glass inner doors on the far wall; a dark line of chain across their handles; beyond the glass the small glassed porch and, outside, the caged porch bulb blooming white, and a small pale shape of a thermos flask on the step; terrazzo floor with a rubber mat, a padded door curtain tied to one side; at the left, the foot of the stairs with a long blank cloth banner across the top of the stair opening (a plain mid-grey band, no characters); a wooden bench. One tube lighting the hall, the corners dark. Match the place, fixtures and layout of the reference images, seen from this camera. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_C3

Refs: V_C_WEST, V_C_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
A frame grabbed from an old analog security camera on a cheap DVR: the fixed camera is mounted high near the ceiling and looks down at about 40 degrees through a wide-angle lens with strong barrel distortion; very low resolution (about 360 lines) enlarged so details smear; analog video noise, faint horizontal scan lines, slight interlace combing on edges; washed-out, near-monochrome grey with a faint green cast; highlights around lamps bloom and clip; crushed blacks. No timestamp, no channel name, no on-screen text or numbers anywhere: the top and bottom bands of the frame hold only picture (the game adds the overlay). Security camera channel 2, night: from high on the ceiling at the end of the third-floor dorm corridor, looking down the whole corridor: doors on both sides receding into grey; the second door on the left, in the near-middle distance, has a small dark triangular pennant hanging on it; a notice board on the right-hand wall opposite it; only two ceiling tubes are lit (one near that door, one far away), glowing blobs, the rest of the corridor dim; the terrazzo floor reflects them; a mop bucket by a door. Empty. Match the place, fixtures and layout of the reference images, seen from this camera. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_STAIR

Refs: V_ST_DOWN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
A frame grabbed from an old analog security camera on a cheap DVR: the fixed camera is mounted high near the ceiling and looks down at about 40 degrees through a wide-angle lens with strong barrel distortion; very low resolution (about 360 lines) enlarged so details smear; analog video noise, faint horizontal scan lines, slight interlace combing on edges; washed-out, near-monochrome grey with a faint green cast; highlights around lamps bloom and clip; crushed blacks. No timestamp, no channel name, no on-screen text or numbers anywhere: the top and bottom bands of the frame hold only picture (the game adds the overlay). Security camera channel 3, night: from high in the corner of a stair landing, looking down a flight of concrete steps to the half-landing where the stairs turn; the iron balustrade with its wooden cap along the stair well, the tall frosted half-landing window glowing pale, a bare tube lighting the landing; dark corners. Empty. Match the place, fixtures and layout of the reference images, seen from this camera. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

## 6.4 Prompts: Textures (§1.4)

### TX_LAMINATE

Refs: C_LOCKER · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. A yellowed A4 sheet (portrait) sealed in old laminating film that has gone slightly cloudy, scratched, and bubbled at one corner, with long strips of beige masking tape stuck along all four edges and two more across the bottom margin; the paper and all the tape strips completely blank; even fluorescent light with a faint soft glare streak; the sheet fills the frame with a thin margin of grey steel locker door around it. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_LEDGER

Refs: C_BOOK · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. One page of an old roll-call ledger filling the frame: pale cream paper ruled with faint blue horizontal lines and thin red vertical column rules: a narrow number column, a wide name column, four equal narrow columns and a wide remarks column, under a ruled header band; every header and cell blank; slight yellowing at the edges, a faint crease, desk-lamp warmth. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_PAPER_OLD

Refs: C_TIN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. An old sheet of thin Chinese letter paper (信纸) with faint red ruled lines and a red double rule along the top, blank; creased in quarters, yellowed, soft-edged, small brown foxing spots, a faint tea stain at one corner. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_GRID

Refs: C_TEXTBOX · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. A page from an old 1990s composition exercise book (作文本): a grid of small pale green squares in rows (about 20 squares per row) with narrow gaps between rows, the page slightly yellowed and soft, a faint impression from writing on the page before; blank. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_CARDSTOCK

Refs: C_TIN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. A sheet of buff manila card stock printed with thin brown ruled boxes in a form layout: rows of rectangles of different widths, and an empty square photo box at the upper right with faint old glue marks; every box blank; worn corners, a little foxing. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_CURTAIN

Refs: V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. Soft, close, out-of-focus pale sky-blue cotton bunk-curtain fabric with small white dots hanging in vertical folds, filling the left quarter and the right quarter of the frame; the middle half of the frame is a pure black gap between the two curtain edges (to be keyed out); a faint cold light grazes the folds from the side; very soft edges, no texture print other than the dots. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_SNOWPRINT

Refs: V_EXT_PORCH · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. Fresh dry powder snow filling the frame evenly, with a single small footprint of a cotton-soled cloth shoe (about 23 cm long, a small adult or teenage foot) pressed into it in the centre; soft cold blue-grey dawn light from the side makes the print's edges and sole pattern readable; nothing else. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_NEWSPRINT

Refs: C_TIN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. A fragment of a 1999 county newspaper page: thin greyish newsprint gone yellow, column rules, columns of tiny grey type completely out of focus and unreadable, a blank area where a headline would be, a faint show-through from the reverse side; blank of any readable character. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### TX_REDNOTE

Refs: C_TIN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4

```text
Real photograph taken on a 2019 smartphone; slight luminance grain, honest material detail, no stylisation. Flat texture photograph: the phone points straight down at the surface, which fills the whole frame edge to edge with no background, no perspective and nothing lying on it; soft, even light with only a faint falloff; slight grain; completely blank: no printed or handwritten characters, digits, symbols or logos anywhere. An open page of a small notebook with a red cover: the page off-white with faint blue ruled lines and a red margin line, blank; the edge of the red cardboard cover visible along the left side; slight yellowing. Match the paper or fabric tone of the reference image only. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

## 6.5 Prompts: Full-frame 4K edits (§2.1)

### VAR_302_RIGHT_DAWN

Refs: V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: it is dawn, 05:30, the last morning. The ceiling tube is still on, and cold pale-blue daylight now also comes from the window end at the far left, lifting the left part of the room a little. On the bare wooden slats of the left-hand top bunk (bed 6), in front of the suitcases, stands an old red plastic-shelled thermos flask (暖壶) with a cream band and a cork stopper, about 35 cm tall, its cork stopper taken out and laid beside it on the slats (no steam; the game adds steam). Everything else exactly as in the reference: no mosquito net, the olive curtain, the open sky-blue bunk and its desk unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_END2A

Refs: V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: it is morning, 06:00: the ceiling tube on, grey-blue daylight from the window end at the far left. The right-hand unit (bed 4) has been cleared as if nobody ever slept there: the sky-blue dotted curtain and its frame cloth are gone, the quilt, pillow and cable are gone, leaving bare wooden slats on the steel frame (no suitcases, no mat); its desk is completely empty and wiped, the chair pushed in and empty, no thermos, no hot-water bottle, no notebook, no scarf, no fleece. The middle bunk's olive curtain and the bare left bunk with its mat and suitcases stay exactly as in the reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_END2B

Refs: VAR_302_RIGHT_END2A · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: the left-hand top bunk (bed 6) is now made up as a lived-in bed: the suitcases and the straw mat are gone; on the slats a thin cotton mattress, a white sheet, a neatly folded faded-blue cotton quilt and a small pillow; no curtain. The emptied right-hand unit (bed 4) stays bare, the middle bunk unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_C_WEST_1999

Refs: V_C_WEST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this 2019 corridor into the same corridor in January 1999. Keep the geometry, the camera, the positions of every door, tube, sign, the notice board and the far doorway exactly. The white wall tiles are gone: the lower 1.2 m is glossy dark-green oil paint with a black line along its top, chipped; above it yellowed lime plaster with cracks and patches. The doors are older, painted dark ochre-brown, with small transom windows above them and small painted wooden room plaques (blank). The tubes are older bare tubes on wooden battens, fewer of them lit, so the light is dimmer and yellower with darker gaps between pools. The terrazzo is darker and more worn. The notice board is a plain wooden board with one blank sheet. Long red paper slogan strips run high along the walls, their characters faded and illegible. The exit-sign boxes are older, dull and unlit. The mop bucket becomes an old enamel basin by a door. No 2019 objects. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_4F_WEST

Refs: V_C_WEST · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this into the sealed fourth floor of the same building at night, abandoned since 2003. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. The ceiling tubes are dead; two hang loose by one end from their fittings on their wires; cobwebs in the fittings. The green exit signs glow faintly on battery (dim green boxes, pictogram only). Across every door an aged paper seal strip (封条) of thin white paper gone yellow-grey, about 8 cm wide, is pasted diagonally across door and frame, completely blank. A long crack runs across the floor and up the left wall about a third of the way down, with red-and-white plastic barrier tape strung across the corridor in front of it. A faded red paper slogan strip high on the right wall, its characters illegible. Dust drifts along the skirting, an even grey dust on the floor with no footprints, a few collapsed cardboard boxes and a broken wooden chair against the walls; the notice board empty, dusty, its cork bare. No mop bucket. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_4F_EAST

Refs: V_C_EAST, VAR_4F_WEST (dressing to copy) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this into the sealed fourth floor, dressed exactly like the second reference. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. Dead tubes, one hanging loose; the exit sign above the grille glows faintly green on battery. Every door sealed with a blank aged paper strip; the nearest door on the right-hand wall (this is room 414) sealed the same way, shut. The iron grille gate at the end stands ajar, its leaf swung toward the landing; two heavy chains and two padlocks lie piled on the floor at its foot; torn paper seal strips hang from the grille. Beyond the bars the landing is dark except for the faint grey glow of the stairwell window. Dust on the floor (no footprints), dust drifts, a cardboard box against the left wall; the fire box dusty. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_4F_DOOR

Refs: V_C_DOOR, VAR_4F_WEST (dressing to copy) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: this is now room 414's door on the sealed fourth floor. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. The red pennant is gone (a bare nail); the room plate and card sleeve empty and dusty; an aged blank paper seal strip that was pasted diagonally across the door and frame is torn down the middle, its two halves hanging and curling; the door stands open inward by a hand's width onto pure black; the pane is dark; dust on the tiles and the floor, and in the dust a short line of small fresh footprints of cotton-soled cloth shoes leading to the gap; the tube above is dead. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_GATE_4F

Refs: V_ST_GATE · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: this is the fourth-floor gate, sealed. A second heavy chain and a second padlock are wound through the gate leaf; aged paper seal strips of thin white paper gone yellow-grey are pasted across the grille in an X and a horizontal band, completely blank; a blank white board with a red border is wired to the grille at chest height (no characters); dust drifts lie on the landing and against the foot of the gate; beyond the grille the corridor is completely dark (no tube), with only a faint green battery glow from an exit-sign box above the grille on the corridor side. The landing's own tube and light stay as in the reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_DOWN_1F

Refs: V_ST_DOWN · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: this is the ground floor, where the flight down leads to the basement. The steps become rough unpainted concrete, chipped; a hinged iron grille gate (dark green bars, like the floor gates) across the top of the flight stands wide open against the wall, its chain hanging; below the gate the walls are bare grey cement with damp stains instead of the blue dado; there is no half-landing window: the flight descends into darkness, with a dead bare bulb hanging on a cord at the bottom; the blank white floor-number panel with a red border on the wall at the top. The landing at the top keeps the reference's tube light; the light dies quickly down the steps. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_UP_6F

Refs: V_ST_UP · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: this is the top floor: the flight rises to a grey steel roof door instead of the half-landing window. The door is shut, with a steel hasp and an old closed padlock, rust at its foot, and a thin line of blown snow dust on the top step under it. The blue dado and the balustrade continue up to it; no window; the landing tube as in the reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_B1_STAIRS

Refs: V_ST_UP, V_B1_BUNKS (materials) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: this becomes the basement stair, seen from its foot looking up toward the ground floor. Rough grey concrete steps, unpainted damp cement walls with stains, grey insulated pipes running along the ceiling, no window and no dado; at the top of the flight a dark green iron grille gate stands open and warm yellow light from the hall above spills down the upper steps. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. The warm spill at the top is the only other light. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_HALL_DOORS_DAWN

Refs: V_HALL_DOORS · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: it is dawn, ending: the hall tube is still on, and beyond the glass the porch and the yard are lit by cold blue pre-dawn light; the caged porch bulb still glows, weaker; the chain and padlock are off the handles and lie heaped on the floor tiles in front of the doors; the doors are still closed; the frost on the glass a little thinner; the thermos still on the top step outside. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_HALL_DOORS_OPEN

Refs: VAR_HALL_DOORS_DAWN · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: both glass inner doors have swung fully open outward, away from the camera, into the porch; a gust drives snow in across the floor tiles in a long fan toward the camera; the padded door curtain at the left lifts in the wind; the porch's outer doors stand open; cold blue dawn light floods in; the chain lies heaped on the tiles; the thermos still on the step beyond. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_WINDOW

Refs: V_302_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this 2019 room into the same room in January 1999, used ever since as a sealed storeroom, at night. Keep the room's shell exactly: walls, the window's position and size, the radiator, the balcony door, the ceiling, the floor, the camera and lens. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. Replace all the furniture: along both walls stand old two-tier iron bunk beds (上下铺) painted dark blue-green, chipped, with no curtains, piled with cardboard boxes, rolled bedding tied with string and cloth bundles; on the right-hand wall toward the window, old wooden desks with peeling yellow paint instead of bunks. The window is furred with thick ice ferns over most of the glass, the black branches of the dead tree just visible through the clearer top panes. On the wall left of the window, a 1999 paper wall calendar with a blank grid and a blank picture area. On a desk, a small standing card, blank. The radiator is cold and grey with dust. Dust over everything; the green dado older, duller and cracked, the whitewash greyer. No 2019 things: no curtains, no slippers, no plastic thermoses, no lamps; the ceiling tube is dead. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_RIGHT

Refs: V_302_RIGHT, VAR_414_WINDOW (dressing to copy) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this into the same wall of the room in 1999, a sealed storeroom, furnished like the second reference. Keep the shell and camera. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. At the left (the window end): desk 6, an old wooden desk with peeling yellow paint, its wooden chair pulled out; on the desk a white enamel mug (搪瓷缸) whose tea has frozen to a skin of ice; small fresh footprints of cotton-soled cloth shoes in the dust around the chair. In the middle: a second old wooden desk with boxes stacked on it. At the right (the door end): an old two-tier iron bunk painted dark blue-green, no curtain, piled with cardboard boxes and tied bundles. The drawer of desk 6 is shut, its small brass pull visible, and the desk sits in the lower left of the frame. Dust over everything; no 2019 objects; the balcony-door edge at the far left frosted thick. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_LEFT

Refs: V_302_LEFT, VAR_414_WINDOW (dressing to copy) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this into the same wall of the room in 1999, a sealed storeroom, furnished like the second reference. Keep the shell and camera. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. Two old two-tier iron bunks painted dark blue-green, no curtains, stand at the left and the right of the frame, piled with boxes and rolled bedding; between them, in the centre of the frame, a bare stretch of pale plaster wall about 1.5 m wide, clean and empty from waist height to above head height (it must stay blank). On the lower bunk of the left one, an open cardboard box of old textbooks. On the edge of the right one's top tier, a white enamel wash basin with a red rim and a hand-painted red digit 6 on its side (the only marking), balanced half over the edge. Dust over everything; no 2019 objects. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_DOOR

Refs: V_302_DOOR, VAR_414_WINDOW (dressing to copy) · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: turn this into the same end of the room in 1999, a sealed storeroom. Keep the shell and camera. Relight the whole frame: every lamp is now off and dead; the only light is the phone's own flashlight held at the camera at eye height, aimed straight ahead: a hard-edged oval of cold white light in the centre, near surfaces overexposed, rapid falloff, the outer third of the frame and every corner sinking into deep black, crushed noisy shadows, dust specks glinting in the beam. The steel lockers are gone; in their place a broom leaning on the wall and, beside the door, a small wooden frame on a nail holding a blank yellowed sheet. The door stands half open inward onto the pitch-black corridor; no light under or beyond it. No slippers on the floor, only dust. The bunks on both sides are old two-tier iron bunks painted dark blue-green, no curtains, piled with boxes and bundles. The PA box above the door is older and dusty. No 2019 objects. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_EXT_DAWN

Refs: V_EXT_PORCH · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: it is just before sunrise: cold, even blue light, a pale grey-blue sky, the caged porch bulb still on but weak; the snow has stopped; fresh untouched snow lies smooth over the steps and the yard, with no footprints anywhere; the thermos on the top step is gone, and where it stood a small round ring is pressed into the snow. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_EXT_MOTHER

Refs: VAR_EXT_DAWN · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: far away under the lamp at the school gate (about 80 m off), add one small, blurred, out-of-focus figure of a woman in a dark padded coat and a headscarf, standing still and holding a cloth bundle in both arms; no face, no features, no detail, only the silhouette. Nothing else changes. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. The only person is that far, blurred, faceless figure; no other people, no faces. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### DRK_BAL

Refs: V_BAL · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: re-render the same frame as it truly looks at 02:00 to adapted eyes with no flashlight: the laundry is no longer lit, only near-black silhouettes against the faint snow glow; the yard below lit only by the porch bulb's warm pool and the blue-grey snow; the far gate lamp a small point; overall very dark, crushed blacks, heavy noise, cold. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### DRK_ROOF

Refs: V_ROOF · Settings: mode imagen-nano-banana-2-1, resolution 4k, aspectRatio 4:3

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: re-render the same frame as it truly looks at 03:30 to adapted eyes: the snow a dim blue-grey, the stair-hut door's warm wedge the brightest thing, town lights small points, the sky black, the tanks and parapet dark shapes; overall very dark, crushed blacks, heavy noise, cold. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

## 6.6 Prompts: Region patches and close-up / feed variants (§2.2)

### VAR_302_WIN_NET

Refs: crop of V_302_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.68, 0.04, 1.00, 0.58]; crop [0.64, 0.01, 1.00, 0.61]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.64, 0.01, 1.00, 0.61]) of the photograph V_302_WINDOW. Change only the area inside [0.11, 0.05, 1.00, 0.95] of this crop (full-frame region [0.68, 0.04, 1.00, 0.58]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: on the bare top bunk by the window (bed 6, upper right), hang an old square mosquito net (蚊帐) of yellowed white cotton gauze, hung from the four corners of the bunk's steel frame and enclosing the whole bunk, closed, darned in two places, grey with age, its hem hanging just below the slats; through the gauze the rolled mat and the two suitcases show only as faint shapes; a few frost crystals on the hem nearest the window. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### DRK_302_WIN_SIL

Refs: crop of V_302_WINDOW + VAR_302_WIN_NET · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.68, 0.04, 1.00, 0.58]; crop [0.64, 0.01, 1.00, 0.61]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.64, 0.01, 1.00, 0.61]) of the photograph V_302_WINDOW with the 1999 mosquito net on bed 6 (VAR_302_WIN_NET). Change only the area inside [0.11, 0.05, 1.00, 0.95] of this crop (full-frame region [0.68, 0.04, 1.00, 0.58]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: Re-render the whole crop as the room really looks at 01:30 with every light off: near-black, crushed and noisy, the steel frames barely readable; the only light is a faint cold blue glow from the window behind the bunk passing through the thin net. Inside the net, against that faint glow, the soft dark outline of a small seated figure with its knees drawn up to its chest and its arms around them, head bowed: a silhouette only, its edges soft and blurred by the gauze, no face, no features, no visible hands or skin, no detail at all. This output is used directly as the dark layer in this region. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. Apart from that blurred silhouette behind the gauze, no people, no faces, no bodies. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_WIN_NETDOWN

Refs: crop of V_302_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.68, 0.04, 1.00, 0.58]; crop [0.64, 0.01, 1.00, 0.61]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.64, 0.01, 1.00, 0.61]) of the photograph V_302_WINDOW. Change only the area inside [0.11, 0.05, 1.00, 0.95] of this crop (full-frame region [0.68, 0.04, 1.00, 0.58]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the bare top bunk has an old yellowed white cotton mosquito net lying collapsed on its slats, fallen from the frame; the gauze has settled into a small curled outline, as if it had draped over someone lying curled up who is no longer there; white frost on the slats around it; the suitcases pushed to the far end; no strings left hanging from the frame. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_DOOR_SLIP6

Refs: crop of V_302_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 21:9 (the crop); region [0.30, 0.80, 0.75, 0.98]; crop [0.27, 0.709, 0.78, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.27, 0.709, 0.78, 1.00]) of the photograph V_302_DOOR. Change only the area inside [0.06, 0.31, 0.94, 0.93] of this crop (full-frame region [0.30, 0.80, 0.75, 0.98]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: at the left end of the row of slippers, in the empty floor space, add a sixth pair: old red moulded plastic slippers in a 1990s style (thin soles, a single broad strap with small punched holes), toes pointing into the room like the others, their edges rimmed with white frost, a faint damp ring on the cement around them. The five existing pairs (green, light blue, grey, black, pink) stay exactly as they are. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_DOOR_SLIPDOOR

Refs: crop of V_302_DOOR, VAR_302_DOOR_SLIP6 (the red pair) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 21:9 (the crop); region [0.30, 0.80, 0.75, 0.98]; crop [0.27, 0.709, 0.78, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.27, 0.709, 0.78, 1.00]) of the photograph V_302_DOOR. Change only the area inside [0.06, 0.31, 0.94, 0.93] of this crop (full-frame region [0.30, 0.80, 0.75, 0.98]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: six pairs of slippers now stand in the row, all turned round to point their toes at the door, heels toward the camera, neatly aligned, in the same slots: from left to right, the old red frosted 1990s plastic pair (as in the second reference), green, light blue, grey, black, pink. Nothing else changes. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_DOOR_NOPINK

Refs: crop of V_302_DOOR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 1:1 (the crop); region [0.64, 0.82, 0.75, 0.97]; crop [0.61, 0.773, 0.78, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.61, 0.773, 0.78, 1.00]) of the photograph V_302_DOOR. Change only the area inside [0.18, 0.21, 0.82, 0.87] of this crop (full-frame region [0.64, 0.82, 0.75, 0.97]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: remove the pink pair of slippers at the right end of the row; leave bare, worn grey cement floor tiles matching the surroundings exactly (same blotches, same grime, no outline, no shadow where the slippers were). The neighbouring black pair is unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_LEFT_XY_OUT

Refs: crop of V_302_LEFT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.36, 0.08, 0.66, 0.60]; crop [0.33, 0.04, 0.69, 0.64]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.33, 0.04, 0.69, 0.64]) of the photograph V_302_LEFT. Change only the area inside [0.08, 0.07, 0.92, 0.93] of this crop (full-frame region [0.36, 0.08, 0.66, 0.60]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the middle bunk's pink flowered curtain is pulled open to one side and bunched against the frame; the bunk is empty: a quilt in a pink cover thrown back, a dented pillow, a phone charging cable, a small stuffed toy; nobody in it; the inside of the bunk dim under the overhead light. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_NET

Refs: crop of V_302_RIGHT, VAR_302_WIN_NET (net look) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4 (the crop); region [0.00, 0.02, 0.36, 0.66]; crop [0.00, 0.00, 0.39, 0.693]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.00, 0.39, 0.693]) of the photograph V_302_RIGHT. Change only the area inside [0.00, 0.03, 0.92, 0.95] of this crop (full-frame region [0.00, 0.02, 0.36, 0.66]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: on the bare top bunk at the left (bed 6, by the window), hang an old square mosquito net (蚊帐) of yellowed white cotton gauze, hung from the four corners of the bunk's steel frame and enclosing the whole bunk, closed, darned in two places, grey with age, its hem hanging just below the slats; through the gauze the rolled mat and the two suitcases show only as faint shapes; a few frost crystals on the hem nearest the window. It must look like the same net as in the second reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### DRK_302_RIGHT_SIL

Refs: crop of V_302_RIGHT + VAR_302_RIGHT_NET, DRK_302_WIN_SIL (match) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4 (the crop); region [0.00, 0.02, 0.36, 0.66]; crop [0.00, 0.00, 0.39, 0.693]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.00, 0.39, 0.693]) of the photograph V_302_RIGHT with the 1999 mosquito net on bed 6 (VAR_302_RIGHT_NET). Change only the area inside [0.00, 0.03, 0.92, 0.95] of this crop (full-frame region [0.00, 0.02, 0.36, 0.66]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: Re-render the whole crop as the room really looks at 01:30 with every light off: near-black, crushed and noisy, the steel frames barely readable; the only light is a faint cold blue glow from the window behind the bunk passing through the thin net. Inside the net, against that faint glow, the soft dark outline of a small seated figure with its knees drawn up to its chest and its arms around them, head bowed: a silhouette only, its edges soft and blurred by the gauze, no face, no features, no visible hands or skin, no detail at all. This output is used directly as the dark layer in this region. Match the darkness and the silhouette of the second reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. Apart from that blurred silhouette behind the gauze, no people, no faces, no bodies. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_PRINTS

Refs: crop of V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 21:9 (the crop); region [0.00, 0.70, 0.60, 1.00]; crop [0.00, 0.64, 0.63, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.64, 0.63, 1.00]) of the photograph V_302_RIGHT. Change only the area inside [0.00, 0.17, 0.95, 1.00] of this crop (full-frame region [0.00, 0.70, 0.60, 1.00]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: a line of small wet footprints of cotton-soled cloth shoes (布棉鞋), about 23 cm long, a small adult or teenage foot, dark and glistening with melt-water, tiny beads of water at their edges, a slightly shuffling gait; no bare feet, no shoes, no legs visible enters from the lower right of the region and crosses the cement floor tiles to the left, stopping together, side by side, at the foot of the bare bunk's empty desk. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_NETDOWN

Refs: crop of V_302_RIGHT, VAR_302_WIN_NETDOWN (match) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4 (the crop); region [0.00, 0.02, 0.36, 0.66]; crop [0.00, 0.00, 0.39, 0.693]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.00, 0.39, 0.693]) of the photograph V_302_RIGHT. Change only the area inside [0.00, 0.03, 0.92, 0.95] of this crop (full-frame region [0.00, 0.02, 0.36, 0.66]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the bare top bunk has an old yellowed white cotton mosquito net lying collapsed on its slats, fallen from the frame; the gauze has settled into a small curled outline, as if it had draped over someone lying curled up who is no longer there; white frost on the slats around it; the suitcases pushed to the far end; no strings left hanging from the frame; it must match the second reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_BED4SHUT

Refs: crop of V_302_RIGHT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.66, 0.00, 1.00, 0.56]; crop [0.63, 0.00, 1.00, 0.617]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.63, 0.00, 1.00, 0.617]) of the photograph V_302_RIGHT. Change only the area inside [0.08, 0.00, 1.00, 0.91] of this crop (full-frame region [0.66, 0.00, 1.00, 0.56]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the right-hand bunk's pale sky-blue curtain with small white dots is no longer tied open: it is drawn fully shut all round the bunk, hanging straight, the ribbons loose; the quilt and the cable are hidden; at one place the cloth bulges very slightly, as if someone lies close behind it (no shape, no limb, nothing visible). Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_C_EAST_GATEOPEN

Refs: crop of V_C_EAST · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:4 (the crop); region [0.36, 0.22, 0.64, 0.78]; crop [0.326, 0.19, 0.674, 0.81]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.326, 0.19, 0.674, 0.81]) of the photograph V_C_EAST. Change only the area inside [0.10, 0.05, 0.90, 0.95] of this crop (full-frame region [0.36, 0.22, 0.64, 0.78]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the gate leaf in the middle of the iron grille stands half open, swung toward the landing by about 45 degrees; the chain hangs loose from the fixed bars in a long loop with the open padlock dangling at its end; the landing beyond is visible through the gap. The exit sign above and everything else unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_C_EAST_PRINTS

Refs: crop of V_C_EAST + VAR_C_EAST_GATEOPEN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 21:9 (the crop); region [0.25, 0.62, 0.85, 1.00]; crop [0.191, 0.59, 0.909, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.191, 0.59, 0.909, 1.00]) of the photograph V_C_EAST with the gate half open (VAR_C_EAST_GATEOPEN). Change only the area inside [0.08, 0.07, 0.92, 1.00] of this crop (full-frame region [0.25, 0.62, 0.85, 1.00]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: a line of small wet footprints of cotton-soled cloth shoes (布棉鞋), about 23 cm long, a small adult or teenage foot, dark and glistening with melt-water, tiny beads of water at their edges, a slightly shuffling gait; no bare feet, no shoes, no legs visible comes through the open gate from the landing and runs along the terrazzo toward the camera, veering to the right toward the lower right corner of the region (toward the door beside the camera). Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_4F_WEST_TORN

Refs: crop of VAR_4F_WEST · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 9:16 (the crop); region [0.12, 0.26, 0.32, 0.80]; crop [0.09, 0.222, 0.35, 0.838]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.09, 0.222, 0.35, 0.838]) of the photograph VAR_4F_WEST. Change only the area inside [0.12, 0.06, 0.88, 0.94] of this crop (full-frame region [0.12, 0.26, 0.32, 0.80]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: on the second door on the left, the aged paper seal strip pasted diagonally across door and frame has been torn through the middle; its two halves hang loose and curl, one end trailing toward the floor; a thin black gap shows at the door's edge. Same torch light and darkness as the reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_4F_EAST_AJAR

Refs: crop of VAR_4F_EAST, VAR_4F_DOOR (the torn seal and prints) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 9:16 (the crop); region [0.70, 0.14, 0.98, 0.96]; crop [0.629, 0.11, 1.00, 0.99]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.629, 0.11, 1.00, 0.99]) of the photograph VAR_4F_EAST. Change only the area inside [0.19, 0.03, 0.95, 0.97] of this crop (full-frame region [0.70, 0.14, 0.98, 0.96]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the nearest door on the right (room 414) now stands ajar, opened inward about 20 cm onto pure cold black; its paper seal strip is torn down the middle, the halves hanging; in the dust on the floor a short line of small fresh footprints of cotton-soled cloth shoes leads into the gap. Match the torn seal and prints of the second reference. Same torch light as the reference. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_GATE_OPEN

Refs: crop of V_ST_GATE · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 1:1 (the crop); region [0.18, 0.08, 0.82, 0.96]; crop [0.147, 0.05, 0.853, 0.99]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.147, 0.05, 0.853, 0.99]) of the photograph V_ST_GATE. Change only the area inside [0.05, 0.03, 0.95, 0.97] of this crop (full-frame region [0.18, 0.08, 0.82, 0.96]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the gate leaf in the middle of the grille stands half open toward the landing (toward the camera); the chain hangs loose from the fixed bars with the open padlock dangling at its end; the dim corridor is visible through the gap. Nothing else changes. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### LT_ST_GATE_4F_PRINTS

Refs: crop of VAR_ST_GATE_4F · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:1 (the crop); region [0.10, 0.70, 0.90, 1.00]; crop [0.005, 0.67, 0.995, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.005, 0.67, 0.995, 1.00]) of the photograph VAR_ST_GATE_4F. Change only the area inside [0.10, 0.09, 0.90, 1.00] of this crop (full-frame region [0.10, 0.70, 0.90, 1.00]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: in the grey dust on the landing floor, a trail of small footprints of cotton-soled cloth shoes (clean prints pressed into the dust, not wet, about 23 cm, a slightly shuffling gait) comes in from the bottom edge (from the stairs) and leads straight to the gate, ending at the foot of the grille; the dust around them undisturbed. Keep the reference's light exactly (this patch is shown only inside the flashlight beam). Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_GATE_4F_OPEN

Refs: crop of VAR_ST_GATE_4F · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 5:4 (the crop); region [0.15, 0.08, 0.85, 1.00]; crop [0.055, 0.05, 0.945, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.055, 0.05, 0.945, 1.00]) of the photograph VAR_ST_GATE_4F. Change only the area inside [0.11, 0.03, 0.89, 1.00] of this crop (full-frame region [0.15, 0.08, 0.85, 1.00]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: both chains and both padlocks are off the gate and lie piled on the landing floor at the foot of the grille; the paper seal strips across the grille are torn down the middle where the leaf meets the frame, their ends hanging; the gate leaf stands ajar by about 30 cm toward the landing, the black corridor visible in the gap; the blank warning board is still wired to the grille. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_DOWN_PRINTS

Refs: crop of V_ST_DOWN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:2 (the crop); region [0.20, 0.45, 0.85, 1.00]; crop [0.17, 0.369, 0.88, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.17, 0.369, 0.88, 1.00]) of the photograph V_ST_DOWN. Change only the area inside [0.04, 0.13, 0.96, 1.00] of this crop (full-frame region [0.20, 0.45, 0.85, 1.00]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: small wet footprints of cotton-soled cloth shoes (布棉鞋), about 23 cm long, a small adult or teenage foot, dark and glistening with melt-water, tiny beads of water at their edges, a slightly shuffling gait; no bare feet, no shoes, no legs visible coming up the concrete flight from the half-landing toward the camera, one print on nearly every step, small puddles on the nosings. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_ST_UP_6F_OPEN

Refs: crop of VAR_ST_UP_6F · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 1:1 (the crop); region [0.34, 0.04, 0.70, 0.56]; crop [0.302, 0.01, 0.738, 0.59]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.302, 0.01, 0.738, 0.59]) of the photograph VAR_ST_UP_6F. Change only the area inside [0.09, 0.05, 0.91, 0.95] of this crop (full-frame region [0.34, 0.04, 0.70, 0.56]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the padlock hangs open from the hasp; the grey steel roof door stands ajar by a finger's width, a thin cold blue-grey line of outside light down its edge; a line of fresh blown snow lies across the top step under the door. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_WR_TAPS_CUP6

Refs: crop of V_WR_TAPS · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 16:9 (the crop); region [0.02, 0.30, 0.45, 0.62]; crop [0.00, 0.27, 0.507, 0.65]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.27, 0.507, 0.65]) of the photograph V_WR_TAPS. Change only the area inside [0.04, 0.08, 0.89, 0.92] of this crop (full-frame region [0.02, 0.30, 0.45, 0.62]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: on the tiled ledge above the taps, add a sixth cup at the end of the row: an old white enamel cup with a chipped blue rim and a hand-painted red digit 6 on its side (its only marking), a worn toothbrush in it, white frost on its rim. The five existing cups and mugs unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_WR_MIRROR_TWO

Refs: crop of V_WR_MIRROR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 1:1 (the crop); region [0.56, 0.12, 0.935, 0.62]; crop [0.53, 0.08, 0.965, 0.66]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.53, 0.08, 0.965, 0.66]) of the photograph V_WR_MIRROR. Change only the area inside [0.07, 0.07, 0.93, 0.93] of this crop (full-frame region [0.56, 0.12, 0.935, 0.62]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: in the mirror's reflection, inside the crack and just behind the reflected doorway, a second shape: a small, frosted, blurred standing silhouette, as if seen through ice, only its posture readable (head slightly bowed), grey-white, no face, no features, no hands; the crack slices through it. Nothing in front of the mirror changes; the camera is still not reflected. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. Apart from that frosted, faceless blur in the reflection, no people, no faces, no bodies. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_WC_STALL_SHUT

Refs: crop of V_WC_STALLS · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 2:3 (the crop); region [0.16, 0.24, 0.42, 0.86]; crop [0.12, 0.21, 0.46, 0.89]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.12, 0.21, 0.46, 0.89]) of the photograph V_WC_STALLS. Change only the area inside [0.12, 0.04, 0.88, 0.96] of this crop (full-frame region [0.16, 0.24, 0.42, 0.86]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the second stall's half-height wooden door is now shut flush in its frame. Nothing else changes (the game adds a phone glow under it). Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_HALL_WINDOW_KEYS

Refs: crop of V_HALL_WINDOW · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 1:1 (the crop); region [0.12, 0.25, 0.42, 0.66]; crop [0.09, 0.215, 0.45, 0.695]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.09, 0.215, 0.45, 0.695]) of the photograph V_HALL_WINDOW. Change only the area inside [0.08, 0.07, 0.92, 0.93] of this crop (full-frame region [0.12, 0.25, 0.42, 0.66]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the office's sliding service window is slid open a hand's width (about 12 cm); on the wooden ledge in front of the gap lies a ring of keys on a red string, one key on a worn brass tag; the blank paper slip still taped inside the glass; warm lamplight through the gap. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_OFF_BACK_NOKEY

Refs: crop of V_OFF_BACK · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (the crop); region [0.32, 0.30, 0.48, 0.46]; crop [0.29, 0.27, 0.51, 0.49]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.29, 0.27, 0.51, 0.49]) of the photograph V_OFF_BACK. Change only the area inside [0.14, 0.14, 0.86, 0.86] of this crop (full-frame region [0.32, 0.30, 0.48, 0.46]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: on the key board's second row, the hook that held the key on the worn brass tag is empty: only the bare bent hook and a slightly paler, cleaner rectangle on the plywood where the tag always hangs; every other key and tag unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_RIGHT_DRAWER

Refs: crop of VAR_414_RIGHT, C_TIN (tin look) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 5:4 (the crop); region [0.04, 0.44, 0.40, 0.82]; crop [0.01, 0.406, 0.43, 0.854]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.01, 0.406, 0.43, 0.854]) of the photograph VAR_414_RIGHT. Change only the area inside [0.07, 0.08, 0.93, 0.92] of this crop (full-frame region [0.04, 0.44, 0.40, 0.82]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the shallow drawer of desk 6 is pulled out about 20 cm; inside it an old rectangular biscuit tin with a faded, illegible printed lid, as in the second reference; the dust on the drawer front disturbed. Same torch light. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_414_LEFT_BASINDOWN

Refs: crop of VAR_414_LEFT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 2:3 (the crop); region [0.55, 0.10, 0.92, 0.98]; crop [0.503, 0.07, 0.968, 1.00]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.503, 0.07, 0.968, 1.00]) of the photograph VAR_414_LEFT. Change only the area inside [0.10, 0.03, 0.90, 0.98] of this crop (full-frame region [0.55, 0.10, 0.92, 0.98]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the enamel basin is no longer balanced on the edge of the top bunk; it lies upside down on the dusty floor below, its red rim and the red 6 on its side visible, a scuffed mark in the dust where it landed; the bunk edge where it stood is bare. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### C_GLASS_PALMS

Refs: C_GLASS · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: two small palms are pressed flat against the outside of the frosted glass at face height, fingers spread, seen through the frost as two dark, blurred hand shapes with sharper prints where the skin touches the glass, the frost melting in a faint halo around them; nothing is visible beyond the wrists, which fade into the dark porch; no arms, no face, no body. The chain across the glass has jumped and hangs slightly askew. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. Apart from the two blurred palms behind the frosted glass, no people, no faces, no bodies. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_HALL_1999

Refs: FEED_HALL, VAR_C_WEST_1999 (1999 dressing) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: the same security-camera view in January 1999: the white wall tiles become glossy dark-green oil paint on the lower walls with yellowed plaster above, as in the second reference; the inner doors become older wooden-framed glass doors with a chain on their handles; the hall is darker and lit by a dimmer, yellower bulb; the long cloth banner over the stair opening stays blank (a plain band); more contrast, more noise; the porch bulb outside still blooms. Empty hall, nobody in it. Keep the analog CCTV look of the reference: low resolution, smeared detail, noise, washed-out near-monochrome, no on-screen text. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_HALL_SHAPE

Refs: FEED_HALL_1999 · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: in the far corner of the glassed porch beyond the inner doors, low down, add a small dark huddled shape, indistinct like a bundle, hugging two pale cylindrical shapes (thermos flasks); no face, no limbs readable, very low detail, smeared by the low resolution. Keep the analog CCTV look of the reference: low resolution, noise, washed-out near-monochrome, no on-screen text. Apart from that indistinct dark shape, no people. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_C3_DOUBLE

Refs: FEED_C3 · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: at the second door on the left (the one with the pennant), a teenage girl stands facing the door with her back to the camera, very still, close to it: a grey fleece jacket, a red knitted scarf (the only spot of colour, a dull washed-out red), dark hair tied back; low detail, no face visible. Keep the analog CCTV look of the reference: low resolution, noise, washed-out near-monochrome, no on-screen text. That girl is seen only from behind, her face never visible; no other people. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_C3_MORNING

Refs: FEED_C3_DOUBLE · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: it is morning, 06:30: every ceiling tube is lit and grey daylight falls from open doorways; the girl in the grey fleece and red scarf still stands at the second door on the left, facing it, back to the camera; two other girls in blue-and-white school tracksuits, each carrying a plastic wash basin, walk past her mid-stride along the corridor, motion-blurred, faces unreadable. Keep the analog CCTV look of the reference: low resolution, noise, washed-out near-monochrome, no on-screen text. Only these three figures, all low detail with no readable faces. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_STAIR_PRINTS

Refs: FEED_STAIR · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: small dark wet footprints of cotton-soled shoes on the concrete steps, coming up the flight from the half-landing toward the camera, one on nearly every step, glistening patches in the low-resolution image. Keep the analog CCTV look of the reference: low resolution, noise, washed-out near-monochrome, no on-screen text. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_4F

Refs: FEED_C3, VAR_4F_WEST (dressing) · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: the same camera geometry, but this is the sealed fourth floor at night seen in the camera's infrared night mode: monochrome grey-white with a soft bloom, the infrared light falling off quickly with distance into black; all tubes dead, one hanging; aged paper seal strips across the doors (pale diagonals, blank), dust drifts, cardboard boxes, as in the second reference; the second door on the left stands wide open, and through it a glimpse of the end of an old wooden desk with its drawer pulled out and a pale rectangular tin inside the drawer; very noisy. Keep the analog CCTV look: low resolution, smeared detail, heavy noise, no on-screen text. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_LEFT_PULLED

Refs: crop of V_302_LEFT · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:5 (the crop); region [0.00, 0.04, 0.36, 0.62]; crop [0.00, 0.005, 0.39, 0.655]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.005, 0.39, 0.655]) of the photograph V_302_LEFT. Change only the area inside [0.00, 0.05, 0.92, 0.95] of this crop (full-frame region [0.00, 0.04, 0.36, 0.62]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: the left bunk's navy-blue curtain has been yanked aside along its rail and bunched at one end; inside, the bunk is in shadow: a navy quilt over a sleeping shape completely under the covers (no head, no hair, no face, no hand showing), a phone face-down on the pillow. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_BOTTLE

Refs: crop of V_302_RIGHT + VAR_302_RIGHT_NET · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 3:2 (the crop); region [0.06, 0.46, 0.32, 0.68]; crop [0.03, 0.428, 0.35, 0.712]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.03, 0.428, 0.35, 0.712]) of the photograph V_302_RIGHT with the 1999 net on bed 6 (VAR_302_RIGHT_NET). Change only the area inside [0.09, 0.11, 0.91, 0.89] of this crop (full-frame region [0.06, 0.46, 0.32, 0.68]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: under the net's hem on the bare bunk, the corner of a red rubber hot-water bottle peeks out between the gauze and the slats. Nothing else changes. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_302_RIGHT_DAWN_BOTTLE

Refs: crop of VAR_302_RIGHT_DAWN · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 5:4 (the crop); region [0.04, 0.24, 0.34, 0.56]; crop [0.01, 0.208, 0.37, 0.592]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.01, 0.208, 0.37, 0.592]) of the photograph VAR_302_RIGHT_DAWN. Change only the area inside [0.08, 0.08, 0.92, 0.92] of this crop (full-frame region [0.04, 0.24, 0.34, 0.56]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: beside the red thermos standing on the bare slats, a red rubber hot-water bottle lies flat. Nothing else changes. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### VAR_WR_TAPS_CUPGONE

Refs: crop of V_WR_TAPS + VAR_WR_TAPS_CUP6 · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 16:9 (the crop); region [0.02, 0.30, 0.45, 0.62]; crop [0.00, 0.27, 0.507, 0.65]

```text
Edit the reference photograph. It is a crop (full-frame rect [0.00, 0.27, 0.507, 0.65]) of the photograph V_WR_TAPS with the sixth cup (VAR_WR_TAPS_CUP6). Change only the area inside [0.04, 0.08, 0.89, 0.92] of this crop (full-frame region [0.02, 0.30, 0.45, 0.62]); keep everything else, and the framing, perspective, light, colour and grain of the whole crop, exactly as in the reference, so the region can be composited back into the full frame with a feathered edge and no visible seam. Change: remove the sixth cup (the white enamel cup with the red 6) entirely; where it stood the tiled ledge is wet, with a faint ring. The other five cups unchanged. Keep the real-smartphone look of the reference: high-ISO grain, slight softness, worn surfaces, documentary realism. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```

### FEED_4F_EMPTY

Refs: FEED_4F · Settings: mode imagen-nano-banana-2-1, resolution 2k, aspectRatio 4:3 (full frame)

```text
Edit the reference photograph. Keep the camera position, lens, framing, perspective, light, colour, grain and every object exactly as they are, except for the change described. The result must line up with the reference so it can replace it (or be composited back into it) without a visible seam. Change: the drawer seen through the open door is empty: the pale rectangular tin is gone, the drawer's inside dark. Nothing else changes. Keep the infrared CCTV look of the reference: low resolution, heavy noise, no on-screen text. No people, no faces, no bodies, no hands, no animals. No Latin letters, no English, no logos or brand names, and no readable writing of any kind: every sign, plate, label, card and sheet of paper is blank or illegibly blurred. Not CGI, not a 3D render, not an illustration or painting; no cinematic colour grade, no teal-and-orange, no HDR halos, no bokeh balls, no lens flare, no watermark, no border.
```
