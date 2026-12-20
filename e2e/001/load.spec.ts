// PHASE 001 — LOAD GAME, record 10: a campaign that went to disk comes back.
//
// The write half is NEW GAME's (`campaign.begin`); this drives the read half:
// the slot list is the real folder (`POW_SAVE_DIR`, e2e/launch.ts), the chosen
// slot becomes the campaign, and the squad stands up on it.

import fs from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { PHASE_ENV, SAVE_DIR, TMP, launchApp } from '../launch'
import { tap } from '../controller'
import { TEST_TEAM, choose, labels, leaveSquad, lightBar, raiseCampaign, values } from '../menu'
import { newGame, parse, serialise } from '../../src/lib/game/save'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { newSquad } from '../../src/lib/game/roster'

test('a saved campaign is listed and loads back to its squad', async ({ app }) => {
  const { page } = app

  // Raise a campaign, which autosaves on the way to the squad screen…
  await raiseCampaign(page, TEST_TEAM)

  // …walk out to the MAIN MENU, through REALLY QUIT? (`leaveSquad`), and
  // come round to ONE PLAYER again…
  await leaveSquad(page)
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()

  // …and LOAD GAME lists it: the team's name on the bar, the campaign's
  // progress on the right. A fresh campaign stands at 0 of 26.
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expect.poll(() => labels(page, 'loadScreen')).toContain(TEST_TEAM)
  const listed = await labels(page, 'loadScreen')
  const slot = listed.indexOf(TEST_TEAM)
  expect((await values(page, 'loadScreen'))[slot]).toBe('0/26')

  // Choosing it stands the squad up again, eight pigs and START MISSION.
  await choose(page, TEST_TEAM, 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await expect.poll(() => labels(page, 'playerScreen')).toContain('START MISSION')

  // Off the squad to the MAIN MENU, through REALLY QUIT? (`leaveSquad`).
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

/** The pieces of LOAD GAME a reading can push off the canvas. */
type Piece = 'rows' | 'title' | 'panel' | 'frame'

/** A rectangle of the load screen's canvas, in its own 640×480 pixels. */
interface Region {
  left: number
  top: number
  width: number
  height: number
}

/** LOAD GAME's layout as `pow.screen.layout.load` carries it (ui/loadScreen.ts). */
interface LoadLayout {
  frame: { x: number }
  panel: { x: number; y: number }
  rows: { x: number; width: number; y: number[] }
  text: { title: { x: number; y: number; width: number } }
}

const layoutOf = (page: Page): Promise<LoadLayout> =>
  page.evaluate(
    () =>
      (window as unknown as { pow: { screen: { print(): { load: LoadLayout } } } }).pow.screen.print()
        .load
  )

/**
 * The canvas inside `region`, once per entry of `pushes`, with those pieces
 * pushed off the canvas for that reading: each pixel packed as `0xRRGGBB`. A
 * frontend particle passing through would change pixels too, so the readings
 * count only when every frame they were taken from had no particle — null
 * otherwise, and the caller polls again.
 */
const readings = (page: Page, region: Region, pushes: Piece[][]): Promise<number[][] | null> =>
  page.evaluate(
    async ({ region, pushes }) => {
      const pow = (
        window as unknown as {
          pow: {
            frontendParticles: { counts(): { puffs: number; sparks: number; sparkles: number } }
            screen: { layout: { load: LoadLayout } }
          }
        }
      ).pow
      const layout = pow.screen.layout.load
      const canvas = document.getElementById('load-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('#load-screen has no 2d context')
      // The screen draws on its 40 ms tick, not on every animation frame, so
      // a reading waits out three ticks and then two frames.
      const painted = (): Promise<void> =>
        new Promise((done) =>
          setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => done())), 120)
        )
      const quiet = (): boolean => {
        const counts = pow.frontendParticles.counts()
        return counts.puffs + counts.sparks + counts.sparkles === 0
      }
      const boxes = {
        rows: layout.rows,
        title: layout.text.title,
        panel: layout.panel,
        frame: layout.frame
      }
      const out: number[][] = []
      for (const off of pushes) {
        const home = off.map((piece) => boxes[piece].x)
        off.forEach((piece) => (boxes[piece].x = -100000))
        await painted()
        const still = quiet()
        const data = context.getImageData(region.left, region.top, region.width, region.height).data
        off.forEach((piece, i) => (boxes[piece].x = home[i]))
        if (!still) return null
        const pixels: number[] = []
        for (let i = 0; i < data.length; i += 4) {
          pixels.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
        }
        out.push(pixels)
      }
      return out
    },
    { region, pushes }
  )

/** Polls `readings` until every frame it took was free of particles. */
const readQuiet = async (
  page: Page,
  region: Region,
  pushes: Piece[][],
  what: string
): Promise<number[][]> => {
  let got: number[][] | null = null
  await expect
    .poll(
      async () => {
        got = await readings(page, region, pushes)
        return got !== null
      },
      { message: `frames of LOAD GAME with no particle on them, for ${what}`, timeout: 20_000 }
    )
    .toBe(true)
  if (got === null) throw new Error(`no reading of ${what}`)
  return got
}

/** The pixels a piece inks: `on` against the same region with it pushed off,
 * as `[index, colour]` of every pixel that differs. */
const inkOf = (on: number[], off: number[]): [number, number][] =>
  on.flatMap((colour, i) => (colour === off[i] ? [] : [[i, colour] as [number, number]]))

/** The colour most of `ink` is painted in — a glyph's body. */
const modeOf = (ink: [number, number][]): number => {
  const counts = new Map<number, number>()
  for (const [, colour] of ink) counts.set(colour, (counts.get(colour) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
}

/** Two campaigns planted as save files, the way `missions.spec.ts` plants its
 * veteran: one whose name is the title's own word, and one to move the light
 * to. */
const plant = (): void => {
  const squad = newSquad(
    ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY'],
    [0, 1, 2, 3, 4, 5, 6, 7]
  )
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  const now = new Date().toISOString()
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy4.json'), serialise(newGame('LOAD', 0, squad, now), newArmySettings()))
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy5.json'), serialise(newGame('ALPHA', 0, squad, now), newArmySettings()))
}

const openLoad = async (page: Page): Promise<void> => {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expect.poll(() => labels(page, 'loadScreen')).toContain('ALPHA')
}

const backToMenu = async (page: Page): Promise<void> => {
  await tap(page, 'menuBack')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await tap(page, 'menuBack')
  await expect(page.locator('#menu')).toBeVisible()
}

test('every label and the title are painted in the one plain shade, lit or not', async ({ app }) => {
  const { page } = app
  plant()
  await openLoad(page)
  const layout = await layoutOf(page)
  const slot = (await labels(page, 'loadScreen')).indexOf('LOAD')
  const row: Region = {
    left: layout.rows.x,
    top: layout.rows.y[slot],
    width: layout.rows.width,
    height: (layout.rows.y[slot + 1] ?? layout.rows.y[slot] + 22) - layout.rows.y[slot]
  }
  const titleBand: Region = {
    left: layout.text.title.x,
    top: layout.text.title.y,
    width: layout.text.title.width,
    height: 24
  }

  // The slot named LOAD, lit and then unlit.
  await lightBar(page, 'LOAD', 'loadScreen')
  const [litOn, litOff] = await readQuiet(page, row, [[], ['rows']], 'the lit label')
  await lightBar(page, 'ALPHA', 'loadScreen')
  const [unlitOn, unlitOff] = await readQuiet(page, row, [[], ['rows']], 'the unlit label')
  const lit = inkOf(litOn, litOff)
  const unlit = inkOf(unlitOn, unlitOff)
  expect(lit.length).toBeGreaterThan(20)

  // exe: frontend/load-save.md — kinds 8 and 9 print a label in an arm of
  // their own, 0x429664..0x4296C5, which never reads the lit flag and never
  // sets a colour, so every label wears the items' (70, 70, 50)
  // (0x427B2D..0x427B49): mean 63, the plain shade (0x431807..0x43181A). The
  // lit slot's letters are the unlit slot's, pixel for pixel.
  expect(lit).toEqual(unlit)

  // exe: the title is printed in (100, 100, 60), set by the generic enter
  // (0x41B35E..0x41B379): mean 86, the plain shade too. Its word is fetext
  // 45, LOAD — the same letters as the slot's label, so the colour most of
  // the title is painted in is the unlit label's.
  const [titleOn, titleOff] = await readQuiet(page, titleBand, [[], ['title']], 'the title')
  const title = inkOf(titleOn, titleOff)
  expect(title.length).toBeGreaterThan(20)
  expect(modeOf(title)).toBe(modeOf(unlit))

  await backToMenu(page)
  expect(app.errors()).toEqual([])
})

test('the frame lies over the info panel, the way the exe lays its queue', async ({ app }) => {
  const { page } = app
  plant()
  await openLoad(page)
  await lightBar(page, 'ALPHA', 'loadScreen')
  const layout = await layoutOf(page)
  // The open panel, `pcsvinf4`, 130 × 336 at the panel's place.
  const panel: Region = { left: layout.panel.x, top: layout.panel.y, width: 130, height: 336 }
  const [all, noPanel, noFrame, neither] = await readQuiet(
    page,
    panel,
    [[], ['panel'], ['frame'], ['panel', 'frame']],
    'the panel and the frame'
  )

  // Where BOTH paint: the frame changes the canvas with the panel gone, and
  // the panel changes it with the frame gone.
  const both = all.flatMap((_, i) =>
    noPanel[i] !== neither[i] && noFrame[i] !== neither[i] ? [i] : []
  )
  // [measured] over FEBMP.MAD: `pcsav` at (0, 43) and `pcsvinf4` at
  // (474, 73) are both opaque on 75 pixels of the frame's right edge.
  expect(both.length).toBeGreaterThanOrEqual(70)

  // exe: frontend/load-save.md — the draw arm queues the plates, then the
  // frame, then the panel (0x41E273..0x41E338), and the flush lays the queue
  // from its last entry down (0x41887F..0x418884): the panel first, the frame
  // over it. So where both paint, the canvas is the frame's — taking the
  // panel away changes none of it, taking the frame away changes it.
  expect(both.filter((i) => all[i] !== noPanel[i])).toEqual([])
  expect(both.filter((i) => all[i] !== noFrame[i]).length).toBeGreaterThan(0)

  await backToMenu(page)
  expect(app.errors()).toEqual([])
})

// A NEW GAME's slot (#200): the first free of the eight, or, all eight taken,
// the oldest of them — never another file in the folder, never a save the
// listing could not read (lib/game/saveSlots.ts). Each launches an app of its
// own on a saves folder of its own, so what it plants is all the folder holds.

const PIG_NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']

/** A saves folder of the test's own, empty. */
const freshFolder = (name: string): string => {
  const dir = path.join(TMP, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

/** The team name in a save file, or null when it is no save. */
const teamIn = (file: string): string | null => {
  const save = parse(fs.readFileSync(file, 'utf8'))
  return save ? save.name : null
}

/** Off the squad, round to LOAD GAME, and the campaign `team` is listed. */
const listedOnLoad = async (page: Page, team: string): Promise<string[]> => {
  await leaveSquad(page)
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await expect.poll(() => labels(page, 'loadScreen')).toContain(team)
  return labels(page, 'loadScreen')
}

test('eight saves and an older stray file: a new game writes over the oldest slot, not the stray', async () => {
  test.setTimeout(60_000)
  const dir = freshFolder('saves-new-game-stray')
  const squad = newSquad(PIG_NAMES, [0, 1, 2, 3, 4, 5, 6, 7])
  const teams = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL']
  const hour = 3600
  const now = Date.now() / 1000
  teams.forEach((team, i) => {
    const file = path.join(dir, `savearmy${i}.json`)
    fs.writeFileSync(file, serialise(newGame(team, 0, squad, new Date().toISOString()), newArmySettings()))
    // savearmy5 is the oldest of the eight; the rest an hour old or less.
    const age = i === 5 ? 2 * hour : hour - i * 60
    fs.utimesSync(file, now - age, now - age)
  })
  // Older than every slot, and a name the listing takes: the folder listing's
  // last name, which is where #200 says the campaign went.
  const stray = path.join(dir, 'stray.json')
  fs.writeFileSync(stray, 'a file that is not a save')
  fs.utimesSync(stray, now - 3 * hour, now - 3 * hour)
  const before = new Map(fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]))

  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: dir })
  try {
    const { page } = launched
    await raiseCampaign(page, TEST_TEAM)

    // The stray file is as it was, and the campaign is in the oldest slot.
    expect(fs.readFileSync(stray, 'utf8')).toBe('a file that is not a save')
    expect(teamIn(path.join(dir, 'savearmy5.json'))).toBe(TEST_TEAM)
    // Nothing else in the folder was touched, and nothing was added.
    expect(fs.readdirSync(dir).sort()).toEqual([...before.keys()].sort())
    for (const [name, text] of before) {
      if (name !== 'savearmy5.json') expect(fs.readFileSync(path.join(dir, name), 'utf8')).toBe(text)
    }

    // LOAD GAME lists it, and no longer the campaign it wrote over.
    const listed = await listedOnLoad(page, TEST_TEAM)
    expect(listed).not.toContain('FOXTROT')
    await tap(page, 'menuBack')
    await expect(page.locator('#oneplayer')).toBeVisible()
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a save that could not be read keeps its slot: a new game takes the next free one', async () => {
  test.setTimeout(60_000)
  const dir = freshFolder('saves-new-game-unreadable')
  // A "save" that is a folder lists and cannot be read (src/main/saves.ts),
  // in the first slot, the one a new game would take if it were free.
  const unreadable = path.join(dir, 'savearmy0.json')
  fs.mkdirSync(unreadable)
  fs.writeFileSync(path.join(unreadable, 'inside'), 'what the slot holds')
  const reading = /^\[failure\] reading the save savearmy0: /
  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: dir, expected: [reading] })
  try {
    const { page } = launched
    await raiseCampaign(page, TEST_TEAM)
    // The player is told the save could not be read.
    await expect.poll(() => launched.errors.filter((e) => reading.test(e)).length).toBeGreaterThan(0)

    // The unreadable save is as it was, and the campaign is in the next slot.
    expect(fs.statSync(unreadable).isDirectory()).toBe(true)
    expect(fs.readFileSync(path.join(unreadable, 'inside'), 'utf8')).toBe('what the slot holds')
    expect(teamIn(path.join(dir, 'savearmy1.json'))).toBe(TEST_TEAM)
    expect(fs.readdirSync(dir).sort()).toEqual(['savearmy0.json', 'savearmy1.json'])

    // LOAD GAME lists it.
    await listedOnLoad(page, TEST_TEAM)
    await tap(page, 'menuBack')
    await expect(page.locator('#oneplayer')).toBeVisible()
    expect(launched.errors.filter((e) => !reading.test(e))).toEqual([])
  } finally {
    await launched.app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
