// PHASE 002 — the PAUSE: ESCAPE stops the mission, and the menu over it.
//
// The rules are pinned pure in `unit/pauseMenu.spec.ts`; what this is for is
// the wiring, which is where a pause can go wrong in ways no rule can see —
// the world still stepping behind the menu, a key still reaching the pig, the
// dashboard still animating over a frozen battle.
//
// The assertion that matters most here is the FIRST one — that nothing
// moves. (An alt-tab is not a pause and stops nothing: e2e/002/alt-tab.spec.ts.)

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { expect, leaveBattle, test } from '../app'
import { GAME_DIR } from '../launch'
import { GLYPH_SHIFT, parseTab } from '../../src/lib/formats/tab'
import { parseText } from '../../src/lib/formats/text'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { PAUSE_TITLE } from '../../src/lib/game/pauseMenu'
import { SKILL } from '../../src/lib/game/skills'
import { passLoadingPig } from '../loadingPig'
import { startGame } from '../menu'
import { debugState, hud, press, release, tap, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { advance, advanceUntil, holdClock } from '../heldClock'
import type { Page } from '@playwright/test'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { AUTHORED_HEIGHT } from '../../src/renderer/src/ui/hud/layout'
import { LAYOUT as PAUSE_LAYOUT } from '../../src/renderer/src/ui/pauseMenu'

/** The menu's own state, or null when the game is running. */
const menu = (
  page: Page
): Promise<{ row: number; confirming: boolean; yes: boolean } | null> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { battle?: { menu(): unknown } } }).pow
    return (pow?.battle?.menu() ?? null) as { row: number; confirming: boolean; yes: boolean } | null
  })

/** The game's one audio context, as `pow.audio()` reads it (audio/mixer.ts). */
const audio = async (page: Page): Promise<{ state: AudioContextState; time: number }> => {
  const reading = await page.evaluate(() => {
    const pow = (window as unknown as { pow?: { audio?(): { state: AudioContextState; time: number } | null } }).pow
    return pow?.audio?.() ?? null
  })
  if (reading === null) throw new Error('the game has no audio context — pow.audio() is missing or null')
  return reading
}

/**
 * How many pixels of the TITLE's green the dashboard is carrying.
 *
 * This is the assertion the first pass did not have, and it cost a play
 * session: the state was right, the menu answered its keys and made its
 * noises, and nothing was painted — the plates' early `return` sat between
 * `draw` and the pause block and swallowed the whole rest of the frame. A
 * spec that reads only the state cannot tell a drawn menu from a silent one.
 *
 * MEASURED. The title's ink is pure green multiplied into the glyph's own
 * shading, so it peaks at G 164 — the floor of 200 this used to have never saw
 * the title at all, and passed only because the sergeant's opening line was up
 * in the briefing bar by the time a five-second drop had landed.
 *
 * **ONLY THE TITLE'S OWN BOX IS COUNTED, because it is not the only green.** The
 * British are green too: half a second after the acting pig stops, its name and
 * health come up in (0, 128, 0), 771 pixels, and its blip on the map is
 * (0, 255, 0), 66 more whenever it is not flashing white. Counting everything
 * below the bar passed only when a read fell in the first half second with the
 * blip white, which is why this spec went red some runs and not others. The box
 * is the panel's width and the height of the letters, off the panel's own layout,
 * and it stops short of the plate, which starts at y 252 of a 716 canvas.
 */
const TITLE_HEIGHT = 30
const greenPixels = (page: Page): Promise<number> => titleInk(page).then((ink) => ink.pixels)

/**
 * The title's green in its own box: how many pixels, and how many rows and
 * columns of the 640×480 layout they span from the first to the last.
 */
const titleInk = (page: Page): Promise<{ pixels: number; rows: number; columns: number }> =>
  page.evaluate(
    ({ authored, panel, title, height }) => {
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement | null
      const context = canvas?.getContext('2d')
      if (!canvas || !context) return { pixels: -1, rows: -1, columns: -1 }
      const scale = canvas.height / authored
      const width = Math.ceil(panel.halfWidth * 2 * scale)
      const left = Math.floor(canvas.width / 2 - panel.halfWidth * scale)
      const top = Math.floor(title * scale)
      const pixels = context.getImageData(left, top, width, Math.ceil(height * scale)).data
      let green = 0
      let first = -1
      let last = -1
      let west = width
      let east = -1
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] < 40 && pixels[i + 1] > 100 && pixels[i + 2] < 40 && pixels[i + 3] > 200) {
          green++
          const row = Math.floor(i / 4 / width)
          const column = (i / 4) % width
          if (first < 0) first = row
          last = row
          west = Math.min(west, column)
          east = Math.max(east, column)
        }
      }
      if (green === 0) return { pixels: 0, rows: 0, columns: 0 }
      return { pixels: green, rows: (last - first + 1) / scale, columns: (east - west + 1) / scale }
    },
    {
      authored: AUTHORED_HEIGHT,
      panel: PAUSE_LAYOUT.panel,
      title: PAUSE_LAYOUT.centreY - PAUSE_LAYOUT.panel.halfHeight + PAUSE_LAYOUT.title,
      height: TITLE_HEIGHT
    }
  )

/**
 * The ink of one volume's bar, in its own box: how many pixels are RED (the
 * fill's, (255,40,40) or (128,40,40) multiplied into the glyph's shading) and
 * how many are the track's white or grey. The box is the bar's own off the
 * layout, 0x19 under its row and twenty cells of 12 across from 0x75 left of
 * the centre, as tall as the letters' 24.
 */
const barInk = (page: Page, row: number): Promise<{ red: number; track: number }> =>
  page.evaluate(
    ({ authored, left, top }) => {
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement | null
      const context = canvas?.getContext('2d')
      if (!canvas || !context) return { red: -1, track: -1 }
      const scale = canvas.height / authored
      const x = Math.floor(canvas.width / 2 + left * scale)
      const y = Math.floor(top * scale)
      const pixels = context.getImageData(x, y, Math.ceil(240 * scale), Math.ceil(24 * scale)).data
      let red = 0
      let track = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]]
        if (a < 200 || r < 60) continue
        if (g * 2 < r && b * 2 < r) red++
        else if (Math.abs(r - g) < 16 && Math.abs(r - b) < 16) track++
      }
      return { red, track }
    },
    {
      authored: AUTHORED_HEIGHT,
      left: PAUSE_LAYOUT.bar.left,
      top:
        PAUSE_LAYOUT.centreY -
        PAUSE_LAYOUT.panel.halfHeight +
        PAUSE_LAYOUT.rows[row] +
        PAUSE_LAYOUT.bar.below
    }
  )

const paused = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { battle?: { paused(): boolean } } }).pow
    return pow?.battle?.paused() ?? false
  })

test('escape freezes the mission, and nothing in it moves', async ({ app }) => {
  const { page } = app
  await openBattle(page)

  const before = await debugState(page)
  const clockBefore = (await hud(page)).seconds
  await tap(page, 'pause')
  expect(await paused(page)).toBe(true)
  // The menu opens on its first row with nothing armed.
  expect(await menu(page)).toMatchObject({ row: 0, confirming: false, yes: false })
  // …AND IT IS ON THE SCREEN. Counting `-GAME PAUSED-`'s green in its own box
  // tells a painted menu from a menu that merely exists.
  await expect
    .poll(() => greenPixels(page), { message: 'the pause menu is not painted' })
    .toBeGreaterThan(20)

  // WALK. The key is read — the poll runs in the scene's input pass, which is
  // ahead of the frame the pause stops — and the pig does not take a step,
  // because `engine.update` is never reached.
  await press(page, 'walkForward')
  for (let i = 0; i < 5; i++) await tap(page, 'turnLeft')
  await release(page, 'walkForward')

  const during = await debugState(page)
  expect(during.x).toBeCloseTo(before.x, 3)
  expect(during.z).toBeCloseTo(before.z, 3)
  expect(during.heading).toBeCloseTo(before.heading, 5)
  // …and the turn's clock is a whole reading of the same thing: it is the
  // engine's, and the engine has not stepped.
  expect((await hud(page)).seconds).toBe(clockBefore)
  // …but the SOUND is not stopped whole. The exe mutes the world's sounds
  // and they play on unheard (0x43A61F..0x43A63C, anim/pause-sound.md), so the
  // one context runs on under the menu: its clock moves.
  const heardFrom = await audio(page)
  expect(heardFrom.state).toBe('running')
  await expect
    .poll(async () => (await audio(page)).time, { message: 'the audio clock stood still under the pause' })
    .toBeGreaterThan(heardFrom.time)

  // ESCAPE again lets it go, and now the same key walks.
  await tap(page, 'pause')
  expect(await paused(page)).toBe(false)
  expect(await menu(page)).toBeNull()
  // …and it is gone from the screen with it.
  await expect
    .poll(() => greenPixels(page), { message: 'the pause menu is still painted' })
    .toBe(0)
  await holdClock(page)
  await press(page, 'walkForward')
  await advance(page, 200)
  await release(page, 'walkForward')
  const after = await debugState(page)
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(1)
  expect(app.errors()).toEqual([])
})

/** A file of the install's, found whatever case it is spelled in. */
const installFile = (dir: string, name: string): Buffer => {
  const found = readdirSync(dir).find((file) => file.toLowerCase() === name.toLowerCase())
  if (!found) throw new Error(`no ${name} in ${dir}`)
  return readFileSync(path.join(dir, found))
}

test('the menu is printed in SMALL, the battle s way: no tracking, twice its height', async ({ app }) => {
  const { page } = app
  // What -GAME PAUSED- comes to in SMALL, glyph by glyph off SMALL.tab, a
  // space advancing 8 and nothing added after a glyph — the battle's pen
  // (exe: text/notes.md, 0x4316B2 the space, 0x430C28 the tracking left 0
  // with [0x51F120] clear in a mission).
  const text = parseText(
    installFile(path.join(GAME_DIR, 'Language', 'Text'), 'gtext.bin'),
    installFile(path.join(GAME_DIR, 'Language', 'Text'), 'gtext.ofs')
  )[PAUSE_TITLE]
  const small = parseTab(installFile(path.join(GAME_DIR, 'FEText'), 'SMALL.tab'))
  const width = [...text].reduce((sum, letter) => {
    const glyph = small.glyphs[letter.charCodeAt(0) - GLYPH_SHIFT]
    if (glyph === undefined) throw new Error(`SMALL has no glyph for ${letter}`)
    return sum + (glyph.width > 0 ? glyph.width : 8)
  }, 0)

  await openBattle(page)
  await tap(page, 'pause')
  await expect
    .poll(() => greenPixels(page), { message: 'the pause menu is not painted' })
    .toBeGreaterThan(20)
  const ink = await titleInk(page)
  // exe: frontend/escape-and-pause.md, 0x45A9B0 — every line goes through
  // [0x51BA54], FETEXT\small, never the big [0x51BA58]. So the title's green
  // spans SMALL's own advance, less at most the blank edge of its first and
  // last glyph: CHARS2 with the frontend's 3 after every glyph, which this
  // menu wore before, comes out tens of pixels wider. (One pixel over for the
  // canvas's scaling to the window.)
  expect(ink.columns).toBeLessThanOrEqual(width + 1)
  expect(ink.columns).toBeGreaterThan(width - 6)
  // exe: text/notes.md, afDrawText dll 0x1000DFB6 — in a mission each glyph is
  // drawn twice its height, SMALL's 12 standing 24: the letters' ink spans
  // more than the whole of SMALL drawn once, and no more than drawn twice.
  expect(ink.rows).toBeGreaterThan(small.height)
  expect(ink.rows).toBeLessThanOrEqual(small.height * 2)
  await tap(page, 'pause')
  expect(app.errors()).toEqual([])
})

test('the volume bars draw the white track OVER the red fill, as the exe does', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await tap(page, 'pause')
  await expect
    .poll(() => greenPixels(page), { message: 'the pause menu is not painted' })
    .toBeGreaterThan(20)
  // exe: frontend/escape-and-pause.md § The bar's two passes and their
  // colours — the fill is drawn first (0x45AE57) and the full track second at
  // the same point (0x45B0BF), the unlit rows' pair the same way (0x45B16C,
  // 0x45B232), so the track covers the level: no red shows inside a bar, lit
  // or not, though both volumes stand at 80 and their fill is sixteen of the
  // twenty cells. The fix, the track first, is a patch switched off
  // (docs/facts/exe-fixes.md, lib/game/patches.ts `pauseBar`).
  for (const row of [1, 2]) {
    const ink = await barInk(page, row)
    // Painted at all, whichever ink is on top: the bar's twenty cells.
    expect(ink.red + ink.track, `row ${row}'s bar is not painted`).toBeGreaterThan(100)
    expect(ink.red, `row ${row}'s red fill shows over its track`).toBe(0)
  }
  // …and on the lit row, whose fill is the bright red and whose track white.
  await tap(page, 'walkBack')
  expect(await menu(page)).toMatchObject({ row: 1 })
  const lit = await barInk(page, 1)
  expect(lit.red + lit.track).toBeGreaterThan(100)
  expect(lit.red).toBe(0)
  await tap(page, 'pause')
  expect(app.errors()).toEqual([])
})

test('the menu walks its five rows and arms the abort on NO', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await tap(page, 'pause')

  // The walking keys are the cursor's while the pause is up — the same
  // borrowing the skill menu does. UP on the top row is refused.
  await tap(page, 'walkForward')
  expect(await menu(page)).toMatchObject({ row: 0 })
  for (let i = 0; i < 4; i++) await tap(page, 'walkBack')
  expect(await menu(page)).toMatchObject({ row: 4 })
  // …and DOWN on the last one is refused too: it does not wrap.
  await tap(page, 'walkBack')
  expect(await menu(page)).toMatchObject({ row: 4 })

  // FIRE on ABORT asks the question rather than answering it, and the answer
  // it opens on is NO — so a player who presses twice stays in the mission.
  await tap(page, 'fire')
  expect(await menu(page)).toMatchObject({ confirming: true, yes: false })
  await tap(page, 'fire')
  expect(await menu(page)).toMatchObject({ confirming: false })
  expect(await paused(page)).toBe(true)

  // ESCAPE over an armed question takes the question down, not the pause.
  await tap(page, 'fire')
  expect(await menu(page)).toMatchObject({ confirming: true })
  await tap(page, 'pause')
  expect(await menu(page)).toMatchObject({ confirming: false })
  expect(await paused(page)).toBe(true)

  // Out through CONTINUE, which is the row it opened on.
  for (let i = 0; i < 4; i++) await tap(page, 'walkForward')
  expect(await menu(page)).toMatchObject({ row: 0 })
  await tap(page, 'fire')
  expect(await paused(page)).toBe(false)
  expect(app.errors()).toEqual([])
})

test('the volumes step in fives and stop at both ends', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await tap(page, 'pause')
  await tap(page, 'walkBack')

  const level = async (): Promise<{ master: number; sfx: number }> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { battle?: { menu(): unknown } } }).pow
      return (pow?.battle?.menu() ?? { master: -1, sfx: -1 }) as { master: number; sfx: number }
    })

  // A battle opens on the army's levels times ten, 80 and 80 for one nobody has
  // touched (exe: 0x426E22..0x426E2F, 0x4307D6..0x4307FD) and lower after
  // whatever an earlier spec set, so MASTER is walked up to its stop first.
  const opened = await level()
  expect(opened.master % 10).toBe(0)
  for (let at = opened.master; at < 100; at += 5) {
    await tap(page, 'turnRight')
    expect(await level()).toMatchObject({ master: at + 5 })
  }
  // The turning keys work a slider, and RIGHT on a full one is refused by the
  // clamp rather than by the key.
  await tap(page, 'turnRight')
  expect(await level()).toMatchObject({ master: 100 })
  await tap(page, 'turnLeft')
  expect(await level()).toMatchObject({ master: 95 })
  // The two sliders are separate: stepping one leaves the other where it was.
  expect(await level()).toMatchObject({ sfx: opened.sfx })
  await tap(page, 'pause')
  expect(app.errors()).toEqual([])
})

test('confirming the abort on the training ground goes back to the squad, with no debrief', async ({ app }) => {
  const { page } = app
  // The menu walk to the battle and the two load screens after it, each up
  // to CROSSING_MS (e2e/loadingPig.ts), run past the 30 s default.
  test.setTimeout(60_000)
  // The suite's battles are the training ground (e2e/menu.ts, startMission).
  await startGame(page)
  await tap(page, 'pause')
  for (let i = 0; i < 4; i++) await tap(page, 'walkBack')
  await tap(page, 'fire')
  expect(await menu(page)).toMatchObject({ confirming: true, yes: false })
  // LEFT arms YES — the confirm reads the way it is drawn.
  await tap(page, 'turnLeft')
  await tap(page, 'fire')

  // BOOT CAMP NEVER SEES THE DEBRIEF: the level runner jumps past the page
  // for map 10 before it asks how the battle ended (exe: debrief/notes.md
  // § Position 0, 0x47E61F), and an abort there runs no EndOfMission and
  // goes to the squad screen. The load screen every battle ends with
  // (0x47E588) and the one over the load picture on the way to the front end
  // (0x47E7DC, 0x47E809) run back to back, one load screen to the eye.
  await passLoadingPig(page)
  await expect(page.locator('#player')).toBeVisible()
  await expect(page.locator('#debrief')).toBeHidden()
  await expect(page.locator('#battle')).toBeHidden()
  expect(await paused(page)).toBe(false)
  expect(app.errors()).toEqual([])
})

test('#1486: a battle left frozen does not freeze the next, whose first FIRE charges', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(true)
  })
  expect(await paused(page)).toBe(true)
  // The toolbar's walk-out, the way every spec's battle is left.
  await leaveBattle(page)
  await expect(page.locator('#battle')).toBeHidden()

  // exe: anim/pause-sound.md — mode 8 is written at the pause button and
  // nowhere else (0x491FD2), and each battle's game object is built anew
  // (0x48EFC0, called at 0x485DE8).
  await openBattle(page)
  expect(await paused(page), 'the new battle opened frozen').toBe(false)
  expect(await menu(page), 'the pause menu is up over it').toBeNull()
  await page.evaluate((skill) => {
    const { pow } = window
    if (!pow || !pow.give) throw new Error('no battle scene is up')
    pow.give(skill)
  }, SKILL.GRENADE)
  await weaponOut(page)
  // Frozen, the press goes to the menu's CONTINUE and the gauge stays at 0.
  await chargeAndFire(page, 4 * GAUGE_STEP)
  expect(app.errors()).toEqual([])
})

test('the pause hands the camera to the MAP VIEW, and it FLIES', async ({ app }) => {
  const { page } = app
  test.setTimeout(90_000)
  await openBattle(page)

  const eye = (): Promise<{ view: string; cam: number[] }> =>
    page.evaluate(() => {
      const pow = (
        window as unknown as {
          pow?: { debug?: { camera(): { x: number; y: number; z: number }; view(): string } }
        }
      ).pow
      const c = pow?.debug?.camera()
      return {
        view: pow?.debug?.view() ?? '',
        cam: c ? [Math.round(c.x), Math.round(c.y), Math.round(c.z)] : []
      }
    })

  // The turn's own view: mode 4 on the blade row (`weapons/fire/
  // empty-hand-camera.md`, 0x48FB2E, 0x48FB51).
  const chase = await eye()
  expect(chase.view).toBe('blade')

  // A PAUSED MISSION IS NOT A STILL PICTURE. The exe puts the camera in mode 7
  // — the same MAP VIEW skill 63 enters — and mode 7 FLIES: a figure-eight
  // about the world origin, 11000 out along its long axis, the bearing
  // advancing every frame (lib/game/mapView.ts). Play named it: "камера летает
  // по кругу над картой".
  await holdClock(page)
  await tap(page, 'pause')
  await advanceUntil(page, 'the camera over the map', async () => (await eye()).view === 'map')
  const reach = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[2] - b[2])
  const survey = await eye()
  // …and it leaves the shoulder it was standing over.
  expect(reach(survey.cam, chase.cam)).toBeGreaterThan(1000)

  // **AND IT KEEPS FLYING**, which is the whole of what play asked for: the
  // bearing advances six of 4096 every frame whether or not anything else
  // changes (0x4A4E5E), so the camera is somewhere else a second later. The first
  // build of this switched SUBJECT between pigs and left the camera parked —
  // that is the VICTORY camera, and on a one-pig map it did not move at all.
  const clock = (await hud(page)).seconds
  await advance(page, 25 * EXE_FRAME_MS)
  const later = await eye()
  expect(later.view).toBe('map')
  expect(reach(later.cam, survey.cam), 'the flight is parked').toBeGreaterThan(100)

  // The world is still frozen under it — this is a camera, not a resumption.
  expect((await hud(page)).seconds).toBe(clock)

  // Letting go puts the turn's view back: the close restores the mode the
  // open remembered, mode 4 (`frontend/pause-camera.md`, 0x492038, 0x491F61).
  await tap(page, 'pause')
  await advanceUntil(page, "the turn's view back", async () => (await eye()).view === 'blade')
  expect(app.errors()).toEqual([])
})
