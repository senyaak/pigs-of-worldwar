// PHASE 001 — THE START-UP LAUNCHER (src/main/launcher.ts): the box every start
// of the game opens with, before its own window, the films and the menus
// (`[exe]` library/display-mode.md § The launcher, at every start, 0x481230
// called at 0x47F31D with no condition; library/launcher-box.md).
//
// Every other spec walks past it (`launcher` in e2e/launch.ts). Its page is a
// dialog of the platform's own controls and not one of the game's screens, so
// there is no controller behind it: it is driven by the keyboard itself.
//
// What the choices do in the game is e2e/002/detail-level.spec.ts.

import { expect, test } from '../app'
import type { Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

import { PHASE_ENV, TMP, launchApp } from '../launch'
import type { Launched } from '../launch'

const DIR = path.join(TMP, 'launcher')
const FILE = path.join(DIR, 'launch.bin')

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})
test.beforeEach(() => {
  rmSync(DIR, { recursive: true, force: true })
  mkdirSync(DIR, { recursive: true })
})
test.afterAll(() => rmSync(DIR, { recursive: true, force: true }))

const launcher = (): Promise<Launched> => launchApp({ envFile: PHASE_ENV, launcher: true, launchFile: FILE })

/** The lines the three lists stand on, once the box has been told what it
 * offers and is ready for a key. */
async function shown(page: Page): Promise<string[]> {
  await expect(page.locator('#detail option')).toHaveCount(3)
  return page.evaluate(() =>
    ['adaptor', 'mode', 'detail'].map((id) => {
      const list = document.getElementById(id)
      if (!(list instanceof HTMLSelectElement)) throw new Error(`no list ${id}`)
      return list.selectedOptions[0].text
    })
  )
}

/** Press `key` on the box and wait for the game's own window, on its menu. */
async function startsTheGame({ app, page }: Launched, key: string): Promise<Page> {
  const opened = app.waitForEvent('window')
  // Pressed and not let go: the box is gone before the key comes up.
  await page.keyboard.down(key)
  const game = await opened
  // The page of a second copy of the app, beside the suite's shared one, can take
  // five seconds to load (a plain launch waits for that in `firstWindow`).
  await game.waitForLoadState('load')
  await expect(game.locator('#menu')).toBeVisible()
  return game
}

test('R1: the box comes first, on a first start at 640x480 and High Detail, and Enter starts the game', async () => {
  const launched = await launcher()
  const { app, page } = launched
  // exe: library/launcher-box.md — DirectDraw's first device; display-mode.md —
  // 640 and 480 (0x4815F8, 0x481600); frontend/detail-level.md — level 0
  // (0x481608).
  expect(await shown(page)).toEqual(['Primary Display Driver', '640x480x16bpp', 'High Detail'])
  expect(app.windows(), 'the game’s own window waits for the box').toHaveLength(1)

  // exe: library/launcher-box.md § The template — the picture is 187 by 233.
  const picture = page.locator('#picture')
  await expect(picture).toBeVisible()
  expect(await picture.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([
    187, 233
  ])
  await page.screenshot({ path: test.info().outputPath('launcher.png') })

  // exe: library/launcher-box.md § Its keys — Start, the default button, has the
  // focus, and Tab goes round in the template's order.
  const round: (string | null)[] = []
  for (let stop = 0; stop < 5; stop++) {
    round.push(await page.evaluate(() => (document.activeElement ? document.activeElement.id : null)))
    await page.keyboard.press('Tab')
  }
  expect(round).toEqual(['start', 'quit', 'adaptor', 'mode', 'detail'])

  // …and Enter is Start from a list as well.
  await page.locator('#detail').focus()
  await startsTheGame(launched, 'Enter')
  await expect.poll(() => app.windows().length, { message: 'the box goes away' }).toBe(1)
  // exe: library/display-mode.md — written as `d%d x%d y%d l%d` (0x481AF0).
  expect(readFileSync(FILE, 'utf8')).toBe('d0 x640 y480 l0')
  await app.close()
})

test('R1: what was chosen is what the box opens with next time', async () => {
  const first = await launcher()
  await shown(first.page)
  // exe: library/launcher-box.md § Its keys — the arrows step the list that has
  // the focus; three times Tab from Start is the modes.
  for (const key of ['Tab', 'Tab', 'Tab', 'ArrowDown', 'Tab', 'ArrowDown']) await first.page.keyboard.press(key)
  expect(await shown(first.page)).toEqual(['Primary Display Driver', '800x600x16bpp', 'Medium Detail'])
  await startsTheGame(first, 'Enter')
  await first.app.close()

  const second = await launcher()
  expect(await shown(second.page)).toEqual(['Primary Display Driver', '800x600x16bpp', 'Medium Detail'])
  await second.app.close()
})

test('Quit, Esc and closing the box end the app without starting the game', async () => {
  // exe: library/display-mode.md — Quit ends the box with 0 (0x481494), closing
  // it too (0x4813F9), and the host then exits (0x47F324..0x47F367). Esc sends a
  // dialog's id 2, which is Quit's (library/launcher-box.md § Its keys).
  const ways: [string, (launched: Launched) => Promise<unknown>][] = [
    // Pressed and not let go: the app is gone before the key comes up.
    ['Esc', ({ page }) => page.keyboard.down('Escape')],
    [
      'Enter on Quit',
      async ({ page }) => {
        await page.keyboard.press('Tab')
        await page.keyboard.down('Enter')
      }
    ],
    ['the close box', ({ app }) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())]
  ]
  for (const [way, take] of ways) {
    const launched = await launcher()
    await shown(launched.page)
    let windows = 0
    launched.app.on('window', () => windows++)
    const ended = launched.app.waitForEvent('close')
    await take(launched)
    await ended
    expect(windows, `${way} opens no game`).toBe(0)
    expect(existsSync(FILE), `${way} remembers nothing`).toBe(false)
  }
})
