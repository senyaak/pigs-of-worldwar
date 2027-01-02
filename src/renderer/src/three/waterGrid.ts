// THE WATER, drawn: the library's one grid under the whole map, which the
// player sees through every all-translucent tile the ground leaves out
// (three/terrain.ts). Its numbers are lib/game/waterGrid.ts's.
//
// `[exe]` `water/drawing.md` in the disasm repo, § The quad: each of the
// 32×32 quads is a fan of four with ground page 0's `wat02` cell bound,
// Gouraud, the texture MODULATEd by the diffuse (dll 0x1000B46C..0x1000B4B2),
// blended source alpha over the frame (the device's start-up factors, dll
// 0x100063E6, 0x100063F5) and drawn with the depth test and write the device
// keeps on for everything (dll 0x10006380). It is drawn FIRST of the world:
// the sort-list flush calls it (dll 0x10003505) before the landscape
// (0x10003B92) and the depth buckets (0x10003BEF). So the ground, never lower
// than the lowest vertex, always lies in front of it, and whatever lies deeper
// than it along the eye's ray is not drawn.
//
// Here: three's OPAQUE pass, after the sky (three/sky.ts, renderOrder −1) and
// before everything else (renderOrder 0 and up), blended in place
// (three/drawOrder.ts `BLEND_IN_PLACE`) and writing its depth.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { TerrainBlock, TerrainTexture } from '../api'
import {
  GRID_SIDE,
  SWAMP_TINT,
  WATER_TINT,
  createWaterRun,
  enterMap,
  gridRecords,
  lowestElevation
} from '../../../lib/game/waterGrid'
import type { Diffuse, WaterLook, WaterRun } from '../../../lib/game/waterGrid'
import { BLEND_IN_PLACE } from './drawOrder'
import { groundMap, uploadedArt } from './terrain'
import { TOP_SIDE } from './topSide'

/** Between the sky's −1 and everything else's 0: the grid is the world's first draw. */
export const WATER_ORDER = -0.5

/**
 * The library's memory of the run: what it keeps from one map to the next
 * until the program ends (lib/game/waterGrid.ts `WaterRun`) — the DLL is
 * loaded once and freed only by the program's closing sequence
 * (`water/drawing.md` § The swamp is green, exe 0x4AC3B0, 0x44E240, 0x47F5F5).
 */
const LIBRARY_RUN: WaterRun = createWaterRun()

/** Quads a side, and the fan every quad is drawn as: (0,1,2) and (0,2,3)
 * (`DrawPrimitive` 6, a fan of four, dll 0x1000B6B9). */
const QUADS = GRID_SIDE - 1
const FAN = [0, 1, 2, 0, 2, 3]
/**
 * A quad's four corners in the fan's order, as (column, row) steps off its
 * first record, with the UV each takes: the records the draw copies in
 * (dll 0x1000B557..0x1000B643) — the first, the one a row on, the one a row
 * and a column on, the one a column on — and their UVs, the far record's
 * four u and four v (0x1000B3DD..0x1000B3F2). The cell's texels 0.5 to 31.5
 * both ways: u runs from 31.5 at the quad's low x to 0.5 at its high x, v
 * from 0.5 at its low z to 31.5 at its high z.
 */
const CORNERS: readonly { col: number; row: number; u: number; v: number }[] = [
  { col: 0, row: 0, u: 31.5 / 32, v: 0.5 / 32 },
  { col: 0, row: 1, u: 31.5 / 32, v: 31.5 / 32 },
  { col: 1, row: 1, u: 0.5 / 32, v: 31.5 / 32 },
  { col: 1, row: 0, u: 0.5 / 32, v: 0.5 / 32 }
]

export interface WaterGrid {
  /** Whether the map built the grid, and whether it is green. */
  look: WaterLook
  /** The grid's mesh, or null on a map that builds none — what a spec reads. */
  mesh: THREE.Mesh | null
  /** The grid at this battle clock, whole hundredths. Once a frame. */
  draw(clock: number): void
  /** Take the grid off the picture, or put it back — a paint check's with and
   * without over one frozen frame. */
  show(visible: boolean): void
  dispose(): void
}

/** The diffuse as three's material takes it: the colour in sRGB, the alpha as opacity. */
const tintOf = (diffuse: Diffuse): { color: THREE.Color; opacity: number } => ({
  color: new THREE.Color().setRGB(diffuse.r / 255, diffuse.g / 255, diffuse.b / 255, THREE.SRGBColorSpace),
  opacity: diffuse.a / 255
})

/**
 * The map's water grid. `art` is `wat02` (lib/game/waterGrid.ts `WATER_ART`);
 * null is a battle that failed to load it, which draws no grid rather than
 * anything standing in for one. `run` is the library's memory of the maps
 * before this one — the program's own unless a spec hands it one.
 */
export function createWaterGrid(
  root: THREE.Object3D,
  blocks: readonly TerrainBlock[],
  textures: readonly TerrainTexture[],
  art: TerrainTexture | null,
  run: WaterRun = LIBRARY_RUN
): WaterGrid {
  const look = enterMap(run, blocks, textures)
  if (!look.drawn || art === null) {
    return { look, mesh: null, draw: () => {}, show: () => {}, dispose: () => {} }
  }
  const lowest = lowestElevation(blocks)
  const corners = QUADS * QUADS * CORNERS.length
  const positions = new Float32Array(corners * 3)
  const uvs = new Float32Array(corners * 2)
  const index: number[] = []
  for (let quad = 0; quad < QUADS * QUADS; quad++) {
    CORNERS.forEach((corner, k) => uvs.set([corner.u, corner.v], (quad * CORNERS.length + k) * 2))
    for (const k of FAN) index.push(quad * CORNERS.length + k)
  }
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(positions, 3)
  position.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  // `wat02` is kind 0: every texel uploaded opaque, its two zero colours black
  // (`water/drawing.md` § What the water hides; dll 0x10007DA9, 0x10007DB4).
  const map = groundMap(uploadedArt(art).rgba, art.width, art.height)
  const { color, opacity } = tintOf(look.green ? SWAMP_TINT : WATER_TINT)
  const material = new THREE.MeshBasicMaterial({
    map,
    color,
    opacity,
    side: TOP_SIDE,
    ...BLEND_IN_PLACE,
    depthTest: true,
    depthWrite: true
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'water-grid'
  mesh.renderOrder = WATER_ORDER
  // It sways and drifts every frame and spans the whole map anyway.
  mesh.frustumCulled = false
  root.add(mesh)

  const draw = (clock: number): void => {
    const records = gridRecords(lowest, clock)
    for (let row = 0; row < QUADS; row++) {
      for (let col = 0; col < QUADS; col++) {
        const quad = row * QUADS + col
        CORNERS.forEach((corner, k) => {
          const at = (row + corner.row) * GRID_SIDE + (col + corner.col)
          // Game space is Y-down: the elevation goes in negated.
          positions.set([records.x[at], -records.elevation[at], records.z[at]], (quad * CORNERS.length + k) * 3)
        })
      }
    }
    position.needsUpdate = true
  }
  draw(0)

  return {
    look,
    mesh,
    draw,
    show(visible) {
      mesh.visible = visible
    },
    dispose() {
      root.remove(mesh)
      geometry.dispose()
      map.dispose()
      material.dispose()
    }
  }
}
