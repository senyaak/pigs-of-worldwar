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
  and follows the aim of whoever is inside while they hold one of the five
  emplaced skills; anything else levels it (`weapons/emplaced.md` 0x440200,
  `objects/barrels.md` 0x4692AE).

- `[exe]` **Taking a gun up JUMPS the barrel** with no movement in between:
  level for the pillbox's 45 and 46, 45° up for the tank's 47, 48 and 49
  (`objects/barrels.md`, `Pig::ReadyWeapon` 0x46927C, 0x46922E). The remake's
  aim already comes up at those angles (`lib/game/aim.ts` `readyAim`), and the
  barrel follows the aim.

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
  aiming at something means pointing the hull at it. The exe's vehicle bearing
  also carries the hull's tilt; nothing tilts here yet
  ([b28-vehicles.md](../todo/b28-vehicles.md)).

- `[exe]` **The round leaves from the barrel's tip** — the hinge plus the tip
  down the tilted barrel (0x43EC90) — and a tip under the ground is put 64 over
  it (0x47A198, 0x47A20F). A tank's tip is inside its own hull and a pillbox's
  tilted up is inside its own walls, so a round passes out through its own
  carrier for ten frames: the exe takes the carrier's body out of the physics
  for the ten frames of `[pig+0x1A2]` (0x476D0F). The remake does it for the
  round alone (`clearsCarrier`), which is all the physics a round meets.

- `[gap]` **A turning gun bats away the pigs it swings into**, twenty points to
  one standing, and any other object stops the turn (`objects/buildings.md`,
  0x4403F0..0x440571). Here a pig in the way is not touched and nothing stops
  the turn: [#264](https://github.com/senyaak/pigs-of-worldwar/issues/264).

- `[gap]` **The turn runs a tank-engine loop** that rises in pitch while it
  moves and fades over 25 frames after (`objects/buildings.md` § The motor).
  Not played: [#265](https://github.com/senyaak/pigs-of-worldwar/issues/265).
