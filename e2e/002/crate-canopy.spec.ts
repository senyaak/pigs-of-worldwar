// PHASE 002 (app) — A CRATE'S CANOPY LASTS 45 FRAMES, in the app (#932): it comes
// down under it, then with nothing over it, and lies on the ground.
//
// `[exe]` `weapons/jetpack-shove-airborne.md` § 3 (the disasm repo): 0x464501,
// 0x466152, 0x464D18 → 0x466170. The numbers are pinned headless
// (unit/crateCanopy.spec.ts); this is what the player sees.
//
// The crate is the training ground's own: its first dummy knocked down drops the
// rifle in (002/strike.spec.ts). A PAINT check (docs/testing.md) on the held clock:
// the same frame drawn with the crate and without it differs where the canopy hangs
// over it while it has one, and does not once it is gone. A picture of each look is
// written to test-results/ for the reviewer to open; no assertion reads it.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, chooseSkill, press, warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { cloudOf, packSmoke } from '../packSmoke'
import type { Cloud } from '../packSmoke'
import { picture, withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { parsePog } from '../../src/lib/formats/pog'
import { DARK_MOTES, DARK_PUFF_ID } from '../../src/lib/game/darkPuff'
import { pickupsOf } from '../../src/lib/game/pickups'
import { restingPlaceOf } from '../../src/lib/game/scenery'
import { SKILL } from '../../src/lib/game/skills'
import { targetsOf } from '../../src/lib/game/targets'

interface Debug {
  carrying(): { skill: number }[]
  script(): { falling: number }
  smoke(): number
  props(): { at: { name: string; x: number; y: number; z: number; visible: boolean }[] }
}

/** One exe frame of the held clock (`scale/frame-rate.md`, 0x48F02B). */
const FRAME_MS = 40
/** CRATE1's half-height (`objects/pickup-height.md`). */
const HALF = 96
/** Into the cloth of `WE_PARA` over the crate's own point: its top is 1994 model
 * units up, half that in the world (three/parachute.ts). */
const CLOTH = 850

const falling = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.script().falling)

const smoke = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.smoke())

/** The motes of effect 6 as drawn, world space (three/packSmokeArt.ts). */
const puff = async (page: Page): Promise<Cloud | null> => cloudOf(await packSmoke(page), [DARK_PUFF_ID])

/** Where the CRATE1 at (x, z) is drawn, game space. */
const drawnAt = async (page: Page, at: { x: number; z: number }): Promise<Spot> => {
  const found = await page.evaluate(
    (at) =>
      (window as unknown as { pow: { debug: Debug } }).pow.debug
        .props()
        .at.find((one) => one.name === 'CRATE1' && one.visible && Math.hypot(one.x - at.x, one.z - at.z) < 2) ?? null,
    at
  )
  if (found === null) throw new Error('the crate is not drawn')
  return { x: found.x, y: found.y, z: found.z }
}

/** From which side it is looked at, world space: far enough for the canopy to fit. */
const eyeOn = (at: Spot): Spot => ({ x: at.x - 2600, y: at.y + 300, z: at.z })

/** Of the spots `up` over the crate, how many are the crate's own: its canopy's. */
const share = async (page: Page, crate: Spot, id: number, up: number): Promise<number> => {
  const at = world({ ...crate, y: crate.y - up })
  const seen = await withAndWithout(page, eyeOn(at), at, id, HALF)
  return seen.changed / seen.spots
}

const photograph = (page: Page, crate: Spot, name: string): Promise<void> => {
  const at = world({ ...crate, y: crate.y - CLOTH / 2 })
  return picture(page, eyeOn(at), at, `crate-canopy/${name}.png`)
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#932 R1, R2: a dropped crate has a canopy for 45 frames, falls on without one, and lies on its spot', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const camp = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
  const holding = (skill: number) => {
    const found = pickupsOf(camp).find((one) => one.skill === skill)
    if (!found) throw new Error(`CAMP carries no crate of ${skill}`)
    return found
  }
  const bayonet = holding(SKILL.BAYONET)
  const rifle = holding(SKILL.RIFLE)

  await openBattle(page)
  await warp(page, bayonet.x, bayonet.z, 0)
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.carrying().map((slot) => slot.skill))
    )
    .toContain(SKILL.BAYONET)
  expect(await chooseSkill(page, SKILL.BAYONET)).toBe(true)
  const [dummy] = targetsOf(camp)
  await warp(page, dummy.x, dummy.z - 220, 0)
  await beginTurn(page)

  await holdClock(page)
  await press(page, 'fire')
  await advanceUntil(page, 'the rifle on its way down', async () => (await falling(page)) > 0, 20_000)

  // exe: 0x464501, 0x466152 — 45 frames; looked at a frame before and one after.
  await advance(page, 43 * FRAME_MS)
  const under = await drawnAt(page, rifle)
  await photograph(page, under, 'under-canopy')
  expect(await share(page, under, rifle.id, CLOTH), 'the canopy over the crate').toBeGreaterThan(1 / 2)
  expect(await share(page, under, rifle.id, 0), 'the crate under it').toBeGreaterThan(1 / 8)
  expect(await smoke(page)).toBe(0)

  await advance(page, 3 * FRAME_MS)
  const bare = await drawnAt(page, rifle)
  await photograph(page, bare, 'canopy-gone')
  expect(await share(page, bare, rifle.id, CLOTH), 'nothing over the crate').toBe(0)
  expect(await share(page, bare, rifle.id, 0), 'the crate still falling').toBeGreaterThan(1 / 8)
  const record = camp.find((one) => one.id === rifle.id)
  if (!record) throw new Error('the crate has no record')
  const rest = restingPlaceOf(record).y
  expect(rest - bare.y, 'still high up').toBeGreaterThan(1500)

  // exe: 0x48D909 — the canopy bursts as a breakable does, effect 0x3E: row 0's
  // fourteen puffs by its fourth frame (lib/game/effects.ts, `ROW_ZERO`).
  await advance(page, 4 * FRAME_MS)
  await photograph(page, bare, 'burst')
  expect(await smoke(page)).toBe(14)
  expect(await puff(page)).toBeNull()

  await advanceUntil(page, 'the crate down', async () => (await falling(page)) === 0)
  await advance(page, FRAME_MS)
  const down = await drawnAt(page, rifle)
  // exe: 0x4663CD — effect 6 at the crate on its first touch, the ground's here: five
  // particles on the one point (lib/game/darkPuff.ts).
  const landed = await puff(page)
  if (landed === null) throw new Error('no puff on the ground')
  const spot = world(down)
  expect(landed.count).toBe(DARK_MOTES)
  expect(Math.hypot(landed.x - spot.x, landed.y - spot.y, landed.z - spot.z)).toBeLessThan(HALF)
  await photograph(page, down, 'landed')
  expect(down.y).toBeCloseTo(rest, 3)
  expect(await share(page, down, rifle.id, CLOTH), 'nothing over it on the ground').toBe(0)
  expect(await share(page, down, rifle.id, 0), 'the crate on the ground').toBeGreaterThan(1 / 8)

  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
