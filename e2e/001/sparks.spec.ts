// PHASE 001 — the SPARKS off the frontend's machinery (ui/particles/sparks.ts,
// on the one list of ui/particles/list.ts; the numbers are held in
// unit/machinerySparks.spec.ts). What this spec owns is the screen: that the
// main menu throws bursts as it slams in, and that a burst is really painted
// in the warm colours of its ramp.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { tap } from '../controller'
import { choose, goBack, standing } from '../menu'

interface Counts {
  clouds: number
  puffs: number
  bursts: number
  sparks: number
}

interface SparkHooks {
  pow?: {
    frontendParticles?: {
      counts(): Counts
      sparks(x: number, y: number, vx: number, vy: number): void
    }
    menu?: { flipping(): boolean }
    volumeControl?: { open(): boolean; flipping(): boolean }
  }
  /** The most bursts seen on the list on any frame since the recorder began. */
  sparkWatch?: { most: number; stop: boolean }
}

const menuStanding = (page: Page): Promise<void> =>
  expect
    .poll(() => page.evaluate(() => (window as unknown as SparkHooks).pow?.menu?.flipping() ?? true))
    .toBe(false)

/** VOLUME CONTROL: over OPTIONS or not, and still moving or not. */
const panel = (page: Page): Promise<{ open: boolean; flipping: boolean }> =>
  page.evaluate(() => {
    const volume = (window as unknown as SparkHooks).pow?.volumeControl
    if (!volume) throw new Error('window.pow.volumeControl is missing')
    return { open: volume.open(), flipping: volume.flipping() }
  })

test('the main menu throws sparks as it slams in', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()

  // Watch the list every painted frame while the menu comes back: a burst
  // lives eight 40 ms ticks, so a frame-by-frame look cannot miss one.
  await page.evaluate(() => {
    const hooks = window as unknown as SparkHooks
    const particles = hooks.pow?.frontendParticles
    if (!particles) throw new Error('the particle list is not exposed')
    const watch = { most: 0, stop: false }
    hooks.sparkWatch = watch
    const look = (): void => {
      watch.most = Math.max(watch.most, particles.counts().bursts)
      if (!watch.stop) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await goBack(page, 'onePlayer')
  await expect(page.locator('#menu')).toBeVisible()
  await menuStanding(page)
  const most = await page.evaluate(() => {
    const watch = (window as unknown as SparkHooks).sparkWatch
    if (!watch) return -1
    watch.stop = true
    return watch.most
  })
  // exe: frontend/particles.md, 0x423F9D — three new bursts on every tick the
  // drop falls faster than 2 (0x423FC0..0x42402A), each alive eight ticks.
  expect(most).toBeGreaterThanOrEqual(3)
  expect(app.errors()).toEqual([])
})

test('#794 R1: the menu\'s plates turning over kill the sparks in the air', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await standing(page, 'onePlayer')
  await holdClock(page)
  await tap(page, 'menuBack')
  // The list after every drawn frame of the menu's slam, two seconds of it.
  const bursts = await page.evaluate(async () => {
    const particles = (window as unknown as SparkHooks).pow?.frontendParticles
    if (!particles) throw new Error('the particle list is not exposed')
    if (!window.heldClock) throw new Error('the clock is running: hold it before stepping it')
    const seen: number[] = []
    await window.heldClock.watch(2000, () => {
      const now = particles.counts().bursts
      if (seen.at(-1) !== now) seen.push(now)
    })
    return seen
  })
  // exe: 0x423F57..0x423F75 asks the plates for frame 6 once the drop is past
  // -50, which clears the settled flag for that tick (0x423E60), and a burst
  // whose pump finds it clear is dead (0x41A0C6). The drop is still falling
  // faster than 2 a tick on (0x423F9D), so three more bursts follow: the list
  // is emptied in the middle of the slam, where bursts living out their eight
  // ticks would leave it full.
  const thrown = bursts.findIndex((count) => count > 0)
  const emptied = bursts.indexOf(0, thrown)
  expect(thrown, `the slam threw no sparks: ${bursts.join(' ')}`).toBeGreaterThanOrEqual(0)
  expect(bursts.slice(emptied), `the bursts on the list, change by change: ${bursts.join(' ')}`).toEqual([0, 3, 0])
})

test('#794 UNCHANGED for a record leaving, an overlay\'s too: VOLUME CONTROL sinking away kills a burst', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await standing(page, 'options')
  await choose(page, 'AUDIO', 'options')
  await expect.poll(() => panel(page)).toEqual({ open: true, flipping: false })
  await holdClock(page)

  /** The bursts on the list three ticks after one was thrown, of its eight. */
  const thrown = (): Promise<number> =>
    page.evaluate(async () => {
      const particles = (window as unknown as SparkHooks).pow?.frontendParticles
      if (!particles) throw new Error('the particle list is not exposed')
      if (!window.heldClock) throw new Error('the clock is running: hold it before stepping it')
      particles.sparks(21, 125, 0, 0)
      await window.heldClock.watch(120, () => {})
      return particles.counts().bursts
    })
  // exe: 0x427879 - the panel stands over OPTIONS with nothing over it.
  expect(await thrown(), 'under a panel standing').toBe(1)

  await tap(page, 'menuBack')
  await advance(page, 40)
  // exe: 0x42A27A - the panel's own walk, on every tick of its way out; the
  // burst whose pump finds the flag clear is dead (0x41A0C6).
  expect(await thrown(), 'under a panel on its way out').toBe(0)
  expect(await panel(page), 'and it is still on its way').toEqual({ open: true, flipping: true })

  await advanceUntil(page, 'the panel is gone', async () => !(await panel(page)).open, 4000)
  // The flag is up again. OPTIONS drops back to its rest and throws bursts of
  // its own on the way (0x423F9D), so the count is no longer one.
  expect(await thrown(), 'over OPTIONS again').toBeGreaterThan(0)
  await letClockGo(page)
  await goBack(page, 'options')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('a burst is painted where it is thrown, hot yellow going red', async ({ app }) => {
  const { page } = app
  await menuStanding(page)
  await holdClock(page)
  // The left rack's own site (21, 125), thrown still so its sparks stay in
  // the box: they fall from it, a unit more each tick (0x41A1C0).
  const added = await page.evaluate(async () => {
    const hooks = (window as unknown as SparkHooks).pow?.frontendParticles
    const element = document.getElementById('menu-screen') as HTMLCanvasElement | null
    const context = element?.getContext('2d')
    if (!hooks || !context) throw new Error('no particle list or no menu canvas')
    const box = { x: 21 - 16, y: 250 - 16, w: 32, h: 64 }
    const channels = (): [number, number, number] => {
      const pixels = context.getImageData(box.x, box.y, box.w, box.h).data
      const sum: [number, number, number] = [0, 0, 0]
      for (let i = 0; i < pixels.length; i += 4) {
        sum[0] += pixels[i]
        sum[1] += pixels[i + 1]
        sum[2] += pixels[i + 2]
      }
      return sum
    }
    const { heldClock } = window
    if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
    const before = channels()
    hooks.sparks(21, 125, 0, 0)
    // Three ticks of throwing is twelve sparks; read the frame that shows them.
    await heldClock.until('twelve sparks thrown', () => hooks.counts().sparks >= 12, 2000)
    await heldClock.frame()
    const after = channels()
    return { sparks: hooks.counts().sparks, added: after.map((value, i) => value - before[i]) }
  })
  expect(added.sparks).toBeGreaterThanOrEqual(12)
  // exe: 0x41A1D0 — a spark is (127, 120, 50) at birth and (85, 23, 6) at
  // its last tick: blue always the least of the three. ADDED (flags 0x51), so
  // the box gains red, and green, above blue. A grey steam puff drifting
  // through would add the three alike and leave the differences standing.
  const [red, green, blue] = added.added
  expect(red - blue).toBeGreaterThan(500)
  expect(green - blue).toBeGreaterThan(0)
  expect(app.errors()).toEqual([])
})
