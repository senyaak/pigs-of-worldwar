// PHASE 002 (app) — A SAMPLER ON THE HELD CLOCK SEES THE SAME FRAMES EVERY TIME.
//
// `window.heldClock.watch` and `.until` are what a spec samples with inside the
// page (docs/testing.md § The held clock). What they promise is counted here off
// the page's own frames and clock: one look a frame, as many on every run, and a
// wait that fails with its own reason. No battle: the clock is the page's, on
// the menu as anywhere.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { holdClock } from '../heldClock'
import { STEP_SECONDS } from '../../src/lib/game/engine'

/** What one watch saw: the held time and the frames drawn at each look. */
const looks = (page: Page, ms: number, every?: number): Promise<{ at: number; frames: number }[]> =>
  page.evaluate(
    async ({ ms, every }) => {
      const { heldClock } = window
      if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
      let frames = 0
      let counting = true
      const count = (): void => {
        if (!counting) return
        frames++
        requestAnimationFrame(count)
      }
      requestAnimationFrame(count)
      const start = performance.now()
      const seen: { at: number; frames: number }[] = []
      await heldClock.watch(ms, () => seen.push({ at: performance.now() - start, frames }), every)
      counting = false
      return seen
    },
    { ms, every }
  )

test('a watch looks once on every frame, and as often on every run', async ({ app }) => {
  const { page } = app
  await holdClock(page)
  const runs = [await looks(page, 1000), await looks(page, 1000), await looks(page, 1000)]
  for (const run of runs) {
    // A second of steps, a look each, the frame of that step drawn before it.
    expect(run).toHaveLength(1 / STEP_SECONDS)
    for (const [i, one] of run.entries()) {
      expect(one.frames, `look ${i}: frames drawn`).toBe(i + 1)
      expect(one.at, `look ${i}: held time`).toBeCloseTo((i + 1) * STEP_SECONDS * 1000, 0)
    }
  }
  expect(app.errors()).toEqual([])
})

test('a watch looks as far apart as it is told, longer than a frame or shorter', async ({ app }) => {
  const { page } = app
  await holdClock(page)
  const ticks = await looks(page, 100, 40)
  expect(ticks.map((one) => Math.round(one.at))).toEqual([40, 80, 100])
  // 40 ms is two frames and a bit, drawn as three.
  expect(ticks[0].frames).toBe(3)
  const quick = await looks(page, 100, 5)
  expect(quick.map((one) => one.frames)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  expect(quick[19].at).toBeCloseTo(100, 0)
  expect(app.errors()).toEqual([])
})

/** How far an `until` ran before `after` ms were up, and what it failed with. */
const waited = (page: Page, after: number, within: number): Promise<{ ran: number; failure: string | null }> =>
  page.evaluate(
    async ({ after, within }) => {
      const { heldClock } = window
      if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
      const start = performance.now()
      const ran = (): number => performance.now() - start
      const failure = await heldClock
        .until('the thing waited for', () => ran() >= after, within)
        .then(() => null, String)
      return { ran: ran(), failure }
    },
    { after, within }
  )

test('an until ends on the frame it waits for, and past its limit it fails with its reason', async ({ app }) => {
  const { page } = app
  await holdClock(page)
  expect(await waited(page, 0, 1000), 'already so').toEqual({ ran: 0, failure: null })
  const met = await waited(page, 110, 1000)
  expect(met.failure).toBeNull()
  expect(met.ran, 'the first frame past 110 ms, the seventh').toBeCloseTo(7 * STEP_SECONDS * 1000, 0)
  const late = await waited(page, 5000, 500)
  expect(late.failure).toBe('Error: the thing waited for: not within 500 ms of the held clock')
  expect(late.ran).toBeCloseTo(500, 0)
  expect(app.errors()).toEqual([])
})
