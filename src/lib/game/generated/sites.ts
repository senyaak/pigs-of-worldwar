// The large objects' sites and the ground levelled under each.
//
// `[exe]` `objects/hull-water-reach.md` § Where the generator puts a TANK and
// `terrain/gen-ground.md` § The large sites' ground: initMap's last step,
// 0x452CC0 (0x453972), sites `[0x520768]` large objects, two fewer for each pig
// over eight on the field (0x452CC8..0x452CEB), each by 0x452980 (read whole to
// 0x452B5E), which levels the ground of each site it finds with 0x452410(col,
// row, 3) (0x452B19..0x452B33). The sites come before the tile pass and draw
// from the same stream, so the textures follow from them; the objects put on
// the sites are named and turned after the tile pass (0x454150), the objects'
// own subject (#544).
//
// Pure: the work buffer and the stream in, sites and heights out.

import type { CrtRand } from './crtRand'
import type { GenSettings } from './genFile'
import { tileType } from './tileType'
import { Code } from './work'
import type { GenWork } from './work'

/** A large site's size (0x4529BC..0x4529D2, its one caller passing 1). */
const LARGE_SIZE = 2
/** The siting gives up after this many failed tries; a pass on the try after it is not kept (0x452ADE..0x452AFD). */
const SITE_TRIES = 200
/** The steepest a site may be between its corners (0x452ABE). */
const STEEPEST = 300
/** Water types a site keeps six tiles clear of (0x452824..0x45282C). */
const WET_TYPES = [4, 0xb]

/** One site 0x452980 found: the bytes it writes at `+0xD6E2 + 3k` (0x452B45..0x452B55). */
export interface Site {
  size: number
  col: number
  row: number
}

/**
 * 0x452860: whether an earlier site is within `2·(both sizes)` columns AND as
 * many rows (strictly, 0x452897..0x4528AF).
 */
function nearSite(sites: readonly Site[], col: number, row: number, size: number): boolean {
  return sites.some((s) => {
    const reach = 2 * (s.size + size)
    return Math.abs(col - s.col) < reach && Math.abs(row - s.row) < reach
  })
}

/**
 * 0x4527C0(col, row, n): whether a tile of columns and rows `±2n` round
 * (col, row), inside 0..65, is of a water type (read whole to 0x45285A).
 */
function nearWater(work: GenWork, settings: GenSettings, col: number, row: number, n: number): boolean {
  for (let c = col - 2 * n; c <= col + 2 * n; c++) {
    if (c < 0 || c > 65) continue
    for (let r = row - 2 * n; r <= row + 2 * n; r++) {
      if (r < 0 || r > 65) continue
      if (WET_TYPES.includes(tileType(settings, work.code(c, r)))) return true
    }
  }
  return false
}

/**
 * Whether vertex (col, row) differs by more than 300 from the vertex right of
 * it, below it or below-right (0x452A69..0x452AC3).
 */
function steep(work: GenWork, col: number, row: number): boolean {
  const h = work.height(col, row)
  const most = Math.max(
    Math.abs(h - work.height(col + 1, row)),
    Math.abs(h - work.height(col, row + 1)),
    Math.abs(h - work.height(col + 1, row + 1))
  )
  return most > STEEPEST
}

/**
 * The levelling, 0x452410(col, row, n) (read whole to 0x45263B): the
 * (2n+1)² vertices round (col, row) set to their signed mean
 * (0x452430..0x4524BB); the grid copied (0x4524BD..0x452511); then every vertex
 * within 2n of it, inside 1..63, smoothed once by 0x452320 — weight 10 on the
 * levelled square's rim, 20 on the outer rim, 1 between, the inside left —
 * unless one of the tiles (c, r), (c+1, r), (c, r+1), (c+1, r+1) is a flood
 * code 0xB..0x13 (0x45233B..0x45237B).
 */
export function levelSite(work: GenWork, col: number, row: number, n: number): void {
  let sum = 0
  for (let a = -n; a <= n; a++) {
    for (let b = -n; b <= n; b++) sum += work.height(col + a, row + b)
  }
  const mean = Math.trunc(sum / (2 * n + 1) ** 2)
  for (let a = -n; a <= n; a++) {
    for (let b = -n; b <= n; b++) work.setHeight(col + a, row + b, mean)
  }
  work.copyHeights()
  for (let a = -2 * n; a <= 2 * n; a++) {
    const c = col + a
    if (c < 1 || c > 63) continue
    for (let b = -2 * n; b <= 2 * n; b++) {
      const r = row + b
      if (r < 1 || r > 63) continue
      const inSquare = Math.abs(a) <= n && Math.abs(b) <= n
      let weight: number
      if (inSquare) {
        if (Math.abs(a) !== n && Math.abs(b) !== n) continue
        weight = 10
      } else {
        weight = Math.abs(a) === 2 * n || Math.abs(b) === 2 * n ? 20 : 1
      }
      work.setHeight(c, r, blended(work, c, r, weight))
    }
  }
}

/** 0x452320(c, r, w) (read whole to 0x452407). */
function blended(work: GenWork, c: number, r: number, weight: number): number {
  for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const code = work.code(c + dc, r + dr)
    if (code >= Code.Flood && code <= 0x13) return work.height(c, r)
  }
  let sum = weight * work.copied(c, r)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) if (dc !== 0 || dr !== 0) sum += work.copied(c + dc, r + dr)
  }
  return Math.floor(sum / (weight + 8))
}

/**
 * 0x452980(k, 1): tries at column and row `rand % 32 + 16` (0x4529E2..0x452A1A),
 * refusing one near an earlier site, near water, steep, or of code 0xB on a
 * `.GEN` holding `snow`; a site found is levelled and answered.
 */
function findSite(work: GenWork, rand: CrtRand, settings: GenSettings, sites: readonly Site[]): Site | null {
  const forbidden = settings.snow ? Code.Flood : -1
  for (let failed = 0; ; failed++) {
    const col = rand.below(32) + 16
    const row = rand.below(32) + 16
    const passes =
      !nearSite(sites, col, row, LARGE_SIZE) &&
      !nearWater(work, settings, col, row, LARGE_SIZE + 1) &&
      !steep(work, col, row) &&
      work.code(col, row) !== forbidden
    if (passes) {
      if (failed >= SITE_TRIES) return null
      levelSite(work, col, row, 3)
      return { size: LARGE_SIZE, col, row }
    }
    if (failed >= SITE_TRIES) return null
  }
}

/**
 * 0x452CC0: `large` objects asked, less 2 for each pig over eight on the field
 * (the pigs a side, 0x450AB0, times the teams), not under 0; one site sought
 * for each.
 */
export function siteLarge(work: GenWork, rand: CrtRand, settings: GenSettings, large: number, pigsOnField: number): Site[] {
  let asked = large
  if (pigsOnField > 8) asked = Math.max(0, asked + 2 * (8 - pigsOnField))
  const sites: Site[] = []
  for (let k = 0; k < asked; k++) {
    const site = findSite(work, rand, settings, sites)
    if (site !== null) sites.push(site)
  }
  return sites
}
