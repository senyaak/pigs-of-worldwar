# A vehicle against a crate

`[exe]` throughout, `objects/vehicle-touch.md`; `lib/game/battle/hullCrates.ts` and
`lib/game/crateBlast.ts`, pinned by `unit/hullTouches.spec.ts`.

- **The touch is the hull's own**: every gather of a vehicle's hands over the crate it
  found (0x49E913), a driven hull's, a settling one's or one's thrown in the air. The
  frame is taken back as for any solid ([hull-and-world.md](hull-and-world.md)), and as
  no crate outlives the touch (0x466782) the hull drives on at the next. It takes no
  damage from the touch itself.
- **The acting pig takes it if the hull's own list holds it** (0x49A680, `[veh+0x80]`),
  whoever's the hull is and whoever plays the pig. The list has it from the first frame
  of its climb in (0x469FBA), so a hull thrown into a crate under a climber, by a pig
  walking home (0x47740A), takes the crate for it. A weapon goes into the PIG's fifteen
  slots, not onto the vehicle's menu; a health crate heals the pig and not the hull; a
  promotion point is the pig's (0x4668AD → 0x465420).
- **With fifteen skills it blows up instead** (0x466851..0x466888): any weapon crate,
  one of a skill the pig holds and one with nothing written in it included, as the kind is asked and not
  what is in it, and with no line about too many toys. A health
  crate is taken all the same, and so is a promotion point, but for a computer's pig.
- **With the acting pig not on that list it blows up** (0x466808..0x46682F).
- **A drum always does** (0x46691B).
- **A crate on the move that meets a hull is the same touch** (0x4A8955): one coming
  down, one a blast has thrown, a downed airship's. Parked, with the acting pig elsewhere,
  it blows up against it (0x4666C7, 0x46682F); with that pig aboard it is the pig's, or
  blows up with fifteen skills as above. The ambient airship is such a vehicle, with nobody
  aboard. `lib/game/fallingCrates.ts`, `lib/game/wokenCrates.ts`, `unit/cratesMet.spec.ts`.
- **Under its parachute the slots are not counted** (0x4665B1..0x4666BE): the touch
  puffs and thuds as anybody's does, the pig on the list gets the hand-over, and the
  crate is gone even if a full kit had no room for it, or had, and is told it had none
  ([../exe-fixes.md](../exe-fixes.md)).

## A drum under its parachute

`[exe]` `objects/vehicle-touch.md` § Under its parachute; `lib/game/drumToss.ts`,
`unit/touchedUnderCanopy.spec.ts`. A drum comes down in a death match and when a map gives it
a number ([../counted-crates.md](../counted-crates.md)).

- **Its first touch by a pig or a vehicle tosses it** (0x466747..0x46677D): the canopy goes
  with its puff and its thud, as at any touch, then it is sent off at 128 a frame, 45° up, a
  random way, and rings, `I_METAL` at 40/100. The speed it came down at is gone.
- **Then it is as on the ground**: a vehicle blows it up where they met (0x46691B), a pig
  does nothing more to it (0x466913).
- **A pig walking home takes a point off it too** (0x47752F), and a drum left under one is
  lit ([../pickup-damage.md](../pickup-damage.md)).
- **A blast's touch does not toss it** (0x46664E..0x466663): it loses the canopy, falls, and
  takes the blast's points ([../thrown-crate.md](../thrown-crate.md)).

## The blast

0x465200. It is nobody's, so nobody is credited with what it kills, and the hull is in
its reach like anything else; the pig inside is not.

| what | effect | radius | force | points |
| - | - | - | - | - |
| any crate, a promotion point | 0x57 | 1024 | 1600 | 30 |
| `DRUM` | 0x59, the TNT's | 2048 | 2400 | 75 |
| `DRUM2` | 0x5E, one poison cloud | 512 | 0 | 15 |

- A crate's noise is `E_1` at 80; a drum's, of either kind, `E_1` at 100 and `BG_GAS` at
  50 over it, each a little off in pitch (0x4653BC, 0x46535F, 0x4653DC).
- It hurts the crates and the drums near it, which is how one sets off the next
  ([../pickup-damage.md](../pickup-damage.md)); a `DRUM2`'s cloud does not.
- **The turn goes on through it**: no weapon was used, so no wait follows one
  (`unwatched` on the bus's `blasted`). A building or a hull it wrecks begins the
  remake's own beat, as a mine's does.
- The cloud pays a pig once an attack, whoever's cloud paid it first, a canister's
  included: the mark is on the pig ([../weapons/gas.md](../weapons/gas.md)).
- `[measured]` No shipped `DRUM` or `DRUM2` waits on a script command (the POGs' field 16
  on), so none comes down under a parachute there.

## Open

- `[gap]` A crate thrown at a hull that is itself in the air passes through it: #1345.
- `[gap]` A drum that runs into a pig walking home by its own step is sent off at 64 a
  frame away from the pig instead of by its own toss (0x4A8B4C, 0x47751F,
  `movement/walk-contacts.md`). Here every touch counts as the pig's: #1589.
