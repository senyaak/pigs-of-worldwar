// PHASE 002 — a battle's scene is built in pieces and the page draws between
// them (issue #1492; docs/facts/loading-page.md § What a load costs): what
// stands on the screen at every break, and a battle put away in one. How long
// the pieces are is load-blocks.spec.ts, what each of them leaves behind is
// unit/battleInPieces.spec.ts, a load that fails in the middle is
// e2e/failures.spec.ts, and the last wait, for the shaders, is
// battle-shaders.spec.ts.

import type { Page } from '@playwright/test'

import { ActionOutcome } from '../../src/renderer/src/actions/actions'
import type { ActionEnd } from '../../src/renderer/src/actions/actions'
import { LoadStage, STAGE_ENDS } from '../../src/renderer/src/ui/battle/loadStages'
import { expect, leaveBattle, test } from '../app'
import { breaksAsked, breaksStanding, holdBreaks, letBreaksGo, letNewBreaksRun, letStandingRun, nextBreak } from '../breakHold'
import { Opening, openBattle } from '../load'
import { choose, passSides, setSlots } from '../menu'
import { drawsOver, holdShaders, letShadersGo } from '../shaderHold'

// The app is shared: the next spec gets the browser back, whatever became of this one.
test.afterEach(async ({ app }) => {
  await letShadersGo(app.page)
  await letBreaksGo(app.page)
})

interface Pow {
  open(map: string, drop: boolean): Promise<ActionEnd>
  openGenerated(code: string): Promise<ActionEnd>
  swapMap(name: string): Promise<boolean>
  map(): string
  briefing: { drawn(): { steps: number } }
}

const barSteps = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.briefing.drawn().steps)

/** The stages passed by the load that began last, by the marks it leaves. */
const passed = (page: Page): Promise<string[]> =>
  page.evaluate(
    (mark) => performance.getEntriesByType('mark').filter(({ name }) => name.startsWith(mark)).map(({ name }) => name.slice(mark.length)),
    STAGE_ENDS
  )

/** Whether the load that stands has come to its last wait, the driver's. */
const atShaders = (page: Page): Promise<boolean> => page.evaluate(() => (window.shaderHold?.asked ?? 0) > 0)

/** How many draw calls one picture of the battle that is up takes. */
const callsAPicture = async (page: Page): Promise<number> => {
  await holdShaders(page)
  const calls = await drawsOver(page, 1)
  await letShadersGo(page)
  return calls
}

/** The page's next frame: it draws, whatever the load is doing. */
const frame = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())))

const refusalSaid = async (page: Page, text: string): Promise<void> => {
  const line = page.locator('#failures .failure-line.refusal')
  await expect(line).toHaveText(text)
  await line.click()
  await expect(line).toHaveCount(0)
}

/** `pow.swapMap`, begun and not waited for. */
const beginSwap = async (page: Page, map: string): Promise<() => Promise<boolean>> => {
  const swapping = await page.evaluateHandle((name) => ({ end: (window as unknown as { pow: Pow }).pow.swapMap(name) }), map)
  return () => swapping.evaluate(({ end }) => end)
}

test('R1 the loading page stands, and draws, between every two pieces of the scene', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')
  await holdShaders(page)
  await holdBreaks(page)
  await passSides(page)
  await breaksStanding(page)
  await expect(page.locator('#briefing')).toBeVisible()

  const steps: number[] = []
  while (!(await atShaders(page))) {
    steps.push(await barSteps(page))
    // The page's frames come, and not one of them draws the half-built scene.
    expect(await drawsOver(page, 3), `break ${steps.length}`).toBe(0)
    await expect(page.locator('#briefing')).toBeVisible()
    await expect(page.locator('#battle')).toBeHidden()
    await nextBreak(page)
  }
  // exe: pigmap/loading-page.md, 0x45CF90 — a step a stage, 17 of them. The
  // first break is after the five files read together; every other is inside the
  // scene, the last stage, which is over only with the battle up.
  expect(steps[0]).toBe(5)
  expect(steps.slice(1)).toEqual(steps.slice(1).map(() => 16))
  // issue #1492 R1 — the renderer, the ground, the engine, the props and the
  // squads: a break before each of the five, and one after the last.
  expect(steps.slice(1).length).toBeGreaterThanOrEqual(6)

  await letShadersGo(page)
  await letBreaksGo(page)
  // exe: 0x47E2BC — no hold with more than one side: up as soon as it is in.
  await expect(page.locator('#battle')).toBeVisible()
  expect(await barSteps(page)).toBe(17)
  // …every stage passed once and in the order they are started in, the five read
  // together in any.
  const all = await passed(page)
  expect(all.slice(5)).toEqual(Object.values(LoadStage).slice(5))
  expect(all.slice(0, 5).sort()).toEqual(Object.values(LoadStage).slice(0, 5).sort())

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
})

test('R4 a made level\'s ground is taken in and the page draws before its squads are fielded', async ({ app }) => {
  const { page } = app
  await holdBreaks(page)
  const opening = await page.evaluateHandle(() => ({
    end: (window as unknown as { pow: Pow }).pow.openGenerated('ABCDEFGHIJK')
  }))
  await breaksStanding(page)
  // The five answers are in, the made ground among them, and nothing after them.
  expect((await passed(page)).sort()).toEqual(Object.values(LoadStage).slice(0, 5).sort())
  await frame(page)
  await letBreaksGo(page)
  expect(await opening.evaluate(({ end }) => end)).toMatchObject({ outcome: ActionOutcome.Done })
  await expect(page.locator('#battle')).toBeVisible()
})

test('R3 a battle left at any break stays left, builds nothing more, and the next one opens', async ({ app }) => {
  const { page } = app
  test.setTimeout(90_000)
  await openBattle(page, 'CAMP', Opening.Standing)
  const alone = await callsAPicture(page)
  expect(alone).toBeGreaterThan(0)
  let breaks = 0
  for (let at = 1, last = false; !last; at++) {
    await openBattle(page, 'CAMP', Opening.Standing)
    await holdShaders(page)
    await holdBreaks(page)
    const swapped = await beginSwap(page, 'ARTGUN')
    await breaksStanding(page)
    for (let step = 1; step < at && !last; step++) {
      await nextBreak(page)
      last = await atShaders(page)
    }
    if (!last) breaks = at
    const asked = await breaksAsked(page)
    const before = await passed(page)

    await leaveBattle(page)
    await expect(page.locator('#menu')).toBeVisible()
    // What is on the page is drawn on, and no scene of the battle's is.
    expect(await drawsOver(page, 3), `break ${at}: drawn`).toBe(0)
    await letStandingRun(page)
    expect(await swapped(), `break ${at}: the swap that was walked out of`).toBe(false)
    await refusalSaid(page, 'opening ARTGUN: put away before it was up')
    // Not a piece was begun after it.
    expect(await breaksAsked(page), `break ${at}: built on`).toBe(asked)
    expect(await passed(page), `break ${at}: a stage passed`).toEqual(before)
    await expect(page.locator('#menu')).toBeVisible()
    await expect(page.locator('#battle')).toBeHidden()
    await letShadersGo(page)
    await letBreaksGo(page)
  }
  expect(breaks).toBeGreaterThanOrEqual(7)
  // The scene is one for every battle of the app: a piece of ARTGUN's left in it,
  // its ground above all with a call for each of its textures, would be drawn
  // with CAMP. What the camera sees moves the count a little.
  await openBattle(page, 'CAMP', Opening.Standing)
  expect(await callsAPicture(page)).toBeLessThan(alone * 1.25)
})

test('R3 a battle opened over one that stands at a break is the one that is up', async ({ app }) => {
  const { page } = app
  // With its files read, and with half of its scene built.
  for (const at of [1, 6]) {
    await holdBreaks(page)
    const first = await page.evaluateHandle(() => ({ end: (window as unknown as { pow: Pow }).pow.open('ARTGUN', false) }))
    await breaksStanding(page)
    for (let step = 1; step < at; step++) await nextBreak(page)
    await letNewBreaksRun(page)
    await openBattle(page, 'CAMP', Opening.Standing)

    const asked = await breaksAsked(page)
    await letBreaksGo(page)
    expect(await first.evaluate(({ end }) => end), `break ${at}`).toMatchObject({ outcome: ActionOutcome.Refused })
    await refusalSaid(page, 'opening ARTGUN: put away before it was up')
    // The one that is up is untouched by the other's end, and goes on being drawn.
    expect(asked).toBeGreaterThan(at)
    await expect(page.locator('#battle')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map())).toBe('CAMP')
    await holdShaders(page)
    expect(await drawsOver(page, 3), `break ${at}: the battle is drawn`).toBeGreaterThan(0)
    await letShadersGo(page)
    await leaveBattle(page)
    await expect(page.locator('#menu')).toBeVisible()
  }
})
