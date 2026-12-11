// PHASE 002 (domain) — what a tile IS, against the exe rather than the raw
// byte. The byte carries flags above the terrain type, and reading it whole
// misses the swamp: 1857 of the 1865 type-11 tiles on the shipped maps are
// 0x2b — type 11 with the water bit riding on top — so `type === 11` never
// fires.
//
// The exe's own readings, all disassembled:
//   UpdateGroundState 0x46fde4  `and edx,1Fh` before `cmp ecx,0Bh` (0x470085)
//                               — the swamp test is on the LOW 5 BITS
//   Pig::Walk 0x46ad8b..0x46ad93 the swim slot wants masked type 4 or 11
//   IsInWater 0x4a6fd6          and then bit 5, which is only a PREFILTER;
//                               the verdict is `afIsPointWatery` (_d3d.dll
//                               0x10010210), which reads the tile's art
//
// So the swamp swims where its art is wet and walks where it is dry, like any
// shore (unit/swampWater.spec.ts drives the art). With no art to ask, as
// here, the bit decides.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { test, expect } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { SWAMP_TILE, TerrainQuery } from '../../src/lib/game/terrain'
import { TILE_WATER, parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { WATER_KIND, buildWaterMask, texelIsWater, textureKind } from '../../src/lib/game/watermask'
import { terrain } from '../../unit/fixture'

test('tileType is the low 5 bits; the raw byte stays readable for debugging', () => {
  const mud = terrain(() => 0, () => ({ type: 0x2b }))
  expect(mud.tileType(0, 0)).toBe(SWAMP_TILE)
  expect(mud.tileAddress(0, 0)?.type).toBe(0x2b)
})

test('the swamp is water under its bit; the bit on any other type is not', () => {
  // 0x2b: type 11 + water bit — the shipped maps' swamp. Type 11 is one of the
  // swim's two types (exe: water/mask.md, 0x46ad90), and IsInWater's prefilter
  // is the bit (0x4a6fd6).
  const swamp = terrain(() => 0, () => ({ type: 0x2b }))
  expect(swamp.tileType(0, 0)).toBe(SWAMP_TILE)
  expect(swamp.isWater(0, 0)).toBe(true)

  // Bare 0x0b: no bit, so IsInWater says no before any art is read (0x4a6fdc).
  const dry = terrain(() => 0, () => ({ type: 0x0b }))
  expect(dry.tileType(0, 0)).toBe(SWAMP_TILE)
  expect(dry.isWater(0, 0)).toBe(false)

  // Open sea, type 4 (exe: 0x46ad8b), swims as it always did.
  const sea = terrain(() => 0, () => ({ type: 0x24 }))
  expect(sea.tileType(0, 0)).not.toBe(SWAMP_TILE)
  expect(sea.isWater(0, 0)).toBe(true)

  // The bit over type 1, which ships on 2881 tiles: not a swim type, so the
  // swim slot is skipped before the bit is asked (exe: 0x46ad93, `jne`).
  const other = terrain(() => 0, () => ({ type: 0x21 }))
  expect(other.isWater(0, 0)).toBe(false)
})

test('a walled swamp tile still blocks — the flags are independent', () => {
  // 0xab exists on the shipped maps (8 tiles): wall + water bit + type 11.
  const walled = terrain(() => 0, () => ({ type: 0xab, slip: 0 }))
  expect(walled.walkable(0, 0)).toBe(false)
  expect(walled.tileType(0, 0)).toBe(SWAMP_TILE)
})

test('ARTGUN: the mask finds the swamp the byte hid', () => {
  // 390 type-11 tiles ship on ARTGUN, none of them with a bare type byte.
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'ARTGUN.PMG'))))
  let swamp = 0
  for (let x = -8192; x < 8192; x += 512) {
    for (let z = -8192; z < 8192; z += 512) {
      if (query.tileType(x + 256, z + 256) === SWAMP_TILE) swamp++
    }
  }
  expect(swamp).toBeGreaterThan(100)
})

test('the shipped maps: what the swamp wears, and the water bit on other types', () => {
  // Over every map in Maps/ with its PTG: the type-11 tiles and the art they
  // wear, and the water-flagged tiles whose type is neither 4 nor 11, which the
  // swim skips (exe: water/mask.md, 0x46ad8b..0x46ad93) and the water's bite
  // skips too (water/notes.md, 0x46FF9B..0x46FFA3), though `IsInWater` alone
  // asks no type (0x4a6fa0) — docs/facts/terrain.md cites this.
  const tally = { maps: 0, swamp: 0, swampFlagged: 0, swampAllWet: 0, swampMixedWet: 0, other: 0, otherWet: 0, otherNoArt: 0 }
  for (const file of readdirSync(path.join(GAME_DIR, 'Maps')).filter((one) => one.endsWith('.PMG'))) {
    const name = file.slice(0, -4)
    const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', file)))
    const art = parsePtg(readFileSync(path.join(GAME_DIR, 'Maps', `${name}.PTG`)))
    tally.maps++
    const kinds = art.map((one) => textureKind(one.palette))
    const anyWet = art.map((one) => one.indices.some((_index, i) => texelIsWater(one, i)))
    const wetArt = (texture: number): boolean =>
      kinds[texture] === WATER_KIND || (kinds[texture] === 1 && anyWet[texture])
    for (const block of blocks) {
      for (const tile of block.tiles) {
        const type = tile.type & 0x1f
        const flagged = (tile.type & TILE_WATER) !== 0
        if (type === SWAMP_TILE) {
          tally.swamp++
          if (flagged) tally.swampFlagged++
          if (flagged && kinds[tile.texture] === WATER_KIND) tally.swampAllWet++
          if (flagged && kinds[tile.texture] === 1 && anyWet[tile.texture]) tally.swampMixedWet++
        } else if (flagged && type !== 4) {
          tally.other++
          if (wetArt(tile.texture)) tally.otherWet++
          if (art[tile.texture] === undefined) tally.otherNoArt++
        }
      }
    }
  }
  console.log('shipped water tiles', JSON.stringify(tally))
  expect(tally.maps).toBe(61)
  expect(tally.swamp, 'type-11 tiles').toBe(1865)
  expect(tally.swampFlagged, 'every one under the water bit').toBe(1865)
  expect(tally.swampAllWet, 'all-wet art: swims whole').toBe(1281)
  expect(tally.swampMixedWet, 'mixed art with wet texels: swims in part').toBe(584)
  expect(tally.other, 'water-flagged, neither 4 nor 11').toBe(7625)
  expect(tally.otherWet, 'of those, wearing wet art').toBe(216)
  expect(tally.otherNoArt, 'and naming a texture past the end of the PTG').toBe(3934)
})

test('ARTGUN: its swamp swims where the art is wet and is walked where it is dry', () => {
  // Every type-11 tile on the shipped maps carries the water bit and wears art
  // with wet texels (the count above). So on the shipped swamp the ART is the
  // whole answer: exe water/mask.md, 0x46ad90 (type 11 swims) and dll
  // 0x10010210 (the texels).
  const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'ARTGUN.PMG')))
  const art = parsePtg(readFileSync(path.join(GAME_DIR, 'Maps', 'ARTGUN.PTG')))
  const query = new TerrainQuery(blocks, buildWaterMask(blocks, art))
  let wet = 0
  let dry = 0
  for (let x = -8192; x < 8192; x += 128) {
    for (let z = -8192; z < 8192; z += 128) {
      if (query.tileType(x + 64, z + 64) !== SWAMP_TILE) continue
      if (query.isWater(x + 64, z + 64)) wet++
      else dry++
    }
  }
  console.log(`ARTGUN type-11 points: ${wet} wet, ${dry} dry`)
  expect(wet, 'swamp to swim in').toBeGreaterThan(0)
  expect(dry, 'and banks to stand on').toBeGreaterThan(0)
})
