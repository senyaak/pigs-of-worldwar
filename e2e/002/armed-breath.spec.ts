// PHASE 002 (app) — A PIG THAT AIMS BREATHES, and the gun in its hands does not swing (#1918).
//
// `[exe]` `anim/bone-point.md` (the disasm repo), `_d3d.dll` 0x10011ABA..0x10011C40:
// the arms go by the aim's clip, and of the clip the legs play only where the body
// stands is in them. The standing clip 27 turns its hip by 4.9 degrees and back; the
// torso does not follow. In numbers, with no window: unit/aimTorso.spec.ts and
// e2e/000/birth-spots.spec.ts. Here the gun's own pixels, seen from straight above.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { chooseSkill, holding, tap, warp } from '../controller'
import { advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { picture } from '../picture'
import { CLIP_FPS } from '../../src/lib/game/clips'
import { ANIM } from '../../src/lib/game/locomotion'
import type { Point } from '../../src/lib/game/pose'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

/** Clip 27 whole, and where in it its hip is turned the furthest. */
const BREATH = 36 / CLIP_FPS
const FURTHEST = 18 / CLIP_FPS

/** The held clock on, to this far into a breath. */
const breathed = (page: Page, seconds: number): Promise<void> =>
  advanceUntil(page, `${seconds} into a breath`, async () => {
    const { clip, elapsed } = await page.evaluate(() => window.pow!.debug!.pose())
    return clip === ANIM.IDLE && Math.abs((elapsed % BREATH) - seconds) < 1 / CLIP_FPS
  })

/** Where the middle of the gun is on the canvas, seen from `eye`: of every pixel that
 * is another one without it, every second each way. */
const gunFrom = (page: Page, eye: Point, at: Point): Promise<{ x: number; y: number; pixels: number }> =>
  page.evaluate(
    ({ eye, at }) => {
      const debug = window.pow!.debug!
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) spots.push([x, y])
      const armed = debug.pixelsFrom(eye, at, spots)
      debug.paintHeld(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintHeld(true)
      const gun = spots.filter((_, k) => armed[k].some((channel, c) => Math.abs(channel - bare[k][c]) > 10))
      const middle = (axis: 0 | 1): number => gun.reduce((sum, spot) => sum + spot[axis], 0) / gun.length
      return { x: middle(0), y: middle(1), pixels: gun.length }
    },
    { eye, at }
  )

/** How many pixels a unit of the ground's plane is, at `at` seen from `eye`. */
const pixelsAUnit = (page: Page, eye: Point, at: Point): Promise<number> =>
  page.evaluate(
    ({ eye, at }) => {
      const { projection, height } = window.pow!.debug!.lensFrom(eye, at)
      return (projection[5] * height) / 2 / Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z)
    },
    { eye, at }
  )

test('R1: the rifle stays where it points while the pig that holds it breathes', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await page.evaluate((skill) => window.pow!.give!(skill), SKILL.RIFLE)).toBe(true)
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, SKILL.RIFLE), 'the rifle is not in the menu').toBe(true)
  await expect.poll(() => page.evaluate(() => window.pow!.debug!.heldWeapon()), { message: 'the rifle is drawn' }).not.toBeNull()
  await holdClock(page)
  const stood = await page.evaluate(() => window.pow!.debug!.currentPig())
  await warp(page, stood.x, stood.z, 0)

  await breathed(page, 0)
  const held = await page.evaluate(() => window.pow!.debug!.heldWeapon())
  if (held === null) throw new Error('nothing in the hand')
  const at = { x: held.x, y: held.y, z: held.z }
  // A hair off the plumb line, so that the look has an up of its own.
  const above = { x: at.x, y: at.y + 600, z: at.z + 1 }
  const front = { x: at.x + 250, y: at.y + 120, z: at.z + 450 }
  const scale = await pixelsAUnit(page, above, at)
  const first = await gunFrom(page, above, at)
  await picture(page, above, at, 'above-first.png')
  await picture(page, front, at, 'front-first.png')

  await breathed(page, FURTHEST)
  const turned = await gunFrom(page, above, at)
  await picture(page, above, at, 'above-turned.png')
  await picture(page, front, at, 'front-turned.png')

  expect(first.pixels, 'the gun is on the canvas').toBeGreaterThan(100)
  const moved = Math.hypot(turned.x - first.x, turned.y - first.y) / scale
  // A breath lifts it by 1.5; a hip of 4.9 degrees swung it by 10 and more.
  expect(moved, `the gun moved by ${moved} units`).toBeLessThan(2)
})
