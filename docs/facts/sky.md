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
- `[exe]` **THE TARGETING VIEW DIMS THE SKY TO BLACK AND LIFTS THE HAZE.**
  Entering camera mode 9 the sky dome and the background past it dim to black
  over 16 drawn frames and both fog distances stand 7650 of `afSetFog`'s units
  further out — on a sunny map fog from 238..4048 becomes 7888..11698, that is
  `FOG_SCALE` world units each; leaving it, sky and haze come back over 16
  frames; the pause's flight, mode 7, changes none of it
  (`library/sky-fade.md`: 0x44E9F0 and its callers 0x49FCD7, 0x49FD9B; the
  dll's flush 0x10003380..0x10003463, the dome's grey 0x1000841D..0x1000843C,
  the background's black 0x1000B809..0x1000B841). A drawn frame is a battle
  step: the driver draws once a pass, only on a pass that ran a step
  (`scale/frame-rate.md`, 0x47FC49). The level moves 16 a step between 0 and
  255; the dome's art and the background are times level/255 on the screen;
  the fog is pushed `(255 − level) × 30`. Code: `three/skyFade.ts`, laid on
  by `three/sky.ts` (`follow`), driven by the engine's targeting view
  (`state.now.target`); specs `unit/skyFade.spec.ts`,
  `e2e/002/target-sky.spec.ts`. The same mode draws the whole field — the
  ground of cells 2..62 each way and every object, unculled
  (`afSetMapFlag`, `library/sky-fade.md` § afSetMapFlag); the remake draws the
  whole ground mesh and every object in every view, so nothing changes for it
  there. Not read: whether rows and columns 0, 1 and 63 are drawn in mode 9,
  and what the usual pass leaves out that this one draws (`sky-fade.md` § What
  is still open; the read is senyaak/pigs-disasm#953). The background the remake dims is its own flat clear
  colour; the exe's is the fog colour (senyaak/pigs-of-worldwar#721).
- `[gap]` **The mood's SNOW and RAIN are decoded and not built.** The same
  record that picks the dome loads `snow.mtd` for the ten cold maps and
  `rain.mtd` for everything else, and starts one only for cold and ominous
  (0x4854CE). `sky/notes.md`.
