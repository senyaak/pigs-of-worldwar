# THE WATER SKIP: where the engine and the exe still disagree

Found 2026-08-25 while answering play's question about the frog effect, by
re-reading `Projectile::OnHitLandscape` (0x437c74) and its two arms to their
last instruction. The SKIP itself is right and is in the brain's dry run too
(lib/game/evaluate.ts), and so are its gates: 150 on the total speed, the
plunge refused by the approach class, and the kinds that douse whatever the
speed ([../facts/water.md](../facts/water.md)). These are the leftovers:

1. **The kick is a fifth of the wrong quantity.** The exe kicks by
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
2. **A round never skims.** The two guns whose kind the arm lets skip, 17
   MEDIC DART (kind 0x24) and 18 TRANQUILLISER DART (kind 0x36), arrive at
   300 a frame. Fired flat into water, the exe skims them (0x437e5d). Here
   they stop on the ground under the water as they would on land
   (lib/game/bullets.ts), because a round flies straight with no skip of its
   own. Fired steeply they douse, as in the exe.
3. **A doused round does not sink.** A doused lob sinks for two seconds.
   That sink is the remake's own, for play's "граната должна реально пару
   секунд тонуть, как и все прожектайлы" (lib/game/grenade.ts,
   `WATER_SINK_SECONDS`). A round the water puts out (lib/game/bullets.ts)
   ends at the water line with its splash. Whether that reads wrong on the
   15 ROCKET is play's to say.

Neither 1 nor 2 has been seen in play.
