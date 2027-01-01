// PHASE 002 (app) — A RING SHOWS ONE SIDE OF ITSELF: A BLOW'S TO AN EYE UNDER IT, AND
// THE SWORD'S SECOND, ONCE IT HAS TURNED OUT PAST ITS POINT, TO AN EYE OVER IT.
//
// exe: effects/ring.md § Only one side of it is drawn — the band's corners are laid the
// other way round from the ground shadow's (0x48A296..0x48A37D against
// 0x44EF7E..0x44F05B), and the library drops every triangle whose corners turn
// counter-clockwise on the screen (_d3d.dll 0x10006404). So a ring is seen from below
// while its radius is above its width, and from above once the radius is under 0: the
// sword's second is there from its 18th frame on.
//
// unit/ringMesh.spec.ts pins it triangle by triangle; here the canvas is read, on the
// proving ground, from over the ring and from under it with the same reading, the battle
// frozen. The sword's second ring is its own control: the side that shows nothing early
// shows the whole band later. The map — ground, water and sky — is
// taken out of both looks: from under it it would hide the ring, and a floor as pale as
// snow is at white already.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, swapMap, tap, warp, weaponOut } from '../controller'
import { advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { Side, litFrom, ringOf } from '../ringLight'
import type { Rgb, Ring } from '../ringLight'
import { hitEffectOf } from '../../src/lib/game/effects'
import { DUMMIES_AT } from '../../src/lib/game/provingGround'

const SWORD = 4

/** Inside the sword's reach (e2e/002/bayonet-ring.spec.ts). */
const ARMS_LENGTH = 180

/** Spots of the 64 that must show the band: it goes the whole way round (effects/ring.md),
 * but the swinger stands in the ring's middle and hides some. */
const BAND_FLOOR = 48

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("R2 (#1731): a sword's second ring is on the canvas from below alone, and later from above alone", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), SWORD)
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(SWORD)
  await weaponOut(page)
  const [dummy] = DUMMIES_AT
  await warp(page, dummy.x, dummy.z - ARMS_LENGTH, 0)
  await beginTurn(page)

  // exe: effects/melee-and-breaking.md, row 0x0C — stages F, G and H are (10,7,15),
  // (11,6,15) and (11,6,15).
  const colour: Rgb = [11, 6, 15]
  const hit = hitEffectOf(SWORD)
  if (hit === null) throw new Error('the sword throws no effect')
  expect(hit.rings.map((one) => one.colour)).toEqual([[10, 7, 15], colour, colour])

  await holdClock(page)
  await tap(page, 'fire')
  const second = async (): Promise<Ring> => (await ringOf(page, colour)) ?? { radius: 0, width: 0 }
  await advanceUntil(page, "the sword's second ring grown", async () => (await second()).radius >= 150)
  const early = await second()
  expect(early.radius, 'the band is all on its own side yet').toBeGreaterThan(early.width)
  expect(await litFrom(page, colour, Side.Under), 'a young ring from below').toBeGreaterThanOrEqual(BAND_FLOOR)
  expect(await litFrom(page, colour, Side.Over), 'a young ring from above').toBe(0)

  // The sword's other two are gone by here, and this one is out at 650 and more.
  await advanceUntil(page, "the sword's second ring turned out past its point", async () => (await second()).radius <= -650)
  expect(await litFrom(page, colour, Side.Over), 'the turned ring from above').toBeGreaterThanOrEqual(BAND_FLOOR)
  expect(await litFrom(page, colour, Side.Under), 'the turned ring from below').toBe(0)

  expect(app.errors()).toEqual([])
})
