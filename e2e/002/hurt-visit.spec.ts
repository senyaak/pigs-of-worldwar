// PHASE 002 (app) — THE CAMERA GOES TO A PIG THE TURN LEFT BADLY HURT, on the
// canvas.
//
// `[exe]` (the disasm repo): when a turn has played out, the pass 0x497760
// walks every pig and stops on the first that took damage since the last pass
// and is under twenty points (`turns/sarge-multiplayer.md`,
// 0x49771A..0x497725). It makes that pig the camera's subject in camera mode 3
// (0x49780B..0x497821) and goes to mode 16 (0x497868), which watches it
// (`turns/mode-machine.md` § Modes 15 and 16) and then runs the pass again
// (0x491A67): the next such pig, or the turn goes on. Mode 3 cuts the camera
// in front of a living pig every step: 1000 out along its heading, 300 above
// its body and no lower than 0x300 over the ground, looking at it
// (`damage/dying-camera.md` § The cut, `scanner/plates-up.md` § Mode 3's cut).
// The rules are pinned headless (unit/reaction.spec.ts, unit/hurtWatch.spec.ts,
// unit/subjectCut.spec.ts); this is what the player sees.
//
// A PAINT check (docs/testing.md): the hurt pig is in the middle of the
// picture — the pixels at the centre of the canvas differ with the pigs drawn
// and with them taken off, through the very lens the camera stands at — and the
// lens stands where the cut puts it. On the proving ground's flat field: two
// of the dummies are hurt, one to ten points and one to thirty, and only the
// first is visited.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { TerrainQuery } from '../../src/lib/game/terrain'

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface VisitDebug {
  view(): string
  camera(): Spot
  facing(): Spot
  hud(): { pig: string }
  faces(): { id: number; name: string }[]
  squads(): { pigs: { name: string; health: number; x: number; z: number; heading: number }[] }[]
  wound(pig: number, points: number): void
  hurryTurn(seconds: number): void
  hurtWatch(): number | null
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintPigs(live: boolean): void
}

/** One look, taken in a single go so the view cannot change under it. Null
 * while the camera is not on a hurt pig. */
interface Look {
  watched: number
  eye: Spot
  shown: Rgb[]
  hidden: Rgb[]
}

const look = (page: Page): Promise<Look | null> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: VisitDebug } }).pow
    const watched = debug.hurtWatch()
    if (watched === null || debug.view() !== 'cut') return null
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.01))
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let down = -2; down <= 2; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintPigs(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintPigs(true)
    return { watched, eye, shown, hidden }
  })

/** How far apart two pixels may be, over the three channels, and still be
 * the same thing drawn. */
const SAME = 24

const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the turn ends on a cut to the pig it left under twenty points, from in front', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)

  // Two dummies hurt with nobody's blow behind them: one left on ten points,
  // one on thirty.
  const staged = await page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: VisitDebug } }).pow
    const acting = debug.hud().pig
    const standing = debug.squads().flatMap((side) => side.pigs).filter((pig) => pig.name !== acting)
    const ids = new Map(debug.faces().map((face) => [face.name, face.id]))
    const [low, high] = standing
    const lowId = ids.get(low.name)
    const highId = ids.get(high.name)
    if (lowId === undefined || highId === undefined) throw new Error('a dummy is not drawn')
    debug.wound(lowId, low.health - 10)
    debug.wound(highId, high.health - 30)
    debug.hurryTurn(0.1)
    return { acting, low: { id: lowId, ...low }, highId }
  })
  expect(await page.evaluate(() => (window as unknown as { pow: { debug: VisitDebug } }).pow.debug.hurtWatch())).toBe(null)

  // The clock runs out, the end-of-turn beat waits for the quiet, and then the
  // pass. The camera cuts every step, so the first look is the look.
  let seen: Look | null = null
  await expect
    .poll(
      async () => {
        seen = await look(page)
        return seen !== null
      },
      { timeout: 15_000, intervals: [50], message: 'the camera to go to the hurt pig' }
    )
    .toBe(true)
  if (seen === null) throw new Error('no look was taken')
  const taken: Look = seen
  // exe: turns/sarge-multiplayer.md, 0x49771E..0x497725 — hurt and under 0xA00.
  expect(taken.watched, 'the pig left on ten points').toBe(staged.low.id)

  // World space is the game's with y and z negated (the root's half turn).
  const { x, z, heading } = staged.low
  const flat = Math.hypot(taken.eye.x - x, -taken.eye.z - z)
  const bearing = Math.atan2(taken.eye.x - x, -taken.eye.z - z) - heading
  const round = Math.abs((((bearing * 180) / Math.PI + 540) % 360) - 180)
  const ground = new TerrainQuery(provingGroundBlocks())
  const up = taken.eye.y + ground.surface(taken.eye.x, -taken.eye.z)
  // exe: damage/dying-camera.md § The cut — 1000 out along the pig's heading,
  // row 3 of 0x4D9528 (0x4A1B4F..0x4A1B7F).
  expect(flat, 'out from the pig on the flat').toBeGreaterThan(990)
  expect(flat, 'out from the pig on the flat').toBeLessThan(1010)
  expect(round, 'degrees off the way the pig faces').toBeLessThan(2)
  // exe: 0x4A1B97, 0x4A1BDC..0x4A1BF2 — 300 above the body, which on flat
  // ground is under the floor of 0x300 = 768 over it.
  expect(up, 'up from the ground under the lens').toBeGreaterThan(768 - 2)
  expect(up, 'up from the ground under the lens').toBeLessThan(768 + 2)
  // …and looking straight at the pig: it fills the middle of the picture.
  expect(differing(taken.shown, taken.hidden), 'the hurt pig is not in the middle of the canvas').toBeGreaterThan(0.5)

  // Then the pass again (0x491A67): the pig on thirty points is not stopped on,
  // and the turn is handed over.
  const watched = new Set<number>()
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => {
          const { debug } = (window as unknown as { pow: { debug: VisitDebug } }).pow
          return { watching: debug.hurtWatch(), pig: debug.hud().pig }
        })
        if (now.watching !== null) watched.add(now.watching)
        return now.pig !== staged.acting
      },
      { timeout: 15_000, intervals: [50], message: 'the next turn' }
    )
    .toBe(true)
  expect([...watched], 'who the camera was on').toEqual([staged.low.id])
})
