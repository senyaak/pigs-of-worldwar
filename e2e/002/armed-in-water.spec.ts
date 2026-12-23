// PHASE 002 (app) — A SWIMMING PIG KEEPS ITS WEAPON IN ITS HAND, and one in a
// vehicle afloat takes a weapon and fires it (#970).
//
// `[exe]`, the disasm repo: none of the callers of the routine that puts a weapon
// away, 0x469090, stands on a water arm (`weapons/fire/weapon-in-hand-stamp.md`),
// and a pig in a mount is not in the water (`objects/inside-update.md`,
// 0x46D74F..0x46D761). The rules are pinned headless (unit/armedInWater.spec.ts);
// this is what the player sees, on the proving ground's pond.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the held mesh and
// without it differs where the mesh is. A picture of each look is written to
// test-results/ for the reviewer to open; no assertion reads it.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { expect, test } from '../app'
import { beginTurn, chooseSkill, debugState, holding, hud, press, release, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { POND } from '../../src/lib/game/provingTerrain'
import { SKILL } from '../../src/lib/game/skills'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface WaterWindow {
  pow: {
    give(skill: number): boolean
    debug: {
      heldWeapon(): (Spot & { name: string; radius: number }) | null
      paintHeld(live: boolean): void
      lensFrom(eye: Spot, at: Spot): { width: number; height: number }
      pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
      shelter(): { inside: number | null; doorway: number | null }
      mayAct(): boolean
      grenades(): unknown[]
    }
  }
}

/** The far bank ends here: the ring of tiles round the open water slopes up. */
const BANK = 512
const MIDDLE = (POND.z0 + POND.z1) / 2
/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24

const heldName = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const held = (window as unknown as WaterWindow).pow.debug.heldWeapon()
    return held === null ? null : held.name
  })

const shelter = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as WaterWindow).pow.debug.shelter())

/** The battle's own picture. */
const shot = async (page: Page, name: string): Promise<void> => {
  await advance(page, 40)
  const file = test.info().outputPath(`${name}.png`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, await page.screenshot())
}

/** The most pixels of a grid over the held mesh that it changes, from above and
 * six sides in turn: the pig's own body hides it from some of them. */
const heldPixels = (page: Page): Promise<number> =>
  page.evaluate((same) => {
    const { debug } = (window as unknown as WaterWindow).pow
    const held = debug.heldWeapon()
    if (held === null) return 0
    const away = held.radius * 3 + 60
    let most = 0
    for (let side = 0; side < 6; side++) {
      const turn = (side / 6) * 2 * Math.PI
      const eye = { x: held.x + Math.cos(turn) * away, y: held.y + away, z: held.z + Math.sin(turn) * away }
      const { width, height } = debug.lensFrom(eye, held)
      // A square round the middle of the look, which is on the mesh.
      const spots: [number, number][] = []
      for (let across = -15; across <= 15; across++) {
        for (let down = -15; down <= 15; down++) {
          spots.push([Math.round(width / 2 + (across * height) / 80), Math.round(height / 2 + (down * height) / 80)])
        }
      }
      const lit = debug.pixelsFrom(eye, held, spots)
      debug.paintHeld(false)
      const bare = debug.pixelsFrom(eye, held, spots)
      debug.paintHeld(true)
      const changed = lit.filter(
        (pixel, i) =>
          Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2]) > same
      ).length
      most = Math.max(most, changed)
    }
    return most
  }, SAME)

test('#970 R1: a pig walks into the water with its rifle in its hand, and out again', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  // Over the bank, facing the water: game space, forward is `(sin h, cos h)`.
  await warp(page, POND.x1 + BANK + 200, MIDDLE, -Math.PI / 2)
  await page.evaluate((skill) => (window as unknown as WaterWindow).pow.give(skill), SKILL.RIFLE)
  await expect.poll(() => heldName(page), { message: 'the rifle in the hand' }).not.toBeNull()
  await weaponOut(page)
  const rifle = await heldName(page)
  await holdClock(page)
  await shot(page, '1-dry')
  expect(await heldPixels(page), 'drawn on dry ground').toBeGreaterThan(5)

  await press(page, 'walkForward')
  await advanceUntil(page, 'in the water', async () => (await hud(page)).swimming)
  await advance(page, 400)
  await release(page, 'walkForward')
  await shot(page, '2-swimming')
  // exe: 0x469090's callers, no water test.
  expect.soft(await holding(page), 'held in the water').toBe(SKILL.RIFLE)
  expect.soft(await heldName(page), 'the model in the hand').toBe(rifle)
  expect.soft(await heldPixels(page), 'drawn in the water').toBeGreaterThan(5)
  // exe: weapons/fire/may-act.md, 0x467A88.
  expect(await page.evaluate(() => (window as unknown as WaterWindow).pow.debug.mayAct())).toBe(false)

  await press(page, 'walkBack')
  await advanceUntil(page, 'out of the water', async () => !(await hud(page)).swimming)
  await advance(page, 600)
  await release(page, 'walkBack')
  await advance(page, 200)
  await shot(page, '3-out')
  expect.soft(await holding(page), 'held on the bank').toBe(SKILL.RIFLE)
  expect.soft(await heldPixels(page), 'drawn on the bank').toBeGreaterThan(5)
  expect(app.errors()).toEqual([])
})

/** The shortest way round from `from` to `to`, radians. */
const across = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** Turn the hull until it faces `heading`: the left key lowers it (0x492C46). */
const face = async (page: Page, heading: number): Promise<void> => {
  const off = async (): Promise<number> => across((await debugState(page)).heading, heading)
  const key = (await off()) < 0 ? 'turnLeft' : 'turnRight'
  await press(page, key)
  await advanceUntil(page, `the hull facing ${heading}`, async () => Math.abs(await off()) < 0.05, 10_000)
  await release(page, key)
}

/** The acting pig into the mount of this name, and the mount into the pond. */
const afloat = async (page: Page, name: string): Promise<void> => {
  const record = provingGroundObjects().find((one) => one.name === name)
  if (record === undefined) throw new Error(`the proving ground places no ${name}`)
  const box = boxOf(record)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await advanceUntil(page, 'he stands at its door', async () => (await shelter(page)).doorway === record.id)
  await tap(page, 'action')
  await advanceUntil(page, 'he is in', async () => (await shelter(page)).inside === record.id)
  // The keys down as the climb ends go up with it, on the frame after.
  await advance(page, 40)
  await face(page, Math.PI)
  await press(page, 'walkForward')
  await advanceUntil(page, 'level with the pond', async () => (await debugState(page)).z < MIDDLE, 30_000)
  await release(page, 'walkForward')
  await face(page, -Math.PI / 2)
  await press(page, 'walkForward')
  await advanceUntil(page, 'on the water', async () => (await debugState(page)).x < POND.x1 - 400, 30_000)
  await release(page, 'walkForward')
  await advance(page, 400)
}

test('#970: a pig in an AM_TANK on the water takes the tank’s gun in hand and fires it', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await holdClock(page)
  await afloat(page, 'AM_TANK')
  // exe: skills/crate-makers.md, 0x499B90 — 48, without limit.
  const taken = await chooseSkill(page, SKILL.TANK_BAZOOKA)
  await shot(page, '1-afloat')
  expect.soft(taken, 'the gun is taken in hand').toBe(true)
  await press(page, 'fire')
  await advance(page, 600)
  await release(page, 'fire')
  const shells = (): Promise<number> =>
    page.evaluate(() => (window as unknown as WaterWindow).pow.debug.grenades().length)
  await advanceUntil(page, 'the shell away', async () => (await shells()) > 0, 4000)
  await advance(page, 120)
  await shot(page, '2-fired')
  expect(app.errors()).toEqual([])
})
