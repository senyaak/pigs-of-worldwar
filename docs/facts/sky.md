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
    reaches it.
  - **The brightness**: the quad's texture times a grey, snow `(8 − phase) ×
    8` (0x45010A), rain `128 − 10 × phase` (0x44FD30): snow's near layer adds
    about a fifth of white and its far almost nothing, rain's near about two
    fifths and its far a fifth.
