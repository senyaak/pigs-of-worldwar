// PHASE 001 — VOLUME CONTROL (record 20, kind 7), the overlay AUDIO opens
// over OPTIONS (ui/volumeControl.ts). The rules — what each press does, which
// sound it makes — are `unit/volumeControl.spec.ts`; this drives the screen
// with the keys and a real pointer, reads the engine's levels back, and
// checks the knob where it is DRAWN, on the canvas. And what the screen and the
// engine stand at as the program starts and after a battle
// (`army/header-fields.md`; audio/armySound.ts).

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV, launchApp } from '../launch'
import { leaveBattle, test } from '../app'
import { tap } from '../controller'
import { openBattle } from '../load'
import { choose, labels, lightBar, selection, values } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

interface VolumeHooks {
  open(): boolean
  flipping(): boolean
  selected(): number
  values(): (string | null)[]
  knobs(): { master: { x: number; y: number }; sfx: { x: number; y: number } }
  engine(): { master: number; sfx: number; speech: boolean }
  heard(): string[]
}

/** Ask the overlay's window one of its reads, by name. */
const ask = <K extends keyof VolumeHooks>(page: Page, read: K): Promise<ReturnType<VolumeHooks[K]>> =>
  page.evaluate((name) => {
    const hooks = (window as unknown as { pow?: { volumeControl?: VolumeHooks } }).pow?.volumeControl
    if (!hooks) throw new Error('window.pow.volumeControl is missing')
    return hooks[name]() as ReturnType<VolumeHooks[K]>
  }, read)

const isOpen = (page: Page): Promise<boolean> => ask(page, 'open')
const engine = (page: Page): Promise<{ master: number; sfx: number; speech: boolean }> => ask(page, 'engine')
const heard = (page: Page): Promise<string[]> => ask(page, 'heard')

/** A slider's value as the overlay prints it (MASTER is row 1, SFX row 2). */
const level = async (page: Page, row: 1 | 2): Promise<number> => Number((await values(page, 'volumeControl'))[row])

/** The knob position the exe draws a slider at: `230 + trunc(25·v/2)`.
 * exe: the widget pass, 0x41EE70..0x41EE7B (`frontend/options-family.md`). */
const knobX = (value: number): number => 230 + Math.trunc((25 * value) / 2)

/** The panel standing and both knobs at rest on their values. */
async function settled(page: Page): Promise<void> {
  await expect.poll(() => ask(page, 'flipping'), { message: 'the panel is still rising' }).toBe(false)
  await expect
    .poll(
      async () => {
        const knobs = await ask(page, 'knobs')
        return knobs.master.x === knobX(await level(page, 1)) && knobs.sfx.x === knobX(await level(page, 2))
      },
      { message: 'a knob is still sliding' }
    )
    .toBe(true)
}

/** Move the overlay's light onto a row with the keys — UP/DOWN wrap. */
async function lightRow(page: Page, row: number): Promise<void> {
  while ((await selection(page, 'volumeControl')) !== row) await tap(page, 'menuDown')
}

/** A canvas point on the page, for a real pointer: `object-fit: contain`
 * centres the 640×480 canvas in a box of another shape (ui/mouseRows.ts). */
const onPage = (page: Page, x: number, y: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    (at) => {
      const canvas = document.getElementById('options-screen') as HTMLCanvasElement
      const box = canvas.getBoundingClientRect()
      const scale = Math.min(box.width / canvas.width, box.height / canvas.height)
      return {
        x: box.left + (box.width - canvas.width * scale) / 2 + at.x * scale,
        y: box.top + (box.height - canvas.height * scale) / 2 + at.y * scale
      }
    },
    { x, y }
  )

/** One band of the canvas, a number per colour channel. */
const band = (page: Page, box: { x: number; y: number; width: number; height: number }): Promise<number[]> =>
  page.evaluate((at) => {
    const canvas = document.getElementById('options-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('#options-screen has no 2d context')
    return Array.from(context.getImageData(at.x, at.y, at.width, at.height).data)
  }, box)

/** Pixels of the canvas that are not the panel's own: how many, and the box
 * they lie in, its far corner included. */
interface Printed {
  count: number
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * What is painted over the PANEL in a part of the canvas: every pixel there
 * that is not `vol00`'s own, or null when the art stands bare.
 * exe: the panel is `vol00` at (100, 240) at rest, 0x41DEE3
 * (`frontend/volume-control-title.md`).
 */
const overPanel = (
  page: Page,
  area: { x: number; y: number; width: number; height: number }
): Promise<Printed | null> =>
  page.evaluate(async (at) => {
    interface Art {
      width: number
      rgba: Uint8Array
    }
    const host = window as unknown as {
      api: { loadFrontendImages(names: string[]): Promise<{ ok: boolean; images?: Art[]; error?: string }> }
    }
    const loaded = await host.api.loadFrontendImages(['vol00'])
    if (!loaded.ok || !loaded.images) throw new Error(`the panel's art would not load: ${loaded.error}`)
    const [panel] = loaded.images
    const canvas = document.getElementById('options-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('#options-screen has no 2d context')
    const drawn = context.getImageData(at.x, at.y, at.width, at.height).data
    let over: Printed | null = null
    for (let row = 0; row < at.height; row++) {
      for (let column = 0; column < at.width; column++) {
        const x = at.x + column
        const y = at.y + row
        const here = (row * at.width + column) * 4
        const there = ((y - 240) * panel.width + x - 100) * 4
        if (panel.rgba[there + 3] !== 255) throw new Error(`the panel is see-through at (${x}, ${y})`)
        if ([0, 1, 2].every((channel) => drawn[here + channel] === panel.rgba[there + channel])) continue
        if (over === null) over = { count: 0, left: x, top: y, right: x, bottom: y }
        over.count++
        over.left = Math.min(over.left, x)
        over.right = Math.max(over.right, x)
        over.bottom = y
      }
    }
    return over
  }, area)

/**
 * How far the knob MOVED between two reads of its band: of every pixel that
 * changed under the knob as it stood first, how many reappear `dx` to the
 * right in the second read — the best `dx` is the knob's own shift.
 */
function shift(before: number[], after: number[], width: number, from: number): number {
  const height = before.length / 4 / width
  let best = -1
  let bestHits = -1
  for (let dx = 0; dx <= 30; dx++) {
    let hits = 0
    for (let y = 0; y < height; y++) {
      for (let x = from; x < from + 48 && x + dx < width; x++) {
        const a = (y * width + x) * 4
        const b = (y * width + x + dx) * 4
        if (before[a] === after[a] && before[a + 1] === after[a + 1] && before[a + 2] === after[a + 2]) continue
        if (before[a] === after[b] && before[a + 1] === after[b + 1] && before[a + 2] === after[b + 2]) hits++
      }
    }
    if (hits > bestHits) {
      bestHits = hits
      best = dx
    }
  }
  return best
}

/** From the main menu to VOLUME CONTROL, its panel and its knobs at rest. */
async function openVolume(page: Page): Promise<void> {
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await choose(page, 'AUDIO', 'options')
  await expect.poll(() => isOpen(page)).toBe(true)
  await settled(page)
}

test('#805: a fresh start shows 8 and 8 and plays at 80, and the menus after a battle at 64', async () => {
  // An app of its own: the shared one carries what earlier specs have set.
  const launched = await launchApp({ envFile: PHASE_ENV })
  const { page } = launched
  try {
    await expect(page.locator('#menu')).toBeVisible()
    await openVolume(page)
    // exe: 0x426F02 → 0x4822C6..0x48231B — the army is filled from the engine
    // the front end has just set (0x426E09..0x426E39), at a tenth.
    expect(await values(page, 'volumeControl')).toEqual(['STEREO', '8', '8', 'ON'])
    expect(await engine(page)).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
    await page.locator('#options-screen').screenshot({ path: test.info().outputPath('fresh-start.png') })
    await tap(page, 'menuEscape')
    await expect.poll(() => isOpen(page)).toBe(false)
    await tap(page, 'menuEscape')
    await expect(page.locator('#menu')).toBeVisible()

    await openBattle(page)
    // exe: 0x4307D6..0x4307FD — a battle is at ten times the bytes…
    expect(await engine(page)).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
    await leaveBattle(page)
    await expect(page.locator('#menu')).toBeVisible()
    // …and exe: 0x426E43..0x426EA3 — the menus after it at eight times, the
    // knobs where they were.
    expect(await engine(page)).toEqual({ master: 64, sfx: 64, speech: true, mode: 1 })
    await openVolume(page)
    expect(await values(page, 'volumeControl')).toEqual(['STEREO', '8', '8', 'ON'])
    await page.locator('#options-screen').screenshot({ path: test.info().outputPath('after-battle.png') })
    // exe: 0x42B43E — a step hands its own row's knob over, times ten.
    await lightRow(page, 1)
    await tap(page, 'menuRight')
    expect(await engine(page)).toEqual({ master: 90, sfx: 64, speech: true, mode: 1 })
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})

test('VOLUME CONTROL: AUDIO opens it, keys and the pointer work it, the knob is drawn where the exe puts it', async ({ app }) => {
  const { page } = app
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await expect.poll(() => labels(page, 'options')).toContain('AUDIO')

  // A REAL click on AUDIO: action 2 lays record 20 over OPTIONS, and the
  // overlay arrives to `Indu009` at 100 (0x4200F6).
  await lightBar(page, 'CREDITS', 'options')
  const before = (await heard(page)).length
  // The middle of AUDIO's plate: the column at (284, 182), 210 wide and a
  // 40 pitch (`LAYOUT.bars`, ui/barScreen.ts).
  const audio = await onPage(page, 389, 202)
  await page.mouse.click(audio.x, audio.y)
  await expect.poll(() => isOpen(page), { message: 'AUDIO opens VOLUME CONTROL' }).toBe(true)
  await expect(page.locator('#options'), 'an overlay: OPTIONS stays the view under it').toBeVisible()
  expect((await heard(page)).slice(before)).toContain('INDU009')
  // fetext 75..78, record 20's four items (`frontend/menus.js`); it opens on MODE.
  expect(await labels(page, 'volumeControl')).toEqual(['MODE', 'MASTER', 'SFX', 'VOICES'])
  expect(await selection(page, 'volumeControl')).toBe(0)
  await page.mouse.move(0, 0)
  await settled(page)

  // exe: 0x425048 — kind 7's update writes the items' x as 0, so MODE is
  // printed from its box's own edge, 208 (unit/itemBox.spec.ts): the first
  // column of near-white on the panel's orange.
  const label = { x: 170, y: 317, width: 70, height: 16 }
  const letters = await band(page, label)
  const inked = letters.flatMap((red, i) =>
    i % 4 === 0 && red + letters[i + 1] + letters[i + 2] > 3 * 170 ? [(i / 4) % label.width] : []
  )
  expect(Math.abs(label.x + Math.min(...inked) - 208), 'MODE is off its box').toBeLessThan(3)

  // exe: nothing prints a title here. Kind 7's box in the title tables is
  // (380, 510), 240 wide (0x4C1548, 0x4C15A8, 0x4C1608), on the screen
  // (237, 298), 150 wide, less the 25 of the main menu's origin at most; the
  // letters are 16 tall. The title printer leaves kind 7 at once (0x428B73)
  // and nothing else prints fetext 74 (`frontend/volume-control-title.md`).
  // So from 212 to 387, over MODE's row at 317, the panel's art stands bare.
  // The poll lets a cloud of OPTIONS' own steam, drawn over everything, drift
  // off it or thin out; words would stay.
  await expect
    .poll(() => overPanel(page, { x: 212, y: 298, width: 175, height: 16 }), {
      message: 'something is printed over the panel where a title would stand'
    })
    .toBeNull()

  // THE KEYS. MASTER is row 1: LEFT and RIGHT step it, and every step is
  // handed to the engine ten times over (0x42B43E).
  await lightRow(page, 1)
  while ((await level(page, 1)) < 10) await tap(page, 'menuRight')
  expect((await engine(page)).master).toBe(100)
  // A press past the stop is Crunch (sound 21 at 0x64, 0x42B418).
  const atStop = (await heard(page)).length
  await tap(page, 'menuRight')
  await expect.poll(async () => (await heard(page)).slice(atStop)).toContain('CRUNCH')
  for (let i = 0; i < 6; i++) await tap(page, 'menuLeft')
  expect(await level(page, 1)).toBe(4)
  expect((await engine(page)).master, 'MASTER 4 is the engine at 40').toBe(40)

  // THE PAINT CHECK: the MASTER knob where it is DRAWN, at values 4, 5 and 6.
  // VOICES lit, so the MASTER knob sits on its dim shade and does not blink
  // (script 1006 runs on the lit slider only, 0x428003). Its band is the
  // knob's row at rest: y 320, 48 tall (0x41EE55..0x41EE5F).
  const region = { x: 200, y: 320, width: 240, height: 48 }
  const knobAt = async (value: number): Promise<number[]> => {
    await lightRow(page, 1)
    while ((await level(page, 1)) < value) await tap(page, 'menuRight')
    while ((await level(page, 1)) > value) await tap(page, 'menuLeft')
    await lightRow(page, 3)
    await settled(page)
    // Two reads that agree: the shade has walked back to dim.
    let last: number[] = []
    await expect
      .poll(async () => {
        const now = await band(page, region)
        const same = now.every((v, i) => v === last[i])
        last = now
        return same
      })
      .toBe(true)
    return last
  }
  const four = await knobAt(4)
  const five = await knobAt(5)
  const six = await knobAt(6)
  // 230 + trunc(25·v/2): 280, 292, 305 — a step of 12, then 13.
  expect(shift(four, five, region.width, knobX(4) - region.x), 'the knob moved 4 → 5 by 12').toBe(12)
  expect(shift(five, six, region.width, knobX(5) - region.x), 'the knob moved 5 → 6 by 13').toBe(13)
  await page.locator('#options-screen').screenshot({ path: test.info().outputPath('volume-control.png') })

  // SFX: each step previews the next of four sounds (0x42B4B0..0x42B505).
  await lightRow(page, 2)
  const sfxFrom = await level(page, 2)
  const sfxHeard = (await heard(page)).length
  await tap(page, sfxFrom > 0 ? 'menuLeft' : 'menuRight')
  await expect.poll(async () => (await heard(page)).slice(sfxHeard).some((name) => ['COINDROP', 'COINFLIP', 'SPARKS02', 'STEAM001'].includes(name))).toBe(true)

  // THE POINTER: a press on SFX's row walks its knob to the value under it,
  // a step a tick, and the engine follows.
  const sfxRow = await onPage(page, knobX(2) + 24, 372 + 8)
  await page.mouse.click(sfxRow.x, sfxRow.y)
  await expect.poll(() => level(page, 2), { message: 'the knob walks to the pointer' }).toBe(2)
  await expect.poll(async () => (await engine(page)).sfx).toBe(20)
  // A click on MODE is its SELECT, one step forward (action 19).
  const mode = (await values(page, 'volumeControl'))[0]
  const modeRow = await onPage(page, 276, 317 + 8)
  await page.mouse.click(modeRow.x, modeRow.y)
  await expect.poll(async () => (await values(page, 'volumeControl'))[0], { message: 'a click steps MODE' }).not.toBe(mode)
  // A click off the panel is the back key.
  const off = await onPage(page, 40, 400)
  await page.mouse.click(off.x, off.y)
  await expect.poll(() => isOpen(page), { message: 'a click off the panel closes it' }).toBe(false)
  await expect(page.locator('#options')).toBeVisible()

  // REMEMBERED: open it again by the keys and the knobs stand where they were.
  const kept = await values(page, 'volumeControl')
  await lightBar(page, 'AUDIO', 'options')
  await tap(page, 'menuSelect')
  await expect.poll(() => isOpen(page)).toBe(true)
  expect(await values(page, 'volumeControl')).toEqual(kept)
  await settled(page)

  // ESC closes it, and ESC again is OPTIONS' own back to the main menu.
  await tap(page, 'menuEscape')
  await expect.poll(() => isOpen(page)).toBe(false)
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()

  expect(app.errors()).toEqual([])
})
