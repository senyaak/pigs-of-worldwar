// PLANTED reports, run by ../harness.spec.ts in a Playwright run of its own
// (./playwright.config.ts) — never by the suite: the file is not a `.spec.ts`.
//
// Most of these tests are MEANT to fail. Each plants one report in a running
// app, then waits for ever; the harness (../reports.ts) must end it at once,
// with that report as the reason. The outer spec reads how each one ended.

import { expect, test } from '@playwright/test'

import { launchApp } from '../launch'
import type { LaunchOptions, Launched } from '../launch'
import { labels, nudge } from '../menu'
import { ENV_FILE, SAVES } from './paths'

/** Nothing comes: only the harness can end a test waiting on this. */
const forever = (): Promise<void> => new Promise<void>(() => undefined)

async function atTheMenu(expected: LaunchOptions['expected']): Promise<Launched> {
  const launched = await launchApp({ envFile: ENV_FILE, saveDir: SAVES, expected })
  await expect(launched.page.locator('#menu')).toBeVisible()
  return launched
}

test('a console.error nobody named', async () => {
  const { page } = await atTheMenu([])
  await page.evaluate(() => console.error('planted: said in the console'))
  await forever()
})

test('an uncaught throw nobody named', async () => {
  const { page } = await atTheMenu([])
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('planted: thrown, uncaught')
    })
  })
  await forever()
})

test('a main-process failure nobody named', async () => {
  // On stderr only, in the marker the main reporter writes (src/main/failures.ts):
  // the page never hears of it, so only the main-process watch can end the test.
  const { app, page } = await atTheMenu([])
  // `app.evaluate` can fail before this (docs/testing.md § Fail fast).
  await expect
    .poll(async () => (await labels(page)).some((one) => one.length > 0), { message: 'the menu has no words yet' })
    .toBe(true)
  await app.evaluate(() => {
    process.stderr.write('[failure] planted: said by the main process\n')
  })
  await forever()
})

test('a report the spec named', async () => {
  const launched = await atTheMenu([/^planted: named$/])
  try {
    await launched.page.evaluate(() => console.error('planted: named'))
    await expect.poll(() => launched.errors).toEqual(['planted: named'])
  } finally {
    await launched.app.close()
  }
})

test('a report beside the one named', async () => {
  const { page } = await atTheMenu([/^planted: named$/])
  await page.evaluate(() => {
    console.error('planted: named')
    console.error('planted: not the one named')
  })
  await forever()
})

test('a nudge on a bar that never moves', async () => {
  // Not a report: a broken SCREEN. Three bars, the lit one pinned to the top,
  // so up off the top never wraps. `nudge` must fail at its own bound, naming
  // the bar it stayed on and the one it expected, well inside PLANTED_TIMEOUT.
  const { page } = await atTheMenu([])
  await page.evaluate(() => {
    const pow = (window as unknown as {
      pow: {
        menu: {
          selected(): number
          labels(): string[]
          values(): null[]
          flipping(): boolean
        }
      }
    }).pow
    pow.menu = {
      selected: () => 0,
      labels: () => ['ONE', 'TWO', 'THREE'],
      values: () => [null, null, null],
      flipping: () => false
    }
  })
  await nudge(page, 'menuUp')
})
