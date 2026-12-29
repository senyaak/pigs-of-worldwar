// THE TARGETING VIEW opened the way a player opens it, on the held clock
// (e2e/heldClock.ts): 34 HOMING MISSILE taken in hand out of the menu
// (exe: `weapons/targeting.md` in the disasm repo, 0x493C6C).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { holding, tap } from './controller'
import { advanceUntil } from './heldClock'
import { viewOf } from './view'

export const HOMING_MISSILE = 34

/** Take `skill` out of the menu and stop there: `chooseSkill` runs on until the
 * weapon is drawn, and by then the view has been up for longer than a fade. */
async function takeFromMenu(page: Page, skill: number): Promise<void> {
  const cell = await page.evaluate(
    (skill) => window.pow!.debug!.carrying().findIndex((slot) => slot.skill === skill),
    skill
  )
  expect(cell, `${skill} is not in the menu`).toBeGreaterThanOrEqual(0)
  // exe: 0x492FFD — every opening puts the cursor on the first cell.
  await tap(page, 'skills')
  for (let step = 0; step < cell; step++) await tap(page, 'turnRight')
  await tap(page, 'fire')
  expect(await holding(page), `${skill} is in hand`).toBe(skill)
}

/** Step until the view has the camera, its flight up only begun. The clock is held. */
export async function openTargetView(page: Page): Promise<void> {
  expect(await page.evaluate((skill) => window.pow!.give!(skill), HOMING_MISSILE)).toBe(true)
  // `give` puts it in the hand by re-seating the battle, not by taking it in hand.
  await tap(page, 'action')
  expect(await holding(page), 'the hand emptied').toBeNull()
  await takeFromMenu(page, HOMING_MISSILE)
  await advanceUntil(page, 'the targeting view', async () => (await viewOf(page)) === 'target')
}
