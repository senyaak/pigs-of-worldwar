# The fire-rain droplet (kind 21)

What 42 FIRE RAIN SHELL and 59 F-RAIN AIRSTRIKE let go. 42 sows eight where
it bursts ([../buildings.md](../buildings.md) § A big gun's shells), 59's fire
bombs four each ([cluster-air-strike.md](cluster-air-strike.md)), and
`unit/droplet.spec.ts` lets one go from no hand.

- `[exe]` **It is projectile id 409, kind 21, and nobody holds it.** 42's
  destructor sows eight and each of 59's three fire bombs four, twelve in all
  (`weapons/fire/on-hit-body-switch.md`). Its row at 0x4C2378, read whole:
  speed 150, damage 3200, two frames of arming, a fuse of 100, no
  hand-detonate, friction 0.80 (3276) and restitution 0.10 (409)
  (`weapons/artillery.md` § 42 FIRE RAIN SHELL). `DROPLET` in
  `src/lib/game/grenade.ts`, a lob from no hand (`Lobs.drop`).
- `[exe]` **It flies, bounces and lies as a lob.** Its collider is a sphere of
  128 (0x432232, `src/lib/game/projectileCollider.ts`), it meets the ground by
  the lobs' contact response with its own material, and it lies where it
  stops.
- `[exe]` **Its fuse is 100 + (rand & 7) + (rand & 0xF) frames, after its two
  of arming.** The constructor adds the second roll for kind 0x15 alone
  (0x432066..0x4320AD). It is gone 104 to 126 frames after it is made
  ([lob-fuse.md](lob-fuse.md)). `fuseSeconds`, `Lob.fuseExtra`.
- `[exe]` **It burns out with nothing.** Its destructor slot is the common
  tail 0x4357F9: no blast, no sound, no effect. `Lob.burnsOut`. The tail marks the
  ground as it does for every projectile ([../scorches.md](../scorches.md)).
- `[exe]` **It is drawn as nothing.** The constructor's arm 0x4324BB hangs
  its flame on it and clears the draw gate `[obj+0x30]` (0x4324F2), so
  neither its model, nor its shadow, nor a countdown over it is drawn
  (`effects/fire-rain-flame.md`, `weapons/mines/exclamation-mark.md`); the
  arm hangs no trail. `drawsNothing` in `src/lib/game/droplet.ts`, read by
  `three/battle/shadows.ts`, `lobMark` and `lib/game/projectileEffects.ts`, which
  hangs the flame.
- `[exe]` **A pig that touches one burns for 25 and is thrown.** The pig's
  arm 0x477DAD of `Pig::OnHitObject` (`weapons/fire/contact-toss.md`): the
  row's 3200 through `TakeDamage`, flat, a blow; the smoke word to 125
  (0x477E05..0x477E13, [../effects.md](../effects.md)); then, unless the pig
  is in the air (state 5) or dead (6..8), it is lifted 50 and thrown at 96 a
  frame, 900/4096 of a turn above level, along the bearing from the droplet to
  the pig, knocked down on the flying clip 38 (0x477FA2..0x477FDF). The arm's
  other gate, the burst flag `[pig+0x228]`, never turns a pig away: the damage
  just before it clears that flag (`damage/hit-cancels-attack.md`, 0x467BEE).
  The droplet is gone the same frame (0x477FEE). A disguised pig's decoy takes
  the touch instead (`weapons/hidden-pig-hit.md`). `scorch` in
  `src/lib/game/droplet.ts`.
- `[exe]` **Anything else that touches it goes off**: a grenade, a laid
  charge, a mine-layer, a gun's round, a missile, resting or in flight (the
  contact handler 0x4381F0: 0x438401 → 0x43841E → 0x43845C,
  `weapons/projectile-contacts.md` § Meeting another projectile). Another
  droplet does not, and the droplet itself burns on, except on a mine.
  `touchesDroplet`; `src/lib/game/lobs.ts`, `src/lib/game/bullets.ts`.
- `[exe]` **It ends on a mine or charge of kinds 38..41, and sets a laid mine
  off where it lies** (0x438429; the mine's own handler takes kind 21 to state
  6, which runs its destructor that update): `Mines.setOff`. The planted TNT
  goes off and leaves the droplet burning.
- `[exe]` **It ends on any body that is neither a projectile nor an effect**:
  the map's boxes and the crates (0x4384AD → 0x43853F), out to its ball of 128
  (0x432232, 0x404200). A building loses its 25 (0x43832D,
  [../buildings.md](../buildings.md) § A round on a building, and a blade), and
  so does a crate or a drum. `dropletMeets`.
- `[exe]` **A vehicle or a breakable piece it ends on loses its 25**, by the same
  call (0x43832D): the row's 0xC80 in 128ths, whole. What a round's points do there
  follows: the number over a hull, a target or a dummy, the wreck and its pigs put
  out ([../vehicles/wreck.md](../vehicles/wreck.md)), the heal-back and the break
  ([../scenery-damage.md](../scenery-damage.md)). A hull already wrecked takes
  nothing (0x49A1F8), nor does a piece the map fixes (0x48D999), and the pig in the
  hull loses nothing by the touch. The touch makes no sound: the droplet's byte of
  the map 0x43856C is the one with none (`objects/vehicle-wreck.md`,
  `damage/dummy.md`). `Hulls.hurt`, `hitPiece` in `src/lib/game/pieceHit.ts`; spec
  `unit/dropletDamage.spec.ts`.
- `[exe]` **Water douses it whatever its speed** (kinds 0x0C..0x17,
  `src/lib/game/waterContact.ts`), and a blast neither sets it off nor moves
  it ([shell-contacts.md](shell-contacts.md)).
- `[exe]` **What is seen of it is its flame**, effect 0x23: puffs
  of fire, dark red through orange to near white (`ptp0`, 0x486FFD), added
  to the picture on its centre, two a frame, each living 3 to 12 frames; they
  live out when it ends, and go at once when water douses it
  (`effects/fire-rain-flame.md`; [../effects.md](../effects.md),
  `lib/game/dropletFlame.ts`).

- `[gap]` **A trodden mine counting down is not met**: the remake keeps it
  outside the projectiles
  ([#740](https://github.com/senyaak/pigs-of-worldwar/issues/740)).
- `[gap]` **The jetpack's pack does not meet a droplet**: senyaak/pigs-of-worldwar#900.
- `[exe]` **A pig in the air is hurt in silence.** The arm's squeal
  ([../battle-sound.md](../battle-sound.md) § The squeal, by what struck) stands
  behind the throw's own gates (0x477E1A..0x477EA5, `movement/pig-onhit.md`).
  `scorch`; `unit/soundLevels.spec.ts`.
