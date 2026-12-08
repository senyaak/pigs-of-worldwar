// PHASE 002 — ALT-TAB: a hidden window holds the sound with the world.
//
// Play's report, word for word (docs/facts/pause.md): "в игре при альт-табе
// останавливается — пуля например не летит дальше пока не вернусь, а вот
// инструктор говорит дальше". The browser stops calling for frames when the
// window cannot be seen, so the WORLD stands still on its own; the sound ran
// on its own clock and did not. This is the sound following the world.
//
// HOW THE WINDOW IS HIDDEN, and why it is not hidden for real. The suite's
// window is built with background throttling OFF (src/main/index.ts), and
// Electron then reports the page VISIBLE whatever the window does: hiding it,
// minimising it and turning throttling back on afterwards were each tried
// from the main process, and `document.visibilityState` read `visible`
// through all of them. So the page is TOLD it is hidden — its own
// `visibilityState` answered and its own `visibilitychange` sent — and what
// is under test is everything from that event on. The browser firing it when
// a window is alt-tabbed away is the browser's, not ours.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { debugState, press, release } from '../controller'
import { openBattle } from '../load'

/** The game's one audio context, as `pow.audio()` reads it (audio/bank.ts). */
const audio = (page: Page): Promise<{ state: AudioContextState; time: number } | null> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { audio?(): { state: AudioContextState; time: number } | null } }).pow
    return pow?.audio?.() ?? null
  })

const visibility = (page: Page): Promise<DocumentVisibilityState> => page.evaluate(() => document.visibilityState)

const paused = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { battle?: { paused(): boolean } } }).pow
    return pow?.battle?.paused() ?? false
  })

/** The page told it is hidden, or shown again (see the top of the file). */
const setHidden = (page: Page, hidden: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    if (wanted) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    } else {
      // The document's own answers come back from its prototype.
      delete (document as unknown as Record<'visibilityState' | 'hidden', unknown>).visibilityState
      delete (document as unknown as Record<'visibilityState' | 'hidden', unknown>).hidden
    }
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

test('a hidden window holds the sound, and showing it lets the sound and the battle go on', async ({
  app
}) => {
  const { page } = app
  await openBattle(page)

  // The context is up and its clock is moving before anything is hidden.
  const before = await audio(page)
  expect(before?.state).toBe('running')
  await expect.poll(async () => (await audio(page))?.time ?? 0).toBeGreaterThan(before?.time ?? 0)

  try {
    await setHidden(page, true)
    await expect.poll(() => visibility(page)).toBe('hidden')

    // HELD: suspended, the sergeant's line with everything else — he speaks
    // through this context (audio/speech.ts) — and its clock stands still.
    await expect.poll(async () => (await audio(page))?.state).toBe('suspended')
    const held = (await audio(page))?.time
    await page.waitForTimeout(300)
    expect((await audio(page))?.time).toBe(held)
    // …and it is not the PAUSE. Hiding stops nothing of the battle's own:
    // no menu comes up, the way none does in a game of more than one
    // player ("в мп вообще никаких остановок", docs/facts/pause.md).
    expect(await paused(page)).toBe(false)
  } finally {
    await setHidden(page, false)
  }

  await expect.poll(() => visibility(page)).toBe('visible')
  // GOES ON: running again, and from where it stood.
  await expect.poll(async () => (await audio(page))?.state).toBe('running')
  const shown = (await audio(page))?.time ?? 0
  await expect.poll(async () => (await audio(page))?.time ?? 0).toBeGreaterThan(shown)

  // …and so does the battle: the pig walks.
  const from = await debugState(page)
  await press(page, 'walkForward')
  await page.waitForTimeout(300)
  await release(page, 'walkForward')
  const to = await debugState(page)
  expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(1)
  expect(app.errors()).toEqual([])
})
