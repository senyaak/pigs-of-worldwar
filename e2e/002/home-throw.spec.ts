// PHASE 002 (app) — A PIG RUNNING HOME INTO THE ACTING PIG IS DRAWN THROWING IT.
//
// `[exe]` `movement/walk-contacts.md` in the disasm repo: the arm of a pig on its way
// back in from past the map's edge throws whatever pig it meets and takes a point off
// it (0x47751F, 0x47752F), and a point off the acting pig ends its turn (0x467C56).
// Every number, and every way the two can meet, is unit/homeThrow.spec.ts's. Here is
// what only the live scene shows, on ESTU, which builds nothing on its edge: the
// DRAWN pig leaves the ground and the other does not, the bar loses its point, and
// the next side gets its turn.

import path from 'node:path'

import { expect, test } from '../app'
import { warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { loadMapObjects, loadTerrain } from '../../src/main/assets'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { buildQuery } from '../../src/lib/game/engine'
import { fielded } from '../../src/lib/game/muster'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { WORLD_LIMIT } from '../../src/lib/game/terrain'
import { homeFrom } from '../../src/lib/game/walkHome'

type Page = import('@playwright/test').Page

interface Spot {
  x: number
  y: number
  z: number
}

const MAP = 'ESTU'

/** Where the pig on its way home starts from, past the line and short of the bound. */
const STANDS_AT = WORLD_LIMIT + 900
/** Where the acting pig waits, inside the line and near enough for the other to meet it
 * while it is still outside. */
const WAITS_AT = WORLD_LIMIT - 20

/** A row along the east edge, dry, open and near level, with nothing standing on it and
 * a way home straight across it: measured off the map, not written down. */
const openRow = async (): Promise<number> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const query = buildQuery(terrain.blocks, terrain.textures)
  const field = new ObstacleField(fielded((await loadMapObjects(path.join(maps, `${MAP}.POG`))).objects))
  let best: { z: number; rough: number } | null = null
  for (let z = -9984; z < 10000; z += 512) {
    let open = true
    let low = Infinity
    let high = -Infinity
    for (let x = WORLD_LIMIT - 1200; x < STANDS_AT + 200; x += 64) {
      for (const dz of [-200, 0, 200]) {
        const height = query.height(x, z + dz)
        if (query.isWater(x, z + dz) || !query.walkable(x, z + dz) || field.blocks(x, z + dz, height, 0)) open = false
        low = Math.min(low, height)
        high = Math.max(high, height)
      }
    }
    if (!open || (best !== null && high - low >= best.rough)) continue
    const home = homeFrom(query, STANDS_AT, z, () => true, false)
    if (home !== null && Math.abs(home.z - z) < 1) best = { z, rough: high - low }
  }
  if (best === null) throw new Error(`${MAP} has no open row on its east edge`)
  return best.z
}

interface ThrowDebug {
  standPig(pig: number, x: number, z: number): void
  nodeAt(id: number): Spot | null
}

const standPig = (page: Page, pig: number, x: number, z: number): Promise<void> =>
  page.evaluate(
    (at) => {
      const pow = (window as unknown as { pow?: { debug?: ThrowDebug } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up')
      pow.debug.standPig(at.pig, at.x, at.z)
    },
    { pig, x, z }
  )

/** Where this pig is DRAWN, Y-down. */
const nodeOf = (page: Page, pig: number): Promise<Spot> =>
  page.evaluate((id) => {
    const pow = (window as unknown as { pow?: { debug?: ThrowDebug } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up')
    const node = pow.debug.nodeAt(id)
    if (node === null) throw new Error(`pig ${id} has no drawn node`)
    return { x: node.x, y: node.y, z: node.z }
  }, pig)

const hud = (page: Page): Promise<{ pig: string; health: number; turn: number }> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { pig, health, turn } = pow.debug.hud()
    return { pig, health, turn }
  })

test('the acting pig is thrown by the one running home, a point down, and its turn is over', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const z = await openRow()
  await openBattle(page, MAP)
  await holdClock(page)
  const before = await hud(page)
  const pigs = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.squads().flatMap((side) => side.pigs).map(({ id, name }) => ({ id, name }))
  })
  const acting = pigs.find((pig) => pig.name === before.pig)
  const runner = pigs.find((pig) => pig.name !== before.pig)
  if (acting === undefined || runner === undefined) throw new Error(`${MAP} fields one pig`)

  await warp(page, WAITS_AT, z, Math.PI / 2)
  await standPig(page, runner.id, STANDS_AT, z)
  await advance(page, 200)
  const stood = await nodeOf(page, acting.id)
  // exe: terrain/boundary.md, 0x46CE84 — fifty frames on the spot before it runs.
  await advance(page, 50 * FRAME_SECONDS * 1000)
  await advanceUntil(page, 'the other never ran up to it', async () => (await nodeOf(page, runner.id)).x < STANDS_AT - 200)
  await page.screenshot({ path: test.info().outputPath('running-home.png') })

  // exe: 0x47752F — one point a touch; the running one, the faster of the two, may well
  // catch it up for another before it is far off.
  await advanceUntil(page, 'the acting pig lost nothing', async () => (await hud(page)).health !== before.health)
  expect((await hud(page)).health).toBe(before.health - 1)
  // exe: 0x47751F — 45 degrees up, away from the running one.
  await advanceUntil(page, 'the acting pig was never drawn off the ground', async () => {
    const now = await nodeOf(page, acting.id)
    return stood.y - now.y > 100 && now.x < stood.x - 100
  })
  await page.screenshot({ path: test.info().outputPath('acting-pig-thrown.png') })
  // exe: 0x467C56..0x467C6B — and the turn with it.
  const ground = (await nodeOf(page, runner.id)).y
  let highest = ground
  await advanceUntil(
    page,
    'the turn was never handed over',
    async () => {
      highest = Math.min(highest, (await nodeOf(page, runner.id)).y)
      return (await hud(page)).turn !== before.turn || (await hud(page)).pig !== before.pig
    },
    30_000
  )
  // The one running home stayed on its feet: near-level ground, and it never left it.
  expect(ground - highest).toBeLessThan(60)
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
