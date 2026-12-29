// PHASE 002 (app) — A LIT DRUM'S FLASH AND ITS SPARKS WEAR THE ORIGINAL'S OWN PUFFS
// (#910).
//
// exe: effects/lit-drum.md in the disasm repo — the flash is two particles of type 0x13,
// the grey puff `ptp1` (0x486ED7), and a spark three of type 0x0C, the flame `ptp0`
// (0x486DD3), all ADDED to the picture (flags 0x5A, 0x489D9D). What they do, and when, is
// unit/pickupDamage.spec.ts; here the canvas is held to the sprites (e2e/puffLight.ts).
//
// A rifle's round is let go at one of ICEFLOW's drums from no hand, which lights it (exe:
// objects/pickup-damage.md). The clock is held: the battle is frozen on the flash, and
// again on a spark.

import { existsSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, puffArt, shareOffTheArt } from '../puffLight'
import type { Rgb, Spot } from '../puffLight'
import { loadMapObjects } from '../../src/main/assets'

type Page = import('@playwright/test').Page

const RIFLE = 7
/** A drum that is there from the start (`docs/facts/counted-crates.md`), on open, level
 * ground, nothing within 2000 of it: the flash is 3000 wide, and whatever stands in it
 * hides a part of it. */
const DRUM = { x: -8960, z: 6912 }
/** The round starts this far from the drum, along +z, which is the way it is sent. */
const BESIDE = 400

/** exe: 0x486EC3, 0x486DBF — each type's grey, five bits a channel, and brightness; the
 * look: how high over it the eye is, and how the light is read. */
const FLASH = { colour: [16, 16, 16] as Rgb, brightness: 0x10, art: 1, over: 5000, step: 5, least: 12 } as const
const SPARK = { colour: [20, 20, 20] as Rgb, brightness: 0x1f, art: 0, over: 260, step: 1, least: 12 } as const

/** A channel may be off by this many of 255, and this share of them by more: where the
 * ground or a wall stands in front of a puff. */
const WITHIN = 4
const SHARE = 0.05

interface Drawn extends Spot {
  colour: Rgb
  age: number
  width: number
}

const puffsUp = (page: Page, colour: Rgb): Promise<Drawn[]> =>
  page.evaluate((colour) => window.pow!.debug!.colouredPuffs().filter((one) => one.colour[0] === colour[0]), colour)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => void window.pow!.battle!.pause(wanted), wanted)

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'the suite has no .env: e2e/setup.ts writes it').toBe(true)
})

test('a lit drum flashes in ptp1 and throws sparks of ptp0', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', 'ICEFLOW.POG'))
  const drum = objects.find(({ name, x, z }) => name === 'DRUM' && x === DRUM.x && z === DRUM.z)
  if (drum === undefined) throw new Error('ICEFLOW places no drum there')

  await openBattle(page, 'ICEFLOW')
  await holdClock(page)
  expect(await puffsUp(page, FLASH.colour)).toEqual([])
  // A record's height is up-positive, the game's space down.
  const from = { x: drum.x, y: -drum.y, z: drum.z - BESIDE }
  expect(await page.evaluate(({ skill, from }) => window.pow!.debug!.looseRound(skill, from, 0), { skill: RIFLE, from })).toBe(true)

  for (const { what, kind } of [
    { what: 'flash', kind: FLASH },
    { what: 'spark', kind: SPARK }
  ]) {
    await advanceUntil(page, `the ${what} up`, async () => (await puffsUp(page, kind.colour)).length > 0)
    await pause(page, true)
    const own = await puffsUp(page, kind.colour)
    const at = { x: own[0].x, y: own[0].y, z: own[0].z }
    const eye = { x: at.x, y: at.y + kind.over, z: at.z + kind.over / 30 }
    await picture(page, eye, at, `drum-${what}.png`)
    // Whatever of the other is up is on the picture too.
    const worn = [FLASH, SPARK].map(async (one) =>
      (await puffsUp(page, one.colour)).map((puff) => ({
        ...puff,
        colour: drawnColour(one.colour, one.brightness, puff.age),
        art: puffArt(one.art)
      }))
    )
    const { share, said } = await shareOffTheArt(
      page,
      'paintColouredPuffs',
      (await Promise.all(worn)).flat(),
      { eye, at },
      // A spark is born up to 128 over or under the drum's middle (exe: 0x4650D4), so the
      // drum itself can stand between it and the eye.
      { step: kind.step, least: kind.least, within: WITHIN, without: [drum.id] }
    )
    console.log(`the ${what}: ${said}`)
    expect(share, `the ${what} is not its own art: ${said}`).toBeLessThanOrEqual(SHARE)
    await pause(page, false)
  }

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
