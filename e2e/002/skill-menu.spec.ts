// PHASE 002 — the skill menu as the exe draws it: the FACETIMS frame against
// the right edge, the caption of the cursor's cell white or grey, and the
// menu sliding away once shut; when it does not open, and when it shuts by
// itself (the gate, `lib/game/menuGate.ts`, pinned by unit/menuGate.spec.ts);
// and which window of the grid SKIP TURN and a new skill are drawn in.
//
// `skills/menu-draw.md` in the disasm repo; the slide picture by picture and
// every place are pinned number by number in unit/skillMenuDraw.spec.ts. This
// is the paint check: the menu is opened through the real controller and what
// the dashboard's canvas holds is counted. The weapon slot's counter is read
// only to know WHEN to look.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { debugState, hud, press, release, tap, walkMenu, warp } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { parsePmg } from '../../src/lib/formats/pmg'
import { SKILL, SKILL_ICON } from '../../src/lib/game/skills'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { cellPoint, countDigit, countPoint, menuPlace } from '../../src/renderer/src/ui/skillMenuLayout'

/** Step until the menu has come all the way in (`rest`, the counter at 0 with
 * the slot holding it) or has gone (`gone`, the slot clear), and on to the
 * dashboard's next picture. A debug read: it only says when to look. */
async function slideUntil(page: Page, want: 'rest' | 'gone', within = 5_000): Promise<void> {
  const there = (): Promise<boolean> =>
    page.evaluate((want) => {
      const pow = (window as unknown as { pow?: { hud?: { dial(): { slot: { held: number; drawn: number | null } } } } }).pow
      if (!pow?.hud) throw new Error('no dashboard is up — window.pow.hud is missing')
      const { slot } = pow.hud.dial()
      return want === 'rest' ? slot.held !== 0 && slot.drawn === 0 : slot.held === 0 && slot.drawn === null
    }, want)
  await advanceUntil(page, `the menu ${want}`, there, within)
  await advance(page, EXE_FRAME_MS)
}

/** What the canvas holds of the menu, in pixels: the suite runs at 640x480, where
 * `scale` below is 1. */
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

/** The cell of `skill`, which the pig carries. */
async function cellOf(page: Page, skill: number): Promise<number> {
  const index = await page.evaluate((skill) => {
    const pow = (window as unknown as { pow: { debug: { carrying(): { skill: number }[] } } }).pow
    return pow.debug.carrying().findIndex((slot) => slot.skill === skill)
  }, skill)
  expect(index, `skill ${skill} is carried`).toBeGreaterThanOrEqual(0)
  return index
}

/** Walk the cursor from cell `from` to cell `to`, and on to the dashboard's next
 * picture. */
async function cursorTo(page: Page, from: number, to: number): Promise<void> {
  await walkMenu(page, from, to)
  await advance(page, EXE_FRAME_MS)
}

test('the skill menu stands at W − 312 in its FACETIMS frame, captions white or grey, and slides away', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'LIBERATE')

  // A mortar with none left and three grenades. The mortar is given first, and
  // the cursor still meets the grenade before it: a new slot goes in at its
  // place in rising skill order (exe: skills/slot-resort.md, 0x4657CE).
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: { give(skill: number, amount: number): boolean } }).pow
    pow.give(28, 0)
    pow.give(19, 3)
  })
  await holdClock(page)
  const before = await seen(page)
  expect(before.body, 'no menu before it is opened').toBeLessThan(0.5)

  await press(page, 'skills')
  await release(page, 'skills')
  await slideUntil(page, 'rest')
  // exe: 0x492FFD — every opening puts the cursor on the first cell
  // (`Game::ClearMenu`), whatever an earlier spec left it on.
  const at = await cellOf(page, SKILL.GRENADE)
  const spent = await cellOf(page, SKILL.MORTAR)
  await cursorTo(page, 0, at)
  const grenade = await seen(page)
  // Each cell is looked at with the highlight, which lies over its edges, on
  // the other.
  const rest = menuPlace(640, 480, 0)
  const nought = await pictureAt(page, 'smlfont', countPoint(rest, spent), false, countDigit(0)!)
  const toned = await pictureAt(page, 'smlhalft', cellPoint(rest, spent), true)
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
  await cursorTo(page, at, spent)
  const mortar = await seen(page)
  const three = await pictureAt(page, 'smlfont', countPoint(rest, at), false, countDigit(3)!)
  const plain = await pictureAt(page, 'smlhalft', cellPoint(rest, at), true)
  await page.screenshot({ path: test.info().outputPath('skill-menu-mortar.png') })
  test.info().annotations.push({ type: 'seen', description: JSON.stringify({ before, grenade, mortar, three, plain, nought, toned }) })
  // exe: 0x45989E..0x4598D6 — the 3 of smlfont.bmp, two left of the icon.
  expect.soft(three, 'the grenade\'s count is the small 3').toBeGreaterThan(0.95)
  expect.soft(plain, 'its icon is plain').toBeLessThan(0.5)
  // exe: 0x4597C1..0x459825 — the half-tone over the icon of a cell with none
  // left; its 0 lies over the corner.
  expect.soft(nought, 'the mortar\'s count is the small 0').toBeGreaterThan(0.95)
  expect.soft(toned, 'its icon is half-toned').toBeGreaterThan(0.9)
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

/** The share of a loose picture's texels, or of those in `part` of it, that the
 * canvas holds in their own colour with the picture's top left at `at`. Texels
 * of its first one's colour are passed over when it is `keyed`. */
const pictureAt = (
  page: Page,
  name: string,
  at: { x: number; y: number },
  keyed: boolean,
  part?: { x: number; y: number; width: number; height: number }
): Promise<number> =>
  page.evaluate(
    async ({ name, at, keyed, part }) => {
      const loaded = await window.api.loadLanguageImages('', [name], [], keyed ? [name] : [])
      if (!loaded.ok) throw new Error(loaded.error)
      const [{ width, height, rgba }] = loaded.images
      const of = part ?? { x: 0, y: 0, width, height }
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the dashboard has no 2d context')
      const drawn = context.getImageData(at.x, at.y, of.width, of.height).data
      let texels = 0
      let same = 0
      for (let y = 0; y < of.height; y++) {
        for (let x = 0; x < of.width; x++) {
          const from = ((of.y + y) * width + of.x + x) * 4
          if (rgba[from + 3] === 0) continue
          texels++
          const to = (y * of.width + x) * 4
          if ([0, 1, 2].every((channel) => Math.abs(drawn[to + channel] - rgba[from + channel]) <= 2)) same++
        }
      }
      return same / texels
    },
    { name, at, keyed, part }
  )

/** How much of a skill's icon the canvas holds in a cell of the grid at rest:
 * the share of the icon's own texels found there in their own colour. */
const iconIn = (page: Page, cell: number, skill: number): Promise<number> =>
  page.evaluate(
    async ({ at, name }) => {
      const loaded = await window.api.loadArchiveBmps('Language/Tims/MENUTIMS.MAD')
      if (!loaded.ok) throw new Error(loaded.error)
      const icon = loaded.images.find((image) => image.name.toLowerCase() === name)
      if (!icon) throw new Error(`MENUTIMS.MAD has no ${name}`)
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the dashboard has no 2d context')
      const drawn = context.getImageData(at.x, at.y, icon.width, icon.height).data
      let texels = 0
      let same = 0
      for (let i = 0; i < icon.rgba.length; i += 4) {
        if (icon.rgba[i + 3] === 0) continue
        texels++
        if ([0, 1, 2].every((channel) => Math.abs(drawn[i + channel] - icon.rgba[i + channel]) <= 2)) same++
      }
      return same / texels
    },
    { at: cellPoint(menuPlace(640, 480, 0), cell), name: SKILL_ICON[skill] }
  )

test('SKIP TURN is drawn in the last window, and a skill gained under the open menu in the first empty one', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'LIBERATE')
  await holdClock(page)
  const kit = (): Promise<number[]> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow: { debug: { carrying(): { skill: number }[] } } }).pow
      return pow.debug.carrying().map(({ skill }) => skill)
    })
  const before = await kit()
  const next = before.length
  // Clear of cell 0, which the highlight is over, and of SKIP TURN's.
  expect(next).toBeGreaterThan(1)
  expect(next).toBeLessThan(14)

  await tap(page, 'skills')
  await slideUntil(page, 'rest')
  // exe: skills/menu.md § The builder, 0x468F13 — SKIP TURN in cell 15, the
  // cells between it and the kit empty.
  const last = await iconIn(page, 15, SKILL.SKIP_TURN)
  const after = await iconIn(page, next, SKILL.SKIP_TURN)
  await page.screenshot({ path: test.info().outputPath('skill-menu-cells.png') })
  test.info().annotations.push({ type: 'seen', description: JSON.stringify({ before, last, after }) })
  expect(last, 'its icon in the bottom right window').toBeGreaterThan(0.95)
  expect(after, 'and not after the last skill').toBeLessThan(0.5)

  // 59 CLUSTER AIR STRIKE, past every skill of a kit: the slots lie in rising
  // order, so it is the last.
  await page.evaluate((skill) => {
    const pow = (window as unknown as { pow: { give(skill: number, amount: number): boolean } }).pow
    pow.give(skill, 1)
  }, SKILL.CLUSTER_AIR_STRIKE)
  expect(await kit()).toEqual([...before, SKILL.CLUSTER_AIR_STRIKE])
  // exe: 0x491706..0x491725 — built anew once more than fifty hundredths have
  // gone; then the dashboard's next picture.
  await advance(page, 520 + EXE_FRAME_MS)
  const gained = await iconIn(page, next, SKILL.CLUSTER_AIR_STRIKE)
  const still = await iconIn(page, 15, SKILL.SKIP_TURN)
  await page.screenshot({ path: test.info().outputPath('skill-menu-gained.png') })
  test.info().annotations.push({ type: 'seen', description: JSON.stringify({ gained, still }) })
  // Its number is drawn over its top left corner.
  expect(gained, 'the new skill in the first empty window').toBeGreaterThan(0.7)
  expect(still, 'SKIP TURN where it was').toBeGreaterThan(0.95)
})

/** A point of CAMP's pond with water two tiles round it, off the map's own water
 * flags, as `drown.spec.ts` finds its. */
const pond = (): { x: number; z: number } => {
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
  const reach = [-1024, 0, 1024]
  for (let x = -16000; x < 16000; x += 128) {
    for (let z = -16000; z < 16000; z += 128) {
      if (reach.every((dx) => reach.every((dz) => query.isWater(x + dx, z + dz)))) return { x, z }
    }
  }
  throw new Error('CAMP has no open water — the map is not what this spec thinks')
}

const legs = (page: Page): Promise<{ airborne: boolean; crouching: boolean }> =>
  page.evaluate(() => {
    const debug = (window as unknown as { pow?: { debug?: { legs(): { airborne: boolean; crouching: boolean } } } }).pow
      ?.debug
    if (!debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return debug.legs()
  })

test('no menu opens on a pig in the air: its key does nothing until the jump is over', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  await tap(page, 'jump')
  // exe: turns/kept-turn.md § The skill menu opens again, 0x468B96 — state 5,
  // which a standing jump is in from its crouch's first frame (0x46C243).
  expect((await legs(page)).crouching, 'the jump has begun').toBe(true)
  await tap(page, 'skills')
  await advanceUntil(page, 'the pig in the air', async () => (await legs(page)).airborne)
  await tap(page, 'skills')
  // An open menu is all the way in five pictures after its key.
  await advance(page, EXE_FRAME_MS * 6)
  expect((await legs(page)).airborne, 'still in the air').toBe(true)
  const flying = await seen(page)
  await page.screenshot({ path: test.info().outputPath('skill-menu-in-the-air.png') })
  expect(flying.inside, 'no frame').toBeLessThan(0.5)
  expect(flying.body, 'none of it').toBeLessThan(0.5)

  await advanceUntil(page, 'the pig is down', async () => !(await legs(page)).airborne)
  await tap(page, 'skills')
  await slideUntil(page, 'rest')
  expect((await seen(page)).body, 'and on its feet the menu opens').toBeGreaterThan(0.95)
})

test('an open menu shuts by itself within half a second once its pig is in the water', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await holdClock(page)
  await tap(page, 'skills')
  await slideUntil(page, 'rest')
  expect((await seen(page)).body, 'the menu is up').toBeGreaterThan(0.95)
  const { turn } = await hud(page)

  const at = pond()
  await warp(page, at.x, at.z, 0)
  expect((await hud(page)).swimming, 'the warp put it in the water').toBe(true)
  // exe: 0x491706..0x491716, 0x468BD6 → 0x493530 — an open menu is built anew
  // when more than fifty hundredths have gone since the last, and a pig in the
  // water has none (0x468BB2). It then slides out over five pictures and the
  // slot clears. The wait is no longer than that: left in the water the trainee
  // comes to its floor, and the turn's end shuts the menu too.
  await slideUntil(page, 'gone', 500 + EXE_FRAME_MS * 8)
  const after = await seen(page)
  await page.screenshot({ path: test.info().outputPath('skill-menu-shut-in-the-water.png') })
  expect(after.inside, 'the frame has gone').toBeLessThan(0.5)
  expect(after.body, 'all of it').toBeLessThan(0.5)

  // The turn is still the pig's, and its keys walk it again.
  expect((await hud(page)).turn).toBe(turn)
  const before = await debugState(page)
  await press(page, 'walkForward')
  await advance(page, 400)
  await release(page, 'walkForward')
  const walked = await debugState(page)
  expect(Math.hypot(walked.x - before.x, walked.z - before.z), 'the walk keys drive the pig').toBeGreaterThan(20)
})
