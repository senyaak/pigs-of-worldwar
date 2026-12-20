// PHASE 002 — ALT-TAB: the battle runs on, and every sound but the music goes
// silent and plays on, until the window is back.
//
// What the original does, `[exe]`, `library/window-focus.md`
// (senyaak/pigs-disasm#648), as docs/facts/pause.md carries it:
// - the battle does not stop — the minimise's byte (0x47EA4D) is read by the
//   battle only in a mode it never enters (0x47F9F1), so the turn clock counts
//   and the battle steps behind the desktop;
// - no DirectSound buffer asks for global focus (0x43E15F, 0x43D650), so every
//   effect and spoken line is silenced while the window is not in front and
//   plays on unheard; the CD music is not touched (unit/audioFocus.spec.ts
//   walks the mix).
//
// HOW THE WINDOW GOES AWAY. It is MINIMISED for real, from the main process,
// which takes nothing from whoever is at the desktop. Its FOCUS is the page's
// own `focus` and `blur` events, which is what the app listens to
// (audio/focus.ts): the suite's window is shown inactive and never has the
// focus (src/main/index.ts, POW_NO_FOCUS), and giving it the real focus would
// take the foreground from the desktop the suite runs on.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, hud } from '../controller'
import { openBattle } from '../load'

interface Reading {
  state: AudioContextState
  time: number
  sound: number
}

/** The game's one audio context, as `pow.audio()` reads it (audio/mixer.ts). */
const audio = async (page: Page): Promise<Reading> => {
  const reading = await page.evaluate(() => {
    const pow = (window as unknown as { pow?: { audio?(): Reading | null } }).pow
    return pow?.audio?.() ?? null
  })
  if (reading === null) throw new Error('the game has no audio context — pow.audio() is missing or null')
  return reading
}

const paused = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { battle?: { paused(): boolean } } }).pow
    return pow?.battle?.paused() ?? false
  })

/** The window come to the front, or gone from it, as the page hears it. */
const focus = (page: Page, front: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    window.dispatchEvent(new Event(wanted ? 'focus' : 'blur'))
  }, front)

test('alt-tab: the battle runs on, the sound goes silent and plays on, and comes back where it got to', async ({
  app,
  shared
}) => {
  const { page } = app
  await openBattle(page)
  await beginTurn(page)

  await focus(page, true)
  expect((await audio(page)).sound).toBe(1)

  const clock = (await hud(page)).seconds
  const before = await audio(page)
  try {
    await focus(page, false)
    const minimised = await shared.app.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows()
      window.minimize()
      return window.isMinimized()
    })
    expect(minimised).toBe(true)

    // SILENT: the effects and the speech, the sergeant's included, go quiet
    // (exe: library/window-focus.md § The sound — no buffer has GLOBALFOCUS).
    expect((await audio(page)).sound).toBe(0)
    // …and the BATTLE RUNS ON, at its usual pace: its turn clock counts two
    // seconds down behind the desktop within four (exe: library/window-focus.md,
    // 0x47F9F1 — the byte stops nothing; 25 steps a second). A minimised
    // window gets about three frames a second, and on those alone the clock
    // would count barely one (three/scene.ts, the timer).
    await expect
      .poll(async () => (await hud(page)).seconds, {
        message: 'the turn clock stood still, or crawled, behind the desktop',
        timeout: 4000
      })
      .toBeLessThanOrEqual(clock - 2)
    // …with no pause of its own.
    expect(await paused(page)).toBe(false)
    // The sound PLAYS ON unheard: its clock runs, it is not suspended.
    const away = await audio(page)
    expect(away.state).toBe('running')
    expect(away.time).toBeGreaterThan(before.time)
    expect(away.sound).toBe(0)
  } finally {
    await shared.app.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows()
      window.showInactive()
    })
    await focus(page, true)
  }

  // BACK: heard again, from where it has got to — the clock never stopped.
  const back = await audio(page)
  expect(back.sound).toBe(1)
  expect(back.state).toBe('running')
  await expect.poll(async () => (await audio(page)).time).toBeGreaterThan(back.time)
  expect(app.errors()).toEqual([])
})
