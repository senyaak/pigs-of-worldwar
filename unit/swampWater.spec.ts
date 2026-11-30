// PHASE 002 (domain) — which ground a pig SWIMS in, by the tile's type as well
// as its water bit and its art.
//
// The exe asks three things before a pig takes the water slot of `Pig::Walk`
// (water/mask.md, movement/walk-speed.md):
//
//   the masked terrain type is 4 or 11       0x46ad8b / 0x46ad90
//   `IsInWater` (0x4a6fa0): the water bit    0x4a6fd6
//     and then `afIsPointWatery`             _d3d.dll 0x10010210, the texels
//
// `IsInWater` itself asks no type: the bit and the art decide. So a type-11
// tile — the swamp, 1865 tiles on the shipped maps, every one with the water
// bit — swims where its texels are wet and walks where they are dry, exactly
// like a shore of type 4; and a water-flagged tile of any OTHER type never
// swims, however wet its art.

import { test, expect } from '@playwright/test'

import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask, textureKind } from '../src/lib/game/watermask'
import type { TerrainArt } from '../src/lib/game/watermask'
import { terrainBlocks } from './fixture'

const TRANSLUCENT = 0x8000 | 0x1234
const OPAQUE = 0x1234

/** A 2×2 texture: the palette's top bit is what decides, `texels` which entry
 * each of the four wears (row-major, so entries 0,1,0,1 paint the low-u half). */
const art = (colours: number[], texels: number[] = [0, 0, 0, 0]): TerrainArt => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4),
  palette: Uint16Array.from(colours),
  indices: Uint8Array.from(texels)
})

/** All-wet art (kind 2), and a shore: water on the low-x half, bank on the high. */
const TEXTURES = [art([TRANSLUCENT]), art([TRANSLUCENT, OPAQUE], [0, 1, 0, 1])]

/**
 * One kind of water-flagged tile over the whole north of the map: a row of the
 * shore art (z 512..1024 — tiles key off their low corner) and all-wet art
 * beyond it. The south is plain dry ground.
 */
const ground = (type: number): TerrainQuery => {
  const blocks = terrainBlocks(
    () => 0,
    (_x, z) => (z > 512 ? { type, texture: 0 } : z > 0 ? { type, texture: 1 } : {})
  )
  return new TerrainQuery(blocks, buildWaterMask(blocks, TEXTURES))
}

/** The clip a pig settles into after one frame at (x, z), standing or walking north. */
const clipAt = (query: TerrainQuery, x: number, z: number, walk: number): number => {
  const pig = createLocomotion(query, x, z, 0)
  updateLocomotion(pig, query, { walk, turn: 0, jump: false }, FRAME_SECONDS)
  return pig.clip
}

test('type 11 with the water bit swims over wet texels and walks over dry ones', { tag: '@nodata' }, () => {
  expect(textureKind(TEXTURES[1].palette), 'the bank is mixed art').toBe(1)
  // 0x2b: type 11 + the water bit, what 1857 of the shipped maps' 1865 type-11
  // tiles are (docs/facts/terrain.md).
  const swamp = ground(0x2b)
  // exe: water/mask.md, 0x46ad90 — type 11 is one of the swim's two types — and
  // dll 0x10010210, kind 2: watery with no texel read.
  expect(swamp.isWater(256, 1500), 'all-wet swamp art').toBe(true)
  // exe: water/mask.md, dll 0x10010210 — kind 1, all nine probes on wet texels.
  expect(swamp.isWater(100, 768), 'the painted water half').toBe(true)
  // exe: water/mask.md, dll 0x10010210 — any probe on a dry texel is dry.
  expect(swamp.isWater(400, 768), 'the painted bank half').toBe(false)
  expect(swamp.isWater(256, -500), 'dry land').toBe(false)
})

test('a pig swims in the wet swamp and walks its dry bank', { tag: '@nodata' }, () => {
  const swamp = ground(0x2b)
  // exe: water/mask.md, 0x46ad87..0x46ade6 — type 11 and IsInWater: the water slot.
  expect(clipAt(swamp, 100, 768, 0), 'in the wet half').toBe(ANIM.SWIM)
  expect(clipAt(swamp, 256, 1500, 1), 'in the all-wet swamp').toBe(ANIM.SWIM)
  // exe: 0x46ade6 — IsInWater says no on the dry half, so the walk is an
  // ordinary one: the bank is ground to stand and run on.
  expect(swamp.walkable(400, 768), 'the bank is walkable').toBe(true)
  expect(clipAt(swamp, 400, 600, 0), 'standing on the bank').toBe(ANIM.IDLE)
  expect(clipAt(swamp, 400, 600, 1), 'running along it').toBe(ANIM.RUN)
})

test('type 4 swims by the same rule', { tag: '@nodata' }, () => {
  // exe: water/mask.md, 0x46ad8b — type 4, the shipped maps' open water.
  const sea = ground(0x24)
  expect(sea.isWater(256, 1500)).toBe(true)
  expect(sea.isWater(100, 768)).toBe(true)
  expect(sea.isWater(400, 768)).toBe(false)
})

test('a water-flagged tile of any other type never swims, however wet its art', { tag: '@nodata' }, () => {
  // exe: water/mask.md, 0x46ad8b..0x46ad93 — the type is 4 or 0xB or the water
  // slot is skipped (`jne 0x46ae14`) before IsInWater is asked. 216 such tiles
  // on the shipped maps have wet art (types 0, 1, 6, 7 and 9).
  for (const type of [0x20, 0x21, 0x26, 0x27, 0x29]) {
    const other = ground(type)
    expect(other.isWater(256, 1500), `type ${type & 0x1f}, all-wet art`).toBe(false)
    expect(other.isWater(100, 768), `type ${type & 0x1f}, the wet half`).toBe(false)
    expect(clipAt(other, 256, 1500, 1), `type ${type & 0x1f} is walked`).toBe(ANIM.RUN)
  }
})
