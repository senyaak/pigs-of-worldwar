// A GENERATED LEVEL'S GROUND, made the way the exe's level generator makes it:
// the heights, the flood, the dry bands, the interior, the large sites and the
// tiles, from a level code. Pure: lib/game/generated/.
//
// `[exe]` `terrain/gen-ground.md`, `terrain/gen-file.md`, `terrain/gen-codes.md`
// and `objects/hull-water-reach.md` § The generated level makes its own ground in
// the disasm repo. The levels' numbers are `[measured]`: `terrain/gen-level.py`
// runs the generator out of `warhogs_.exe` in `tools/xemu.py` for a code and
// prints them. No game file is read here: each set's `.GEN` numbers are
// `terrain/gen-file.md` § The six files' table.

import { test, expect } from '@playwright/test'

import { BLOCK_SIZE, TILE_WATER } from '../src/lib/formats/pmg'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { flood } from '../src/lib/game/generated/flood'
import { parseGen } from '../src/lib/game/generated/genFile'
import type { GenSettings } from '../src/lib/game/generated/genFile'
import { generateGround } from '../src/lib/game/generated/ground'
import type { GeneratedGround } from '../src/lib/game/generated/ground'
import { FLOOR, buildHeights, ceilingOf } from '../src/lib/game/generated/heights'
import { GroundSet, levelFromCode } from '../src/lib/game/generated/levelCode'
import { tileTexture, tileType, wetCode } from '../src/lib/game/generated/tileType'
import { Code, GenWork, SIDE } from '../src/lib/game/generated/work'

// `terrain/gen-file.md` § The six files: TOTAL, MINE_TEXTURES, JOINS (n→),
// TEXTINFO 0..k, INTERIOR (terrain: TRIES, TARGET, SPREAD, WIGGLY); `snow` only
// in GENSNOW's header line (§ Quirks of the search).
const SETS: Record<GroundSet, GenSettings> = {
  [GroundSet.Brack]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 0], textInfo: [1, 1, 4, 5], snow: false,
    interior: [{ terrain: 3, tries: 8, target: 0, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Chalk]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 0], textInfo: [1, 5, 4, 1], snow: false,
    interior: [{ terrain: 3, tries: 8, target: 0, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Desert]: {
    total: 105, mineTextures: 84, joins: [0, 0, 1, 1, 3], textInfo: [7, 7, 4, 5, 5], snow: false,
    interior: [
      { terrain: 3, tries: 5, target: 1, spread: 100, wiggly: 2 },
      { terrain: 4, tries: 4, target: 3, spread: 70, wiggly: 1 }
    ]
  },
  [GroundSet.Lava]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 2], textInfo: [5, 1, 11, 11], snow: false,
    interior: [{ terrain: 3, tries: 5, target: 2, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Mud]: {
    total: 80, mineTextures: 64, joins: [0, 0, 1, 2], textInfo: [5, 0, 10, 4], snow: false,
    interior: [{ terrain: 3, tries: 10, target: 2, spread: 80, wiggly: 1 }]
  },
  [GroundSet.Snow]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 2], textInfo: [5, 9, 8, 4], snow: true,
    interior: [{ terrain: 3, tries: 3, target: 2, spread: 50, wiggly: 1 }]
  }
}

/** Two teams of four, as `terrain/gen-level.py` runs every level (`objects/hull-water-reach.py`). */
const PIGS_ON_FIELD = 8

/** What `terrain/gen-level.py` prints for a level, less the mines' tiles (#544). */
interface Measured {
  code: string
  set: GroundSet
  /** height, water, hills, mines, large */
  params: [number, number, number, number, number]
  seed: number
  level: number
  heights: number
  /** tiles of 0, 1, 2..5, 10, 11, 12..15, 20..25, 30..35 */
  codes: [number, number, number, number, number, number, number, number]
  sites: [number, number][]
  wet: number
  wetTyped: number
  turnsum: number
  random: number
}

// `[measured]` `terrain/gen-level.py`, one code per set, as a player types it.
const LEVELS: Measured[] = [
  // ABCDEFGHIJK GENSNOW
  {
    code: 'ABCDEFGHIJK', set: GroundSet.Snow, params: [6, 8, 4, 11, 6], seed: 123341838, level: 2788, heights: 12989817,
    codes: [1352, 15, 35, 55, 1549, 583, 507, 0], sites: [[41, 36], [43, 45], [42, 20], [41, 28], [35, 47]],
    wet: 495, wetTyped: 495, turnsum: 16500, random: 1455853530
  },
  // ZZZZZZZZZZZ GENDESRT
  {
    code: 'ZZZZZZZZZZZ', set: GroundSet.Desert, params: [6, 7, 4, 8, 4], seed: 1158147801, level: 2514, heights: 12032322,
    codes: [2, 969, 15, 78, 1507, 719, 611, 195], sites: [],
    wet: 2226, wetTyped: 2226, turnsum: 16853, random: 2598487005
  },
  // GGGGGGGGGGG GENBRACK
  {
    code: 'GGGGGGGGGGG', set: GroundSet.Brack, params: [8, 6, 3, 13, 5], seed: 4031670172, level: 2540, heights: 12906628,
    codes: [865, 18, 33, 84, 1099, 774, 1223, 0], sites: [],
    wet: 1873, wetTyped: 1873, turnsum: 17262, random: 2761356987
  },
  // CCCCCCCCCCC GENMUD
  {
    code: 'CCCCCCCCCCC', set: GroundSet.Mud, params: [7, 6, 2, 11, 4], seed: 1697960416, level: 3399, heights: 15924799,
    codes: [15, 1842, 49, 81, 114, 665, 1330, 0], sites: [],
    wet: 1273, wetTyped: 1273, turnsum: 17786, random: 2109953838
  },
  // PIGSOFWARXX GENCHALK
  {
    code: 'PIGSOFWARXX', set: GroundSet.Chalk, params: [9, 8, 2, 9, 4], seed: 2117460603, level: 3689, heights: 16698732,
    codes: [589, 0, 2, 60, 1922, 657, 866, 0], sites: [],
    wet: 2579, wetTyped: 2579, turnsum: 15963, random: 835512663
  },
  // TTTTTTTTTTT GENLAVA
  {
    code: 'TTTTTTTTTTT', set: GroundSet.Lava, params: [8, 8, 1, 8, 5], seed: 4100034111, level: 4237, heights: 19180239,
    codes: [1320, 4, 16, 57, 751, 650, 1298, 0], sites: [],
    wet: 2699, wetTyped: 2699, turnsum: 17915, random: 2000921729
  }
]

function ground(code: string): GeneratedGround {
  const { parameters, seed } = levelFromCode(code)
  return generateGround(SETS[parameters.groundSet], parameters, seed, PIGS_ON_FIELD)
}

/** The tile's flag byte and its +10 byte, block by block as the PMG holds them. */
function tileBytes(pmg: Uint8Array): { flag: number; turn: number }[] {
  const out: { flag: number; turn: number }[] = []
  for (let b = 0; b < 256; b++) {
    for (let t = 0; t < 16; t++) {
      const at = b * BLOCK_SIZE + 0x70 + 16 * t
      out.push({ flag: pmg[at + 6], turn: pmg[at + 10] })
    }
  }
  return out
}

function codeKinds(work: GenWork): number[] {
  const kinds = [[0], [1], [2, 3, 4, 5], [10], [11], [12, 13, 14, 15], [20, 21, 22, 23, 24, 25], [30, 31, 32, 33, 34, 35]]
  const counts = kinds.map(() => 0)
  for (let c = 0; c < 64; c++) {
    for (let r = 0; r < 64; r++) {
      const k = kinds.findIndex((codes) => codes.includes(work.code(c, r)))
      if (k >= 0) counts[k]++
    }
  }
  return counts
}

test.describe('R1 a generated level’s ground is made, not read', () => {
  test('the ground is the generator’s PMG buffer, its heights the work grid’s low words', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x4A532E..0x4A539C, 0x454180 — a GEN map's
    // PMG buffer is written by 0x4541A0 and 0x454350, never read from MAPS\.
    const made = ground('CCCCCCCCCCC')
    expect(made.pmg.length).toBe(256 * BLOCK_SIZE)
    // exe: terrain/gen-ground.md, 0x4541C5..0x454207 — block (R, C)'s vertex
    // 5i + j is the grid's vertex (4C + j, 4R + i); parsePmg keeps the blocks in
    // the buffer's order and turns each block's vertex rows over (a file row runs −z).
    for (const [R, C, i, j] of [[0, 0, 0, 0], [3, 7, 2, 4], [15, 15, 4, 4], [9, 2, 1, 3]]) {
      const block = made.blocks[R * 16 + C]
      expect(block.heights[(4 - i) * 5 + j]).toBe(made.work.height(4 * C + j, 4 * R + i))
    }
  })
})

test.describe('R2 the flood', () => {
  test('one level, the vertices under it raised, its tiles 0xB, fitted to the middle’s share', { tag: '@nodata' }, () => {
    const { parameters, seed } = levelFromCode('ZZZZZZZZZZZ')
    const settings = SETS[parameters.groundSet]
    const work = new GenWork()
    const rand = new CrtRand(seed)
    work.clearCodes()
    buildHeights(work, rand, parameters.height, parameters.hills)
    const before = new GenWork()
    before.words.set(work.words)
    work.clearCodes()
    const level = flood(work, rand, settings, parameters.water, ceilingOf(parameters.height))
    if (level === null) throw new Error('TOTAL 105 floods')
    // exe: terrain/gen-ground.md § The flood, 0x451D0C..0x451D33 — every vertex under the level raised to it.
    for (let r = 0; r < SIDE; r++) for (let c = 0; c < SIDE; c++) expect(work.height(c, r)).toBe(Math.max(level, before.height(c, r)))
    // exe: terrain/gen-ground.md § The flood, 0x451C4A..0x451CF3 — the level is the search's last midpoint
    // between 1000 and the ceiling for water·2401/13 of the 49×49 tiles from (8, 8).
    const target = Math.trunc((parameters.water * 2401) / 13)
    const underAt = (l: number): number => {
      let n = 0
      for (let c = 8; c < 57; c++) {
        for (let r = 8; r < 57; r++) {
          if (Math.max(before.height(c, r), before.height(c + 1, r), before.height(c, r + 1), before.height(c + 1, r + 1)) <= l) n++
        }
      }
      return n
    }
    expect(underAt(level + 1)).toBeGreaterThanOrEqual(target)
    expect(level).toBeGreaterThanOrEqual(FLOOR)
    // exe: terrain/gen-ground.md § The flood, 0x451D57..0x451DD2, then terrain/gen-codes.md § Fitting water — a tile
    // whose four corners are at the level is 0xB, or one of the flood's shore pieces 10..15.
    for (let c = 0; c < 65; c++) {
      for (let r = 0; r < 65; r++) {
        const flooded = [work.height(c, r), work.height(c + 1, r), work.height(c, r + 1), work.height(c + 1, r + 1)].every((h) => h === level)
        const code = work.code(c, r)
        expect(flooded, `tile ${c},${r}`).toBe(code >= 10 && code <= 15)
      }
    }
  })

  test('no flood when the .GEN’s TOTAL is 24 or less', { tag: '@nodata' }, () => {
    // exe: terrain/gen-ground.md § The flood, 0x451C20..0x451C42 — the flood runs only over 24.
    const { parameters, seed } = levelFromCode('ZZZZZZZZZZZ')
    const work = new GenWork()
    const rand = new CrtRand(seed)
    work.clearCodes()
    buildHeights(work, rand, parameters.height, parameters.hills)
    const state = rand.state
    expect(flood(work, rand, { ...SETS[GroundSet.Desert], total: 24 }, parameters.water, ceilingOf(parameters.height))).toBeNull()
    expect(rand.state).toBe(state)
    expect(work.code(10, 10)).toBe(Code.Empty)
  })
})

test.describe('R3 the tiles', () => {
  test('a code’s type is TEXTINFO[c/10 + 1], one lower on a multiple of ten over water or lava', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x454300..0x45434E.
    const mud = SETS[GroundSet.Mud] // TEXTINFO 5 stone, 0 mud, 10 quagmire, 4 water
    expect(tileType(mud, 0)).toBe(5) // code 0 is TEXTINFO[0] (the jle at 0x454310)
    expect(tileType(mud, 1)).toBe(0)
    expect(tileType(mud, 11)).toBe(10)
    expect(tileType(mud, 21)).toBe(4)
    expect(tileType(mud, 20)).toBe(10) // TEXTINFO[3] is 4: one entry lower
    const brack = SETS[GroundSet.Brack] // 1 grass, 1 grass, 4 water, 5 stone
    expect(tileType(brack, 10)).toBe(1) // TEXTINFO[2] is 4: one lower
    expect(tileType(brack, 11)).toBe(4)
    // A list of the remake's own, so that the entry below a lava one differs from it.
    const lava: GenSettings = { ...SETS[GroundSet.Lava], textInfo: [5, 1, 7, 11] }
    expect(tileType(lava, 20)).toBe(7) // TEXTINFO[3] is 0xB: one lower, to TEXTINFO[2]
    expect(tileType(lava, 21)).toBe(11)
  })

  test('the water bit: type 4 and not a multiple of ten, or type 0xB', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x454407..0x454431.
    const brack = SETS[GroundSet.Brack]
    expect(wetCode(brack, 11)).toBe(true)
    expect(wetCode(brack, 13)).toBe(true)
    expect(wetCode(brack, 10)).toBe(false)
    expect(wetCode(SETS[GroundSet.Lava], 11)).toBe(true)
    expect(wetCode(SETS[GroundSet.Lava], 20)).toBe(true) // type 0xB, a multiple of ten or not
    expect(wetCode(SETS[GroundSet.Mud], 11)).toBe(false) // quagmire, type 10
    expect(wetCode(SETS[GroundSet.Mud], 21)).toBe(true)
    expect(wetCode(SETS[GroundSet.Mud], 20)).toBe(false)
  })

  test('the texture: 4·slot + rand % 4, a multiple of ten wearing its joined terrain’s solid slot', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x454240..0x4542F6.
    const mud = SETS[GroundSet.Mud]
    const at = (code: number): number => {
      const rand = new CrtRand(1)
      const offset = new CrtRand(1).below(4)
      return tileTexture(mud, rand, code) - offset
    }
    expect(at(0)).toBe(0)
    expect(at(3)).toBe(12)
    expect(at(11)).toBe(4 * 6)
    expect(at(14)).toBe(4 * 9)
    expect(at(23)).toBe(4 * 13)
    expect(at(10)).toBe(4 * 1) // JOINS[2] is 1: slot 1
    expect(at(20)).toBe(4 * 6) // JOINS[3] is 2: slot 5·2 − 4
  })

  test('the tile pass writes the turn’s low bits at +10 and the type with the water bit at +6', { tag: '@nodata' }, () => {
    // exe: objects/hull-water-reach.md, 0x4543D0 (the turn), 0x45440A and 0x454431 (the type and 0x20).
    const made = ground('CCCCCCCCCCC')
    const bytes = tileBytes(made.pmg)
    const settings = SETS[GroundSet.Mud]
    for (let b = 0; b < 256; b++) {
      for (let t = 0; t < 16; t++) {
        const col = (b % 16) * 4 + (t % 4)
        const row = Math.floor(b / 16) * 4 + Math.floor(t / 4)
        const code = made.work.code(col, row)
        const { flag, turn } = bytes[b * 16 + t]
        expect(turn).toBe(made.work.turn(col, row) & 7)
        expect(flag).toBe(tileType(settings, code) | (wetCode(settings, code) ? TILE_WATER : 0))
      }
    }
  })
})

test.describe('R4 and R5 the heights, the interior and the tiles are the exe’s for the code', () => {
  for (const level of LEVELS) {
    test(`${level.code}`, { tag: '@nodata' }, () => {
      const { parameters, seed } = levelFromCode(level.code)
      // exe: frontend/level-code.md, 0x41A710 and 0x41A507 — [measured] terrain/gen-level.py.
      expect(parameters.groundSet).toBe(level.set)
      expect([parameters.height, parameters.water, parameters.hills, parameters.mines, parameters.large]).toEqual(level.params)
      expect(seed).toBe(level.seed)
      const made = generateGround(SETS[level.set], parameters, seed, PIGS_ON_FIELD)
      // [measured] terrain/gen-level.py: the level, the 66×66 heights' sum after initMap
      // (terrain/gen-ground.md, 0x453620..0x452410), the codes by kind (gen-codes.md),
      // the large sites (hull-water-reach.md, 0x452980), the water-bit tiles, the turn
      // bytes' sum, and the random after the tile pass (0x454350).
      expect(made.level).toBe(level.level)
      let heights = 0
      for (let i = 0; i < SIDE * SIDE; i++) heights += made.work.words[i]
      expect(heights).toBe(level.heights)
      expect(codeKinds(made.work)).toEqual(level.codes)
      expect(made.sites.map((s) => [s.col, s.row])).toEqual(level.sites)
      const bytes = tileBytes(made.pmg)
      expect(bytes.filter((b) => b.flag & TILE_WATER).length).toBe(level.wet)
      expect(bytes.filter((b) => b.flag & TILE_WATER && [4, 0xb].includes(b.flag & 0x1f)).length).toBe(level.wetTyped)
      expect(bytes.reduce((sum, b) => sum + b.turn, 0)).toBe(level.turnsum)
      expect(made.rand.state).toBe(level.random)
    })
  }

  test('one code generated twice gives the same ground', { tag: '@nodata' }, () => {
    const a = ground('PIGSOFWARXX')
    const b = ground('PIGSOFWARXX')
    expect(Buffer.from(a.pmg).equals(Buffer.from(b.pmg))).toBe(true)
    expect(a.level).toBe(b.level)
  })
})

test.describe('the level code and the .GEN text', () => {
  test('only the last seven characters and the length count', { tag: '@nodata' }, () => {
    // exe: frontend/level-code.md, 0x41A6A6 — the hash starts at byte 4; under four
    // characters `ecx` is 0 (0x41A73B, 0x41A742).
    expect(levelFromCode('ZZZZEFGHIJK')).toEqual(levelFromCode('ABCDEFGHIJK'))
    expect(levelFromCode('A')).toEqual(levelFromCode('PIG'))
    expect(levelFromCode('ABCDEFGHIJ')).not.toEqual(levelFromCode('ABCDEFGHIJK'))
    expect(levelFromCode('ABCDEFGHIJK').parameters.mirrored).toBe(false)
  })

  test('the keywords are found as the exe finds them', { tag: '@nodata' }, () => {
    // exe: terrain/gen-file.md § The parse — JOINS for each `+n` past TEXTURES,
    // TEXTINFO below that count, TOTAL at the keyword + 5, INTERIOR entry by entry.
    const text = [
      'a header naming snow',
      'TEXTURES:',
      'TOTAL 33',
      '+2:JOINS 1,',
      '+3:JOINS 2,',
      'MINE_TEXTURES 70',
      'TEXTINFO:',
      '+0:5 a',
      '+1:7 b',
      '+2:4 c',
      '+3:11 d',
      '+4:9 e',
      'INTERIOR 1',
      '+3:TRIES 6, TARGET 1, SPREAD 40, WIGGLY 0,'
    ].join('\r\n')
    const settings = parseGen(text)
    // `+4` IS found past TEXTURES (on the TEXTINFO line), so it counts, and its JOINS is
    // the next one past it: none, −1 (0x452779).
    expect(settings.joins).toEqual([0, 0, 1, 2, -1])
    expect(settings.textInfo).toEqual([5, 7, 4, 11, 9])
    expect(settings.total).toBe(33)
    expect(settings.mineTextures).toBe(70)
    expect(settings.snow).toBe(true)
    expect(settings.interior).toEqual([{ terrain: 3, tries: 6, target: 1, spread: 40, wiggly: 1 }])
  })
})
