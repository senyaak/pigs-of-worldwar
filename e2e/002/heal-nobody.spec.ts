// PHASE 002 (app) — HEALING HANDS LAID ON NOBODY, on the canvas (#341).
//
// `[exe]` `weapons/healing-hands.md` § From FIRE to the heal: pressing fire with
// 52 asks for the press view (0x469522) and, after the fuse, plays clip 78,
// before anybody is looked for; nobody in the 45° cone within 1024 is found out
// only when the hands land (0x47B894, its exit 0x47C6D2), and the clip plays on
// to its end. Then the camera goes back to the weapon in hand and the turn goes
// on (`weapons/fire/press-camera.md` § What each hands on to).
//
// The steps are counted headless (unit/healPress.spec.ts). This is what the
// player sees: the pig making its healing gesture in the middle of the press
// view's picture, with nobody there. A PAINT check (docs/testing.md): the
// picture's middle differs with the acting pig drawn and taken off, through the
// lens the camera itself stands at.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { holding, tap } from '../controller'
import { openBattle } from '../load'
import { HEAL_RANGE } from '../../src/lib/game/healing'
import { DUMMIES_AT, PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import { weaponOf } from '../../src/lib/game/weapons'

type Rgb = [number, number, number]

/** The picture's middle while the pig makes its gesture, with the pig drawn and
 * with it taken off. */
interface Look {
  shown: Rgb[]
  hidden: Rgb[]
}

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

const differing = ({ shown, hidden }: Look): number =>
  shown.filter((pixel, index) => pixel.reduce((off, c, k) => off + Math.abs(c - hidden[index][k]), 0) > SAME).length /
  shown.length

const view = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.view()
  })

/** Wait in the page for the press view's lens to come to rest with the pig in
 * `clip`, and look through it there and then. Both last under three seconds, so
 * a poll from the test could step over them. */
const lookAtTheGesture = (page: Page, clip: number): Promise<Look> =>
  page.evaluate(
    (clip) =>
      new Promise<Look>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug) throw new Error('no battle scene is up')
        const { debug } = pow
        // The fuse and the clip are 84 frames, 3.4 s (lib/game/pressView.ts).
        const deadline = performance.now() + 5000
        let last = debug.camera()
        const sample = (): void => {
          const eye = debug.camera()
          const moved = Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z)
          last = eye
          const posed = debug.pose().clip
          if (debug.view() === 'press' && posed === clip && moved < 0.5) {
            const facing = debug.facing()
            const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
            const { width, height } = debug.lensFrom(eye, at)
            const step = Math.max(1, Math.floor(height * 0.01))
            const spots = Array.from({ length: 25 }, (_, index): [number, number] => [
              Math.floor(width / 2) + ((index % 5) - 2) * step,
              Math.floor(height / 2) + (Math.floor(index / 5) - 2) * step
            ])
            const shown = debug.pixelsFrom(eye, at, spots)
            debug.paintActing(false)
            const hidden = debug.pixelsFrom(eye, at, spots)
            debug.paintActing(true)
            resolve({ shown, hidden })
          } else if (performance.now() >= deadline) {
            reject(new Error(`no gesture under the press view: the view is ${debug.view()}, the pig's clip ${posed}`))
          } else {
            requestAnimationFrame(sample)
          }
        }
        requestAnimationFrame(sample)
      }),
    clip
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1: healing hands laid on nobody: the pig makes its gesture in the press view, and keeps the turn', async ({ app }) => {
  const { page } = app
  // The pig alone at the head of the strip, the nearest dummy out of reach.
  // exe: weapons/healing-hands.md, 0x47B8CA — a pig 1024 off is never taken.
  expect(DUMMIES_AT[0].x - PIG_AT.x).toBeGreaterThan(HEAL_RANGE)
  await openBattle(page, PROVING_GROUND)
  await page.evaluate((skill) => {
    const { pow } = window
    if (!pow || !pow.give) throw new Error('no battle scene is up')
    if (!pow.give(skill, 1)) throw new Error('the skill was not given')
  }, SKILL.HEALING_HANDS)
  await expect.poll(() => holding(page)).toBe(SKILL.HEALING_HANDS)

  // The press does nothing while the hands are still being got out, so it is a
  // press until the press view has the camera.
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return view(page)
      },
      { timeout: 10_000, message: 'the press view to take the camera' }
    )
    .toBe('press')

  // exe: weapons/healing-hands.md § The record, 0x4D8360 — clip 78.
  const look = await lookAtTheGesture(page, weaponOf(SKILL.HEALING_HANDS).attackClip)
  await page.screenshot({ path: test.info().outputPath('hands-on-nobody.png') })
  expect(differing(look), 'the pig is not in the middle of the canvas').toBeGreaterThan(0.5)

  // exe: weapons/fire/press-camera.md § What each hands on to — at the clip's
  // end the camera goes back to the weapon in hand, 0x49475E…
  await expect.poll(() => view(page), { timeout: 5000, message: 'the press view to let the camera go' }).not.toBe('press')
  await page.screenshot({ path: test.info().outputPath('after-the-gesture.png') })
  // …and with the one round it had not spent, 52 is still in hand
  // (weapons/healing-hands.md § After the gesture).
  expect(await holding(page)).toBe(SKILL.HEALING_HANDS)

  expect(app.errors()).toEqual([])
})
