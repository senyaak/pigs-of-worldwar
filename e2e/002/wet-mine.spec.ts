// PHASE 002 — A MINE UNDER WATER: a pig that wades onto one hears it and nothing
// more. Where the tile's middle is wet the water puts the mine out and it sinks
// (`weapons/wet-mine-tiles.md`, 0x437CCE; lib/game/trippedMine.ts).
//
// Every mined water tile the shipped maps have, asked of the maps' own art, and
// then one of them in the app.

import type { Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { hud, warp } from '../controller'
import { advance, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { NO_SHELLS } from '../../unit/mineWorld'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import type { BattleEvent } from '../../src/lib/game/events'
import { createMines } from '../../src/lib/game/mines'
import { NO_POSE } from '../../src/lib/game/pose'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { TrippedBy } from '../../src/lib/game/trippedMine'
import { buildWaterMask } from '../../src/lib/game/watermask'

const MAPS = path.join(GAME_DIR, 'Maps')

/** exe: weapons/wet-mine-tiles.md — the tiles wet at the middle, (column, row)
 * in the PMG's own order, whose rows run against ours (`rowOf`). */
const ISLAND =
  '48,26 19,15 23,18 13,19 13,20 13,22 19,22 18,24 31,36 32,36 31,37 32,37 20,42 23,42 24,42 23,43 24,43 ' +
  '43,43 21,44 33,44 34,44 35,44 48,45 19,48 32,51 33,51 34,51 39,51'
const RIDGE = '35,21 35,22 31,24 28,25 24,26 23,27 28,27 34,46 38,46'

/** A row of the engine's grid as the PMG numbers it, of its 64. */
const rowOf = (row: number): number => 63 - row

const queryOf = (map: string): TerrainQuery => {
  const blocks = parsePmg(readFileSync(path.join(MAPS, `${map}.PMG`)))
  const textures = parsePtg(readFileSync(path.join(MAPS, `${map}.PTG`)))
  return new TerrainQuery(blocks, buildWaterMask(blocks, textures))
}

/** Set every mine of a map off with a foot, nobody watching, and sort them by
 * how each ended. */
const treadAll = (query: TerrainQuery): { sunk: string[]; burst: string[] } => {
  const heard: BattleEvent[] = []
  const mines = createMines(
    { ...NO_SHELLS, pigs: () => [], targets: [], present: () => true, training: false, query, random: () => 0, pose: NO_POSE },
    (event) => heard.push(event)
  )
  const ended: { sunk: string[]; burst: string[] } = { sunk: [], burst: [] }
  for (const tile of query.mineTiles()) {
    heard.length = 0
    expect(mines.tread(tile.x, tile.z, TrippedBy.Pig)).toBe(true)
    mines.update(2)
    expect(mines.live()).toBe(0)
    const burst = heard.some((one) => one.kind === 'blasted')
    expect(heard.some((one) => one.kind === 'doused')).toBe(!burst)
    ended[burst ? 'burst' : 'sunk'].push(`${tile.col},${rowOf(tile.row)}`)
  }
  return ended
}

test('of every shipped mine, the 37 whose tile is wet at the middle sink, and the rest go off', () => {
  const sunk = new Map<string, string[]>()
  for (const file of readdirSync(MAPS).filter((name) => /\.pmg$/i.test(name))) {
    const map = file.slice(0, -4)
    // A generated level's stand-in is never read (0x4A5030).
    if (/^GEN/i.test(map)) continue
    const ended = treadAll(queryOf(map)).sunk
    if (ended.length > 0) sunk.set(map.toUpperCase(), ended.sort())
  }
  // exe: weapons/wet-mine-tiles.md § The measurement, 37 of the 190 mined water
  // tiles: 28 on ISLAND and 9 on RIDGE.
  expect(Object.fromEntries(sunk)).toEqual({ ISLAND: ISLAND.split(' ').sort(), RIDGE: RIDGE.split(' ').sort() })
})

const counting = (page: Page): Promise<{ x: number; y: number; z: number; sinking: boolean }[]> =>
  page.evaluate(() => {
    if (!window.pow?.debug) throw new Error('pow.debug is missing — is a battle up?')
    return window.pow.debug.mines()
  })

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    if (!window.pow?.debug) throw new Error('pow.debug is missing — is a battle up?')
    return window.pow.debug.sounds()
  })

test('RIDGE: a pig standing in the water on a mine hears it click and hiss, and no more', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'RIDGE')
  await holdClock(page)
  const mine = queryOf('RIDGE')
    .mineTiles()
    .find((one) => one.col === 35 && rowOf(one.row) === 21)
  if (mine === undefined) throw new Error('RIDGE has no mine at 35,21')
  const quiet = (await sounds(page)).length
  const before = (await hud(page)).health
  await warp(page, mine.x, mine.z, 0)
  const frame = FRAME_SECONDS * 1000
  await advance(page, 3 * frame)
  const [lying] = await counting(page)
  expect(lying, 'the mine was set off, and the water has it').toMatchObject({ x: mine.x, z: mine.z, sinking: true })
  await advance(page, 10 * frame)
  const [lower] = await counting(page)
  // Y-down: lower is the greater.
  expect(lower.y).toBeGreaterThan(lying.y)
  await advance(page, 20 * frame)
  expect(await counting(page), 'and it is gone').toEqual([])
  const heard = (await sounds(page)).slice(quiet)
  // exe: 0x46C072 — the tread's click, and 0x437CEE — the douse's hiss.
  expect(heard).toContain('L_MINETR')
  expect(heard).toContain('FT_WATER')
  // exe: 0x4328C1 — no blast, so nothing of the mine's 12.
  expect(heard).not.toContain('E_1')
  // Twenty points is what one takes that goes off (`MINE_DAMAGE`); the water
  // itself has its own to take, a point at a time.
  expect(before - (await hud(page)).health).toBeLessThan(20)
})
