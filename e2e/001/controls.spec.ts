// PHASE 001 — CONTROLLER SETUP (record 41, kind 15), the screen OPTIONS'
// CONTROLS bar goes to (ui/controllerSetup.ts). The rules — the window, the
// blink, the capture's latch, the two stores — are `unit/controllerSetup.spec.ts`
// and `unit/controlBindings.spec.ts`; this drives the screen with the
// controller and a real pointer, and checks a rebound key where it is DRAWN.
//
// **Its subject is the keyboard**: a capture takes a physical key, so the
// rebind is a real key press (`page.keyboard`), the one thing here that does
// not go through the controller (docs/facts/input.md).

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { leaveBattle, test } from '../app'
import { debugState, peakNodeY, tap } from '../controller'
import { changedCentre, readRegion } from '../ink'
import { openBattle } from '../load'
import { choose, goBack, labels, lightBar, selection, values } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

interface SetupHooks {
  pads(): (string | null)[]
  phase(): string
  shown(): number[]
  armed(): boolean
  listening(): boolean
  poster(): number
  heard(): string[]
  keyBox(): { x: number; y: number; width: number; height: number }
}

/** Ask the screen's window one of its reads, by name. */
const ask = <K extends keyof SetupHooks>(page: Page, read: K): Promise<ReturnType<SetupHooks[K]>> =>
  page.evaluate((name) => {
    const hooks = (window as unknown as { pow?: { controllerSetup?: SetupHooks } }).pow?.controllerSetup
    if (!hooks) throw new Error('window.pow.controllerSetup is missing')
    return hooks[name]() as ReturnType<SetupHooks[K]>
  }, read)

/** A canvas point on the page, for a real pointer (`object-fit: contain`). */
const onPage = (page: Page, x: number, y: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    (at) => {
      const canvas = document.getElementById('controls-screen') as HTMLCanvasElement
      const box = canvas.getBoundingClientRect()
      const scale = Math.min(box.width / canvas.width, box.height / canvas.height)
      return {
        x: box.left + (box.width - canvas.width * scale) / 2 + at.x * scale,
        y: box.top + (box.height - canvas.height * scale) / 2 + at.y * scale
      }
    },
    { x, y }
  )

/** The poster unrolled and home, the words up. */
const arrived = (page: Page): Promise<void> =>
  expect.poll(() => ask(page, 'phase'), { message: 'the poster is still arriving' }).toBe('here')

/** Walk the light to a row with the keys. */
async function lightRow(page: Page, row: number): Promise<void> {
  while ((await selection(page, 'controllerSetup')) !== row) {
    await tap(page, (await selection(page, 'controllerSetup')) < row ? 'menuDown' : 'menuUp')
  }
}

/** SELECT, then a real key once the capture listens. */
async function rebind(page: Page, key: string): Promise<void> {
  await tap(page, 'menuSelect')
  // exe: the latch waits for a frame with no key down first (0x42E150).
  await expect.poll(() => ask(page, 'listening'), { message: 'the capture is not listening' }).toBe(true)
  await page.keyboard.press(key)
  await expect.poll(() => ask(page, 'armed'), { message: 'the capture took no key' }).toBe(false)
}

/** The rows' tops at rest: item records 66..71, y 250 stepping 85, squeezed
 * to 480 (`frontend/controller-setup.md`, 0x4C1B48). */
const ROW_Y = [146, 196, 245, 295, 345, 395]

test('CONTROLLER SETUP: CONTROLS opens it, it lists and rebinds, the swap holds, mouse and keys', async ({ app }) => {
  const { page } = app
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await lightBar(page, 'CONTROLS', 'options')
  const before = (await ask(page, 'heard')).length
  await tap(page, 'menuSelect')
  await expect(page.locator('#controls')).toBeVisible()
  await page.mouse.move(0, 0)
  await arrived(page)
  // exe: the poster unrolls to frame 6 (0x42515A) with Indu013 on frame 0
  // (0x425120).
  expect(await ask(page, 'poster')).toBe(6)
  expect((await ask(page, 'heard')).slice(before)).toContain('INDU013')

  // fetext 349..360, the twelve rows (0x42DF3F); the slash is fetext's `//`.
  expect(await labels(page, 'controllerSetup')).toEqual([
    'FORWARD', 'BACK', 'LEFT', 'RIGHT', 'ACTION', 'FIRE / SELECT', 'JUMP', 'WEAPONS MENU', 'AIM / LOOK',
    'ANGLE DOWN', 'ANGLE UP', 'PAUSE'
  ])
  // exe: the defaults, 0x482345..0x4823C9, named by fetext 361 + their place
  // in 0x4C0110; row 11 is word 14, ESC.
  expect(await values(page, 'controllerSetup')).toEqual([
    'UP KEY', 'DOWN KEY', 'LEFT KEY', 'RIGHT KEY', 'BACKSPC', 'SPACE', 'R.SHIFT', 'RETURN', 'R.CTRL',
    'PAGE DOWN', 'PAGE UP', 'ESC'
  ])
  // exe: the pad defaults 0x4823D2..0x482432 as JOY BUTTON + lowest bit + 1;
  // FORWARD..RIGHT carry none (0x42E053).
  expect(await ask(page, 'pads')).toEqual([
    null, null, null, null, 'JOY BUTTON 5', 'JOY BUTTON 1', 'JOY BUTTON 4', 'JOY BUTTON 2', 'JOY BUTTON 7',
    'JOY BUTTON 3', 'JOY BUTTON 6', 'JOY BUTTON 9'
  ])

  // THE WINDOW: six rows of twelve, following the light (0x4280FA).
  await lightRow(page, 0)
  expect(await ask(page, 'shown')).toEqual([0, 1, 2, 3, 4, 5])
  const moved = (await ask(page, 'heard')).length
  await lightRow(page, 6)
  expect(await ask(page, 'shown')).toEqual([1, 2, 3, 4, 5, 6])
  // exe: click1 and Indu013 on every move (0x42A163, 0x42A177).
  expect((await ask(page, 'heard')).slice(moved)).toEqual(expect.arrayContaining(['CLICK1', 'INDU013']))
  await lightRow(page, 11)
  await tap(page, 'menuDown')
  expect(await selection(page, 'controllerSetup'), 'DOWN stops at PAUSE: no wrap (0x42A15C)').toBe(11)
  expect(await ask(page, 'shown')).toEqual([6, 7, 8, 9, 10, 11])

  // A REBIND, and the SWAP: FIRE takes RETURN, and WEAPONS MENU, which held
  // it, takes FIRE's SPACE (the key store, 0x42E1D0).
  await lightRow(page, 5)
  // Row 5's key, from the first column past its LABEL's box (175..392,
  // unit/itemBox.spec.ts) to the end of its own: the lit label BLINKS, so a
  // band that reaches into it changes by itself.
  const keyLine = { x: 393, y: (await ask(page, 'keyBox')).y, width: 156, height: 16 }
  const spaceDrawn = await readRegion(page, 'controls-screen', keyLine)
  await rebind(page, 'Enter')
  const keys = await values(page, 'controllerSetup')
  expect(keys[5]).toBe('RETURN')
  expect(keys[7]).toBe('SPACE')
  // THE PAINT CHECK: the lit row's key is drawn with the new name.
  const keyCentre = async (): Promise<number | null> =>
    changedCentre(spaceDrawn, await readRegion(page, 'controls-screen', keyLine), keyLine)
  await expect.poll(keyCentre, { message: 'the new key is not drawn' }).not.toBeNull()
  // exe: 0x423E97 — kind 15's items stand on their boxes, nothing taken off:
  // SPACE and RETURN are both centred across 331..549 (unit/itemBox.spec.ts).
  const keyAt = await keyCentre()
  expect(Math.abs((keyAt ?? 0) - 440), `FIRE's key is off its box, at ${keyAt}`).toBeLessThan(3)
  await page.locator('#controls-screen').screenshot({ path: test.info().outputPath('controller-setup.png') })

  // THE POINTER: hovering a row walks the light to it, a click on the lit row
  // arms the capture, and the wheel scrolls.
  await lightRow(page, 0)
  const left = await onPage(page, 259, ROW_Y[2] + 6)
  await page.mouse.move(left.x, left.y)
  await expect.poll(() => selection(page, 'controllerSetup'), { message: 'hover on LEFT' }).toBe(2)
  await page.mouse.click(left.x, left.y)
  await expect.poll(() => ask(page, 'listening'), { message: 'a click arms the capture' }).toBe(true)
  await page.keyboard.press('KeyX')
  await expect.poll(async () => (await values(page, 'controllerSetup'))[2]).toBe('X')
  const wheel = await onPage(page, 259, 60)
  await page.mouse.move(wheel.x, wheel.y)
  const lit = await selection(page, 'controllerSetup')
  await page.mouse.wheel(0, 100)
  await expect.poll(() => selection(page, 'controllerSetup'), { message: 'the wheel is DOWN' }).toBe(lit + 1)

  // Put the defaults back the screen's own way: SPACE on FIRE swaps RETURN
  // back to WEAPONS MENU, LEFT KEY on LEFT drops the X.
  await page.mouse.move(0, 0)
  await lightRow(page, 5)
  await rebind(page, 'Space')
  await lightRow(page, 2)
  await rebind(page, 'ArrowLeft')
  expect((await values(page, 'controllerSetup')).slice(0, 8)).toEqual([
    'UP KEY', 'DOWN KEY', 'LEFT KEY', 'RIGHT KEY', 'BACKSPC', 'SPACE', 'R.SHIFT', 'RETURN'
  ])

  // A click off the poster is the back key, and ESC's way is the MAIN MENU:
  // the poster rolls up with Indu013 (0x426369) and the screen goes.
  const leaving = (await ask(page, 'heard')).length
  const off = await onPage(page, 40, 400)
  await page.mouse.click(off.x, off.y)
  await expect(page.locator('#menu')).toBeVisible()
  expect((await ask(page, 'heard')).slice(leaving)).toContain('INDU013')

  // …and ESC by the keys, the same way.
  // The main menu drives out before OPTIONS is the view: a press before then
  // lands on neither.
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await lightBar(page, 'CONTROLS', 'options')
  await tap(page, 'menuSelect')
  await expect(page.locator('#controls')).toBeVisible()
  await arrived(page)
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()

  expect(app.errors()).toEqual([])
})

/** OPTIONS → CONTROLS, the poster home. */
async function openSetup(page: Page): Promise<void> {
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await choose(page, 'CONTROLS', 'options')
  await expect(page.locator('#controls')).toBeVisible()
  await arrived(page)
}

/** The middles of the dark cells the board shows across canvas row `y`: the
 * runs of neutral grey over 20 pixels long, inside the poster's own 410. */
const cellsAcross = async (page: Page, y: number): Promise<number[]> => {
  const line = { x: 156, y, width: 410, height: 1 }
  const grey = (await readRegion(page, 'controls-screen', line)).map((pixel) => {
    const parts = [pixel >> 16, (pixel >> 8) & 0xff, pixel & 0xff]
    return Math.max(...parts) - Math.min(...parts) < 6 && parts[0] > 20 && parts[0] < 60
  })
  const middles: number[] = []
  let from = -1
  for (let i = 0; i <= grey.length; i++) {
    if (grey[i] && from < 0) from = i
    if (!grey[i] && from >= 0) {
      if (i - from > 20) middles.push(line.x + (from + i) / 2)
      from = -1
    }
  }
  return middles
}

test('CONTROLLER SETUP: the poster rests facing the player, its cells under the words', async ({ app }) => {
  const { page } = app
  await openSetup(page)
  // THE PAINT CHECK. exe: the seventh place of the poster's table holds
  // `pckey005` (0x4236FA), so the board faces the player: across its first
  // row, over the words, the two cells centre on the label box (175..392) and
  // the key box (331..549, unit/itemBox.spec.ts).
  const cells = await cellsAcross(page, 138)
  await page.locator('#controls-screen').screenshot({ path: test.info().outputPath('controller-poster.png') })
  expect(cells).toHaveLength(2)
  expect(Math.abs(cells[0] - 284), `the left cell is off the labels, at ${cells[0]}`).toBeLessThan(6)
  expect(Math.abs(cells[1] - 440), `the right cell is off the keys, at ${cells[1]}`).toBeLessThan(6)
  await closeSetup(page)
  expect(app.errors()).toEqual([])
})

/** Off the poster with BACKSPACE, to OPTIONS and to the main menu. */
async function closeSetup(page: Page): Promise<void> {
  await goBack(page, 'controllerSetup')
  await expect(page.locator('#options')).toBeVisible()
  await goBack(page, 'options')
  await expect(page.locator('#menu')).toBeVisible()
}

/** The acting pig's height, after `key` is struck for real. */
async function apexOf(page: Page, key: string): Promise<number> {
  const at = (await debugState(page)).nodeY
  await page.keyboard.press(key, { delay: 80 })
  return at - (await peakNodeY(page, at - 20, 1500))
}

test('a key rebound on CONTROLLER SETUP is the one the battle answers', async ({ app }) => {
  // Real keys: which key means what is the subject.
  const { page } = app
  await openSetup(page)
  await lightRow(page, 6)
  await rebind(page, 'KeyJ')
  expect((await values(page, 'controllerSetup'))[6]).toBe('J')
  await closeSetup(page)

  await openBattle(page)
  // exe: `[0x5208D8]`, the bindings in force, are what the pad word is built
  // from (`frontend/control-bindings.md`): JUMP is J now, and R.SHIFT, its
  // default (0x482375), is nothing.
  expect(await apexOf(page, 'ShiftRight'), 'the old key still jumps').toBeLessThan(5)
  expect(await apexOf(page, 'KeyJ'), 'the new key jumps').toBeGreaterThan(20)
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()

  // The default back, the screen's own way.
  await openSetup(page)
  await lightRow(page, 6)
  await rebind(page, 'ShiftRight')
  expect((await values(page, 'controllerSetup'))[6]).toBe('R.SHIFT')
  await closeSetup(page)
  expect(app.errors()).toEqual([])
})
