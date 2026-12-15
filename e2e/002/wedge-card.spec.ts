// PHASE 002 (app) — A WALL THROWS A PIG OUT FROM UNDER ITS OWN TURN'S CARD, ON
// THE PICTURE TOO (#1095).
//
// exe: movement/walls.md (the disasm repo) — the wedge count is the pig's own, so
// frames counted while it stood by go on in its turn, and the throw past 25
// (0x46D8A9..0x46D901) comes while START OF TURN's card is up. Which frame is
// unit/wedgeHandover.spec.ts; this reads the pig's MESH (docs/testing.md: a debug
// read of the engine is not a paint check), which the card used to leave where it
// stood.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'

const MAP = 'LIBERATE'
/** A wall tile on the side of LIBERATE's plateau. */
const IN_WALL = { x: 1280, z: -6912 }
/** Less than the second 25 frames come to, so nobody is thrown out before the turn
 * changes hands. */
const STOOD_BY_MS = 480

test('R1 #1095: the mesh leaves the wall while the card is still up', async ({ app }) => {
  const { page } = app
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', `${MAP}.PMG`))))
  expect(query.walkable(IN_WALL.x, IN_WALL.z), 'the spot is a wall').toBe(false)
  await openBattle(page, MAP)
  const left = await page.evaluate(
    ({ at, stoodBy }) =>
      new Promise<{ starting: boolean; clip: number | null }>((resolve, reject) => {
        const debug = window.pow!.debug!
        const { pig: before } = debug.hud()
        const others = debug.faces().filter((one) => one.name !== before)
        // Whoever is next is among them.
        for (const { id } of others) debug.standPig(id, at.x, at.z)
        debug.hurryTurn(0.01)
        const placed = performance.now()
        let stood: { id: number; x: number; z: number } | null = null
        const look = (): void => {
          const now = performance.now()
          if (now - placed > 4000) return reject(new Error('the mesh never left the wall'))
          if (stood === null && now - placed > stoodBy) {
            debug.cutTurnBeat()
            const next = others.find((one) => one.name === debug.hud().pig)
            const node = next === undefined ? null : debug.nodeAt(next.id)
            if (next !== undefined && node !== null) stood = { id: next.id, x: node.x, z: node.z }
          } else if (stood !== null) {
            const node = debug.nodeAt(stood.id)
            if (node !== null && Math.hypot(node.x - stood.x, node.z - stood.z) > 50) {
              return resolve({ starting: debug.hud().starting, clip: debug.poseOf(stood.id).clip })
            }
          }
          requestAnimationFrame(look)
        }
        look()
      }),
    { at: IN_WALL, stoodBy: STOOD_BY_MS }
  )
  // exe: movement/walls.md, 0x470C70 — the throw is clip 38, and nobody pressed a
  // key to end the card.
  expect(left).toEqual({ starting: true, clip: 38 })
})
