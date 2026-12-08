// PHASE 001 — PLEASE NAME YOUR TEAM, record 15.
//
// The screen has no bars: the alphabet is one string and the cursor is an
// index into it, with three keys past its end (`lib/game/nameEntry.ts`, and
// `unit/nameEntry.spec.ts` for the rules). What this spec is for is the SCREEN
// — that it arrives, paints, takes a name and carries it into the campaign.

import { expect } from '@playwright/test'

import { test } from '../app'
import { FIRST_ARMY, choose, selection, startMission } from '../menu'
import { tap } from '../controller'

const typed = (page: import('@playwright/test').Page): Promise<string> =>
  page.evaluate(() => {
    const hooks = (window as unknown as { pow?: { nameScreen?: { typed(): string } } }).pow
      ?.nameScreen
    if (!hooks) throw new Error('the name screen is not up')
    return hooks.typed()
  })

/** The screen refuses a press while it is still driving in — the exe's own
 * gate, and the reason `lightBar` waits on the same thing. */
const settled = async (page: import('@playwright/test').Page): Promise<void> => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const hooks = (window as unknown as { pow?: { nameScreen?: { flipping(): boolean } } })
            .pow?.nameScreen
          return hooks ? hooks.flipping() : true
        }),
      { message: 'the name screen is still driving in' }
    )
    .toBe(false)
}

const type = (page: import('@playwright/test').Page, text: string): Promise<void> =>
  page.evaluate((characters) => {
    const hooks = (window as unknown as { pow?: { nameScreen?: { type(c: string): void } } }).pow
      ?.nameScreen
    if (!hooks) throw new Error('the name screen is not up')
    for (const character of characters) hooks.type(character)
  }, text)

test('an army chosen opens the name entry, and it paints', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()

  // Really painted, the same reading the other two screens get.
  const distinctColors = async (): Promise<number> =>
    page.evaluate(() => {
      const canvas = document.getElementById('name-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) return -1
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const seen = new Set<number>()
      for (let i = 0; i < pixels.length; i += 4) {
        seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
      }
      return seen.size
    })
  await expect.poll(distinctColors, { message: 'the painted name screen' }).toBeGreaterThan(50)

  // It opens on the first letter, and nothing has been typed.
  await settled(page)
  expect(await selection(page, 'nameScreen')).toBe(0)
  expect(await typed(page)).toBe('')

  await tap(page, 'menuBack')
  await expect(page.locator('#team')).toBeVisible()
  expect(app.errors()).toEqual([])
})

/** A rectangle of the name screen's canvas, in its own 640×480 pixels. */
interface Ink {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * Where the TITLE is painted: the canvas with the title on, against the same
 * canvas with the title's box pushed off it, and the pixels that differ are
 * the title's. A frontend particle passing through would differ too, so a
 * reading is only taken while the particle list is empty — null otherwise,
 * and the caller polls again.
 */
const titleInk = (page: import('@playwright/test').Page): Promise<Ink | null> =>
  page.evaluate(async () => {
    const pow = (
      window as unknown as {
        pow: {
          frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
          screen: { layout: { name: { text: { title: { x: number } } } } }
        }
      }
    ).pow
    const canvas = document.getElementById('name-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('#name-screen has no 2d context')
    const painted = (): Promise<void> =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const quiet = (): boolean => {
      const counts = pow.frontendParticles.counts()
      return counts.puffs + counts.sparks + counts.sparkles === 0
    }
    const title = pow.screen.layout.name.text.title
    const home = title.x
    await painted()
    if (!quiet()) return null
    const on = context.getImageData(0, 0, canvas.width, canvas.height).data
    title.x = -10000
    await painted()
    const stillQuiet = quiet()
    const off = context.getImageData(0, 0, canvas.width, canvas.height).data
    title.x = home
    if (!stillQuiet) return null
    const ink = { left: canvas.width, right: -1, top: canvas.height, bottom: -1 }
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4
        if (on[i] === off[i] && on[i + 1] === off[i + 1] && on[i + 2] === off[i + 2]) continue
        ink.left = Math.min(ink.left, x)
        ink.right = Math.max(ink.right, x)
        ink.top = Math.min(ink.top, y)
        ink.bottom = Math.max(ink.bottom, y)
      }
    }
    return ink.right < 0 ? null : ink
  })

test('the title is painted in the exe’s own box, centred on 317.5 with its top at 21', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)

  let ink: Ink | null = null
  await expect
    .poll(
      async () => {
        ink = await titleInk(page)
        return ink !== null
      },
      { message: 'a frame of the name screen with no particle on it' }
    )
    .toBe(true)
  if (ink === null) throw new Error('no reading of the title')
  const read: Ink = ink
  // exe: frontend/title-origin.md, frontend/name-entry.md § The title — kind
  // 0's arm prints in its own box (208, 36) 600 wide at the origin
  // (0, [0x51296C]), 0x428754..0x428772, which folds at rest to x 130..505,
  // centred on 317.5, top 21. A glyph's ink can start a pixel inside its cell
  // and the pen is truncated, so the centre is held to two pixels and the top
  // to the first three rows.
  expect(Math.abs((read.left + read.right + 1) / 2 - 317.5)).toBeLessThanOrEqual(2)
  expect(read.top).toBeGreaterThanOrEqual(21)
  expect(read.top).toBeLessThanOrEqual(23)
  expect(app.errors()).toEqual([])
})

test('the grid types, deletes and accepts', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await settled(page)

  // The GRID: the cursor starts on A, and choosing it types one.
  await tap(page, 'menuSelect')
  await expect.poll(() => typed(page)).toBe('A')

  // Right off the end of a row lands in the keys' column — 42 is DELETE — and
  // choosing it takes the A back off again.
  for (let i = 0; i < 8; i++) {
    if ((await selection(page, 'nameScreen')) >= 42) break
    await tap(page, 'menuRight')
  }
  expect(await selection(page, 'nameScreen')).toBe(42)
  await tap(page, 'menuSelect')
  await expect.poll(() => typed(page)).toBe('')

  // ENTER on an empty name is refused: the screen stays.
  await tap(page, 'menuDown')
  await tap(page, 'menuDown')
  expect(await selection(page, 'nameScreen')).toBe(44)
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()

  // With a name it goes through, and the squad is raised on the far side.
  await type(page, 'PIGS')
  await expect.poll(() => typed(page)).toBe('PIGS')
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
  await startMission(page)
  await expect(page.locator('#battle')).toBeVisible()

  expect(app.errors()).toEqual([])
})
