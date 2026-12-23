// PHASE 002 (app) — A DEAD PIG IS BACK IN THE PICTURE WHEN THE PILLBOX IT IS
// STILL LISTED IN BREAKS, and out of it again at the turn's end (#845).
//
// `[exe]` `objects/dead-pig-put-out.md` in the disasm repo: the putter-out
// 0x46A5B0 never reads the pig's state, so it draws a gone one again (0x46A788)
// beside where it died, and the turn-end pass kills it a second time. The rules
// are pinned headless (unit/deadPutOut.spec.ts); this is what the player sees.
// The way onto the list is `objects/climb-hit.md`: a pig hurt while it climbs in
// stays on it (0x467BAA..0x467BD1).
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the pigs and
// without them differs where the body stands. A picture of each look is written
// to test-results/ for the reviewer to open; no assertion reads it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, skipTurn, tap, warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { linesOver } from '../sound'
import { INOUT_CLIP } from '../../src/lib/game/buildings'
import { ANIM } from '../../src/lib/game/locomotion'
import { boxOf } from '../../src/lib/game/obstacles'
import { PIG_AT, PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { SKILL } from '../../src/lib/game/skills'
import { TerrainQuery } from '../../src/lib/game/terrain'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface PutOutDebug {
  hud(): { pig: string }
  faces(): { id: number; name: string }[]
  pose(): { clip: number | null }
  shelter(): { inside: number | null; doorway: number | null }
  wound(pig: number, points: number): void
  standPig(pig: number, x: number, z: number): void
  fell(pig: number): void
  nodeAt(pig: number): Spot | null
  remains(): number
  grenades(): unknown[]
  propDrawn(id: number): boolean
  hurryTurn(seconds: number): void
  view(): string
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}
interface PutOutWindow {
  pow: { debug: PutOutDebug; give(skill: number): boolean; hotseat(on: boolean): boolean }
}

/** Where the pig dies: empty ground, further from every pig, mount and crate of
 * the map than its own blast's 1024 (0x4688AD), so the one pig that can be in a
 * look there is this one. */
const FELL = { x: 1800, z: -2600 }
/** About a pig's middle over the ground it stands on. */
const MIDDLE = 90
/** Game space (Y-down) to the scene's world, and back: the battle's root is
 * turned half round x (docs/facts/space-and-scale.md). */
const world = (at: Spot): Spot => ({ x: at.x, y: -at.y, z: -at.z })
/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24

/** Whether this pig is drawn, its node in game space, the hip. */
const seen = (page: Page, pig: number): Promise<{ node: Spot | null; boots: number; view: string }> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as PutOutWindow).pow
    return { node: debug.nodeAt(id), boots: debug.remains(), view: debug.view() }
  }, pig)

/** Where the lens stands to look at `at`, both world space. */
const eyeOn = (at: Spot): Spot => ({ x: at.x + 500, y: at.y + 260, z: at.z + 500 })

/** The share of a grid of pixels round the middle of a look at `at` that the
 * pigs change, and the look itself written out under `name`. */
const pigsIn = async (page: Page, at: Spot, name: string): Promise<number> => {
  const { share, data } = await page.evaluate(
    ({ eye, at, same }) => {
      const { debug } = (window as unknown as PutOutWindow).pow
      const { width, height } = debug.lensFrom(eye, at)
      const pitch = Math.max(1, Math.floor(height * 0.008))
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2) + across * pitch, Math.floor(height / 2) + down * pitch])
        }
      }
      debug.paintPigs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      if (canvas === null) throw new Error('the battle has no canvas')
      const changed = lit.filter(
        (pixel, i) =>
          Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2]) > same
      )
      return { share: changed.length / spots.length, data: canvas.toDataURL('image/png') }
    },
    { eye: eyeOn(at), at, same: SAME }
  )
  const file = test.info().outputPath(name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  return share
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#845 R1, R2: a dead pig is drawn again when the pillbox breaks, and dies again at the turn\'s end', async ({
  app
}) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await page.evaluate(() => (window as unknown as PutOutWindow).pow.hotseat(true))

  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  const box = boxOf(pillbox)

  // THE LIST: the other side's pig, on the keyboard, is hurt while it climbs in.
  await skipTurn(page)
  await beginTurn(page)
  const pig = await page.evaluate(() => {
    const { debug } = (window as unknown as PutOutWindow).pow
    const acting = debug.hud().pig
    const id = debug.faces().find((face) => face.name === acting)?.id
    if (id === undefined) throw new Error(`${acting} is not drawn`)
    return id
  })
  expect(pig, 'one of the other side').toBeGreaterThan(0)
  await warp(page, box.x - box.halfX - 60, box.z, Math.PI / 2)
  const shelter = (): Promise<{ inside: number | null; doorway: number | null }> =>
    page.evaluate(() => (window as unknown as PutOutWindow).pow.debug.shelter())
  const clip = (): Promise<number | null> =>
    page.evaluate(() => (window as unknown as PutOutWindow).pow.debug.pose().clip)
  await expect.poll(async () => (await shelter()).doorway, { message: 'the pillbox offered' }).toBe(pillbox.id)
  await holdClock(page)
  await tap(page, 'action')
  await advanceUntil(page, 'the climb', async () => (await clip()) === INOUT_CLIP)
  await page.evaluate((id) => (window as unknown as PutOutWindow).pow.debug.wound(id, 5), pig)
  // Thrown out of the climb, down and on its feet again, on foot.
  await advanceUntil(page, 'the climb cut', async () => (await clip()) !== INOUT_CLIP, 200)
  await advanceUntil(page, 'the pig on its feet', async () => (await clip()) === ANIM.IDLE, 10_000)
  expect((await shelter()).inside, 'not in the pillbox').toBeNull()
  await letClockGo(page)
  await skipTurn(page)
  await beginTurn(page)
  const ours = (await hud(page)).pig

  // ITS DEATH, on foot and far from the pillbox.
  await page.evaluate(
    ({ id, at }) => {
      const { debug } = (window as unknown as PutOutWindow).pow
      debug.standPig(id, at.x, at.z)
      debug.fell(id)
    },
    { id: pig, at: FELL }
  )
  await expect.poll(async () => (await seen(page, pig)).boots, { timeout: 15_000, message: 'its boots left' }).toBe(1)
  expect((await seen(page, pig)).node, 'the body gone').toBeNull()
  const { x, z } = FELL
  const lay: Spot = { x, y: new TerrainQuery(provingGroundBlocks()).height(x, z) - MIDDLE, z }
  expect(await pigsIn(page, world(lay), '1-gone.png'), 'no pig in the picture').toBe(0)

  // THE PILLBOX GOES: a TNT charge beside it, and the pig that laid it away.
  expect(
    await page.evaluate((skill) => (window as unknown as PutOutWindow).pow.give(skill), SKILL.TNT)
  ).toBe(true)
  await warp(page, box.x - box.halfX - 120, box.z, Math.PI / 2)
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return page.evaluate(() => (window as unknown as PutOutWindow).pow.debug.grenades().length)
      },
      { timeout: 10_000, message: 'the charge to go down' }
    )
    .toBe(1)
  await warp(page, PIG_AT.x, PIG_AT.z, Math.PI / 2)
  await holdClock(page)
  await advanceUntil(
    page,
    'the pillbox broken',
    async () =>
      !(await page.evaluate((id) => (window as unknown as PutOutWindow).pow.debug.propDrawn(id), pillbox.id)),
    15_000
  )

  // R1: drawn again beside where it died, a hop off the ground toward the map's
  // middle (exe: 0x46A788; 0x46A6F7, 0x46A740, 0x46A783).
  await advance(page, 120)
  const risen = (await seen(page, pig)).node
  if (risen === null) throw new Error('the dead pig is not drawn after the pillbox broke')
  expect(Math.hypot(risen.x - lay.x, risen.z - lay.z), 'beside where it died').toBeLessThan(200)
  expect(Math.hypot(risen.x, risen.z), 'toward the middle of the map').toBeLessThan(Math.hypot(lay.x, lay.z))
  expect(
    await pigsIn(page, world(risen), '2-getting-up.png'),
    'the pig in the picture'
  ).toBeGreaterThan(0.5)
  // …and it stands there.
  await advance(page, 1500)
  const standing = (await seen(page, pig)).node
  if (standing === null) throw new Error('the dead pig did not stay up')
  expect(await pigsIn(page, world(standing), '3-standing.png')).toBeGreaterThan(0.5)

  // R2: the turn ends, the camera cuts to it, and it dies again: a second pair of
  // boots, and nobody there (exe: 0x467D34, 0x46846B..0x46851F).
  await page.evaluate(() => (window as unknown as PutOutWindow).pow.debug.hurryTurn(0.1))
  await advanceUntil(page, 'the camera on it', async () => (await seen(page, pig)).view === 'cut', 30_000)
  expect((await hud(page)).pig, 'still our turn').toBe(ours)
  await advance(page, 1200)
  await page.screenshot({ path: test.info().outputPath('4-dying-again.png') })
  await advanceUntil(page, 'its boots again', async () => (await seen(page, pig)).boots === 2, 15_000)
  expect((await seen(page, pig)).node, 'gone again').toBeNull()
  await advance(page, 400)
  await page.screenshot({ path: test.info().outputPath('5-gone-again.png') })
  // The turn is handed on over the dying pig's line, on the sound's own time.
  await linesOver(page)
  await advanceUntil(page, 'the next turn', async () => (await hud(page)).pig !== ours, 20_000)
  expect(app.errors()).toEqual([])
})
