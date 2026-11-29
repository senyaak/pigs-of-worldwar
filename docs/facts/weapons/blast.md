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
  projectile or an effect (`weapons/cluster.md`, 0x438462). A pig is touched when the
  round's centre comes within 102.5 of the pig's: the two bodies' semi-axes, a pig's
  0xAA and a round's 0x23, each halved by the sphere class (`movement/sweep.md`,
  0x4A8F02, 0x4A8ED5, 0x405710), and the burst is where it touched
  (`lib/game/bodyTouch.ts`). The pair's fine test (0x406BB0) was not followed: the
  sum of the semi-axes is what the shapes give.
- `[exe]` **Only once it is armed**: a row with arming frames is in state 0 for them,
  and 0x438462 takes state 2 alone (`weapons/cluster.md`, 0x43200C). The mortar's
  sub-shell goes through a pig in its first frame.
- `[exe]` **Not its own thrower at launch.** Every fire arm takes the firer's body out
  of the world for a ten-frame hold (`weapons/fire/blast-third-pass-phantom-sphere.md`,
  0x46D18F; the mortar 0x47ADB9, the bazooka 0x47AE75, the airbursts 0x47AF31, the
  grenade family 0x47B1CD), and after it a round coming back down meets its thrower
  like any pig (`weapons/missiles.md`, 0x47AFED). The round's own first contact ends
  the hold early (0x43828C); the remake leaves that out, since a contact round that
  touches anything but water has burst by then.
