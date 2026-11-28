# What a thrown grenade is drawn as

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
  bone. A lying grenade is still lifted by the remake's `MESH_LIFT` (35 model
  units, `three/grenades.ts`) rather than by the model's 56, so by that
  arithmetic its lower fifth is under the ground — unchecked on the screen.
- `[gap]` **The roller and the gas grenades have models of their own** in the
  same table — 22 ROLLER's 419 is `WE_ROLL`, the four gas grenades' 414..416
  are `WE_SMOK2` — and still fly as what was in the hand.
