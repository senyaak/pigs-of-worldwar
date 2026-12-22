# How a thrown grenade meets the ground: the bounce, the friction and the roll

- `[exe]` **A lob flies the exe's frames.** Each frame it moves by the
  velocity the frame began with, then a frame of plain gravity goes into the
  velocity and 5% comes off its spin, then the ground is tested
  (`weapons/fire/static-contact-response.md` § Where it runs, 0x410EAD,
  0x410F12, 0x4147D0). The battle's step is a sixtieth, so a frame's straight
  line is walked in pieces no longer than `LOB_STEP` for what stands in the
  air, and its end is taken where the clock passes it. `src/lib/game/lobFlight.ts`,
  `src/lib/game/lobs.ts`.
- `[exe]` **Every lob that bounces is a sphere of 64**, but the fire-rain
  droplet, one of 128 (0x432232, [fire-rain-droplet.md](fire-rain-droplet.md)).
  The grenades' kinds take the arms 0x4322AE and 0x432278 of the switch at
  0x432211 (`weapons/fire/collider-by-kind.md`); a contact round bursts and a
  laid charge rests. `src/lib/game/projectileCollider.ts`;
  `unit/lobContact.spec.ts` checks every bouncing row.
- `[exe]` **A sunk grenade is put back on top straight up.** At a frame's
  end a centre less than 64 above the ground under it is seated 63 above
  it, `x` and `z` untouched (`movement/heightfield-sphere.md`,
  0x40ABE9..0x40AC2B). A lob's place is kept 63 under its centre — on the
  flat, the ground itself — where it meets water; it is drawn
  ([projectile-models.md](projectile-models.md)), shadowed
  ([../shadow.md](../shadow.md)) and burst ([blast.md](blast.md)) on the
  centre.
  `liftCentre` in `src/lib/game/sphereGround.ts`.
- `[exe]` **The ground touches it at the nearest point of its surface**, if
  that is nearer than 64: over the tiles the sphere spans, the nearest point
  of each tile's two triangles, with the triangle's own upward normal on a
  face and the direction to the centre on an edge or a corner
  (`movement/heightfield-sphere.md`, 0x40AB10, 0x40C420). So the contact
  always lies along the normal from the centre: 63 straight below on the
  flat, `63·cos θ` back along the slope's normal on a slope.
  `touchGround` in `src/lib/game/sphereGround.ts`.
- `[exe]` **The contact is the physics' static response 0x414010**, with the
  row's pair times the tile's: the normal impulse returns `e` of the contact
  point's closing speed, and the friction is the whole Coulomb impulse `μ·J`
  against the slip, cut only where it would stop the CONTACT POINT
  (0x410F70; 0x4113CB..0x4113F6). Both go into the velocity and the spin
  (0x414480). `bounceLob` in `src/lib/game/grenade.ts`,
  `respondToSurface` in `src/lib/game/contactResponse.ts`.
- `[exe]` **A contact never stops a grenade dead.** With its contact 63 under
  its centre, a contact takes at most `1/7.48` of the slip off its travel and
  spins it with the rest: on grass, a landing at 40 down keeps 93.7 of 100
  along and bounces at 12.8; a harder one leaves rolling with 86.6 of it
  (`weapons/fire/static-contact-response.md` § Worked from the formula).
  `unit/lobContact.spec.ts`.
- `[exe]` **A rolling grenade slows by its spin drag.** Each frame the drag
  lets the contact point slip by 5% of the roll, and the next contact takes
  a seventh and a half of that off the travel: from 100 along on grass it is
  at 75 by frame 30, half by frame 95 and 48 at frame 100 — still rolling,
  slowly, when its fuse runs out. `unit/lobContact.spec.ts`.
- `[exe]` **There is no speed under which a grenade's contact stops
  bouncing.** `e` is the product of the two restitutions and nothing else
  (0x414209..0x414216); the pig's `BOUNCE_CUTOFF` (0x4711d8) is not on this
  path, and the world never puts a projectile to sleep (0x4322C7,
  0x415477..0x415480, `weapons/fire/grenade-state-machine.md`), so a grenade
  at rest hops low on every touch until its fuse. On flat ground each touch
  sends it back up at `e` of the speed it came down at, and gravity's 10 a
  frame brings it down onto the ground again on the hop's third frame, so the
  hop settles at `30e / (1 + e)` a frame and rises that far: 7.27 for a
  restitution of 0.80 (the grenade's, the launcher's) on grass (`e` = 0.32). It goes off wherever its fuse
  finds it in that hop, never under the ground (the lift is inside the step,
  0x4166B0): the fuse is asked at a frame's end, after its contacts, as the
  world step runs its updates after its physics (`weapons/fire/grenade-centre.md`
  § Against the last drawn frame, 0x4A8945 before 0x4A895A; `fuseOut` in
  `src/lib/game/lobFlight.ts`). `unit/grenadeLauncher.spec.ts`,
  `unit/superGrenadeFan.spec.ts`.
- `[exe]` **Nothing stills a grenade lying on the ground, however slow.** It
  is stepped every frame until its fuse, and the bob it settles into is the
  note's: let go at rest 300 over flat ground, its centre goes 63, 70.27,
  67.54 over grass, 63, 70.81, 68.62 over tiles 2, 3, 5 and 6, and 63, 64.48
  over tiles 4, 7, 10 and 11 (`weapons/fire/blast-push-projectile.md` § A
  grenade lying on the ground, 0x4322C7, 0x437F4B..0x437F57). One let go at
  rest on tile 10 is sent up at 0.8 a frame and stays touched every frame,
  never frozen. Only a laid kind's landing stills a lob
  ([laid-charge.md](laid-charge.md)); the fire-rain droplet bobs as a grenade
  does. `bounceLob` in `src/lib/game/grenade.ts`; `unit/lobContact.spec.ts`
  (#569).
- `[exe]` **On a slope the same rules hold square to the slope.** It bounces
  off along the slope's normal, tilted downhill, and loses speed along the
  slope by the share of what it brought into it: landing at 80 down and 100
  along on 30° of grass, across the slope it keeps 90% of its slide and
  leaves at 22.2 off, down it 98% and 6.2 off, both still slipping; thrown up
  into it, the friction reaches its cap and it rolls at once, bouncing off at
  38.2 (`weapons/fire/static-contact-response.md` § A grenade on a slope).
  `unit/lobContact.spec.ts`.
- `[exe]` **A contact round meets the ground as its box.** A rocket's or a
  shell's collider is a box turned along its flight
  (`weapons/fire/collider-by-kind.md`, `src/lib/game/projectileCollider.ts`), and the ground meets it when a corner of the box is at or under it,
  not its centre: flown flat and low over rising ground, its nose meets the
  slope first (`movement/pig-ground-step.md` § 0x40E6D0, whole: the eight
  corners, each counted when the whole ground under it is at or above its
  whole height, 0x40E80C). Met inside the physics step, a box more than 1
  deep is lifted straight up until its deepest corner is 1 to 2 under
  (0x40E875..0x40E8C2), and it goes off where the lift left it: its centre
  `(a/2)·cos φ + (b/2)·sin φ` less 1 to 2 over flat ground for an arrival at
  φ — a bazooka or mortar round coming down at 45° about 66 over it in the
  exe's units, an airburst shell up to 130 (`weapons/fire/box-burst-height.md`).
  Skimming water, the response's lever runs from that centre to the mean of
  the corners under, under the nose: 57.5 ahead and 42.6 under at 10°
  (`weapons/fire/bazooka-after-skim.md` § The box is lifted onto the surface).
  The water is judged by the tile under its centre (0x437BE9, 0x437C74). The
  ground is tested once a frame, after the frame's whole move and its gravity,
  as a grenade's is (`weapons/fire/static-contact-response.md` § Where it
  runs, 0x4166A0): a round flies its frame's whole line before the ground can
  stop it, so it goes off up to a frame's travel past the place its nose first
  touched, and one that skims off water meets it again in a later frame only.
  Its box there is turned along the move it has just made.
  `groundBox` in `src/lib/game/boxGround.ts`, `contactLanding` in
  `src/lib/game/lobs.ts`; `unit/contactRoundGround.spec.ts` (#570).
