// Building a map's ground mesh from parsed PMG blocks + PTG textures.
//
// Like pig.ts, everything stays in the game's Y-down space and the returned
// group carries the 180° X-rotation to Y-up. Tiles are grouped by texture so
// each of the ~240 map textures binds once. Tile UVs honor the rotate/flip
// byte; the rotation direction is a visual best-fit (docs/formats.md).
//
// The ground is NOT lit by the scene. Every PMG vertex carries its own baked
// brightness and the original just modulates the texture by it, Gouraud
// across the tile — which is what makes its hills look rounded instead of
// faceted. Lighting these polygons a second time would fight that, so the
// material is unlit and the shade rides in as vertex colour.

import * as THREE from 'three'
import type { TerrainBlock, TerrainTexture } from '../api'
import { HEIGHT_SCALE } from '../../../lib/game/terrain'
import { WATER_KIND, textureKind, texelIsWater } from '../../../lib/game/watermask'
import { tileUvs } from '../../../lib/formats/pmg'
import { TOP_SIDE } from './topSide'

const TILE_STEP = 512
const TILES = 4
const VERTS = 5

/** The tile's corners in the order this file builds them, as (a, b). */
export const TILE_CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1]
]

/**
 * Shade byte → linear-space multiplier.
 *
 * The original scales the texel in display space; three's vertex colours are
 * in the linear working space, so the sRGB transfer function goes in here or
 * every slope comes out washed out (0.7 display is 0.45 linear).
 */
const SHADE_TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const s = i / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
})

/** Two triangles sharing the diagonal from the low corner to the far one,
 * (x0, z0)–(x0 + 512, z0 + 512), the split the library draws a cell with:
 * `0x1000A910` emits the quad it is handed as A B C, C D A, and the draw loop
 * hands it the far record first and the low one third (0x10003877,
 * 0x1000396D..0x10003975; the records' own x and z, `afSetMap` 0x100024FD..
 * 0x10002514), `terrain/notes.md`. Each goes clockwise as seen from above, the
 * way the library's own do (three/topSide.ts). */
export const TILE_TRIANGLES = [0, 2, 3, 0, 3, 1]

/** Where one tile is DRAWN: its four corners in game space, in `TILE_CORNERS`'
 * order, and the linear shade the ground gives each. */
export interface DrawnTile {
  corners: number[][]
  shades: number[]
}

export interface Terrain {
  /** Add THIS to the scene; already converted to Y-up. */
  group: THREE.Group
  tileCount: number
  /** One tile of the drawn ground by its place on the map, or null off it. */
  tile(col: number, row: number): DrawnTile | null
  /** Take the ground off the picture, or put it back. */
  show(live: boolean): void
  dispose(): void
}

/** A ground texture as the ground draws one: the art's rows as stored, sampled
 * bilinearly both ways with no mip levels — the library's one filter state for
 * everything it draws (objects/prop-texturing.md, dll 0x10006521 MAGFILTER and
 * 0x10006535 MINFILTER, both LINEAR; MIPFILTER never written). */
export function groundMap(rgba: Uint8Array, width: number, height: number): THREE.DataTexture {
  const map = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat)
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

interface TileRef {
  block: TerrainBlock
  row: number
  col: number
  texture: number
  rotateFlip: number
}

/**
 * A ground texture as the library uploads it, and whether any texel came out
 * see-through (`water/mask.md` § The zeroes are the water texels, dll
 * 0x10007D40..0x10007DC6): art of kind 1 has every translucent texel written
 * as nothing (0x10007D79) and every zero colour with alpha 0 (0x10007DA9);
 * every other texel, and every texel of kind 0 or 2 art, is opaque — a zero
 * colour there is black (0x10007DB4).
 */
export function uploadedArt(art: TerrainTexture): { rgba: Uint8Array; punched: boolean } {
  const mixed = textureKind(art.palette) === 1
  const rgba = new Uint8Array(art.rgba)
  let punched = false
  for (let i = 0; i < art.indices.length; i++) {
    const cut = mixed && (texelIsWater(art, i) || (art.palette[art.indices[i]] ?? 0) === 0)
    rgba[i * 4 + 3] = cut ? 0 : 255
    if (cut) punched = true
  }
  return { rgba, punched }
}

/** The ground's mesh as numbers, before any of its art: what a load lays in one
 * piece and dresses in the next (three/battle.ts). */
export interface LaidGround {
  blocks: TerrainBlock[]
  positions: Float32Array
  uvs: Float32Array
  colors: Float32Array
  /** The corners each texture is drawn over, by its number in the map's own. */
  groups: { start: number; count: number; texture: number }[]
}

/** One tile of one block as the ground draws it. */
const drawn = (block: TerrainBlock, row: number, col: number): DrawnTile => {
  // Tile corners from the block's 5×5 height grid; world XZ from the
  // block's place in the world. Rows advance +Z, columns +X — the exe
  // derives both from the block's index (lib/formats/pmg.ts).
  const corners = [
    [col, row],
    [col + 1, row],
    [col, row + 1],
    [col + 1, row + 1]
  ].map(([c, r]) => [
    block.x + c * TILE_STEP,
    // PMG heights are elevation (up-positive — verified: water sits at
    // the small values); the game's Y axis points down.
    -block.heights[r * VERTS + c] * HEIGHT_SCALE,
    block.z + r * TILE_STEP
  ])
  // The same 5×5 grid carries the baked brightness. Blocks agree on the
  // vertices they share, so a tile edge is a shade the neighbour repeats
  // and the gradient runs on across the whole map.
  const shades = [
    [col, row],
    [col + 1, row],
    [col, row + 1],
    [col + 1, row + 1]
  ].map(([c, r]) => SHADE_TO_LINEAR[block.shades[r * VERTS + c]])
  return { corners, shades }
}

/** The whole ground at once, for a page with nothing else to show meanwhile. */
export const buildTerrain = (blocks: TerrainBlock[], textures: TerrainTexture[]): Terrain =>
  dressGround(layGround(blocks, textures), textures)

export function layGround(blocks: TerrainBlock[], textures: TerrainTexture[]): LaidGround {
  // The ground as the PMG holds it, every vertex at its own height: nothing in
  // the exe fits a level to a shipped map or flattens it (`water/drawing.md`
  // § The water level is the level generator's, exe 0x4A5359..0x4A539C).
  // A tile whose art is all translucent (kind 2) is not ground at all: the
  // batcher skips it (dll 0x10003892, 0x10003B3D), and the water grid under
  // the map shows in its place (three/waterGrid.ts). Mixed art (kind 1) is
  // drawn with its translucent texels cut, the grid showing through the cut.
  const kinds = textures.map((texture) => textureKind(texture.palette))
  const tiles: TileRef[] = []
  for (const block of blocks) {
    for (let row = 0; row < TILES; row++) {
      for (let col = 0; col < TILES; col++) {
        const tile = block.tiles[row * TILES + col]
        if (kinds[tile.texture] === WATER_KIND) continue
        tiles.push({ block, row, col, texture: tile.texture, rotateFlip: tile.rotateFlip })
      }
    }
  }
  tiles.sort((a, b) => a.texture - b.texture)

  const positions = new Float32Array(tiles.length * 6 * 3)
  const uvs = new Float32Array(tiles.length * 6 * 2)
  const colors = new Float32Array(tiles.length * 6 * 3)
  const groups: LaidGround['groups'] = []
  /** A way of laying the art on a tile, worked out once: a map has a handful. */
  const laid = new Map<TileRef['rotateFlip'], number[][]>()
  const uvOf = (rotateFlip: TileRef['rotateFlip']): number[][] => {
    const known = laid.get(rotateFlip)
    if (known !== undefined) return known
    const made = tileUvs(rotateFlip, TILE_CORNERS)
    laid.set(rotateFlip, made)
    return made
  }

  let corner = 0
  for (const tile of tiles) {
    let group = groups.at(-1)
    if (group === undefined || group.texture !== tile.texture) {
      group = { start: corner, count: 0, texture: tile.texture }
      groups.push(group)
    }
    group.count += TILE_TRIANGLES.length
    const { corners, shades } = drawn(tile.block, tile.row, tile.col)
    const uv = uvOf(tile.rotateFlip)
    for (const i of TILE_TRIANGLES) {
      positions.set(corners[i], corner * 3)
      uvs.set(uv[i], corner * 2)
      colors.set([shades[i], shades[i], shades[i]], corner * 3)
      corner++
    }
  }
  return { blocks, positions, uvs, colors, groups }
}

/** The mesh of a ground laid, in the map's own art. */
export function dressGround({ blocks, positions, uvs, colors, groups }: LaidGround, textures: TerrainTexture[]): Terrain {
  const minX = Math.min(...blocks.map((b) => b.x))
  const minZ = Math.min(...blocks.map((b) => b.z))
  const geometry = new THREE.BufferGeometry()
  const fallback = new THREE.MeshBasicMaterial({
    color: 0x777777,
    side: TOP_SIDE,
    vertexColors: true
  })
  const materials = groups.map(({ start, count, texture: number }, i): THREE.Material => {
    geometry.addGroup(start, count, i)
    const texture = textures[number]
    if (!texture) return fallback
    // Cutout alpha where the upload cut a texel: no blend-sorting to go wrong.
    const art = uploadedArt(texture)
    return new THREE.MeshBasicMaterial({
      map: groundMap(art.rgba, texture.width, texture.height),
      side: TOP_SIDE,
      vertexColors: true,
      ...(art.punched ? { alphaTest: 0.5 } : {})
    })
  })

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  // No normals: an unlit material never reads them, and the per-face ones
  // computeVertexNormals gave these split vertices are exactly the faceting
  // the baked shade replaces.

  const mesh = new THREE.Mesh(geometry, materials)
  // ONE inner group carries everything game-space, so callers that
  // re-parent the converted content (the battle scene takes children[0])
  // carry the ground along.
  const inner = new THREE.Group()
  inner.add(mesh)
  const group = new THREE.Group()
  group.rotation.x = Math.PI
  group.add(inner)

  return {
    group,
    tileCount: blocks.length * TILES * TILES,
    tile(col, row) {
      const x = minX + (col - (col % TILES)) * TILE_STEP
      const z = minZ + (row - (row % TILES)) * TILE_STEP
      const block = blocks.find((one) => one.x === x && one.z === z)
      return block ? drawn(block, row % TILES, col % TILES) : null
    },
    show(live) {
      mesh.visible = live
    },
    dispose() {
      geometry.dispose()
      for (const material of materials) {
        ;(material as THREE.MeshStandardMaterial).map?.dispose()
        material.dispose()
      }
    }
  }
}
