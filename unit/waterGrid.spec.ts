// The water a shipped map shows (#550): its ground as the PMG holds it, every
// all-translucent tile left out, and one grid under the whole map that
// drifts, sways and is tinted blue — or green, for the rest of the run, once
// a swamp has been loaded. Pure, no Electron: the scene's own builders, on a
// map built to order (unit/fixture.ts). CAMP's own ground is
// e2e/002/water-drawing.spec.ts, the canvas e2e/002/water-paint.spec.ts.
//
// `[exe]` `water/drawing.md` in the disasm repo: § The water level is the
// level generator's (exe 0x4A5359..0x4A539C), § The water pass in the DLL
// (dll 0x10003892, 0x1000B330, 0x1000B440, 0x10013F20), § The swamp is green
// (dll 0x1000B3CB, 0x100027C1); `water/mask.md` § The zeroes are the water
// texels (dll 0x10007D79, 0x10007DA9).

import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js'
import type { RenderItem } from 'three'

import type { TerrainBlock } from '../src/lib/formats/pmg'
import { HEIGHT_SCALE, TerrainQuery } from '../src/lib/game/terrain'
import {
  GRID_SIDE,
  createWaterRun,
  driftAfter,
  gridRecords,
  lowestElevation,
  picturesBy,
  swayAt
} from '../src/lib/game/waterGrid'
import type { TerrainTexture } from '../src/renderer/src/api'
import { opaqueOrder } from '../src/renderer/src/three/drawOrder'
import { buildTerrain, uploadedArt } from '../src/renderer/src/three/terrain'
import { WATER_ORDER, createWaterGrid } from '../src/renderer/src/three/waterGrid'
import { terrainBlocks } from './fixture'

const TRANSLUCENT = 0x8000 | 0x1234
const OPAQUE = 0x1234

/** A 2×2 texture: `colours` its palette, `texels` which entry each texel wears. */
const art = (colours: number[], texels: number[] = [0, 0, 0, 0]): TerrainTexture => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4).fill(128),
  palette: Uint16Array.from(colours),
  indices: Uint8Array.from(texels)
})

/** Texture 0 is dry land (kind 0), 1 open water (kind 2: every colour
 * translucent), 2 a shore (kind 1: mixed), 3 a swamp's open water. */
const TEXTURES: TerrainTexture[] = [
  art([OPAQUE]),
  art([TRANSLUCENT]),
  art([TRANSLUCENT, OPAQUE, 0], [0, 1, 2, 1]),
  art([TRANSLUCENT])
]

/** A lake north of z = 0 at elevation 200 whose bed dips to 40 round
 * (−1000, 2000); land at 400 to the south. West of x = 0 the lake wears the
 * shore art, east of it the open water. */
const LAKE = (x: number, z: number): number => (z > 0 ? (Math.hypot(x + 1000, z - 2000) < 700 ? 40 : 200) : 400)
const LAKE_TILES = (x: number, z: number): { type: number; texture: number } | Record<string, never> =>
  z > 0 ? { type: 0x24, texture: x < 0 ? 2 : 1 } : {}

const lake = (): TerrainBlock[] => terrainBlocks(LAKE, LAKE_TILES)
const dry = (): TerrainBlock[] => terrainBlocks(() => 300)
/** A bog: masked type 11 under the water bit (0x2B), wearing open water. */
const bog = (): TerrainBlock[] =>
  terrainBlocks(
    () => 100,
    (_x, z) => (z > 0 ? { type: 0x2b, texture: 3 } : {})
  )

/** Every drawn ground tile: the six corners of its two triangles, game space. */
function drawnTiles(blocks: TerrainBlock[]): number[][][] {
  const terrain = buildTerrain(blocks, TEXTURES)
  const mesh = terrain.group.children[0].children[0] as THREE.Mesh
  const positions = mesh.geometry.getAttribute('position')
  const tiles: number[][][] = []
  for (let corner = 0; corner < positions.count; corner += 6) {
    tiles.push([0, 1, 2, 3, 4, 5].map((k) => [positions.getX(corner + k), positions.getY(corner + k), positions.getZ(corner + k)]))
  }
  terrain.dispose()
  return tiles
}

test('R1 (#550) the ground is drawn as the PMG holds it, and an all-translucent tile not at all', { tag: '@nodata' }, () => {
  const blocks = lake()
  const query = new TerrainQuery(blocks)
  const tiles = drawnTiles(blocks)
  const kindOf = (x: number, z: number): number => {
    const address = query.tileAddress(x, z)
    if (address === null) throw new Error(`no tile at ${x}, ${z}`)
    return address.texture
  }
  // exe: water/drawing.md, dll 0x10003892 — the batcher skips every tile whose
  // art is kind 2: the open water east of x = 0 is not ground.
  const openWater = blocks.flatMap((block) => block.tiles).filter((tile) => tile.texture === 1).length
  expect(openWater, 'the fixture has open water').toBeGreaterThan(0)
  expect(tiles.length).toBe(64 * 64 - openWater)
  const openDrawn: string[] = []
  const raised: string[] = []
  for (const tile of tiles) {
    const cx = tile.reduce((sum, [x]) => sum + x, 0) / 6
    const cz = tile.reduce((sum, [, , z]) => sum + z, 0) / 6
    if (kindOf(cx, cz) === 1) openDrawn.push(`${cx}, ${cz}`)
    // exe: water/drawing.md, 0x4A5359..0x4A539C — a shipped map's ground is
    // its PMG as read: every drawn corner at its own vertex's height.
    for (const [x, y, z] of tile) {
      if (y !== -query.storedHeight(x, z) * HEIGHT_SCALE) raised.push(`${x}, ${y}, ${z}`)
    }
  }
  expect(openDrawn, 'open-water tiles drawn as ground').toEqual([])
  expect(raised, 'drawn corners off their own vertex').toEqual([])
  // …so the dip under the shore art is drawn at its own 40, not raised to the
  // lake's 200 (water/drawing.md: nothing flattens a shipped map).
  const dip = tiles.flat().filter(([, y]) => y === -40)
  expect(dip.length, 'the dip under the shore is drawn at its bed').toBeGreaterThan(0)
})

test('R1 (#550) mixed art has its translucent texels and its zero colour cut; other art none', { tag: '@nodata' }, () => {
  // exe: water/mask.md, dll 0x10007D79 — kind 1: a translucent texel is
  // written as nothing; 0x10007DA9 — and a zero colour gets alpha 0…
  const shore = uploadedArt(TEXTURES[2])
  expect(shore.punched).toBe(true)
  expect([3, 7, 11, 15].map((at) => shore.rgba[at])).toEqual([0, 255, 0, 255])
  // …0x10007DB4 — outside kind 1 every texel is opaque, a zero colour black.
  const zeroInSolid = uploadedArt(art([OPAQUE, 0], [0, 1, 1, 0]))
  expect(zeroInSolid.punched).toBe(false)
  expect([3, 7, 11, 15].map((at) => zeroInSolid.rgba[at])).toEqual([255, 255, 255, 255])
})

/** A record of `gridRecords`, by its row (along z) and column (along x). */
const record = (records: ReturnType<typeof gridRecords>, row: number, col: number): { x: number; z: number; elevation: number } => {
  const at = row * GRID_SIDE + col
  return { x: records.x[at], z: records.z[at], elevation: records.elevation[at] }
}

test('R2 (#550) one 33×33 grid of 1024 quads under the map, its border at the lowest vertex and its inside 256 under', { tag: '@nodata' }, () => {
  // exe: water/drawing.md, dll 0x10002545..0x10002556 — the lowest vertex of
  // the whole map: the lake's dip, 40.
  expect(lowestElevation(lake())).toBe(40 * HEIGHT_SCALE)
  const records = gridRecords(40, 0)
  // exe: dll 0x1000B356..0x1000B425 — 33 rows of 33 records.
  expect(records.x.length).toBe(33 * 33)
  // exe: dll 0x1000B36B, 0x1000B35A — the first record at x −16384, z −16380,
  // 0x400 a step both ways; at clock 0 the sway is 128·cos 0 across x and
  // 100·sin 0 across z (dll 0x10013F95, 0x10013FD5).
  expect(record(records, 0, 0).x).toBeCloseTo(-16384 + 128, 6)
  expect(record(records, 0, 0).z).toBeCloseTo(-16380, 6)
  // One record on along x is a quarter turn of the sway's phase on (4096 a
  // turn): no sway across x, the whole 100 across z.
  expect(record(records, 0, 1).x).toBeCloseTo(-15360, 6)
  expect(record(records, 0, 1).z).toBeCloseTo(-16380 + 100, 6)
  expect(record(records, 32, 32).x).toBeCloseTo(16384 + 128, 6)
  expect(record(records, 32, 32).z).toBeCloseTo(-16380 + 32 * 1024, 6)
  // exe: dll 0x1000B3AB — the border ring at the lowest vertex; 0x1000B39B..
  // 0x1000B3A7 — every inside record 256 lower, in the exe's doubled space.
  for (const [row, col] of [[0, 0], [0, 16], [32, 5], [7, 32]]) expect(record(records, row, col).elevation).toBe(40)
  expect(record(records, 1, 1).elevation).toBe(40 - (256 * HEIGHT_SCALE) / 2)
  expect(record(records, 16, 16).elevation).toBe(40 - (256 * HEIGHT_SCALE) / 2)
})

test('R2 (#550) the grid wears wat02 times (132, 132, 255) at alpha 0x80, drawn first of the world', { tag: '@nodata' }, () => {
  const root = new THREE.Group()
  const grid = createWaterGrid(root, lake(), TEXTURES, art([OPAQUE, 0], [0, 1, 0, 1]), createWaterRun())
  const mesh = grid.mesh
  if (mesh === null) throw new Error('a map with water builds the grid')
  const material = mesh.material as THREE.MeshBasicMaterial
  // exe: water/drawing.md § The quad, dll 0x1000B676 — colour byte 0 is the
  // diffuse 0x808484FF: the texture times (132, 132, 255)…
  expect(material.color.getHexString(THREE.SRGBColorSpace)).toBe('8484ff')
  // …at alpha 0x80, source alpha over the frame (dll 0x100063E6, 0x100063F5).
  expect(material.opacity).toBeCloseTo(0x80 / 255, 6)
  expect(material.blending).toBe(THREE.CustomBlending)
  expect(material.blendSrc).toBe(THREE.SrcAlphaFactor)
  expect(material.blendDst).toBe(THREE.OneMinusSrcAlphaFactor)
  // exe: dll 0x10006380 — the depth test and write are on for every draw.
  expect(material.depthTest).toBe(true)
  expect(material.depthWrite).toBe(true)
  // exe: water/drawing.md § What the water hides, dll 0x10007DB4 — wat02 is
  // kind 0: its zero colours are uploaded black and opaque.
  const map = material.map
  if (map === null) throw new Error('the grid wears its ripple')
  expect(Array.from((map.image as { data: Uint8Array }).data).filter((_, i) => i % 4 === 3)).toEqual([255, 255, 255, 255])
  // exe: dll 0x1000B524..0x1000B552, 0x1000B6B9 — 32×32 quads, each a fan of four.
  expect(mesh.geometry.getAttribute('position').count).toBe(32 * 32 * 4)
  expect(mesh.geometry.getIndex()?.count).toBe(32 * 32 * 6)
  // exe: dll 0x1000B3DD..0x1000B3F2, 0x1000B557..0x1000B643 — the first quad's
  // corners take the far record's UVs: texel 31.5 across at its low x, 0.5 at
  // its high x; 0.5 down at its low z, 31.5 at its high z.
  const uv = mesh.geometry.getAttribute('uv')
  expect([0, 1, 2, 3].map((k) => [uv.getX(k) * 32, uv.getY(k) * 32])).toEqual([
    [31.5, 0.5],
    [31.5, 31.5],
    [0.5, 31.5],
    [0.5, 0.5]
  ])
  // exe: dll 0x10003505 before 0x10003B92 and 0x10003BEF — the grid is drawn
  // before the landscape and every model; the sky's dome is drawn before it
  // (three/sky.ts).
  const list = new WebGLRenderList(undefined as never)
  list.init()
  const ground = new THREE.Mesh()
  const sky = new THREE.Mesh()
  list.push(ground, null, new THREE.MeshBasicMaterial(), 0, 10, null)
  list.push(mesh, null, material, 0, 500, null)
  list.push(sky, null, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }), -1, 1000, null)
  list.sort(opaqueOrder, () => 0, false)
  expect(list.opaque.map((item: RenderItem) => item.object)).toEqual([sky, mesh, ground])
  expect(WATER_ORDER).toBeLessThan(0)
  grid.dispose()
})

test('R3 (#550) the inside drifts 4 a picture along z and is set back by 1020 every 255; every record sways on the clock', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x47FC49 — one picture after each 40 ms step,
  // four hundredths of the battle clock.
  expect(picturesBy(4)).toBe(1)
  expect(picturesBy(4 * 254 + 3)).toBe(254)
  // exe: dll 0x1000B4D0 — +4 a picture; 0x1000B4EA..0x1000B4FF — back by 1020
  // when the truncated z is a whole multiple of 1024: every 255 pictures.
  expect(driftAfter(1)).toBe(4)
  expect(driftAfter(254)).toBe(1016)
  expect(driftAfter(255)).toBe(0)
  expect(driftAfter(256)).toBe(4)
  const still = gridRecords(0, 0)
  const later = gridRecords(0, 4 * 254)
  const sway = swayAt(4 * 254, -16384 + 1024)
  // The inside, drifted, and the border ring left where it was.
  expect(record(later, 1, 1).z).toBeCloseTo(-16380 + 1024 + 1016 + sway.z, 6)
  const border = swayAt(4 * 254, -16384)
  expect(record(later, 0, 0).z).toBeCloseTo(-16380 + border.z, 6)
  expect(record(later, 1, 1).elevation).toBe(record(still, 1, 1).elevation)
  // exe: dll 0x10013F3A..0x10013FD5 — 128·cos((4t mod 4095) + x + 16384) across
  // x and 100·sin((2t mod 4095) + x + 16384) across z, 4096 a turn: at t = 256
  // and x = −16384 a quarter turn across x and an eighth across z.
  expect(swayAt(256, -16384).x).toBeCloseTo(0, 9)
  expect(swayAt(256, -16384).z).toBeCloseTo(100 * Math.SQRT1_2, 9)
  // The mod is 4095, not 4096 (`idiv` by 0xFFF, dll 0x10013F50): at t = 1024
  // the phase is one step past where it began.
  expect(swayAt(1024, -16384).x).toBeCloseTo(128 * Math.cos((2 * Math.PI) / 4096), 9)
  // The scene's mesh follows: its first corner is record (0, 0).
  const root = new THREE.Group()
  const grid = createWaterGrid(root, lake(), TEXTURES, art([OPAQUE]), createWaterRun())
  if (grid.mesh === null) throw new Error('a map with water builds the grid')
  grid.draw(4 * 254)
  const position = grid.mesh.geometry.getAttribute('position')
  const lowest = lowestElevation(lake())
  const first = record(gridRecords(lowest, 4 * 254), 0, 0)
  expect(position.getX(0)).toBeCloseTo(first.x, 2)
  expect(position.getY(0)).toBeCloseTo(-lowest, 2)
  expect(position.getZ(0)).toBeCloseTo(first.z, 2)
  grid.dispose()
})

test('R4 (#550) a map with a swamp has green water, and so does every map after it in the run', { tag: '@nodata' }, () => {
  const run = createWaterRun()
  const root = new THREE.Group()
  const colourOf = (grid: ReturnType<typeof createWaterGrid>): string => {
    if (grid.mesh === null) throw new Error('the grid is built')
    return (grid.mesh.material as THREE.MeshBasicMaterial).color.getHexString(THREE.SRGBColorSpace)
  }
  // A plain lake first: blue.
  const blue = createWaterGrid(root, lake(), TEXTURES, art([OPAQUE]), run)
  expect(colourOf(blue)).toBe('8484ff')
  blue.dispose()
  // exe: dll 0x1000278E..0x1000279F, 0x1000B3CB — a tile of masked type 11 and
  // the colour byte is 0x1F: the diffuse 0x8000FF00 (dll 0x1000B66B..0x1000B676).
  const swamp = createWaterGrid(root, bog(), TEXTURES, art([OPAQUE]), run)
  expect(swamp.look.green).toBe(true)
  expect(colourOf(swamp)).toBe('00ff00')
  swamp.dispose()
  // exe: water/drawing.md § The swamp is green — nothing clears the colour
  // byte: the plain lake after it is green…
  const after = createWaterGrid(root, lake(), TEXTURES, art([OPAQUE]), run)
  expect(colourOf(after)).toBe('00ff00')
  after.dispose()
  // …and 0x100027C1, the water flag's one writer, never lowers it: a dry map
  // after them still builds the grid, under its ground, green.
  const dryAfter = createWaterGrid(root, dry(), TEXTURES, art([OPAQUE]), run)
  expect(dryAfter.look.drawn).toBe(true)
  expect(colourOf(dryAfter)).toBe('00ff00')
  dryAfter.dispose()
  // A dry map in a run that has met no water builds none.
  const fresh = createWaterGrid(root, dry(), TEXTURES, art([OPAQUE]), createWaterRun())
  expect(fresh.look.drawn).toBe(false)
  expect(fresh.mesh).toBeNull()
  expect(root.children).toEqual([])
})
