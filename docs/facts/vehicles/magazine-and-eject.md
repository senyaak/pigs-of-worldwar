# A tank's magazine and a carrier's EJECT

## A tank's magazine

`lib/game/vehicles.ts` (`vehicleMagazine`), `lib/game/magazine.ts`; spec
`unit/tankMagazine.spec.ts`.

- `[exe]` **A TANK is built with two cells: 47 TANK AIRBURST with one round
  and 48 TANK BAZOOKA unlimited** (`skills/crate-makers.md` § The vehicles'
  magazines, 0x499B09). It never offers 49.
- `[exe]` **An AM_TANK is built with 48 unlimited and 49 TANK MORTAR with one
  round** (0x499B90). It never offers 47.
- `[exe]` **The turret elevates 0..1024 and never below level** (`objects/vehicles.md`;
  `lib/game/vehicles.ts`), so a tank cannot shoot downhill.
- `[exe]` **The rounds are the vehicle's, not the pig's.** Sat in a tank, a
  pig's menu is the tank's cells in that order (`skills/menu.md` § The
  builder, 0x468C26). A shot from the seat is paid by the pig's own slot of
  that skill if it has one, and otherwise by the tank's cell
  (`Pig::Attack`'s spend, 0x46975E..0x469855). So once the one 47 is fired,
  it is spent for every pig that climbs into that tank for the rest of the
  battle; another tank still has its own.
- `[exe]` **A spent cell stays on the menu with nothing in it**, and SELECT
  refuses it: the vehicle's cell goes down by one and is not emptied
  (0x469830), where a pig's own slot is emptied and the rest re-sorted
  (0x4697B3). A cell of count 0 is listed and cannot be chosen (0x468C74,
  0x493333).
- `[exe]` **After the mount's cells, the pig's own 57 SPECIAL OPS, 58 AIR
  STRIKE and 59 CLUSTER AIR STRIKE, and nothing else it carries**, then SKIP
  TURN: in a vehicle or a building the menu's builder skips the pass that
  lists a pig's weapons and keeps only those three in the other two
  (`skills/menu.md` § The builder, 0x468DEF..0x468DFC, 0x468EAF..0x468EBE;
  SKIP TURN last, 0x468F13). So a pig with an AIR STRIKE in a TANK sees 47,
  48, 58, SKIP TURN; in a carrier, EJECT PIG, 58, SKIP TURN. Each keeps its
  own count, and one at nothing is listed and refused as above.
  `lib/game/indoors.ts` `choosableIn`; spec `unit/mountMenu.spec.ts`.
- The carriers' one cell is EJECT (below); the BOAT has no magazine.

## A troop carrier's EJECT

`lib/game/ejectPig.ts`; spec `unit/ejectPig.spec.ts`.

- `[exe]` **The two carriers, AMLAUNCH and CARRY, offer one cell: 62 EJECT
  PIG** (`skills/menu.md` § A vehicle's magazine, 0x499C15, 0x499C1F). Its
  count is the number of pigs aboard besides the first (0x49A324..0x49A339,
  0x49A3E3..0x49A3FD). A tank does not offer it. EJECT is not a weapon, so a
  carrier is still unarmed: it has no barrel and nothing to aim.
- `[exe]` **With nobody else aboard the cell is there and cannot be
  chosen**: a cell whose count is 0 is listed and SELECT refuses it
  (0x493333). The menu stays up and nothing changes hands. This holds for any
  empty cell (`ui/skillMenu.ts`, `selectable`).
- `[exe]` **Used, it puts the last pig that got in back out**, unless that is
  the pig using it; then it puts out the pig that got in just before that one
  (`Pig::Attack`'s arm 0x46A3FD..0x46A458). The pig at the wheel stays aboard.
  The passenger goes out by the vehicle's own door (clip 7, 1024 units off the
  hull's side, stood on the ground, `objects/getting-inside.md` § The four door
  arms), and the count goes down by one.
- `[exe]` **A pig picked that is not aboard climbs IN instead.** A pig whose
  climb into the carrier a hurt cut short is still on its list, on foot
  ([../doors.md](../doors.md) § A door clip cut short). EJECT hands it 60, and
  60 to a pig that is not in a vehicle is the vehicle IN arm (0x469BF6 →
  0x469F21), whose mount is the pig's own door-scan answer `[pig+0x310]`
  (0x469F7F, 0x469FB4): it climbs into that vehicle from wherever it stands,
  crouch first, and is listed there again with no test (0x469FBA), a second
  node if that is this carrier. The sound plays as for a passenger. With no
  answer the exe crashes (0x469FB4 → 0x49A324); the remake does nothing and the
  pig stays on the list, an exe defect ([../exe-fixes.md](../exe-fixes.md)).
  `objects/climb-hit.md` § EJECT on the phantom; spec `unit/ejectPig.spec.ts`
  § #737 R5.
- `[exe]` **A passenger put out onto a wall tile is hopped off it at once**,
  the frame after the door's clip ends, as the pig at the wheel is when it
  leaves a vehicle onto a wall. The vehicle's toggle asks about the spot it
  stands any pig on and starts its wedge clock at 26 frames there (0x47CA0E,
  0x47CA1E), one past the 25 the pig update throws a pig out of a wall at
  (0x46D8A9, `Pig::EjectFromWall`), so he lands where a pig may stand
  (`objects/getting-inside.md`). Stood on open ground he stays standing, and
  one left higher over something in the way falls from there with no clock
  running. The remake hands such a passenger to the thrown pigs' flights
  (`lib/game/tumble.ts`), which throw him on their first frame.
- `[exe]` **The sound is bank index 46, `P_BOUNCE`**, at volume 60 or 76 and
  pitch 100 or 116 (0x46A485..0x46A4A3; the name is measured off
  `Audio/sfxday.srl`).
- `[exe]` **It costs nothing and keeps the turn**: the spend leaves 62's cell
  alone (0x46982B), and record 62 is one of the thirteen that do not end a turn
  (`lib/game/spend.ts`). Nothing counts a pig's uses of a turn
  (`turns/kept-turn.md` § FIRE again), so a driver can put out one passenger
  after another.
- `[exe]` **Nobody drives, and FIRE does nothing, while a passenger is on his
  way** (mode 11, 0x46A4C4 → 0x495200; 0x491580..0x49158C). Set down on dry
  ground, the game waits for everything to be still first (0x47CAA0;
  [../turns.md](../turns.md)). `doorPlaying` in `lib/game/battle/waits.ts`.

## Not built yet

- `[gap]` **The pig's own 57..59 in a mount's menu follow its slot order**:
  the exe lists first those not just handed over and then those that were
  (`skills/menu.md` § The builder, 0x468D81 and 0x468E4A, the byte at slot
  +8 that `Pig::GiveSkill` sets), and the remake carries that mark on a slot
  (`gained`, `lib/game/inventory.ts`) but its menu does not order by it.
  The same mark orders the menu on foot (slots
  under 50, then 50 and up, then every slot just handed over; 0x468D17,
  0x468D81, 0x468E4A), where the remake lists the slots in
  rising skill order alone ([../pig-slots.md](../pig-slots.md)) —
  #407.
