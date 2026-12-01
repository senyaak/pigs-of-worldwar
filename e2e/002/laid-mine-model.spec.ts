// PHASE 002 — a LAID mine lies as WE_APMIN, out of the MAP's archive, on the
// canvas, until the turn's end plants it; then nothing of it is drawn.
//
// exe: weapons/laid-mine-draw.md — skills 35 and 36 spawn a projectile whose id
// is kind + 0x184 (0x431F8A), ids 426 and 427, which the object name table
// 0x4D9680 points at `WE_APMIN`; the model builder 0x45E3A0 finds it in the
// MAP's own table (0x45E3D3 → 0x4A6D00), and the draw 0x45E110 puts it on the
// sort list (0x45E246) with no gate on side, class or pig on turn. Once the
// turn's end plants it, the object is deleted on the world's next step
// (0x4A8985..0x4A899F).
//
// Read off the DRAWN node, and then on the canvas (docs/testing.md: a debug
// read is not a paint check): the same frozen frame drawn with the mine's mesh
// and without it, from close by, must differ where the mesh projects.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, holding, skipTurn, warp } from '../controller'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { DUMMY_MODEL, targetsOf } from '../../src/lib/game/targets'
import { SPAWNED_MODELS, projectileModel } from '../../src/lib/game/ammo'
import { PLANT_CLEAR } from '../../src/lib/game/mines'

const MINE = 35

const CAMP_MAD = path.join(GAME_DIR, 'Maps', 'CAMP.MAD')

interface Extent {
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
}

/** The extent of one model of an archive as the repo's own reader builds it. */
const extentIn = (file: string, model: string): Extent => {
  const data = readFileSync(file)
  const { entries } = parseArchive(data)
  const part = (ext: string): Uint8Array => {
    const entry = entries.find((e) => e.name.toUpperCase() === `${model}.${ext}`)
    if (!entry) throw new Error(`${model}.${ext} is not in ${file}`)
    return data.subarray(entry.offset, entry.offset + entry.size)
  }
  const { positions } = parseModel(part('VTX'), part('NO2'), part('FAC'))
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (let i = 0; i < positions.length; i += 3) {
    min.x = Math.min(min.x, positions[i])
    min.y = Math.min(min.y, positions[i + 1])
    min.z = Math.min(min.z, positions[i + 2])
    max.x = Math.max(max.x, positions[i])
    max.y = Math.max(max.y, positions[i + 1])
    max.z = Math.max(max.z, positions[i + 2])
  }
  return { min, max }
}

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const QUERY = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
/** CAMP's first dummy: open ground 900 short of it is where the grenade's
 * paint check throws from too (e2e/002/grenade-model.spec.ts). */
const FIRST = targetsOf(CAMP.filter((object) => object.name.toUpperCase() === DUMMY_MODEL))[0]
const LAY_AT = { x: FIRST.x, z: FIRST.z - 900 }
/** Where the layer walks to before the turn ends: behind it, well past the 512
 * the plant pass refuses within (lib/game/mines.ts, `PLANT_CLEAR`). */
const CLEAR_AT = { x: FIRST.x, z: FIRST.z - 900 - 3 * PLANT_CLEAR }

interface DrawnMine {
  name: string
  x: number
  y: number
  z: number
  box: Extent
}

const laidMines = (page: Page): Promise<DrawnMine[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.laidMines()
  })

const mineModels = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.mineModels()
  })

/** Mines counting down — a refused one would be here (lib/game/mines.ts). */
const counting = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.mines().length
  })

/** Clip 77 of `Chars/mcap.mad`, the archive's own "Lay Mine" (lib/game/grenade.ts). */
const LAY_CLIP = 77

/** What the acting pig is WEARING, out of the engine's own sampler. */
const wearing = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.pose().clip
  })

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

/** The frozen frame from above and beyond the mine, looking back at it over
 * its own shoulder, drawn with its mesh and without, at a grid of pixels
 * around where its centre projects. */
const withAndWithout = (page: Page, mine: DrawnMine): Promise<{ spots: number; changed: number }> =>
  page.evaluate((mine) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    const pig = debug.currentPig()
    // World space: the battle's root is a half turn about x, so a game z is a
    // world −z (docs/facts/space-and-scale.md).
    const away = { x: mine.x - pig.x, z: mine.z + pig.z }
    const length = Math.hypot(away.x, away.z) || 1
    const at = { x: mine.x, y: mine.y, z: mine.z }
    const eye = { x: at.x + (away.x / length) * 150, y: at.y + 150, z: at.z + (away.z / length) * 150 }
    const { view, projection, width, height } = debug.lensFrom(eye, at)
    const through = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
    const clip = through(projection, through(view, [at.x, at.y, at.z, 1]))
    const cx = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
    const cy = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
    const spots: [number, number][] = []
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) spots.push([cx + dx * 2, cy + dy * 2])
    debug.paintLaid(true)
    const lit = debug.pixelsFrom(eye, at, spots)
    debug.paintLaid(false)
    const bare = debug.pixelsFrom(eye, at, spots)
    debug.paintLaid(true)
    let changed = 0
    for (let i = 0; i < spots.length; i++) {
      const gap =
        Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
      if (gap > 30) changed++
    }
    return { spots: spots.length, changed }
  }, mine)

test('the laid mine’s model is in every map’s own archive', () => {
  // exe: weapons/laid-mine-draw.md, 0x431F8A and 0x4D9680 — ids 426 and 427
  // (skills 35 and 36) are `WE_APMIN`.
  expect(projectileModel(MINE)).toBe('WE_APMIN')
  expect(projectileModel(36)).toBe('WE_APMIN')
  // measured (weapons/laid-mine-draw.md, its script): all 61 `Maps/*.MAD`
  // carry it, so no shipped map lays a mine with nothing to draw.
  const maps = readdirSync(path.join(GAME_DIR, 'Maps')).filter((name) => /\.mad$/i.test(name))
  expect(maps).toHaveLength(61)
  const without = maps.filter(
    (name) =>
      !parseArchive(readFileSync(path.join(GAME_DIR, 'Maps', name))).entries.some(
        (entry) => entry.name.toUpperCase() === 'WE_APMIN.VTX'
      )
  )
  expect(without).toEqual([])
  expect(SPAWNED_MODELS, 'the map loader has to be told').toContain('WE_APMIN')
})

test('a laid mine lies as WE_APMIN on the canvas, and is gone once it plants', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // Both places are dry open ground, or the plant pass would refuse it in the
  // water and the layer could not stand clear.
  for (const at of [LAY_AT, CLEAR_AT]) {
    expect(QUERY.walkable(at.x, at.z), `${at.x}, ${at.z} is walkable`).toBe(true)
    expect(QUERY.isWater(at.x, at.z), `${at.x}, ${at.z} is dry`).toBe(false)
  }
  await openBattle(page)
  await beginTurn(page)
  await warp(page, LAY_AT.x, LAY_AT.z, 0)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), MINE)
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(MINE)
  await page.waitForTimeout(800) // the getting-it-out clip, as e2e/002/mines.spec.ts gives TNT

  // One press: no gauge, the lay clip's key-frame puts it down.
  await page.evaluate(() => {
    const c = (
      window as unknown as { pow: { controller: { press(a: string): void; release(a: string): void } } }
    ).pow.controller
    c.press('fire')
    c.release('fire')
  })
  await expect
    .poll(async () => (await laidMines(page)).length, { timeout: 10_000, message: 'the mine to go down' })
    .toBe(1)

  await pause(page, true)
  let drawn: DrawnMine[]
  let seen: { spots: number; changed: number }
  try {
    drawn = await laidMines(page)
    seen = await withAndWithout(page, drawn[0])
  } finally {
    await pause(page, false)
  }
  // The NODE's own name — what was handed to the scene.
  expect(drawn[0].name).toBe('WE_APMIN')
  // measured: the geometry on the scene is CAMP.MAD's copy (0x45E3D3 → 0x4A6D00).
  expect(drawn[0].box).toEqual(extentIn(CAMP_MAD, 'WE_APMIN'))
  expect(seen.changed, `pixels the mesh changes, of ${seen.spots}`).toBeGreaterThan(seen.spots / 2)

  // The layer walks clear and the turn ends: the mine plants rather than being
  // refused, and nothing of it is drawn any more (0x4A8985..0x4A899F). The lay
  // clip holds the pig until it is over (lib/game/attack.ts), so the skip waits
  // for it.
  await expect
    .poll(() => wearing(page), { timeout: 10_000, message: 'the lay clip to finish' })
    .not.toBe(LAY_CLIP)
  await warp(page, CLEAR_AT.x, CLEAR_AT.z, 0)
  await skipTurn(page)
  await expect
    .poll(async () => (await laidMines(page)).length, { timeout: 10_000, message: 'the turn’s end to plant it' })
    .toBe(0)
  expect(await counting(page), 'nobody was near: it planted, it did not blow').toBe(0)
  expect(await mineModels(page), 'no mine model of any kind is on the scene').toBe(0)
  expect(app.errors()).toEqual([])
})
