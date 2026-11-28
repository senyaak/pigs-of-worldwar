# THE WATER SKIP: where the engine and the exe still disagree

Found 2026-08-25 while answering play's question about the frog effect, by
re-reading `Projectile::OnHitLandscape` (0x437c74) and its two arms to their
last instruction. The SKIP itself is right and is in the brain's dry run too
(lib/game/evaluate.ts), and so is its gate — 150 on the total speed, the
plunge refused by the approach class ([../facts/water.md](../facts/water.md)).
These are the leftovers, both in the ENGINE:

1. **The kind exemptions are written down and not applied.** `grenade.ts`
   records in a comment that kinds 0x0C..0x17 (the bullets), 0x2C..0x2E and
   `[proj+0xA2]` of 3 or 4 all DOUSE whatever the speed — read at
   0x437c9d/0x437cad/0x437cbc — and nothing in `lobs.ts` acts on it. So a
   contact rocket skims here where the exe puts it out. **One thing is still
   unpinned and should be settled first**: which rows the bazooka actually
   carries in `+0xA2`, because if it is 3 or 4 then the exe's own "a
   skipping contact rocket does not detonate" exit (0x437f10) is
   unreachable, and the two readings cannot both be right.
2. **The kick is a fifth of the wrong quantity.** The exe kicks by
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

Neither has been seen in play. Item 1 wants the `+0xA2` read first.
