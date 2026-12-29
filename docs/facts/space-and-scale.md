# Space and scale

- **Models are Y-DOWN; PMG heights are elevation, UP-positive.** The engine
  works in the game's Y-down space and converts once, at the top, with a 180°
  X-rotation on a wrapping group. `[exe]`
- **MCAP rotations are `local = Rx(−x) · Ry(−y) · Rz(−z)`**, parent-relative,
  XYZ order — not quaternions, whatever how-doc says. The negation is because
  the game's matrices are row-major, the transpose of three's. `anim/notes.md`
  carries three proof scripts. `[exe]`
- **A model is drawn at HALF size.** `MODEL_SCALE = 2048/4096` in
  `lib/game/scale.ts`: the body constructor (0x45de90) hands its scale to
  `afScaleObj` (0x45e443), whose unity is 4096, and the pig and POG paths pass
  0x800. The POG's collision box follows — its unit is 64 world units, and that
  unit lives in `formats/pog.ts` alone. `[exe]`
- **An effect's sizes and flight are world units, and drawn 1:1.** The exe's world
  holds the same pig as this one: its models are at half size too (above), and a
  pig stands 320 in both (`PIG_HEIGHT`, `lib/game/obstacles.ts`). A ring's radius is
  added straight to the effect's position, no matrix involved (`effects/ring.md`,
  0x48a0c0), so a bayonet's, out to 175 (`effects/melee-and-breaking.md`, row
  0x0A), is over half a pig; a cloud record starts on the effect's packed position
  and flies by its own velocity (`effects/cloud.md`, 0x489740, 0x48A7E0, 0x489FA0);
  and so does a setter particle, a burst's puff and a smoke jet's head and trail
  among them, whose draw hands its position on as it is (`effects/system.md` § The
  particle, 0x48A74B..0x48A774; `effects/particle-sprite.md` § The record,
  0x489D21..0x489D3C, `_d3d.dll` 0x1000F04B). `three/ringMesh.ts`,
  `three/cloudSprite.ts` and `three/moteSprite.ts` draw them with no scale;
  `e2e/002/bayonet-ring.spec.ts` reads the bayonet's ring on the canvas against the
  pig, and `unit/effectFlight.spec.ts` holds the puffs and the jets. `[exe]`
- **There is one vertical unit: the map file's.** `[exe]` `terrain/height.md`
  § One unit: the exe halves every height as it loads the map
  (0x4A568B..0x4A5698) and everything that reads the ground, the drawing
  included, doubles it back (0x4A51F3, 0x4A5246, dll 0x10002519), so its world is
  as tall as the file. A height, a speed or an offset of the exe is written here
  as the exe has it, the sign turned over for Y-down and nothing else: a mine's
  box is 64 tall, a pig 320, over ground of the same unit. Across and up are one
  unit too, so a distance or a bearing between two points is taken as they stand.
- **`HEIGHT_SCALE` is 1** in `lib/game/terrain.ts`: the ground is drawn and
  walked as tall as the file, as the exe's is. It is never 2. `[exe]`
  `terrain/height.md`
- **A copy of the exe's own ground sampler works on the halved word.** The
  halving is cut toward zero, so where the file's height is odd — 1206 of the
  shipped maps' 352000 vertices, on seven maps — the sampled ground stands one
  unit nearer zero than the drawn one. `cellsOf` in `lib/game/mapCells.ts`; spec
  `unit/oneVerticalUnit.spec.ts`. `[exe]` `terrain/height.md`, 0x4A568B..0x4A5698
- **The model faces +X**, so `PIG_HEADING_OFFSET = −π/2` (`lib/game/skeleton.ts`).
  A spawn marker's stored yaw does NOT mean what a prop's does: `spawns.ts`
  carries `yaw + π`. `[play]` for the offset, `[exe]` for the marker being a POG
  record turned by one yaw (0x4a5bd5).

- **Never `scale.y = -1`** to get from one space to the other: it mirrors
  handedness and breaks winding and animation. Rotate.


- **+y is UP in the engine's world.** The exe's physics settles it: the world's
  three force generators all point `(0,-1,0)` and one is gravity
  (`movement/notes.md`), so falling is y DECREASING. Four things in
  the effect table agree — a burst's vertical launch cannot be negative, row 15
  stacks rings at +100/+300/+600, a damage number trails at `y + 100`, and row 0's
  cloud fires about +y against a decelerating force. The remake stays Y-down and
  flips once, on the way in (`lib/game/cloud.ts`). **Any surviving note that
  `[+0x1d]` is "buoyancy, not gravity" is wrong.**
