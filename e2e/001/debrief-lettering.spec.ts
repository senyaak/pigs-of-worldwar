// PHASE 001 (frame) — the LETTERING of the debrief and of BATTLE RESULTS, read
// off the CANVAS (ui/debriefLetters.ts, issue #883).
//
// Every page after a battle prints its heading in the battle's big letters,
// cream and 45 px tall, and every other word in its small ones, white and 24 px
// tall, each centred on its spot (`debrief/fonts.md` in the disasm repo:
// 0x480D10 builds the pair, 0x481C20 prints). The widths come from the game's
// own glyph tables. What is counted is the letters' BODY, pixels of its exact
// colour: above the painted key bar no backdrop has one of either colour, so a
// word's own spot holds white and nothing round it does. The other spots, one by
// one, are `unit/debriefLetters.spec.ts`.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { GAME_DIR } from '../launch'
import { GLYPH_SHIFT, parseTab } from '../../src/lib/formats/tab'
import type { BattleResults } from '../../src/lib/game/battleResults'

/** The pages' debug surface, as far as this spec reaches into it (input/pow.ts). */
type Pow = {
  debrief?: {
    open(position: number, earned: number, won?: boolean): Promise<void>
    paint(angle: number, tokens: boolean, rows: boolean): void
    close(): void
  }
  results?: { open(page: string, results: BattleResults): Promise<void>; paint(): void; close(): void }
}

enum Letters {
  Big = 'BIG',
  Small = 'SMALL'
}

/** A word, the x it is centred on and the y of its top. */
type Word = [text: string, centre: number, y: number]

// exe: debrief/fonts.md — a space moves the pen 8 (0x1000DF2D); the letters
// stand twice the art's height, at most 45 (0x1000DFE4..0x1000E005).
const SPACE = 8
const TALL = { [Letters.Big]: 45, [Letters.Small]: 24 }
/** The body's colour in `fonttims.mad`: BIG's (31, 30, 28) and SMALL's
 * (31, 31, 31) of 31, as the TIM reader widens them. */
const BODY = { [Letters.Big]: [255, 247, 231], [Letters.Small]: [255, 255, 255] }
/** The rows of a line its body stands on, from the line's top: BIG's body is on
 * rows 5..26 of the art's 32 and SMALL's on 2..9 of 12 ([measured] off
 * `fonttims.mad`), drawn 45 and 24 tall and smoothed, so the rows blended with
 * the rim are not the body's colour. */
const BODY_ROWS = { [Letters.Big]: [8, 36], [Letters.Small]: [5, 18] }
const WIDTH = 640

const TABLES = ((): Record<Letters, ReturnType<typeof parseTab>> => {
  const dir = path.join(GAME_DIR, 'FEText')
  const read = (name: string): ReturnType<typeof parseTab> => {
    const file = readdirSync(dir).find((one) => one.toLowerCase() === `${name}.tab`.toLowerCase())
    if (!file) throw new Error(`no ${name}.tab in FEText`)
    return parseTab(readFileSync(path.join(dir, file)))
  }
  return { [Letters.Big]: read('BIG'), [Letters.Small]: read('SMALL') }
})()

/** How wide the exe lays `text`: each glyph's own width, a space 8, nothing
 * between two letters (0x4312F0, 0x431910). */
const widthOf = (letters: Letters, text: string): number =>
  [...text].reduce(
    (width, char) => width + (char === ' ' ? SPACE : TABLES[letters].glyphs[char.charCodeAt(0) - GLYPH_SHIFT].width),
    0
  )

type Extent = { left: number; right: number; top: number; bottom: number; count: number }

/** Where the body of `word`'s letters is: its extent among the pixels of that
 * exact colour from 10 px outside the word's own box on. */
function bodyAt(canvas: Uint8Array, letters: Letters, [text, centre, y]: Word): Extent {
  const [red, green, blue] = BODY[letters]
  const half = Math.ceil(widthOf(letters, text) / 2)
  const found: Extent = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, count: 0 }
  for (let row = Math.max(0, y - 3); row < y + TALL[letters] + 3; row++) {
    for (let x = centre - half - 10; x < centre + half + 10; x++) {
      const at = (row * WIDTH + x) * 4
      if (canvas[at] !== red || canvas[at + 1] !== green || canvas[at + 2] !== blue) continue
      found.left = Math.min(found.left, x)
      found.right = Math.max(found.right, x)
      found.top = Math.min(found.top, row)
      found.bottom = Math.max(found.bottom, row)
      found.count++
    }
  }
  return found
}

/** Hold `word` to its letters, its size and its spot. */
function expectWord(canvas: Uint8Array, letters: Letters, word: Word): void {
  const [text, centre, y] = word
  const width = widthOf(letters, text)
  // exe: 0x481C46..0x481C66 — x less half the width, halved toward nought.
  const left = centre - Math.trunc(width / 2)
  const body = bodyAt(canvas, letters, word)
  expect(body.count, `${text}: printed in ${letters}'s colour`).toBeGreaterThan(20)
  // How far in from the word's own ends its body begins: the rim's pixel, and
  // up to two more on the left (an S's curve, a T's bar) and three on the right
  // (an E's arms, an L's foot), [measured] over these words.
  const inside = body.left - left
  expect(inside >= 1 && inside <= 3, `${text}: its left end, ${inside} in from the exe's`).toBe(true)
  const short = left + width - 1 - body.right
  expect(short >= 1 && short <= 4, `${text}: its right end, ${short} in from the exe's`).toBe(true)
  const [top, bottom] = BODY_ROWS[letters]
  expect(Math.abs(body.top - y - top), `${text}: its body's top, ${body.top}`).toBeLessThanOrEqual(1)
  expect(Math.abs(body.bottom - y - bottom), `${text}: its body's bottom, ${body.bottom}`).toBeLessThanOrEqual(1)
}

/** The canvas `id`, every pixel, read in the same task as `paint` drew it. */
async function painted(page: Page, id: string): Promise<Uint8Array> {
  const encoded = await page.evaluate((id) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (id === 'debrief-screen') pow.debrief?.paint(0, true, true)
    else pow.results?.paint()
    const canvas = document.getElementById(id) as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) throw new Error(`no canvas ${id} to read`)
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let binary = ''
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
    return btoa(binary)
  }, id)
  return new Uint8Array(Buffer.from(encoded, 'base64'))
}

/** The team `pow.debrief.open` stands up. */
const TEAM: Word = ['DEBRIEF', 320, 5]

async function debriefPage(page: Page, won: boolean): Promise<Uint8Array> {
  // Position 9 holds one special bonus (0x4D3560).
  await page.evaluate((won) => (window as unknown as { pow: Pow }).pow.debrief?.open(9, 0, won), won)
  await expect(page.locator('#debrief')).toBeVisible()
  const canvas = await painted(page, 'debrief-screen')
  await page.locator('#debrief-screen').screenshot({ path: test.info().outputPath(won ? 'debrief-won.png' : 'debrief-lost.png') })
  return canvas
}

async function resultsPage(page: Page, kind: string, results: BattleResults): Promise<Uint8Array> {
  await page.evaluate(
    ({ kind, results }) => (window as unknown as { pow: Pow }).pow.results?.open(kind, results),
    { kind, results }
  )
  await expect(page.locator('#results')).toBeVisible()
  const canvas = await painted(page, 'results-screen')
  await page.locator('#results-screen').screenshot({ path: test.info().outputPath(`results-${kind}.png`) })
  return canvas
}

const RESULTS: BattleResults = {
  sides: [
    { name: 'REDS', nation: 0, score: 4, pigs: [{ name: 'NOBBY', kills: 2, friends: 0, bestTurn: 1, dealt: 20 }] },
    { name: 'BLUES', nation: 3, score: 1, pigs: [{ name: 'HANS', kills: 0, friends: 1, bestTurn: 0, dealt: 0 }] }
  ],
  outcome: 0
}

test('the campaign debrief: the team in the big letters, every other word in the small', async ({ app }) => {
  const { page } = app
  const won = await debriefPage(page, true)
  // exe: 0x484978 — the team's name, `[0x51BA58]`, at (320, 5).
  expectWord(won, Letters.Big, TEAM)
  // exe: 0x484B5A..0x484CAF — `[0x51BA54]` for all the rest.
  const words: Word[] = [
    ['PIG 1', 215, 90],
    ['PIG 5', 215, 382],
    ['MISSION RESULTS', 456, 84],
    ['LEVEL COMPLETE', 456, 140],
    ['SURVIVAL BONUS', 456, 225],
    ['SPECIAL BONUS', 456, 305]
  ]
  for (const word of words) expectWord(won, Letters.Small, word)

  const lost = await debriefPage(page, false)
  expectWord(lost, Letters.Big, TEAM)
  expectWord(lost, Letters.Small, ['MISSION RESULTS', 456, 84])
  // exe: 0x484D38 — a loss's one line.
  expectWord(lost, Letters.Small, ['MISSION FAILED!', 456, 226])
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debrief?.close())
})

test('BATTLE RESULTS: the heading in the big letters, every other word in the small', async ({ app }) => {
  const { page } = app
  const table = await resultsPage(page, 'skirmish', RESULTS)
  // exe: 0x484049 — gtext 195, `[0x51BA58]`, at (320, 5).
  expectWord(table, Letters.Big, ['BATTLE RESULTS', 320, 5])
  // exe: 0x48407E..0x484287 — `[0x51BA54]` for all the rest.
  const words: Word[] = [
    ['ENEMY GRILLED', 171, 121],
    ['TOTAL', 171, 241],
    ['REDS', 186, 297],
    ['WINS!!', 186, 322],
    ['NOBBY', 186, 372]
  ]
  for (const word of words) expectWord(table, Letters.Small, word)

  const match = await resultsPage(page, 'deathMatch', RESULTS)
  // exe: 0x4850A2; 0x4850D3, 0x48515C, 0x485184.
  expectWord(match, Letters.Big, ['BATTLE RESULTS', 320, 5])
  const rows: Word[] = [
    ['REDS', 193, 137],
    ['BLUES', 193, 167],
    ['REDS', 316, 322],
    ['WINS!!', 316, 352]
  ]
  for (const word of rows) expectWord(match, Letters.Small, word)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.close())
})
