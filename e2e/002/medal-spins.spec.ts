// PHASE 002 — A PROMOTION POINT IS SEEN TO TURN AND TO BOB (#1654).
//
// `[exe]` `objects/pickup-height.md` § The height, `movement/turned-bodies.md` § The other
// classes, in the disasm repo. Every number is unit/medalSpins.spec.ts's. Here is what only
// the whole battle can show, on LIBERATE, whose medal lies there from the first frame: the
// mesh stands and turns as the battle has it, and the picture has it up where it was not,
// and no longer where it was.
//
// A PAINT check (docs/testing.md) on the held clock: the same frame with the medal and
// without it. Its art has three upright wings round a pillar, feathers with gaps between,
// one of them along the model's +x: out to 239 of its middle, up to 194 over it.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { withAndWithout, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { PickupModel } from '../../src/lib/game/pickupModel'
import type { DrawnHull } from '../../src/renderer/src/three/debug'

/** One exe frame of the held clock (`scale/frame-rate.md`, 0x48F02B). */
const FRAME_MS = 40
/** What it rises (`objects/pickup-height.md`). */
const RISE = 75
/** A whole cycle's frames, and time enough to come to any place in it. */
const CYCLE_MS = 201 * FRAME_MS
/** Half the side of the square looked at on a wing. */
const LOOK = 20

const drawn = async (page: Page, id: MapObject['id']): Promise<DrawnHull> => {
  const hull = await page.evaluate(
    (id) => (window as unknown as { pow: { debug: { hull(id: number): DrawnHull | null } } }).pow.debug.hull(id),
    id
  )
  if (hull === null) throw new Error(`the medal ${id} is not drawn`)
  return hull
}

/** The angle between two of its +x ends, in 4096ths of a circle. */
const turned = ({ along: a }: DrawnHull, { along: b }: DrawnHull): number =>
  (Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) / (2 * Math.PI)) * 4096

/** A point of its +x wing, 160 out and `up` over its middle, game space. */
const onWing = ({ centre, along }: DrawnHull, up: number): Spot => ({
  x: centre.x + along.x * 160,
  y: centre.y - up,
  z: centre.z + along.z * 160
})

/** How much of the picture round `at` is the medal's, looked at square to the wing as
 * `medal` has it and a little from over it. */
const share = async (page: Page, id: MapObject['id'], medal: DrawnHull, at: Spot): Promise<number> => {
  const eye = { x: at.x + medal.across.x * 700, y: at.y - 200, z: at.z + medal.across.z * 700 }
  const { changed, spots } = await withAndWithout(page, world(eye), world(at), id, 2 * LOOK)
  return changed / spots
}

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'run e2e/000/foundation.spec.ts first').toBe(true)
})

test('LIBERATE: the promotion point turns slowly, rises 75 and turns fast', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const record = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'LIBERATE.POG'))).find((one) => one.name === PickupModel.Medal)
  if (record === undefined) throw new Error('LIBERATE places no promotion point')
  const { id } = record
  await openBattle(page, 'LIBERATE')
  await holdClock(page)

  const height = async (): Promise<number> => (await drawn(page, id)).centre.y
  const first = await drawn(page, id)
  const aside = { x: first.centre.x + 900, y: first.centre.y - 250, z: first.centre.z + 500 }
  const photograph = (name: string): Promise<void> => picture(page, world(aside), world(first.centre), name)

  // Up, and down again: where it lies is then known, and where in its cycle it is.
  let rest = await height()
  await advanceUntil(page, 'the medal up', async () => {
    const now = await height()
    rest = Math.max(rest, now)
    return rest - now > RISE - 0.001
  }, 2 * CYCLE_MS)
  const top = await height()
  await advanceUntil(page, 'the medal down', async () => (await height()) - top > RISE - 0.001, CYCLE_MS)
  // exe: 0x464DBD, 0x464E17 — 25 steps more, and it turns its slowest for 51.
  await advance(page, 30 * FRAME_MS)

  const low = await drawn(page, id)
  await photograph('medal-low.png')
  expect(await share(page, id, low, onWing(low, 155)), 'its wing is not in the picture').toBeGreaterThan(0.25)
  expect(await share(page, id, low, onWing(low, 194 + 40)), 'something is over its wing').toBe(0)

  await advance(page, 10 * FRAME_MS)
  const on = await drawn(page, id)
  await photograph('medal-turned.png')
  // exe: 0x464572 — 64 of 4096 a step, about the vertical, at one height.
  expect(turned(low, on)).toBeCloseTo(10 * 64, 1)
  expect(on.along.y).toBeCloseTo(0, 6)
  expect(on.centre.y).toBeCloseTo(low.centre.y, 6)
  expect(await share(page, id, on, onWing(on, 155)), 'its wing is not where it has turned to').toBeGreaterThan(0.25)
  expect(await share(page, id, low, onWing(low, 155)), 'its wing is still where it was').toBe(0)

  await advanceUntil(page, 'the medal up again', async () => low.centre.y - (await height()) > RISE - 0.001, CYCLE_MS)
  // Past the step its turn has still been gaining in.
  await advance(page, 2 * FRAME_MS)
  const high = await drawn(page, id)
  await photograph('medal-high.png')
  // exe: 0x464D82..0x464E06 — 75 up.
  expect(low.centre.y - high.centre.y).toBeCloseTo(RISE, 6)
  // The same height that had nothing in it, 40 over the top of its wing as it lay.
  expect(await share(page, id, high, { ...onWing(high, 0), y: low.centre.y - 194 - 40 }), 'its wing has not risen').toBeGreaterThan(0.25)

  await advance(page, 5 * FRAME_MS)
  const fast = await drawn(page, id)
  // exe: 0x464D50 — 64 and fifty times 6.
  expect(turned(high, fast)).toBeCloseTo(5 * 364, 1)
  expect(fast.centre.y).toBeCloseTo(high.centre.y, 6)
  expect(app.errors()).toEqual([])
})
