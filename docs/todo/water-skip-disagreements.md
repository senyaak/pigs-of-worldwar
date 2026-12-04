# THE WATER SKIP: where the engine and the exe still disagree

Found 2026-08-25 while answering play's question about the frog effect, by
re-reading `Projectile::OnHitLandscape` (0x437c74) and its two arms to their
last instruction. The SKIP itself is right and is in the brain's dry run too
(lib/game/evaluate.ts), and so are its gates: 150 on the total speed, the
plunge refused by the approach class, and the kinds that douse whatever the
speed ([../facts/water.md](../facts/water.md)). These are the leftovers,
numbered as the issues that own them cite them:

- **1. The kick is a fifth of the wrong quantity.** The exe kicks by
  `[contact+0x14] / 5` (0x437ed6..0x437f0b) — a fifth of the TOTAL speed,
  the same scalar the gate reads (weapons/fire/contact-speed-and-class.md).
  `skipOffWater` (lib/game/grenade.ts) kicks by a fifth of the IN-PLANE
  travel, and takes that fifth out of the travel, which is the remake's own
  (so the hops run down) — while `0x4A9260` is the primitive that ADDS to a
  body's velocity (movement/physics.md), so the exe pays nothing out of the
  travel beyond what the tile's material took. The exe also gives no kick
  at all to a contact already RISING (class 2, 0x437e68), which
  `skipOffWater` does not ask. The payment came from play's "прыжки дают
  будто буст" against a kick that cost nothing, so changing it is a
  question for play as much as for the exe.
- **3. A doused round does not sink.** A doused lob sinks for two seconds.
  That sink is the remake's own, for play's "граната должна реально пару
  секунд тонуть, как и все прожектайлы" (lib/game/grenade.ts,
  `WATER_SINK_SECONDS`). A round the water puts out (lib/game/bullets.ts)
  ends at the water line with its splash. Whether that reads wrong on the
  15 ROCKET is play's to say.

Item 1 has not been seen in play.
