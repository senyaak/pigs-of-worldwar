// PHASE 002 (app) — #720: WHERE THE CAMERA IS ONCE A SHOT IS OVER, on the canvas.
//
// `[exe]` (the disasm repo): a pistol's round that hits a pig cuts to it, 1000 out
// along the way it faces (`weapons/fire/hit-camera.md`, 0x47897C..0x4789AA); a
// grenade the camera rode ends in the follow camera, which stands where the ride
// left it when nobody is thrown (`weapons/blast-marker-by-kind.md`,
// 0x435814..0x435886). Every gun and every kind of shot is pinned headless
// (unit/hitCamera.spec.ts, unit/shotCamera.spec.ts); this is what the player sees.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { DUMMIES_AT, PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import { expect, test } from '../app'
import { beginTurn, press, release, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { EXE_FRAME_MS, viewOf } from '../view'

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

interface ShotEndDebug {
  camera(): Spot
  facing(): Spot
  nodeAt(id: number): Spot | null
  grenades(): Spot[]
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintPigs(live: boolean): void
}
interface ShotEndWindow {
  pow: { debug: ShotEndDebug; give(skill: number): boolean }
}

const PISTOL = 6
/** Down the strip, +x, where the dummies stand in a row. */
const DOWN_THE_STRIP = Math.PI / 2
/** The first dummy's id: after the one pig of ours. */
const DUMMY = 1
/** How far apart two pixels may be, over the three channels, and still be the same
 * thing drawn. */
const SAME = 24

const give = async (page: Page, skill: number): Promise<void> => {
  expect(await page.evaluate((one) => (window as unknown as ShotEndWindow).pow.give(one), skill)).toBe(true)
}

const lensAt = (page: Page): Promise<Spot> =>
  page.evaluate(() => (window as unknown as ShotEndWindow).pow.debug.camera())

/** The share of the middle of the picture, through the lens as it stands, that the
 * pigs change. */
const pigsInTheMiddle = (page: Page): Promise<number> =>
  page.evaluate((same) => {
    const { debug } = (window as unknown as ShotEndWindow).pow
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.01))
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let down = -2; down <= 2; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    debug.paintPigs(false)
    const bare = debug.pixelsFrom(eye, at, spots)
    debug.paintPigs(true)
    const lit = debug.pixelsFrom(eye, at, spots)
    const changed = lit.filter(
      (pixel, i) =>
        Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2]) > same
    )
    return changed.length / spots.length
  }, SAME)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#720 R2: a pistol round into a dummy cuts to it, and the view goes with it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  const [dummy] = DUMMIES_AT
  await warp(page, dummy.x - 1500, dummy.z, DOWN_THE_STRIP)
  await give(page, PISTOL)
  await weaponOut(page)
  await holdClock(page)
  await press(page, 'fire')
  await advance(page, EXE_FRAME_MS)
  await release(page, 'fire')

  await advanceUntil(page, 'the cut to the dummy hit', async () => (await viewOf(page)) === 'cut')
  const node = (): Promise<Spot | null> =>
    page.evaluate((id) => (window as unknown as ShotEndWindow).pow.debug.nodeAt(id), DUMMY)
  // exe: 0x4A1AAE..0x4A1C8D — cut to afresh every frame, so it keeps its 1000 out
  // on the flat from a pig that is being knocked back.
  for (let frame = 0; frame < 10; frame++) {
    await advance(page, EXE_FRAME_MS)
    expect(await viewOf(page)).toBe('cut')
    const at = await node()
    if (at === null) throw new Error('the dummy is not drawn')
    const eye = await lensAt(page)
    // World space is the game's with y and z negated.
    expect(Math.hypot(eye.x - at.x, -eye.z - at.z), `frame ${frame}`).toBeGreaterThan(960)
    expect(Math.hypot(eye.x - at.x, -eye.z - at.z), `frame ${frame}`).toBeLessThan(1040)
  }
  await page.screenshot({ path: test.info().outputPath('pistol-hit.png') })
  expect(await pigsInTheMiddle(page), 'the dummy is not in the middle of the picture').toBeGreaterThan(0.5)
  expect(app.errors()).toEqual([])
})

test('#720 R1: a grenade ridden to its burst leaves the view standing where it was', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  // Away from the dummies, so that the blast throws nobody.
  await warp(page, PIG_AT.x, PIG_AT.z, -DOWN_THE_STRIP)
  await give(page, SKILL.GRENADE)
  await weaponOut(page)
  await holdClock(page)
  await chargeAndFire(page, 26 * GAUGE_STEP)

  const flying = (): Promise<number> =>
    page.evaluate(() => (window as unknown as ShotEndWindow).pow.debug.grenades().length)
  await advanceUntil(page, 'the grenade thrown', async () => (await flying()) > 0)
  let ridden = await lensAt(page)
  await advanceUntil(
    page,
    'the burst',
    async () => {
      if ((await viewOf(page)) === 'blast') return true
      ridden = await lensAt(page)
      return false
    },
    15_000
  )
  let reach = 100
  for (let frame = 0; frame < 12; frame++) {
    const eye = await lensAt(page)
    expect(await viewOf(page)).toBe('blast')
    // exe: 0x4A1452..0x4A145F — the marker dropped on its first pass and nobody
    // thrown, nothing is written: where the ride's last frame stood, but for the
    // bang's shake: up to 100 an axis, two less a frame (0x4A0520, 0x49FEA0), and
    // each goes on from the last (weapons/fire/shake-by-view.md, 0x4A1330).
    reach += 100 - 2 * frame
    const off = Math.max(Math.abs(eye.x - ridden.x), Math.abs(eye.y - ridden.y), Math.abs(eye.z - ridden.z))
    expect(off, `frame ${frame}`).toBeLessThan(reach)
    await advance(page, EXE_FRAME_MS)
  }
  await page.screenshot({ path: test.info().outputPath('grenade-over.png') })
  expect(app.errors()).toEqual([])
})
