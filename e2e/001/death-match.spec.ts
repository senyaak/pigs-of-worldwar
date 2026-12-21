// PHASE 001 — A DEATH MATCH: a pig killed comes back at the next player's
// turn, by canopy, at one of its side's spawn points (issue #542;
// `damage/respawn.md` in the disasm repo).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { fielded } from '../../src/lib/game/muster'
import { NUDGE, respawnStores } from '../../src/lib/game/respawnPoints'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, landed, skipTurn } from '../controller'
import { choose, startSkirmish } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** What the spec reads of the battle's debug surface (three/debug.ts). */
type DeathMatchWindow = {
  pow: {
    debug: {
      squads(): { name: string; pigs: { id: number; name: string; health: number }[] }[]
      faces(): { id: number }[]
      nodeAt(id: number): { x: number; z: number } | null
      fell(id: number): void
      aftermath(): boolean
      remains(): number
      hud(): { side: string; pig: string; health: number }
    }
  }
}

const drawn = (page: import('@playwright/test').Page, id: number): Promise<boolean> =>
  page.evaluate((pig) => (window as unknown as DeathMatchWindow).pow.debug.faces().some((one) => one.id === pig), id)

test('a pig killed in a death match on THE LAKE drops back in at its side\'s point at the next turn', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await startSkirmish(page, 'DEATH MATCH', 'THE LAKE')
  await landed(page)
  await beginTurn(page)

  // Side B's first pig, killed on side A's turn.
  const victim = await page.evaluate(() => {
    const { debug } = (window as unknown as DeathMatchWindow).pow
    const pig = debug.squads()[1].pigs[0]
    debug.fell(pig.id)
    return pig
  })
  // exe: damage/remains.md — the death plays out and the pig is taken off
  // the map (0x468B13..0x468B22).
  await expect.poll(() => drawn(page, victim.id), { message: 'the body comes off the field', timeout: 20_000 }).toBe(false)
  await page.screenshot({ path: test.info().outputPath('death-match-killed.png') })

  // exe: 0x467702 — `[pig+0x3A2]` the handover count and one: the walker lets
  // it in at the top of the next player's turn (0x4973A2), the arrival lifting
  // it under a canopy (0x467820).
  // The camera rides the blast until the quiet comes (`turns/aftermath.md`,
  // 0x415420); a press before then is lost.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as DeathMatchWindow).pow.debug.aftermath()), {
      message: 'the aftermath ends',
      timeout: 20_000
    })
    .toBe(false)
  // exe: 0x468525..0x468533 — no boots in the score game.
  expect(await page.evaluate(() => (window as unknown as DeathMatchWindow).pow.debug.remains()), 'no boots drawn').toBe(0)
  await skipTurn(page)
  await expect.poll(() => drawn(page, victim.id), { message: 'it comes back on', timeout: 20_000 }).toBe(true)
  await page.screenshot({ path: test.info().outputPath('death-match-dropping.png') })
  await landed(page)
  await beginTurn(page)
  // exe: 0x4672D7 — back on its record's full health, the health it was
  // fielded with.
  const back = await page.evaluate(
    (id) => (window as unknown as DeathMatchWindow).pow.debug.squads()[1].pigs.find((pig) => pig.id === id),
    victim.id
  )
  expect(back?.health, 'its health').toBe(victim.health)
  await page.screenshot({ path: test.info().outputPath(`death-match-came-back-${victim.name}.png`) })

  // exe: 0x4995F0 — at one of side B's points, or 0x180 off one; the points are
  // LAKE's player markers of side B, folded with side D's in a game of two
  // (0x4A5F9D).
  const records = fielded(parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'LAKE.POG'))), 2)
  const points = respawnStores(records, 2)[1].points
  const at = await page.evaluate((id) => (window as unknown as DeathMatchWindow).pow.debug.nodeAt(id), victim.id)
  expect(at).not.toBeNull()
  const near = points.map((point) => Math.hypot(point.x - (at?.x ?? 0), point.z - (at?.z ?? 0)))
  expect(Math.min(...near), 'how far from its side\'s nearest point it stands').toBeLessThanOrEqual(NUDGE + 1)

  await leaveBattle(page)
  expect(app.errors()).toEqual([])
})
