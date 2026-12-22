// PHASE 002 — the HELD CLOCK the specs step the game by (e2e/heldClock.ts,
// docs/testing.md § The held clock).
//
// Its subject is the harness and not the game, so there is nothing of the
// original's in it but two lengths: the engine's step, and the 40 ms frame the
// front end ticks on.

import type { Page } from '@playwright/test'

import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { SKILL } from '../../src/lib/game/skills'
import { expect, test } from '../app'
import { chooseSkill, debugState, hold, hud, instructorDone, nextTurn, press, release, swapMap, warp } from '../controller'
import { advance, advanceUntil, clockHeld, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { choose } from '../menu'

/** The steps run and what is left of the turn (three/debug.ts). */
const battleClock = (page: Page): Promise<{ step: number; timeLeft: number }> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return pow.debug.clock()
  })

/** Everything that would move on a clock that runs. */
const standing = async (page: Page): Promise<object> => ({ ...(await debugState(page)), ...(await battleClock(page)) })

/** The battle's canvas as it stands, every pixel of it, as one number. */
const battlePicture = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
    const copy = document.createElement('canvas').getContext('2d')
    if (!canvas || !copy) throw new Error('the battle has no canvas to read')
    copy.canvas.width = canvas.width
    copy.canvas.height = canvas.height
    copy.drawImage(canvas, 0, 0)
    let sum = 0
    for (const byte of copy.getImageData(0, 0, canvas.width, canvas.height).data) sum = (sum * 31 + byte) | 0
    return sum
  })

/** SELECT TEAM's frontend ticks since it came up (ui/kindTwo.ts). */
const teamTicks = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.teamScreen) throw new Error('SELECT TEAM is not up — window.pow.teamScreen is missing')
    return pow.teamScreen.machinery().ticks
  })

test('a held battle stands still', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  // It moves before it is held: the turn's clock is running.
  const { step } = await battleClock(page)
  await expect.poll(async () => (await battleClock(page)).step).toBeGreaterThan(step)

  await holdClock(page)
  const before = await standing(page)
  for (let trip = 0; trip < 10; trip++) expect(await standing(page), `round trip ${trip}`).toEqual(before)
})

test('a second stepped is a second of the battle, drawn to its end', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)

  const before = await battleClock(page)
  const picture = await battlePicture(page)
  await advance(page, 1000)
  const resolved = await battlePicture(page)
  const after = await battleClock(page)
  expect(after.step - before.step, "one second of the engine's steps").toBe(Math.round(1 / STEP_SECONDS))
  expect(before.timeLeft - after.timeLeft, 'the turn clock').toBeCloseTo(1, 6)

  // CAMP's snow falls, so a second of it is another picture — and the whole of
  // it was on the canvas when the call resolved: a frame drawn after that would
  // change it again.
  expect(resolved, 'the second was drawn').not.toBe(picture)
  expect(await battlePicture(page), 'nothing left to draw').toBe(resolved)

  // The same in a battle that opened while the clock was held: its engine has
  // no part of a step in hand, so a rounding error short would be a step short.
  expect(await swapMap(page, 'ARTGUN')).toBe(true)
  const opened = await battleClock(page)
  await advance(page, 1000)
  expect((await battleClock(page)).step - opened.step, 'in a battle opened on it').toBe(Math.round(1 / STEP_SECONDS))
})

test('a second stepped is twenty-five ticks of a frontend screen', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await holdClock(page)

  const before = await teamTicks(page)
  expect(await teamTicks(page), 'held').toBe(before)
  await advance(page, 1000)
  // The front end's frame is the exe's 40 ms (FRAME_SECONDS, `scale/frame-rate.md`,
  // 0x48F02B).
  expect((await teamTicks(page)) - before).toBe(Math.round(1 / FRAME_SECONDS))
})

test('the same steps end in the same place', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  const { x, z, heading } = await debugState(page)

  const walk = async (): Promise<{ x: number; z: number; heading: number }> => {
    await warp(page, x, z, heading)
    await advance(page, 500)
    await hold(page, 'walkForward', 1000)
    await advance(page, 500)
    const end = await debugState(page)
    return { x: end.x, z: end.z, heading: end.heading }
  }
  const once = await walk()
  expect(Math.hypot(once.x - x, once.z - z), 'the pig walked').toBeGreaterThan(100)
  expect(await walk()).toEqual(once)
})

test("the controller's own waits step a held clock", async ({ app }) => {
  const { page } = app
  await openBattle(page, 'ARTGUN')
  await holdClock(page)
  const { side } = await hud(page)
  // Taken in hand through the menu, the draw waited out, used, and the beats
  // either side of the handover cut: every one of them waits for frames.
  expect(await chooseSkill(page, SKILL.SKIP_TURN), 'SKIP TURN was not in the menu').toBe(true)
  await press(page, 'fire')
  await release(page, 'fire')
  await nextTurn(page)
  await advanceUntil(page, "the other side's turn", async () => (await hud(page)).side !== side)
  expect(await clockHeld(page)).toBe(true)
})

test('a wait on the held clock ends at its bound, naming what it waited for', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  const { step } = await battleClock(page)
  await expect(advanceUntil(page, 'a thing that never comes', async () => false, 200)).rejects.toThrow(
    'a thing that never comes: not within 200 ms of the held clock'
  )
  expect((await battleClock(page)).step - step, 'the 200 ms were run').toBe(Math.round(0.2 / STEP_SECONDS))
  // …and one that no stepping brings says so at once.
  await expect(instructorDone(page)).rejects.toThrow("the sound's own time")
  await letClockGo(page)
  await expect(advance(page, 100)).rejects.toThrow('the clock is running')
})

test('let go, the app runs on in real time, its timers with it', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  // One timer the stepping reaches and one it does not.
  await page.evaluate(() => {
    const rung: string[] = []
    Object.assign(window, { rung })
    setTimeout(() => rung.push('stepped'), 300)
    setTimeout(() => rung.push('let go'), 3100)
  })
  const rung = (): Promise<string[]> => page.evaluate(() => (window as unknown as { rung: string[] }).rung)
  await advance(page, 3000)
  expect(await rung()).toEqual(['stepped'])

  await letClockGo(page)
  expect(await clockHeld(page)).toBe(false)
  await expect.poll(rung).toEqual(['stepped', 'let go'])

  // Two seconds of the turn's clock, against the one clock of the page nobody
  // replaced: the document's timeline.
  const ran = await page.evaluate(async () => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    const { debug } = pow
    const machine = (): number => Number(document.timeline.currentTime)
    const from = { machine: machine(), app: performance.now(), left: debug.clock().timeLeft }
    while (from.left - debug.clock().timeLeft < 2) await new Promise((resolve) => requestAnimationFrame(resolve))
    return { machine: machine() - from.machine, app: performance.now() - from.app }
  })
  // A busy machine may drop time (three/scene.ts), never add it; a frame either
  // side is the reading's own.
  expect(ran.machine, 'no faster than real time').toBeGreaterThan(1900)
  expect(Math.abs(ran.app - ran.machine), "the app's time against the machine's").toBeLessThan(100)
})

// The two below are one check: a spec that fails with the clock held, and the
// spec after it on the same app. The first is EXPECTED to fail, so Playwright
// keeps the worker, and with it the app.
test('a spec that fails while it holds the clock', async ({ app }) => {
  test.fail()
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  await page.evaluate(() => Object.assign(window, { heldBySpecBefore: true }))
  throw new Error('failed with the clock held, on purpose')
})

test('…leaves the next one a clock that runs', async ({ app }) => {
  const { page } = app
  expect(await page.evaluate(() => 'heldBySpecBefore' in window), 'the same app as the spec before').toBe(true)
  expect(await clockHeld(page)).toBe(false)
  await openBattle(page)
  const { step } = await battleClock(page)
  await expect.poll(async () => (await battleClock(page)).step).toBeGreaterThan(step)
})
