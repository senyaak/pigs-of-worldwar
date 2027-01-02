// PHASE 002 (domain) — THE GROUND HAS ONE SIDE (#1863): an eye under it sees neither it
// nor what lies on it — a shadow, a hoof's print, a scorch, the tile that shows a mine —
// nor the water grid, and an eye over them sees them whole. Pure, no Electron: the
// scene's own builders on maps built to order, each triangle asked by three.js's own
// culling rule (unit/drawnFaces.ts).
//
// exe: library/ground-from-below.md — the library drops what turns counter-clockwise on
// the screen (_d3d.dll 0x10006404, set once), and hands all of these over clockwise as
// seen from above.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import type { TerrainBlock } from '../src/lib/formats/pmg'
import { layHoofprint } from '../src/lib/game/hoofprint'
import type { GroundMark } from '../src/lib/game/groundMarks'
import { layWideSquare, laySquare } from '../src/lib/game/groundSquare'
import { TerrainQuery } from '../src/lib/game/terrain'
import { GRID_SIDE, createWaterRun } from '../src/lib/game/waterGrid'
import type { TerrainTexture } from '../src/renderer/src/api'
import { createGroundMarkArt } from '../src/renderer/src/three/groundMarkArt'
import { createMineGround } from '../src/renderer/src/three/mineGround'
import { createShadowArt } from '../src/renderer/src/three/shadowArt'
import { buildTerrain } from '../src/renderer/src/three/terrain'
import { createWaterGrid } from '../src/renderer/src/three/waterGrid'
import { drawnFrom, trianglesOf } from './drawnFaces'
import { terrainBlocks } from './fixture'

const OPAQUE = 0x1234
const TRANSLUCENT = 0x8000 | OPAQUE

const art = (colours: number[], texels = [0, 0, 0, 0]): TerrainTexture => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4).fill(128),
  palette: Uint16Array.from(colours),
  indices: Uint8Array.from(texels)
})

/** Dry land, and a shore whose wet texels are cut out. A tile of texture 2 names
 * none the map has, and wears the plain grey one. */
const TEXTURES = [art([OPAQUE]), art([TRANSLUCENT, OPAQUE], [0, 1, 0, 1])]
/** What a shadow or a mark wears. */
const SPOT = { ...art([OPAQUE]), name: 'a spot' }
const WORN = TEXTURES.length + 1
/** One flip bit and a turn of 0..3 (docs/facts/terrain.md). */
const LAYINGS = 8

/** The grounds looked at: level, and hills that fold their tiles along both diagonals
 * and rise every way, up to about 60° steep. */
const GROUNDS: Record<string, (x: number, z: number) => number> = {
  'flat ground': () => 300,
  'a slope': (x, z) => 2000 + x / 4 + z / 3,
  'steep folded hills': (x, z) => 4000 + 900 * Math.sin(x / 700) * Math.cos(z / 600)
}

/** Every tile laid its own way: all eight turns and flips, in all three arts. */
const groundOf = (shape: (x: number, z: number) => number): TerrainBlock[] =>
  terrainBlocks(shape, (x, z) => {
    const tile = Math.floor(x / 512) + 64 * Math.floor(z / 512) + 64 * 64
    return { texture: tile % WORN, rotateFlip: Math.floor(tile / WORN) % LAYINGS }
  })

/** The battle's root: a half turn about x (docs/facts/space-and-scale.md). */
const battleRoot = (): THREE.Group => {
  const root = new THREE.Group()
  root.rotation.x = Math.PI
  return root
}

/** Each of the mesh's triangles on its own, those alone that its draw range holds. */
const loose = (mesh: THREE.Mesh): THREE.Mesh => {
  const geometry = mesh.geometry.index === null ? mesh.geometry.clone() : mesh.geometry.toNonIndexed()
  if (geometry.groups.length === 0) {
    const { start, count } = mesh.geometry.drawRange
    geometry.addGroup(start, Math.min(count, geometry.getAttribute('position').count - start), 0)
  }
  const one = new THREE.Mesh(geometry, mesh.material)
  one.matrixWorld.copy(mesh.matrixWorld)
  return one
}

interface Seen {
  triangles: number
  fromAbove: number
  fromBelow: number
}

/** How many triangles under `root` there are, and how many of them an eye sees from
 * just over the triangle's middle and from just under it. */
const seenIn = (root: THREE.Object3D): Seen => {
  root.updateMatrixWorld(true)
  const seen: Seen = { triangles: 0, fromAbove: 0, fromBelow: 0 }
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const mesh = loose(node)
    const position = mesh.geometry.getAttribute('position')
    for (const triangle of trianglesOf(mesh)) {
      const middle = new THREE.Vector3()
      for (const k of [0, 1, 2]) middle.add(new THREE.Vector3().fromBufferAttribute(position, triangle.corner + k))
      middle.divideScalar(3).applyMatrix4(mesh.matrixWorld)
      const up = new THREE.Vector3(0, 10, 0)
      seen.triangles++
      if (drawnFrom(mesh, triangle, middle.clone().add(up))) seen.fromAbove++
      if (drawnFrom(mesh, triangle, middle.clone().sub(up))) seen.fromBelow++
    }
  })
  return seen
}

/** All of them from above, none from below. */
const topOnly = (triangles: number): Seen => ({ triangles, fromAbove: triangles, fromBelow: 0 })

const TILES = 64 * 64

for (const [name, shape] of Object.entries(GROUNDS)) {
  test(`R1 (#1863) ${name} is seen from above and not from below`, { tag: '@nodata' }, () => {
    const terrain = buildTerrain(groundOf(shape), TEXTURES)
    // exe: _d3d.dll 0x1000A926..0x1000A9E8 — a cell's two triangles, both one way, on
    // the corners 0x1000396D..0x10003975 hands over, clockwise from above.
    expect(seenIn(terrain.group)).toEqual(topOnly(TILES * 2))
    terrain.dispose()
  })

  test(`R2 (#1863) a shadow on ${name} is seen from above and not from below`, { tag: '@nodata' }, () => {
    const query = new TerrainQuery(groundOf(shape))
    const ground = (x: number, z: number): number => query.height(x, z)
    // exe: 0x44EBA0 — a shadow, whole and cut at a tile line on one axis and on both,
    // on either side of the map's middle: 1, 2, 2 and 4 pieces, four times over.
    const shadows = battleRoot()
    const shadowArt = createShadowArt(shadows, SPOT)
    const spots = [256, 512, -256, -512].flatMap((x) => [256, 512, -256, -512].map((z) => ({ x, z })))
    shadowArt.draw(
      spots.map(({ x, z }) => ({ of: `${x},${z}`, laid: laySquare(x, z, 65, ground), ground: ground(x, z) }))
    )
    expect(seenIn(shadows)).toEqual(topOnly(4 * (1 + 2 + 2 + 4) * 2))
    shadowArt.dispose()
  })

  test(`R2 (#1863) a print and a scorch on ${name} are seen from above and not from below`, { tag: '@nodata' }, () => {
    const query = new TerrainQuery(groundOf(shape))
    const ground = (x: number, z: number): number => query.height(x, z)
    // exe: 0x44B400 — a print, its image turned to each quarter, and a scorch over
    // many tiles: 0x44C0EB..0x44C1AF, 1000 each way from a tile's corner, four by four.
    const prints = [0, 1, 2, 3].map((quarter) =>
      layHoofprint({ x: 256, y: 0, z: 256 }, (quarter + 0.5) * (Math.PI / 2), query)
    )
    const scorch: GroundMark = {
      image: 'a scorch',
      laid: layWideSquare(512, 512, 1000, 10, 8, ground),
      ground: ground(512, 512),
      life: 1,
      top: 1
    }
    const down = [...prints, scorch]
    const marks = battleRoot()
    const markArt = createGroundMarkArt(marks, new Map(down.map((mark) => [mark.image, SPOT])))
    markArt.draw(down.map((mark, id) => ({ ...mark, id, alpha: mark.top })))
    expect(seenIn(marks)).toEqual(topOnly((prints.length + 4 * 4) * 2))
    markArt.dispose()
  })

  test(`R2 (#1863) the tile that shows a mine on ${name} is seen from above and not from below`, { tag: '@nodata' }, () => {
    // exe: scanner/visibility.md, 0x4A55BF — a mine's tile is the ground's own cell in
    // another art.
    const terrain = buildTerrain(groundOf(shape), TEXTURES)
    const mines = battleRoot()
    const mineGround = createMineGround(mines, terrain, art([OPAQUE]))
    const tiles = Array.from({ length: LAYINGS * WORN }, (_, n) => ({ col: 20 + (n % 6), row: 30 + Math.floor(n / 6) }))
    mineGround.draw(tiles)
    expect(seenIn(mines)).toEqual(topOnly(tiles.length * 2))
    mineGround.dispose()
    terrain.dispose()
  })
}

test('R3 (#1863) the water grid is seen from above and not from below, however it sways', { tag: '@nodata' }, () => {
  const root = battleRoot()
  const wet = [art([OPAQUE]), art([TRANSLUCENT])]
  const blocks = terrainBlocks(
    () => 200,
    (_x, z) => (z > 0 ? { type: 0x24, texture: 1 } : {})
  )
  const water = createWaterGrid(root, blocks, wet, art([OPAQUE]), createWaterRun())
  expect(water.mesh).not.toBeNull()
  for (const clock of [0, 700, 5_000, 123_456]) {
    water.draw(clock)
    // exe: _d3d.dll 0x1000B557..0x1000B625 and the fan 0x1000B6B9 — clockwise from above.
    expect(seenIn(root), `at ${clock}`).toEqual(topOnly((GRID_SIDE - 1) ** 2 * 2))
  }
  water.dispose()
})
