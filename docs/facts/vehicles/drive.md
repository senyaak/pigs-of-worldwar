# How fast it drives

`driveRequest`, `drivesWet` and `driveStep` in `lib/game/drive.ts`; spec
`unit/drive.spec.ts` ("THE SPEEDS").

A player meets one on three campaign maps: six TANKs on OASIS, two CARRYs on
SNAKE, one AMLAUNCH on BAY (`lib/game/vehicles.ts`, measured over the 61
shipped POGs).

- `[exe]` **The walk keys drive the hull**: `Pig::Walk` and `Pig::Turn` hand a
  driver's request to the hull's own slots before any of the pig's arithmetic
  (`objects/vehicles.md` § Where the input reaches it, 0x46AA48, 0x46AF4C). So
  a pig's class and its wounds do not change a hull's speed.
- `[exe]` **In world units a frame** (`objects/vehicles.md` § The speeds):

  | | forward | back | on water |
  | - | - | - | - |
  | TANK, AM_TANK | 32 | 16 | 16 / 8 |
  | AMLAUNCH, CARRY, BOAT | 64 | 32 | 32 / 16 |

  The keys ask for 64 (0x492BCC), and backwards the pig's own cap of −32
  (0x46AA1A); a TANK's or AM_TANK's drive slot halves it (0x49B7C5), and water
  halves any kind's again (0x49B97C..0x49B991). The motion routine moves a
  level hull exactly that far along its heading, with no scale or
  acceleration (0x49BB04..0x49BC0C); a leaning one less (below). A frame
  is `FRAME_SECONDS` ([time.md](../time.md)), so a TANK drives 800 a second and
  a CARRY 1600.
- `[exe]` **The water it asks about is the tile under the hull's centre**,
  where the hull stood before the frame's turn (`objects/hull-step.md`
  § The probe, 0x49B7DE..0x49B8E5): the drive slot takes the hull's nose, one
  unit long and leaning with it, cuts each of its x and z toward zero
  (0x4AE390) and adds them to the hull's position cut toward zero, each
  coordinate falling back to the hull's own past the world's edge. A part of
  a one-unit nose cuts to 0 unless it is exactly ±1, so the probe is the
  hull's own whole position, one unit off it only when the hull faces exactly
  along a world axis unpitched. A hull slows on the frame its centre is on
  water, not before. It halves on type 4 or 0xB under the water bit with
  `IsInWater` agreeing (0x49B949..0x49B991) — `TerrainQuery.isWater`'s three
  questions ([terrain.md](../terrain.md)). `drivesWet` in `lib/game/drive.ts`;
  spec `unit/drive.spec.ts` ("R1 (#549)").
- `[exe]` **Let go of the key and it stops dead**: the motion register and its
  magnitudes are cleared at the end of every frame (0x49DF1B..0x49DF47), so a
  request lasts one frame. No momentum.
- `[exe]` **Against a pig on foot**, a TANK is about three fifths of a grunt's
  52 a frame and a CARRY a quarter again (64): 480 and 960 a second against
  the grunt's 780 ([time.md](../time.md)).
- `[exe]` **A driven hull's x and z are whole numbers**: the new x is the
  old x cut toward zero plus the step's x cut toward zero, and the z the same
  (`objects/vehicles.md` § The motion routine, 0x49BC0C; every cut by
  0x4AE390, which truncates, at 0x49BBF9..0x49BC36), and the world's edge is
  asked of that whole number. So a slow slant loses each frame's fractions: a
  step of 2.9 along x moves it 2, one of −2.9 moves it −2, and a sideways
  step under 1 never moves it at all. A frame that only turns leaves x and z
  as they were. `wholeStep` in `lib/game/drive.ts`; spec `unit/drive.spec.ts`
  ("R1 R2 A HULL'S x, z AND HEIGHT ARE WHOLE NUMBERS").
- `[exe]` **A leaning hull covers less ground.** The step is the request
  through the hull's rotation, the one its leans write too
  (`objects/hull-step.md` § The step, 0x49BB76, 0x49BBBC;
  `objects/vehicles.md` § The motion routine, 0x49BB04..0x49BBBC, the
  rotation copied at 0x49BB31..0x49BB40; `objects/vehicle-collision.md`
  § The box turns with the hull, 0x4A83EE, 0x4A850E), and only its x and z
  are kept. The rotation is handed over transposed (0x404E80 at 0x49BB76),
  so the step follows the rotation's first row rather than the hull's own
  length (`objects/getting-inside.md` reads the same pair the same way). A
  TANK pitched 10° heading along the world's x covers `32·cos 10°`, about
  31.5, a frame, 31 once cut whole (`objects/hull-step.md` § The step on
  each heading); heading along the world's z its pitch leaves the step whole
  and its roll ψ shortens it to `v·cos ψ`; between the two the lean shortens
  the step and bends it a little off the heading. `driveAxis` in
  `lib/game/drive.ts`; spec `unit/drive.spec.ts` ("R1 A LEANING HULL'S
  STEP").
