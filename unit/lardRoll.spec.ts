// Team Lard's name rows and the roll that hands them out
// (src/lib/game/lardRoll.ts). Every expectation is the exe's: the rows at
// 0x4D33A0 and the roll 0x482520 (`anim/faces.md` § A Lard pig's R,
// `army/final-army.md`, `frontend/mardy-pigs.md` § The pigs, in the disasm repo).

import { expect, test } from '@playwright/test'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { LARD_ROWS, rollLard } from '../src/lib/game/lardRoll'
import { mapSquads, musterGame } from '../src/lib/game/muster'
import { LARD } from '../src/lib/game/nations'
import { seeded } from '../src/lib/game/random'

const SEEDS = Array.from({ length: 200 }, (_, seed) => seed)

test('the twenty rows: identities 0..8, nations 0..5, never Lard', { tag: '@nodata' }, () => {
  expect(LARD_ROWS).toHaveLength(20)
  // exe: 0x4D33A0, [row+8] and [row+0xC] (anim/faces.md's table, rows 0..19).
  expect(LARD_ROWS.map((row) => row.identity)).toEqual([4, 8, 2, 5, 0, 2, 6, 7, 1, 3, 3, 6, 0, 6, 3, 8, 4, 8, 8, 0])
  expect(LARD_ROWS.map((row) => row.nation)).toEqual([3, 1, 3, 3, 0, 0, 4, 0, 2, 2, 0, 2, 2, 5, 4, 4, 0, 2, 0, 1])
})

test('a roll is eight rows of the twenty, no identity twice', { tag: '@nodata' }, () => {
  // exe: 0x4825BB..0x4825C3 draws again while another slot holds the identity.
  for (const seed of SEEDS) {
    const eight = rollLard(seeded(seed))
    expect(eight).toHaveLength(8)
    expect(new Set(eight.map((row) => row.identity)).size).toBe(8)
    for (const row of eight) expect(LARD_ROWS).toContain(row)
  }
})

test('…and every row comes up in the first slot, the one FINAL fields in Lard skin', { tag: '@nodata' }, () => {
  // exe: `rand() % 20` over the whole table (0x4825AE..0x4825B4).
  const firsts = new Set(SEEDS.map((seed) => rollLard(seeded(seed))[0]))
  expect(firsts.size).toBe(20)
})

/** A spawn marker, the way unit/nations.spec.ts builds one: the side is a flag
 * BIT and the campaign's own is field 28. */
const marker = (side: number, player: boolean, x: number): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = player ? 1 : 0
  return {
    name: 'GR_ME',
    id: x,
    type: 0,
    x,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

test('a Team Lard side fields the rolled pigs: voice and origin both off the row', { tag: '@nodata' }, () => {
  const teams = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, pigNames: ['ONE', 'TWO', 'THREE'] }))
  const road = [marker(0, true, 1), marker(0, true, 2), marker(1, false, 3), marker(1, false, 4)]
  const rolled = rollLard(seeded(7)).slice(0, 2)
  const squads = mapSquads(road, teams, [2, LARD], undefined, 1, seeded(7))
  const ground = { isWater: () => false, height: () => 0 } as unknown as Parameters<typeof musterGame>[0]['ground']
  const game = musterGame({ squads, map: 'FINAL', ground, bodyOf: () => NO_BODY })
  // exe: the identity to [slot+2], the voice less one (0x48263F), and the
  // row's nation to [slot+3] (0x482646, 0x48264C).
  expect(game.players[1].pigs.map(({ voice, origin }) => ({ voice, origin }))).toEqual(
    rolled.map((row) => ({ voice: row.identity + 1, origin: row.nation }))
  )
  // Everyone else's name is its side's own nation's (rows {k, k, k, nation}).
  expect(game.players[0].pigs.map((pig) => pig.origin)).toEqual([2, 2])
})
