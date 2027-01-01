// PHASE 002 (app) — THE SWAY IN THE PICTURE (#1862): down the rifle cam with no key
// but AIM // LOOK held, the view itself moves.
//
// `[exe]`, the disasm repo: `weapons/fire/sights-sway.md`, 0x495470. Its steps are
// unit/sway.spec.ts, whom it moves unit/swayBattle.spec.ts, the shot under the cross
// e2e/000/rifle-eye.spec.ts, and the cross staying in the middle
// e2e/002/sights-overlay.spec.ts; this reads the canvas.

import { expect, test } from '../app'
import { chooseSkill, holding, press, release, tap } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { drawnIn } from '../view'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

/** Inside the sights' round hole, 190 open (`library/sights-art.md`). */
const REACH = 120
const SECONDS = 4

for (const [name, skill] of [
  ['the RIFLE', SKILL.RIFLE],
  ['the SNIPER RIFLE', SKILL.SNIPER_RIFLE]
] as const) {
  test(`R1 R2 down ${name} the picture sways with no key pressed`, async ({ app }) => {
    const { page } = app
    await openBattle(page, PROVING_GROUND)
    expect(await page.evaluate((given) => window.pow!.give!(given), skill)).toBe(true)
    await tap(page, 'action')
    await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
    expect(await chooseSkill(page, skill), `${name} is not in the menu`).toBe(true)
    await holdClock(page)
    await press(page, 'aimMode')
    try {
      await drawnIn(page, 'scope')
      const shot = (when: string): Promise<Buffer> => page.screenshot({ path: test.info().outputPath(`sway-${when}.png`) })
      const facing = (): Promise<{ x: number; y: number; z: number }> => page.evaluate(() => window.pow!.debug!.facing())
      await shot('up')
      const ways = [await facing()]
      for (let second = 1; second <= SECONDS; second++) {
        await advance(page, 1000)
        ways.push(await facing())
      }
      await shot(`after-${SECONDS}s`)
      // A walk at random may stand where it stood a second ago, or at its start, so
      // what is held against the first way is the one furthest from it.
      const [first] = ways
      const away = (way: typeof first): number => Math.hypot(way.x - first.x, way.y - first.y, way.z - first.z)
      const furthest = ways.reduce((far, way) => (away(way) > away(far) ? way : far))
      expect(away(furthest), 'the view never moved').toBeGreaterThan(0)

      // From where the camera stands now, along those two ways: the same world at the
      // same moment, so what differs is the sway.
      const changed = await page.evaluate(
        ({ was, now, reach }) => {
          const debug = window.pow!.debug!
          const eye = debug.camera()
          const along = (way: typeof was): typeof was => ({ x: eye.x + way.x, y: eye.y + way.y, z: eye.z + way.z })
          const { width, height } = debug.lensFrom(eye, along(now))
          const spots: [number, number][] = []
          for (let dy = -reach; dy <= reach; dy += 10) for (let dx = -reach; dx <= reach; dx += 10) spots.push([width / 2 + dx, height / 2 + dy])
          const [before, after] = [debug.pixelsFrom(eye, along(was), spots), debug.pixelsFrom(eye, along(now), spots)]
          return after.filter((one, i) => one.some((channel, k) => channel !== before[i][k])).length
        },
        { was: first, now: furthest, reach: REACH }
      )
      expect(changed, 'of 625 spots in the hole').toBeGreaterThan(30)
    } finally {
      await release(page, 'aimMode')
    }
  })
}
