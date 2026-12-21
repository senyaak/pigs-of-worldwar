// PHASE 001 — a MULTI-PLAYER battle fields every side that was set up, each pig
// on a random marker of its own side, and every side takes its turn (issue
// #323; `objects/multi-player-fielding.md` in the disasm repo).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { FIRST_FIELD_STATES, FieldRow } from '../../src/lib/game/fieldConditions'
import { drawStarts, pigsPerSide, startList } from '../../src/lib/game/multiPlayerFielding'
import { fielded } from '../../src/lib/game/muster'
import { seeded } from '../../src/lib/game/random'
import { LEVELS } from '../../src/lib/game/skirmishLevels'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, hud, landed, skipTurn } from '../controller'
import { choose, passSides, setSlots } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every listed level fields the sides it is offered to, each pig on a marker of its side', () => {
  // exe: objects/multi-player-fielding.md § What the shipped maps hold — the 24
  // maps of MULTI-PLAYER's lists all finish the pass at every count
  // (`multi-player-fielding.py`).
  const rows = Object.values(LEVELS).flat()
  const offered = new Map<string, Set<number>>()
  for (const row of rows) {
    if (row.map === null) continue
    offered.set(row.map, new Set([...(offered.get(row.map) ?? []), ...row.sides]))
  }
  expect(offered.size).toBe(24)
  for (const [map, counts] of offered) {
    const all = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${map}.POG`)))
    for (const sides of counts) {
      // FIELD CONDITIONS' PIGS at its first-time state, NORMAL (0x41AB02).
      const each = pigsPerSide(sides, FIRST_FIELD_STATES[FieldRow.Pigs])
      const drawn = drawStarts(startList(fielded(all, sides)), sides, each, seeded(sides))
      expect(drawn, `${map} at ${sides} sides`).not.toBeNull()
      expect(drawn === null ? [] : drawn.map((side) => side.length)).toEqual(Array.from({ length: sides }, () => each))
    }
  }
})

test('MULTI-PLAYER with three sides opens PLAY PEN with all three on it, and each takes a turn', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'PLAYER', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  // PLAY1 is offered at two, three and four sides (0x4283B7..0x4283D5;
  // lib/game/skirmishLevels.ts).
  await choose(page, 'PLAY PEN', 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: test.info().outputPath('three-sides-opening.png') })

  // R1, R2 — exe: 0x4A634F..0x4A64DA fields every side; 0x4A6328 gives each
  // `row − teams + 5` pigs, three with three sides at the default row 1.
  const squads = await page.evaluate(() =>
    (window as unknown as { pow: { debug: { squads(): { name: string; pigs: { name: string }[] }[] } } }).pow.debug.squads()
  )
  expect(squads.map((squad) => squad.pigs.length)).toEqual([3, 3, 3])

  // Each side takes a turn, side 0, 1, 2, and the turn comes round to side 0.
  await landed(page)
  const turns: string[] = []
  for (let turn = 0; turn < 4; turn++) {
    await page.screenshot({ path: test.info().outputPath(`three-sides-turn-${turn}.png`) })
    await beginTurn(page)
    const side = (await hud(page)).side
    turns.push(side)
    if (turn === 3) break
    await skipTurn(page)
    await expect.poll(async () => (await hud(page)).side, { message: `turn ${turn + 1} hands over` }).not.toBe(side)
  }
  expect(turns).toEqual([...squads.map((squad) => squad.name), squads[0].name])

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
