// PHASE 002 (domain) — WHERE THE CAMERA STANDS as a network game opens on a
// generated level (#1896 R5): behind the pig to act, from the first picture on and
// at any frame rate. The whole scene with no window (unit/sceneFixture.ts), stepped
// by the picture: on a screen above 60 Hz the first has no step of the battle in it.
//
// The level's pigs are placed under their canopies where they stand, and none is
// drawn (`parachute/generated-drop.md` § The landing, disasm repo), so nothing is
// there to be watched from the front. The exe's own glide to the pig's front for the
// wait (0x4969CD) is senyaak/pigs-of-worldwar#1206's.

import { expect, test } from '@playwright/test'

import { DropLift } from '../src/lib/game/parachute'
import { createMade } from '../src/renderer/src/pieces/made'
import { buildScene, newHost } from './sceneFixture'

/** How far ahead of the acting pig the camera stands along its heading, picture by
 * picture for a second and a half: under nought behind it. */
const aheadOf = async (delta: number): Promise<number[]> => {
  const host = newHost()
  const made = createMade()
  const { scene, game } = await buildScene(host, made, async () => {}, undefined, DropLift.Placed)
  const pig = game.currentPig
  // As the page does it before the first picture (ui/battle/open.ts, `updateHud`).
  scene.focus(pig)
  const { x, z } = pig.position
  const ahead: number[] = []
  const look = (): void => {
    const { position } = host.camera
    ahead.push((position.x - x) * Math.sin(pig.heading) + (-position.z - z) * Math.cos(pig.heading))
  }
  look()
  for (let picture = 1; picture * delta < 1.5; picture++) {
    for (const frame of host.onFrame) frame(delta)
    look()
  }
  made.release()
  return ahead
}

for (const rate of [60, 75, 144, 240]) {
  test(`a network game on a generated level opens behind the pig to act and stays there, at ${rate} Hz`, { tag: '@nodata' }, async () => {
    const ahead = await aheadOf(1 / rate)
    expect(ahead[0]).toBeLessThan(-100)
    for (const [picture, at] of ahead.entries()) expect(at, `picture ${picture}`).toBeCloseTo(ahead[0], 0)
  })
}
