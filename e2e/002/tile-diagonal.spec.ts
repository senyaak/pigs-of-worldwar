// PHASE 002 (domain) — the ground's height INSIDE a tile on the shipped maps
// (#491). At a vertex both of a tile's diagonals give the stored height, so a
// check at the vertices alone cannot tell which one the ground is cut along;
// off the diagonal the two disagree by up to half a tile's fold.
//
// `[exe]` `Map::SampleHeight` (0x4A5140, terrain/height.md), ported whole in
// lib/game/mapCells.ts `sampleHeight` with the exe's own integer sums: the
// tile is cut along (x0, z0)–(x0 + 512, z0 + 512). The remake's height is the
// same planes in real numbers over the file's own heights, so the two agree to
// the exe's rounding: two `sar 9`s, each a floor of less than one stored unit,
// the sum doubled — under 4 — and the load's halving toward zero
// (0x4A568B..0x4A5698), which leaves an odd height 1 nearer to 0.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { test, expect } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePmg } from '../../src/lib/formats/pmg'
import { cellsOf, sampleHeight } from '../../src/lib/game/mapCells'
import { TerrainQuery } from '../../src/lib/game/terrain'

/** Under the exe's rounding: two floors of under one stored unit, doubled
 * (0x4A51E9, 0x4A51EC, 0x4A51F3), and the unit an odd height loses as it loads
 * (0x4A568B..0x4A5698). */
const ROUNDING = 4 + 1

/** Points inside a tile, off its diagonal on both sides and on it, from its
 * low corner. */
const INSIDE = [
  [128, 384],
  [384, 128],
  [200, 300],
  [300, 200],
  [256, 256],
  [100, 101],
  [411, 37]
]

test('R1 (#491) on every shipped map the height inside a tile is 0x4A5140\'s', () => {
  const maps = readdirSync(path.join(GAME_DIR, 'Maps')).filter((name) => name.toUpperCase().endsWith('.PMG'))
  // [measured] the installation's Maps folder: 61 maps.
  expect(maps.length).toBe(61)
  let points = 0
  let folded = 0
  let wrong = 0
  const off: string[] = []
  for (const name of maps) {
    const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', name))))
    const cells = cellsOf(query)
    // Inside the sampler's clamp, ±0x3DFF (0x4A5147..0x4A517C): tiles 1..62.
    for (let tx = 1; tx < 63; tx++) {
      for (let tz = 1; tz < 63; tz++) {
        const x0 = (tx - 32) * 512
        const z0 = (tz - 32) * 512
        const fold =
          query.storedHeight(x0, z0) +
          query.storedHeight(x0 + 512, z0 + 512) -
          query.storedHeight(x0 + 512, z0) -
          query.storedHeight(x0, z0 + 512)
        if (fold !== 0) folded++
        for (const [dx, dz] of INSIDE) {
          const x = x0 + dx
          const z = z0 + dz
          points++
          const exe = sampleHeight(cells, x, z)
          const ours = -query.height(x, z)
          if (Math.abs(ours - exe) < ROUNDING) continue
          wrong++
          if (off.length < 10) off.push(`${name} (${x}, ${z}): ${ours} against ${exe}`)
        }
      }
    }
  }
  // The check means something only where a tile's corners are not coplanar.
  expect(folded, 'folded tiles on the shipped maps').toBeGreaterThan(1000)
  expect(wrong, `of ${points} points inside tiles, off by the sampler's rounding or more: ${off.join('; ')}`).toBe(0)
})
