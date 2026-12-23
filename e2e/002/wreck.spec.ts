// PHASE 002 (app) — A BUILDING IS BROKEN, AND IT IS GONE FROM THE PICTURE.
//
// `[exe]` `objects/buildings.md` § It takes blast damage, and it breaks, in the
// disasm repo: a blast counts a building's health down (0x43F6C0) and at under a
// point it goes (the dead arm 0x43FE48, the finish 0x43F660). The rules are pinned
// headless (unit/wreck.spec.ts); this is what the player sees. A debug read says
// what the view thinks and the canvas says what was laid down (docs/testing.md), so
// the proving ground's PILLBOX — GENMUD's record, field 12 = 25, so twenty-five
// points (`objects/name-table.md` § A record may carry its own health) — takes a
// TNT charge (fifty at the core) and the same look is drawn before and after. Then
// the same pillbox to a RIFLE BURST (#800, `objects/building-hits.md`): fifteen a
// round, so it stands after the first and goes with the second.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { press, release, swapMap, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { bankArrived, linesOver } from '../sound'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

const TNT = 37

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface WreckDebug {
  grenades(): { x: number; z: number }[]
  propDrawn(id: number): boolean
  paintEffects(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

const debugOf = (page: Page) => ({
  lobs: () =>
    page.evaluate(() => (window as unknown as { pow: { debug: WreckDebug } }).pow.debug.grenades().length),
  drawn: (id: number) =>
    page.evaluate((id) => (window as unknown as { pow: { debug: WreckDebug } }).pow.debug.propDrawn(id), id)
})

/**
 * A grid of pixels round the middle of a look at `at` from `eye`, world space,
 * drawn with the effects taken off — a blast's smoke is not what is checked.
 */
const look = (page: Page, eye: Spot, at: Spot): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: WreckDebug } }).pow
      const { width, height } = debug.lensFrom(eye, at)
      const step = Math.max(1, Math.floor(height * 0.01))
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
        }
      }
      debug.paintEffects(false)
      const pixels = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      return pixels
    },
    { eye, at }
  )

/** The share of two frames' spots that show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a TNT charge breaks the pillbox, and it is gone from the picture', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const debug = debugOf(page)
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  const box = boxOf(pillbox)
  expect(await debug.drawn(pillbox.id), 'the pillbox is not on the map to begin with').toBe(true)

  // A charge on its −x side, the pig facing it.
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), TNT)
  ).toBe(true)
  const beside = { x: box.x - box.halfX - 120, z: box.z }
  await warp(page, beside.x, beside.z, Math.PI / 2)
  // The press does nothing while the weapon is still coming out, and a second press
  // once the charge is down is refused, so this is a press until it lands
  // (e2e/002/fuse.spec.ts).
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return debug.lobs()
      },
      { timeout: 10_000, message: 'the charge to go down' }
    )
    .toBe(1)
  // Out of the charge's 2048 reach and out of the picture.
  await warp(page, beside.x - 3000, beside.z, Math.PI / 2)

  // World space, as the camera stands in it: the battle's root is a half turn
  // about x, so y and z negate (docs/facts/space-and-scale.md). From the +x side,
  // so the pillbox stands between the lens and the charge.
  const at = { x: box.x, y: -(box.top + box.bottom) / 2, z: -box.z }
  const eye = { x: at.x + 1200, y: at.y + 400, z: at.z }
  const before = await look(page, eye, at)

  // exe: 25 points (field 12) against TNT's 50 at the core — it goes, and the
  // record's art comes off the map with it (the finish, 0x43F660).
  await expect
    .poll(() => debug.drawn(pillbox.id), { timeout: 30_000, message: 'the pillbox never went' })
    .toBe(false)

  // On the canvas: the same look, where the pillbox stood, shows something else.
  const after = await look(page, eye, at)
  expect(differing(before, after), 'the pillbox is still in the picture').toBeGreaterThan(0.5)

  expect(app.errors()).toEqual([])
})

/** Every sound the battle has asked for, by its name in the bank. */
const heard = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.sounds()
  })

test('#800 R1, R2: a rifle burst breaks the pillbox on its second round, heard as I_BUILD', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const debug = debugOf(page)
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  await expect.poll(() => bankArrived(page), { message: "the battle's bank" }).toBe(true)
  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  const box = boxOf(pillbox)

  // Facing its −x side, past the 1536 its own blast reaches (0x43FF6E).
  const RIFLE_BURST = 8
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), RIFLE_BURST)
  ).toBe(true)
  await warp(page, box.x - box.halfX - 1800, box.z, Math.PI / 2)
  await weaponOut(page)
  await linesOver(page)
  await holdClock(page)
  const at = { x: box.x, y: -(box.top + box.bottom) / 2, z: -box.z }
  const eye = { x: at.x + 1200, y: at.y + 400, z: at.z }
  const before = await look(page, eye, at)

  const { length: quiet } = await heard(page)
  /** How many of these have been asked for since the clock was held. */
  const played = async (name: string): Promise<number> =>
    (await heard(page)).slice(quiet).filter((sound) => sound === name).length
  await press(page, 'fire')
  await advance(page, 40)
  await release(page, 'fire')
  await linesOver(page)
  await advanceUntil(page, 'the first round on it', async () => (await played('I_BUILD')) === 1, 15_000)
  // exe: 0x4C226C — fifteen of its twenty-five points (field 12).
  expect(await debug.drawn(pillbox.id), 'one round is not enough').toBe(true)
  await advance(page, 120)
  await page.screenshot({ path: test.info().outputPath('1-first-round.png') })
  await advanceUntil(page, 'the pillbox gone', async () => !(await debug.drawn(pillbox.id)))
  // exe: 0x438371 — a sound a round; 0x44070A..0x4407BA — the clang is a blast's.
  expect(await played('I_BUILD')).toBe(2)
  expect(await played('I_METAL')).toBe(0)
  await advance(page, 200)
  await page.screenshot({ path: test.info().outputPath('2-broken.png') })

  // On the canvas: the same look shows something else.
  const after = await look(page, eye, at)
  expect(differing(before, after), 'the pillbox is still in the picture').toBeGreaterThan(0.5)
  expect(app.errors()).toEqual([])
})
