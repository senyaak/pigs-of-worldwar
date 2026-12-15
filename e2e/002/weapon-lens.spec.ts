// PHASE 002 — the power gauge's red LENS, read off the canvas.
//
// Read out of the exe (library/lens.md in the disasm repo): the gauge routine
// 0x457FB0 draws the `pcpie4` lens at the gauge's left end for a weapon with a
// gauge (0x457FF5) unless the skill in hand is one of 19..26 (0x458155..
// 0x458168). So with 29 BAZOOKA charging the lens's box has the whole red disc
// in it, and with 19 GRENADE charging the same gauge is up with no lens.
//
// A PAINT check (docs/testing.md): the pixels of the dashboard's own canvas in
// the lens's box, not a debug read of the state that should have drawn them.
//
// ONLY THE BOX'S LEFT PART IS COUNTED, because the gauge's own art under the
// lens is red too: the weapon port is a disc half filled from the right — the
// "half-filled circle" play remembered, `library/lens.md` § The off state.
// Measured on this canvas with 19 in hand, the port's red starts at about
// column 14.7 of the box's 32; with 29 the lens's starts at column 4. So the
// left `LENS_ONLY` columns are red only when `pcpie4` is drawn.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { press, release, weaponOut } from '../controller'
import { openBattle } from '../load'
import { AUTHORED_HEIGHT, LAYOUT } from '../../src/renderer/src/ui/hud/layout'

const BAZOOKA = 29
const GRENADE = 19

/** The lens box's left columns, of its 32, that the port's own red never
 * reaches (measured: it starts at about 14.7). */
const LENS_ONLY = 12

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    (s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s),
    skill
  )
const holdingOf = (page: Page): Promise<number | null> =>
  page.evaluate(
    () => (window as unknown as { pow: { debug: { holding(): number | null } } }).pow.debug.holding()
  )
const charging = (page: Page): Promise<number | null> =>
  page.evaluate(
    () => (window as unknown as { pow: { debug: { charging(): number | null } } }).pow.debug.charging()
  )

/**
 * The RED texels in the left `LENS_ONLY` columns of the lens's box on the
 * dashboard canvas — `pcpie4` is 32×32 at `LAYOUT.gauge.lens` off the gauge's
 * corner, and the gauge is centred along the bottom of the 480-tall authored
 * screen (ui/hud/instruments.ts). Red is a texel whose red channel is bright
 * and at least twice either other: the disc, and not the brass of the gauge or
 * of the lens's own ring.
 *
 * A frame is waited out first: the dashboard draws on its own loop.
 */
const redInLens = (page: Page): Promise<number> =>
  page.evaluate(
    async ({ authored, gauge, lens, only }) => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the dashboard canvas has no 2d context')
      const scale = canvas.height / authored
      const viewWidth = canvas.width / scale
      const gaugeX = Math.round((viewWidth - gauge.width) / 2)
      const gaugeY = authored - gauge.height - gauge.bottom
      const x = Math.round((gaugeX + lens.x) * scale)
      const y = Math.round((gaugeY + lens.y) * scale)
      const width = Math.round(only * scale)
      const height = Math.round(32 * scale)
      const pixels = context.getImageData(x, y, width, height).data
      let red = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]]
        if (a !== 0 && r >= 128 && r >= 2 * g && r >= 2 * b) red++
      }
      return red
    },
    {
      authored: AUTHORED_HEIGHT,
      gauge: { width: LAYOUT.gauge.width, height: LAYOUT.gauge.height, bottom: LAYOUT.gauge.margin.bottom },
      lens: LAYOUT.gauge.lens,
      only: LENS_ONLY
    }
  )

/** Put `skill` in hand, start charging it, and count the lens's red. */
async function chargedLens(page: Page, skill: number): Promise<number> {
  await openBattle(page)
  expect(await give(page, skill)).toBe(true)
  await expect.poll(async () => holdingOf(page), { message: `skill ${skill} in hand` }).toBe(skill)
  // The getting-it-out clip, as e2e/002/bazooka.spec.ts waits it out: gestures
  // are not actions yet (docs/todo/failures-and-actions.md).
  await weaponOut(page)
  await press(page, 'fire')
  // The gauge is drawn only while it charges (lib/game/gauge.ts); the lens rides on it.
  await expect.poll(async () => charging(page), { message: 'the gauge up', timeout: 4000 }).not.toBeNull()
  const red = await redInLens(page)
  await release(page, 'fire')
  return red
}

test('the bazooka lights the lens: the whole red disc is drawn', async ({ app }) => {
  // exe: library/lens.md, 0x457FF5 — 29 has the gauge byte, and is outside 19..26.
  const red = await chargedLens(app.page, BAZOOKA)
  // The disc's left part: measured at 287 on a canvas at scale 1.49, about 130
  // authored texels; the floor leaves room for a smaller window.
  expect(red, 'red in the lens box with 29 in hand').toBeGreaterThan(50)
  expect(app.errors()).toEqual([])
})

test('the grenade leaves the lens dark: no lens red is drawn', async ({ app }) => {
  // exe: library/lens.md, 0x458155..0x458168 — 19 is inside 19..26, so the
  // gauge comes up with no lens on it.
  const red = await chargedLens(app.page, GRENADE)
  expect(red, 'red in the lens box with 19 in hand').toBe(0)
  expect(app.errors()).toEqual([])
})
