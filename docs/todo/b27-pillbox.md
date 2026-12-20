# B27. THE PILLBOX HAS ITS GUN — 2026-09-03

The first of the MACHINES: play asked for the stationary ones before the ones
that drive. Read out of the exe the same day (`weapons/emplaced.md`, which
closed five arms `fire.md` had only sized), built, and 18 specs in
`unit/pillbox.spec.ts`.

**What works.** Sitting in a PILLBOX puts 45 HEAVY M-GUN and 46 FLAME THROWER
in the menu, three rounds each out of the pillbox's own magazine
([docs/facts/buildings.md](../facts/buildings.md)); the keys turn the whole pillbox but do not walk
it; the aim is clamped to the mount's own **±512** instead of a pig's ±1023;
and the barrel is drawn, tilts with the aim, and the round leaves from its tip
([docs/facts/barrels.md](../facts/barrels.md)). Off a mount the pair is inert — no
round, no sound, no refusal — which is the exe's own gate on `[pig+0x170]` and
not an omission (a crate hands both over, bytes 41 and 42).

**What is worth watching in play, because it reads as a bug and is not:**

- **A pillbox round knocks like a rifle's.** Every round of 45 and 46 that
  lands shoves its pig 48 along the round's line and knocks it down, the
  absorbed rounds of a burst included: the knock is a literal of the hit
  routine, not a field of the weapon row
  ([docs/facts/weapons/bursts.md](../facts/weapons/bursts.md)). An earlier
  reading here had the pair throw nobody, off a zero in the row the routine
  never reads.
- **And it barely hurts.** The HMG is **eight** points against the rifle's
  twenty; the flamethrower is **four**. They are the two weakest rows in the
  weapon table. A pillbox is a cheap position that never has to walk, not a
  strong one — but if play remembers it hitting harder than a rifle, the row
  reading is what to doubt.
- **The camera is the gun's, not the barrel's** — mode 0x0E where the exe uses
  0x11 for these two. Section C.

**The BIG_GUN beside it** fires its own six shells, 39..44, out of its own
magazine (`weapons/artillery.md`): all six are built
([docs/facts/buildings.md](../facts/buildings.md) § A big gun's shells), and
each is drawn in flight
([docs/facts/weapons/projectile-models.md](../facts/weapons/projectile-models.md)).
