# Knocks, throws and pig-to-pig contact

- `[exe]` **A PIG IS NOT A WALL IN THE AIR — a body in flight BOWLS IT OVER.**
  Two pigs briefly inside one another during a flight is not a collision bug.
  `withPigs` is the WALKING test; the exe has no wall for a flight at all — a
  pig in the air is a rigid body in the physics world, and its contact with
  another pig throws THAT one: `0x4A9100(0x40, 0x200, own heading + (rand &
  0xFF), 0)` at 0x477842, reached from either airborne regime (the plain fall
  `[pig+0x1FD]` and the FLYING `[pig+0x21C]`), gated on the other body being
  type 0x1357. `BARGE_SPEED` in `lib/game/tumble.ts`, 960 a second against the
  2700 a core hit throws; the map's objects keep their boxes. **The two cannot
  both be there** — a flight held off at the other's box can never reach a
  contact tested at the same distance, which is what the first build measured.
  It covers the pig's own JUMP as much as a knock: same call, same contact.
  **Two things about it are `[CHECK — remake]`, and both are the same trap.**
  The whole prologue arm at 0x477390 is untranscribed, so neither is a
  reading — and each is the half that keeps a blast's knock rather than eating
  it. (1) The contact fires ONCE as the bodies meet, keyed by the PAIR and not
  by direction: keyed by direction, a body flung at 2700 is shoved back at 960
  the next frame. (2) **Only a body ON THE GROUND is bowled over.** One blast
  throws everything in reach the same way at the same instant, so the bodies
  leave together and overlap on the way out; with airborne victims in, whichever
  was stepped first cut the other down to 960 — measured, on
  `002/knockback.spec.ts`, 420 units of travel where the arithmetic wanted 486.
  Both are pinned in `e2e/002/tumble.spec.ts`.
  A pig walking home is met otherwise: it throws the one in flight ([map-limit.md](map-limit.md)).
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
