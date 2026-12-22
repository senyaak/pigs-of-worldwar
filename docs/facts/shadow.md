# The shadow under a pig, a pickup and a projectile

- **One routine lays a round dark spot on the ground under every pig, every
  pickup and every projectile still above water.** 0x44EBA0, called from
  `Pig::Draw` (0x440D42) and from the generic draw of a pickup or a projectile
  (0x45E38C); a vehicle, a building and every other object leave that draw
  before the call (0x45E26A). The spot is a square of `Shad_org`, entry 15 of
  `Language/Tims/EXPLTIMS.MAD`: a 64×64 filled disc of one flat grey of 2/31
  with a hard edge. `library/shadow.md`; `lib/game/shadow.ts`,
  `three/shadowArt.ts`, `three/battle/shadows.ts`. `[exe]`
- **Its side is two thirds of the caller's size, less 10 for every 512 of
  height, never under half the size plus 10.** `r = size/3 − trunc(h/512·5)`,
  at least `trunc(size/4 + 5)`, `h` the thing's height over the terrain in the
  exe's own heights (twice ours, `toExeY`). A pig's size is 195, the corner
  radius of its box of 160 × 320 × 160, 195.96, made whole: 130 across on the
  ground, 106 from 1229 up. A
  projectile passes twice its collider's radius, and its centre's height
  (0x45E34D; `weapons/fire/grenade-centre.md` § The shadow): a lob's is its
  collider's own lift over the place the engine keeps, 63 for a grenade,
  undoubled (`lobCentreOver`; `unit/shadowCasts.spec.ts`) — 84 under a grenade
  lying or bobbing on the ground, 26 under a dart, 72 under a laid mine; a
  pickup a third of its box's corner radius — 40 under a skill crate, 36 under health, 52 under the medal, 58 under a drum.
  `library/shadow.md` § The size, 0x44EBA6..0x44EC47; the collider of every
  projectile kind is `weapons/fire/collider-by-kind.md`, the switch at
  0x432211. `[exe]`
- **It lies on the terrain under the thing's x, z, and bends with it.** Cut
  once per axis at the tile line it crosses, every corner of every piece on the
  ground under that corner, 5 up (`fromExeY(5)` here); never on a bridge deck, a
  roof or a hull. § The cut at the tile edges, § The pieces on the ground,
  0x44EC4D..0x44EF44. `[exe]`
- **A quarter opaque, after the ground, among everything else by distance.**
  Alpha 0x40 on every vertex, the ordinary alpha blend, the alpha test at 8, the
  depth tested and written: the ground shows through at 0.749, and a pig or a
  wall in front covers it. Here it is an unlit, see-through material in three's
  transparent pass, sorted by its centre; no light is added to the ground
  ([terrain.md](terrain.md)). § What the library does with it. `[exe]`
- **No spot under a swimming or drowning pig** (clips 5, 6 and 74, the flag the
  clip setter 0x440E30 keeps), **in the targeting view** (mode 9, 0x440B2B),
  under a pig not drawn — removed, disguised, the pig on turn in the rifle view
  — and **under a projectile sinking in water** (`[proj+0x84]`, 0x45E343;
  `FlightShot.sinking`). § A pig. `[exe]`
- `[gap]` **A pig inside a building or a vehicle.** The exe runs `Pig::Draw` for
  it and lays its spot at its seat; the remake does not draw a sheltered pig at
  all, so it lays none. Whether any of it shows past the walls is
  senyaak/pigs-disasm#256.
- **A swimming pig has its name plate instead** (0x459B20, called in the
  shadow's place): [hud.md](hud.md). `[exe]`
- `[gap]` **A pickup's resting height** is not read: its spot is sized from the
  centre of its mesh as the remake stands it, which on the ground keeps the
  sizes above. senyaak/pigs-disasm#256.
