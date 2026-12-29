// PHASE 002 (app) — THE MUZZLE EFFECTS ARE ON THE CANVAS, IN THE ORIGINAL'S OWN PUFFS
// (#1695).
//
// exe: effects/muzzle.md in the disasm repo — the flames of 7, 8 and 0x0C wear `ptp0`
// (0x486D6D, 0x486D93, 0x486DFA) and the smoke of 9 `ptp1` (0x486E20), all grey (16, 16,
// 16) at brightness 0x10 and ADDED to the picture (flags 0x5A, 0x489D9D). Which shot makes
// which, where, and what each does is unit/muzzleFlash.spec.ts; here the canvas is held to
// the sprites (e2e/puffLight.ts).
//
// A pig fires one gun of each on the proving ground's open strip. The clock is held, the
// battle frozen with the effect well up, and one look at it from the side is drawn with it
// and without.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { beginTurn, press, release, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, noWeather, puffArt, shareOffTheArt } from '../puffLight'
import type { Rgb, Spot } from '../puffLight'
import { PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page

/** A gun for each effect; how many of its particles are up when the battle is frozen, and
 * how long after, how long its fire key is held, of the held clock, and which puff it
 * wears. The smoke is all up at once, with the pellets still in it: a picture later they
 * are out. */
const GUNS = [
  { name: '7 RIFLE', skill: 7, effect: 7, up: 12, after: 0, held: 40, art: 0 },
  { name: '9 MACHINE GUN', skill: 9, effect: 8, up: 20, after: 0, held: 40, art: 0 },
  { name: '12 SHOTGUN', skill: 12, effect: 9, up: 4, after: 50, held: 40, art: 1 },
  { name: '29 BAZOOKA', skill: 29, effect: 0x0c, up: 12, after: 0, held: 700, art: 0 }
] as const

/** Well behind the row of crates (docs/facts/proving-ground.md): nothing near, facing +z. */
const OPEN = { x: PIG_AT.x - 3000, z: PIG_AT.z }

const GREY: Rgb = [16, 16, 16]
const BRIGHTNESS = 0x10
/** How far aside the eye stands. */
const ASIDE = 900
/** A channel may be off by this many of 255, and this share of them by more: each of a
 * dozen puffs over one pixel is made a whole byte. */
const WITHIN = 4
const SHARE = 0.05

const puffsUp = (page: Page) => page.evaluate(() => window.pow!.debug!.colouredPuffs().filter((one) => one.width > 0))

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => void window.pow!.battle!.pause(wanted), wanted)

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'the suite has no .env: e2e/setup.ts writes it').toBe(true)
})

for (const { name, skill, effect, up, after, held, art } of GUNS) {
  test(`#1695: the muzzle effect of ${name} is drawn in ptp${art}`, async ({ app }) => {
    test.setTimeout(90_000)
    const { page } = app
    await openBattle(page, PROVING_GROUND)
    await noWeather(page)
    await beginTurn(page)
    await warp(page, OPEN.x, OPEN.z, 0)
    await page.evaluate((skill) => void window.pow!.give!(skill), skill)
    await weaponOut(page)
    await holdClock(page)
    await advanceUntil(page, 'nothing else lit', async () => (await puffsUp(page)).length === 0)

    await press(page, 'fire')
    await advance(page, held)
    await release(page, 'fire')
    await advanceUntil(page, `${up} particles of it up`, async () => (await puffsUp(page)).length >= up)
    if (after > 0) await advance(page, after)
    await pause(page, true)
    const drawn = await puffsUp(page)
    const mean = (of: (one: Spot) => number): number => drawn.reduce((sum, one) => sum + of(one), 0) / drawn.length
    const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
    const eye = { x: at.x - ASIDE, y: at.y + 60, z: at.z - 40 }
    await picture(page, eye, at, `muzzle-${effect}.png`)
    // …and as the player sees it, for whoever looks.
    await page.screenshot({ path: test.info().outputPath(`muzzle-${effect}-play.png`) })
    const { share, said } = await shareOffTheArt(
      page,
      'paintColouredPuffs',
      drawn.map((puff) => ({ ...puff, colour: drawnColour(GREY, BRIGHTNESS, puff.age), art: puffArt(art) })),
      { eye, at },
      // The muzzle is a pig's height up, so a large flame reaches the ground.
      { step: 3, least: 12, within: WITHIN, upperOnly: true }
    )
    console.log(`${name}: ${said}`)
    expect(share, `it is not its own art: ${said}`).toBeLessThanOrEqual(SHARE)

    await pause(page, false)
    await advanceUntil(page, 'it is over', async () => (await puffsUp(page)).length === 0, 10_000)
    await letClockGo(page)
    expect(app.errors()).toEqual([])
  })
}
