# A crate dropped, and a crate thrown by a blast

A pickup — a weapon or health crate, an empty one, a promotion point, a drum —
lies asleep where it was made until a blast, or the wreck of an ambient airship
([ambient-airship.md](ambient-airship.md)), wakes it. From then on it is a moving
body. The build is `lib/game/sweptPickups.ts` (whom a blast throws),
`lib/game/wokenCrates.ts` (the flight and where it ends),
`lib/game/crateWorld.ts` (what is round it) and `lib/game/propBody.ts` (the
body's step, the one a breakable knocked loose takes, [loose-scenery.md](loose-scenery.md)).
Specs `unit/sweptPickups.spec.ts`, `unit/thrownCrate.spec.ts`,
`unit/ambientWreck.spec.ts`, `e2e/002/thrown-crate.spec.ts`.

## How a dropped crate comes down

A crate, or a medal, the battle sends down under a canopy: from 2560 over its spot
([objectives.md](objectives.md)), from 3072 over what signalled for one the map's
script places. `weapons/jetpack-shove-airborne.md` § 3 in the disasm repo;
`lib/game/airDrop.ts`, `unit/crateCanopy.spec.ts`, `e2e/002/crate-canopy.spec.ts`.

- `[exe]` **Its canopy lasts 45 frames** (0x464501, 0x466152): it starts from
  rest, and when the canopy goes it has come 673 units and is doing 25.5 a frame. A
  pig's lasts to the ground.
- `[exe]` **Then it falls under plain gravity**, 10 a frame squared, with no canopy
  (0x464D18 → 0x466170): a fall of 2560 takes 64 frames, 2.56 s.
- `[gap]` A crate the battle makes on the ground starts 2560 over the ground
  (0x464532), its centre and all, so a CRATE1 falls 2464 and is down on frame 63.
  Here it starts 2560 over its resting centre, one frame longer: #1690.
- `[exe]` **The canopy goes as any breakable does**, in effect 0x3E and no sound, at
  its own spot (0x4A8985 → 0x48D909).
- `[exe]` **It is still parachuting after that**, until its first touch of anything
  (`[crate+0x84]`, `parachuting`): the ground (0x4662EE), a pig, a round, a blast
  (0x4665B1). That touch ends the canopy if it still has one, puffs effect 6
  (0x4663CD, 0x46661E) and thuds, `I_PICKUP` at 30/100 at the crate (0x4663F2,
  0x466649; `lib/game/darkPuff.ts`, [effects.md](effects.md)). It does so once: a crate touched on its way lands with no puff and no
  thud.
- `[exe]` **A pig that touches it while it is parachuting is handed it whatever it
  carries** (0x466690); after the first touch a full kit gets nothing, as on the
  ground.
- `[gap]` It turns 0x40 a frame about the vertical until that touch (0x464C16). Here
  it comes down without turning: #1690.

## Who is thrown, and how hard

`weapons/fire/phantom-sweep.md` in the disasm repo.

- `[exe]` **A blast throws every pickup its sphere touches that has no canopy
  over it** and whose centre one of the two sight lines reaches: the gate reads
  `[obj+0x89]` (0x40A2C8), the wake is 0x40A309. One still under its canopy stays
  as it is; one whose canopy is gone is thrown out of its fall, with the puff and
  the thud if that is its first touch. The gate has a
  defect of its own ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **The push is the blast's force at that distance over 60**, the
  pickup's mass (0x46438B): along the bearing across, and twice as much up
  whatever the bearing (0x40A500). It is added to the speed the crate has
  (0x40A41A), so a second blast adds to the first. It gives no spin and draws no
  random number.
- `[exe]` **A gas and a heal neither wake a crate nor push it** (ids 0x5D..0x60,
  0x489AAA). Any other blast wakes it, one with no force too. What a blast takes off
  it is [pickup-damage.md](pickup-damage.md)'s.
- `[exe]` **A wreck's crate is passed by until it has touched something**
  (0x49AFDC, cleared at 0x466530 and 0x4662E5).

## How it flies and where it ends

- `[exe]` **It falls as any loose body does**, under gravity's 10 a frame squared,
  losing a 128th of its speed a frame (0x410DE0). It turns only once something it
  hit has turned it.
- `[exe]` **The first touch of the ground stops it dead** (0x466407, 0x46640E;
  `objects/pickup-height.md`): no bounce, no slide, no sound, no dust. It lies as
  it came down, its deepest corner 1 to 2 under the ground.
- `[exe]` **In water it splashes and sinks**, and after 25 frames is gone
  (0x46642F..0x4664C6, 0x464956). On a shore both must be water, or it stops dead
  as on the ground: the tile under its centre, by its type (0x46621E..0x46629E), and
  the point it touched, by the art. `[gap]` In a death match it comes back some
  turns later (0x464947..0x46497D, `objects/vehicle-touch.md` § Gone, or back);
  here it is gone there too: #1653.
- `[exe]` **A pig it runs into takes it**, whoever's turn it is, as if it had
  walked into it (0x4664F0, `objects/vehicle-touch.md` § On the ground). One with
  a full kit does not, and the crate comes off it: on its feet it is a wall, in the
  air it takes its half of the blow, the crate's 60 against its 30, and hears of it
  as of any object it flies into (0x40FA10, `movement/prop-meets-pig.md`;
  `lib/game/battle/loosePigs.ts`).
- `[exe]` **Off anything else at rest it hardly bounces**: its pair is friction
  0.6 and restitution 0.1 (0x46445C..0x46448E), a prop, another pickup or a
  vehicle answers with that same pair and a building with its own. On a roof it is
  put to sleep where it lies, after thirteen quiet steps running (0x4154C4..0x4154DA).
- `[exe]` **It is held on the map's lines** at x ±12288 and z −12288 on every
  frame it is awake, its speed left alone (0x464ADC..0x464B60,
  `objects/pickup-bounds.md`). **Past z +12288 it is put on the opposite edge**, at z
  −12288, its x, its height and its speed as they were, and flies on from there
  (0x4651A9..0x4651BF): a defect of the exe ([exe-fixes.md](exe-fixes.md)). A wreck's
  crate too. Past ±15871 it goes up instead
  ([pickup-damage.md](pickup-damage.md) § Past the outer line).
- `[exe]` **The turn waits for it**, flying (0x415428) and sinking (0x4648F2).
- `[exe]` **A pig takes it when the two boxes meet, up and down as well as
  across** (0x402610, `movement/collision-box.md`; the pig's reaches 320 over its
  feet, 0x466F19): one that lies on a roof is taken from the roof, never from the
  ground under it. `reached` in `lib/game/pickups.ts`, the same for a crate no
  blast has moved. `[gap]` The computer's walk still goes to a crate by where it
  lies across the ground: #1655.
- Wherever it lies is where everything else has it: what a pig walks into, the
  computer's search and its collision copy (`ObstacleField.changes`), the
  dashboard's marker, 34 HOMING MISSILE's snap. `[play]` The proving ground's
  taken crate comes back where the map put it, thrown or not
  ([proving-ground.md](proving-ground.md)).

## Where a crate the battle makes is born

- `[exe]` **With its centre at the pig's body centre**, 160 over the soles, its
  bottom 64 over the ground, asleep: it hangs there until something wakes it
  (`objects/pickup-height.md` § The height; 0x4684F7 a land death's, 0x496F65 the
  skip-turn ladder's). `Scenery.handOut`; `unit/skipLadder.spec.ts`. A land
  death's crates are thrown at once by its own blast ([remains.md](remains.md)).
- `[exe]` **It is turned about the vertical by the angle its maker hands it**
  (0x46443A..0x46444D; `skills/crate-makers.md` § How a crate is turned at birth):
  a land death's four by the bearing each lies at from the body, none, a quarter, a
  half and three quarters (0x4684DA), so the second and the fourth lie crosswise;
  every other one the battle makes by 0. The art, the box and the flight all take
  it. `unit/thrownCrate.spec.ts`, `e2e/002/thrown-crate.spec.ts`.

## Not built yet

- `[gap]` The skip-turn ladder's crate does not hang at the pig in the exe: it is
  lifted 2560 over it and let down by parachute at the top of the same turn, the
  camera on it (0x496FC8, 0x46450D, 0x497376; `skills/crate-makers.md` § The
  skip-turn ladder): #1666.
- `[gap]` A vehicle it runs into takes it for the pig aboard or blows it up: #814.
  Until then the vehicle is a wall.
- `[gap]` Another body that is awake is passed through: a loose piece or a second
  crate (#1345), a projectile (#929).
- `[gap]` A pig under a canopy is passed over (#1586).
- `[gap]` A blast that touches a crate under its canopy cuts the canopy, as any
  touch does (0x4665B1..0x4665CE, `objects/vehicle-touch.md`). Here it does not:
  #1631.
- `[gap]` What stood on it when it was woken is not told (0x4A9800): #939.
