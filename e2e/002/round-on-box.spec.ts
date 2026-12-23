// PHASE 002 (app) — A ROUND THAT PASSES A WALL OR A CRATE WITHIN ITS OWN REACH GOES
// OFF ON IT, and one that passes farther out flies on (#880).
//
// `[exe]` `weapons/fire/collider-by-kind.md` (the disasm repo): the 16 GUIDED
// MISSILE is a box of 64 a side (0x43225C) and the 29 BAZOOKA's round one of
// 64 x 128 x 64 (0x4322A2), turned to the flight, so each reaches 32 to the side of
// its line, and a building, a vehicle and a crate meet it by that box (0x402610).
// Every kind's reach is pinned in unit/roundBoxes.spec.ts; this is what the player
// sees: the round is gone and its burst is drawn beside the wall it only brushed.
//
// On the held clock. A picture of each look is written to test-results/ for the
// reviewer to open; no assertion reads it.

import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { holding, press, release, tap, warp, weaponOut } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { crateAt, PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

interface Missile extends Spot {
  vx: number
  vy: number
  vz: number
}

interface Debug {
  aim(): number | null
  missile(): Missile | null
  grenades(): Spot[]
  fireball(): Spot[]
  paintEffects(live: boolean): void
  parkHull(id: number, x: number, z: number, turn: number): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

/** A pass within half a round's side, 32 (exe: 0x43225C, 0x4322A2, halved by
 * 0x405650), and one outside it. */
const NEAR = 20
const FAR = 44

/** CRATE1's half along the row, and its half towards the pig (`objects/pickup-box.md`,
 * 0x4643AF): 128 along its own z by 96 along its own x, and the row's records are
 * stored at 0, which turns them by nothing (0x46444D). */
const CRATE_HALF = 128
const CRATE_DEPTH = 96
/** The crate of the row looked at: far down it, no dummy behind it. */
const ROW = 12
/** How far to the pig's side its muzzle stands as the round leaves, measured here:
 * the bazooka is on its shoulder. The pig breathes, so it is that give or take SWAY,
 * which leaves either pass on its own side of 32. */
const SHOULDER = 69
const SWAY = 6
/** How far back the pig stands: a round fired level from here is down to the crate's
 * height when it comes to it, and meets the ground beyond its middle. */
const BACK = 650

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const missile = (page: Page): Promise<Missile | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.missile())

const shell = (page: Page): Promise<Spot | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.grenades()[0] ?? null)

/** The pig stood at (x, z) heading `heading` on the held clock, `skill` in hand and
 * out. */
const armed = async (page: Page, skill: number, x: number, z: number, heading: number): Promise<void> => {
  await openBattle(page, PROVING_GROUND)
  await warp(page, x, z, heading)
  expect(await give(page, skill)).toBe(true)
  await expect.poll(() => holding(page)).toBe(skill)
  await weaponOut(page)
  await holdClock(page)
}

/** The held frame's burst: how many of a grid of pixels over the middle of the look
 * from `eye` differ with the effects drawn and without. */
const burstDrawn = (page: Page, eye: Spot, at: Spot): Promise<number> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) spots.push([Math.round(width / 2 + dx * 8), Math.round(height / 2 + dy * 8)])
      }
      debug.paintEffects(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      return lit.filter((one, i) => one.reduce((sum, channel, c) => sum + Math.abs(channel - bare[i][c]), 0) > 30).length
    },
    { eye, at }
  )

/** Run on until `where` has no round any more: the last place it was in the air. */
const flown = async (page: Page, where: (page: Page) => Promise<Spot | null>): Promise<Spot> => {
  let last: Spot | null = null
  await advanceUntil(
    page,
    'the round gone',
    async () => {
      const now = await where(page)
      if (now === null) return true
      last = now
      return false
    },
    20_000
  )
  if (last === null) throw new Error('the round was never in the air')
  return last
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The pig behind the row, looking away from it over open ground. */
const OPEN = { x: -2500, z: 0 }
/** How high over the map's zero the missile climbs before it is nosed down. */
const CLIMB = 3000

for (const [side, met] of [
  [NEAR, true],
  [FAR, false]
] as const) {
  test(`#880 R1: a guided missile passing a tank's side by ${side} ${met ? 'goes off on it' : 'flies on'}`, async ({ app }) => {
    test.setTimeout(90_000)
    const { page } = app
    const tank = provingGroundObjects().find((one) => one.name === 'TANK')
    if (!tank) throw new Error('no TANK on the proving ground')
    const box = new ObstacleField([tank]).around(tank.x, tank.z, 1)[0]
    await armed(page, SKILL.GUIDED_MISSILE, OPEN.x, OPEN.z, -Math.PI / 2)
    await tap(page, 'fire')
    const flying = async (): Promise<Missile> => {
      const now = await missile(page)
      if (now === null) throw new Error('the missile went before it reached the tank')
      return now
    }
    // exe: 0x46A86D — it leaves climbing at 45 degrees; 0x49489D — UP noses it down.
    await advanceUntil(page, 'the missile high up', async () => ((await missile(page))?.y ?? 0) < -CLIMB, 20_000)
    await press(page, 'walkForward')
    await advanceUntil(page, 'the missile diving as steeply', async () => {
      const { vx, vy } = await flying()
      return vy >= Math.abs(vx)
    })
    await release(page, 'walkForward')
    const dive = await flying()
    expect(Math.abs(dive.vz / dive.vx), 'it flies along x and nothing else').toBeLessThan(1e-6)

    // The tank stood where that dive passes its middle, its side `side` off the line.
    const middle = (box.top + box.bottom) / 2
    const hull = { x: dive.x + (dive.vx / dive.vy) * (middle - dive.y), z: dive.z + side + box.halfZ }
    await page.evaluate(
      ({ id, x, z }) => (window as unknown as { pow: { debug: Debug } }).pow.debug.parkHull(id, x, z, 0),
      { id: tank.id, ...hull }
    )
    const last = await flown(page, missile)
    expect(Math.abs(last.z - dive.z), 'still on its line').toBeLessThan(1)
    // It comes down on the tank's roof edge, or past it to the ground beside.
    if (met) expect(last.y, 'it passed the tank by').toBeLessThan(box.top)
    else expect(last.y, 'it went off on a tank out of its reach').toBeGreaterThan(box.top)
    const eye = { x: last.x + 900, y: 700 - last.y, z: 900 - last.z }
    await advanceUntil(page, 'the burst drawn', async () => (await burstDrawn(page, eye, world(last))) > 20)
    await picture(page, eye, world(last), `round-on-box/missile-${side}.png`)
    await letClockGo(page)
    expect(app.errors()).toEqual([])
  })

  test(`#880 R2: a bazooka's round passing a crate by ${side} ${met ? 'goes off on it' : 'flies on'}`, async ({ app }) => {
    test.setTimeout(90_000)
    const { page } = app
    const crate = crateAt(ROW)
    const line = crate.z + CRATE_HALF + side
    await armed(page, SKILL.BAZOOKA, crate.x - BACK, line - SHOULDER, Math.PI / 2)
    // Lowered to the level, so the round flies no higher than the crate.
    const aim = (): Promise<number | null> =>
      page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.aim())
    await press(page, 'aimDown')
    await advanceUntil(page, 'the bazooka lowered to the level', async () => ((await aim()) ?? 1) <= 0)
    await release(page, 'aimDown')
    await tap(page, 'fire')
    await advanceUntil(page, 'the round in the air', async () => (await shell(page)) !== null, 20_000)
    const born = await shell(page)
    if (born === null) throw new Error('the round went at once')
    expect(Math.abs(born.z - line), 'off the line it was to fly').toBeLessThan(SWAY)
    const last = await flown(page, shell)
    const eye = { x: last.x - 900, y: 800 - last.y, z: -900 - last.z }
    if (met) {
      expect(Math.abs(last.z - line), 'still on that line').toBeLessThan(SWAY)
      expect(last.x, 'it passed the crate by').toBeLessThan(crate.x - CRATE_DEPTH)
      await advanceUntil(page, 'the burst drawn', async () => (await burstDrawn(page, eye, world(last))) > 20)
    } else {
      expect(last.x, 'it went off on a crate out of its reach').toBeGreaterThan(crate.x)
    }
    await picture(page, eye, world(last), `round-on-box/bazooka-${side}.png`)
    await letClockGo(page)
    expect(app.errors()).toEqual([])
  })
}
