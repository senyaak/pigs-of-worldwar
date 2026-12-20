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
- `[gap]` **The mood's SNOW and RAIN are decoded and not built.** The same
  record that picks the dome loads `snow.mtd` for the ten cold maps and
  `rain.mtd` for everything else, and starts one only for cold and ominous
  (0x4854CE). `sky/notes.md`.
