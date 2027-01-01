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
  strike's bomb, the cluster's bomblet, the fire-rain droplet, the plain MINE
  and the tank's airburst (kinds 0, 11, 2, 33, 21, 38, 48; 3 and 50 too)
  are neither set off nor moved (0x4322D3..0x432307, 0x406A44, 0x40A11B). The
  exe's list names kind 22 as well, but it never builds one: no call of the
  constructor 0x431F00 hands it id 410 (`weapons/fire/projectile-builders.md`).
- `[exe]` **A gun's round or a dart that touches a laid mine ends there, and
  the mine stays** (0x438429 → 0x43845C). A mine lies with its box of 64
  seated on the ground (`weapons/laid-charge-rest.md`, 0x437FA5); the round's
  body is the null point (0x432243), which meets it inside the box or on a
  face (`movement/collision-box.md` § Box and point, 0x403ED0). The rocket and
  every other kind but the flames, the droplets and the two missiles pass on;
  a guided or homing missile goes off on the mine by its own a2 test
  (0x438481), and the mine stays ([guided-missile.md](guided-missile.md)).
- `[exe]` **A flame thrower's flame ends on a laid mine too, and the mine
  stays** (14's kind 23 and the pillbox 46's kind 45, 0x438429 → 0x43845C).
  Its body is a sphere of 64 (0x4322AE) against the mine's box
  (`movement/box-sphere.md` § When it hits, 0x404200): its centre ends it
  nearer than 64 past a side of the box or over its top, and off the box's
  edges in a square, not a circle, so on the diagonal level with the top it
  reaches 1.41 times as far. `mineTouching` in `lib/game/bodyTouch.ts`. It is
  heard going out there, as anywhere ([round-life.md](round-life.md)).
- `[exe]` **Each projectile touches with its own kind's collider.** Every
  projectile is born with a box of side 35, and its constructor at once gives
  it its kind's own collider instead (`weapons/fire/collider-by-kind.md`, the
  switch at 0x432211, `Object::MakeCollider` 0x4AA830): a grenade or a cluster
  a sphere of 64 (0x4322AE), the jetpack's pack, the bazooka's rocket and the
  mortar's shell a box of 64 × 128 × 64 (0x4322A2), the two missiles a box of
  64 (0x43225C), a gun's round or a dart the null point (0x432243) — the
  table there, every kind. It touches a pig or another projectile with that
  shape, by the pair test of the two: a sphere and a box by 0x404200, which
  reaches its radius past a face and a square past an edge
  (`movement/box-sphere.md`); two boxes when they overlap (0x402610,
  `movement/box-box.md`); a point inside a box or on a face (0x4084C0). A box
  of a row whose +0x26 is 1 lies its long side along each frame's move
  (`weapons/fire/projectile-pose.md`, 0x4361F2..0x436297); the others keep
  the pose they were born or laid in (`lib/game/projectileBody.ts`). Each is
  measured against a pig's box, 160 × 320 × 160 from its feet up (`movement/collision-box.md`,
  0x466F19, 0x479860; `lib/game/pigBox.ts`).
- `[exe]` **The map's boxes and the crates it touches with that same shape.**
  A building, a vehicle, a prop and a crate are the box class, and every kind
  meets them by the pair test above: a pack, a bazooka's rocket or a mortar's
  shell passing a wall or a crate within 32 of its line bursts on it, once
  armed ([blast.md](blast.md)) (0x4322A2, 0x402610; 0x4382EB → 0x438462), a missile, the bomblet and the 15
  ROCKET the same, a gas or an artillery shell within 64 (0x43224A), a flame
  within 64 and a droplet within 128, which end there; a TNT coming down 20
  beside a hut is stilled on its roof's edge (0x4384DF). A gun's round and a
  dart are still points: they end on a box or a crate only inside it or on a
  face. A crate still under its canopy drops, whatever touched it (0x4665B1).
  A round that touches two boxes at once hurts the first alone: it is in state
  6 by then (0x4382C2). `boxesMet` and `touchesObstacle` in
  `lib/game/boxesMet.ts`, `crateTouching` in `lib/game/bodyTouch.ts`;
  `unit/roundBoxes.spec.ts`.
- `[exe]` **Nothing asks about the spot a round is born at.** A gun's round, a flame, the
  15 ROCKET and the two missiles start beside the hand, at bone 5 and the x and y of the
  weapon's row of 0x4D0EE0, its z dropped (0x47A0BF, 0x47A0DC); the muzzle effect alone
  stands at the whole row, the barrel's end (0x47A128). The first test is the next frame's
  sweep from there (0x41678C..0x4167D7, 0x41688B, 0x416896). A body the round is inside of
  as a frame begins is met only if the round still touches it as the frame ends: a point
  by its middle, a flame or a missile by its own shape. So level at a touching pig every gun hits but the PISTOL, whose
  round starts 154 in front of the shooter, and it hits again from a gap of about 74
  (`weapons/fire/muzzle-in-box.md`). `birthOffset` in `lib/game/bullets.ts`,
  `lib/game/frameWay.ts`; `unit/muzzleInBox.spec.ts`, `e2e/000/muzzle-in-box.spec.ts`.
  Listed in [../exe-fixes.md](../exe-fixes.md).
- `[exe]` **A round that goes into a body and into the ground in one step: the ground
  answers first, then the body.** The bodies are asked first (0x40751B, 0x4076C5), but the
  touches are handed out last in, first out (0x409D24..0x409D37, 0x4A8B08, 0x4A8B8B). So a
  mine in the tile goes off and the ground is heard, whatever the round went into. Dry
  ground has then spent the round (0x437F31, 0x4382B5..0x4382C2): **a pig is hurt all the
  same** (0x478052, 0x478710..0x478835), and nothing else at rest is, not a dummy, a crate,
  a building, a vehicle or a disguised pig's decoy. **Water** splashes and puts the round
  out but does not spend it (0x437CCE), so whatever it went into is hurt
  (`weapons/fire/body-and-ground.md`). A bullet, the pillbox's 45 and a dart, which are
  points, are asked where their step ends. The 15 ROCKET, whose touch hurts nothing, goes
  off once on dry ground and not at all in water. `answered` in `lib/game/bullets.ts`,
  `flyDart` in `lib/game/dart.ts`; `unit/bodyAndGround.spec.ts`.
- `[exe]` **A flame (14 and the pillbox's 46) and the 15 ROCKET are put back short of the
  body, and the ground is asked there.** They have a size, 64 and 32 from the middle to the
  side, and their step is longer than that: when their middle goes into a body from outside,
  the sweep puts them back that much short of it (0x407247..0x40725E), or half of that
  where they do not touch it from there (0x40752D), and asks the ground at
  that place with their own shape (0x40764A, 0x4076C5). So they meet a body and the ground at
  once only at the body's very foot. A flame that comes down at a dummy higher up burns it,
  and the ROCKET bursts in front of a pig over a mined tile and leaves the mine. One that
  began its frame inside a body, or only brushes one, is asked where the frame ends, by its
  own shape too. `sweepFrame` in `lib/game/roundSweep.ts`; `unit/bodyAndGround.spec.ts`.
- `[gap]` **For a point that one step is the exe's whole frame, some 300 of its way, and here
  a piece of it, at most 80** (`SUBSTEP`). So a shot down at a dummy that goes in high up and
  would be under the ground by its frame's end does no harm in the exe, and does here:
  senyaak/pigs-of-worldwar#946.
- `[exe]` **A thrown lob comes off a box or a crate along the contact's own
  normal**, the one 0x404200 writes: from the nearest point of the face it
  touched to its centre (`movement/box-sphere.md` § What the record says;
  `sphereContact` in `lib/game/sphereContact.ts`), by the response the ground
  gives it (0x414010), and only when it is closing on it (0x4141F4). So its
  ball of 64 rolls past a wall it brushes.
- `[exe]` **How much speed it keeps there is the two materials' product**
  (`movement/projectile-contact.md`; `src/lib/game/lobThing.ts`,
  `unit/lobThing.spec.ts`). A building has its own, a friction of 0.6 and a
  restitution of 0.4 (0x43F339..0x43F356): a GRENADE comes back at 0.32 of what it
  closed at, and its friction is 0.18. Anything else that stands, a prop, a crate, a
  disguise or a vehicle parked or driven, is a wall of the lob's OWN material
  (0x413192..0x4131EF, 0x4139E2..0x413A3F), as a pig on its feet is
  ([lob-pig.md](lob-pig.md)): 0.64 and 0.09 for the GRENADE, and the thing does not
  move. The ROLLER's own is a thousandth: it stops against either.
- `[exe]` **One on the move takes its half of the push**, over its own mass and by
  the two's relative speed, with its own material in the product. A piece knocked
  loose and a pickup in the air turn by it too (0x4131F4..0x413983), the lever taken
  from the middle of the box that was touched (0x4132C0..0x41330B): a crate or a drum a
  blast threw, one a wreck let fall, and one coming down, which loses its canopy
  first and falls on with the push in it (`weapons/jetpack-shove-airborne.md` § 3); a vehicle a pig walking home has thrown
  takes it in its travel alone (0x413A44..0x413FEB). The loose piece thuds and wears by
  the touch as well ([../loose-scenery.md](../loose-scenery.md) § How long it lasts).
- `[gap]` **A contact round that is not armed yet bursts at once on a
  building, a vehicle or a prop, and passes through a crate until it arms** (`settle` in
  `lib/game/lobs.ts`). The exe's bursts on neither, only state 2 does
  (0x438462): the physics alone answers the touch (0x414010 for a building,
  0x4139B0 for a vehicle, 0x413160 for a prop or a crate), and the round goes
  on along the face of either. How much speed it keeps is worked out for the
  jetpack's pack alone (`movement/projectile-contact.md`):
  senyaak/pigs-of-worldwar#777.
- `[gap]` **A round is held against the boxes in steps along its way**: every
  35 units for a lob, a missile and the pack (`LOB_STEP`), every 80 for a gun's
  round and a dart (`SUBSTEP` in `lib/game/bullets.ts`), each step swept as the exe sweeps the whole frame: a
  point with all of its travel, a sphere or a box with its middle followed when it
  moved farther than its extent (`movement/sweep.md` § The test, 0x406D3C,
  0x4072B8, 0x407521; `lib/game/sweepWalk.ts`). So the exe's can
  slip past a corner its shape would have brushed between two frames, and ours
  is stopped: senyaak/pigs-of-worldwar#881. A flame and the 15 ROCKET are swept a frame
  at a time against boxes, crates and pigs, and only a laid mine or a droplet is held
  against them in steps.
- `[gap]` **In a frame that meets no body the ground meets a flame and the 15 ROCKET at their
  centre**, where the exe's ground meets the flame's ball of 64 and the ROCKET's box
  (`movement/heightfield-sphere.md`). So a flame that comes down short of a pig can fly a
  frame further here and burn it. And the ROCKET's first frame is swept in the pose of its
  flight, not of its birth (0x432371): senyaak/pigs-of-worldwar#881.
- `[exe]` **Two bullets pass through each other**: both shapes are disabled
  points, never paired (`movement/pairing.md`, 0x4073C2..0x4073DE, 0x406F43).
- `[exe]` **An explosion never touches a bullet or a dart in flight**,
  however close, its own centre included. A gun's round (kinds 12..19, 44)
  and a dart (36, 54) are the null point (0x432243), and the point's pair test
  takes the blast's move, of length zero, down its swept arm, where both
  roots are 0 and `0 < 0` fails (`weapons/fire/blast-push-projectile.md`
  § A gun's round, a dart and a flame, 0x408AF7): no contact, no push. It
  flies on straight, as if no blast were there. Listed in
  [../exe-fixes.md](../exe-fixes.md).
- `[exe]` **A flame-thrower flame is shoved like a shell.** The two flames
  (kinds 23, 45) are spheres of 64 (0x4322AE), reached out to the blast's
  radius plus 64, and take the push once, the mass 30 and the push above
  (0x40A500). Their rows give them no gravity (row +0x24 is 0, 0x4C23EC,
  0x4C275C) and state 2 sets no velocity (0x436150), so a flame flies on
  straight along `v + push`, veering away from the blast and sharply up: a
  grenade's burst 256 to the side of one flying level turns it some 25° aside
  and 40° up. Its handler does nothing with the blast (0x4383E6 → 0x438462 →
  0x438495).
- `[exe]` **An explosion throws a laid AP MINE, TNT or skill 38's charge
  lying still**, and never the plain MINE: see [laid-charge.md](laid-charge.md).
- `[exe]` **A shell that touches a fire-rain droplet goes off** (0x43841E →
  0x43845C), and so does a laid mine a droplet touches, which ends the
  droplet (0x438429): see [fire-rain-droplet.md](fire-rain-droplet.md).
- `[gap]` **A round meets only the mines still laid**, not one a pig has set
  off: that one lies with its box on the ground at the tile's middle
  ([tripped-mine.md](tripped-mine.md)), and nothing here meets it.
- `[exe]` **A shell hidden from a blast is not shoved**: the sweep's two sight
  lines gate it as they gate a pig (`weapons/fire/blast-sight-rays.md`,
  0x40A272; `lib/game/blastSight.ts`, [blast.md](blast.md)).
