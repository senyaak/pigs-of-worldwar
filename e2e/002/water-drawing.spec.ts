// PHASE 002 (domain) — CAMP's ground drawn as its PMG holds it, and its water
// grid (#550). The scene's own builders on the shipped map's files; the
// canvas is e2e/002/water-paint.spec.ts, the rest unit/waterGrid.spec.ts.
//
// `[exe]` `water/drawing.md` in the disasm repo: a shipped map's ground is its
// PMG as read (exe 0x4A5359..0x4A539C) — nothing fits a level to it or
// flattens it; the batcher skips every tile of kind-2 art (dll 0x10003892);
// the grid's border lies at the map's lowest vertex and its inside 256 under
// it (dll 0x1000B330). § The grid on the shipped maps measures CAMP: its
// pond at 128, its raised channel of ten tiles of texture 44 flat at 1216
// between kind-1 banks at the same height, its lowest vertex 64.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { GAME_DIR } from '../launch'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { HEIGHT_SCALE, TerrainQuery } from '../../src/lib/game/terrain'
import { WATER_KIND, textureKind } from '../../src/lib/game/watermask'
import { createWaterRun, enterMap, gridRecords, lowestElevation } from '../../src/lib/game/waterGrid'
import { buildTerrain } from '../../src/renderer/src/three/terrain'

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))
const BLOCKS = parsePmg(mapFile('CAMP.PMG'))
const TEXTURES = parsePtg(mapFile('CAMP.PTG'))
const QUERY = new TerrainQuery(BLOCKS)
const MIN_X = Math.min(...BLOCKS.map((block) => block.x))
const MIN_Z = Math.min(...BLOCKS.map((block) => block.z))

/** Every tile of the map with its texture and its four stored corner heights. */
const TILES = BLOCKS.flatMap((block) =>
  block.tiles.map((tile, i) => {
    const row = Math.floor(i / 4)
    const col = i % 4
    const corners = [
      [row, col],
      [row, col + 1],
      [row + 1, col],
      [row + 1, col + 1]
    ].map(([r, c]) => block.heights[r * 5 + c])
    return { x: block.x + col * 512, z: block.z + row * 512, texture: tile.texture, corners }
  })
)
const kindOf = (texture: number): number => textureKind(TEXTURES[texture].palette)

test('R1 (#550) CAMP: every drawn ground vertex is its PMG height, and no kind-2 tile is drawn', () => {
  const terrain = buildTerrain(BLOCKS, TEXTURES)
  const mesh = terrain.group.children[0].children[0] as THREE.Mesh
  const positions = mesh.geometry.getAttribute('position')
  // exe: water/drawing.md, dll 0x10003892 — CAMP's 80 tiles of 44, 45 and 46
  // (counted also in e2e/002/water.spec.ts) are not ground.
  const open = TILES.filter((tile) => kindOf(tile.texture) === WATER_KIND)
  expect(open.length).toBe(80)
  expect(positions.count).toBe((64 * 64 - 80) * 6)
  const openAt = new Set(open.map((tile) => `${tile.x},${tile.z}`))
  const openDrawn: string[] = []
  const moved: string[] = []
  for (let corner = 0; corner < positions.count; corner += 6) {
    const xs = [0, 1, 2, 3, 4, 5].map((k) => positions.getX(corner + k))
    const zs = [0, 1, 2, 3, 4, 5].map((k) => positions.getZ(corner + k))
    const low = `${Math.min(...xs)},${Math.min(...zs)}`
    if (openAt.has(low)) openDrawn.push(low)
    // exe: water/drawing.md, 0x4A5359..0x4A539C — the PMG as read.
    for (let k = 0; k < 6; k++) {
      const x = positions.getX(corner + k)
      const z = positions.getZ(corner + k)
      if (positions.getY(corner + k) !== -QUERY.storedHeight(x, z) * HEIGHT_SCALE) moved.push(`${x},${z}`)
    }
  }
  expect(openDrawn, 'kind-2 tiles drawn as ground').toEqual([])
  expect(moved, 'drawn corners off their PMG height').toEqual([])
  terrain.dispose()
})

test('R1 (#550) CAMP\'s raised channel is a hole at 1216 between banks drawn at 1216', () => {
  // exe: water/drawing.md § The grid on the shipped maps — ten tiles of
  // texture 44 flat at 1216 stored, between kind-1 banks at the same height.
  const channel = TILES.filter((tile) => tile.texture === 44 && tile.corners.every((h) => h === 1216))
  expect(channel.length).toBe(10)
  const terrain = buildTerrain(BLOCKS, TEXTURES)
  for (const tile of channel) {
    // Its neighbours that are drawn — the banks — stand at their own 1216, not
    // at a level fitted to the channel or to the pond's 128.
    for (const [dx, dz] of [[-512, 0], [512, 0], [0, -512], [0, 512]]) {
      const next = TILES.find((one) => one.x === tile.x + dx && one.z === tile.z + dz)
      if (!next || kindOf(next.texture) === WATER_KIND) continue
      const drawn = terrain.tile((tile.x + dx - MIN_X) / 512, (tile.z + dz - MIN_Z) / 512)
      if (drawn === null) throw new Error('a bank of the channel is on the map')
      expect(drawn.corners.map(([, y]) => -y / HEIGHT_SCALE)).toEqual(next.corners)
    }
  }
  terrain.dispose()
})

test('R2 (#550) CAMP builds the grid: border at its lowest vertex, 64, and the inside 256 under in the exe\'s doubled space', () => {
  // exe: dll 0x100027B6..0x100027C1 — a tile of kind 1 or 2 raises the flag
  // that builds the grid; CAMP has no type-11 tile, so blue.
  expect(enterMap(createWaterRun(), BLOCKS, TEXTURES)).toEqual({ drawn: true, green: false })
  // exe: water/drawing.md § The grid on the shipped maps — CAMP's lowest
  // vertex is 64 stored; dll 0x1000B39B..0x1000B3AB.
  const lowest = lowestElevation(BLOCKS)
  expect(lowest).toBe(64 * HEIGHT_SCALE)
  const records = gridRecords(lowest, 0)
  expect(records.elevation[0]).toBe(64 * HEIGHT_SCALE)
  expect(records.elevation[33 + 1]).toBe((64 * 2 - 256) * HEIGHT_SCALE / 2)
})
