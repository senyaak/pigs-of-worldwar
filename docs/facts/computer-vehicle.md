# A computer pig in a vehicle

What a computer pig does with the hull it sits in: it turns it on the spot
and never drives it. How it gets in and out is
[computer-walk.md](computer-walk.md); the fire it turns for is
[computer-aim.md](computer-aim.md) § The fire.

## It turns the hull

- `[exe]` **The hull moves only through the pig's keys.** A seated pig's walk
  and turn go to the mount (`Pig::Walk` 0x46AA1A..0x46AA60, `Pig::Turn`
  0x46AF4C..0x46AF6C), and the computer's keys are its plan's answer, handed
  on by the turn step for a pig in state 3 too (0x4417D1..0x441845,
  0x44153D..0x441554; `ai/vehicle-driver.md` § The two ways a driver moves a
  hull). The hands write the same keys a player's do (`lib/game/actuator.ts`),
  and the battle's drive carries them (`lib/game/drive.ts`).
- `[exe]` **To fire, it turns the hull onto the gun's bearing.** More than 5
  off the barrel's heading the fire holds a turn key (0x448B18, 0x448BB1;
  `ai/vehicle-driver.md` § It turns the hull). The key's accumulator gives 4
  on the first frame and 4 more each frame to 32 (0x4929DE, 0x492BF5), and the
  hull turns half of it (0x49B9E5): 2, 4, … 16 a frame, then 16. Within 5 it
  takes the weapon and fires from where the tank stands.
  `lib/game/fireStep.ts`, the `shoot` order; `unit/computerHull.spec.ts`.
- `[exe]` **A hull that does not turn sends the pig out.** Twelve turning
  frames on which the pig's yaw, the hull's by the seat 0x49A490, stayed put
  give the shot up for the get-out arm 0x4452C0 (0x448BE8..0x448CA0): the
  door, 60 VEHICLE INOUT, with nothing in hand, and nothing done with
  something in hand. `lib/game/fireStep.ts`, the `getOut` end;
  `unit/computerHull.spec.ts`, `unit/grunt.spec.ts`.
- `[exe]` **To face its target, it turns the hull too.** The arms' turn to
  face, 0x448860 (read whole, 0x448860..0x448A5C), answers a turn key while
  the pig's yaw is more than 0x20 off the bearing 0x44E8E0 to the point, the
  two compared unwrapped, the shorter way round (0x448A1C..0x448A51), and 0
  facing (`ai/walk/shot-walk.md` § The shot's walk). In a vehicle it is the
  hull that turns, ramped and halved as above. Kind 0x200's arm calls it for a
  pig already in a vehicle and thinks again with its shots once it faces
  (0x4451CF..0x4451F2); kind 2's arm calls it within 300 of the target
  (0x444EEB), and in a vehicle kind 2 is the one record of skill 0x43
  (0x441D1E..0x441D46). `lib/game/faceStep.ts`, the `face` order
  (`lib/game/orders.ts`), given by `lib/game/grunt.ts`. The same order is
  every arm's turn to face, on foot too: into and out of a building or a
  vehicle, the target once more, the charge laid out of the water.
- `[exe]` **What it presses once it faces holds the turn for good**:
  [computer-plan.md](computer-plan.md) § The blow from a vehicle.

## It never drives

- `[exe]` **Nothing the computer answers drives a hull forward.** The drive
  is byte 1 of `[ai+0x11C]`, and its one writer is the walk 0x444920 past its
  path search (0x444C22..0x444C53); on the PC the walk refuses before any of
  its writes (0x4449F5..0x444A3A; [exe-fixes.md](exe-fixes.md), the computer
  walks), so the walk of kind 2 at 300 or more (0x444EB7..0x444EDD) drops the
  plan instead (`ai/vehicle-driver.md` § It never drives forward). The walk
  patch, switched off, would let that walk drive the hull.
  `unit/grunt.spec.ts`.
- `[exe]` **It backs only around a heal by hand**, the step back 0x44A9E0,
  16 a frame for a tank (0x49B7C5), which only a medic is offered: the heal
  from a vehicle is in [heal.md](heal.md). On level ground a TANK gives it
  nobody: the arm asks for a friend it faces, within 300 of its middle
  (0x444EB7) and no more than 300 off its height (0x444F65..0x444F73), and the
  nose is 352 long. `unit/healFromVehicle.spec.ts` R2 stands the friend on the
  nose, down a hill.
