# What a blast does to a pig, and where the remake is short of it

`e2e/000/proving-bench-lobs.spec.ts` pins each of these as it stands today.

- `[exe]` **The damage falls off over the row's radius + 147 − 512.** A pig's term is
  85√3, its collider's bounding radius (`weapons/fire/blast-range-and-rim.md`, 0x48CC46,
  0x405710). The remake has 85 there (`blastReach`, `lib/game/grenade.ts`), so it falls
  off a little faster: open, #212.
- `[exe]` **Blast points are cut to whole points, not rounded**
  (`weapons/fire/blast-range-and-rim.md`, 0x477C4A; the heal the same, 0x47790A). The
  remake rounds (`lib/game/blast.ts`): open, #212.
- `[exe]` **A blast's throw has no core.** It falls off from the burst itself, as
  1 − 3d/4R over the row's radius (`weapons/fire/phantom-sweep.md`, 0x40A500). The remake
  gives the throw the damage's share, whole inside 512 units (`lib/game/blast.ts`): open,
  #213.
- `[exe]` `[play]` **A blast's throw doubles its vertical.** The force vector's y is
  doubled unless a body bit that nothing sets is up (`weapons/fire/phantom-sweep.md`,
  0x40A500), so a blast always tosses up. The remake had left the term out, letting the
  45° pitch answer it. Play, asked whether the throw now reads too short, 2026-11-28:
  "пока идём по екзе" — follow the exe for now, and judge the feel in play later
  (senyaak/pigs-disasm#31). The remake does not double it (`lib/game/blast.ts`): open,
  #223.
- `[exe]` **A contact round goes off on a body it touches**, unless that body is a
  projectile or an effect (`weapons/cluster.md`, 0x438462). The remake's meets only the
  ground and the map's objects (`lib/game/lobs.ts`), so it goes through a pig: open,
  #214.
