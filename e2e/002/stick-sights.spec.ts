// PHASE 002 (app) — THE JOYSTICK DOWN THE SIGHTS (#430).
//
// `[exe]` in the disasm repo: down the rifle cam (camera mode 0x0E, the arm
// 0x495B29) the stick aims and turns while no walk key is down (0x495E7A):
// back on the stick points the weapon up, as BACK does in that arm, and right
// turns right, as RIGHT does (0x495E87..0x4961F9; `frontend/analog-input.md`
// § The rifle and barrel cams' size). The rule's numbers are pinned headless
// in unit/scopeStick.spec.ts; this proves the stick reaches the sights in the
// running app and moves the view.
//
// The stick comes in where a real one does: the browser's gamepad, which the
// app reads every pass (src/renderer/src/input/pad.ts). The controller has no
// stick of its own, so the pad is the device here — no key event is made.
// The exe picks the joystick on every visit to the main menu (0x426D4E..
// 0x426D70), so the pad is plugged in first and the menu visited again.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { chooseSkill, hold, holding, press, release, tap } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS, drawnIn } from '../view'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

/** What this spec asks of the app's own `pow.debug`. */
interface StickDebug {
  aim(): number | null
  currentHeading(): number
}

interface Pow {
  debug: StickDebug
  give(skill: number): boolean
}

/** The pad this spec plugs in: its two axes, −1..1 as the browser gives them. */
interface FakePad {
  axes: number[]
}

type Window = { pow: Pow; fakePad?: FakePad }

/** Plug a pad into the browser's gamepad list: one pad, 32 buttons up. */
const plugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const host = window as unknown as Window
    const pad = {
      id: 'spec pad',
      index: 0,
      connected: true,
      mapping: '',
      timestamp: 0,
      axes: [0, 0],
      buttons: Array.from({ length: 32 }, () => ({ pressed: false, touched: false, value: 0 }))
    }
    host.fakePad = pad
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  })

/** Take it out again: the browser's own list comes back. */
const unplugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const host = window as unknown as Window
    delete host.fakePad
    delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
  })

const push = (page: Page, x: number, y: number): Promise<void> =>
  page.evaluate(
    ([x, y]) => {
      const pad = (window as unknown as Window).fakePad
      if (!pad) throw new Error('no pad plugged in')
      pad.axes = [x, y]
    },
    [x, y]
  )

const aimOf = async (page: Page): Promise<number> => {
  const aim = await page.evaluate(() => (window as unknown as Window).pow.debug.aim())
  if (aim === null) throw new Error('nothing that aims is out')
  return aim
}
const headingOf = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as Window).pow.debug.currentHeading())

/** How long the sights are left alone, and how long a stick or a key is held
 * over: ten passes of the exe's, on the ramp of 1 a pass to 16 (0x495EB3). */
const TEN_PASSES = 10 * EXE_FRAME_MS

/** The most the rifle's sights sway by themselves over that, 4096ths of a turn: two
 * a pass in the first seconds, and one pass more than ten where the first falls
 * part-way (exe: weapons/fire/sights-sway.md § The step). */
const SWAY = 2 * 11

/** The smallest turn between two headings, radians. */
const turned = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** The size of a turn in 4096ths. */
const unitsOf = (turn: number): number => Math.round((Math.abs(turn) * 4096) / (2 * Math.PI))

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('down the rifle cam the stick aims and turns the view', async ({ app }) => {
  const { page } = app
  await plugPad(page)
  try {
    // A visit to the main menu picks the pad (0x426D4E..0x426D70): a battle
    // with no campaign behind it leaves to the main menu (e2e/load.ts).
    await openBattle(page, PROVING_GROUND)
    await leaveBattle(page)
    await expect(page.locator('#menu')).toBeVisible()

    await openBattle(page, PROVING_GROUND)
    expect(await page.evaluate((skill) => (window as unknown as Window).pow.give(skill), SKILL.RIFLE)).toBe(true)
    await tap(page, 'action')
    await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
    expect(await chooseSkill(page, SKILL.RIFLE), 'the rifle is not in the menu').toBe(true)

    // exe: 0x492DFA — the aim view held with a gun on foot is mode 0x0E.
    await holdClock(page)
    await press(page, 'aimMode')
    try {
      await drawnIn(page, 'scope')
      await page.screenshot({ path: test.info().outputPath('stick-sights-before.png') })

      // Resting, the stick asks for nothing and the sights only sway: 2 a pass at
      // most on either axis (exe: weapons/fire/sights-sway.md, 0x495526, 0x495675).
      const rest = { aim: await aimOf(page), heading: await headingOf(page) }
      await advance(page, TEN_PASSES)
      const swayed = await aimOf(page)
      expect(Math.abs(swayed - rest.aim), 'the aim').toBeLessThanOrEqual(SWAY)
      expect(turned(rest.heading, await headingOf(page)), 'the heading').not.toBe(0)
      expect(unitsOf(turned(rest.heading, await headingOf(page))), 'the heading').toBeLessThanOrEqual(SWAY)

      // Back, fully: the weapon points up (0x495F59..0x496014, plus to
      // ChangeAimAngle as BACK's own push).
      await push(page, 0, 1)
      await advance(page, TEN_PASSES)
      expect(await aimOf(page), 'the stick never aimed').toBeGreaterThan(swayed + SWAY)
      await push(page, 0, 0)
      await advance(page, EXE_FRAME_MS)
      await page.screenshot({ path: test.info().outputPath('stick-sights-aimed.png') })

      // Right, fully: the same way the RIGHT key turns (0x496113..0x496167).
      const keyFrom = await headingOf(page)
      await hold(page, 'turnRight', TEN_PASSES)
      const keyTurned = turned(keyFrom, await headingOf(page))
      const keyWay = Math.sign(keyTurned)
      expect(unitsOf(keyTurned), 'the RIGHT key did not turn the sights').toBeGreaterThan(SWAY)
      // A pass with the key up and the stick centred, so that what turns from
      // here on is the stick.
      await advance(page, EXE_FRAME_MS)
      const stickFrom = await headingOf(page)
      await push(page, 1, 0)
      await advance(page, TEN_PASSES)
      const stickTurned = turned(stickFrom, await headingOf(page))
      expect(unitsOf(stickTurned), 'the stick never turned').toBeGreaterThan(SWAY)
      expect(Math.sign(stickTurned), 'the stick turned the other way').toBe(keyWay)
      await push(page, 0, 0)
      await advance(page, EXE_FRAME_MS)
      await page.screenshot({ path: test.info().outputPath('stick-sights-turned.png') })
    } finally {
      await release(page, 'aimMode')
    }
  } finally {
    await unplugPad(page)
  }
  expect(app.errors()).toEqual([])
})
