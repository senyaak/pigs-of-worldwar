# The landscape — tiles, blocks and their light

- **A tile's terrain type is its LOW 5 BITS** (`and edx,1Fh`, 0x46fde4 — checked
  2026-08-12). The bits above are flags: 0x20 water, 0x40 mine, 0x80 wall.
  Measured over the shipped maps the same day: 1865 tiles carry type 11, and
  **not one of them is 0x0b** — 1857 are 0x2b and 8 are 0xab. An unmasked
  `=== 11` matches nothing at all. `[measured]`
- **Water is type 4 or 11 under the water bit, and then the art.** A pig swims
  only where the masked type is 4 (open water) or 11 (the swamp), the tile
  carries the water bit, and the texels under it are wet (`Pig::Walk`
  0x46ad8b..0x46ad93, then `IsInWater` 0x4a6fa0, `water/mask.md`). So the swamp
  swims where its art is wet and is walked where it is dry, like any shore,
  and a water-flagged tile of any other type is walked however wet its art.
  `TerrainQuery.isWater`, `WATER_TYPES` in `lib/game/terrain.ts`;
  `lib/game/watermask.ts` is `IsInWater`, which asks no type. `[exe]`
  Over the 61 shipped maps, all 1865 type-11 tiles carry the bit and wear art
  with wet texels (1281 all-wet, 584 mixed); of the 7625 water-flagged tiles of
  other types, 216 wear wet art and 3934 name a texture past the end of their
  map's PTG. `[measured]` `e2e/002/tiles.spec.ts`, "the shipped maps: what the
  swamp wears, and the water bit on other types".
- **The swamp POISONS whoever wades in it, swimmers included.** In the water's
  tick, a pig in the water whose tile's masked type is 11 skips the class
  exemption and gets the poison bit before the water's bite (0x470082 jumps
  to 0x4700de; `water/notes.md`, `movement/clips.md`). So a bog both drowns
  and poisons, the commando and the top ranks as much as anyone, and the
  poison then costs ten at each of the pig's own turns until a heal
  ([weapons/gas.md](weapons/gas.md)). `lib/game/drowning.ts`; spec
  `unit/poison.spec.ts`. `[exe]`
- **The commando and the top ranks are spared the water only in a game of one
  player.** Classes 4 and 14..16 take the exemption arm while `[0x5206F0]` is
  at most 1 (0x47008d, `water/notes.md`): the campaign and the training ground.
  In a MULTI-PLAYER battle, which is for two, they drown like anyone else.
  `drowns` in `lib/game/drowning.ts`, asked with `Game.playerCount`; spec
  `unit/twoPlayerBattle.spec.ts`. `[exe]`
- **The water bites only where a pig could swim.** The water's tick asks the
  masked type under the pig for 4 or 11 (0x46FF9B..0x46FFA3) before it asks
  `IsInWater` (0x46FFF3), and a tile of any other type leaves it at once
  (0x47013B, `water/notes.md`): no bite, no count, no walk to shore. So a pig
  on the wet art of one of the 216 water-flagged tiles of other types walks
  and takes nothing, as here, where the tick follows `isWater` (`inWater` in
  `lib/game/drowning.ts`). Spec `unit/swampWater.spec.ts`. `[exe]` The 216 are
  counted by `e2e/002/tiles.spec.ts`, above. `[measured]`
- `[exe]` **The swamp is drawn as any water is**: its all-translucent tiles
  left out of the ground, its mixed ones cut, and the grid under the map
  showing through — green on a map with any swamp ([water.md](water.md)).
  `water/drawing.md` § The swamp is green.
- `[gap]` **A pig swims the swamp at the ground's own height**: gameplay's
  water level (`waterLevelGrid`) leaves type-11 tiles out. Swimming on the bed
  is [#793](https://github.com/senyaak/pigs-of-worldwar/issues/793).
- **A block's world position is its PLACE in the file, and a file row runs −z.**
  `parsePmg` mirrors the row once so every consumer keeps "vertices run +x with
  the column and +z with the row". Proof: 0 of 4096 cells disagree with
  `Map::SampleHeight` on nine maps (`terrain/mirror.js`), against ~3500 the
  other way. `[measured]`

- **The ground carries its own light.** Each PMG vertex stores a brightness byte
  the original modulates the tile texture by, Gouraud across the triangle; it
  fits a light straight overhead with almost no ambient (ARCHI R² 0.81) and
  neighbouring blocks agree on shared vertices. `three/terrain.ts` draws it
  unlit, texture × shade. `[measured]` The texture is the file's in the
  mission's colours ([mission-colours.md](mission-colours.md)). `[exe]`
- **The ground's art is sampled bilinearly, both ways, with no mip levels.**
  The library sets one filter state for everything it draws, the ground
  included: MAGFILTER and MINFILTER once each, both LINEAR, at start-up only,
  and MIPFILTER never (`objects/prop-texturing.md` § The states it is drawn
  under, dll 0x10006521, 0x10006535, in dll 0x10006380; the ground's draw loop
  is the library's, `terrain/notes.md`). So a tile seen close up shades
  smoothly from texel to texel, never in blocks. `groundMap` in
  `three/terrain.ts`; specs `unit/groundFilter.spec.ts` and
  `e2e/002/ground-filter-paint.spec.ts` (a texel edge on the canvas is a
  ramp). The remake magnified NEAREST until #354. `[exe]`
- **A buried mine shows as ground, to a detector and nobody else.** Each mine
  tile within one tile of a COMMANDO, SAPPER, ENGINEER, SABOTEUR or HERO (classes
  4, 5, 6, 7, 14), on both axes, wears `Language/Tims/Mine.tim` in place of its
  own texture, with no turn or flip, at its own height and shade. The eyes are the
  whole side whose turn it is, not only the acting pig, and a dead detector keeps
  seeing until its body has left the map; the ground goes back as the pig walks on
  and when the turn passes. `scanner/visibility.md`, 0x4768C0, 0x4A6E30, 0x4A55BF;
  `lib/game/mines.ts` `revealed`, `three/mineGround.ts`. `[exe]` Play: "видят
  жёлто-чёрные текстуры там где есть мины". `[play]` The art is 32×32, opaque, a
  4×4 checkerboard of near-black and yellow. `[measured]` It takes the map's
  colours with the ground ([mission-colours.md](mission-colours.md)). `[exe]`
- **A trodden mine's tile stays lit until its ground is put back.** The tread
  clears the tile's bit and leaves the stamp, so a mine the side on turn had lit
  goes on showing yellow-and-black after it has gone off. It goes plain when a
  detector that had it in its 3×3 enters another tile (the 3×3 round the tile it
  left is written back, and the stamp pass skips a tile with no bit), when a
  pig of any class leaves the map, and when the turn passes. A detector that
  treads the mine itself puts it back at once, since the step onto it is its
  move into another tile; one blown off its tile by the bang does the same. A
  detector that comes up after the tread never lights it. `scanner/visibility.md`,
  0x4A6E30, 0x4A6F82, 0x47690B, 0x476B4A, 0x4A8AD8, 0x468229, 0x48F73C;
  `lib/game/mines.ts` `lingering`, `restoreAll`. `[exe]`
- **A mine's layer who is not a detector sees plain ground.** The reveal's test
  asks the pig's class and the tile's bit, and the bit has no owner
  (`scanner/visibility.md`, 0x4768ED, 0x476A49, 0x476B4A). `[exe]`
- **A laid mine is seen by everyone while its turn runs, and by nobody after.**
  Until the turn's end plants it, the mine is an ordinary drawn object, the
  `WE_APMIN` model with a shadow, and its draw asks no side, class or pig on turn;
  once planted, the object is deleted and nothing records who laid it, so the
  layer sees its tile as plain ground like anyone who is not a detector.
  `weapons/laid-mine-draw.md`, 0x4321E6, 0x45E110, 0x4A8985..0x4A899F. `[exe]`
  This replaces play's "нет - он видит мину саму" of 2026-11-28
  (senyaak/pigs-disasm#45), which holds for the laying turn only: until rc1 the
  exe answers ([../fleet/project.md](../fleet/project.md) § Sources).
- **A laid mine lies as `WE_APMIN`, out of the map's own archive.** Skills 35
  and 36 spawn kinds 38 and 39, whose ids, kind + 0x184, are 426 and 427, and
  the object name table points both at `WE_APMIN`, the model a trodden mine
  wears too; the builder takes it from the map's archive, and all 61 maps carry
  it. `weapons/laid-mine-draw.md`, 0x431F8A, 0x4D9680, 0x45E3D3;
  `lib/game/ammo.ts` `PROJECTILE_MODEL`, `three/mineArt.ts`. `[exe]` It lays
  the projectiles' shadow, 72 across ([shadow.md](shadow.md)).
- **A tile is two triangles**, split along the diagonal from its low corner
  to its far one, (x0, z0)–(x0 + 512, z0 + 512), for the height, the sphere's
  contact and the drawn mesh alike, so collision and visuals are one surface.
  The sampler counts its rows down z, so its `(col+1,row)–(col,row+1)` is that
  diagonal in the world (`terrain/height.md`, 0x4A5140, the compare at
  0x4A51B1: the alongZ half strictly where `tx < tz`); the heightfield's
  sphere test cuts V0–V3 (`movement/heightfield-sphere.md`, 0x40C420); the
  library's cell is emitted A B C, C D A from the far record and the low one
  (`terrain/notes.md`, 0x1000A910, 0x10003877, 0x1000396D). `TerrainQuery.patch`,
  `lib/game/sphereGround.ts`, `TILE_TRIANGLES` in `three/terrain.ts`; specs
  `unit/tileDiagonal.spec.ts`, `e2e/002/tile-diagonal.spec.ts` (every shipped
  map's height inside its tiles against the sampler's port) and
  `e2e/002/tile-diagonal-paint.spec.ts` (the picture). The remake cut the other
  way until #491: the world had been mirrored when the split was chosen.
  `[exe]`
- **The ground has one side: an eye under it does not see it, and the sky stands
  in its place.** Its triangles go clockwise as seen from above, and the library
  drops what turns the other way on the screen. So do a shadow's, a print's and
  a scorch's, the tile that shows a mine, and the water grid under the map.
  The throw view is the one the exe does not hold 768 over the ground, so it is
  there this shows: at the foot of a steep hill, or in a vehicle at the foot of a
  milder one. `library/ground-from-below.md`, `_d3d.dll` 0x10006404, 0x1000A910,
  0x100042D6, 0x1000B6B9; the camera 0x4A0BD4. `TOP_SIDE` in `three/topSide.ts`;
  specs `unit/groundFromAbove.spec.ts`, `e2e/002/ground-from-below.spec.ts`.
  `[exe]`
- `[gap]` **Looking down from close under the ground, the exe still shows some of
  it.** It does not divide by a depth of 937 or less (`_d3d.dll` 0x10013BC9), which
  turns some of the nearest cells round to the side that is drawn
  (`library/ground-from-below.md` § The near ground is bent, and that can turn a
  cell over). Here an eye under the ground sees none of it, whichever way it looks.
  The throw view was not found in that place. senyaak/pigs-of-worldwar#1955.
- **`MapTileSlip` is not slip**: it is which half or diagonal of a wall tile is
  solid, read by `Map::IsBlocked` (0x4a7000) and by no other reader of that
  byte. `[exe]`
- **The tile's rotate/flip byte is one flip bit and a 0..3 turn COUNT** (bits
  1-2), flip applied first. The four UVs are a ring round the quad. The turn's
  DIRECTION is the one thing here measured rather than read — the disassembly
  composes to a forward shift and the shipped maps say backward (883 steep
  tiles, `terrain/turn.js`), and the residual is now an unfound v-convention
  flip in the TIM → page path. `[measured]`

- **Never compare a tile's type byte whole** — mask with `0x1f` first.

- **Never add a light to the ground.** Lighting those polygons again — with the
  per-face normals `computeVertexNormals` gives split vertices — is the
  faceting the baked shade replaces.

- **Do not tune the tile turn table by eye, and do not make it a setting.** It
  is pinned byte by byte in `e2e/000/terrain-viewer.spec.ts`.
