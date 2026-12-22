// PHASE 002 — a battle's shaders are waited for before the battle is shown
// (src/renderer/src/three/shaders.ts, docs/facts/loading-page.md § What a load
// costs): what stands on the screen meanwhile, and a battle that is put away in
// the middle of the wait. The rule is `senyaak-skills:ui-testing` § 1: work
// longer than a frame leaves the thread that draws, and a load always ends. A
// shader that does not compile is e2e/failures.spec.ts, and what the first
// frame costs load-blocks.spec.ts.

import type { Page } from '@playwright/test'
import { existsSync } from 'node:fs'

import { ActionOutcome } from '../../src/renderer/src/actions/actions'
import type { ActionEnd } from '../../src/renderer/src/actions/actions'
import { LoadStage, STAGE_ENDS } from '../../src/renderer/src/ui/battle/loadStages'
import { expect, leaveBattle, test } from '../app'
import { PHASE_ENV } from '../launch'
import { Opening, openBattle } from '../load'
import { choose, passSides, setSlots } from '../menu'
import { drawsOver, holdShaders, letShadersGo, shadersAwaited } from '../shaderHold'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

// The app is shared: the next spec gets the driver back, whatever became of this one.
test.afterEach(async ({ app }) => letShadersGo(app.page))

interface Pow {
  open(map: string, drop: boolean): Promise<ActionEnd>
  swapMap(name: string): Promise<boolean>
  map(): string
  briefing: { drawn(): { steps: number } }
}

const barSteps = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.briefing.drawn().steps)

/** `pow.open`, begun and not waited for: what it ends as is asked later, so the
 * page is free for the spec meanwhile. */
const beginOpen = async (page: Page, map: string): Promise<() => Promise<ActionEnd>> => {
  const opening = await page.evaluateHandle(
    (name) => ({ end: (window as unknown as { pow: Pow }).pow.open(name, false) }),
    map
  )
  return () => opening.evaluate(({ end }) => end)
}

/** The refusal on the strip, read and taken away: the app is shared. */
const refusalSaid = async (page: Page, text: string): Promise<void> => {
  const line = page.locator('#failures .failure-line.refusal')
  await expect(line).toHaveText(text)
  await line.click()
  await expect(line).toHaveCount(0)
}

test('R1 the loading page stands, and draws, until the shaders are compiled', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')
  await holdShaders(page)
  await passSides(page)
  await shadersAwaited(page)

  await expect(page.locator('#briefing')).toBeVisible()
  await expect(page.locator('#battle')).toBeHidden()
  // exe: pigmap/loading-page.md, 0x45CF90 — a step a stage, and 17 is the load
  // in: with the scene not ready to be drawn its stage, the last, is not over.
  expect(await barSteps(page)).toBe(16)
  // The page's frames come, and not one of them draws the scene: a draw would
  // hold the thread for the shader it wears.
  expect(await drawsOver(page, 10)).toBe(0)
  await expect(page.locator('#briefing')).toBeVisible()

  await letShadersGo(page)
  // exe: 0x47E2BC — no hold with more than one side: up as soon as it is in.
  await expect(page.locator('#battle')).toBeVisible()
  expect(await barSteps(page)).toBe(17)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
})

test('a battle left while its shaders compile stays left, and the next one opens', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'CAMP', Opening.Standing)
  await holdShaders(page)
  const swapping = await page.evaluateHandle(() => ({
    end: (window as unknown as { pow: Pow }).pow.swapMap('ARTGUN')
  }))
  await shadersAwaited(page)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  await letShadersGo(page)
  expect(await swapping.evaluate(({ end }) => end), 'the swap that was walked out of').toBe(false)
  await refusalSaid(page, 'opening ARTGUN: put away before it was up')
  await expect(page.locator('#menu')).toBeVisible()

  await openBattle(page, 'CAMP', Opening.Standing)
})

test('a battle opened over one whose shaders compile is the one that is up', async ({ app }) => {
  const { page } = app
  await holdShaders(page)
  const first = await beginOpen(page, 'ARTGUN')
  await shadersAwaited(page)
  const second = await beginOpen(page, 'CAMP')
  // The second reads its own files before it puts the first away, in the task
  // its game is mustered in: the driver answers again only after that.
  await page.waitForFunction((mark) => performance.getEntriesByName(mark).length > 0, STAGE_ENDS + LoadStage.Game)
  await letShadersGo(page)

  expect(await second()).toMatchObject({ outcome: ActionOutcome.Done })
  expect(await first()).toMatchObject({ outcome: ActionOutcome.Refused })
  await refusalSaid(page, 'opening ARTGUN: put away before it was up')
  await expect(page.locator('#battle')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toBe('CAMP')
})
