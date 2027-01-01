# The scope's zoom

- `[exe]` **Down the sights of the SNIPER RIFLE the view creeps in 32/4096 of
  full zoom a frame, and with nothing solid in the sight line it stops at ×4
  after 128 frames.** The rifle's arm of the aim view's handler calls
  `AddZoom` 0x44F790 with 0x20 each frame for 11 or 64 in hand
  (0x495E59..0x495E75); `AddZoom` holds the zoom to the camera's answer,
  0x4A0550, and −1 is 0x1000 (0x44F79E). `weapons/fire/scope-zoom-limit.md`
  § The cap, `weapons/fire/sniper-magnification.md`. Code: `updateZoom` in
  `lib/game/zoom.ts`; spec `unit/scopeZoom.spec.ts`. 64 BINOCULARS shares the
  arm and is reached by no player ([reachable.md](reachable.md)).
- `[exe]` **A body in the sight line within 8192 stops the zoom at its
  distance, read as 4096ths of full zoom: 1024 away ×1.73, 2048 ×2.47, 4096
  ×4, and farther MORE than ×4, up to ×7 at 8192.** 0x4A0550 casts a ray of
  8192 from the camera along its pitch and yaw and answers the whole-number
  distance to the first body it meets (0x4A06B0..0x4A0851, 0x44E850); the
  zoom is held to it, down as well as up, so swinging onto a nearer body
  pulls the view out at once and swinging off it lets the creep resume
  (0x44F7AC..0x44F7C1). The bodies are every one on the map's object grid
  with a box or a sphere that is not a blast's phantom, out of the physics
  or not — buildings, vehicles, props, crates, pigs, the flowers and grass,
  the balls in the air or lying about; a null point never (0x4082C0,
  0x408342..0x408387). A box stops it where the ray goes in from outside, a
  sphere by its own slot, blind spot and all (0x408FC0). Code:
  `lib/game/scopeRay.ts`, the bodies in `lib/game/engine.ts` (`scopeWorld`),
  the ray cast from `lib/game/battle/hands.ts`; spec `unit/scopeRay.spec.ts`.
- `[exe]` **What a zoom magnifies is the library's: `(15 + trunc(45z/4096))/15`,
  glided a third of the gap a frame.** `afSetZoom` sets the target focal
  (`Data/_d3d.dll` 0x1000FB60), Begin2D's tail eases the live focal toward
  it, a third of the gap truncated or one when that is nothing (dll
  0x10006696..0x10006703), and the focal length is `base × live/15`; leaving
  the rifle cam puts both back to 15 at once (`afResetZoom`, dll 0x1000FB90).
  `library/notes.md` § `afSetZoom`, `library/sights-switches.md`,
  `library/projection.md`. Code: `targetFocal` and the glide in
  `lib/game/zoom.ts`, the field of view in `three/fieldOfView.ts`
  (`magnifiedFieldOfView`), set in `three/battle/show.ts`; spec
  `unit/scopeZoom.spec.ts`.
- `[exe]` **The ray starts at the rifle camera.** 0x4A0550 reads the camera
  body's position, made whole (0x4A0723..0x4A0751): the hand bone's mount
  (44, 32, 0), beside the hand, its height lagging a third a frame and held no
  lower than the ground under it inside ±15000 (`weapons/fire/rifle-cam.md`,
  0x4A2E72..0x4A2EC0, 0x4A316D..0x4A31B0). A breath lifts it by 1.5 and moves it
  no other way.
  Code: `lib/game/scopeEye.ts`, which the drawn camera reads too
  (three/chase.ts); specs `unit/scopeEye.spec.ts`,
  `e2e/000/rifle-eye.spec.ts`, `e2e/002/sights-at-wall.spec.ts`; the pitch is
  the aim and the yaw the pig's heading, the two the scope view is drawn along.
- `[gap]` **The eye stands 13 too high, and a breath moves it sideways too.** The
  exe's is 206 over the feet held level, 214 at 45° up and 178 at 45° down
  (`library/finer-ground.md` § Where the two cams stand); ours is 219, 227 and
  191, as every pig's body stands too high (#1553). A breath moves ours 3 forward
  and 5 to the side besides: the arms are turned by the standing clip's hip on top
  of the aim clip's (`poseTurns` in `lib/game/clipPose.ts`), where the exe takes
  the aim clip's alone (`anim/bone-point.md`, dll 0x10011ABA). Open in #1874.
- `[exe]` **The ground alone never limits it**: sights on a hillside 500 away
  still go to ×4. A hill hiding a body stops the zoom at the hill, at the
  first 512 line where the walk finds the sight line in it (0x408122,
  0x408257; the walk's fourth argument 0, 0x40BCCB → 0x40BF96,
  `movement/heightfield-segment.md`). Code: `groundEdge` in
  `lib/game/groundSegment.ts`; specs `unit/scopeRay.spec.ts`,
  `unit/groundSegment.spec.ts`. A defect of the exe, listed in
  [../exe-fixes.md](../exe-fixes.md).
- `[exe]` **Near the map's four axes, on the side where the sight drifts
  toward +x or +z, bodies beyond about 2000..4000 do not limit it: ×4.** The
  object walk takes each cell's lower edge as the next to cross and ends
  when the ray enters the end's cell (0x407CFA, 0x407F62, 0x407F8C,
  0x407FAA..0x407FC4): 88, 80 and 86 of 512 level headings end short from the
  script's three starts. Code: `gridWalk` in `lib/game/scopeRay.ts`; spec
  `unit/scopeRay.spec.ts`. A defect of the exe, listed in
  [../exe-fixes.md](../exe-fixes.md).
- `[exe]` **In a network game it always goes to ×4**: 0x4A0550 casts no ray
  with `[0x51ABC8]` set (0x4A0550..0x4A055F). Spec `unit/scopeRay.spec.ts`.
- `[exe]` **Past ×4 the sights turn no slower than at ×4.** The zoomed view's
  turn and aim steps `((0x1000 − zoom) × speed) >> 12` each take their floor
  first, and past 0x1000 the product is negative (0x495BA0, 0x495C56,
  0x495D2D, 0x495DFA, signed). Not holding the zoom to 0x1000 is a defect of
  the exe, listed in [../exe-fixes.md](../exe-fixes.md). Code: `zoomedStep`
  in `lib/game/zoom.ts`; spec `unit/scopeZoom.spec.ts`.
- `[gap]` **The flyers do not stop the ray.** The exe's two airships carry a
  box on the grid, but the remake's collision world has no box for either:
  the ambient airship's is [#671](https://github.com/senyaak/pigs-of-worldwar/issues/671),
  and once it is in the collision world the ray meets it; the strike's
  airship is [#1386](https://github.com/senyaak/pigs-of-worldwar/issues/1386).
