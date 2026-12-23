// PHASE 001 — A JOYSTICK IN THE MENUS (#949). The rule, the lobby and the
// address entry are `unit/menuPad.spec.ts`; this proves that the app polls the
// pad on its front end and that a press moves the menu on the screen.
//
// The pad comes in where a real one does, the browser's gamepad
// (src/renderer/src/input/pad.ts), and no key event is made. The app is the
// spec's own: its launch has shown no pad yet, and the binding made here goes
// with it. The clock is held, so "a second held" is 25 polls and not a wait.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { PHASE_ENV, launchApp } from '../launch'
import { tap } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { labels, selection } from '../menu'
import type { Screen } from '../menu'
import { EXE_FRAME_MS } from '../view'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The screen's JOY BUTTON n is index n − 1 (0x42DE80). */
const BUTTON_1 = 0
const BUTTON_5 = 4
/** JOY BUTTON 4, JUMP's by default (0x482340): the menus have no use for it. */
const BUTTON_4 = 3
/** A button no word holds by default; a word takes the first sixteen alone
 * (0x42E2AB). */
const BUTTON_14 = 13
/** CONTROLLER SETUP's JUMP. */
const JUMP_ROW = 6

interface FakePad {
  axes: [number, number]
  buttons: { pressed: boolean }[]
}
type Host = {
  fakePad?: FakePad
  pow: Record<Screen, { flipping(): boolean }> & { controllerSetup: { armed(): boolean; pads(): (string | null)[] } }
}

/** What the player does to the pad. */
interface Push {
  stick?: [number, number]
  buttons?: number[]
}

/** Plug a pad in with a button down, as the browser first shows one. */
const plug = (page: Page, button: number): Promise<void> =>
  page.evaluate((down) => {
    const pad = {
      connected: true,
      axes: [0, 0] as [number, number],
      buttons: Array.from({ length: 32 }, (_, index) => ({ pressed: index === down }))
    }
    ;(window as unknown as Host).fakePad = pad
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
    window.dispatchEvent(new Event('gamepadconnected'))
  }, button)

/** Put the pad like this for `frames` front-end frames, and the one they may
 * begin inside. */
async function hold(page: Page, { stick = [0, 0], buttons = [] }: Push, frames = 1): Promise<void> {
  await page.evaluate(
    ({ stick, buttons }) => {
      const pad = (window as unknown as Host).fakePad
      if (pad === undefined) throw new Error('no pad plugged in')
      pad.axes = stick
      pad.buttons.forEach((button, index) => (button.pressed = buttons.includes(index)))
    },
    { stick, buttons }
  )
  await advance(page, (frames + 1) * EXE_FRAME_MS)
}

/** One push, let go again. */
async function press(page: Page, push: Push): Promise<void> {
  await hold(page, push)
  await hold(page, {})
}

const standing = (page: Page, screen: Screen): Promise<void> =>
  advanceUntil(page, `${screen} never stood`, () =>
    page.evaluate((which) => !(window as unknown as Host).pow[which].flipping(), screen)
  )

const setup = (page: Page): Promise<{ armed: boolean; jump: string | null }> =>
  page.evaluate((row) => {
    const { controllerSetup } = (window as unknown as Host).pow
    return { armed: controllerSetup.armed(), jump: controllerSetup.pads()[row] }
  }, JUMP_ROW)

test('the pad moves the main menu a step a push, anything held blocks it, and the buttons select and go back', async () => {
  const launched = await launchApp({ envFile: PHASE_ENV })
  const { page } = launched
  const shoot = (name: string): Promise<Buffer> =>
    page.locator('#menu-screen').screenshot({ path: test.info().outputPath(name) })
  try {
    await expect.poll(() => labels(page)).toEqual(['ONE PLAYER', 'MULTI-PLAYER', 'OPTIONS', 'QUIT APPLICATION'])
    await holdClock(page)
    await standing(page, 'menu')
    expect(await selection(page)).toBe(0)

    // exe: 0x426D4E..0x426D70 — a pad plugged in is found with no step of the
    // player's; the press that shows it to the browser is a push like any other.
    await plug(page, BUTTON_4)
    await advance(page, 2 * EXE_FRAME_MS)
    // exe: 0x418376 — JUMP's button acts on nothing and blocks the stick (R3).
    await hold(page, { stick: [0, 1], buttons: [BUTTON_4] })
    expect(await selection(page), 'the stick moved the light under a held button').toBe(0)
    await shoot('pad-1-button-held.png')
    await hold(page, {})

    // exe: 0x4183CF — down; 0x418376 — once, however long it is held (R2).
    await hold(page, { stick: [0, 1] }, 25)
    expect(await selection(page)).toBe(1)
    await hold(page, {}, 25)
    await shoot('pad-2-one-push-down.png')
    await press(page, { stick: [0, 1] })
    expect(await selection(page)).toBe(2)

    // exe: 0x45DA0B, 0x418376 — a stick resting past the dead zone leaves the
    // whole pad dead (R3); LEFT and RIGHT do nothing on this menu.
    await hold(page, { stick: [0.6, 0] })
    await hold(page, { stick: [0.6, 0], buttons: [BUTTON_1] })
    await hold(page, { stick: [0.6, 1] })
    expect(await selection(page)).toBe(2)
    await expect(page.locator('#menu')).toBeVisible()
    await shoot('pad-3-stick-off-centre.png')
    await hold(page, {})

    // exe: 0x418394 — button 1 selects, 0x4183B7 — button 5 goes back (R1).
    await standing(page, 'menu')
    await press(page, { buttons: [BUTTON_1] })
    await advanceUntil(page, 'button 1 opened no OPTIONS', () => page.locator('#options').isVisible())
    await standing(page, 'options')
    await press(page, { buttons: [BUTTON_5] })
    await advanceUntil(page, 'button 5 did not go back', () => page.locator('#menu').isVisible())

    // CONTROLLER SETUP, by the pad: OPTIONS is still lit.
    await standing(page, 'menu')
    await press(page, { buttons: [BUTTON_1] })
    await advanceUntil(page, 'OPTIONS did not come up again', () => page.locator('#options').isVisible())
    const controls = (await labels(page, 'options')).indexOf('CONTROLS')
    expect(controls, 'OPTIONS has a CONTROLS bar').toBeGreaterThanOrEqual(0)
    while ((await selection(page, 'options')) < controls) await press(page, { stick: [0, 1] })
    await standing(page, 'options')
    await press(page, { buttons: [BUTTON_1] })
    await advanceUntil(page, 'CONTROLS opened nothing', () => page.locator('#controls').isVisible())
    await standing(page, 'controllerSetup')
    for (let row = await selection(page, 'controllerSetup'); row < JUMP_ROW; row++) await press(page, { stick: [0, 1] })
    expect(await selection(page, 'controllerSetup')).toBe(JUMP_ROW)
    // exe: 0x41839E — button 1 does nothing here (R5)…
    await press(page, { buttons: [BUTTON_1] })
    expect(await setup(page)).toEqual({ armed: false, jump: 'JOY BUTTON 4' })
    // exe: 0x418376..0x41838B — …and with RETURN's capture armed, the same poll
    // hands the next button to it.
    await tap(page, 'menuSelect')
    await advance(page, 2 * EXE_FRAME_MS)
    expect((await setup(page)).armed).toBe(true)
    await press(page, { buttons: [BUTTON_14] })
    expect(await setup(page)).toEqual({ armed: false, jump: 'JOY BUTTON 14' })
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})
