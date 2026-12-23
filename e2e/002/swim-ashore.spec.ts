// PHASE 002 (app) — A PIG BLOWN INTO THE POND IS DRAWN SWIMMING OUT OF IT, there
// and then and not when the turn ends (#1357).
//
// `[exe]` `water/notes.md` § Out of the water in the disasm repo: after six frames in
// the water a pig not taking its turn makes for the nearest shore, in every mode
// (0x47004A, 0x470053, 0x472DD0), and the wait after a blow holds for it (0x47000D).
// The rules are pinned headless (unit/swimAshore.spec.ts); this is what the player
// sees, on the proving ground's pond: the DRAWN pig's own node. A picture of each
// moment is written to test-results/ for the reviewer to open; no assertion reads it.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { expect, test } from '../app'
import { beginTurn, debugState, hud, press, release, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { POND } from '../../src/lib/game/provingTerrain'
import { SKILL } from '../../src/lib/game/skills'

type Page = import('@playwright/test').Page

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface SwimWindow {
  pow: {
    give(skill: number): boolean
    debug: {
      flingOther(speed?: number): { pig: number } | null
      standPig(pig: number, x: number, z: number): void
      nodeAt(pig: number): Spot | null
      walkAway(): unknown
      aftermath(): boolean
      grenades(): Spot[]
    }
  }
}

const MIDDLE = (POND.z0 + POND.z1) / 2

/** Any other pig's drawn node. The scene's z runs the other way from the game's. */
const nodeOf = (page: Page, pig: number): Promise<Spot> =>
  page.evaluate((id) => {
    const node = (window as unknown as SwimWindow).pow.debug.nodeAt(id)
    if (node === null) throw new Error(`pig ${id} has no drawn node`)
    return node
  }, pig)

const waits = (page: Page): Promise<{ blow: boolean; turnEnd: boolean }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as SwimWindow).pow
    return { blow: debug.aftermath(), turnEnd: debug.walkAway() !== null }
  })

/** The pig `flingOther` throws, stood here. Thrown at next to nothing it says who it
 * is, and the flight has the body until it is down. */
const standOther = async (page: Page, x: number, z: number): Promise<number> => {
  const pig = await page.evaluate(() => {
    const other = (window as unknown as SwimWindow).pow.debug.flingOther(1)
    if (other === null) throw new Error('nobody else to stand')
    return other.pig
  })
  await advance(page, 1000)
  await page.evaluate((at) => (window as unknown as SwimWindow).pow.debug.standPig(at.pig, at.x, at.z), { pig, x, z })
  await advance(page, 100)
  return pig
}

/** The battle's own picture. */
const shot = async (page: Page, name: string): Promise<void> => {
  const file = test.info().outputPath(`${name}.png`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, await page.screenshot())
}

/** Step until the drawn pig has come down and lies still over the pond, and say where. */
const down = async (page: Page, pig: number): Promise<Spot> => {
  let last = await nodeOf(page, pig)
  let still = 0
  await advanceUntil(
    page,
    'it is down in the pond',
    async () => {
      const now = await nodeOf(page, pig)
      const over = now.x > POND.x0 && now.x < POND.x1 && Math.abs(Math.abs(now.z) - Math.abs(MIDDLE)) < 1024
      still = over && Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) < 0.01 ? still + 1 : 0
      last = now
      return still >= 2
    },
    15_000
  )
  return last
}

const inPond = ({ x, z }: Spot): boolean => x > POND.x0 && x < POND.x1 && Math.abs(z) > -POND.z1 && Math.abs(z) < -POND.z0

test('a pig the acting pig’s grenade blows into the pond is out of it before the wait after the blow is over', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  await holdClock(page)
  // By the pond's edge, and the thrower where a GRENADE held for 300 ms and let off by
  // hand 450 this side of it lands it some 350 out in the water, with health enough left
  // for the swim.
  const other = await standOther(page, POND.x1 + 100, MIDDLE)
  await warp(page, POND.x1 + 100 + 750, MIDDLE, -Math.PI / 2)
  await page.evaluate((skill) => (window as unknown as SwimWindow).pow.give(skill), SKILL.GRENADE)
  await weaponOut(page)
  await advance(page, 400)
  await shot(page, '1-aimed')
  await press(page, 'fire')
  await advance(page, 300)
  await release(page, 'fire')
  await advanceUntil(
    page,
    'the grenade is over the bank',
    () =>
      page.evaluate((near) => {
        const [grenade] = (window as unknown as SwimWindow).pow.debug.grenades()
        return grenade !== undefined && grenade.x < near
      }, POND.x1 + 100 + 450),
    5_000
  )
  await press(page, 'fire')
  await advance(page, 40)
  await release(page, 'fire')
  await down(page, other)
  await shot(page, '2-in-the-water')
  expect((await waits(page)).blow, 'the wait after the blow stands').toBe(true)
  await advance(page, 500)
  await shot(page, '3-half-a-second-later')
  await advance(page, 500)
  await shot(page, '4-a-second-later')
  await advanceUntil(page, 'it is out of the pond', async () => !inPond(await nodeOf(page, other)), 20_000)
  await advance(page, 40)
  await shot(page, '5-ashore')
  // exe: 0x47000D — the wait was the blow's all the way, not the turn's end.
  expect(await waits(page)).toEqual({ blow: true, turnEnd: false })
  expect(app.errors()).toEqual([])
})

test('a pig thrown in while the acting pig is driven swims out, and the turn goes on under it', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  await holdClock(page)
  // Near the side it swims to: it turns half round on the spot first, and from the
  // middle a pig of 50 points drowns on the way.
  const x = POND.x1 - 300
  const other = await standOther(page, x, POND.z0 - 400)
  await warp(page, x, POND.z1 + 1100, Math.PI)
  await advance(page, 400)
  // `flingOther` throws along the game's +z.
  await page.evaluate(() => (window as unknown as SwimWindow).pow.debug.flingOther(3000))
  await advance(page, 200)
  const { turn, seconds } = await hud(page)
  await down(page, other)
  await shot(page, '1-in-the-water')
  await press(page, 'turnLeft')
  await advanceUntil(page, 'it is out of the pond', async () => !inPond(await nodeOf(page, other)), 20_000)
  const from = (await debugState(page)).heading
  await advance(page, 200)
  // The player drives all the while, and the clock runs.
  expect((await debugState(page)).heading).not.toBe(from)
  await release(page, 'turnLeft')
  await shot(page, '2-ashore')
  const now = await hud(page)
  expect(now.turn).toBe(turn)
  expect(now.seconds).toBeLessThan(seconds)
  expect(await waits(page)).toEqual({ blow: false, turnEnd: false })
  expect(app.errors()).toEqual([])
})
