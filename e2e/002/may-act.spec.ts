// PHASE 002 — A PRESS THE PIG MAY NOT ANSWER, in the running app: on the
// landing of a jump, in the middle of a throw, and with the gauge filling when
// the pig stops being able to act. The gate test by test is
// `unit/mayAct.spec.ts`, what it reads of a battle `unit/pressGate.spec.ts`;
// this is the same press through the app's own controller and frame loop.
//
// exe: weapons/fire/may-act.md — the gate 0x467A10..0x467ABD, asked by the
// press handler at 0x493739.
//
// Each test leaves pictures in its output folder for an eye to look at;
// none is compared with anything.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, hud, press, release, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { linesOver } from '../sound'
import { TILE_STEP, TILE_WALL, TILE_WATER, parsePmg } from '../../src/lib/formats/pmg'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { ANIM } from '../../src/lib/game/locomotion'
import { SKILL } from '../../src/lib/game/skills'
import { TerrainQuery } from '../../src/lib/game/terrain'

/** The frame as it is. Never paused for it: the pause lets every held key go,
 * which is the release that fires, and puts its menu over the pig. */
const still = async (page: Page, name: string): Promise<void> => {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

const charge = (page: Page): Promise<number | null> => page.evaluate(() => window.pow!.debug!.charging())

/** Grenades in hand, drawn, on open ground with the clock running. */
const armed = async (page: Page): Promise<void> => {
  await openBattle(page)
  await beginTurn(page)
  expect(await page.evaluate((skill) => window.pow!.give!(skill, 5), SKILL.GRENADE)).toBe(true)
  await weaponOut(page)
  expect(await charge(page), 'the gauge is up and empty').toBe(0)
}

test('#666 R2: FIRE pressed on the landing of a jump does nothing, and pressed after it charges', async ({ app }) => {
  const { page } = app
  await armed(page)
  await holdClock(page)
  await tap(page, 'jump')
  const clip = (): Promise<number | null> => page.evaluate(() => window.pow!.debug!.pose().clip)
  await advanceUntil(page, 'the pig to land', async () => (await clip()) === ANIM.LAND, 8000)
  // Ten frames of the press, inside the landing clip, which is under half a second.
  const seen = await page.evaluate(async (ms) => {
    const { pow, heldClock } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const { controller, debug } = pow
    controller.press('fire')
    const charges: (number | null)[] = []
    await heldClock.watch(ms, () => charges.push(debug.charging()))
    return { charges, clip: debug.pose().clip }
  }, 10 * STEP_SECONDS * 1000)
  await still(page, 'landing-press')
  // exe: weapons/fire/may-act.md, 0x467A35 — the landing clip 10 holds the pig.
  expect(seen.clip, 'still landing while the key is held').toBe(ANIM.LAND)
  expect(Math.max(...seen.charges.map((one) => one ?? 0)), 'the gauge filled on the landing').toBe(0)
  // The key held through the landing starts nothing after it either: only a
  // press does (0x493739).
  await advanceUntil(page, 'the landing clip to end', async () => (await clip()) !== ANIM.LAND)
  expect(await charge(page), 'the held key charged once the clip was over').toBe(0)
  await release(page, 'fire')
  await press(page, 'fire')
  await advanceUntil(page, 'the gauge a fifth full', async () => ((await charge(page)) ?? 0) > 0.2, 3000)
  await still(page, 'press-after-the-landing')
  await release(page, 'fire')
  expect(app.errors()).toEqual([])
})

test('#666 R4: FIRE pressed again while the throw plays does nothing, and one grenade leaves', async ({ app }) => {
  const { page } = app
  await armed(page)
  await holdClock(page)
  await press(page, 'fire')
  await advanceUntil(page, 'the gauge two fifths full', async () => ((await charge(page)) ?? 0) > 0.4, 4000)
  await release(page, 'fire')
  await linesOver(page)
  const firing = (): Promise<string | null> => page.evaluate(() => window.pow!.debug!.firing())
  await advanceUntil(page, 'the throw to begin', async () => (await firing()) === 'wind', 4000)
  const seen = await page.evaluate(async (ms) => {
    const { pow, heldClock } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const { controller, debug } = pow
    const before = debug.charging()
    controller.press('fire')
    await heldClock.advance(ms)
    return { before, during: { phase: debug.firing(), charge: debug.charging(), out: debug.grenades().length } }
  }, 3 * STEP_SECONDS * 1000)
  await still(page, 'press-mid-throw')
  const most = await page.evaluate(async () => {
    const { pow, heldClock } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const { debug } = pow
    let most = 0
    await heldClock.watch(1500, () => {
      most = Math.max(most, debug.grenades().length)
    })
    return { most, left: debug.grenades().length }
  })
  await still(page, 'one-grenade-out')
  await release(page, 'fire')
  // The app stops this press three times over: the control set of a pig in the
  // middle of a blow (lib/game/controls.ts), the gate, and the attack's own
  // sequence. The gate alone is `unit/pressGate.spec.ts`'s.
  // exe: weapons/fire/may-act.md, 0x467AA4 and 0x467AAC — the press whose shot has
  // not gone yet and the attack's clip both hold the pig.
  expect(seen.during.phase, 'pressed in the middle of the throw').toBe('wind')
  expect(seen.during.out, 'before the grenade is out').toBe(0)
  expect(seen.during.charge, 'the second press moved the gauge').toBe(seen.before)
  expect(most, 'one press, one grenade, and the second did not set it off').toEqual({ most: 1, left: 1 })
  expect(app.errors()).toEqual([])
})

/** A wall tile on CAMP with open ground west of it, in game space. */
const wall = (): { x: number; z: number } => {
  const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG')))
  const query = new TerrainQuery(blocks)
  for (const block of blocks) {
    for (let tile = 0; tile < block.tiles.length; tile++) {
      const { type, slip } = block.tiles[tile]
      if ((type & TILE_WALL) === 0 || (slip & 0x0f) !== 0 || (type & TILE_WATER) !== 0) continue
      const x = block.x + (tile % 4) * TILE_STEP + TILE_STEP / 2
      const z = block.z + Math.floor(tile / 4) * TILE_STEP + TILE_STEP / 2
      if (Math.max(Math.abs(x), Math.abs(z)) > 12000) continue
      if (query.walkable(x - TILE_STEP, z) && query.walkable(x - 2 * TILE_STEP, z) && !query.isWater(x - TILE_STEP, z)) return { x, z }
    }
  }
  throw new Error('no wall with open ground west of it on CAMP')
}

test('#666 R5: a charge the pig may no longer hold is lost, and nothing is thrown', async ({ app }) => {
  const { page } = app
  await armed(page)
  const at = wall()
  const { turn } = await hud(page)
  await holdClock(page)
  await press(page, 'fire')
  await advanceUntil(page, 'the gauge a third full', async () => ((await charge(page)) ?? 0) > 0.3)
  await still(page, 'the-gauge-filling')
  // The pig stuck in a wall with the key still down: the gate's own hold
  // (0x467A7E), reached the one way a spec can while the gauge fills.
  await warp(page, at.x, at.z, 0)
  await advanceUntil(page, 'the gauge to empty', async () => (await charge(page)) === 0, 1000)
  await still(page, 'the-charge-lost')
  // exe: 0x49376D — the charge is put back to nought, the key held or not, and
  // nothing has been used: letting go throws nothing and the turn is the pig's.
  // Watched past the wall's throwing him out, on his 26th frame in it
  // (movement/walls.md, 0x46D8A9): until then the gate alone holds the gauge.
  await advanceUntil(page, 'the wall to throw him out', () => page.evaluate(() => window.pow!.debug!.mayAct()))
  await advance(page, 600)
  expect(await charge(page), 'the held key filled it again').toBe(0)
  await release(page, 'fire')
  // Twice the ten frames a shot waits after the release (0x46DBD6).
  await advance(page, 800)
  expect(await page.evaluate(() => window.pow!.debug!.grenades().length), 'something was thrown').toBe(0)
  expect(await page.evaluate(() => window.pow!.debug!.firing()), 'something is on its way').toBeNull()
  expect((await hud(page)).turn, 'the turn went on').toBe(turn)
  expect(app.errors()).toEqual([])
})
