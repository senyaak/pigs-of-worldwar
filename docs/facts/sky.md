# The sky

- **The SKY is a MODEL, and the `Skys/` folder is not it.** `Chars/SKYDOME.MAD`
  carries two hemispheres — `skydome` over the horizon, `skydomeu` under it,
  544 triangles each in four quadrants — and one of eleven `Chars/<mood>.MAD`
  archives skins them with four 250×250 TIMs. The loader is 0x4866B0; it puts
  both at the origin and scales them 256× across and 128× up, so a dome
  authored round is drawn SQUASHED to half height. Which mood a map wears is
  the first dword of its 60-byte record in the mission table at 0x4D5210,
  paired to the map names at 0x4D1990 — `lib/game/sky.ts` carries the whole
  table, `three/sky.ts` draws it. The exe's `afSetSky` and `afAddSkyToSortList`
  are resolved and never called. `sky/notes.md`. `[exe]`

- **The mood's FOG is linear and starts 8 × its near number from the eye.**
  The mood switch (jump table 0x485ED4) hands `afSetFog` (`_d3d.dll`
  0x100096F0) a near and a far, 238..4524 and so on, which go to D3D
  unchanged as a linear table fog. Every vertex the library projects carries
  `rhw = 8 / D`, D its depth in world units, so read by eye distance a fog
  number is 1/8 of a world unit: `FOG_SCALE = 8` in `lib/game/sky.ts`.
  Nothing within 1904 world units of the camera is fogged (3400 in ominous);
  the fog is full at 36192 (cold), 28568 (desert), 21992 (night, space),
  17000 (ominous) and 32384 (sunny, sunrise, sunset, toy), so only ominous
  swallows the far side of a 16384-wide map. `sky/fog-distance.md`. `[exe]`
- **The sky dome is never fogged, and the background is the fog colour.**
  `afDrawObj` turns the fog off for the dome's two halves (0x1000D4D4,
  0x1000D7AD), and behind everything the library lays a quad in the fog
  colour (0x1000B6E0), so any part of the screen nothing covers is a flat
  field of it: `three/fog.ts` makes it the scene's background.
  `sky/fog-distance.md` § What the fog does not touch. `[exe]`
- **The moods' two colour triples paint nothing.** They go only to
  `afSetWeatherValues`, which brightens and stores them, and nothing reads
  them: there is no sky gradient. `sky/weather-values.md`. `[exe]`
- **The targeting view dims the sky to black and lifts the fog over 16
  frames.** Entering camera mode 9 raises the sky fade and every other mode
  but 7 lowers it; the pause's flight, mode 7, changes none of it (0x44E9F0,
  its callers 0x49FCD7 and 0x49FD9B; mode 7 makes no call,
  0x49FAF9..0x49FC1D). The fade steps a level 16 a drawn frame from 255 to 0
  and back, and a drawn frame is a battle step: the driver draws once a pass,
  only on a pass that ran a step (`scale/frame-rate.md`, 0x47FC49). The level
  moves the fog's start and end `(255 − level)·30` further out — at 0 that is
  61200 world units, no fog — and dims the dome's art and the fog-coloured
  background to times level/255 on the screen (the dome's grey
  0x1000841D..0x1000843C, the background's black 0x1000B809..0x1000B841).
  `lib/game/skyFade.ts` is the step; `three/skyFade.ts` counts whole steps
  out of the frames' time, driven by the engine's targeting view
  (`state.now.target`); `three/fog.ts`'s `fade` lays the fog and the
  background, `three/sky.ts`'s `fade` the dome. The same mode draws the whole
  field — the ground of cells 2..62 each way and every object, unculled
  (`afSetMapFlag`); the remake draws the whole ground mesh and every object in
  every view, so nothing changes for it there. Not read: whether rows and
  columns 0, 1 and 63 are drawn in mode 9, and what the usual pass leaves out
  that this one draws (`library/sky-fade.md` § What is still open; the read
  is senyaak/pigs-disasm#953). `library/sky-fade.md`. `[exe]`
- `[gap]` **Which depth D3D7's table fog reads with the library's
  projection** (`_34` = 0.3827): read as the vertex's z there would be no fog
  at all. The exe's numbers make sense only as the eye distance, which is
  what is built. It is D3D's rule, not the exe's: settling it takes the
  DirectX 7 runtime's handling of that matrix, or a picture of a battle in
  the shipped game. `sky/fog-distance.md` § What is still open.
- `[CHECK — remake]` **The sky dome is SMALL and rides the eye.** The original
  scales it to about four million units across and leaves it at the origin,
  which no depth buffer can draw — the battle's far plane is 100 000 and
  anything past it is clipped. `three/sky.ts` draws the same dome at a radius
  of 40 000, centred on the camera every frame, with depth testing off and the
  first place in the draw order. That is the same picture in the limit and the
  ordinary skybox trick, but the radius is the remake's own number.
- **SNOW falls on the ten cold maps and RAIN on the five ominous ones**, and
  nothing on the rest. The record that picks the dome loads `snow.mtd` for
  cold and `rain.mtd` for every other mood (0x4853A9), and the per-picture
  dispatcher 0x44F9B0, called from the frame draw (0x44E577), draws snow for
  mood 0 and rain for mood 5 only; the call at 0x4854EB lands on a `ret 8`
  stub. `three/weather.ts` draws it, `three/weatherField.ts` moves it.
  `sky/snow-rain.md`. `[exe]`
  - **The field**: 128 flakes laid at random over the battle's picture, in
    its pixels (640×480, or the larger size the launcher picked), in eight
    layers, each a 32-pixel-wide quad ADDED to the screen (SRCBLEND and
    DESTBLEND ONE, dll 0x1000EB32): it only ever lightens.
  - **The fall** is `cos(pitch) × 32` (0x44FE2F) times the flake's class
    `m`, over 16 for snow and 4 for rain: with a level camera snow falls 9,
    7, 5 or 3 pixels a picture and rain 40, 32, 24 or 16; 45° down about a
    third slower; straight down nothing. Snow adds a pixel a picture
    regardless (0x44FF3B); rain does not. Only four speeds, whatever the layer.
  - **The size**: 32 pixels wide and `2 × trunc(fall / 2)` tall, at most 32
    (0x44FF62): square with a level camera, flattened as it tips down, gone
    straight down. At 1024×768 a flake is a smaller part of the picture.
  - **The drift** is `sin(yaw) × 16` (0x44FE13), 15 at a quarter turn: a
    steady wind toward the world's +x, none looking along x, most across it.
  - **The turn drag**: a flake moves by the camera's turn since the last
    picture over `8 − layer` (0x44FEDD), so the far layer swings with the
    whole turn and the near an eighth. The turn is not wrapped: passing the
    yaw's or the pitch's zero throws the far layers off the screen for six or
    seven pictures (the defect, [exe-fixes.md](exe-fixes.md)).
  - **The depth**: layer `phase` is depth-tested at `(phase + 1) × 1389`
    world units (0x4500FA): the brightest layer is hidden behind anything
    within about 1400 of the camera, the faintest within 11,111. Fog never
    reaches it. It **writes** that depth where the alpha test passes it: the
    states are set once for all that is drawn (dll 0x1000638C, 0x10006540) and
    the flake's draw arm sets none of them (0x1000EB16..0x1000EBF2). So it
    hides a mark behind it ([weapons/projectile-mark.md](weapons/projectile-mark.md))
    and a flake of a farther layer drawn after it, which would add to it
    otherwise. All 128 are in bucket 8 of the sort list (0x10009050), the last
    filed drawn first (0x100090DE, 0x100090FD); the squares of effects under 872
    from the eye come after them and add to them ([effects.md](effects.md)).
    `three/addedOrder.ts`.
  - **The brightness**: the quad's texture times a grey, snow `(8 − phase) ×
    8` (0x45010A), rain `128 − 10 × phase` (0x44FD30). The rain's art is
    darker than the snow's, grey 8..132 against 115..206
    (`sky/weather-art.py`): snow's near layer adds about a fifth of white and
    its far almost nothing, rain's near about a quarter at a streak's
    brightest texel and its far an eighth.
