# The generated level

A map whose name starts `GEN` is not read from its files: the exe makes its
ground at load, from the set's `.GEN` text and a level code (MULTI-PLAYER →
SELECT LEVEL → GENERATE). The reading is in the disasm repo:
`terrain/gen-ground.md` (the steps, the heights, the flood, the random),
`terrain/gen-file.md` (the `.GEN` and the work buffer), `terrain/gen-codes.md`
(the terrain codes, the fitting, the interior), `objects/hull-water-reach.md`
§ The generated level makes its own ground (the tile pass, the large sites) and
`frontend/level-code.md` (the code). `lib/game/generated/`; spec
`unit/generatedGround.spec.ts`.

What is built is the ground as a pure engine module, from a code to the PMG
buffer the exe would hold. Nothing opens a generated level yet: the GENERATE
menu that gives the code is #545, and the objects, pigs, crates and mines are
#544.

## The code

- `[exe]` **A code names a ground set, its parameters and a seed.** The
  launch hashes the code's bytes 4..10 (each character ASCII − 0x1F) from its
  length, or from 0 under four characters, draws the set, height, water,
  hills, mines and large objects from it (0x41A710), and hashes it again from
  3 for the generator's stream (0x41A507). So only the last seven characters
  and the length count, and every code of one to three characters is one
  level. `frontend/level-code.md` § From a code. `levelFromCode`.
- `[exe]` **The generator draws from the C runtime's `rand`** (0x4AE3E0), not
  from the battle's stream. `crtRand.ts`.

## The ground

- `[exe]` **The `.GEN` is read the way the exe searches it**: `JOINS` for each
  `+n` found past `TEXTURES`, `TEXTINFO` below that count, `TOTAL` at the
  keyword + 5, `INTERIOR` entry by entry, `snow` anywhere.
  `terrain/gen-file.md` § The parse. `parseGen`.
- `[exe]` **The heights**: boxes of 5×5 vertices 81 high and of one vertex 3
  high at random columns and rows, stretched to 1000..`4000 + 600·height`,
  smoothed three times with the map's first row and column held at 1000.
  `terrain/gen-ground.md` § The heights, 0x453620, 0x452050, 0x452210.
  `heights.ts`.
- `[exe]` **The flood**, when `TOTAL` is over 24 (all six sets): one level
  fitted so that `water·2401/13` of the 49×49 middle tiles lie under it, the
  ground under it raised to it, its tiles code 0xB, the shore fitted with the
  flood's edge pieces and the dry tiles touching it given `JOINS[2]`.
  `water/drawing.md`, 0x451C10, 0x451B20. `flood.ts`.
- `[exe]` **The dry bands**: the high ground is every empty tile whose vertex
  is over `max − (max − min)/12` — a twelfth, where `terrain/gen-codes.md`
  says a sixth (0x451E97..0x451E99; the disasm PR of this change corrects
  it); then blocking in and joining. 0x451E4E..0x451F3B. `bands.ts`, `fit.ts`.
- `[exe]` **The interior**: seeds of a further terrain on one kind of tile,
  grown and edged as the `.GEN` says. 0x4518B0. The growth tests no bound, so
  the code grid is one buffer with the heights' copy before it and the turn
  grid after it, as the exe lays them (`work.ts`). `interior.ts`.
- `[exe]` **The large sites**: up to `[0x520768]` sites, two fewer for each
  pig over eight on the field, each drawn up to 201 times (a site passing on the 201st dropped, a defect
  built as the exe has it, [exe-fixes.md](exe-fixes.md)) and kept off water,
  steep ground and earlier sites, its ground levelled to a 7×7 flat with the
  ground round it eased in. 0x452CC0, 0x452980, 0x452410. `sites.ts`.
- `[exe]` **The tiles**: a code's type is `TEXTINFO[c / 10 + 1]` (code 0
  `TEXTINFO[0]`), one lower for a multiple of ten over water or lava; the
  water bit for type 4 off a multiple of ten, or type 0xB; the texture
  `4·slot + rand % 4`; the turn's low three bits as the tile's rotate-and-flip
  byte. 0x454350, 0x454300, 0x454240. `tileType.ts`, `pmgOut.ts`.
- `[exe]` **The PMG is never read**: the heights and tiles are written into
  a PMG-shaped buffer (0x4541A0, 0x454350) and the remake hands it to the same
  reader as a file's, `parsePmg`. `ground.ts`.
- `[measured]` **One code, one ground, the exe's**: for one code of each set,
  the level, the heights, the codes by kind, the large sites, the water-bit
  tiles, the turns and the random after the tile pass are what
  `terrain/gen-level.py` prints from the exe run in `tools/xemu.py`.

## Not built yet

- `[gap]` **The mines' tiles**: the fields are drawn (`mineFields.ts`, so the
  stream after them is the exe's), but which tiles each covers, and the mine
  bit and mine texture the tile pass gives them, are #544's.
- `[gap]` **The objects**, pigs and crates on the ground: #544.
- `[gap]` **Opening a generated level**: the GENERATE menu and the level load
  that would call `generateGround` are #545.
- `[gap]` **The mirrored level** (CUSTOM LEVEL OPTIONS' MIRRORED row): the
  boxes' copies and the mines' second field are not built; a code never sets
  it. `terrain/gen-ground.md` § The mirrored level.
- **Open in the reading**: the bytes the generator never writes — each
  vertex's baked light among them — are what the game's heap held
  (`terrain/gen-ground.md` § Reads before writes); here they are 0, as in the
  emulator.
