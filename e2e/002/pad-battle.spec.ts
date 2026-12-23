// PHASE 002 (app) — A JOYSTICK'S BUTTONS IN A BATTLE (#802).
//
// What each button does, which held one is a press, whose turn it serves and
// what is rebound are pinned in `unit/battlePad.spec.ts`; this proves that the
// running app reads the buttons and that the player sees what they do.
//
// The pad comes in where a real one does, the browser's gamepad
// (src/renderer/src/input/pad.ts), and no key event is made. The exe picks the
// joystick on every visit to the main menu (0x426D4E..0x426D70), so the pad is
// plugged in first and the menu visited again.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { debugState, holding, peakNodeY, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'
import { AUTHORED_HEIGHT } from '../../src/renderer/src/ui/hud/layout'
import { LAYOUT as PAUSE_LAYOUT } from '../../src/renderer/src/ui/pauseMenu'

/** The defaults' button indices (0x4823D2..0x482432). */
const FIRE = 0
const WEAPONS_MENU = 1
const JUMP = 3
const ACTION = 4
const PAUSE = 8

interface FakePad {
  axes: [number, number]
  buttons: { pressed: boolean }[]
}
interface Host {
  fakePad?: FakePad
  pow: {
    give(skill: number): boolean
    battle: { menu(): { row: number } | null }
    debug: { legs(): { jumpReady: boolean } }
  }
}

/** Plug a pad into the browser's list: one pad, 32 buttons up. */
const plugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pad = {
      connected: true,
      axes: [0, 0] as [number, number],
      buttons: Array.from({ length: 32 }, () => ({ pressed: false }))
    }
    ;(window as unknown as Host).fakePad = pad
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
  })

/** Take it out again: the browser's own list comes back. */
const unplugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    delete (window as unknown as Host).fakePad
    delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
  })

/** Put the pad like this, and let the battle pass over it. */
async function put(page: Page, buttons: number[], stick: [number, number] = [0, 0]): Promise<void> {
  await page.evaluate(
    ({ buttons, stick }) => {
      const pad = (window as unknown as Host).fakePad
      if (pad === undefined) throw new Error('no pad plugged in')
      pad.axes = stick
      pad.buttons.forEach((button, index) => (button.pressed = buttons.includes(index)))
    },
    { buttons, stick }
  )
  await advance(page, 2 * EXE_FRAME_MS)
}

/** One button down and up again. */
async function strike(page: Page, button: number): Promise<void> {
  await put(page, [button])
  await put(page, [])
}

const pauseRow = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const menu = (window as unknown as Host).pow.battle.menu()
    return menu === null ? null : menu.row
  })

/** What the dashboard's canvas shows: the share of opaque pixels over the skill
 * menu's body, W − 312 to the right edge (0x4592E0), and how many of the pause
 * title's green there are in its own box. */
const painted = (page: Page): Promise<{ menu: number; pause: number }> =>
  page.evaluate(
    ({ authored, half, top }) => {
      const canvas = document.getElementById('battle-hud')
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('no dashboard canvas')
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('the dashboard has no 2d context')
      const scale = canvas.height / authored
      const read = (x: number, y: number, width: number, height: number): Uint8ClampedArray =>
        context.getImageData(Math.round(x), Math.round(y), Math.round(width), Math.round(height)).data
      const body = read(canvas.width - 304 * scale, 153 * scale, 296 * scale, 180 * scale)
      let opaque = 0
      for (let i = 3; i < body.length; i += 4) if (body[i] > 200) opaque++
      const title = read(canvas.width / 2 - half * scale, top * scale, 2 * half * scale, 30 * scale)
      let green = 0
      for (let i = 0; i < title.length; i += 4) {
        if (title[i] < 40 && title[i + 1] > 100 && title[i + 2] < 40 && title[i + 3] > 200) green++
      }
      return { menu: opaque / (body.length / 4), pause: green }
    },
    {
      authored: AUTHORED_HEIGHT,
      half: PAUSE_LAYOUT.panel.halfWidth,
      top: PAUSE_LAYOUT.centreY - PAUSE_LAYOUT.panel.halfHeight + PAUSE_LAYOUT.title
    }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the pad jumps the pig, takes a weapon out of the menu, puts it away and pauses', async ({ app }) => {
  const { page } = app
  await plugPad(page)
  try {
    await openBattle(page, PROVING_GROUND)
    await leaveBattle(page)
    await expect(page.locator('#menu')).toBeVisible()
    await openBattle(page, PROVING_GROUND)
    await page.evaluate((skill) => (window as unknown as Host).pow.give(skill), SKILL.RIFLE)
    await holdClock(page)
    await put(page, [])

    // exe: 0x4823D2 — ACTION // CANCEL, button 4, puts away what is in hand.
    await strike(page, ACTION)
    await advanceUntil(page, 'the hand emptied', async () => (await holding(page)) === null)
    expect((await painted(page)).menu, 'no menu before it is opened').toBeLessThan(0.5)

    // exe: 0x4823EA — WEAPONS MENU, button 1.
    await strike(page, WEAPONS_MENU)
    await advanceUntil(page, 'the skill menu painted', async () => (await painted(page)).menu > 0.95)
    await page.screenshot({ path: test.info().outputPath('pad-battle-menu.png') })
    // exe: 0x4823DB, 0x493333 — FIRE // SELECT, button 0, takes what is under
    // the cursor, and the press does not go on to fire it.
    await strike(page, FIRE)
    expect(await holding(page), 'SELECT took nothing').not.toBeNull()
    await weaponOut(page)
    await strike(page, ACTION)
    await advanceUntil(page, 'the weapon put away', async () => (await holding(page)) === null)

    // exe: 0x4823E1 — JUMP, button 3; held on, it is one jump.
    await advanceUntil(page, 'the pig is ready to jump', () =>
      page.evaluate(() => (window as unknown as Host).pow.debug.legs().jumpReady)
    )
    const stood = await debugState(page)
    await put(page, [JUMP])
    expect(await peakNodeY(page, stood.nodeY - 20, 2_000), 'the button never jumped').toBeLessThan(stood.nodeY - 20)
    await page.screenshot({ path: test.info().outputPath('pad-battle-jump.png') })
    await put(page, [])

    // exe: 0x482417 — PAUSE, button 8.
    await strike(page, PAUSE)
    expect(await pauseRow(page), 'the button did not pause').toBe(0)
    expect((await painted(page)).pause, 'the pause is not painted').toBeGreaterThan(20)
    await page.screenshot({ path: test.info().outputPath('pad-battle-pause.png') })
    // exe: mode 8 of 0x49049E — the stick walks the rows, a row a push.
    await put(page, [], [0, 1])
    await put(page, [])
    expect(await pauseRow(page), 'the stick did not walk the pause').toBe(1)
    await put(page, [], [0, -1])
    await put(page, [])
    expect(await pauseRow(page)).toBe(0)
    // exe: 0x492118 — FIRE's bit chooses, here CONTINUE.
    await strike(page, FIRE)
    expect(await pauseRow(page), 'SELECT did not go on').toBeNull()
  } finally {
    await unplugPad(page)
  }
  expect(app.errors()).toEqual([])
})
