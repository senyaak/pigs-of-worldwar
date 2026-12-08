# A shell in flight meets a blast, or another shell

What an explosion does to the shells already in the air, and what two shells
do when they touch. The sweep is `lib/game/blastSweep.ts`, the shove
`lib/game/shellShove.ts`, the touches `lib/game/bodyTouch.ts`. What an
explosion does to the jetpack's pack and the two missiles, which go off, is in
[jetpack.md](jetpack.md), [guided-missile.md](guided-missile.md) and
[homing-missile.md](homing-missile.md).

- `[exe]` **An explosion shoves a shell it reaches, and the shell flies on.**
  The 15 ROCKET, a grenade, a gas canister, the medicine ball, the bazooka's
  and the mortar's shells: their handler does nothing with the blast's contact
  (`weapons/projectile-contacts.md` § Meeting a blast, 0x438462 → 0x43849B),
  and the sweep has already added its push to their velocity
  (0x40A364..0x40A468): away from the centre by `F · (1 − 3d / 4R)` over the
  mass, and UP by twice that, whatever the side (0x40A500). Every
  projectile's mass is 30 (`weapons/fire/blast-push-projectile.md`, 0x4321D7),
  so the push depends on the explosion and the distance alone. A grenade
  lying still is thrown back into the air.
- `[exe]` **The rocket keeps its new line.** It has no gravity (row +0x24 is
  0, 0x4C2784) and its update sets no velocity, so it flies on straight along
  `v + push`: a grenade's burst 256 to its side turns it some 13° aside and
  25° up.
- `[exe]` **Reached means inside the explosion's radius plus the shell's own
  size** (`[shape+0xC]`: 64 for a grenade's sphere, 55.4 for the rocket's box;
  `weapons/fire/collider-by-kind.md`), at the moment it goes off.
- `[exe]` **A gas or healing cloud shoves nothing**, and does not wake a shell
  lying still (0x40A2FA..0x40A30E).
- `[exe]` **Explosion-proof:** the airburst's shell and sub-shell, the air
  strike's bomb, the cluster's bomblet, the fire-rain droplets, the plain MINE
  and the tank's airburst (kinds 0, 2, 11, 21, 22, 33, 38, 48; 3 and 50 too)
  are neither set off nor moved (0x4322D3..0x432307, 0x406A44, 0x40A11B).
- `[exe]` **A gun's round or a dart that touches a laid mine ends there, and
  the mine stays** (0x438429 → 0x43845C). A mine lies with its box of 64
  seated on the ground (`weapons/laid-charge-rest.md`, 0x437FA5); the round's
  body is the null point (0x432243), which meets it inside the box or on a
  face (`movement/collision-box.md` § Box and point, 0x403ED0). The rocket and
  every other kind but the flames and the droplets pass on.
- `[exe]` **Two bullets pass through each other**: both shapes are disabled
  points, never paired (`movement/pairing.md`, 0x4073C2..0x4073DE, 0x406F43).
- `[gap]` **The guns' other rounds, the darts and the flames are not
  shoved.** The exe's sweep reaches them too, with a reach cut for their
  disabled shape (`movement/sweep.md`, 0x406940), but whether their rows give
  them gravity is not read, and the remake flies them straight: #626.
- `[exe]` **An explosion throws a laid TNT or skill 38's charge lying
  still**, and never the plain MINE: see [laid-charge.md](laid-charge.md).
- `[gap]` **A laid AP MINE is not thrown**: the remake keeps a hand-laid
  mine in `src/lib/game/mines.ts`, out of the lobs a blast sweeps, until it is
  laid as a falling body: #758.
- `[gap]` **A shell that touches a fire-rain droplet goes off** (0x43841E),
  and a droplet ends on a mine; the remake has no droplet yet: #502.
- `[gap]` **A flame flies on past a laid mine.** The two flame throwers'
  flames (kinds 23, 45) end on a mine too (0x438429), but their body is a
  sphere of 64 (0x4322AE), which meets the mine's box by the box-against-sphere
  test (`movement/collision-box.md` § Box and sphere, 0x404200); its face
  routine 0x405C80 is unread: senyaak/pigs-disasm#324.
- `[gap]` **A round meets only the mines still laid**, not one counting down
  after a trip: where a tripped mine's body (kinds 40, 41) sits after its
  birth at the tile is not read: senyaak/pigs-disasm#359.
- `[gap]` **No line of sight**: the sweep's two rays are cast by no blast,
  #553.
