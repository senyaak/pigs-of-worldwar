// PHASE 002 — THE FRONT END'S MUSIC, end to end: the menus play Track02 at
// 60, the debrief plays it again at 100, and a battle stops it. Which cue
// each arrival and each menu frame asks for is unit/frontMusic.spec.ts; this
// is the wiring, from the view that comes up to the file sounding.
//
// The app is shared by the worker, so every spec before this one may have
// asked for plays already: each step looks at what it adds.

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { test } from '../app'
import { openBattle } from '../load'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

type Play = { track: number; level: number }
interface FrontMusicHooks {
  played(): Play[]
  asked(): number | null
  sounding(): number | null
}
interface DebriefHooks {
  open(position: number, earned: number, won?: boolean): Promise<void>
  close(): void
}

const hooks = (page: Page): Promise<{ played: Play[]; asked: number | null; sounding: number | null }> =>
  page.evaluate(() => {
    const music = (window as unknown as { pow?: { frontMusic?: FrontMusicHooks } }).pow?.frontMusic
    if (!music) throw new Error('window.pow.frontMusic is missing')
    return { played: music.played(), asked: music.asked(), sounding: music.sounding() }
  })

const debrief = (page: Page, open: boolean): Promise<void> =>
  page.evaluate(async (opening) => {
    const pages = (window as unknown as { pow?: { debrief?: DebriefHooks } }).pow?.debrief
    if (!pages) throw new Error('window.pow.debrief is missing')
    // A LOST page at the first real mission: the piece is the same won or lost.
    if (opening) await pages.open(1, 0, false)
    else pages.close()
  }, open)

/** Track02, decoded and sounding: the whole road from the cue to the file. */
const sounding = (page: Page, message: string): Promise<void> =>
  expect.poll(async () => (await hooks(page)).sounding, { message, timeout: 15_000 }).toBe(2)

test('#692 R1 R4 R5 the menus and the debrief play Track02; a battle stops it', async ({ app }) => {
  const { page } = app

  // R1 — the fixture hands the page back on the main menu, and the front end
  // opening asked for Track02 at 60. exe: anim/cd-music.md § Every play,
  // 0x426D36 (2..3, Track02 alone) and 0x43C720(0x3C) at 0x426D43.
  const onMenu = await hooks(page)
  expect(onMenu.played.at(-1), 'the front end\'s play').toEqual({ track: 2, level: 60 })
  await sounding(page, 'Track02 sounding on the menu')

  // R4 — the debrief plays it again, at the play's own 100. exe:
  // anim/cd-music.md § Every play, 0x48491F in 0x4845E0, on every entry.
  await debrief(page, true)
  const onDebrief = await hooks(page)
  expect(onDebrief.played.slice(onMenu.played.length), 'the debrief\'s play').toEqual([{ track: 2, level: 100 }])
  await sounding(page, 'Track02 sounding on the debrief')

  // …and the front end opening again plays it at 60.
  await debrief(page, false)
  const back = await hooks(page)
  expect(back.played.slice(onDebrief.played.length), 'the front end\'s play again').toEqual([{ track: 2, level: 60 }])

  // R5 — a battle stops it. exe: anim/unbanked-sounds.md, the front end's exit
  // 0x426CA0 frees its manager; anim/cd-music.md § The level, the destructor
  // stops and closes the disc (0x439A25..0x439A33).
  await openBattle(page, 'CAMP')
  const inBattle = await hooks(page)
  expect(inBattle.asked, 'no front-end track asked in the battle').toBeNull()
  expect(inBattle.sounding, 'no front-end track sounding in the battle').toBeNull()
  expect(inBattle.played.slice(back.played.length), 'no front-end play in the battle').toEqual([])
  expect(app.errors()).toEqual([])
})
