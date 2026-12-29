# The camera as a ridden shot ends

Every shot below but the bursts has the camera from the moment it leaves. What it
does when the shot is over, read in `weapons/blast-marker-by-kind.md`; built in
`lib/game/shotCamera.ts` and drawn by `three/battle/shotWatch.ts`; spec
`unit/shotCamera.spec.ts`. Skills by their numbers.

- `[exe]` **Mode 2 at the burst** (0x435814..0x435886): 15, 16, 19, 21, 22, 24,
  26, 27, 29, 30, 33, 34, 39, 41, 43, 44, 48. It comes up where the camera
  stands and on nobody, so with no pig thrown the view does not move
  ([../camera.md](../camera.md) § The blast view). A SUPER GRENADE's rounds (27)
  do not take the camera.
- `[exe]` **On with one piece, ridden, and mode 2 where that piece ends**: 20,
  28, 31, 32, and 32's piece hands it on once more (0x432BA8, 0x433C45,
  0x433709, 0x433907). The same goes for a tank's 47 and 49 (0x4352B6), whose
  pieces are not built (senyaak/pigs-of-worldwar#888): here mode 2 comes at
  their burst.
- `[exe]` **42 FIRE RAIN**: the upright droplet, in mode 1, from where the camera
  stood at the burst (0x4347FD..0x43480C); mode 2 where that droplet ends.
- `[exe]` **40 MINE SHELL**: the upright mine, in mode 1 (0x434BEF, 0x434BFE), on
  while it lies. Planted, it lets the camera go, and the view stands
  (0x4A7ED0..0x4A7EF3). A mine the ground refuses takes the camera, in mode 0x0A
  (0x4375B8, 0x4375C7), the last refused of several; where it goes off, mode 2.
- `[exe]` **25 MADNESS**: mode 2 at the pop, on the last pig caught, and at once
  as it goes under with one caught ([gas.md](gas.md)).
- `[exe]` **A ridden round — 6, 7, 11, 12, 13, 17, 18 — that hits no pig and ends
  on land** raises nothing: the camera keeps mode 1 with nobody to look at and
  stands (0x434E0F, 0x434E14, 0x4A125E). One that hits a pig:
  [hit-camera.md](hit-camera.md).
- `[exe]` **The water takes any of them**: the camera stays on it as it sinks,
  and mode 2 comes 25 frames after the splash (0x4328C9, 0x435814..0x435886).
- `[exe]` **8, 9, 10, 14, 45 and 46 leave the camera behind the pig for the whole
  burst**: no round takes it. As the count ends (0x479E41) 8, 9, 10 and 45 turn it
  to the last round, in mode 1, if no round of the burst has ended since that one
  was loosed and no pig hit has the camera (0x479E49..0x479E91); it then ends as a
  ridden round does. 14 and 46 never do (0x479E4F..0x479E57), and nor does a burst
  a wound cuts short. `weapons/fire/sights-after-shot.md`; spec
  `unit/keyHeldThroughShot.spec.ts`.
- `[exe]` **A mine or charge laid by hand** is not ridden: its end moves the camera
  nowhere (`weapons/fire/shot-camera-modes.md`).
- `[gap]` A hand-laid mine the turn's end refuses does not take the camera, where
  the exe's refusal (0x4375B8) does not ask who laid it.
