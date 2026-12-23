// PHASE 002 (app) — A PIG THE POISON KILLS INSIDE A VEHICLE OR A BUILDING IS NOT
// IN THE PICTURE AGAIN, and the camera, the bang and the boots come at the
// mount's middle (#851).
//
// `[exe]` `damage/dying-inside.md` in the disasm repo: the draw loop passes a pig
// that died in a mount by, its shadow with it (0x44E43E..0x44E4FC), and its body
// lies at the mount's middle, which the turn-end pass cuts to (0x4A1AB9). The
// rules are pinned headless (unit/dyingInside.spec.ts); this is what the player
// sees.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the pigs and
// without them is the same where the body lies, looked at from inside the mount,
// so that its own walls are not between. A picture of each look is written to
// test-results/ for the reviewer to open; no assertion reads it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, skipTurn, tap, warp } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface InsideDebug {
  faces(): { id: number; name: string }[]
  /** `drawn` is the acting pig's: a dead one's too, until the turn is handed on. */
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
  wound(pig: number, points: number): void
  poison(pig: number): void
  shadows(): { of: number }[]
  remains(): number
  hurryTurn(seconds: number): void
  view(): string
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}
interface InsideWindow {
  pow: { debug: InsideDebug; hotseat(on: boolean): boolean }
}

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24
/** The poison's bite: a pig on as much or less dies of it (lib/game/poison.ts). */
const LAST_POINTS = 5

const look = (page: Page, pig: number): Promise<{ drawn: boolean; shadow: boolean; boots: number; view: string }> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as InsideWindow).pow
    return {
      drawn: debug.shelter().drawn,
      shadow: debug.shadows().some((one) => one.of === id),
      boots: debug.remains(),
      view: debug.view()
    }
  }, pig)

/** The share of a grid of pixels of a look at `at`, from close by, that the pigs
 * change. Scene world space, y up. `shown` puts the hidden pigs in the first of
 * the two pictures: what the look would find if the battle drew them. */
const pigsIn = (page: Page, at: Spot, shown = false): Promise<number> =>
  page.evaluate(
    ({ eye, at, same, shown }) => {
      const { debug } = (window as unknown as InsideWindow).pow
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let across = 1; across < 12; across++) {
        for (let down = 1; down < 12; down++) {
          spots.push([Math.floor((width * across) / 12), Math.floor((height * down) / 12)])
        }
      }
      // The frame as the battle drew it first: `paintPigs(true)` would show a pig
      // the battle hides. The next frame puts the rest back.
      if (shown) debug.paintPigs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      const changed = lit.filter(
        (pixel, i) =>
          Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2]) > same
      )
      return changed.length / spots.length
    },
    { eye: { x: at.x + 150, y: at.y + 60, z: at.z + 150 }, at, same: SAME, shown }
  )

/** The battle's own picture: a frame on, so that the lens of a look is off the canvas. */
const shot = async (page: Page, name: string): Promise<void> => {
  await advance(page, 40)
  const file = test.info().outputPath(name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, await page.screenshot())
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

for (const name of ['PILLBOX', 'TANK']) {
  test(`#851 R1, R2: a pig the poison kills inside a ${name} is not seen again, and its boots are left at the middle`, async ({
    app
  }) => {
    test.setTimeout(180_000)
    const { page } = app
    await openBattle(page, PROVING_GROUND)
    await page.evaluate(() => (window as unknown as InsideWindow).pow.hotseat(true))
    const mount = provingGroundObjects().find((one) => one.name === name)
    if (!mount) throw new Error(`the proving ground places no ${name}`)
    const box = boxOf(mount)
    const shelter = (): Promise<{ inside: number | null; doorway: number | null }> =>
      page.evaluate(() => (window as unknown as InsideWindow).pow.debug.shelter())

    // One of the other side goes in, on its last points and poisoned.
    await skipTurn(page)
    await beginTurn(page)
    const { pig: dier, health } = await hud(page)
    const id = await page.evaluate((named) => {
      const found = (window as unknown as InsideWindow).pow.debug.faces().find((face) => face.name === named)?.id
      if (found === undefined) throw new Error(`${named} is not drawn`)
      return found
    }, dier)
    const x = box.x - Math.cos(box.turn) * (box.halfX + 60)
    const z = box.z + Math.sin(box.turn) * (box.halfX + 60)
    await warp(page, x, z, Math.atan2(box.x - x, box.z - z))
    await expect.poll(async () => (await shelter()).doorway, { message: `the ${name} offered` }).toBe(mount.id)
    await tap(page, 'action')
    await expect.poll(async () => (await shelter()).inside, { timeout: 15_000, message: 'the pig in' }).toBe(mount.id)
    await page.evaluate(
      ({ pig, points }) => {
        const { debug } = (window as unknown as InsideWindow).pow
        debug.wound(pig, points)
        debug.poison(pig)
      },
      { pig: id, points: health - LAST_POINTS }
    )

    // Round to its next turn, at whose top the poison takes it.
    await holdClock(page)
    for (let turn = 0; turn < 12 && !((await hud(page)).pig === dier && turn > 0); turn++) {
      const { pig: before } = await hud(page)
      await page.evaluate(() => (window as unknown as InsideWindow).pow.debug.hurryTurn(0.1))
      await advanceUntil(page, 'the next turn', async () => (await hud(page)).pig !== before, 60_000)
      if ((await hud(page)).pig !== dier) await beginTurn(page)
    }
    expect(await hud(page), 'dead at the top of its turn').toMatchObject({ pig: dier, health: 0, starting: false })

    // The mount's middle, scene space: its body lies there (0x440124..0x44018D,
    // 0x49A5F2..0x49A64D).
    const middle: Spot = { x: box.x, y: -(box.top + box.bottom) / 2, z: -box.z }
    const unseen = async (when: string): Promise<void> => {
      expect(await look(page, id), when).toMatchObject({ drawn: false, shadow: false })
      expect(await pigsIn(page, middle), `${when}: in the picture`).toBe(0)
    }
    await unseen('just dead')
    expect(await pigsIn(page, middle, true), 'the look would find it').toBeGreaterThan(0.1)
    // The turn ends at once, and its pass cuts to it (0x4977A7).
    await advanceUntil(page, 'the camera on it', async () => (await look(page, id)).view === 'cut', 10_000)
    await advance(page, 400)
    await unseen('dying')
    await shot(page, `1-${name}-dying.png`)
    await advanceUntil(page, 'its boots', async () => (await look(page, id)).boots === 1, 15_000)
    await unseen('gone')
    await shot(page, `2-${name}-bang.png`)
    await advance(page, 1200)
    await shot(page, `3-${name}-after.png`)
    await letClockGo(page)
    expect(app.errors()).toEqual([])
  })
}
