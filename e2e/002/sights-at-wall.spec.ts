// PHASE 002 (app) — THE RIFLE'S SIGHTS WITH A WALL IN FRONT (#1874).
//
// `[exe]`, the disasm repo's `weapons/fire/rifle-cam.md`: the view stands beside
// the hand, about 58 in front of the pig's middle (0x4A2E72..0x4A2EC0), so a pig up
// against a wall looks at the wall. At the barrel's end, 115 further on, it stood
// past the wall and looked through the building. Where the eye stands in numbers is
// e2e/000/rifle-eye.spec.ts, with no window; this reads the canvas.

import { expect, test } from '../app'
import { chooseSkill, holding, press, release, tap, warp } from '../controller'
import { holdClock } from '../heldClock'
import { openBattle } from '../load'
import { drawnIn } from '../view'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

/** From the wall to the pig's middle: its box is 160 across (lib/game/pigBox.ts). */
const AGAINST = 90
/** Inside the sights' round hole, 190 open (`library/sights-art.md`). */
const REACH = 120

test('R1: up against a wall, the wall fills the sights', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await page.evaluate((skill) => window.pow!.give!(skill), SKILL.RIFLE)).toBe(true)
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, SKILL.RIFLE), 'the rifle is not in the menu').toBe(true)

  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  // At the middle of a wall with neither the door nor the gun in it.
  const box = boxOf(pillbox)
  const [x, z] = [Math.sin(box.turn), Math.cos(box.turn)]
  const out = box.halfZ + AGAINST
  await holdClock(page)
  await warp(page, box.x + x * out, box.z + z * out, Math.atan2(-x, -z))
  await press(page, 'aimMode')
  try {
    await drawnIn(page, 'scope')
    await page.screenshot({ path: test.info().outputPath('sights-at-wall.png') })
    const { shown, bare } = await page.evaluate(
      ({ id, reach }) => {
        const debug = window.pow!.debug!
        const [eye, way] = [debug.camera(), debug.facing()]
        const at = { x: eye.x + way.x, y: eye.y + way.y, z: eye.z + way.z }
        const { width, height } = debug.lensFrom(eye, at)
        const spots: [number, number][] = []
        for (let dy = -reach; dy <= reach; dy += 20) for (let dx = -reach; dx <= reach; dx += 20) spots.push([width / 2 + dx, height / 2 + dy])
        return { shown: debug.pixelsFrom(eye, at, spots), bare: debug.pixelsFrom(eye, at, spots, [id]) }
      },
      { id: pillbox.id, reach: REACH }
    )
    // Every spot of the hole is the pillbox's: taken out of the picture, each is
    // something else.
    const same = shown.filter((one, i) => one.every((channel, k) => channel === bare[i][k])).length
    expect(shown.length).toBe(169)
    expect(same, 'spots the wall does not cover').toBe(0)
  } finally {
    await release(page, 'aimMode')
  }
})
