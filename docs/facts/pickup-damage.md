# What hurts a crate or a drum, and what it does then

A pickup on the map takes damage like a hull does, and goes up when it has none left.
`objects/pickup-damage.md`, `objects/pickup-bounds.md` and `effects/lit-drum.md` in the
disasm repo. The build is `lib/game/pickupDamage.ts` (what each has left, and the
counts), `lib/game/litDrum.ts` (what a lit drum looks and sounds like),
`lib/game/pickupBlow.ts` (it goes, and its blast) and `lib/game/crateBlast.ts` (the blast
itself, [vehicles/hull-and-crates.md](vehicles/hull-and-crates.md) § The blast). Specs
`unit/pickupDamage.spec.ts`, `unit/sweptPickups.spec.ts`, `unit/roundBoxes.spec.ts`.

## What it has, and what hurts it

- `[exe]` **A crate has 30 points and a drum 20** (0x4641EC, 0x4641F5), in 128ths. With
  a point or more left nothing happens (0x4647E5): no number floats up, no sound, no mark.
- `[exe]` **A round takes its row's whole damage off it**, if its kind is one that hurts a
  hull (0x43831E..0x43832D), a fire-rain droplet its 25: a rifle takes two rounds to a
  crate and one to a drum. A rocket's or a shell's own touch takes nothing, its burst does.
- `[exe]` **A blast takes what is left of it at that distance** (0x4667A0..0x4667E0), by
  the pickup's own size and in 128ths, not in whole points (0x48CBA0, 0x48CC49). A gas or
  a heal takes nothing: the ids 0x5C..0x61 are out. One under its canopy is hurt too, and
  loses the canopy to either ([thrown-crate.md](thrown-crate.md) § Who is thrown).
- `[exe]` **A blast's damage arrives a frame after it** (0x4A8955,
  `effects/child-first-update.md`), so a row of crates goes up one after another, 40 ms a
  crate.
- `[exe]` **A blade takes nothing**: its passes are over the pigs and the breakables
  (`weapons/melee.md`).
- `[exe]` **A promotion point cannot be hurt** (0x4647CE).

## Under a point

- `[exe]` **A crate goes up on the spot** (0x464801) and is gone (0x464816), in a
  death match for some turns ([death-match.md](death-match.md) § The pickups).
- `[exe]` **A drum catches**: a flash, and a count of 25 to 40 frames, 1 to 1.6 s
  (0x464887..0x464895). A hit while it counts does nothing (0x46484A). At the end it goes
  up (0x46515A), a `DRUM` as TNT and a `DRUM2` as a poison cloud, which sets off nothing.
- `[exe]` **A lit `DRUM` shakes**, up to 16 units on each axis a frame, its box with it
  (0x464F53, 0x464F9D, 0x464FE7). A `DRUM2` stands still.
- `[exe]` **Either throws sparks**, one frame in eight (0x465017): effect 0x0A up to 128
  over or under its middle, any way round, with `I_BUILD` at 80 and a pitch of 95 to 110
  (0x4650C6..0x46511B). The noise is at the drum's own middle. With no slot in the effect
  pool for the spark ([effect-pool.md](effect-pool.md)) its heading and height are not
  rolled, and the noise comes all the same (0x4650AF).
- `[exe]` **One that sinks alight never goes up** (0x4648F2 returns ahead of the count).
- `[exe]` **The turn waits out the count** (0x464F0C).
- `[exe]` The blast is nobody's. On a computer's turn it counts for its side as a crate
  handed over, a drum too (0x4653E1..0x465409; [computer-walk.md](computer-walk.md)).

## The look of a lit drum

- `[exe]` **The flash, effect 0x13**: two pale grey glows on one spot that swell, lift and
  fade in fifteen frames, 0.6 s (0x486EC3, 0x488CB2). They are 3000 units across at birth
  and 7400 at the end, so the ground all round whitens. It was meant to go on for as long as
  the drum burns, and does not ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **A spark, effect 0x0A**: three small bright points on one spot, thrown out level
  at 128 a frame, falling and shrinking for ten frames (0x486DBF, 0x4889F0).
- `[exe]` They are added to the picture as the coloured puffs are (0x489D9D;
  `three/colouredPuffArt.ts`): the flash wears the grey puff `ptp1` (0x486ED7), a spark
  the flame `ptp0` (0x486DD3), so the sparks are orange to near white
  (`effects/lit-drum.md`, `effects/particle-sprite.md` § The puff textures;
  [effects.md](effects.md)). `e2e/002/lit-drum.spec.ts`.

## Knocked from below

- `[exe]` **What stands on a piece that breaks, wakes or drops away counts 2 to 9 frames**
  (0x4A9DEC..0x4A9DF9; [loose-scenery.md](loose-scenery.md)), a new nudge starting the
  count again. At its end a drum goes up, unhurt, with no flash, shake or spark before it
  (0x464F3B, 0x46515A); any other pickup is woken and falls (0x465140).
- `[gap]` A pickup that is woken or goes nudges what stood on it as well (0x464630 →
  0x4A9800): #1621. A pig walking into one: #939.

## Past the outer line

- `[exe]` **An awake pickup past ±15871 on x or z goes up where it is**, by its own blast,
  a promotion point too, and is gone (0x4649E6..0x464AB3, 0x4651C9). A downed airship's
  crate that is born out there goes on its first frame.
