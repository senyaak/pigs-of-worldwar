// PHASE 002 — the skill menu as the exe draws it: the FACETIMS frame against
// the right edge, the caption of the cursor's cell white or grey, and the
// menu sliding away once shut.
//
// `skills/menu-draw.md` in the disasm repo; the slide picture by picture and
// every place are pinned number by number in unit/skillMenuDraw.spec.ts. This
// is the paint check: the menu is opened through the real controller and what
// the dashboard's canvas holds is counted. The weapon slot's counter is read
// only to know WHEN to look.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { press, release, tap } from '../controller'
import { openBattle } from '../load'
import { SKILL } from '../../src/lib/game/skills'

/** Wait inside the page, a frame at a time, until the menu has come all the
 * way in (`rest`, the counter at 0 with the slot holding it) or has gone
 * (`gone`, the slot clear). A debug read: it only says when to look. */
const slideUntil = (page: Page, want: 'rest' | 'gone', ms = 10_000): Promise<void> =>
  page.evaluate(
    async ({ want, ms }) => {
      interface Slide {
        held: number
        counter: number
        drawn: number | null
      }
      const pow = (window as unknown as { pow?: { hud?: { dial(): { slot: Slide } } } }).pow
      if (!pow?.hud) throw new Error('no dashboard is up — window.pow.hud is missing')
      const hud = pow.hud
      const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
      const holds = (): boolean => {
        const { slot } = hud.dial()
        return want === 'rest' ? slot.held !== 0 && slot.drawn === 0 : slot.held === 0 && slot.drawn === null
      }
      const deadline = performance.now() + ms
      while (!holds()) {
        if (performance.now() >= deadline) throw new Error(`the menu never got ${want}: ${JSON.stringify(hud.dial().slot)}`)
        await frame()
      }
      // Two more frames, so the picture that drew it is on the canvas.
      await frame()
      await frame()
    },
    { want, ms }
  )

/** What the canvas holds of the menu, in the 640×480 units it is laid out in. */
interface Seen {
  /** The share of opaque pixels in the frame's own column 4 px in from its
   * left edge, W − 312 + 4, and in the column 4 px left of it, over the grid's
   * height. */
  inside: number
  outside: number
  /** The share of opaque pixels over the frame's body. */
  body: number
  /** Caption pixels along the strip: SMALL's bright body, 248, as painted
   * white (255) or grey (128), 248 or 124. The font's own mid greys can
   * read as 124 under white too; under grey nothing is left above 235. */
  white: number
  grey: number
}

const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('the dashboard has no 2d context')
    const scale = canvas.height / 480
    const width = canvas.width / scale
    const left = width - 312
    // The grid's rows, y 133 + 20 .. 133 + 200, clear of the dial above.
    const y0 = Math.round(153 * scale)
    const y1 = Math.round(333 * scale)
    const column = (x: number): number => {
      const pixels = context.getImageData(Math.round(x * scale), y0, 1, y1 - y0).data
      let opaque = 0
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 200) opaque++
      return opaque / (y1 - y0)
    }
    const bx = Math.round((left + 8) * scale)
    const body = context.getImageData(bx, y0, Math.round((width - 8) * scale) - bx, y1 - y0).data
    let opaque = 0
    for (let i = 3; i < body.length; i += 4) if (body[i] > 200) opaque++
    // The caption: from 25 in, 215 below the top (348), SMALL stretched to 24.
    const sx = Math.round((left + 25) * scale)
    const strip = context.getImageData(sx, Math.round(348 * scale), Math.round((width - 30) * scale) - sx, Math.round(24 * scale)).data
    let white = 0
    let grey = 0
    for (let i = 0; i < strip.length; i += 4) {
      if (strip[i + 3] < 200) continue
      const [r, g, b] = [strip[i], strip[i + 1], strip[i + 2]]
      if (r > 235 && g > 235 && b > 235) white++
      if (Math.abs(r - 124) < 8 && Math.abs(g - 124) < 8 && Math.abs(b - 124) < 8) grey++
    }
    return { inside: column(left + 4), outside: column(left - 4), body: opaque / (body.length / 4), white, grey }
  })

/** Walk the cursor from cell `from` to the cell of `skill`, one step right at
 * a time; returns that cell. */
async function cursorTo(page: Page, from: number, skill: number): Promise<number> {
  const index = await page.evaluate((skill) => {
    const pow = (window as unknown as { pow: { debug: { carrying(): { skill: number }[] } } }).pow
    return pow.debug.carrying().findIndex((slot) => slot.skill === skill)
  }, skill)
  expect(index, `skill ${skill} is carried, after cell ${from}`).toBeGreaterThan(from - 1)
  for (let step = from; step < index; step++) await tap(page, 'turnRight')
  return index
}

test('the skill menu stands at W − 312 in its FACETIMS frame, captions white or grey, and slides away', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'LIBERATE')

  // Three grenades and a mortar with none left, at the end of the pig's pack:
  // LIBERATE's grunt carries neither.
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: { give(skill: number, amount: number): boolean } }).pow
    pow.give(19, 3)
    pow.give(28, 0)
  })
  const before = await seen(page)
  expect(before.body, 'no menu before it is opened').toBeLessThan(0.5)

  await press(page, 'skills')
  await release(page, 'skills')
  await slideUntil(page, 'rest')
  // exe: 0x492FFD — every opening puts the cursor on the first cell
  // (`Game::ClearMenu`), whatever an earlier spec left it on.
  const at = await cursorTo(page, 0, SKILL.GRENADE)
  await page.waitForTimeout(100)
  const grenade = await seen(page)
  await page.screenshot({ path: test.info().outputPath('skill-menu-grenade.png') })

  // exe: 0x4592E0..0x45930E, 0x459430 — at rest the frame's left edge is
  // W − 312; its pieces are opaque (FACETIMS wepn01..wepn20), so the column
  // inside it is covered and the one outside is not.
  expect(grenade.inside, 'the frame starts at W − 312').toBeGreaterThan(0.9)
  expect(grenade.outside, 'and not before').toBeLessThan(0.5)
  expect(grenade.body, 'the frame covers its body').toBeGreaterThan(0.95)
  // exe: 0x4593A3..0x4593C5 — GRENADE X3 is printed white.
  // SMALL's own mid greys stay mid grey under white, so only the body tells.
  expect(grenade.white, 'the caption is white').toBeGreaterThan(60)

  // exe: 0x4593C7..0x4593DA — MORTAR X0 is printed grey (128, 128, 128).
  await cursorTo(page, at, SKILL.MORTAR)
  await page.waitForTimeout(100)
  const mortar = await seen(page)
  await page.screenshot({ path: test.info().outputPath('skill-menu-mortar.png') })
  test.info().annotations.push({ type: 'seen', description: JSON.stringify({ before, grenade, mortar }) })
  expect(mortar.grey, 'the caption is grey').toBeGreaterThan(60)
  expect(mortar.white, 'and not white').toBeLessThan(5)

  // exe: 0x4594CF..0x459540 — once shut it slides out over five pictures and
  // is gone (the panel clears the slot, 0x459AA1).
  await tap(page, 'action')
  await slideUntil(page, 'gone')
  const after = await seen(page)
  expect(after.inside, 'the frame has gone').toBeLessThan(0.5)
  expect(after.body, 'all of it').toBeLessThan(0.5)
})
