# The grenade launcher (30)

- `[exe]` **It is launched like the bazooka.** The fire arm 0x47B10E has the
  power gauge and the aim (record 0x4D7C60, +0x14 and +0x15), the bazooka's
  aim clip 26 and ready clip 15 with no attack clip, and plays the bazooka's
  own report, `L_BAZOO`, at full volume and pitch (0x47B143)
  (`weapons/fire/fire-table-sized.md`, § 30 GRENADE LAUNCHER). What it fires
  leaves at **500** a frame at full charge, the bazooka's speed, where a hand
  grenade has 300. `src/lib/game/grenade.ts`, the row of skill 30;
  `BARREL_SOUND` in `src/renderer/src/audio/battle.ts`.
- `[exe]` **What leaves it is a grenade.** Record +0x10 is 0x1A2 = 418,
  kind 30 (row 0x4C24E0): arming 3 under a fuse of 150 frames and up to seven more at random, row
  +0x1C's low byte 2, so it is timed and never goes off on contact
  (0x43200C). Thirty points over a field of 1024 with a force of 2600, the
  plain grenade's figures, and its destructor 0x432DDE spawns the grenade's
  own effect 0x54 with them. The material is 0.5/0.8 (2048/3276) where the
  grenade's is 0.3/0.8, so it rolls further. Row +0x1D is 1, the
  hand-detonate flag (`weapons/missiles.md`, 0x435B90): a second FIRE press
  sets it off where it is. `unit/grenadeLauncher.spec.ts` fires one through
  the real attack.
- `[exe]` **It flies as `WE_ROLL`**, name-table row 418
  (`objects/name-table.md`), the roller's own mesh, out of
  `Chars/WEAPONS.MAD`. `PROJECTILE_MODEL` in `src/lib/game/ammo.ts`. It
  does not turn to face its flight (row +0x26 is 0).
- `[exe]` **It lays the grenade's trail.** The constructor's dispatch takes
  kind 30 to the grenade family's arm 0x43247B (map 0x4326E8, entry 9 is 2),
  which hangs the trail effect 0x15 on it. The update's own dispatch gives
  kind 30 nothing (map 0x436D68, slot 16 is the exit), and that is the "no
  trail" the fire-table note means. The remake lays `LOB_TRAIL` on every
  timed lob (`src/renderer/src/three/grenades.ts`).
- `[exe]` **Two players or more only**: the family records hand it out, no
  kit, crate, mount or drop does ([reachable.md](reachable.md)).
- `[gap]` **Nothing is drawn in the hand.** Record +0x0C is model 28, and
  `Chars/WEAPONS.MAD` stops at 27 (`WEAPON_MODEL` in
  `src/lib/game/weapons.ts`), the same gap the rocket's model 29 has.
  Owned by [#327](https://github.com/senyaak/pigs-of-worldwar/issues/327).
- `[gap]` **The dashboard lens is drawn half full.** `library/lens.md` has the
  launcher among the skills whose lens is the full red disc; `lensFor`
  (`src/renderer/src/ui/battle/lines.ts`) fills it only for a contact weapon.
  Owned by [#326](https://github.com/senyaak/pigs-of-worldwar/issues/326).
