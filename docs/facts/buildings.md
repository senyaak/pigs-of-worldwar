# Buildings

- `[exe]` **TWO of the six buildings are HOSPITALS, and the tent a player
  meets first is not one of them.** A pig that spends its turn INSIDE one is
  paid in its next, when the card is over ([turns.md](turns.md)): `M_TENT1`
  fifty points, `M_TENT2` the whole deficit, everything else nothing —
  `Pig::PerTurn` (0x4703A0) into 0x470340, which asks the building through
  0x43F930, a six-way jump on kind − 1. The manual says the same in words. **`TENT_S` and `SHELTER` pay NOTHING**, which
  is why TRENCH's two tents look broken and are not: they take the shelter's
  arm. The heal comes BEFORE the poison's ten in that routine, and takes the
  poison off (0x4680A6): a poisoned pig in either tent pays no ten and does not
  die of it, one exactly at its ceiling too, which a heal of nothing cures
  (0x467FDD..0x467FE9). One a health crate took over its ceiling is not healed
  (0x47036B, 0x47037A), stays poisoned and pays. `unit/turnPass.spec.ts`;
  `lib/game/buildings.ts` (`buildingHeal`),
  `indoors.turnStarted`; the first reachable one in the campaign is a MASH tent
  on SNIPER, position 8.

## A pillbox's magazine

`lib/game/buildings.ts` (`buildingMagazine`), `lib/game/magazine.ts`; spec
`unit/pillboxMagazine.spec.ts`.

- `[exe]` **A PILLBOX is built with three rounds of 45 HEAVY M-GUN and three
  of 46 FLAME THROWER**, in that order (`weapons/emplaced.md` § Where the two
  skills come from; `weapons/artillery.md` § The gun owns the shells, 0x43F439).
  No building gets an unlimited cell.
- `[exe]` **The rounds are the building's, not the pig's.** Sat in a pillbox,
  a pig's menu is the pillbox's two cells, then its own 57..59, then SKIP TURN
  (`skills/menu.md` § The builder, 0x468CA0). Each press fired from the seat
  takes one round off the pillbox's cell (`Pig::Attack`'s spend, the
  building's arm 0x469857), so what one pig fires is gone for every pig that
  climbs in after; another pillbox still has its own.
- `[exe]` **A spent cell stays on the menu with nothing in it**, and SELECT
  refuses it (0x469894; `skills/menu.md`, 0x468C74, 0x493333) — the same as a
  tank's ([vehicles/magazine-and-eject.md](vehicles/magazine-and-eject.md) § A tank's magazine).

## A big gun's shells

`lib/game/buildings.ts` (`buildingMagazine`), `lib/game/grenade.ts` (the rows
of 39..44), `lib/game/gas.ts` (41's stream), `lib/game/lobs.ts`
and `lib/game/mines.ts` (40's mines), `lib/game/droplet.ts` (42's droplets),
`lib/game/barrel.ts`; specs `unit/bigGun.spec.ts`, `unit/mineShell.spec.ts`,
`unit/gasShell.spec.ts`, `unit/fireRainShell.spec.ts`,
`unit/heavyShells.spec.ts`. The reading is `weapons/artillery.md`, read
whole, for 40 `weapons/cluster.md` § 40 ARTILLERY CLUSTER, and for 42
`weapons/fire/on-hit-body-switch.md`.

- `[exe]` **There is no called-in artillery.** Skills 39..44 are the six cells
  of the BIG_GUN's own magazine: 39 LONG RANGE SHELL ×3, then one each of 40
  MINE SHELL, 41 GAS SHELL, 42 FIRE RAIN SHELL, 43 1000 LBS SHELL and 44 SHOCK
  SHELL (the constructor's arm, 0x43F4B1). No class kit carries them and no
  shipped crate hands one over; the gun is the only source. All six are
  built, each drawn in flight as `WE_REMO`
  ([weapons/projectile-models.md](weapons/projectile-models.md)).
- `[exe]` **The shells are the gun's**, like a pillbox's rounds: its cells come
  first on the menu of the pig inside, then the pig's own 57..59, then SKIP
  TURN (0x468CA0), and a shot takes one off the gun's cell (0x469857), so the
  next pig to climb in finds what the last one left.
- `[exe]` **39..44 are fired from the seat and nowhere else.**
  Their arm opens on `[pig+0x170]` (0x47B456, and 40's twin 0x47B521): on foot the
  press does nothing, as with the pillbox's two. In the seat it charges the power gauge (record +0x14) and
  leaves at `speed × charge` like the bazooka.
- `[exe]` **The aim is the barrel's**, level to 45° up and never below
  (`Building::ChangeAim`, 0x440221), and taking the shell up lifts the barrel
  to 45° at once (0x469281). The shell is born at the barrel's tip, 819 units
  down BIGBAR (0x47A173 → 0x43EC90), and leaves along the gun's heading at the
  barrel's elevation (0x47A16F, 0x46A960), whichever way the pig faces.
- `[exe]` **The shell is sixty points over a 2048 field**, force 3900, speed
  500 at full charge, and goes off on whatever it touches after five frames
  of arming (row 6 of 0x4C2030). It bursts as effect 0x4E, the bazooka's row-1
  smoke (0x434865), with `E_1000P` (0x434D67); it leaves with `L_ARTIL`
  (0x47B499).
- `[exe]` **The GAS SHELL streams poison all the way.** Row 4 of 0x4C2030:
  speed 300, fifteen points, contact after two frames, and a second FIRE press
  sets it off in the air (+0x1D = 1, 0x4C20ED), which 39's does not. From frame
  15 of its flight it lets a green 0x5E cloud go every 5th frame with the
  POISON canister's own numbers (the arm 0x4366D6 reads kind 28's row
  hard-wired, 0x4C2494), BG_GAS starting with them, so each cloud reaches as
  far as a canister's. Where it lands it lets one more go off its own row, 2048
  of reach, with the shells' `E_1000P` (0x4344F4 → 0x434D67) and no blast. The
  touch is the canister's: fifteen flat once per throw, the sneeze and the
  poison bit ([weapons/gas.md](weapons/gas.md)). It lays no trail (the map at
  0x436D68 gives kind 4 the exit). It leaves with `L_ARTIL`, like 39.
- `[exe]` **The MINE SHELL lays a minefield nobody owns.** Row 7 of 0x4C2148:
  speed 300, contact after five frames, and a second FIRE press sets it off in
  the air (+0x1D = 1). Where it goes off it blasts for **twenty-five points**
  over 1024, force 3900, as effect 0x4F, the grenade's row-0 fireball, with
  `E_1000P` (0x434908, 0x434934). Then it lets go **five MINE-LAYERS**, id 426,
  kind 38 — the projectile skill 35 lays: four round the shell's own heading a
  quarter turn apart, 48.3° up at a slow 64 a frame, and one straight up at 16
  a frame that drops back on the spot, each born 128 above the one before and
  every one with no owner (0x4348B4, 0x434999..0x434B5B). Each lays the
  rocket's trail the shell hangs on it (0x434A99, 0x434BBD) up to its first
  touch ([weapons/trails.md](weapons/trails.md)), wears `WE_APMIN`,
  and stops dead on the first thing it touches: seated on the ground, or left
  on top of a pig or a box it came down on (0x437FA5, 0x4384DF); in water it
  sinks with no blast (0x437C8C), under its "!" if that was up
  ([weapons/projectile-mark.md](weapons/projectile-mark.md)). 25 frames after
  its birth it clicks and shows "!" (0x43699D), in the air or on the ground;
  one still in the air when the first of them lies still can be refused there
  ([weapons/laid-charge.md](weapons/laid-charge.md)). From there it is a laid
  MINE like a sapper's: at the turn's end it becomes its tile's mine, live for
  anyone who treads there, or — a pig within a tile, a tile already mined,
  water, or more than 0x20 off the ground, as one left on a pig or a box is
  (0x436F25..0x436F4D) — it goes off where it lies for twenty
  (`weapons/mines.md` § When it becomes the ground). It leaves with `L_ARTIL`
  (0x47B562).
- `[exe]` **The FIRE RAIN SHELL rains eight burning droplets.** Row 5 of
  0x4C20F8: speed 300, **twenty points** over a 2048 field, force 2600,
  contact after two frames, and a second FIRE press sets it off in the air
  (its row's hand-detonate byte, 0x4C2115). Where it goes off it blasts as effect 0x4D, the
  bazooka's row-1 smoke (0x434595), with `E_1000P` at 100 and a pitch of
  0x54 + (rand & 0x20) (0x4345B9..0x4345CD), and then lets go **eight
  fire-rain droplets** ([weapons/fire-rain-droplet.md](weapons/fire-rain-droplet.md)):
  seven at aim 0x3B6 round the shell's own yaw, 0°, 45°, …, 270° the exe's
  way round, with **none at 315°** (0x43468C, 0x4346A0), and the eighth
  straight up (aim 0x400, yaw 0, 0x434701); all at full charge, each born 40
  higher than the one before, all the gunner's (destructor 0x434543,
  `weapons/fire/on-hit-body-switch.md`). The camera, on the shell, goes to
  the eighth (0x4347FD..0x43480C). It leaves with `L_ARTIL` (0x47B499) and
  lays the rocket's trail (kind 5, slot 1 of 0x436D68).
- `[gap]` **The camera on the fire rain's upright droplet** is the lobs'
  chase, not the exe's mode 1, which stands where it is and turns after the
  droplet (0x43480C), built by
  [#690](https://github.com/senyaak/pigs-of-worldwar/issues/690)'s R4 (its R1 is the MINE SHELL's upright mine-layer, the same mode).
- `[exe]` **The 1000 LBS SHELL is the biggest blast in the magazine**: row 9
  of 0x4C2198, speed 300, **a hundred points** over a 2048 field, force 5200,
  contact after two frames, no hand-detonate. It goes off as effect 0x51, the
  bazooka's row-1 smoke, with `E_1000P` (destructor 0x434CE7, 0x434D2B,
  0x434D69).
- `[exe]` **The SHOCK SHELL is the one that throws**: row 8 of 0x4C2170, speed
  300, only **fifteen points** over a 2048 field but force **6500**, the
  biggest of the six, contact after two frames, no hand-detonate. It goes off
  as effect 0x50, row 1 again, with `P_BOUNCE` and then `E_1000P`, both at
  100/100 (destructor 0x434C5A, 0x434CA6, 0x434CDE, 0x434D69). Both leave with
  `L_ARTIL` (0x47B499) and lay the rocket's trail (kinds 8 and 9 take slot 1
  of 0x436D68).

## A round on a building, and a blade

`Wrecks.hurt` in `lib/game/wreck.ts`, called by `lib/game/bullets.ts` and
`lib/game/droplet.ts`; `lib/game/buildingWreck.ts`; spec
`unit/buildingHits.spec.ts`, and on the canvas `e2e/002/wreck.spec.ts`. The
reading is `objects/building-hits.md`. The six buildings alone: the walls and the
house pieces are scenery ([scenery-damage.md](scenery-damage.md)).

- `[exe]` **A round that ends on a building takes its row's damage off it,
  whole** (0x43832D → 0x43F6C0): 20 for a pistol, a rifle or a tranquilliser
  dart, 40 for the sniper rifle, 15 a round of the rifle burst, 4 the machine
  gun, 8 the heavy one and the pillbox's, 3 a shotgun's pellet, 6 a flame and 4
  the pillbox's, 25 a fire-rain droplet, nothing for the medic dart. No first
  hit counts five-fold, as on a pig. Its number floats over the building
  (0x43F6D1). A grenade, a shell or a missile hurts one by its blast alone.
- `[exe]` **It is heard as `I_BUILD`, with no clang** (0x438351..0x438371), and
  the round ends there; a flame has the sound of its own end, and a droplet none.
  `I_METAL` is the blast's alone.
- `[gap]` `I_BUILD` plays at 80 with a spread of pitch, not at 100 and 100:
  [#1333](https://github.com/senyaak/pigs-of-worldwar/issues/1333) R6.
- `[gap]` The puff a round or a dart leaves where it ends:
  [#1017](https://github.com/senyaak/pigs-of-worldwar/issues/1017).
- `[exe]` **Enough rounds break it as a blast does**, on its next update
  (0x43F7A8, 0x43FE48; § A building breaks): the pigs inside are out of reach
  until then, and are put out into its blast. The rest of a volley still lands on
  one already dead, numbers and all: its TakeDamage asks nothing.
- `[exe]` **Each hit holds the turn's waits for a step**, the medic dart's too
  (`[0x537FC0]`, 0x43F78B). `Wrecks.holding`, asked in
  `lib/game/battle/waits.ts`.
- `[exe]` **A round passes through a gun's barrel**, whose body is out of the
  physics for good (0x43E5F9): only the building's own box stops one.
- `[exe]` **Its own gun's round passes out through it**, and every other round and
  blast passes it by, for the launch hold of that shot
  ([weapons/launch-hold.md](weapons/launch-hold.md)).
- `[exe]` **A blade does nothing to it.** The strike (0x475A00) walks the pigs
  and the training dummies, and a building is on neither list.
- `[exe]` **The computer lists a shot against an enemy pig alone**
  (0x441FD4..0x442162); a building is listed only to get into or out of
  (0x441AF5, 0x441B58), at a price that counts the points rounds have left it
  ([computer-plan.md](computer-plan.md) § The price of getting into a building).

## A building breaks

`lib/game/wreck.ts`, the buildings' half of `burst` (`lib/game/blast.ts`); spec
`unit/wreck.spec.ts`, and on the canvas `e2e/002/wreck.spec.ts`. The reading is
`objects/buildings.md` § It takes blast damage, and it breaks.

- `[exe]` **A blast hurts a building too**, as a round does. The building's
  contact handler (0x4406B0) answers an effect of id 0x41..0x63 and not 0x5C..0x61, so
  gas and the medicine ball pass it by. Each blow prints its number over it
  (0x43F6D1), and a BIG_GUN or a PILLBOX clangs `I_METAL` on half of them
  (0x44070A..0x4407BA).
- `[exe]` **Its health is its row, or its record's own field 12**: the PILLBOX
  and BIG_GUN of the `GEN*` templates carry 25 there, so the proving ground's
  pillbox goes to one TNT charge (0x43F1CE; 0x4A6179..0x4A61AA). At under a point
  it is dead (0x43F7A8).
- `[exe]` **A pig inside is out of every blast** — a building's or a vehicle's,
  the one that breaks it included: getting in takes its body out of the sweep
  (0x46A3F4, 0x46A0ED; 0x406A3F).
- `[exe]` **It goes with the grenade's bang a tenth lower** (`E_1` at pitch 90,
  0x43FEE5), off the map with its barrel, and its record's command runs
  (0x43F68A). Everybody inside is put out first, alive: 64..127 from its middle
  toward the middle of the map give or take 45°, raised 64..127, facing
  that way, no clip (0x46A5B0). **Then its own blast goes off and catches them**:
  twenty points at the core and thrown, a big gun's reaching 2048 with force
  4000, a pillbox's 1536 with 2000, the shelter's 1024 with 1000, a tent's 512
  with 800 (the MEDIC and MASH tents) or 400 (`TENT_S`) — the table at 0x440094.
  It is nobody's weapon and credits nobody.
- `[exe]` **A dead pig still on its list gets up**, an exe defect
  ([exe-fixes.md](exe-fixes.md)): the putter-out never reads the pig's state, so
  a dead one is put out like a living one (0x46A5B0, 0x46A5EB;
  `objects/dead-pig-put-out.md`). It is drawn again where it died, hops 64..127
  toward the middle of the map and 64..127 up, lands and stands with no health
  (0x46A6F7..0x46A7B1). A vehicle and an airship put theirs out through the same
  routine (0x49A1CE).
  - On the list are the pigs that left it without being taken off: one that went
    on into a vehicle, one hurt while it climbed in
    ([doors.md](doors.md)), and a departed player's, taken off the map where it
    sat (0x499170..0x499198).
  - **A pig that dies inside a mount** is taken off that mount's list, once, and
    is inside nothing from then on (0x467D54..0x467D7E). So its own mount's
    break leaves it dead and unseen, unless it was on that list twice
    ([remains.md](remains.md) § A pig that dies in a vehicle or a building). Still listed in
    another, one it went on from, it gets up when that one breaks, from its
    body: where the mount it died in last seated it (`damage/dying-inside.md`).
    That mount may have driven on since, and takes no dead pig along, a departed
    player's either: it seats only the living on its list (0x49A59B, 0x4400CE).
    In a death match it waits at its spawn point in no mount, and gets up there.
  - **It dies again when the turn ends** (0x467D34, 0x46846B..0x46851F): the
    camera on it, the dying clip, the blast, a second pair of boots on dry
    ground, what it still carries in crates, and a second kill for the pig whose
    turn it is. In water it dies at once ([water.md](water.md)).
  - **Still in its dying clip, it gets up the same way**, and the blast, the boots
    and the crates come only with the second death: the dispatcher runs from
    state 7 alone (0x46FB88).
  - **Its own death's blast can break the building it is listed in**: the blast
    sweeps after the death is over (0x468232, then its first update), so the
    boots are left first and then the pig gets up beside them.
  - **In a death match, waiting at its spawn point, it is back at once** at full
    health and under no canopy. The point it waited at stays taken to the
    battle's end: only the drop-in lets one go (0x46784B).
  - `lib/game/revival.ts`, asked by the finish in `lib/game/wreck.ts`; `died`,
    `departed` and `remove` in `lib/game/indoors.ts`, `forget` in `lib/game/corpses.ts`. Specs
    `unit/deadPutOut.spec.ts`, `unit/airshipBoarding.spec.ts`, and on the canvas
    `e2e/002/dead-pig-put-out.spec.ts`.
- `[exe]` **With its blast it throws one grey streamer from its own
  position** (`objects/buildings.md` § The second effect is one streamer,
  0x440039; `effects/streamers.md`, 0x4882BC, 0x48A9D8): effect 2 on its own,
  one child and not a swamp death's three to seven, a grey glow thrown up and
  to a random side that falls on through the ground, trailing grey puffs, gone
  in about 2.3 s, silent and harmless. Its Init draws three `rand()` (0x4882C1,
  0x4882D6, 0x4882EC) right after the blast is made and before the pigs inside
  are put out; the blast's sweep comes after both. `lib/game/blast.ts`
  (`goUp`), `lib/game/effectField.ts` (`streamer`); specs `unit/wreck.spec.ts`,
  `unit/wreckStreamer.spec.ts`.
- `[exe]` **The camera does not follow it**: the arm after the call that would
  hand the streamer the camera in mode 0x0A (0x440067..0x440077) never runs,
  because no building is ever the camera's subject (`objects/buildings.md`
  § The camera arm never runs). The camera holds on the spot like any break.
