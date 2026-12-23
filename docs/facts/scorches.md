# Scorches

- `[exe]` **A projectile that ends near the ground leaves a scorch on it**: a faint,
  round, speckled dark blot centred under it, for twenty seconds. The tail of
  `Projectile::Detonate` lays it (0x4358E5..0x435A4E; `effects/blast-scorch.md`)
  after whatever the projectile's own arm did. `lib/game/scorch.ts`, laid by the
  engine off the `detonated` event, which every projectile's end says.
- `[exe]` **How big.** 20 units across for each whole point of the row's damage,
  before any falloff, held to 64..3584 (0x435A16..0x435A31, 0x44C0B0..0x44C0C8): a
  grenade's 600, a bazooka's 800, TNT's 1000, SUPER TNT's 3584. Centred on the
  projectile's own centre made whole.
- `[exe]` **What leaves one is a projectile, and not a blast.** So a gas canister
  that only pops leaves one of 300 or 400, a MEDICINE BALL one of 800, a fire-rain droplet
  that burns out one of 500, a flame one of 120 or 80, and a medic's dart one of 64.
  A building, a hull, a crate, a drum, a pig or an ambient airship that goes up is no
  projectile and marks nothing; nor does 56's shockwave, which bursts from the pig.
- `[exe]` **What leaves none**:
  - a gun's round, skills 6 to 13 and the pillbox's 45, and 18's dart
    (0x435980..0x4359A0);
  - one that ends 512 or more from the ground under it, up or down (0x435975);
  - one whose square touches water: any corner of any piece of it, by the tile's
    water bit and its art (`IsInWater`, 0x44C28D). No tile type is asked, which
    changes nothing on the shipped maps: every wet tile there is of type 4 or 11
    (`weapons/fire/water-arm-types.md`). The whole mark goes, not the wet part.
    `inWater` in `lib/game/terrain.ts`;
  - anything the water put out, and a mine that beds in (0x4328C1, 0x43282E).
- `[exe]` **How it looks.** One image, `pcfx013` of `EXPLTIMS.MAD`, the same by night:
  a dither of one near-black colour, laid once over the square and never turned, at
  74 of 255 (0x44B361), 29%.
- `[exe]` **How it lies.** Cut at every tile line it crosses, each corner on the
  ground under it plus 15 (0x44C273), over the 5 of a print and a shadow. A piece is
  flat between its corners, so on bumpy ground it can cut into a rise. Past the map's
  end a corner lies at the height the end has.
- `[exe]` **How long.** Twenty seconds of the battle clock, fading over the last 0.74
  (0x435A22, 0x44B440). One made in a turn's last twenty seconds lasts into the next
  turn, and SUPER TNT's lacks a strip of its +x and +z sides: two defects, built as
  they are ([exe-fixes.md](exe-fixes.md)). They pile up with no cap.
- `[exe]` **What it is drawn among.** Each piece goes to the library on its own and is
  sorted by its first corner with everything else that blends, so
  `three/groundMarkArt.ts` stands a mesh a piece there. It writes depth: a print or a
  shadow drawn after it is hidden under it, and one drawn before shows through.
- `[exe]` **A point past the map's end** is asked about water of two tiles: the bit of
  the far side's (0x4A6FC1, 0x4A6FC4), and the art of the one the library's own index
  gives (dll 0x10010210; `effects/blast-scorch.md` § Past the map's end). Past the
  west, south and north ends that is the near edge's, so a big scorch at such a dry
  edge is there even where the map's other side is sea. Past the east end it is the
  west edge's, one row further south, however dry the east edge itself is. Only 16's, 21's, 39's and 43's reach past an end, and a SUPER TNT charge's
  that a blast has thrown there.
- `[gap]` **A point a whole tile or more past an end** is not read: only a SUPER TNT
  charge thrown to within about 1300 of the end has one. The remake counts it as dry,
  so it takes no scorch away (senyaak/pigs-of-worldwar#1772).
- `e2e/002/scorches.spec.ts` reads the blot's size, strength, density and cut sides off
  the canvas, `e2e/000/proving-bench-scorches.spec.ts` fires the weapons for it, and
  `unit/scorch.spec.ts` holds the rest.
