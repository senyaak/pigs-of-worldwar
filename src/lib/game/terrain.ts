// Terrain queries for the game: ground height at a world position and spawn
// picking. Pure — works on the parsed PMG blocks (lib/formats/pmg.ts).

import { BLOCKS_PER_SIDE, TILES_PER_SIDE, TILE_MINE, TILE_STEP, TILE_WALL, TILE_WATER, VERTS_PER_SIDE } from '../formats/pmg'
import type { TerrainBlock, TerrainTile } from '../formats/pmg'
import type { PigSpawn } from './game'
import { headingOfYaw } from './targeting'

const BLOCK_SPAN = TILES_PER_SIDE * TILE_STEP

/**
 * How tall the world is, per unit of stored PMG height.
 *
 * The exe doubles: `Map::SampleHeight` ends in `shl eax,1`,
 * `afAdjustMapHeights` in `Data/_d3d.dll` doubles again when it builds the
 * visible mesh, the map's own bounds are stored doubled, and the PMG loader
 * (0x4a5250) copies the int16 across untouched — so nothing halves it first.
 * Three sites, all checked.
 *
 * And yet a doubled CAMP plays as a mountain range: median slope 26.6°
 * against 14° at 1x, and it reads as stretched next to the original. The
 * remaster's yardstick is the original's look, so 1x it is, and the exe
 * finding stays written down in `movement/notes.md` with the
 * contradiction unresolved rather than quietly dropped.
 *
 * A candidate for what resolves it exists and has been CHECKED IN PLAY at
 * half model scale: it still breaks the map. Do not raise it again without
 * being asked to. The candidate is: the engine draws every body at half size
 * (`lib/game/scale.ts`), so the "reads as stretched" judgement was made
 * against models twice the size they should be. Halved models plus doubled
 * heights would stand a pig four times smaller against the relief. That
 * changes the TERRAIN, which is a separate decision from the models, and it
 * is deliberately not taken.
 *
 * Everything horizontal — the 512 tile, the world limits — is unaffected.
 */
export const HEIGHT_SCALE = 1

/**
 * A vertical constant lifted from the exe, in OUR world. The exe's own
 * numbers are in its doubled space, so they follow HEIGHT_SCALE: change the
 * scale above and step-downs, standable relief and the rest keep meaning the
 * same thing about the same terrain.
 */
export const fromExeY = (units: number): number => (units * HEIGHT_SCALE) / 2

/** …and back: a height of OUR world in the exe's doubled space. */
export const toExeY = (units: number): number => (units * 2) / HEIGHT_SCALE

/**
 * The swamp's terrain type. Nothing about it makes a pig scramble: that is
 * the walk in a wall (`ANIM.SCRAMBLE`, lib/game/locomotion.ts). It is one of
 * the two types a pig swims in (`WATER_TYPES`), where its art is wet. A wet
 * point of it poisons in the water tail of `UpdateGroundState`
 * (0x470085..0x4700de, `movement/clips.md`; lib/game/drowning.ts); it is also
 * the grippiest entry in the material table — friction 0.90 against 0.10 for
 * the slipperiest.
 */
export const SWAMP_TILE = 11

/**
 * The masked terrain types water is, given the tile's water bit: 4, the open
 * water, and 11, the swamp. `Pig::Walk` takes its swim slot only on these two
 * (`cmp eax,4` / `cmp eax,0Bh`, 0x46ad8b..0x46ad93, water/mask.md), and the
 * shore search passes over them (0x472F65..0x472F6F, water/notes.md).
 */
export const WATER_TYPES: ReadonlySet<number> = new Set([4, SWAMP_TILE])

/**
 * THE LINE: where a pig's own feet stop (exe 0x3000, an immediate compiled into
 * the walk, `terrain/boundary.md`). The acting pig alone is held at it, and only
 * until its turn ends; a blast can throw any pig past it (lib/game/walkHome.ts).
 */
export const WORLD_LIMIT = 12288

/** The per-texel water verdict — see lib/game/watermask. */
export interface WaterMask {
  wet(x: number, z: number): boolean
}

/**
 * How far out a thrown pig can go at all (exe 0x3DFF, the test at 0x46CF10): the
 * limit `Map::SampleHeight` clamps to as well (`terrain/boundary.md`).
 */
export const THROWN_LIMIT = 0x3dff

/** (x, z) brought back to the line — what holds a pig's own feet, and where the
 * training ground's arm puts a pig that cannot stay out (0x46D0B5..0x46D17C). */
export const clampToWorld = (x: number, z: number): { x: number; z: number } => ({
  x: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, x)),
  z: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, z))
})

const clampIndex = (value: number, last: number): number => Math.max(0, Math.min(value, last))

/**
 * The map's water level, in elevation units (up-positive, HEIGHT_SCALE
 * applied), or null on a dry map.
 *
 * The exe FITS it at load ("Setting Water Level.", 0x451c10): a binary
 * search over the vertex grid for the height that submerges about as many
 * tiles as carry the water flag, after which "Flattening water level: "
 * RAISES every vertex below it to exactly it (0x451d0c) — the water surface
 * the player sees IS the ground mesh, clamped. On every shipped map the
 * mapmakers already authored the water area flat at one height with only
 * scattered dips below (128 stored units on CAMP, ARCHI, BAY, ARTGUN…), so
 * the level that search finds is simply the height most of the water-tile
 * corners sit at — which is what is computed here, exactly and cheaply:
 * the MODE of the water-tile corner heights, ties to the lower.
 */
export function fitWaterElevation(blocks: TerrainBlock[]): number | null {
  const counts = new Map<number, number>()
  for (const block of blocks) {
    for (let tile = 0; tile < block.tiles.length; tile++) {
      if ((block.tiles[tile].type & TILE_WATER) === 0) continue
      const row = Math.floor(tile / TILES_PER_SIDE)
      const col = tile % TILES_PER_SIDE
      for (const [r, c] of [[row, col], [row, col + 1], [row + 1, col], [row + 1, col + 1]]) {
        const h = block.heights[r * VERTS_PER_SIDE + c]
        counts.set(h, (counts.get(h) ?? 0) + 1)
      }
    }
  }
  let level: number | null = null
  let best = 0
  for (const [h, n] of counts) {
    if (n > best || (n === best && level !== null && h < level)) {
      level = h
      best = n
    }
  }
  return level === null ? null : level * HEIGHT_SCALE
}

/**
 * Is this tile OPEN WATER — not drawn as ground at all, the translucent
 * water sheet showing in its place?
 *
 * The original decides by texture: the ground batcher skips every tile
 * whose texture the load-time analysis classed fully watery (kind 2 in the
 * table at dll 0x1004cfa0, tested at 0x10003892/0x10003b3d), and draws the
 * animated water grid where the ground now is not. The texel analysis is
 * not reproduced; the stand-in classes a tile open water when it CARRIES
 * the water flag and LIES at or under the water level — which is what a
 * fully-watery texture sits on — and never for the swamp type. That is
 * the drawing only, and a gap: a pig swims the swamp's wet art
 * (`TerrainQuery.isWater`), but how the exe fits and draws water over
 * type 11 ("Fitting water." seeds from type-11 vertices, 0x451b20,
 * water/drawing.md) is not read through, so its tiles stay ground here.
 * The read is https://github.com/senyaak/pigs-disasm/issues/184.
 */
export function isOpenWaterTile(
  block: TerrainBlock,
  tileIndex: number,
  waterElevation: number | null
): boolean {
  if (waterElevation === null) return false
  const tile = block.tiles[tileIndex]
  if ((tile.type & TILE_WATER) === 0) return false
  if ((tile.type & 0x1f) === SWAMP_TILE) return false
  const row = Math.floor(tileIndex / TILES_PER_SIDE)
  const col = tileIndex % TILES_PER_SIDE
  for (const [r, c] of [[row, col], [row, col + 1], [row + 1, col], [row + 1, col + 1]]) {
    if (block.heights[r * VERTS_PER_SIDE + c] * HEIGHT_SCALE > waterElevation) return false
  }
  return true
}

/**
 * The water level of each map cell's WATER REGION, `[row][col]` over the
 * 64×64 tiles, in elevation units — null where there is no water region.
 *
 * A map's water is not one pool: CAMP keeps a raised channel a full 544
 * units above its pond, and one global level either floods the channel's
 * banks or drops its surface underground. The exe knows this — its
 * "Fitting water." pass (0x451b20) flood-fills water regions and scans
 * their JOINS — so the levels here are fitted the same way, per connected
 * region of water-flagged tiles: each region's level is the mode of ITS
 * corner heights, ties to the lower.
 */
export function waterLevelGrid(blocks: TerrainBlock[]): (number | null)[][] {
  const side = BLOCKS_PER_SIDE * TILES_PER_SIDE
  const minX = Math.min(...blocks.map((b) => b.x))
  const minZ = Math.min(...blocks.map((b) => b.z))
  const wet: boolean[][] = Array.from({ length: side }, () => Array(side).fill(false))
  const corners: Int16Array[][] = Array.from({ length: side }, () => Array(side))
  for (const block of blocks) {
    const colBase = Math.round((block.x - minX) / TILE_STEP)
    const rowBase = Math.round((block.z - minZ) / TILE_STEP)
    for (let tile = 0; tile < block.tiles.length; tile++) {
      const type = block.tiles[tile].type
      if ((type & TILE_WATER) === 0 || (type & 0x1f) === SWAMP_TILE) continue
      const row = rowBase + Math.floor(tile / TILES_PER_SIDE)
      const col = colBase + (tile % TILES_PER_SIDE)
      wet[row][col] = true
      const tr = Math.floor(tile / TILES_PER_SIDE)
      const tc = tile % TILES_PER_SIDE
      corners[row][col] = Int16Array.from(
        [[tr, tc], [tr, tc + 1], [tr + 1, tc], [tr + 1, tc + 1]],
        ([r, c]) => block.heights[r * VERTS_PER_SIDE + c]
      )
    }
  }
  const levels: (number | null)[][] = Array.from({ length: side }, () => Array(side).fill(null))
  const seen: boolean[][] = Array.from({ length: side }, () => Array(side).fill(false))
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      if (!wet[row][col] || seen[row][col]) continue
      // Flood one region (4-connected), collecting its corner histogram.
      const cells: [number, number][] = []
      const stack: [number, number][] = [[row, col]]
      seen[row][col] = true
      const counts = new Map<number, number>()
      while (stack.length > 0) {
        const [r, c] = stack.pop() as [number, number]
        cells.push([r, c])
        for (const h of corners[r][c]) counts.set(h, (counts.get(h) ?? 0) + 1)
        for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
          if (wet[nr]?.[nc] && !seen[nr]?.[nc]) {
            seen[nr][nc] = true
            stack.push([nr, nc])
          }
        }
      }
      let level = 0
      let best = 0
      for (const [h, n] of counts) {
        if (n > best || (n === best && h < level)) {
          level = h
          best = n
        }
      }
      for (const [r, c] of cells) levels[r][c] = level * HEIGHT_SCALE
    }
  }
  return levels
}

/**
 * Which tiles of the whole map are open water — where the animated water
 * surface lives — as a map-grid boolean mask, `[row][col]` over the 64×64
 * tiles, each cell judged against ITS OWN region's level. The shore is NOT
 * excluded: the original runs its water right up to the shoreline and lets
 * the shore tiles' art MASK it — their watery texels are see-through.
 */
export function openWaterMask(blocks: TerrainBlock[]): boolean[][] {
  const levels = waterLevelGrid(blocks)
  const side = BLOCKS_PER_SIDE * TILES_PER_SIDE
  const open: boolean[][] = Array.from({ length: side }, () => Array(side).fill(false))
  const minX = Math.min(...blocks.map((b) => b.x))
  const minZ = Math.min(...blocks.map((b) => b.z))
  for (const block of blocks) {
    const colBase = Math.round((block.x - minX) / TILE_STEP)
    const rowBase = Math.round((block.z - minZ) / TILE_STEP)
    for (let tile = 0; tile < block.tiles.length; tile++) {
      const row = rowBase + Math.floor(tile / TILES_PER_SIDE)
      const col = colBase + (tile % TILES_PER_SIDE)
      open[row][col] = isOpenWaterTile(block, tile, levels[row]?.[col] ?? null)
    }
  }
  return open
}

/**
 * Which part of a WALL tile is actually solid, by the tile's second byte.
 *
 * how-doc calls that byte `MapTileSlip` and reads it as a slide direction.
 * It is nothing of the kind: `Map::IsBlocked` (exe VA 0x4a7000) ignores it
 * unless `type & 0x80`, then switches on its low nibble 0..8 to test the
 * point against half a tile or a diagonal — the wall occupies a PART of the
 * tile, not all of it. 98% of the bytes in the shipped maps sit on wall
 * tiles.
 *
 * All nine are read straight off the exe's jump table (0x4a710c) now, with
 * no mirror on top: it takes `tx = x & 0x1ff` and `tz = z & 0x1ff`, both
 * fractions along the POSITIVE axis, and the branches come out
 * `tz<½`, `tx<½`, `tz>½`, `tx>½`, `tx>tz`, `tx+tz<1`, `tx<tz`, `tx+tz>1`
 * in that order — exactly the table below. The mirror this used to carry
 * (and the "37% more tiles" that argued for it) was the world being
 * mirrored: the tile picked for a given z was the wrong one, and mirroring
 * the shape inside it papered over that. With the map the right way round
 * (`formats/pmg.ts`, `TerrainBlock.z`) the literal reading is the correct
 * one.
 *
 * Coordinates are the tile's own, 0..1, both running with their axis.
 * 0 is the whole tile.
 */
const WALL_SHAPES: Record<number, (tx: number, tz: number) => boolean> = {
  0: () => true,
  1: (_tx, tz) => tz < 0.5,
  2: (tx) => tx < 0.5,
  3: (_tx, tz) => tz > 0.5,
  4: (tx) => tx > 0.5,
  5: (tx, tz) => tx > tz,
  6: (tx, tz) => tx + tz < 1,
  7: (tx, tz) => tx < tz,
  8: (tx, tz) => tx + tz > 1
}

/** One half of a tile as a plane, in the tile's own (tx, tz) coordinates. */
interface Half {
  origin: number
  alongX: number
  alongZ: number
}

/** A tile's four corners, game space (`TerrainQuery.tileCorners`). */
export interface TileCorners {
  low: { x: number; y: number; z: number }
  alongX: { x: number; y: number; z: number }
  alongZ: { x: number; y: number; z: number }
  far: { x: number; y: number; z: number }
}

/** A point inside a tile, with both halves of that tile. */
interface Patch {
  tx: number
  tz: number
  /** The half with `tx > tz`: low, alongX, far. */
  xSide: Half
  /** The half with `tx < tz`: low, alongZ, far. */
  zSide: Half
}

/** The half of a tile a point is on: the exe's sampler takes the `alongZ`
 * half only strictly off the diagonal, `tx < tz` (0x4A51B1, `jge` to the
 * other plane); on it the two planes agree. */
const halfOf = (patch: Patch): Half => (patch.tx < patch.tz ? patch.zSide : patch.xSide)

export class TerrainQuery {
  private readonly minX: number
  private readonly minZ: number
  /** Blocks indexed [row][col] on the world grid. */
  private readonly grid: TerrainBlock[][]
  /** The fitted water level in elevation units, null on a dry map. */
  readonly waterElevation: number | null
  /**
   * The map's HIGHEST ground, in game space — so the most negative `height`
   * anywhere on it, y being down.
   *
   * The exe keeps the same thing at `[landscape+0x30]`, filled at heightmap
   * load with `max(h*2)` over every vertex (0x4A5789) in its own doubled
   * units — which `fromExeY` halves back to exactly this. The MAP VIEW camera
   * flies at it (lib/game/mapView.ts).
   */
  readonly peak: number
  /** Per-cell region water levels (elevation units), null where dry. */
  private readonly waterLevels: (number | null)[][]
  /** Every mine tile, worked out on the first ask (`mineTiles`). */
  private mines: { x: number; z: number; col: number; row: number }[] | null = null

  constructor(
    private readonly blocks: TerrainBlock[],
    /** The per-texel water verdict (lib/game/watermask); without it the
     * tile's water flag alone decides, art unseen. */
    private readonly waterMask: WaterMask | null = null
  ) {
    this.minX = Math.min(...blocks.map((b) => b.x))
    this.minZ = Math.min(...blocks.map((b) => b.z))
    this.waterElevation = fitWaterElevation(blocks)
    let highest = 0
    for (const block of blocks) {
      for (const height of block.heights) if (height > highest) highest = height
    }
    this.peak = -highest * HEIGHT_SCALE
    this.waterLevels = waterLevelGrid(blocks)
    this.grid = []
    for (const block of blocks) {
      const col = Math.round((block.x - this.minX) / BLOCK_SPAN)
      const row = Math.round((block.z - this.minZ) / BLOCK_SPAN)
      ;(this.grid[row] ??= [])[col] = block
    }
  }

  /**
   * Ground level at world (x, z) in GAME coordinates (Y down). PMG stores
   * elevation up-positive (verified: water sits at the small values), hence
   * the negation.
   */
  height(x: number, z: number): number {
    return -this.elevation(x, z)
  }

  /**
   * The VISIBLE ground at (x, z), game Y-down: `height` with everything
   * below the LOCAL water region's level raised to it, exactly as the exe
   * flattens its render grid at load — each region (CAMP's raised channel
   * against its pond) carrying its own fitted level. Collision walks
   * `height`; what the eye and a floating pig meet is this.
   */
  surface(x: number, z: number): number {
    const ground = this.height(x, z)
    const row = Math.floor((z - this.minZ) / TILE_STEP)
    const col = Math.floor((x - this.minX) / TILE_STEP)
    const level = this.waterLevels[row]?.[col] ?? null
    return level === null ? ground : Math.min(ground, -level)
  }

  /**
   * Where (x, z) falls inside its tile, with both halves of that tile as
   * planes. Slopes are per unit of `tx` (running +x) and `tz` (running +z);
   * `origin` is the elevation those slopes start from.
   *
   * The original's sampler (`Map::SampleHeight`, 0x4A5140,
   * `terrain/height.md`) splits every tile along the diagonal from its low
   * corner to its far one, (x0, z0)–(x0 + 512, z0 + 512): it counts its rows
   * down z, so its `(col+1,row)-(col,row+1)` is that diagonal in the world.
   * The ground mesh is cut along the same one (0x1000A910,
   * `terrain/notes.md`), so the surface a pig walks on is exactly the one it
   * is standing on visually. A bilinear patch is NOT that shape and pops
   * along the edge.
   */
  private patch(x: number, z: number): Patch | null {
    const col = Math.floor((x - this.minX) / BLOCK_SPAN)
    const row = Math.floor((z - this.minZ) / BLOCK_SPAN)
    const block = this.grid[row]?.[col]
    if (!block) return null
    // Fractional vertex coordinates inside the block (rows advance +z).
    const fx = (x - block.x) / TILE_STEP
    const fz = (z - block.z) / TILE_STEP
    // Clamped BOTH ways: a coordinate a hair the wrong side of a block
    // boundary rounds into the neighbouring block and leaves fx/fz just
    // outside [0, 4) — unclamped that indexes off the height grid and the
    // ground comes back NaN.
    const cx = clampIndex(Math.floor(fx), VERTS_PER_SIDE - 2)
    const cz = clampIndex(Math.floor(fz), VERTS_PER_SIDE - 2)
    const h = (r: number, c: number): number =>
      block.heights[r * VERTS_PER_SIDE + c] * HEIGHT_SCALE
    // Both halves start at the low corner and end at the far one; the third
    // corner is the one along x or the one along z.
    const low = h(cz, cx)
    const far = h(cz + 1, cx + 1)
    const xCorner = h(cz, cx + 1)
    const zCorner = h(cz + 1, cx)
    return {
      tx: fx - cx,
      tz: fz - cz,
      xSide: { origin: low, alongX: xCorner - low, alongZ: far - xCorner },
      zSide: { origin: low, alongX: far - zCorner, alongZ: zCorner - low }
    }
  }

  private elevation(x: number, z: number): number {
    const patch = this.patch(x, z)
    if (!patch) return 0
    const { tx, tz } = patch
    const half = halfOf(patch)
    return half.origin + half.alongX * tx + half.alongZ * tz
  }

  /**
   * The unit normal of the triangle under (x, z), in GAME space (Y down, so
   * an upward-facing surface has a NEGATIVE y). Flat ground gives
   * (0, -1, 0).
   *
   * The half a pig is standing on is a plane, so this is exact rather than a
   * sampled gradient — which matters, because the collision response
   * reflects velocity about it and a normal that jitters between samples
   * makes a pig jitter with it.
   */
  normal(x: number, z: number): { x: number; y: number; z: number } {
    const patch = this.patch(x, z)
    if (!patch) return { x: 0, y: -1, z: 0 }
    const half = halfOf(patch)
    // elevation = origin + alongX·tx + alongZ·tz, with tx running +x and tz
    // running +z — `patch` measures both fractions the way the vertex grid
    // grows. Game height is -elevation, so both derivatives flip sign, and
    // the normal is (dy/dx, -1, dy/dz) normalized: it is orthogonal to both
    // tangents and (0, -1, 0) on the flat.
    //
    // The z sign once trusted a comment that claimed tz ran -z; every
    // north-facing slope then bounced as if it faced south, and `downhill`
    // pointed UP the face — caught by the eject spec, which knows the exe
    // throws a wedged pig down the slope, not into it.
    const dydx = -half.alongX / TILE_STEP
    const dydz = -half.alongZ / TILE_STEP
    const length = Math.hypot(dydx, dydz, 1)
    return { x: dydx / length, y: -1 / length, z: dydz / length }
  }

  /**
   * The four corners of the tile (x, z) falls in, in GAME space (Y down):
   * `low` at its least x and z, `alongX` and `alongZ` one tile along each,
   * `far` across. `patch` cuts it along `low`–`far` into the halves
   * `low alongX far` and `low alongZ far` — the surface `height` gives.
   * Null off the map.
   */
  tileCorners(x: number, z: number): TileCorners | null {
    const col = Math.floor((x - this.minX) / BLOCK_SPAN)
    const row = Math.floor((z - this.minZ) / BLOCK_SPAN)
    const block = this.grid[row]?.[col]
    if (!block) return null
    const cx = clampIndex(Math.floor((x - block.x) / TILE_STEP), VERTS_PER_SIDE - 2)
    const cz = clampIndex(Math.floor((z - block.z) / TILE_STEP), VERTS_PER_SIDE - 2)
    const at = (c: number, r: number): { x: number; y: number; z: number } => ({
      x: block.x + c * TILE_STEP,
      y: -block.heights[r * VERTS_PER_SIDE + c] * HEIGHT_SCALE,
      z: block.z + r * TILE_STEP
    })
    return { low: at(cx, cz), alongX: at(cx + 1, cz), alongZ: at(cx, cz + 1), far: at(cx + 1, cz + 1) }
  }

  private tileAt(x: number, z: number): TerrainTile | null {
    const col = Math.floor((x - this.minX) / BLOCK_SPAN)
    const row = Math.floor((z - this.minZ) / BLOCK_SPAN)
    const block = this.grid[row]?.[col]
    if (!block) return null
    const tx = clampIndex(Math.floor((x - block.x) / TILE_STEP), TILES_PER_SIDE - 1)
    const tz = clampIndex(Math.floor((z - block.z) / TILE_STEP), TILES_PER_SIDE - 1)
    return block.tiles[tz * TILES_PER_SIDE + tx] ?? null
  }

  /**
   * The height the PMG STORES at the vertex nearest (x, z): its own signed
   * word, up-positive, neither doubled nor scaled — what the exe's map cell
   * holds at `+0` (`terrain/height.md`). The map's far edges are vertices of
   * the last block, so the block is clamped onto the map. 0 off the map.
   */
  storedHeight(x: number, z: number): number {
    const col = clampIndex(Math.floor((x - this.minX) / BLOCK_SPAN), BLOCKS_PER_SIDE - 1)
    const row = clampIndex(Math.floor((z - this.minZ) / BLOCK_SPAN), BLOCKS_PER_SIDE - 1)
    const line = this.grid[row]
    if (line === undefined || line[col] === undefined) return 0
    const block = line[col]
    const c = clampIndex(Math.round((x - block.x) / TILE_STEP), VERTS_PER_SIDE - 1)
    const r = clampIndex(Math.round((z - block.z) / TILE_STEP), VERTS_PER_SIDE - 1)
    return block.heights[r * VERTS_PER_SIDE + c]
  }

  /**
   * May a pig BE at (x, z)? The void says no, and a wall tile says no for
   * the PART of itself its shape byte marks solid — the original blocks
   * half-tiles and diagonals, not whole tiles. Water is fine: pigs swim
   * (the caller decides what that means for speed and depth).
   */
  walkable(x: number, z: number): boolean {
    const tile = this.tileAt(x, z)
    if (tile === null) return false
    if ((tile.type & TILE_WALL) === 0) return true
    const shape = WALL_SHAPES[tile.slip & 0x0f]
    if (!shape) return true
    const patch = this.patch(x, z)
    return patch === null ? false : !shape(patch.tx, patch.tz)
  }

  /**
   * Which tile a point is on, in the map's own grid, with the two bytes that
   * decide how its texture is laid down. For reporting a tile that looks
   * wrong precisely enough to act on — "col 37 row 12, byte 2" says which
   * turn is at fault where "that one over there" does not.
   */
  tileAddress(
    x: number,
    z: number
  ): { col: number; row: number; texture: number; rotateFlip: number; type: number } | null {
    const tile = this.tileAt(x, z)
    if (!tile) return null
    return {
      col: Math.floor((x - this.minX) / TILE_STEP),
      row: Math.floor((z - this.minZ) / TILE_STEP),
      texture: tile.texture,
      rotateFlip: tile.rotateFlip,
      type: tile.type
    }
  }

  /**
   * The tile's terrain type — its LOW 5 BITS, as the exe reads it:
   * `UpdateGroundState` masks with `and edx,1Fh` (0x46fde4) and the material
   * lookup with `and ecx,1fh` (0x4155dc) before comparing or indexing.
   * The bits above are flags (0x20 water, 0x40 mine, 0x80 wall), and
   * comparing the whole byte never matches a swamp tile: nearly every one
   * on the shipped maps is 0x2b, not 0x0b.
   * -1 off the map.
   */
  tileType(x: number, z: number): number {
    const tile = this.tileAt(x, z)
    return tile === null ? -1 : tile.type & 0x1f
  }

  /**
   * Is a MINE buried here? Bit 6 of the type byte, and it is the whole of what
   * a minefield is — there is no object to see (lib/game/mines.ts).
   *
   * Whether one is still there is not this class's business: the exe CLEARS the
   * bit when the mine goes off (`Map::SetMine` 0x4a6f00) and the map data a
   * query reads is what the file said. `Mines` keeps the difference.
   */
  hasMine(x: number, z: number): boolean {
    const tile = this.tileAt(x, z)
    return tile !== null && (tile.type & TILE_MINE) !== 0
  }

  /**
   * Every mine-flagged tile on the map, as its own centre — walked ONCE and
   * kept, because a minefield is a hundred tiles on CAMP and a thousand on BUTE
   * and whoever is drawing them asks every frame (lib/game/mines.ts).
   */
  mineTiles(): readonly { x: number; z: number; col: number; row: number }[] {
    if (this.mines === null) {
      const found: { x: number; z: number; col: number; row: number }[] = []
      for (const block of this.blocks) {
        block.tiles.forEach((tile, i) => {
          if ((tile.type & TILE_MINE) === 0) return
          const x = block.x + (i % TILES_PER_SIDE) * TILE_STEP + TILE_STEP / 2
          const z = block.z + Math.floor(i / TILES_PER_SIDE) * TILE_STEP + TILE_STEP / 2
          found.push({
            x,
            z,
            col: Math.floor((x - this.minX) / TILE_STEP),
            row: Math.floor((z - this.minZ) / TILE_STEP)
          })
        })
      }
      this.mines = found
    }
    return this.mines
  }

  /**
   * The middle of the tile a point is on, and which tile that is.
   *
   * A mine goes off at the TILE's centre rather than under the foot that found
   * it: the exe builds the position out of the tile indices alone
   * (`col << 9 − 0x3f00`, 0x46c022), which is the centre of a 512 tile. Null off
   * the map.
   */
  tileCentre(x: number, z: number): { x: number; z: number; col: number; row: number } | null {
    if (this.tileAt(x, z) === null) return null
    const col = Math.floor((x - this.minX) / TILE_STEP)
    const row = Math.floor((z - this.minZ) / TILE_STEP)
    return {
      x: this.minX + col * TILE_STEP + TILE_STEP / 2,
      z: this.minZ + row * TILE_STEP + TILE_STEP / 2,
      col,
      row
    }
  }

  /**
   * Is (x, z) water — swimming, not walking?
   *
   * Three questions, the ones `Pig::Walk` asks before its swim slot
   * (0x46ad87..0x46ade6, water/mask.md): the masked type is one of
   * `WATER_TYPES`, 4 or 11; the tile carries the water bit; and the ART
   * says wet. The last two are `IsInWater` (0x4a6fa0), which asks no type:
   * the bit is only a PREFILTER, and `afIsPointWatery` (_d3d.dll
   * 0x10010210) answers from the texels under the point. That is how a pig
   * stands on the painted dry half of a shore or a swamp and swims one step
   * on. With a mask attached (lib/game/watermask) this does the same;
   * without one the bit decides alone.
   */
  isWater(x: number, z: number): boolean {
    const tile = this.tileAt(x, z)
    if (tile === null || (tile.type & TILE_WATER) === 0) return false
    if (!WATER_TYPES.has(tile.type & 0x1f)) return false
    return this.waterMask === null ? true : this.waterMask.wet(x, z)
  }

  /**
   * The heading of steepest descent at (x, z), or null on flat ground. The
   * surface normal's horizontal part points that way (it is the direction
   * `slopePull` pulls), so it is reused here. The wall eject asks
   * `ejectBearing`, which takes the exe's own triangle and answers flat ground
   * too.
   */
  downhill(x: number, z: number): number | null {
    const { x: nx, z: nz } = this.normal(x, z)
    if (Math.hypot(nx, nz) < 1e-6) return null
    return Math.atan2(nx, nz)
  }

  /**
   * The heading `EjectFromWall` (0x46fbd0) throws a wedged pig along, and
   * turns a mad one to (`movement/walls.md` § The hop out).
   *
   * The bearing is the `fpatan` of the normal 0x40c090 returns at the pig's
   * truncated (x, z) (0x46FC3C..0x46FC5A): DOWNHILL, on the triangle 0x40c090
   * picks — the one through (x0, z0 + 512) when `z & 511 >= x & 511`, the
   * diagonal included, where the height sampler takes the other
   * (0x40C25B..0x40C26A, `movement/ground-normal.md`).
   *
   * On a FLAT triangle both level components are zero and their signs decide:
   * bearing 0 (+x) in the triangle through (x0 + 512, z0), 2048 (−x) in the
   * one through (x0, z0 + 512) — by where the pig stands, never by the way it
   * faced (`movement/walls.md` § The hop out, `movement/eject-flat.py`).
   */
  ejectBearing(x: number, z: number): number {
    const throughZ = (Math.trunc(z) & 0x1ff) >= (Math.trunc(x) & 0x1ff)
    const patch = this.patch(x, z)
    if (patch !== null) {
      const half = throughZ ? patch.zSide : patch.xSide
      // Game height is −elevation, so the normal's level part is
      // (−alongX, −alongZ) scaled: downhill.
      if (half.alongX !== 0 || half.alongZ !== 0) return Math.atan2(-half.alongX, -half.alongZ)
    }
    return headingOfYaw(throughZ ? FLAT_EJECT_YAW_Z : FLAT_EJECT_YAW_X)
  }
}

/**
 * The eject's bearing on a flat triangle, in 4096ths: the normal 0x40c090
 * leaves is (+0, 1, −0) in the triangle through (x0 + 512, z0) and (−0, 1, +0)
 * in the one through (x0, z0 + 512), which `fpatan(−n.z, n.x)`, truncated,
 * negated and masked (0x46FC3C..0x46FC5A), makes 0 and 2048
 * (`movement/walls.md` § The hop out, `movement/eject-flat.py`).
 */
const FLAT_EJECT_YAW_X = 0
const FLAT_EJECT_YAW_Z = 2048
