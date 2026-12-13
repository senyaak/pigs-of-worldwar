// A GENERATED LEVEL'S OBJECTS, PIGS, CRATES AND MINES, as the exe's level
// generator and its drop make them. Pure: lib/game/generated/.
//
// `[exe]` `objects/gen-objects.md` (the object list, the pigs 0x453980, the
// crates 0x4532B0, the mines 0x4531F0 and 0x452EF0) and
// `skills/crate-makers.md` § The generated level's crates in the disasm repo.
// The objects of two levels are `[measured]`: `terrain/gen-level.py` runs the
// generator and 0x454150 out of `warhogs_.exe` in `tools/xemu.py`. The
// templates' records are `[measured]` by `objects/gen-objects.py`. No game file
// is read here.

import { test, expect } from '@playwright/test'

import { BLOCK_SIZE, TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { MapCells } from '../src/lib/game/mapCells'
import { CRATE_TABLE, DEFAULT_PICK_UPS, crateRow, placeCrates } from '../src/lib/game/generated/crates'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { parseGen } from '../src/lib/game/generated/genFile'
import { generateGround } from '../src/lib/game/generated/ground'
import type { GeneratedGround } from '../src/lib/game/generated/ground'
import { largeObjects } from '../src/lib/game/generated/largeObjects'
import { GroundSet, levelFromCode } from '../src/lib/game/generated/levelCode'
import { FieldShape } from '../src/lib/game/generated/mineFields'
import type { MineField } from '../src/lib/game/generated/mineFields'
import { mineGrid, mineIndex } from '../src/lib/game/generated/mineTiles'
import { busyGrid, busyIndex, dropPigs, dropStream } from '../src/lib/game/generated/pigDrop'
import { tileType, wetCode } from '../src/lib/game/generated/tileType'
import { PIGS_ON_FIELD, SETS } from './generatedSets'

function ground(code: string): GeneratedGround {
  const { parameters, seed } = levelFromCode(code)
  return generateGround(SETS[parameters.groundSet], parameters, seed, PIGS_ON_FIELD)
}

// `[measured]` `objects/gen-objects.py`: each set's LARGE records in its
// template POG — the object type (field 7), field 9 and the health (field 12);
// field 13's low byte is 0x3F on every one.
const TEMPLATES: Partial<Record<GroundSet, [string, number, number, number][]>> = {
  [GroundSet.Snow]: [['TANK', 154, 6, 255], ['AM_TANK', 151, 6, 255], ['PILLBOX', 96, 7, 255], ['BIG_GUN', 99, 16, 255]],
  [GroundSet.Mud]: [['TANK', 66, 6, 25], ['AM_TANK', 134, 6, 25], ['PILLBOX', 72, 7, 25], ['BIG_GUN', 75, 16, 25]]
}

function record(name: string, type: number, field9: number, health: number): MapObject {
  const fields = new Int16Array(FIELD_COUNT)
  fields[7] = type
  fields[9] = field9
  fields[12] = health
  fields[13] = 0x3f
  return objectFromFields(name, fields)
}

function template(set: GroundSet): MapObject[] {
  const rows = TEMPLATES[set]
  if (rows === undefined) throw new Error(`no template for set ${set}`)
  return rows.map(([name, type, field9, health]) => record(name, type, field9, health))
}

/** One object as `terrain/gen-level.py` prints it: name, x, y, z, yaw, health. */
type Printed = [string, number, number, number, number, number]

// `[measured]` `terrain/gen-level.py`: the object list 0x454150 builds, and the
// random after it.
const OBJECT_LEVELS: { code: string; set: GroundSet; objects: Printed[]; after: number }[] = [
  {
    code: 'ABCDEFGHIJK', set: GroundSet.Snow, after: 455353964,
    objects: [
      ['PILLBOX', 4608, 3260, -2048, 2603, 255], ['PILLBOX', 5632, 3142, -6656, 1906, 255], ['PILLBOX', 5120, 3633, 6144, 2597, 255],
      ['TANK', 4608, 3187, 2048, 402, 255], ['TANK', 1536, 3268, -7680, 2852, 255]
    ]
  },
  {
    // GENMUD's template carries 25 health on its large records (objects/vehicle-wreck.md).
    code: 'MUDLEVELCDX', set: GroundSet.Mud, after: 1811378035,
    objects: [
      ['TANK', -2048, 2880, -4608, 445, 25], ['PILLBOX', 2048, 2701, -2560, 1430, 25], ['PILLBOX', 0, 2954, 1536, 2961, 25],
      ['PILLBOX', 0, 4387, 7680, 3063, 25]
    ]
  }
]

test.describe('R1 the large objects', () => {
  for (const level of OBJECT_LEVELS) {
    test(`${level.code}: one copied template record per site, named, placed and turned as the exe does`, { tag: '@nodata' }, () => {
      const made = ground(level.code)
      const objects = largeObjects(made, SETS[level.set], template(level.set))
      // [measured] terrain/gen-level.py: 0x452D30's records (fields 0, 1, 2, 5, 12) and the random after them.
      expect(objects.map((o): Printed => [o.name, o.fields[0], o.fields[1], o.fields[2], o.fields[5], o.fields[12]])).toEqual(level.objects)
      expect(made.rand.state).toBe(level.after)
    })
  }

  test('x, y and z from the site; the name rand % N + 1 of the LARGE list; the yaw rand & 0xFFF', { tag: '@nodata' }, () => {
    const made = ground('ABCDEFGHIJK')
    const stream = new CrtRand(made.rand.state)
    const objects = largeObjects(made, SETS[GroundSet.Snow], template(GroundSet.Snow))
    made.sites.forEach((site, k) => {
      const o = objects[k]
      // exe: objects/gen-objects.md, 0x452B65..0x452B73 then 0x452E49..0x452E6A — per site a name draw, then a yaw draw.
      expect(o.name).toBe(['TANK', 'AM_TANK', 'PILLBOX', 'BIG_GUN'][stream.below(4)])
      expect(o.fields[5]).toBe(stream.next() & 0xfff)
      // exe: 0x452DD7..0x452DF4 and 0x452E2D..0x452E45 — x = (col − 32)·512, z = (32 − row)·512.
      expect(o.fields[0]).toBe((site.col - 32) * 512)
      expect(o.fields[2]).toBe((32 - site.row) * 512)
      // exe: 0x452DF8..0x452E29 — y = the site vertex's height word + 32 × field 9.
      expect(o.fields[1]).toBe(made.work.height(site.col, site.row) + 32 * o.fields[9])
    })
  })

  test('a site that found no place in its draws gets no object', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x452AE5 — ABCDEFGHIJK asks six large objects
    // ([measured] terrain/gen-level.py: params large 6) and finds five sites.
    const { parameters } = levelFromCode('ABCDEFGHIJK')
    expect(parameters.large).toBe(6)
    const made = ground('ABCDEFGHIJK')
    expect(largeObjects(made, SETS[GroundSet.Snow], template(GroundSet.Snow))).toHaveLength(5)
  })

  test('a name the template lacks copies its last record; every other field is the template’s', { tag: '@nodata' }, () => {
    const made = ground('ABCDEFGHIJK')
    const last = record('STUMP2', 77, 3, 99)
    last.fields[20] = 1234
    // exe: objects/gen-objects.md, 0x452C94..0x452CAB — no record of the name: the template's last.
    const objects = largeObjects(made, { ...SETS[GroundSet.Snow], large: ['NOTHERE'] }, [record('TANK', 154, 6, 255), last])
    for (const o of objects) {
      expect(o.name).toBe('STUMP2')
      // exe: 0x452DBB..0x452DC6 — the whole 0x5E-byte record copied first.
      expect(o.fields[20]).toBe(1234)
      expect(o.fields[12]).toBe(99)
      expect(o.type).toBe(77)
    }
  })

  test('the LARGE list is read as the exe reads it', { tag: '@nodata' }, () => {
    // exe: objects/gen-objects.md, 0x4526D0 (LARGE past OBJECTS), 0x452C16 (N), 0x4527A0 and
    // 0x452B80..0x452BAD (the text after the p-th `+` up to the `/`).
    const text = ['TEXTURES:', 'TOTAL 80', 'TEXTINFO:', '+0:5', 'LARGE 9 is not the list', 'OBJECTS:', 'SMALL 1', '+BUSH1/', 'LARGE 2', '+TANK/', '+BIG_GUN/', 'END:'].join('\r\n')
    expect(parseGen(text).large).toEqual(['TANK', 'BIG_GUN'])
  })
})

/** A map of the remake's own for the drop: every tile dry and of type 1, the ground flat at 1000, with the changes given. */
function cells(flags: Map<string, number> = new Map(), heights: Map<string, number> = new Map()): MapCells {
  return {
    flags: (tx, tz) => flags.get(`${tx},${tz}`) ?? 1,
    height: (tx, tz) => heights.get(`${tx},${tz}`) ?? 1000
  }
}

test.describe('R2 the pigs', () => {
  test('the busy grid: water, a wall or a mine and the 3×3 round it; slopes over 700; the border; the objects’ 2×2', { tag: '@nodata' }, () => {
    // exe: objects/gen-objects.md § The pigs, 0x4539DA..0x453A91 — a tile of type 4 or 0xB, or with
    // bit 7 or bit 6, makes its 3×3 busy.
    const flags = new Map([['20,20', 4], ['30,20', 0x0b], ['40,20', 0x81], ['20,40', 0x41]])
    // exe: 0x453B30..0x453B3E — the four corners' samples (doubled, mapCells.ts) over 700 apart.
    // A cell's height is the vertex at its low-x, high-z corner: cell (30, 30) is vertex (30, 31).
    const heights = new Map([['30,30', 1351], ['36,30', 1350]])
    const busy = busyGrid(cells(flags, heights), [objectFromFields('TANK', Int16Array.from([8 * 512, 0, -7 * 512, ...new Array(FIELD_COUNT - 3).fill(0)]))])
    for (const [c, r] of [[20, 20], [30, 20], [40, 20], [20, 40]]) {
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) expect(busy[busyIndex(c + dc, r + dr)], `${c + dc},${r + dr}`).toBe(1)
      expect(busy[busyIndex(c + 2, r)]).toBe(0)
    }
    // Vertex (30, 31) is 351 over its neighbours, 702 in the sampler's units: the tiles that
    // have it as a corner are busy. Vertex (36, 31) is 350 over, 700: not steeper than 700.
    expect(busy[busyIndex(30, 30)]).toBe(1)
    expect(busy[busyIndex(29, 30)]).toBe(1)
    expect(busy[busyIndex(36, 30)]).toBe(0)
    expect(busy[busyIndex(35, 30)]).toBe(0)
    // exe: 0x453B69..0x453BBD — ten tiles on every side.
    expect(busy[busyIndex(9, 30)]).toBe(1)
    expect(busy[busyIndex(54, 30)]).toBe(1)
    expect(busy[busyIndex(30, 9)]).toBe(1)
    expect(busy[busyIndex(30, 54)]).toBe(1)
    expect(busy[busyIndex(10, 30)]).toBe(0)
    expect(busy[busyIndex(53, 30)]).toBe(0)
    // exe: 0x453BE5..0x453C59 — a vehicle or building at x = 8·512, z = −7·512 (tile corner
    // 40, 25) makes tiles 39..40 by 24..25 busy.
    for (const [c, r] of [[40, 25], [39, 25], [40, 24], [39, 24]]) expect(busy[busyIndex(c, r)]).toBe(1)
    expect(busy[busyIndex(41, 25)]).toBe(0)
    expect(busy[busyIndex(40, 26)]).toBe(0)
  })

  test('each pig: a free tile drawn column then row, its centre, standing 160 over the ground, turned by rand % 4095', { tag: '@nodata' }, () => {
    const map = cells()
    const rand = new CrtRand(12345)
    const stream = new CrtRand(12345)
    const drop = dropPigs(map, [], [0, 0, 0, 0, 1, 1, 1, 1], { mirrored: false, teams: 2 }, rand)
    const seen = new Set<number>()
    for (const pig of drop.pigs) {
      // exe: objects/gen-objects.md, 0x453D2C..0x453D52 — column rand % 44 + 10, then row, drawn
      // again while busy; each pig's own tile is marked after it (0x453F0E..0x453F18).
      let col: number
      let row: number
      do {
        col = stream.below(44) + 10
        row = stream.below(44) + 10
      } while (seen.has(busyIndex(col, row)))
      seen.add(busyIndex(col, row))
      expect([pig.col, pig.row]).toEqual([col, row])
      // exe: 0x453E68..0x453E77 — the tile's centre, (col − 32)·512 + 256.
      expect(pig.x).toBe((col - 32) * 512 + 256)
      expect(pig.z).toBe((row - 32) * 512 + 256)
      // exe: 0x453E85, movement/collision-box.md — Pig::GetGroundY, the sample (2 × 1000) + 160.
      expect(pig.standing).toBe(2160)
      // exe: 0x453EDA..0x453EE5 — the turn rand % 0xFFF.
      expect(pig.turn).toBe(stream.below(0xfff))
    }
    expect(rand.state).toBe(stream.state)
  })

  test('with every tile busy, 1001 draws and then 4095 steps on: the tile before the last draw', { tag: '@nodata' }, () => {
    // Water on every tested tile: with the border, the whole grid is busy.
    const flags = new Map<string, number>()
    for (let c = 4; c <= 58; c++) for (let r = 4; r <= 58; r++) flags.set(`${c},${r}`, 4)
    const stream = new CrtRand(7)
    let col = 0
    let row = 0
    // exe: objects/gen-objects.md, 0x453D5C..0x453D6B — at most 1001 draws.
    for (let k = 0; k < 1001; k++) {
      col = stream.below(44) + 10
      row = stream.below(44) + 10
    }
    // exe: 0x453D83..0x453DB2 — column + 1, past 63 back to 0 and row + 1, until the count
    // reaches 0x13E8: 4095 steps, one short of the whole grid.
    const step = (row * 64 + col + 4095) % 4096
    const drop = dropPigs(cells(flags), [], [0], { mirrored: false, teams: 2 }, new CrtRand(7))
    expect([drop.pigs[0].col, drop.pigs[0].row]).toEqual([step % 64, Math.floor(step / 64)])
  })

  test('mirrored, two teams: the k-th pig of the second takes the row-mirror of the first’s, water and all', { tag: '@nodata' }, () => {
    // Water everywhere on rows 4..30: the first team lands in rows 32..53, its mirror in 10..31.
    const flags = new Map<string, number>()
    for (let c = 4; c <= 58; c++) for (let r = 4; r <= 30; r++) flags.set(`${c},${r}`, 4)
    const drop = dropPigs(cells(flags), [], [3, 3, 3, 5, 5, 5], { mirrored: true, teams: 2 }, new CrtRand(99))
    for (let k = 0; k < 3; k++) {
      const first = drop.pigs[k]
      const second = drop.pigs[3 + k]
      // exe: objects/gen-objects.md, 0x453E37..0x453E66 — two teams: row 63 − row, the column kept.
      expect([second.col, second.row]).toEqual([first.col, 63 - first.row])
      // exe: 0x453E66 falls through to 0x453E68 — the mirrored tile is not looked up (a defect,
      // docs/facts/exe-fixes.md): the second team stands in the water.
      expect(second.row).toBeLessThanOrEqual(31)
    }
  })

  test('mirrored, four teams: the second team’s column turned over, the third’s row, the fourth’s both', { tag: '@nodata' }, () => {
    const drop = dropPigs(cells(), [], [0, 0, 1, 1, 2, 2, 3, 3], { mirrored: true, teams: 4 }, new CrtRand(5))
    for (let k = 0; k < 2; k++) {
      const { col, row } = drop.pigs[k]
      // exe: 0x453E42..0x453E66, the table built at 0x4539AB..0x4539C6: {1,0}, {0,1}, {1,1}.
      expect([drop.pigs[2 + k].col, drop.pigs[2 + k].row]).toEqual([63 - col, row])
      expect([drop.pigs[4 + k].col, drop.pigs[4 + k].row]).toEqual([col, 63 - row])
      expect([drop.pigs[6 + k].col, drop.pigs[6 + k].row]).toEqual([63 - col, 63 - row])
    }
  })

  test('not mirrored, every team draws its own tiles', { tag: '@nodata' }, () => {
    const drop = dropPigs(cells(), [], [0, 1], { mirrored: false, teams: 2 }, new CrtRand(5))
    expect([drop.pigs[1].col, drop.pigs[1].row]).not.toEqual([drop.pigs[0].col, 63 - drop.pigs[0].row])
  })

  test('on one machine the drop reseeds from the clock; over a network it goes on', { tag: '@nodata' }, () => {
    // exe: objects/gen-objects.md, 0x45398A..0x4539A2 — srand(the millisecond clock) unless [0x51ABC8].
    const generator = new CrtRand(42)
    expect(dropStream(true, 777, generator)).toBe(generator)
    expect(dropStream(false, 777, generator).state).toBe(777)
  })
})

test.describe('R3 the crates', () => {
  test('nineteen rows weighing 30; the first takes four draws in 30, 58 AIR STRIKE none', { tag: '@nodata' }, () => {
    // exe: skills/crate-makers.md § The generated level's crates, 0x4533A6..0x453473.
    expect(CRATE_TABLE).toHaveLength(19)
    expect(CRATE_TABLE.reduce((sum, row) => sum + row.weight, 0)).toBe(30)
    // exe: 0x453569..0x453579 — r less each weight until 0 or under: off by one (docs/facts/exe-fixes.md).
    const drawn = new Map<number, number>()
    for (let r = 0; r < 30; r++) drawn.set(crateRow(r).skill, (drawn.get(crateRow(r).skill) ?? 0) + 1)
    expect(drawn.get(50)).toBe(4)
    expect(crateRow(0)).toEqual({ skill: 50, amount: 2, weight: 3 })
    expect(drawn.get(59)).toBe(1)
    expect(drawn.has(58)).toBe(false)
    expect(drawn.get(31)).toBe(1)
  })

  test('PICK-UPS × 5 crates on free tiles inside the border, at the centre, 64 over the ground; the grid left as it was', { tag: '@nodata' }, () => {
    // exe: frontend/level-code.md — a level from a code keeps PICK-UPS as the defaults leave it, SOME, 1 (0x41AAB1).
    expect(DEFAULT_PICK_UPS).toBe(1)
    const map = cells()
    const busy = busyGrid(map, [])
    const before = busy.slice()
    const stream = new CrtRand(3)
    const crates = placeCrates(map, busy, 2, new CrtRand(3))
    // exe: objects/gen-objects.md § The crates, 0x4534C4..0x4534DA — [0x52076C] × 5.
    expect(crates).toHaveLength(10)
    for (const crate of crates) {
      // exe: 0x4534E0..0x45350E — column, then row, rand % 44 + 10; then rand % 30 (0x453557).
      expect(crate.col).toBe(stream.below(44) + 10)
      expect(crate.row).toBe(stream.below(44) + 10)
      expect(crate.skill).toBe(crateRow(stream.below(30)).skill)
      // exe: 0x453530..0x453554 — the tile's centre, the sample (2 × 1000) + 64.
      expect(crate.x).toBe(crate.col * 512 - 0x3f00)
      expect(crate.z).toBe(crate.row * 512 - 0x3f00)
      expect(crate.y).toBe(2064)
    }
    // exe: nothing in 0x4534E0..0x4535F9 writes the grid: two crates may share a tile.
    expect(Buffer.from(busy).equals(Buffer.from(before))).toBe(true)
  })

  test('one budget of 1000 busy draws for the whole level: past it every crate left is skipped', { tag: '@nodata' }, () => {
    const busy = new Uint8Array(4096).fill(1)
    const rand = new CrtRand(11)
    // exe: objects/gen-objects.md § The crates, 0x453510..0x45352A — the first crate draws 1001
    // times and is skipped; each crate after it draws once, is busy past the budget, and is
    // skipped too, with no contents drawn (a defect, docs/facts/exe-fixes.md).
    expect(placeCrates(cells(), busy, 2, rand)).toEqual([])
    const stream = new CrtRand(11)
    for (let k = 0; k < 2 * (1001 + 9); k++) stream.next()
    expect(rand.state).toBe(stream.state)
  })
})

/** A field of the remake's own, as 0x452EF0 would have drawn it. */
const field = (shape: FieldShape, col: number, row: number, radius: number, gaps: number[] = [], alongRow = false): MineField => ({ shape, col, row, radius, gaps, alongRow })

test.describe('R4 the mines', () => {
  test('a disc of radius r/2, each row one short of its right end, its sines cut', { tag: '@nodata' }, () => {
    // exe: objects/gen-objects.md § The mines, 0x452F0D..0x452FBB — radius 10 gives h 5. The
    // exe's turn, 6.2831854 (0x4BC7E8), is a hair over 2π, so the sine at a quarter turn scales
    // to 4095.99… and is cut to 4095 (0x4AE390 chops): s = 4095·5/4096 cut, 4. The row there is
    // the field's own, filled from col − 4 to col + 3.
    const grid = mineGrid([field(FieldShape.Disc, 30, 30, 10)])
    for (let c = 26; c <= 33; c++) expect(grid[mineIndex(c, 30)], `${c}`).toBe(1)
    expect(grid[mineIndex(34, 30)]).toBe(0)
    expect(grid[mineIndex(25, 30)]).toBe(0)
    // Nothing farther than h from the centre.
    for (let c = 0; c < 64; c++) for (let r = 0; r < 64; r++) if (grid[mineIndex(c, r)] === 1) expect(Math.hypot(c - 30, r - 30)).toBeLessThanOrEqual(5.5)
  })

  test('a ring of radius r at (col ± r·sin θ, row + r·cos θ), its gaps cleared at (col + r·cos φ, row + r·sin φ)', { tag: '@nodata' }, () => {
    // exe: 0x452FCD..0x45306F — at θ = 0 the cosine is 1 and scales to 4096: (col, row + r).
    // At a quarter turn the sine is cut to 4095 (as for the disc): (col ± (r − 1), row).
    const ring = mineGrid([field(FieldShape.Ring, 30, 30, 8, [])])
    expect(ring[mineIndex(30, 38)]).toBe(1)
    expect(ring[mineIndex(37, 30)]).toBe(1)
    expect(ring[mineIndex(23, 30)]).toBe(1)
    expect(ring[mineIndex(38, 30)]).toBe(0)
    expect(ring[mineIndex(30, 30)]).toBe(0)
    // The next point round, θ of 8 steps: the cosine scales to 4095.69, cut to 4095: (col, row + 7).
    expect(ring[mineIndex(30, 37)]).toBe(1)
    // exe: 0x453075..0x45312B — a gap from a quarter turn clears (col + r·cos φ, row + r·sin φ),
    // the sine cut again: (col, row + 7) goes, (col, row + 8) stays.
    const gapped = mineGrid([field(FieldShape.Ring, 30, 30, 8, [1024, 1024, 1024, 1024])])
    expect(gapped[mineIndex(30, 37)]).toBe(0)
    expect(gapped[mineIndex(30, 38)]).toBe(1)
    expect(gapped[mineIndex(37, 30)]).toBe(1)
  })

  test('a line right across, four gaps of four from each start; a later field clears an earlier one’s mines', { tag: '@nodata' }, () => {
    // exe: 0x453139..0x4531E9 — `rand & 1` clear: the row; four gaps of four.
    const grid = mineGrid([field(FieldShape.Line, 30, 20, 5, [8, 20, 21, 50], true)])
    const marked = Array.from({ length: 64 }, (_, c) => grid[mineIndex(c, 20)])
    const cleared = [8, 9, 10, 11, 20, 21, 22, 23, 24, 50, 51, 52, 53]
    marked.forEach((m, c) => expect(m, `${c}`).toBe(cleared.includes(c) ? 0 : 1))
    expect(grid[mineIndex(30, 21)]).toBe(0)
    // A column line's gaps clear the row line's mines where they cross.
    const both = mineGrid([field(FieldShape.Line, 30, 20, 5, [60, 60, 60, 60], true), field(FieldShape.Line, 30, 20, 5, [18, 40, 40, 40], false)])
    expect(both[mineIndex(30, 20)]).toBe(0)
    expect(both[mineIndex(30, 22)]).toBe(1)
    // exe: 0x452EC4..0x452ED8 — a point off the grid is dropped.
    expect(() => mineGrid([field(FieldShape.Ring, 2, 2, 14, [])])).not.toThrow()
  })

  test('the tile pass: a marked dry tile gets the mine bit and MINE_TEXTURES + its slot; no wet tile is mined', { tag: '@nodata' }, () => {
    const made = ground('ABCDEFGHIJK')
    const settings = SETS[GroundSet.Snow]
    let mined = 0
    for (let b = 0; b < 256; b++) {
      for (let t = 0; t < 16; t++) {
        const col = (b % 16) * 4 + (t % 4)
        const row = Math.floor(b / 16) * 4 + Math.floor(t / 4)
        const at = b * BLOCK_SIZE + 0x70 + 16 * t
        const code = made.work.code(col, row)
        const flag = made.pmg[at + 6]
        // exe: objects/gen-objects.md § The mines, 0x454442 and 0x454455..0x454463.
        const expected = made.mines[mineIndex(col, row)] === 1 && !wetCode(settings, code)
        expect((flag & TILE_MINE) !== 0, `${col},${row}`).toBe(expected)
        expect((flag & TILE_MINE) !== 0 && (flag & TILE_WATER) !== 0).toBe(false)
        expect(flag & 0x1f).toBe(tileType(settings, code))
        if (expected) {
          mined++
          // 0x45445F..0x454475 — MINE_TEXTURES 64 plus the drawn texture over four: 64..79 on slots 0..15.
          expect(made.pmg[at + 11]).toBeGreaterThanOrEqual(settings.mineTextures)
        }
      }
    }
    // [measured] terrain/gen-level.py: 395 mined tiles on ABCDEFGHIJK.
    expect(mined).toBe(395)
  })
})
