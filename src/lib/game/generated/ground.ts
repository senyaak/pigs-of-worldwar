// A generated level's ground, made the way the exe's level generator makes it.
//
// `[exe]` `terrain/gen-ground.md` § The steps: for a map whose name starts
// `GEN`, `Map::Load` parses the set's `.GEN` (0x453FD0), runs initMap
// 0x454180 → 0x453890 (0x4A533A) and writes the heights 0x4541A0 and the tiles
// 0x454350 into the PMG buffer (0x4A5343, 0x4A534F); the PMG file is never
// read. initMap's order, read whole to 0x45397D: the boxes, the stretch, the
// smoothing; initTex (the flood with its fitted shore, the high ground,
// blocking in, joining); the mines; the interior; the large sites. Every draw
// is the C runtime's `rand` from the level code's seed
// (§ The draws in order), so one code gives one ground.
//
// Pure: settings, parameters and a seed in, the ground out.

import { parsePmg } from '../../formats/pmg'
import type { TerrainBlock } from '../../formats/pmg'
import { buildBands } from './bands'
import { CrtRand } from './crtRand'
import { flood } from './flood'
import type { GenSettings } from './genFile'
import { buildHeights, ceilingOf } from './heights'
import { layInterior } from './interior'
import type { LevelParameters } from './levelCode'
import { drawMineFields } from './mineFields'
import type { MineField } from './mineFields'
import { mineGrid } from './mineTiles'
import { writePmg } from './pmgOut'
import { siteLarge } from './sites'
import type { Site } from './sites'
import { GenWork } from './work'

/** What the generator leaves: the map's ground, and what the objects' step builds on. */
export interface GeneratedGround {
  /** The PMG buffer as the exe leaves it (0x17000 bytes). */
  pmg: Uint8Array
  /** The same, as the map's blocks. */
  blocks: TerrainBlock[]
  /** The flood's level, or null when the `.GEN`'s `TOTAL` keeps it off. */
  level: number | null
  /** The work buffer at the end: the heights and the terrain codes. */
  work: GenWork
  /** The mine fields drawn. */
  mineFields: MineField[]
  /** The tiles they cover, `64·row + col` (`mineTiles.ts`); the tile pass leaves off the wet ones. */
  mines: Uint8Array
  /** The large sites found, in order. */
  sites: Site[]
  /** The stream as the tile pass leaves it, where the objects' names and yaws are drawn next (0x454150). */
  rand: CrtRand
}

/**
 * The ground of the generated level `parameters` names, drawn from `seed`.
 * `pigsOnField` is the pigs a side fields times the teams (0x450AB0 and
 * `[0x51C568]`, 0x452CC8..0x452CD5): the siting asks two fewer objects for each
 * over eight.
 */
export function generateGround(settings: GenSettings, parameters: LevelParameters, seed: number, pigsOnField: number): GeneratedGround {
  const rand = new CrtRand(seed)
  const work = new GenWork()
  // initMap's first 0x450E10 (0x4538A3); initTex runs it again before the flood (0x451E44).
  work.clearCodes()
  buildHeights(work, rand, parameters.height, parameters.hills)
  work.clearCodes()
  const level = flood(work, rand, settings, parameters.water, ceilingOf(parameters.height))
  buildBands(work, rand, settings.joins)
  const mineFields = drawMineFields(rand, parameters.mines)
  layInterior(work, rand, settings)
  const sites = siteLarge(work, rand, settings, parameters.large, pigsOnField)
  const mines = mineGrid(mineFields)
  const pmg = writePmg(work, rand, settings, mines)
  return { pmg, blocks: parsePmg(pmg), level, work, mineFields, mines, sites, rand }
}
