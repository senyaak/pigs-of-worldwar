# A crate dropped, and a crate thrown by a blast

A pickup — a weapon or health crate, a promotion point, a drum —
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
- `[exe]` **A pig or a vehicle in its way ends it** (0x4665B1..0x4666C7): § Who takes it.
- `[gap]` It turns 0x40 a frame about the vertical until that touch (0x464C16). Here
  it comes down without turning: #1690.

## Who is thrown, and how hard

`weapons/fire/phantom-sweep.md` in the disasm repo.

- `[exe]` **A blast throws every pickup its sphere touches that has no canopy
  over it** and whose centre one of the two sight lines reaches: the gate reads
  `[obj+0x89]` (0x40A2C8), the wake is 0x40A309. One still under its canopy is not
  thrown; one whose canopy is gone is thrown out of its fall, with the puff and
  the thud if that is its first touch. The gate has a
  defect of its own ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **One under its canopy loses it**, a frame after the blast, with the puff and the
  thud, and falls the rest of the way under plain gravity: the contact is queued ahead of
  the gate (0x40A296) and is a touch like any (0x4665B1..0x466649). **A gas and a heal do
  the same**, round a corner too, their sweep asking no sight line (0x40A12B, 0x489AAA). A
  drum's goes as a crate's. `unit/touchedUnderCanopy.spec.ts`.
- `[exe]` **The push is the blast's force at that distance over 60**, the
  pickup's mass (0x46438B): along the bearing across, and twice as much up
  whatever the bearing (0x40A500). It is added to the speed the crate has
  (0x40A41A), so a second blast adds to the first. It gives no spin and draws no
  random number.
- `[exe]` **A gas and a heal neither wake a crate nor push it** (ids 0x5D..0x60,
  0x489AAA). Any other blast wakes it, one with no force too. What a blast takes off
  it is [pickup-damage.md](pickup-damage.md)'s.
- `[exe]` **A wreck's crate is passed by until it has touched something**
  (0x49AFDC, cleared at 0x466530 and 0x4662E5), a thrown lob among the rest.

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
  the point it touched, by the art. In a death match it comes back some
  turns later (0x464947..0x46497D; [death-match.md](death-match.md) § The pickups).
- `[exe]` **A pig it runs into takes it**, whoever's turn it is, as if it had
  walked into it (0x4664F0, `objects/vehicle-touch.md` § On the ground), and **a vehicle
  blows it up or takes it for the acting pig aboard**
  ([vehicles/hull-and-crates.md](vehicles/hull-and-crates.md)). A pig with
  a full kit does not take it, and the crate comes off it: on its feet it is a wall, in the
  air it takes its half of the blow, the crate's 60 against its 30, and hears of it
  as of any object it flies into (0x40FA10, `movement/prop-meets-pig.md`;
  `lib/game/battle/loosePigs.ts`).
- `[exe]` **Off anything else at rest it hardly bounces**: its pair is friction
  0.6 and restitution 0.1 (0x46445C..0x46448E), a prop or another pickup answers with that same pair and a building with its own. On a roof it is
  put to sleep where it lies, after thirteen quiet steps running (0x4154C4..0x4154DA).
- `[exe]` **It is held on the map's lines** at x ±12288 and z −12288 on every
  frame it is awake, its speed left alone (0x464ADC..0x464B60,
  `objects/pickup-bounds.md`). **Past z +12288 it is put on the opposite edge**, at z
  −12288, its x, its height and its speed as they were, and flies on from there
  (0x4651A9..0x4651BF): a defect of the exe ([exe-fixes.md](exe-fixes.md)). A wreck's
  crate too. Past ±15871 it goes up instead
  ([pickup-damage.md](pickup-damage.md) § Past the outer line).
- `[exe]` **A thrown lob pushes it**, whatever woke it and for as long as it is in the air,
  and comes off it itself (0x413160; [shell-contacts.md](weapons/shell-contacts.md)). A crate
  or a drum still under its canopy loses that first (0x4665B1..0x466649). `pickupsMetByLob` in
  `lib/game/battle/lobbedThing.ts`, `unit/lobThing.spec.ts`.
- `[exe]` **The turn waits for it**, flying (0x415428) and sinking (0x4648F2).
- Wherever it lies is where everything else has it: what a pig walks into, the
  computer's search and its collision copy (`ObstacleField.changes`), the
  dashboard's marker, 34 HOMING MISSILE's snap. `[play]` The proving ground's
  taken crate comes back where the map put it, thrown or not
  ([proving-ground.md](proving-ground.md)).

## Who takes it

`skills/full-kit-crate.md`, `objects/vehicle-touch.md`. `collect` and `metInPassing` in
`lib/game/scenery.ts`, `lib/game/fallingCrates.ts`; `unit/cratesMet.spec.ts`,
`e2e/002/full-kit-crate.spec.ts`.

- `[exe]` **A pig takes it when the two boxes meet, up and down as well as
  across** (0x402610, `movement/collision-box.md`; the pig's reaches 320 over its
  feet, 0x466F19): one that lies on a roof is taken from the roof, never from the
  ground under it. `reached` in `lib/game/pickups.ts`, the same for a crate no
  blast has moved. `[gap]` The computer's walk still goes to a crate by where it
  lies across the ground: #1655.
- `[exe]` **A pig in the air takes the crate it flies through**, whoever's turn it is and
  whatever threw it (0x466825, 0x4668AD): a blast, or the hop out of the very crate it stands
  in ([turns.md](turns.md)). `lib/game/battle/crateMeeting.ts`. One with fifteen skills that
  touches the crate's top at under 25 a frame comes to rest on it (0x4711D8). `[gap]`
  Otherwise it flies on as if nothing were there, where in the exe a pig that comes at a face
  bounces off it, taken or not (0x411620, `movement/pig-contact.md`): #1226.
- `[exe]` **On the ground a pig with fifteen skills takes no weapon crate**, not even of a
  skill it holds: only the slots are counted (0x466851). The crate stays, with no line and
  no sound (0x466880). A health crate it takes all the same (0x466860), and a promotion
  point too, unless it is a computer's pig (0x466865..0x466878).
- `[exe]` **One coming down is taken at the touch, over the pig's head**, whoever's turn it
  is (0x466690): the step pairs what moves with whatever its box touches
  (`movement/pairing.md`). Its first touch since it was sent asks nothing of the kit and the
  crate is gone; one a round or a blast has touched on its way is asked for as on the ground
  (0x4665B1).
- `[exe]` **A full kit that gets one out of the air is told "too many toys", with the
  "oww"**: with no slot for it, when nothing is given (0x465787), and after a stack onto a
  slot it holds as well, a defect of the exe (0x46577B → 0x46584A;
  [exe-fixes.md](exe-fixes.md)).
- `[exe]` **The computer prices a crate by nearness and kind and never asks the kit**
  (0x442F35..0x442FFB, `ai/scorer-arms.md`; `lib/game/cratePrice.ts`), so a computer's full
  pig plans for a crate it cannot take, here as there.
- `[gap]` The bar gives the weapon's whole count after a stack, the exe the crate's own
  (0x465667, 0x465688), and the whoop comes here with a health crate and onto a slot without
  limit too, where the exe has none (0x4659D0, 0x4656EC..0x465755). No issue yet.
- `[gap]` The crate a full pig bumps stands in its way in the exe; here the pig walks
  through it: #1226. A pig walking home passes one by: #1589.
- `[gap]` A building, a prop or another crate under one coming down ends its canopy in the
  exe (0x4665B1..0x466663) and the crate falls onto it; here it comes down through it to its
  own spot, and past a pig that is refused it. No issue yet; the landing is #1465.

## Where a crate the battle makes is born

- `[exe]` **With its centre at the pig's body centre**, 160 over the soles, its
  bottom 64 over the ground, asleep: it hangs there until something wakes it
  (`objects/pickup-height.md` § The height; 0x4684F7 a land death's).
  `Scenery.handOut`. A land death's crates are thrown at once by its own blast
  ([remains.md](remains.md)).
- `[exe]` **The skip-turn ladder's is lifted 2560 over that centre and let down by
  parachute** at the top of the same turn, the camera on it (0x496F65, 0x496FC8,
  0x46450D, 0x497376; `skills/crate-makers.md` § The skip-turn ladder), as a map's
  crate with a number is ([counted-crates.md](counted-crates.md)). The pig under it
  has it at the touch. `Scenery.handDown`; `unit/skipLadder.spec.ts`,
  `unit/countedCrates.spec.ts`, `e2e/002/skip-ladder.spec.ts`.
- `[exe]` **It is turned about the vertical by the angle its maker hands it**
  (0x46443A..0x46444D; `skills/crate-makers.md` § How a crate is turned at birth):
  a land death's four by the bearing each lies at from the body, none, a quarter, a
  half and three quarters (0x4684DA), so the second and the fourth lie crosswise;
  every other one the battle makes by 0; a map's own by its record's field 5
  ([walls-and-slopes.md](walls-and-slopes.md)). The art, the box and the flight all
  take it. `unit/thrownCrate.spec.ts`, `unit/pickupTurn.spec.ts`,
  `e2e/002/thrown-crate.spec.ts`.

## Not built yet

- `[gap]` Another body that is awake is passed through: a loose piece, a second
  crate or a vehicle in the air (#1345), a projectile but a thrown lob
  (#929; [shell-contacts.md](weapons/shell-contacts.md)).
- `[gap]` A pig under a canopy is passed over (#1586).
- `[gap]` What stood on it when it was woken is not told (0x4A9800): #939.
