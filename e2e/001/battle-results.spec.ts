// PHASE 001 (frame) — BATTLE RESULTS after a battle that is not the campaign,
// read off the CANVAS (ui/battleResults.ts, issue #639).
//
// Each page is put up over results the spec hands in and held to the exe's
// own draws. The baseline is the page itself, painted over no sides at all —
// the backdrop, the heading and the row labels — and every box is counted as
// the pixels the real results changed against it: none where the exe writes
// nothing, a pill in each side's nation colour at (284 + 76·i, 95), and ink
// where the exe writes — the `+3` under the outcome's side at y 181, the
// box's WINS!! and award lines, the death match's rows at 137 + 30·i
// (`debrief/skirmish-table.md`, `debrief/death-match-page.md` in the disasm
// repo). No image file is read (docs/testing.md § A debug read is not a
// paint check).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { test } from '../app'
import { tap } from '../controller'
import { ABORTED, NO_LEADER } from '../../src/lib/game/battleResults'
import { nationColour } from '../../src/lib/game/pigmap'
import type { BattleResults } from '../../src/lib/game/battleResults'
import type { ResultsDrawn } from '../../src/renderer/src/ui/battleResults'

/** The page's debug surface, as far as this spec reaches into it (input/pow.ts). */
type Pow = {
  results?: {
    open(page: string, results: BattleResults, network?: boolean): Promise<void>
    paint(): void
    drawn(): ResultsDrawn | null
    exits(): number[]
    close(): void
  }
}

const WIDTH = 640

type Box = { x: number; y: number; width: number; height: number }

/** The page's canvas, every pixel. */
async function canvasBytes(page: Page): Promise<Uint8Array> {
  const encoded = await page.evaluate(() => {
    const canvas = document.getElementById('results-screen') as HTMLCanvasElement | null
    if (!canvas) throw new Error('no results canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context on the results page')
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let binary = ''
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000))
    return btoa(binary)
  })
  return new Uint8Array(Buffer.from(encoded, 'base64'))
}

/** How many pixels of `box` the results changed against the blank page. */
function ink(drawn: Uint8Array, blank: Uint8Array, box: Box): number {
  let differ = 0
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const at = (y * WIDTH + x) * 4
      if (drawn[at] !== blank[at] || drawn[at + 1] !== blank[at + 1] || drawn[at + 2] !== blank[at + 2]) differ++
    }
  }
  return differ
}

/** A side of one pig with this line. */
const side = (name: string, nation: number, pig: Partial<BattleResults['sides'][number]['pigs'][number]>, score = 0) => ({
  name,
  nation,
  score,
  pigs: [{ name: `${name} PIG`, kills: 0, friends: 0, bestTurn: 0, dealt: 0, ...pig }]
})

async function open(page: Page, kind: string, results: BattleResults, network = false): Promise<Uint8Array> {
  await page.evaluate(
    ({ kind, results, network }) => (window as unknown as { pow: Pow }).pow.results?.open(kind, results, network),
    { kind, results, network }
  )
  await expect(page.locator('#results')).toBeVisible()
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.paint())
  return canvasBytes(page)
}

/** The page over `results`, and the same page over no sides. The results go
 * up first, so their pills are tinted before the page is read. */
async function openBoth(page: Page, kind: string, results: BattleResults): Promise<{ drawn: Uint8Array; blank: Uint8Array }> {
  await open(page, kind, results)
  const blank = await open(page, kind, { sides: [], outcome: NO_LEADER })
  const drawn = await open(page, kind, results)
  return { drawn, blank }
}

/** How many pixels of `box` are as bright as a word's letters. */
function bright(drawn: Uint8Array, box: Box): number {
  let count = 0
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const at = (y * WIDTH + x) * 4
      if (drawn[at] + drawn[at + 1] + drawn[at + 2] > 450) count++
    }
  }
  return count
}

// The painted key bar: `[SPACE] CONTINUE` in its left box and `[ESCAPE] RETRY`
// in its right one, where `overlay`, 158 × 23, lies at (457, 441)
// (0x484FBD..0x484FFA).
const spaceBox: Box = { x: 30, y: 441, width: 158, height: 23 }
const escapeBox: Box = { x: 457, y: 441, width: 158, height: 23 }

// exe: 0x4842C9..0x48452E — a side's column centred on 313 + 76·i; the pill
// 61 × 15 at (284 + 76·i, 95) (0x48434C); the rows at 121..241.
const column = (side: number, y: number): Box => ({ x: 313 + 76 * side - 24, y, width: 48, height: 20 })
const pill = (side: number): Box => ({ x: 284 + 76 * side, y: 95, width: 61, height: 15 })
// exe: 0x48407E..0x484179 — the box's lines centred on 186: the winner at
// 297 and 322, the award at 347, 372 and 397.
const winnerLines: Box = { x: 60, y: 297, width: 252, height: 45 }
const awardLines: Box = { x: 60, y: 347, width: 252, height: 70 }

test('the skirmish table: the pills, the bonus under the outcome, the winner and the award', async ({ app }) => {
  const { page } = app
  const results: BattleResults = {
    // Side 0 (England) killed two and is the outcome; side 1 (Germany) dealt 20.
    sides: [side('REDS', 0, { kills: 2 }), side('BLUES', 3, { dealt: 20 })],
    outcome: 0
  }
  const { drawn, blank } = await openBoth(page, 'skirmish', results)
  await page.locator('#results-screen').screenshot({ path: test.info().outputPath('skirmish-table.png') })

  // Between the heading and the pills nothing is written.
  expect(ink(drawn, blank, { x: 0, y: 56, width: WIDTH, height: 36 }), 'nothing between heading and pills').toBe(0)
  // A pill for each side, in its nation's colour (0x4842C9..0x484348); none
  // over the two empty columns.
  for (const at of [0, 1]) {
    const box = pill(at)
    const centre = ((box.y + 7) * WIDTH + box.x + 30) * 4
    const want = nationColour(results.sides[at].nation)
    for (let channel = 0; channel < 3; channel++) {
      // The pill's middle is near-white (248) multiplied by the colour.
      expect(Math.abs(drawn[centre + channel] - (want[channel] * 248) / 255), `side ${at}'s pill, channel ${channel}`).toBeLessThan(10)
    }
  }
  expect(ink(drawn, blank, pill(2)) + ink(drawn, blank, pill(3)), 'no pill past the sides').toBe(0)
  // exe: 0x4840F4 — `+3` under the outcome's side at y 181, not the other's.
  expect(ink(drawn, blank, column(0, 181)), 'the bonus under side 0').toBeGreaterThan(20)
  expect(ink(drawn, blank, column(1, 181)), 'no bonus under side 1').toBe(0)
  // exe: 0x4841BE — the award's points under its side at y 211: side 1's
  // PIG OF THE BATTLE.
  expect(ink(drawn, blank, column(1, 211)), 'the award under side 1').toBeGreaterThan(20)
  expect(ink(drawn, blank, column(0, 211)), 'no award under side 0').toBe(0)
  // Each side's kills, friends and total; the empty columns are blank.
  for (const y of [121, 151, 241]) {
    expect(ink(drawn, blank, column(0, y)), `side 0 at y ${y}`).toBeGreaterThan(10)
    expect(ink(drawn, blank, column(1, y)), `side 1 at y ${y}`).toBeGreaterThan(10)
    expect(ink(drawn, blank, column(2, y)), `nothing in column 2 at y ${y}`).toBe(0)
  }
  // REDS 2 + 3 = 5 against BLUES 0 + 1: the box names a winner and an award.
  expect(ink(drawn, blank, winnerLines), 'the winner and WINS!!').toBeGreaterThan(50)
  expect(ink(drawn, blank, awardLines), 'SPECIAL AWARD, the pig and its words').toBeGreaterThan(50)
  expect(app.errors()).toEqual([])
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.close())
})

test('the skirmish table: a shared top and no award leave the box empty', async ({ app }) => {
  const { page } = app
  // Both killed one, nobody dealt a point, no leader: totals 1 and 1.
  const { drawn, blank } = await openBoth(page, 'skirmish', {
    sides: [side('REDS', 0, { kills: 1 }), side('BLUES', 3, { kills: 1 })],
    outcome: NO_LEADER
  })
  // exe: 0x484055, 0x4840FC — no winner, no award: nothing in the box.
  expect(ink(drawn, blank, { x: 40, y: 290, width: 290, height: 135 }), 'the box').toBe(0)
  // exe: 0x4840AF..0x4840B7 — no bonus with the outcome −1.
  expect(ink(drawn, blank, column(0, 181)) + ink(drawn, blank, column(1, 181)), 'no bonus').toBe(0)
  expect(app.errors()).toEqual([])
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.close())
})

test('the death match page: a row per team and the winner', async ({ app }) => {
  const { page } = app
  const results: BattleResults = {
    sides: [side('REDS', 0, {}, 4), side('BLUES', 3, {}, 6), side('GREENS', 5, {}, 1)],
    outcome: 1
  }
  const { drawn, blank } = await openBoth(page, 'deathMatch', results)
  await page.locator('#results-screen').screenshot({ path: test.info().outputPath('death-match.png') })
  // exe: 0x4850D3, 0x485104 — the name centred on 193 and the score on 450,
  // at y 137 + 30·i; the fourth row empty with three teams.
  for (let row = 0; row < 4; row++) {
    const y = 137 + 30 * row
    const name = ink(drawn, blank, { x: 120, y, width: 146, height: 20 })
    const score = ink(drawn, blank, { x: 430, y, width: 40, height: 20 })
    if (row < 3) {
      expect(name, `row ${row}'s name`).toBeGreaterThan(20)
      expect(score, `row ${row}'s score`).toBeGreaterThan(5)
    } else {
      expect(name + score, 'no fourth row').toBe(0)
    }
  }
  // exe: 0x48515C, 0x485184 — the leader's name and WINS!! centred on 316.
  expect(ink(drawn, blank, { x: 200, y: 322, width: 232, height: 50 }), 'the winner box').toBeGreaterThan(50)
  expect(app.errors()).toEqual([])
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.close())
})

test('the death match page shows no winner after an abort; SPACE goes to the level select', async ({ app }) => {
  const { page } = app
  const { drawn, blank } = await openBoth(page, 'deathMatch', {
    sides: [side('REDS', 0, {}, 4), side('BLUES', 3, {}, 6)],
    outcome: ABORTED
  })
  // exe: 0x485122 — the box only when the outcome is a side.
  expect(ink(drawn, blank, { x: 200, y: 322, width: 232, height: 50 }), 'no winner box').toBe(0)
  // exe: 0x47ED98..0x47EDB6 — SPACE closes the page; 0x4851FF..0x48522D —
  // anything but ESC returns 2, the level select (lib/game/resultsKeys.ts).
  await tap(page, 'menuSelect')
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.exits())).toEqual([2])
  // …over the load screen's crossing on `pigbkpc1` (0x47E7DC..0x47E809),
  // which takes its few seconds.
  await expect(page.locator('#levelselect')).toBeVisible({ timeout: 30_000 })
  expect(app.errors()).toEqual([])
})

for (const { kind, shot, source } of [
  // exe: 0x483D2B..0x483D41 — `multipl2` for `multipl1` with the network flag.
  { kind: 'skirmish', shot: 'network-skirmish', source: 'R2: the survival page stands on `multipl2`' },
  // exe: 0x484FBD..0x484FFA — `overlay` over the death match's own backdrop.
  { kind: 'deathMatch', shot: 'network-death-match', source: 'R3: `overlay` lies over the death match page' }
]) {
  test(`${source} after a network battle, and RETRY is gone`, async ({ app }) => {
    const { page } = app
    const results: BattleResults = {
      sides: [side('REDS', 0, { kills: 2 }, 4), side('BLUES', 3, { dealt: 20 }, 6)],
      outcome: 1
    }
    const alone = await open(page, kind, results)
    await page.locator('#results-screen').screenshot({ path: test.info().outputPath(`${shot}-one-machine.png`) })
    const network = await open(page, kind, results, true)
    await page.locator('#results-screen').screenshot({ path: test.info().outputPath(`${shot}.png`) })

    // UNCHANGED: on one machine the bar offers both keys.
    expect(bright(alone, spaceBox), '[SPACE] CONTINUE on one machine').toBeGreaterThan(300)
    expect(bright(alone, escapeBox), '[ESCAPE] RETRY on one machine').toBeGreaterThan(300)
    expect(bright(network, spaceBox), '[SPACE] CONTINUE after a network battle').toBeGreaterThan(300)
    expect(bright(network, escapeBox), 'an empty box after a network battle').toBe(0)
    // …and the box is all that differs.
    const whole = ink(network, alone, { x: 0, y: 0, width: WIDTH, height: 480 })
    expect(whole).toBeGreaterThan(300)
    expect(ink(network, alone, { ...escapeBox, x: escapeBox.x - 1, width: escapeBox.width + 1 }), 'the change is in the box').toBe(whole)
    await page.evaluate(() => (window as unknown as { pow: Pow }).pow.results?.close())
  })
}
