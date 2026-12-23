# Barrels

The gun model a BIG_GUN, a PILLBOX, a TANK and an AM_TANK each hang on
themselves, and how it moves. `lib/game/barrel.ts`, `lib/game/gunTurn.ts`,
`lib/game/battle/gun.ts`, `three/mountArt.ts`; specs `unit/barrel.spec.ts` and
`e2e/002/barrel.spec.ts`.

- `[exe]` **Four carriers have a barrel, and nothing else does.** BIG_GUN
  hangs BIGBAR, PILLBOX PILLBAR, AM_TANK AMPHGUN and TANK TANBAR, each an
  object its carrier's constructor builds (`objects/barrels.md`, 0x43E500 and
  its four callers 0x43F574, 0x43F49F, 0x499BED, 0x499B6E). The tents, the
  shelter, the carriers and the boat have none (0x43F4AB, 0x499A5A). The four
  models are in every shipped map archive (`objects/barrels.py`), so each is
  read out of its carrier's own archive beside it (`main/assets.ts`,
  `main/provingGround.ts`).

- `[exe]` **It hangs on a fixed hinge, at the row's numbers** (the table at
  0x4C2D60), in world units from the carrier's centre: BIG_GUN 256 behind and
  96 below, tip 819; PILLBOX 320 forward and 96 up, tip 150; AM_TANK 96 forward
  and 128 up, tip 122; TANK 216 forward and 128 up, tip 67. Forward is the
  model's +x. The scene hangs the barrel's mesh on the carrier's as a child at
  that point, inside the carrier's own half scale.

- `[exe]` **It only tilts, about that hinge, and a positive tilt lifts it**
  (attach 0x43E7B0). The limits are the carrier's own clamps: a big gun level
  to 45° up, a pillbox 45° either way, a tank level to 90° up
  (`lib/game/buildings.ts` `barrelRange`, `lib/game/vehicles.ts`
  `turretRange`). The tilt is the mount's (`Building.tilt`, lib/game/indoors.ts)
  and follows the aim of whoever is inside while they hold a weapon that aims:
  one of the five emplaced skills, or the MEDIC DART or MEDICINE BALL of a
  computer's medic ([heal.md](heal.md)). Putting a weapon away that is out levels
  it, at a turn's end too and as the last round is fired (`objects/barrels.md`
  0x4692AE, 0x469317), and so does the pitch key over a weapon that does not aim
  (`weapons/emplaced.md` 0x440200). With nothing out it stays where it is: up after
  the last MEDICINE BALL ([heal.md](heal.md)). `lib/game/battle/weaponOut.ts`.

- `[exe]` **Taking a gun up JUMPS the barrel** with no movement in between:
  level for the pillbox's 45 and 46, 45° up for everything else
  (`objects/barrels.md`, `Pig::ReadyWeapon` 0x46927C, 0x469281, 0x46922E). The
  aim comes up at those angles for a pig in a mount (`lib/game/aim.ts`
  `readyBarrelAim`), and the barrel follows the aim.

- `[exe]` **It never swings sideways by itself.** Left and right turn the whole
  gun or pillbox about its centre, at a quarter of a pig's turn
  (`objects/buildings.md`, 0x4402B0, the request over four at 0x4402DD); only
  those two of the six buildings turn (0x4402CC). A hull turns at half a pig's
  turn, every kind alike (`objects/vehicles.md`, 0x49B9E5). The pig inside a
  building is seated at the building's heading every frame (0x4400B0).

- `[exe]` **The round leaves the way the carrier points, never the way the pig
  inside faces.** A tank's three arms take the shot's bearing off the barrel
  object (`0x43EB70` against `[[pig+0x170]+0xA0]`, 0x47B7D2), which turns with
  the hull; a pillbox's two take the building's own yaw, negated
  (0x47A156..0x47A16F) (`objects/barrels.md` § The round,
  `weapons/emplaced.md`). So the gun points along the hull or the building
  whatever the pig's heading is (`lib/game/barrel.ts` `carrierHeading`). A
  tank has no turret that turns on its own: left and right turn the hull, and
  aiming at something means pointing the hull at it.

- `[exe]` **A tank's round leaves along its barrel, the hull's lean and all**
  (`objects/barrels.md` § The round, 0x43EB70 at 0x47B7D2). A vehicle's three
  arms take both the heading and the elevation from the barrel's matrix times
  (4096, 0, 0): the hull's 3×3, which its lean writes
  ([vehicles/set-down-and-lean.md](vehicles/set-down-and-lean.md) § The hull leans with the ground), times the
  barrel's tilt (attach 0x43E7B0). The elevation is the arctangent of that
  line's height over its level part, the heading the level part's own. So a
  hull pitched nose-up by p fires a barrel at e at e + p along the hull; one
  rolled swings a raised barrel toward its low side and lowers it; and a
  barrel tilted past the vertical by a pitch fires back over the hull. A
  building never leans: its heading is its yaw and its elevation its own
  angle (0x47A156..0x47A16F, 0x46A960). `lib/game/barrel.ts`
  `barrelBearing`, the same line the barrel is drawn along
  (`three/mountArt.ts`); the exe's whole-number cuts are not kept.

- `[exe]` **The round leaves from the barrel's tip** — the hinge plus the tip
  down the tilted barrel (0x43EC90) — and a tip under the ground is put 64 over
  it (0x47A198, 0x47A20F). **On a leaning hull the tip leans with it**, so the
  round is born at the muzzle as drawn: attach hangs the hinge at the hull's
  3×3 times the row (0x43E7B0), and the tip is down the barrel's own matrix,
  the hull's 3×3 times the tilt (0x43EAF6), times (tip, 0, 0); both hand the
  3×3 to the multiply as it is stored (0x43E916, 0x43ED2C), not transposed
  the way the drive's step does ([vehicles/drive.md](vehicles/drive.md) § How fast it
  drives). So the tip goes through the hull's whole rotation, yaw and lean,
  the same as the round's way out above (`lib/game/barrel.ts` `barrelTip`;
  the exe's whole-number cuts are not kept). A tank's tip is inside its own
  hull and a pillbox's tilted up is inside its own walls, so a round passes out through its own
  carrier for ten frames: the exe takes the carrier's body out of the physics
  for the ten frames of `[pig+0x1A2]` (0x476D0F). The remake does it for the
  round alone (`clearsCarrier`), which is all the physics a round meets.

- `[exe]` **A turning gun bats away the pigs it swings into, and anything else
  stops it** (`objects/buildings.md` § It turns whole, 0x4403F0..0x440571). The
  box is swept at its new yaw: a pig in it that is not already flying loses
  twenty points (0x44044E), and every pig in it is thrown 64 a frame at 45° up
  along the line from the gun's centre (0x44050C) with P_SQUEA2 at 100/100
  (0x440531). A prop, a crate, a vehicle or another building in it keeps the old
  yaw (0x44053F, 0x440571); the pigs it threw stay thrown, every one of them,
  since the blocker does not stop the walk (0x440544..0x440554). A pig inside a
  building or a vehicle, the gunner among them, and a pig in disguise are
  neither thrown nor in the way: the turn hands the sweep no list of its own,
  and the list it builds drops every body out of the physics
  (`movement/sweep.md` § The candidates, 0x406A3C..0x406A42). Built in
  `lib/game/gunSweep.ts`.

- `[exe]` **A corpse still lying is batted but not hurt; one whose
  dying plays, or that is gone, is not swept** (`objects/buildings.md` § It
  turns whole). The sweep's loop tests no state (0x440405..0x440554), so a
  dead pig whose dying has not started (state 6: the one a lost turn left
  lying, [remains.md](remains.md)) is thrown and squeals like any other, and
  loses nothing, since TakeDamage returns at once in states 6..8
  (`damage/notes.md`, 0x467AC9). Once the corpse is marked and at rest the
  state-6 arm takes it out of the physics, `[body+0x44] |= 1` at 0x46F6F4,
  just before it writes state 7 (0x46F732); the death dispatcher does
  it again with state 8 (`damage/remains.md`, 0x4682D5). From then on the
  candidate builder drops it (0x406A3C..0x406A42). In the remake that is a
  corpse whose dying clip plays (`playingOut`, `lib/game/corpses.ts`) and a pig
  that is `gone`. Open: the builder's second skip, a body with bit 1 of
  `[body+0x44]` when the sweeper's `[body+0x46]` has 0x80 (0x406A44..0x406A5A,
  `objects/buildings.md` § Open), is not read, so a pig it leaves out of the
  turn is not ruled out.

- `[exe]` **Turning or tilting a BIG_GUN or a PILLBOX runs a tank-engine
  loop**, `EN_TANK`, one for the turn and one for the tilt, each on its own
  (`objects/buildings.md` § The motor; the building's update 0x43F970, kinds 0
  and 3 only, 0x43F99D). The first frame of a turn or a tilt starts it at
  volume 0 and pitch 50 (0x43FADC, 0x43FCFB); held, the volume rises 5 a frame
  to 100 and the pitch 4 a frame to 150, so it is full after 20 frames and at
  its top after 25 (0x43FB50); let go, both fall back along the same curve and
  the loop is stopped 25 frames after the release (0x43FA31, 0x43FA1D). A press
  during the fade picks the pitch up where it is, on the same loop
  (0x43FAEF..0x43FB21). The turn's key is up whenever the request over four is
  not nought, a blocked turn's included (0x4402DD..0x4402F2); the tilt's
  whenever the aim hands the building a change while the weapon in hand aims,
  held against a stop included (`Building::ChangeAim`, 0x440200,
  0x440258..0x44026D). Taking a weapon up keys the tilt's loop for one frame
  when the barrel jumps (`objects/barrels.md` § The motor's key the jumps
  raise; 0x46927C, 0x469281, nothing for a jump of nought at 0x4401D8): a
  silent loop the next frame stops, or a fading one lifted for a frame. A
  BIG_GUN's shell jumps it from level to 45° up every time; the pillbox's 45
  and 46 come up level and key nothing. Putting it away levels the barrel and
  keys nothing, because the acting pig's skill is set to 0 first (0x4944F0 at
  0x469307) and the level then takes the arm that raises no bit (0x440202).
  `lib/game/gunMotor.ts`, `lib/game/motorRamp.ts`, `lib/game/battle/gun.ts`
  (`readyBarrel`); spec `unit/gunMotor.spec.ts`.
  It rides the gun, falling off and panned from the camera
  ([battle-sound.md](battle-sound.md)). Open: a gun
  gone while its loop sounds. Nothing in the building's class stops the loop
  (`[+0x138]` and `[+0x13C]` searched over 0x43E500..0x4407DF: the constructor
  0x43F270, 0x43F276 and the update only), so the remake leaves it sounding
  until the battle's end stops every loop; what the sound manager does with a
  channel whose emitter is gone is not read.
