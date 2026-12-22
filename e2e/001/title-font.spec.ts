// PHASE 001 — the letters a front-end screen's TITLE is printed in, and where:
// CHARS3, thirty pixels tall, on the kinds 0, 1, 2 and 5, and CHARS2 on the
// rest (ui/titlePrinter.ts; `frontend/name-entry.md` § The printer is CHARS3 in
// the disasm repo). Read off the canvas: every solid pixel of every letter,
// out of the install's own atlas, has to be there at the exe's own pen.

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { test } from '../app'
import { tap } from '../controller'
import { advanceUntil, onHeldClock } from '../heldClock'
import { FIRST_ARMY, choose, nameTeam } from '../menu'
import type { Screen } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** The two fonts a title can be in, by their FEText names. */
enum Letters {
  Big = 'CHARS3',
  Small = 'CHARS2'
}

interface Title {
  screen: Screen
  /** The screen's canvas. */
  canvas: string
  letters: Letters
  text: string
  /** The first letter's left edge and the line's top. */
  x: number
  y: number
}

/** The solid pixels of the title's letters, and how many of them the canvas
 * has in their own colour. */
interface Match {
  solid: number
  there: number
}

/** Whether the screen stands and no frontend particle is on it. */
const still = (page: Page, screen: Screen): Promise<boolean> =>
  page.evaluate((which) => {
    const { pow } = window as unknown as {
      pow: {
        frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
      } & Partial<Record<Screen, { flipping(): boolean }>>
    }
    const hooks = pow[which]
    if (!hooks) throw new Error(`window.pow.${which} is missing`)
    const { puffs, sparks, sparkles } = pow.frontendParticles.counts()
    return !hooks.flipping() && puffs + sparks + sparkles === 0
  }, screen)

const matchOf = (page: Page, title: Title): Promise<Match> =>
  page.evaluate(async ({ canvas, letters, text, x, y }) => {
    const loaded = await window.api.loadFont(letters)
    if (!loaded.ok) throw new Error(loaded.error)
    const { atlas, table } = loaded.font
    const element = document.getElementById(canvas) as HTMLCanvasElement
    const context = element.getContext('2d')
    if (!context) throw new Error(`#${canvas} has no 2d context`)
    const pixels = context.getImageData(0, 0, element.width, element.height).data
    const match = { solid: 0, there: 0 }
    let pen = x
    for (const letter of text) {
      const glyph = table.glyphs[letter.charCodeAt(0) - 0x1f]
      for (let row = 0; row < glyph.height; row++) {
        for (let column = 0; column < glyph.width; column++) {
          const from = ((glyph.y + row) * atlas.width + glyph.x + column) * 4
          if (atlas.rgba[from + 3] !== 255) continue
          const at = ((y + row) * element.width + pen + column) * 4
          match.solid++
          if ([0, 1, 2].every((channel) => pixels[at + channel] === atlas.rgba[from + channel])) match.there++
        }
      }
      // exe: a letter takes its width and 3 (0x4318DD), a space 8 (0x4316B2).
      pen += letter === ' ' ? 8 : glyph.width + 3
    }
    return match
  }, title)

/** The title stands on its screen's canvas, letter for letter. */
async function expectTitle(page: Page, title: Title): Promise<void> {
  const match = await onHeldClock(page, async () => {
    await advanceUntil(page, `${title.screen} at rest with no particle on it`, () => still(page, title.screen), 20_000)
    return matchOf(page, title)
  })
  expect(match.solid, `the solid pixels of ${title.text} in ${title.letters}`).toBeGreaterThan(100)
  expect(match.there, `${title.text} in ${title.letters} at (${title.x}, ${title.y}) of #${title.canvas}`).toBe(match.solid)
}

test('MAIN MENU, ONE PLAYER, SELECT TEAM, the name entry and the squad are titled in CHARS3', async ({ app }) => {
  const { page } = app
  // exe: 0x427951..0x42795D, the table 0x427BD4 — the kinds 0, 1, 2, 4 and 5
  // print their title through [0x51BA58], CHARS3. The boxes are
  // frontend/title-origin.md § Folded at rest; the line is centred at
  // (box − measured) / 2, the measure without the last letter's 3
  // (0x430F41..0x430F63, 0x431A33), its top the box's.

  // Kind 1, (298, 132) 181: MAIN MENU is 95 wide, ONE PLAYER 110.
  await expectTitle(page, { screen: 'menu', canvas: 'menu-screen', letters: Letters.Big, text: 'MAIN MENU', x: 341, y: 132 })
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await expectTitle(page, { screen: 'onePlayer', canvas: 'op-screen', letters: Letters.Big, text: 'ONE PLAYER', x: 333, y: 132 })

  // Kind 2, (75, 38) 425: SELECT TEAM is 122 wide.
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await expectTitle(page, { screen: 'teamScreen', canvas: 'team-screen', letters: Letters.Big, text: 'SELECT TEAM', x: 226, y: 38 })

  // Kind 0, its arm's own box (130, 21) 375 (0x428762..0x428772):
  // frontend/name-entry.md § Folded to the screen has record 15 at x 200.
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await expectTitle(page, {
    screen: 'nameScreen',
    canvas: 'name-screen',
    letters: Letters.Big,
    text: 'PLEASE NAME YOUR TEAM',
    x: 200,
    y: 21
  })

  // Kind 5, (201, 30) 250, the team's own name (0x4287CB). The widest letter
  // of the alphabet is M, 11, so thirteen of them are the longest name there
  // is, 179 wide: it stays inside the box.
  const longest = 'M'.repeat(13)
  await nameTeam(page, longest)
  await expect(page.locator('#player')).toBeVisible()
  await expectTitle(page, { screen: 'playerScreen', canvas: 'player-screen', letters: Letters.Big, text: longest, x: 236, y: 30 })
  expect(app.errors()).toEqual([])
})

test('OPTIONS and MULTI-PLAYER are titled in CHARS3, LOAD in CHARS2 still', async ({ app }) => {
  const { page } = app
  // exe: 0x427BD4, as above. Kind 1: OPTIONS is 70 wide. Kind 2: MULTI-PLAYER
  // is 130 wide.
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await expectTitle(page, { screen: 'options', canvas: 'options-screen', letters: Letters.Big, text: 'OPTIONS', x: 353, y: 132 })
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expectTitle(page, { screen: 'multiPlayer', canvas: 'mp-screen', letters: Letters.Big, text: 'MULTI-PLAYER', x: 222, y: 38 })
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()

  // exe: 0x427951..0x427954 — a kind over 5 keeps [0x51BA54], CHARS2: LOAD,
  // kind 8, in its box (133, 56) 206.
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expectTitle(page, { screen: 'loadScreen', canvas: 'load-screen', letters: Letters.Small, text: 'LOAD', x: 219, y: 56 })
  expect(app.errors()).toEqual([])
})
