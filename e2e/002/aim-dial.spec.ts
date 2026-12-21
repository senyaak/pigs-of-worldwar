// PHASE 002 — the aim dial's face: green where the aim can go, red where it
// cannot, laid over the battle at a fifth of full strength.
//
// `library/aim-dial.md` in the disasm repo; lib/game/aimDial.ts is pinned
// number by number in unit/aimDial.spec.ts. This is the paint check: the
// weapon is taken out of the real menu, held open the five pictures the
// local player's choice needs (0x4594EF), and what the dashboard's canvas
// holds where the face is drawn is counted.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { holding, press, tap } from '../controller'
import { openBattle } from '../load'
import { SKILL } from '../../src/lib/game/skills'

/** The slice of the dial the waits read: a debug read, which only says WHEN to
 * look; what is seen is counted on the canvas. */
interface DialRead {
  level: number
  slot: { held: number; counter: number }
}

/** Wait inside the page, a frame at a time, until `want` holds of the dial. */
const dialUntil = (page: Page, want: 'settled' | 'chosen' | 'up', ms = 10_000): Promise<void> =>
  page.evaluate(
    async ({ want, ms }) => {
      const pow = (window as unknown as { pow?: { hud?: { dial(): DialRead } } }).pow
      if (!pow?.hud) throw new Error('no dashboard is up — window.pow.hud is missing')
      const hud = pow.hud
      const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
      const holds = (): boolean => {
        const dial = hud.dial()
        if (want === 'settled') return dial.slot.held === 0
        if (want === 'chosen') return dial.slot.counter === 0
        return dial.level === 51
      }
      const deadline = performance.now() + ms
      while (!holds()) {
        if (performance.now() >= deadline) throw new Error(`the dial never got ${want}: ${JSON.stringify(hud.dial())}`)
        await frame()
      }
    },
    { want, ms }
  )

/**
 * Take `skill` out of the menu the way a player who looks at it does: the menu
 * up until the slot's counter has run down to 0 — five pictures from a fresh
 * one (0x45927D) — and only then FIRE // SELECT. Wrong cell: open it again,
 * on its first cell (0x492FFD), and walk one cell further, as `chooseSkill`
 * does.
 */
async function chooseLooking(page: Page, skill: number, cells = 12): Promise<void> {
  for (let step = 0; step < cells; step++) {
    await dialUntil(page, 'settled')
    await press(page, 'skills')
    for (let move = 0; move < step; move++) await tap(page, 'turnRight')
    await dialUntil(page, 'chosen')
    await tap(page, 'fire')
    if ((await holding(page)) === skill) return
  }
  throw new Error(`skill ${skill} is not in the menu`)
}

/** Pixels of the face in the dial's corner of the dashboard's canvas: those at
 * the face's alpha, 51 of 255 (0x458634), split by which of the two colours
 * they are, 0x32C832 or 0xC83232 (0x45C197, 0x45C1E7). */
const face = (page: Page): Promise<{ green: number; red: number }> =>
  page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('the dashboard has no 2d context')
    // The dial's corner: the top right, a quarter of the width by a third of
    // the height, where nothing else of the dashboard is drawn.
    const x0 = Math.floor(canvas.width * 0.7)
    const h = Math.floor(canvas.height / 3)
    const pixels = context.getImageData(x0, 0, canvas.width - x0, h).data
    let green = 0
    let red = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = pixels[i + 3]
      if (alpha < 45 || alpha > 57) continue
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]]
      if (Math.abs(r - 50) < 12 && Math.abs(g - 200) < 12 && Math.abs(b - 50) < 12) green++
      if (Math.abs(r - 200) < 12 && Math.abs(g - 50) < 12 && Math.abs(b - 50) < 12) red++
    }
    return { green, red }
  })

test('the aim dial lights its face green for a rifle and green over red for a mortar', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'LIBERATE')

  // Nothing in hand: no face at all (0x45876A..0x458772).
  expect(await face(page), 'empty hands').toEqual({ green: 0, red: 0 })

  // Both in the pig's pack; then the hands emptied, so the menu is the way in.
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: { give(skill: number): boolean } }).pow
    pow.give(28)
    pow.give(7)
  })
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hands emptied' }).toBeNull()

  // A RIFLE, 7: all four quarters green (0x45C187..0x45C1D2).
  await chooseLooking(page, SKILL.RIFLE)
  await dialUntil(page, 'up')
  const rifle = await face(page)
  await page.screenshot({ path: test.info().outputPath('aim-dial-rifle.png') })
  // Measured 3257 at 640x480; the four fans less what the brass covers.
  expect(rifle.green, 'the rifle\'s face is green').toBeGreaterThan(2000)
  expect(rifle.red, 'and nothing red').toBe(0)

  // A MORTAR, 28: the steep upper quarter green, the other three red
  // (0x45C1E7..0x45C214).
  await chooseLooking(page, SKILL.MORTAR)
  await dialUntil(page, 'up')
  const mortar = await face(page)
  test.info().annotations.push({ type: 'face', description: JSON.stringify({ rifle, mortar }) })
  await page.screenshot({ path: test.info().outputPath('aim-dial-mortar.png') })
  // Measured 2362 red and 837 green.
  expect(mortar.red, 'three quarters red').toBeGreaterThan(1500)
  expect(mortar.green, 'one quarter green').toBeGreaterThan(400)
  expect(mortar.green, 'less green than the rifle').toBeLessThan(rifle.green)
})
