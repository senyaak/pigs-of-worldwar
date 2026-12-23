// PHASE 002 (app) — WHAT A TURN BRINGS ITS PIG COMES WHEN ITS CARD IS OVER
// (#1393): the poison's ten and a hospital tent's healing, in the running
// battle, with the player's own press ending START OF TURN. The rule is pinned
// headless in `unit/turnPass.spec.ts`; what is here is the wiring.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, hud, skipTurn, tap, warp } from '../controller'
import type { HudState } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { parsePog } from '../../src/lib/formats/pog'
import { boxOf } from '../../src/lib/game/obstacles'

/** [measured] SNIPER.POG places one M_TENT2, the MASH tent. */
const MASH = 'M_TENT2'

/** What the hurt pig is left with when it goes into the tent. */
const LEFT = 30

/** The poison's ten (exe: weapons/gas.md, 0x470413). */
const BITE = 10

/** For the reviewer's eye, never judged here (docs/testing.md). */
const shot = async (page: Page, name: string): Promise<void> => {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

/** The turn skipped, and the next side's card up. */
async function toNextCard(page: Page): Promise<void> {
  const { side } = await hud(page)
  await skipTurn(page)
  await advanceUntil(page, 'the turn passing', async () => (await hud(page)).side !== side, 10_000)
}

/** Turns skipped until this pig's card is up. */
async function toCardOf(page: Page, pig: HudState['pig'], side: HudState['side']): Promise<void> {
  for (let turns = 0; turns < 24; turns++) {
    await toNextCard(page)
    const now = await hud(page)
    if (now.side === side && now.pig === pig) return
    await beginTurn(page)
  }
  throw new Error(`the turn never came round to ${pig}`)
}

/** What the card says of the acting pig once it is read, and what it is a
 * moment after the player's press has ended the card. */
async function throughCard(page: Page, name: string): Promise<{ under: HudState; after: HudState }> {
  await advanceUntil(page, "the card's floor out", async () => (await hud(page)).startingSettled)
  // The camera's way to the pig, for the picture.
  await advance(page, 2500)
  const under = await hud(page)
  await shot(page, `${name}-1-under-the-card`)
  await tap(page, 'fire')
  await advanceUntil(page, 'the card gone', async () => !(await hud(page)).starting)
  await advance(page, 8 * EXE_FRAME_MS)
  const after = await hud(page)
  await shot(page, `${name}-2-after-it`)
  return { under, after }
}

test("the poison's ten and the tent's healing wait for START OF TURN to end", async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, 'SNIPER')
  // Both sides on the keyboard, so nobody else moves.
  await page.evaluate(() => window.pow!.hotseat!(true))
  await holdClock(page)
  await advance(page, 1000)

  const first = await hud(page)
  const squad = await page.evaluate(() => window.pow!.debug!.squads()[0])
  const [hurt, poisoned] = squad.pigs
  expect(first.pig, 'the first of the side plays first').toBe(hurt.name)

  // The one on its turn, hurt, goes into the tent by its door.
  await page.evaluate(({ id, points }) => window.pow!.debug!.wound(id, points), { id: hurt.id, points: first.health - LEFT })
  const tent = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'SNIPER.POG'))).find((one) => one.name.toUpperCase() === MASH)
  if (tent === undefined) throw new Error(`SNIPER places no ${MASH}`)
  const box = boxOf(tent)
  const x = box.x + Math.cos(box.turn) * (box.halfX + 60)
  const z = box.z - Math.sin(box.turn) * (box.halfX + 60)
  await warp(page, x, z, Math.atan2(box.x - x, box.z - z))
  const shelter = (): Promise<{ inside: number | null; doorway: number | null }> =>
    page.evaluate(() => window.pow!.debug!.shelter())
  await advanceUntil(page, 'the tent in reach', async () => (await shelter()).doorway !== null)
  await tap(page, 'action')
  await advanceUntil(page, 'the pig in the tent', async () => (await shelter()).inside !== null)
  await page.evaluate((id) => window.pow!.debug!.poison(id), poisoned.id)

  await toCardOf(page, poisoned.name, first.side)
  const poison = await throughCard(page, 'poison')
  await toCardOf(page, hurt.name, first.side)
  const healing = await throughCard(page, 'tent')

  // exe: turns/top-of-turn-pass.md § The five calls, 0x48FE8C — the frame after
  // START OF TURN ends, and nothing of it while the card stands (0x48FD51).
  expect.soft(poison.after.health - poison.under.health, 'the ten, taken after the card').toBe(-BITE)
  expect.soft(healing.under.health, 'in the tent, under the card').toBe(LEFT)
  // exe: damage/notes.md, 0x47037C — a MASH tent gives every point back.
  expect.soft(healing.after.health, 'in the tent, after the card').toBe(first.health)
})
