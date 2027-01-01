# How the ROLLER GRENADE rolls: no gravity on the ground, and nine frames after

The 22 ROLLER (kind 31) is a lob like the others
([lob-bounce.md](lob-bounce.md)) but for two things: a material of 4/4096 on
both halves, and a gravity of its own. All of it is `[exe]`,
`weapons/fire/roller-dry-ground.md`; the specs are in
`unit/rollerSkim.spec.ts`.

- `[exe]` **A landing takes its gravity off, and the tenth update after gives
  it back.** The landing code runs on every frame the ground is within 64 of
  its centre, whether or not it is coming down (0x4076E9, 0x437F6C..0x437F73),
  so a rolling one never has gravity; after the last touch nine steps go by
  without it (0x43632E..0x43633F). `landingDropsGravity` and
  `countGravityFrame` in `src/lib/game/rollerGravity.ts`, called from `land` and
  `fly` in `src/lib/game/lobs.ts`. After a skim off water it is the same rule
  ([../water.md](../water.md)).
- `[exe]` **It rolls straight on at the speed it landed with, until its fuse**,
  on frame 156 to 163 from the throw: at 100 a frame, about 15000 units
  (§ On the flat, § The fuse and the sound).
- `[exe]` **A slope does not change its speed.** Down one it keeps what it has;
  up one it climbs at cos θ of it (50 becomes 49.17 on 10.4°, 46.99 on 20.0°) and
  never rolls back. At rest on a slope it creeps down at 10·sin θ, 1.8 a frame on
  10.4°, and gathers no speed (§ At rest on a slope, § Up a slope).
- `[exe]` **Off every edge it flies straight for nine frames**: level off a crest
  or a ledge, along the ramp's line off a ramp. Then it falls at 10 a frame
  squared (§ Over a crest, § Off a ledge, § Off the top of a ramp).
- `[exe]` **It does not bounce.** A landing cancels the speed into the ground and
  keeps the rest, so a downhill face turns part of a fall into speed: off a
  512 drop at 25 a frame it comes down on the 45° face and runs on at 88.4
  (§ Off a ledge, 0x414010).
- `[exe]` **It clicks every fourth frame as it rolls**, about six times a second,
  over 10 a frame (0x438103, 0x438107), and is quiet while it floats.
  `src/lib/game/lobClick.ts`.
