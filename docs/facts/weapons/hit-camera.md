# The camera on a pig a round has hit

Every round that reaches a pig hands it the camera, a medic dart's heal included
(0x478977, 0x4787F2, 0x47880C). `weapons/fire/hit-camera.md`; built in
`lib/game/battle/hitCamera.ts`, with mode 3 in `lib/game/passCamera.ts` and
`three/chase.ts` (`visit`) and mode 2 in `lib/game/blastCamera.ts` (`struck`);
spec `unit/hitCamera.spec.ts`.

- `[exe]` **6, 7, 8, 11, 12, 17 and 18 cut to the pig**, mode 3, and cut again
  every frame while it lives, so the view flies with it, its plate up
  (0x47897C..0x478993, 0x4A1AAE..0x4A1C8D).
- `[exe]` **If the pig dies in the wait** the view makes one last cut and backs off
  20 a frame (0x4A1C7F, 0x4A1E5F). In a score game the respawn takes the pig
  from it, and the view stops where it stood (0x467228..0x46724A).
- `[exe]` **A corpse still lying is cut to once**, before the knock gets it up, and
  the view stands still while it flies (0x4A1E5F..0x4A1E61). With mode 3 up
  already there is no such cut: `SetMode` returns at once (0x49F753).
- `[exe]` **9, 10, 13, 14, 45 and 46 turn mode 2 onto the pig**, from where the
  camera stands (0x478995..0x4789A8, 0x4A1668..0x4A1682). With mode 2 up already
  the follow moves to the pig (0x49EC45, 0x49EC4B).
- `[exe]` **Of several pigs hit by one press the last has the camera** (0x49EC45,
  0x49EC7E), and a round that hit a pig never raises mode 2 on a marker.
- `[exe]` **The view stands until the turn hands on** (0x497798, 0x497812). A
  crate made in the wait: [../camera.md](../camera.md) § A crate switched on in
  the wait.
- `[exe]` A hidden pig's decoy hit, and a 15 ROCKET's touch, are no such hit and
  hand nothing on.
- `[exe]` A round of the SUPER GRENADE's burst (27) cuts like a pistol's: it is of
  the pistol's kind (0x432FEA, 0x47897C).
- `[gap]` In a score game a pig that dies while mode 2 follows it: the respawn
  empties the follow too (0x467228), not built.
