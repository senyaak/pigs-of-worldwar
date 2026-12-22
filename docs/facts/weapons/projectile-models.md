# What a thrown grenade, roller, gas grenade, fired rocket, airburst, shell or laid TNT is drawn as

- `[exe]` **A grenade in the air is `WE_GRE2`, not the `WE_GREN` that was in
  the hand.** A projectile's id indexes the object name table at 0x4D9680, and
  the ids of 19 GRENADE, 20 CLUSTER, 21 HIGH EXPLOSIVE and 27 SUPER GRENADE —
  412, 413, 417 and 420 — all point at the one string `WE_GRE2` at 0x4D9F64
  (`objects/name-table.md`, ids off the skill records at 0x4D7900). All four
  hold `WE_GREN` in the hand. `PROJECTILE_MODEL` in `src/lib/game/ammo.ts`;
  `three/grenades.ts` draws it.
- `[measured]` **It comes off the MAP.** `WE_GRE2` is in every one of the 61
  `Maps/*.MAD` and not in `Chars/WEAPONS.MAD`, so it is in `SPAWNED_MODELS`
  and the map loader takes it with the scenery; the proving ground takes it
  from its spawned-model archive. No shipped map lacks it, so nothing falls
  back. On an archive without it the lob is drawn as nothing at all, the same
  as a model still loading — never as the hand's copy (`.claude/rules/code.md`,
  no stand-in kept as a fallback). Measured by `e2e/002/grenade-model.spec.ts`.
- `[measured]` **It is centred on its own origin**: 30 vertices, y −56..56 in
  `CAMP.MAD`, where the hand's `WE_GREN` hangs off it (y 20..116) to sit on a
  bone.
- `[exe]` **A lob is drawn on its body's centre, at half size.** The draw puts
  the model's origin at the body's position with nothing added
  (`weapons/fire/grenade-centre.md` § The draw, 0x45E20E..0x45E21C), scaled
  0x800 of 0x1000 on every axis (0x47B208..0x47B212). A grenade's centre is 63
  to 70 over flat ground, so one lying there hangs over it, its underside 35
  up unturned and never under 19 whatever its turn: it does not touch the
  ground, and that is the original's. A contact round's centre is its place.
  A lob's trail is laid on the same point (0x4324AC), and a fire-rain droplet's flame, 127
  up. `lobDrawnAt` in `three/lobSeat.ts`; `unit/lobDrawn.spec.ts`, and
  `e2e/002/grenade-model.spec.ts` on the canvas.
- `[gap]` **A PLANTED charge is stood on the ground by its model's lowest
  corner**, not by its body's centre: its centre here is half the exe's height
  over its underside, by the unit
  [#811](https://github.com/senyaak/pigs-of-worldwar/issues/811) settles, and
  on it the model would be sunk.
- `[exe]` **The roller flies as `WE_ROLL` and the gas grenades as
  `WE_SMOK2`.** In the same table 22 ROLLER's id 419 is `WE_ROLL`, and the gas
  grenades' ids — 414 for 24, 415 for 25, 416 for 23 and 26 — are all
  `WE_SMOK2` (`objects/name-table.md`). The hand holds `WE_ROLL` for 22 and
  `WE_SMOKE` for 23..26. `PROJECTILE_MODEL` in `src/lib/game/ammo.ts`.
- `[exe]` **Every one of them is the MAP's copy.** The model builder 0x45E3A0
  finds a projectile's model through the map's own table (0x45E3D3 →
  0x4A6D00) and builds nothing when the map lacks it (0x45E44E;
  `weapons/laid-mine-draw.md`). So `three/grenades.ts` takes a model the name
  table gives from the map's archive only, even when `Chars/WEAPONS.MAD` holds
  one of the same name; only a skill with no model read yet still flies as
  what was in the hand.
- `[exe]` **A projectile is drawn from the frame it appears.** The model
  builder 0x45E3A0 stores a projectile's model at `[obj+0x58]` (0x45E412),
  and the frame's draw 0x45E110 shows that model with no other test, so a
  laid charge has its model from the frame it appears
  (`weapons/laid-mine-draw.md`). The map's models come with the map
  (`SPAWNED_MODELS`); the hand's models a lob still flies as — 38 SUPER TNT's
  `WE_BANG` among them — are asked for when `three/grenades.ts` makes its art
  (`HELD_LOB_MODELS`), not on a lob's first draw, which drew nothing until the
  load came back (#481). `e2e/002/mines.spec.ts` checks a laid TNT is drawn on
  the frame it goes down.
- `[exe]` **Each projectile keeps the model made for it.** The builder keeps
  the model on the projectile it built it for (0x45E412) and the draw takes
  it from there (0x45E125; `weapons/laid-mine-draw.md`), so a projectile is
  drawn with its own whatever else is born or goes in the same frame. When the
  MORTAR's shell bursts, the shell goes and its three sub-shells are born in
  one step; each is `WESUBB` from its first frame, none the shell's `WE_BAZZ`.
  The remake keeps a mesh per lob, by its id and skill (`three/lobMeshes.ts`);
  it used to keep one per position in the engine's list, which handed the
  first sub-shell the shell's mesh (#509). `unit/lobMeshes.spec.ts`.
- `[measured]` **`WE_SMOK2` is in every one of the 61 `Maps/*.MAD` and not in
  `Chars/WEAPONS.MAD`; `WE_ROLL` is in all 61 AND in `Chars/WEAPONS.MAD`, as
  a different mesh.** The map's `WE_ROLL` is centred across x and z (x −83..83,
  y −161..113, z −96..96 in `CAMP.MAD`); the weapon archive's hangs off the −x
  side (x −157..−27) to sit on a bone, which is what a thrown roller and a
  launched grenade (30, also `WE_ROLL`) flew as before. Both names are in
  `SPAWNED_MODELS`. Measured by `e2e/002/grenade-model.spec.ts`, which also
  finds the map's copy on the canvas for 22 and 24.
- `[measured]` **The medicine ball is the same case.** 33's `WE_BALL` is in
  all 61 `Maps/*.MAD` and in `Chars/WEAPONS.MAD`, as a different mesh: the
  map's is centred (x −65..65, y −72..65, z −62..62 in `CAMP.MAD`), the weapon
  archive's sits above its origin (x −65..65, y 16..154, z −109..15), the
  hand's. So taking the map's copy moved a thrown ball as well. Measured by
  `e2e/002/grenade-model.spec.ts`.
- `[exe]` **The 15 ROCKET's round, the 16 GUIDED MISSILE and the 34 HOMING
  MISSILE fly as `WE_ROCKT`.** Their object ids are 434, 422 and 423
  (`weapons/missiles.md`, the rows table), and all three rows of the name
  table at 0x4D9680 are `WE_ROCKT` (`objects/name-table.md`). The hand holds
  the launcher, `rocklau`, for all three. `PROJECTILE_MODEL` in `src/lib/game/ammo.ts`; `three/rocketArt.ts`
  draws it, and `three/shots.ts` draws no sphere for a round that has one.
- `[measured]` **`WE_ROCKT` is in every one of the 61 `Maps/*.MAD`, the same
  bytes in each, and not in `Chars/WEAPONS.MAD`**, so it is in
  `SPAWNED_MODELS` and no shipped map draws the rocket as nothing. Measured by
  `e2e/002/rocket-model.spec.ts`.
- `[measured]` **Its nose is model −Y**, the axis `WE_BAZZ`'s nose is on:
  23 vertices, long axis y −370..372 (x −141..143, z −101..159 in
  `CAMP.MAD`). The −Y end is one vertex on the axis, 244 ahead of the hexagon
  at y −126 it closes; the +Y end is a flat hexagon with its centre at y 312,
  and past it three vertices at y 369..372 stand 160 off the axis, the fins.
  The model is centred along its length. Measured by
  `e2e/002/rocket-model.spec.ts`.
- `[exe]` **The 31 AIRBURST and the 32 SUPER AIRBURST fly as `WE_SUPAB`.**
  Their ids are 388 and 389 (the records at 0x4D7CB0 and 0x4D7D00,
  `weapons/cluster.md`), and both rows of the name table at 0x4D9680 are
  `WE_SUPAB` (`objects/name-table.md`); the super's two children are row 388.
  The hand holds model 19, `airbrst`, for both. `PROJECTILE_MODEL` in
  `src/lib/game/ammo.ts`; `unit/projectileModels.spec.ts`.
- `[measured]` **`WE_SUPAB` is in every one of the 61 `Maps/*.MAD` and not in
  `Chars/WEAPONS.MAD`**, so it is in `SPAWNED_MODELS` (`grep -l
  WE_SUPAB.VTX` over `Maps/*.MAD` and `grep -c` over `Chars/WEAPONS.MAD`,
  2026-12-11, #246).
- `[exe]` **The BIG_GUN's six shells, 39..44, fly as `WE_REMO`.** Their ids
  are 394, 395, 392, 393, 397 and 396 (record +0x10 at 0x4D7310 + 80·skill,
  `weapons/artillery.md`), kinds 6, 7, 4, 5, 9 and 8, and rows 392..397 of
  the name table at 0x4D9680 all point at the one string `WE_REMO`
  (`objects/name-table.md`). No pig holds them — the gun does
  ([../buildings.md](../buildings.md) § A big gun's shells) — so before
  #654 a fired shell was seen as its trail only, and 41, which lays none, as
  its clouds. Every shell's row has +0x26 = 1 (`weapons/artillery.md`), so
  each flies nose first, as a rocket does (below). `PROJECTILE_MODEL` in
  `src/lib/game/ammo.ts`; `unit/projectileModels.spec.ts`;
  `e2e/002/shell-model.spec.ts` finds a fired 39 on the canvas, nose along
  its flight.
- `[measured]` **`WE_REMO` is in every one of the 61 `Maps/*.MAD` and not in
  `Chars/WEAPONS.MAD`**, so it is in `SPAWNED_MODELS`. Its long axis is model
  y, from −445 — one vertex on the axis, the nose — to 165, a hexagonal body
  whose corners stand 88..143 off the axis (x −125..125, z −143..143 in
  `CAMP.MAD`). Measured by `e2e/002/shell-model.spec.ts`.
- `[exe]` **The tank's 47 TANK AIRBURST flies as `WE_SUPAB`, and 48 TANK
  BAZOOKA and 49 TANK MORTAR as `WE_BAZZ`.** Their ids are 436, 437 and 439
  (kinds 48, 49 and 51; record +0x10 at 0x4D81C0, 0x4D8210 and 0x4D8260,
  `weapons/emplaced.md`, the rows table), and those rows of the name table
  are `WE_SUPAB`, `WE_BAZZ` and `WE_BAZZ` (`objects/name-table.md`). A
  vehicle holds them ([../vehicles/magazine-and-eject.md](../vehicles/magazine-and-eject.md)),
  no hand, so before #654 they flew undrawn. Both names were already in
  `SPAWNED_MODELS`, for the airbursts and the bazooka. `PROJECTILE_MODEL`;
  `unit/projectileModels.spec.ts`.
- `[exe]` **A rocket flies nose first.** The draw places a projectile's
  model at its body's position and by its body's 3×3 (0x45E1FA..0x45E246),
  and a row whose +0x26 is 1 has that 3×3 turned, every frame it moves, to
  `Ry(yaw) · Rz(tilt)` of that frame's movement (0x4361F2..0x436297). With
  the model built Y-flipped (0x45E3F5), its file −y end, the nose, points
  along the movement, and the fins stand as that turn stands them: tilted
  over from upright, then swung round to the heading
  (`weapons/fire/projectile-pose.md`). +0x26 — row +0x26 of the table at
  0x4C2030, 40 bytes a kind, read at 0x4361F2 and compared with 1 at
  0x436201 — was measured over all 55 rows (`projectile-pose.py`, #624): 0
  on kinds 24..33, 37..41, 52 and 53, the grenades, the mines and the
  charges, and 1 on every other kind of 0..54 — the bullets and darts, the
  rockets and missiles, the bazooka's and mortar's rounds, the airbursts and
  their sub-shells, the airship's bomb, the FIRE BOMB and its droplets, the
  BIG_GUN's six shells, the tank's rounds and the jetpack's pack.
  `lib/game/flightFacing.ts` works out the two angles,
  `three/noseAlong.ts` turns the mesh; every such lob goes through it too, by
  its row's kind (`lib/game/projectilePose.ts`, `TURNS_TO_FLIGHT`).
  `e2e/002/rocket-model.spec.ts` finds the rocket on the canvas with its nose
  and its fins so, for 15 and for 16 after a turn;
  `e2e/002/projectile-pose.spec.ts` finds the mortar's shell so.
- `[exe]` **A grenade, mine or charge flies in the pose it was born in.** The
  constructor turns every projectile's 3×3 to `Rx(pitch) · Ry(yaw)` of the aim
  it was handed, each kept to one turn (0x432371, 0x43234D, 0x432369), and
  nothing else writes a flying shot's 3×3 (`weapons/fire/projectile-pose.md`
  § At birth, § Nothing else writes). So a grenade's model is tilted by its
  throw's pitch about the side axis and swung round by its yaw, and it keeps
  that pose to the ground; its nose, model −y, points at `(0, cos p, sin p)`
  in the exe's y-up world whatever the yaw. A row whose +0x26 is 0 — every
  grenade, mine and charge (`weapons/mines.md`) — is never turned after that.
  The lob carries its aim (`Lobbed.aim`), the snapshot the pose
  (`LobShot.pose`), and `three/lobPose.ts` turns the mesh;
  `unit/projectilePose.spec.ts` and `e2e/002/projectile-pose.spec.ts` check
  it. A contact's spin is the physics' (#392),
  and a laid charge that has come down wears no turn at all
  ([laid-charge.md](laid-charge.md)).
- `[exe]` **A laid TNT is `WE_TNT2`, not the `WE_TNT` that was in the hand.**
  Skill 37's id is 441 (record +0x10 at 0x4D7EA0, 0x1B9,
  `weapons/mines/tnt-super-tnt.md`), and row 441 of the name table at
  0x4D9680 is `WE_TNT2` (`objects/name-table.md`); the hand holds model 15,
  `WE_TNT` (`weapons/notes.md`). The draw turns it by its body's 3×3 alone
  (0x45E1FA..0x45E246, above), so it is drawn as it lies: the layer's yaw
  while it drops, none once it has come down. It is no longer stood on its
  end — that was a `[play]` ruling for the hand's copy, lying along its x.
  `PROJECTILE_MODEL` in `src/lib/game/ammo.ts`; `three/lobSeat.ts` seats it;
  `unit/projectileModels.spec.ts`, `unit/lobSeat.spec.ts`, and
  `e2e/002/mines.spec.ts` reads the drawn mesh.
- `[measured]` **`WE_TNT2` is in every one of the 61 `Maps/*.MAD` and not in
  `Chars/WEAPONS.MAD`**, so it is in `SPAWNED_MODELS`. It is 29 vertices,
  x −42..40, y −154..143, z −50..50 in `CAMP.MAD`: its long axis is model y,
  so drawn unturned it stands upright. The remake seats its lowest corner,
  model y 143, on the ground (`three/lobSeat.ts`), the lift every planted
  charge gets; the exe places a model at its body's centre, which for TNT is
  64 of the exe's height over the ground (laid-charge.md), and how the two
  compare on the screen is unchecked. Measured by `e2e/002/mines.spec.ts`.
