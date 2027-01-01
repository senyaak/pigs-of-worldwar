// PHASE 001 — the PLAYER screen, record 12: the squad the campaign starts with.
//
// The rules it draws by are `lib/game/ranks.ts` and `unit/ranks.spec.ts`; this
// is about the screen — that the eight pigs arrive on it with the names their
// nation gives them, that it paints, and that START MISSION opens the battle.

import { expect } from '@playwright/test'

import { test } from '../app'
import { FIRST_ARMY, TEST_TEAM, choose, labels, leaveSquad, nameTeam, selection, squadStands, values } from '../menu'
import { tap } from '../controller'

async function toPlayerScreen(page: import('@playwright/test').Page): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, TEST_TEAM)
  await expect(page.locator('#player')).toBeVisible()
}

/**
 * Which rows of the BOARD carry lit letters, and where each run of them
 * starts — read off the canvas, across a strip of the board's middle
 * (x 300..345, around its centre 332) so that neither column's panel nor an
 * icon riding beside the words joins in. Rows 330..440 cover every line the
 * board writes.
 */
const boardBands = (page: import('@playwright/test').Page): Promise<{ lit: number[]; starts: number[] }> =>
  page.evaluate(() => {
    const canvas = document.getElementById('player-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) return { lit: [], starts: [] }
    const left = 300
    const width = 46
    const top = 330
    const height = 111
    const pixels = context.getImageData(left, top, width, height).data
    const lit: number[] = []
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        if ((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 > 100) {
          lit.push(top + y)
          break
        }
      }
    }
    const starts = lit.filter((y) => !lit.includes(y - 1))
    return { lit, starts }
  })

test('the squad arrives with eight named pigs, all GRUNTs', async ({ app }) => {
  const { page } = app
  await toPlayerScreen(page)

  // Eight of TOMMY'S TROTTERS' own nine, no two alike, as the roller drew them
  // (exe: 0x42BC42, 0x482520; lib/game/nameRoll.ts) - fetext 167 onwards.
  // exe: record 12's two actions are fetext 50 START MISSION and 51 SAVE TEAM
  // (`frontend/player-screen.md` § The actions' words), and nothing else:
  // no MISSION SELECT row (#703).
  await expect.poll(async () => (await labels(page, 'playerScreen')).slice(8)).toEqual(['START MISSION', 'SAVE TEAM'])
  const squad = (await labels(page, 'playerScreen')).slice(0, 8)
  expect(new Set(squad).size).toBe(8)
  const TROTTERS = ['NOBBY', 'GINGER', 'DEN', 'MONTY', 'BASIL', 'PONSONBY', 'PERCY', 'SMITH', 'JONES']
  for (const name of squad) expect(TROTTERS).toContain(name)

  // Everyone starts a GRUNT — the manual says so and the tree agrees, class 0
  // being the only one with four ways out.
  const ranks = await values(page, 'playerScreen')
  expect(ranks.slice(0, 8)).toEqual(Array(8).fill('GRUNT'))

  // And it is painted, the same reading every other frontend screen gets.
  const distinctColors = async (): Promise<number> =>
    page.evaluate(() => {
      const canvas = document.getElementById('player-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) return -1
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const seen = new Set<number>()
      for (let i = 0; i < pixels.length; i += 4) {
        seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
      }
      return seen.size
    })
  await expect.poll(distinctColors, { message: 'the painted player screen' }).toBeGreaterThan(50)
  await squadStands(page)
  await page.screenshot({ path: 'test-results/rolled-squad.png' })

  // ESC off the squad asks REALLY QUIT?, and ESC on that is the MAIN MENU
  // (`leaveSquad`). It used to hand over to the NAME screen, which came up
  // black because nothing had told that screen what it was naming.
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

test('it opens on START MISSION, and the grid is two columns of five and three', async ({ app }) => {
  const { page } = app
  await toPlayerScreen(page)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { playerScreen?: { flipping(): boolean } } }).pow
          return pow?.playerScreen ? pow.playerScreen.flipping() : true
        }),
      { message: 'the player screen is still driving in' }
    )
    .toBe(false)

  // Place 8 is START MISSION — the screen opens on it, so a player who wants
  // nothing else presses once.
  expect(await selection(page, 'playerScreen')).toBe(8)

  // Up walks the list, which — the grid standing up as two columns — is up the
  // right-hand three and on into the left-hand five.
  await tap(page, 'menuUp')
  expect(await selection(page, 'playerScreen')).toBe(7)
  await tap(page, 'menuUp')
  expect(await selection(page, 'playerScreen')).toBe(6)

  // Sideways CROSSES the columns at the same row: slot 6 is the right column's
  // second, so it lands on the left column's second.
  await tap(page, 'menuLeft')
  expect(await selection(page, 'playerScreen')).toBe(1)

  // ESC off the squad asks REALLY QUIT?, and ESC on that is the MAIN MENU
  // (`leaveSquad`). It used to hand over to the NAME screen, which came up
  // black because nothing had told that screen what it was naming.
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

test('the board names the NEXT MISSION while START MISSION is lit', async ({ app }) => {
  // `[play]`: "когда наводится на старт мишн на экране отряда — там
  // показывается что следующая миссия называется такто", and the arm agrees —
  // 0x428A95 writes `fetext 247` over `fetext 249 + mapId` on the board
  // whenever the lit item is an option row.
  //
  // A fresh campaign stands at position 0, the training ground, and the board
  // names the map the position byte points at — exe: 0x428AD3..0x428AEF,
  // fetext 249 + map 10, BOOT CAMP (#703).
  const { page } = app
  await toPlayerScreen(page)

  const board = (): Promise<string[]> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { playerScreen?: { board(): string[] } } }).pow
      return pow?.playerScreen ? pow.playerScreen.board() : []
    })

  // The screen opens on START MISSION, so the mission is what the board is
  // about before anything is pressed. Polled because the strings are fetched.
  expect(await selection(page, 'playerScreen')).toBe(8)
  await expect
    .poll(board, { message: 'the board is still without its strings' })
    .toEqual(['0', 'NEXT MISSION =', 'BOOT CAMP'])

  // …and a PIG takes it back — the board is one surface with two subjects.
  await tap(page, 'menuUp')
  expect(await selection(page, 'playerScreen')).toBe(7)
  const onAPig = await board()
  expect(onAPig[1], "the lit pig's name").toBe((await labels(page, 'playerScreen'))[7])
  expect(onAPig[2], 'and its rank').toBe('GRUNT')

  // BACK to the action, and the words return.
  await tap(page, 'menuDown')
  expect(await selection(page, 'playerScreen')).toBe(8)
  expect(await board()).toEqual(['0', 'NEXT MISSION =', 'BOOT CAMP'])

  // exe: 0x428952..0x42895D: any lit item before the pigs is an action and
  // gets the mission, SAVE TEAM as much as START MISSION.
  await tap(page, 'menuDown')
  expect((await labels(page, 'playerScreen'))[await selection(page, 'playerScreen')]).toBe('SAVE TEAM')
  expect(await board()).toEqual(['0', 'NEXT MISSION =', 'BOOT CAMP'])
  await tap(page, 'menuUp')

  // AND IT IS PAINTED, at the exe's own lines. A debug read says which words
  // are up, never that a pixel was laid down (CLAUDE.md) — so read where the
  // board's letters START on the canvas. The title printer walks its pen
  // from the board's top, 334, 17 a line and 2 a `/S` (ui/playerBoard.ts):
  // exe: frontend/player-screen.md § The BOARD's words — the tokens at 336
  // with a blank line under them, NEXT MISSION = at 374, the name at 391.
  // A band's first lit row is the tallest letter's first inked row, the same
  // few pixels under the line's top on every line of capitals, so the PITCH
  // between two lines is exact and the line itself is held to that margin.
  await expect
    .poll(async () => {
      const bands = await boardBands(page)
      return { blank: bands.lit.some((y) => y >= 358 && y <= 372), starts: bands.starts.filter((y) => y >= 360) }
    }, { message: 'the NEXT MISSION lines on the board' })
    .toEqual({ blank: false, starts: [expect.any(Number), expect.any(Number)] })
  const mission = (await boardBands(page)).starts.filter((y) => y >= 360)
  expect(mission[0], 'NEXT MISSION = starts at 374').toBeGreaterThanOrEqual(374)
  expect(mission[0], 'NEXT MISSION = starts at 374').toBeLessThanOrEqual(378)
  // exe: 0x428ACE, one line advance between the caption and the name.
  expect(mission[1] - mission[0], 'the name a line under the caption').toBe(17)

  // …and a PIG's lines. It is a GRUNT, which has a way out, so all four
  // stand: exe: the same table — the name at 361, the class at 378, and the
  // PROMOTE line at 397, two more than a line under it (its `/S`).
  await tap(page, 'menuUp')
  expect(await selection(page, 'playerScreen')).toBe(7)
  await expect
    .poll(async () => (await boardBands(page)).starts.filter((y) => y >= 358).length, {
      message: "the lit pig's lines on the board"
    })
    .toBeGreaterThanOrEqual(3)
  const pig = (await boardBands(page)).starts.filter((y) => y >= 358)
  expect(pig[0], 'the name starts at 361').toBeGreaterThanOrEqual(361)
  expect(pig[0], 'the name starts at 361').toBeLessThanOrEqual(365)
  // exe: 0x4289AE, a line between the name and the class.
  expect(pig[1] - pig[0], 'the class a line under the name').toBe(17)
  // exe: 0x4289EE and the promote string's own `/S` (0x4C0DB8).
  expect(pig[2] - pig[1], 'PROMOTE a line and a /S under the class').toBe(19)

  // ESC off the squad asks REALLY QUIT?, and ESC on that is the MAIN MENU
  // (`leaveSquad`). It used to hand over to the NAME screen, which came up
  // black because nothing had told that screen what it was naming.
  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})

test('START MISSION and SAVE TEAM are painted where the exe stands them', async ({ app }) => {
  const { page } = app
  await toPlayerScreen(page)
  await squadStands(page)

  // The actions' words between the two lamps, which blink: the canvas rows
  // where anything differs between START MISSION lit and SAVE TEAM lit are the
  // rows the two words stand on.
  const words = (): Promise<number[]> =>
    page.evaluate(() => {
      const canvas = document.getElementById('player-screen') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('#player-screen has no 2d context')
      return Array.from(context.getImageData(460, 330, 130, 115).data)
    })
  const start = await words()
  await tap(page, 'menuDown')
  const changedRows = async (): Promise<number[]> => {
    const now = await words()
    const rows = new Set<number>()
    now.forEach((value, i) => {
      if (value !== start[i]) rows.add(330 + Math.floor(i / (130 * 4)))
    })
    return [...rows].sort((a, b) => a - b)
  }
  await expect.poll(async () => (await changedRows()).length, { message: 'the light moves to SAVE TEAM' }).toBeGreaterThan(10)
  const rows = await changedRows()
  const upper = rows.filter((y) => y < 400)
  const lower = rows.filter((y) => y >= 400)
  // exe: the words' tops are y 364 and 420, 27 under the plates' 337 and 393
  // (0x41DA4D, H 187 and 215; `frontend/player-screen.md`); a capital's first
  // inked row is the same few pixels under each, so the pitch is exact.
  expect(upper[0]).toBeGreaterThanOrEqual(364)
  expect(upper[0]).toBeLessThanOrEqual(368)
  expect(lower[0] - upper[0]).toBe(56)
  // Both words whole: the row under SAVE TEAM does not cover its foot.
  expect(lower.length).toBe(upper.length)

  await leaveSquad(page)
  expect(app.errors()).toEqual([])
})
