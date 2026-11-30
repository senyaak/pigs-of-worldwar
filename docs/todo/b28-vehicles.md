# B28. A VEHICLE IS A MOUNT NOW, AND IT DOES NOT DRIVE — 2026-09-03

Play asked for the machines, stationary first. The parked half is built and the
moving half is not, which is a deliberate line and not a stall: a parked tank
IS a pillbox with a different table, and that table is now read
(`objects/vehicles.md`, which opened a class the notes had listed as never
touched, plus the stat table at 0x4D94A0 that nothing had found).

**What works.** A TANK, CARRY or AMLAUNCH record is a thing a pig gets into,
with the shelter's own door and glide. A tank offers its own magazine — a
TANK 47 TANK AIRBURST once and 48 TANK BAZOOKA unlimited, an AM_TANK 48 and
49 TANK MORTAR once (`docs/facts/vehicles.md`) — and the turret elevates
**0..1024**, twice a pillbox's reach and with no depression at all. `indoors.ts`
holds both classes now and `mounts.ts` is the dispatch, so nothing can read a
vehicle kind off the building table (kind 3 means M_TENT2 to one and TANK to
the other — that is the bug the dispatch exists to stop).

**Where it can be MET.** Nine vehicles in the whole campaign, measured over the
61 shipped POGs: **six TANKs on OASIS (mission 8)**, **two CARRYs on SNAKE
(18)**, **one AMLAUNCH on BAY (16)**. AM_TANK is only on the `GEN*` templates,
and BOAT, AIRSHIP1 and PP1 are on no map at all. So the first tank a player
meets is on OASIS and there is nothing before it.

**They DRIVE, at the exe's speeds**: a TANK or AM_TANK 32 a frame forward
and 16 back, the carriers and the BOAT 64 and 32, half on water, and nothing
once the key is let go ([../facts/vehicles.md](../facts/vehicles.md) § How
fast it drives). The input reaches the hull through the pig's own walk and
turn slots (`objects/vehicles.md` § Where the input reaches it); the turn is
half a pig's (0x49B9E5).

The RAM is not invented: **twenty points and a shove of 120 at 45°**, straight
out of 0x4780BB, and only from a hull that actually MOVED that frame — the
exe's own `[veh+0xC0]` test. A carrier instead picks up, and only its own side
(0x4781F9 compares `[pig+0x194]`), which is the manual's "one of your
team-mates" against the tank's "friend or foe".

**And a ram is an ATTACK.** Play: "если наехать на когото — будет урон и конец
хода — считается атакой." It spends the turn's one blow and ends the turn, the
way firing does — which had to be stated explicitly, because nothing about a
ram goes through `attack.ts`: no skill in hand, no `used` answer, and the fire
ladder never runs. `ram.ts`'s `ramWasAttack` is the rule and `battle.ts` reads
it.

**EJECT is built** ([../facts/vehicles.md](../facts/vehicles.md) § A troop
carrier's EJECT): the carrier's one cell, counted, and the last passenger put
out by the vehicle's own door. **Picking a chum up is NOT a blow**, on the manual's own word: "picking up
a group of your chums and driving them all across the map in one go" — a group,
in one go, so the first pickup cannot end the turn.

**What is still NOT built:**

- **A leaning hull steps as far as a level one.** The exe moves it through the
  body's whole rotation, lean included, so a hull pitched on a slope covers
  less ground than its request; the remake steps the request level
  ([../facts/vehicles.md](../facts/vehicles.md) § Not built yet) — #381.
- **A carrier is not faster than a pig here.** In the exe it is a quarter
  again a grunt's walk (64 against 52 a frame); the remake's pig walks at
  play's `WALK_SCALE` of 4/3 ([../facts/time.md](../facts/time.md)) and a hull does not, so a
  CARRY is a little slower than a grunt and a TANK under half. Whether a hull
  takes the same scale is the owner's, not a reading.
- **Pigs, crates and other hulls as bodies to a hull.** The hull's own
  ellipsoid stops it at the map's solid boxes now
  ([../facts/vehicles.md](../facts/vehicles.md)); a pig, a crate and another
  vehicle's ellipsoid are not yet among them — #312.
- **A leaning hull's round leaves level.** The hull leans with the ground now
  ([../facts/vehicles.md](../facts/vehicles.md) § The hull leans with the
  ground) and its barrel is drawn leaning with it, but the exe takes the shot's
  bearing and elevation off the barrel's matrix, lean included
  (`objects/barrels.md` § The round, 0x43EB70), and the remake still fires
  along the box's yaw and the barrel's own tilt — senyaak/pigs-of-worldwar#363.
- **A leaning hull collides as a level one.** The ellipsoid `hullBlocked`
  sweeps is not turned by the lean. Whether the exe's ellipsoid is turned by
  the body's rotation when it is swept is not read yet: the probes go through
  that rotation (`objects/vehicle-collision.md`, 0x49E4D4), but no note says
  the sweep's ellipsoid does — senyaak/pigs-disasm#171, then the build,
  senyaak/pigs-of-worldwar#364.
- **Breaking one.** 150 points in the table, read and not applied, exactly as a
  building's is. The manual: "it's best to abandon a vehicle before it is
  destroyed. Its death throes can cause you a large amount of damage."
- **Amphibious.** "Don't drive vehicles on water unless they are amphibious."
  Which kinds those are is only the NAMES saying it — no flag column was found,
  and the stat table's three columns are health, capacity and a constant 30.

**What reads as a bug and is not:**

- **A tank is slower than a pig on foot**, and backs up at half its forward
  speed: 32 a frame against a grunt's 52 in the exe.
- **A tank cannot shoot downhill.** The turret's minimum is a hard zero.
- **Being run over hurts as much as being shot** — twenty points — and throws
  harder than anything but a blade or a blast.
- **A parked tank is harmless.** Standing in front of a stationary hull does
  nothing at all; it has to be moving.
- **49 TANK MORTAR is the weakest lob in the game**, fifteen points, and 48 is
  the carried BAZOOKA with a softer shove. Only 47 is worth the turret.
