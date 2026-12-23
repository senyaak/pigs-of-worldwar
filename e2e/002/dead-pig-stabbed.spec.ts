// PHASE 002 (app) — A PIG STABBED WHILE IT DIES FLIES, STANDS UP AND DIES AGAIN
// (#850).
//
// `[exe]` `damage/blade-on-corpse.md` in the disasm repo: the strike skips no
// pig in state 6 or 7 (0x475C05..0x475C29), the knockdown writes state 5 over the
// death (0x470C88), the settle 0 (0x471539..0x471544), and the follow camera takes
// the pig struck (0x4760A2..0x4760BB). The turn-end pass then kills it a second time
// (0x467D34). The rules are pinned headless (unit/deadKnockedUp.spec.ts); this is
// what the player sees.
//
// A PAINT check (docs/testing.md): the frozen frame drawn with the pigs and
// without them differs where the body stands. A picture of each look is written
// to test-results/ for the reviewer to open; no assertion reads it.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, press, release, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { DUMMIES_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface StabbedDebug {
  fell(pig: number): void
  nodeAt(pig: number): Spot | null
  remains(): number
  view(): string
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}
interface StabbedWindow {
  pow: { debug: StabbedDebug; give(skill: number): boolean }
}

/** The first dummy: the player's pig is 0 and the dummies' side follows. */
const DUMMY = 1
const SPOT = DUMMIES_AT[0]
/** Inside a bayonet's reach (e2e/002/hit-face.spec.ts). */
const ARMS_LENGTH = 220
/** The player's pig looking down the strip, toward the dummies: +x. */
const DOWN_THE_STRIP = Math.PI / 2
/** Game space (Y-down) to the scene's world: the battle's root is turned half
 * round x (docs/facts/space-and-scale.md). */
const world = (at: Spot): Spot => ({ x: at.x, y: -at.y, z: -at.z })
/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24

const seen = (page: Page): Promise<{ node: Spot | null; boots: number; view: string }> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as StabbedWindow).pow
    return { node: debug.nodeAt(id), boots: debug.remains(), view: debug.view() }
  }, DUMMY)

/** The share of a grid of pixels round the middle of a look at `at` that the
 * pigs change. */
const pigsIn = (page: Page, at: Spot): Promise<number> =>
  page.evaluate(
    ({ at, same }) => {
      const { debug } = (window as unknown as StabbedWindow).pow
      const eye = { x: at.x + 500, y: at.y + 260, z: at.z + 500 }
      const { width, height } = debug.lensFrom(eye, at)
      const pitch = Math.max(1, Math.floor(height * 0.008))
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2) + across * pitch, Math.floor(height / 2) + down * pitch])
        }
      }
      debug.paintPigs(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      const changed = lit.filter(
        (pixel, i) =>
          Math.abs(pixel[0] - bare[i][0]) + Math.abs(pixel[1] - bare[i][1]) + Math.abs(pixel[2] - bare[i][2]) > same
      )
      return changed.length / spots.length
    },
    { at, same: SAME }
  )

const picture = async (page: Page, name: string): Promise<void> => {
  await page.screenshot({ path: test.info().outputPath(name) })
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('#850 R1..R3: a pig stabbed as it dies is flung under the follow camera, stands, and dies again', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  const ours = (await hud(page)).pig
  await warp(page, SPOT.x - ARMS_LENGTH, SPOT.z, DOWN_THE_STRIP)
  expect(
    await page.evaluate((skill) => (window as unknown as StabbedWindow).pow.give(skill), SKILL.BAYONET)
  ).toBe(true)
  await weaponOut(page)
  await holdClock(page)

  // The blade is on its way as the pig starts to die.
  await press(page, 'fire')
  await advance(page, 40)
  await release(page, 'fire')
  await page.evaluate((id) => (window as unknown as StabbedWindow).pow.debug.fell(id), DUMMY)
  const lay = (await seen(page)).node
  if (lay === null) throw new Error('the dying pig is not drawn')
  await advanceUntil(page, 'the blade in it', async () => {
    const { node } = await seen(page)
    return node !== null && Math.hypot(node.x - lay.x, node.z - lay.z) > 100
  })
  // R1 (exe: 0x4786C8; 0x4760A2..0x4760BB): in the air, and mode 2 on it.
  expect((await seen(page)).view, 'the follow camera').toBe('blast')
  await advance(page, 200)
  await picture(page, '1-flung.png')

  // R2: down, and it has not moved for a third of a second: the fifteen quiet frames
  // the turn's end waits are not out yet, and it is still in the picture.
  let last = lay
  let still = 0
  await advanceUntil(page, 'the pig down', async () => {
    const { node } = await seen(page)
    if (node === null) throw new Error('the dead pig did not stay up')
    still = Math.hypot(node.x - last.x, node.z - last.z) < 0.5 ? still + 1 : 0
    last = node
    return still >= 8
  })
  const down = await seen(page)
  expect(down.view, 'the turn not ended yet').toBe('blast')
  await picture(page, '2-down.png')
  expect(await pigsIn(page, world(last)), 'the pig in the picture').toBeGreaterThan(0.5)

  // R3: the blow ends the turn, the camera cuts to the pig and it dies for good. The
  // first death left no boots; this one does.
  await advanceUntil(page, 'the camera on it', async () => (await seen(page)).view === 'cut')
  expect((await hud(page)).pig, 'still our turn').toBe(ours)
  expect((await seen(page)).boots, 'nothing left of the first death').toBe(0)
  await advance(page, 1200)
  await picture(page, '3-dying-again.png')
  await advanceUntil(page, 'its boots', async () => (await seen(page)).boots === 1, 15_000)
  expect((await seen(page)).node, 'gone').toBeNull()
  await advance(page, 400)
  await picture(page, '4-gone.png')
  expect(app.errors()).toEqual([])
})
