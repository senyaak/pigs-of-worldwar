// PHASE 002 (app) — THE TARGETING VIEW DIMS THE SKY AND LIFTS THE HAZE (#722).
//
// `[exe]` `library/sky-fade.md` (the disasm repo): entering camera mode 9 the
// sky dome dims to black over 16 drawn frames and both fog distances move 7650
// further out (0x44E9F0, `afStartSkyFade`; the dll's flush 0x10003380..
// 0x10003463); leaving, both come back over 16 frames; the pause's flight,
// mode 7, changes none of it (no call, 0x49FAF9..0x49FC1D). The numbers are
// pinned headless in unit/skyFade.spec.ts; this is the canvas.
//
// A PAINT check (docs/testing.md): one fixed lens over CAMP, 3000 above the pig
// and looking level toward the map's middle, drawn in a frozen world (the real
// pause) at three moments — in the pause's flight before the view, with the
// view up and settled, and after it closed. Its top rows are sky only; its
// lower rows are ground about 10000 out, well into the haze (cold: from 1904
// world units, lib/game/sky.ts) and clear of it with the fog 7650 × 8 further
// out.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { holding, tap, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS, viewOf } from '../view'
import { skyFogFor } from '../../src/lib/game/sky'

const HOMING_MISSILE = 34

/** A whole fade, either way: 16 drawn frames (exe: library/sky-fade.md,
 * 0x100033A9..0x100033BC down, 0x100033EB..0x1000340B up), and a drawn frame is
 * a step of the battle, 40 ms (scale/frame-rate.md, 0x47FC49). */
const FADE_MS = 16 * EXE_FRAME_MS

/** A map with dark ground for the pale haze to show on — CAMP's hedges and
 * walls: the proving ground's flat snow is nearly the haze's own colour. */
const MAP = 'CAMP'

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

interface SkyDebug {
  currentPig(): { x: number; z: number }
  currentNodeY(): number
  carrying(): { skill: number }[]
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintPigs(live: boolean): void
}

interface Pow {
  debug: SkyDebug
  battle: { pause(wanted?: boolean): boolean }
  give(skill: number): boolean
}

/** What the lens shows: the sky's pixels and the far ground's. */
interface Picture {
  sky: Rgb[]
  ground: Rgb[]
}

/** The lens, frozen: the world paused, the pigs off the picture, and the pause
 * put back as it was found. */
const picture = (page: Page, eye: Spot, at: Spot): Promise<Picture> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug, battle } = (window as unknown as { pow: Pow }).pow
      battle.pause(true)
      const { width, height } = debug.lensFrom(eye, at)
      const row = (fraction: number): [number, number][] =>
        Array.from({ length: 9 }, (_, k) => [Math.floor((width * (k + 1)) / 10), Math.floor(height * fraction)])
      debug.paintPigs(false)
      const [sky, ground] = [row(0.06), row(0.8)].map((spots) => debug.pixelsFrom(eye, at, spots))
      debug.paintPigs(true)
      battle.pause(false)
      return { sky, ground }
    },
    { eye, at }
  )

/** Take `skill` out of the menu and stop there: `chooseSkill` runs on until the
 * weapon is drawn, and by then the view has been up for longer than a fade. */
async function takeFromMenu(page: Page, skill: number): Promise<void> {
  const cell = await page.evaluate(
    (skill) => (window as unknown as { pow: Pow }).pow.debug.carrying().findIndex((slot) => slot.skill === skill),
    skill
  )
  expect(cell, `${skill} is not in the menu`).toBeGreaterThanOrEqual(0)
  // exe: 0x492FFD — every opening puts the cursor on the first cell.
  await tap(page, 'skills')
  for (let step = 0; step < cell; step++) await tap(page, 'turnRight')
  await tap(page, 'fire')
  expect(await holding(page), `${skill} is in hand`).toBe(skill)
}

const brightness = ([r, g, b]: Rgb): number => r + g + b
const apart = (a: Rgb, b: readonly number[]): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the targeting view dims the sky to black and lifts the haze, and both come back', async ({ app }) => {
  const { page } = app
  await openBattle(page, MAP)
  const { pig, nodeY } = await page.evaluate(() => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    return { pig: debug.currentPig(), nodeY: debug.currentNodeY() }
  })
  // World space: the game's with y and z negated. 3000 over the pig, looking
  // level toward the middle of the map, where the ground goes on.
  const eye: Spot = { x: pig.x, y: -nodeY + 3000, z: -pig.z }
  const toward = Math.hypot(pig.x, pig.z)
  const at: Spot = { x: eye.x - (pig.x / toward) * 1000, y: eye.y, z: eye.z + (pig.z / toward) * 1000 }
  const fog = skyFogFor(MAP).color

  // The pause's flight first: it is mode 7, and mode 7 makes no call
  // (exe: library/sky-fade.md, 0x49FAF9..0x49FC1D) — as long in it as a whole
  // fade takes, and the sky is as painted.
  await holdClock(page)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.battle.pause(true))
  await advance(page, FADE_MS)
  const before = await picture(page, eye, at)
  expect(before.sky.filter((one) => brightness(one) > 60).length, 'the sky in the pause is painted').toBeGreaterThanOrEqual(8)
  await page.screenshot({ path: test.info().outputPath('views-sky-before.png') })

  // 34 in hand opens the targeting view (weapons/targeting.md, 0x493C6C).
  expect(await page.evaluate((skill) => (window as unknown as { pow: Pow }).pow.give(skill), HOMING_MISSILE)).toBe(true)
  await tap(page, 'action')
  expect(await holding(page), 'the hand emptied').toBeNull()
  await takeFromMenu(page, HOMING_MISSILE)
  await advanceUntil(page, 'the targeting view', async () => (await viewOf(page)) === 'target')
  await advance(page, FADE_MS)
  await page.screenshot({ path: test.info().outputPath('views-sky-target.png') })
  const up = await picture(page, eye, at)
  // exe: 0x1000841D..0x1000843C — the dome's art times grey 0: black.
  for (const one of up.sky) expect(brightness(one), 'the sky dimmed to black').toBeLessThanOrEqual(6)
  // exe: 0x100033C2..0x10003463 — both fog distances 7650 further out: the far
  // ground stands further from the haze's colour than it did.
  const cleared = up.ground.filter((one, k) => apart(one, fog) > apart(before.ground[k], fog) + 20)
  expect(cleared.length, 'the far ground came out of the haze').toBeGreaterThanOrEqual(7)

  // FIRE places the target and closes the view (0x4938C0..0x493A47); 16 frames
  // on, the sky and the haze are back (0x100033EB..0x1000340B).
  await weaponOut(page)
  await tap(page, 'fire')
  await advanceUntil(page, 'the targeting view closed', async () => (await viewOf(page)) !== 'target')
  await advance(page, FADE_MS)
  const after = await picture(page, eye, at)
  // The dome is centred on the camera, which stands elsewhere now, so the sky
  // is held to being painted again; the fog is the lens's own distance, so the
  // ground is held to what it was.
  expect(after.sky.filter((one) => brightness(one) > 60).length, 'the sky came back').toBeGreaterThanOrEqual(8)
  const hazed = after.ground.filter((one, k) => apart(one, before.ground[k]) <= 24)
  expect(hazed.length, 'the haze came back').toBeGreaterThanOrEqual(7)

  expect(app.errors()).toEqual([])
})
