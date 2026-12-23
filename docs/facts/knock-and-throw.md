# Knocks, throws and pig-to-pig contact

- `[exe]` **A pig that comes down on another is thrown off it, and the one below
  stays.** Built in `lib/game/battle/pigMeeting.ts`; every case is pinned in
  `unit/pigLandsOnPig.spec.ts`.
  - **From a jump or a plain fall** it lands on the head, with the puff and the thud
    of any landing, and is thrown on at once, however fast it came (0x4775A6,
    0x4775B7).
  - **Thrown**, it bounces on the head as on any object, and is thrown off once it
    would come to rest there, under 25 a frame (0x4777F3). One that was launched
    while still getting up from an earlier flight is thrown at its first touch.
  - **The throw** is 64 a frame at 45 degrees, set over whatever it had, the way it
    faces and up to 255/4096 of a turn round from there, and it turns to face that
    way (0x477822..0x47785F). So no pig comes to rest standing on another.
  - **The pig below** does not move and loses one point, a blow's, credited to the
    acting pig (0x477874). If it is the acting pig, its turn ends (0x467C56).
  - **A pig walking home** is met the same way on its head, which ends its walk;
    anywhere else it throws the flying one ([map-limit.md](map-limit.md)).

  `movement/pig-lands-on-pig.md`.
- `[exe]` **A pig on its feet is a wall to one in the air.** It is asleep in the
  physics, so a flying pig that meets its side comes back off it, with its own
  friction and bounce squared, and nothing happens to the other
  (0x411CC2..0x411D1F). The flying one's spin is halved, and over 250 a frame it is
  hurt as by any object (0x4776E5..0x477713), unless it was level or going up at less
  than 45 degrees: the exe classes the hit by the met body's velocity less the flying
  one's (0x407976..0x40799B). `movement/pig-contact.md`,
  `weapons/fire/contact-speed-and-class.md`.
- `[gap]` **A pig on its feet that steps into one in the air** gets no answer out of
  that one here. In the exe the step meets it when it was built the earlier of the two
  (0x40736B..0x407395), and the one in the air answers by its own arm, the class being
  of its own velocity, not turned over: falling flatter than 45 degrees, or level, it is
  not hurt. `movement/pig-onhit.md`; senyaak/pigs-of-worldwar#1652.
- `[exe]` **Two pigs in the air push each other** as two bodies of the same mass
  (0x411D24..0x41204B). Neither is thrown off the other and neither loses the point:
  that needs the one below not to be in the air (0x479AD4). The later built of the
  two tests the pair (0x406F2F..0x406F3D). Meeting at over 250 a frame, and not
  grazing, both thrown ones are hurt, each by its own arm (0x4776E5..0x477713).
- `[exe]` **Two pigs that touch are a contact every frame of 40 ms**, not once as they
  meet (0x407880), and a contact moves neither: they overlap until their speed parts
  them.
- `[exe]` **Two thrown pigs that touch each other land as one alone does.** The same
  sweep that finds the pigs asks the ground last, every frame a pig is up (0x416896,
  0x4076E6), and its contact is taken first (0x409D24..0x409D37). Two that do not close
  leave each other's speed alone (0x411E94..0x411EA3), so on free ground each arrives
  under 25 and settles (0x4711D8, 0x471350), a dead one too. The exe has no hang here.
  In the remake a contact therefore never cuts a frame of the flight short (`knock` in
  `lib/game/locomotion.ts`; #1736, R7 of `unit/pigLandsOnPig.spec.ts`).
- `[gap]` **Each flight counts its frames from its own launch**, at the engine's sixtieth,
  where the exe steps every body in one frame (0x4167DD..0x4168CE). So two pigs thrown
  at different steps meet partway through a frame of each, and the impulse turns the
  rest of that frame's move; the exe moves them by it from the next frame. And a pig
  that has just bounced off the ground meets the other with its speed after the bounce,
  where the exe takes both contacts' speeds before either is answered (0x407A44,
  0x407808).
- `[exe]` **A bullet's knock is an add along the round's own line — and
  pellets STACK.** `Pig::HitByProjectile` ADDS (0x4A9260 fadds at
  0x4A9386..0x4A939E, never sets) 48 along the projectile's own launch pitch
  and bearing, `[proj+0x90]` and `[proj+0x94]` (0x478AA1,
  `weapons/fire/hit-by-projectile.md`) — kind 0x12 adds 6 a pellet
  (0x478A99, `Projectile.shove`), so a full shotgun volley accumulates to 60.
  That 6 is kind 0x12's alone (0x478A92): the super shotgun, skill 13, is
  kind 0x13 and adds the ordinary 48 a pellet, so its full volley
  accumulates to 480. A level shot knocks level. 0x4A9260 has no physics
  gate, so a standing pig takes the write, and a pig not already falling is
  knocked down (0x478AA6..0x478AC4: 0x470C70, state 5, its body back in the
  world, then clip 39); one FLYING already keeps its clip and takes the speed
  alone (0x478AAE; `fling` in `lib/game/battle/flight.ts`).
  On the ground that is a FLYING pig's contact
  (`movement/landing.md`, `fly` in `lib/game/locomotion.ts`): an arrival of
  48 is over the 25 that settles, so the body skims on along the line and
  stops once under it — on the gun bench a rifle round moves the dummy about
  200 units, a full machine-gun burst about 4100, and a full super shotgun
  volley's 480 meets the ground over the landscape's 200, so the dummy takes
  the fall arm's 508/128 on top of the volley's 30 (`movement/falling.md`,
  0x477282; measured on the same bench). Each hit's knock goes ON
  TOP of the speed the body has when it lands (`Knock` in `lib/game/bullets.ts`, the body's
  motion read through `Battle.motion`): a volley's pellets land with no
  frame between them and sum, and a burst's later round adds its 48 to
  whatever the flight has made of the earlier ones by then
  (`weapons/fire/burst.md`, [weapons/bursts.md](weapons/bursts.md)). The exe's knock ladder is real and holds here: melee
  per-weapon 75..200 (knife 125, `melee.ts`), super shotgun volley up to
  480, shotgun volley up to 60,
  single bullet 48 — "нож сильнее дробовика" is the original's own
  arithmetic, not a bug. Do not tilt a round's knock up off its line, and do
  not make a round's fling replace the speed the body has.

- **DAMAGE THROWS — in the EXE, from ANY damage — and the blast throw is
  READ: `weapons/fire.md` §"phantom sweep". GREP THE DISASM REPO BEFORE
  CONCLUDING.** The mechanism is the effect's own one-shot world sweep
  (0x409EF0), writing body velocity directly and bypassing both impulse
  primitives: sphere of the whole RANGE centred on the blast (128 above
  it is where its second sight line starts, `weapons/fire/blast-sight-rays.md`,
  0x409F7E..0x409FA8),
  impulse `strength · (1 − 3d/4R)` along centre→body (25% at the rim),
  its VERTICAL REPLACED by twice that whatever the bearing
  (`weapons/fire/blast-push-projectile.md`, 0x40A82A), **divided by the
  body's mass (a pig's is 30)**, plus a
  coin-flip spin; `strength` is the effect's own field (weapon-row FORCE:
  grenade 2600, TNT 6500; the land death 3250) and does NOT scale with
  damage. Gas/fire/heal are built with the impulse flag off — damage, no
  throw. That section already existed when a later session read the OnHit
  arm alone, concluded "the death blast throws nobody", reported it to
  play — who had to correct it, "есть в екзе отброс!" — and a fresh pass
  re-derived the whole chain before the duplicate was caught. TWO lessons,
  both permanent: an arm without the impulse call only means the throw
  lives elsewhere; and the notes repo is searched FIRST — the answer was
  already written down. **The remake now uses those numbers**: play measured
  the old damage-scaled model in the one unit that shows — "граната
  откидывает через чур далеко, раза в 3-4 дальше чем надо" — and a throw is
  ballistic, so 180 a frame against the exe's 86.7 is 4.3 times the ground.
  `flingSpeed(force, share)` in `lib/game/blast.ts` is `force × share / 30`,
  the share the sweep's own falloff from the burst with no core
  (`sweepFalloff`, `lib/game/blastPush.ts`; [weapons/blast.md](weapons/blast.md));
  `Lob.force` is row +0x08. The DIRECTION is the exe's too (`blastThrow`,
  `lib/game/blast.ts`): across along the bearing, up a flat twice the push,
  so a blast never throws a pig down ([weapons/blast.md](weapons/blast.md)).
  **A force of 0 throws nobody**, which is how the gases and the medicine ball
  are built — the shove no longer rides the damage, so a weapon that heals
  cannot shove.
