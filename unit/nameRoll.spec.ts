// The name roller and the pigs it deals: a new campaign's squad, a draft, the
// enemy a mission is launched against (#1365; src/lib/game/nameRoll.ts). Every
// expectation is the exe's: the rows at 0x4D3040 and 0x4D33A0 and the roll
// 0x482520 (`army/final-army.md` § 1, `frontend/mardy-pigs.md` § The pigs,
// `debrief/edit-squad.md` § Compaction and the DRAFT, in the disasm repo).

import { expect, test } from '@playwright/test'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { BLANK_RECORD, LARD_ROWS, rollSlot, rollTeam, rowsOf } from '../src/lib/game/nameRoll'
import { mapSquads, musterGame } from '../src/lib/game/muster'
import { LARD } from '../src/lib/game/nations'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { fall, newSquad, regroup, rollSquad } from '../src/lib/game/roster'
import type { Pig } from '../src/lib/game/roster'
import { nations } from '../src/lib/game/teams'

const SEEDS = Array.from({ length: 200 }, (_, seed) => seed)

/** A stream whose every draw says which of `count` rows it lands on. It throws
 * when more is drawn, and `left` is what was not. */
function landing(count: number, rows: readonly number[]): { random: Random; left: () => number } {
  const waiting = [...rows]
  const random: Random = () => {
    const row = waiting.shift()
    if (row === undefined) throw new Error('one draw more than the roll has')
    return (row + 0.5) / count
  }
  return { random, left: () => waiting.length }
}

/** `fetext` as the teams read it: each string its own number. */
const TEAMS = nations(Array.from({ length: 247 }, (_, at) => `T${at}`))

test('the twenty rows: identities 0..8, nations 0..5, never Lard', { tag: '@nodata' }, () => {
  expect(LARD_ROWS).toHaveLength(20)
  // exe: 0x4D33A0, [row+8] and [row+0xC] (anim/faces.md's table, rows 0..19).
  expect(LARD_ROWS.map((row) => row.identity)).toEqual([4, 8, 2, 5, 0, 2, 6, 7, 1, 3, 3, 6, 0, 6, 3, 8, 4, 8, 8, 0])
  expect(LARD_ROWS.map((row) => row.nation)).toEqual([3, 1, 3, 3, 0, 0, 4, 0, 2, 2, 0, 2, 2, 5, 4, 4, 0, 2, 0, 1])
})

test("the six nations' rows are their nine identities, Team Lard's its twenty", { tag: '@nodata' }, () => {
  // exe: 0x4D3040 — row k of a nation is {k, k, k, nation}.
  for (let nation = 0; nation < LARD; nation++) {
    expect(rowsOf(nation)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => ({ name: k, face: k, identity: k, nation })))
  }
  // exe: 0x482584..0x4825A9 — 6 takes the other table.
  expect(rowsOf(LARD)).toEqual(LARD_ROWS)
})

test('R5 the twenty Lard names are read where the nations\' are: fetext 0xE3 on', { tag: '@nodata' }, () => {
  // exe: 0x4825F3..0x482609 — 0xA7 + 10·nation for the six, 0xE3 for Lard.
  for (let nation = 0; nation < LARD; nation++) {
    expect(TEAMS[nation].pigNames).toEqual(Array.from({ length: 9 }, (_, row) => `T${0xa7 + 10 * nation + row}`))
  }
  expect(TEAMS[LARD].name).toBe(`T${0xe2}`)
  expect(TEAMS[LARD].pigNames).toEqual(Array.from({ length: 20 }, (_, row) => `T${0xe3 + row}`))
})

test('R3 one draw a try, again until no OTHER slot holds the identity', { tag: '@nodata' }, () => {
  // exe: 0x4825AE..0x4825C3. Slot 2's own 2 holds nothing back (0x48255C).
  const held = [0, 1, 2, 3, 4, 5, 6, 7]
  const nine = landing(9, [5, 5, 0, 2])
  expect(rollSlot(3, held, 2, nine.random)).toEqual({ name: 2, face: 2, identity: 2, nation: 3 })
  expect(nine.left()).toBe(0)
  // Of Lard's twenty: rows 0 and 9 carry identities 4 and 3, held; row 18
  // carries 8, free (0x4D33A0).
  const twenty = landing(20, [0, 9, 18])
  expect(rollSlot(LARD, held, 2, twenty.random)).toBe(LARD_ROWS[18])
  expect(twenty.left()).toBe(0)
})

test('a team is rolled slot 0 to 7, the slots not yet rolled holding what they held', { tag: '@nodata' }, () => {
  // exe: 0x4826B2..0x4826CF over 0x482557..0x482579. A record nothing was rolled
  // into holds nought in every slot, so 0 is refused to all but the last.
  const { random, left } = landing(9, [0, 1, 0, 1, 2, 3, 4, 5, 6, 7, 0])
  expect(rollTeam(1, BLANK_RECORD, random).map((row) => row.identity)).toEqual([1, 2, 3, 4, 5, 6, 7, 0])
  expect(left()).toBe(0)
  for (const seed of SEEDS) {
    for (const nation of [0, LARD]) {
      const eight = rollTeam(nation, BLANK_RECORD, seeded(seed))
      expect(new Set(eight.map((row) => row.identity)).size).toBe(8)
      for (const row of eight) expect(rowsOf(nation)).toContainEqual(row)
    }
  }
})

test('R1 a new campaign\'s eight are rolled out of the nine, each with its name\'s voice and face', { tag: '@nodata' }, () => {
  // exe: 0x42BC42 → 0x4826BD; the row's name, face and identity go together
  // (0x482604..0x48263F), its nation the team's own.
  const { random, left } = landing(9, [8, 3, 3, 1, 7, 2, 6, 4, 5])
  const squad = rollSquad(2, TEAMS[2], BLANK_RECORD, random)
  expect(left()).toBe(0)
  const rows = [8, 3, 1, 7, 2, 6, 4, 5]
  expect(squad.map(({ name, identity, face, origin }) => ({ name, identity, face, origin }))).toEqual(
    rows.map((row) => ({ name: `T${0xa7 + 20 + row}`, identity: row, face: row, origin: 2 }))
  )
  // …and not the same eight each time.
  expect(new Set(SEEDS.map((seed) => rollSquad(2, TEAMS[2], BLANK_RECORD, seeded(seed)).map((pig) => pig.name).join())).size).toBeGreaterThan(190)
})

/** Eight pigs of nation 2 with identities 0..7, the first three fallen in slot
 * order: a win buries the first to fall and the others get up. */
const oneLost = (): Pig[] => {
  const squad = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [0, 1, 2, 3, 4, 5, 6, 7], 2)
  for (const slot of [0, 1, 2]) fall(squad, slot)
  return squad
}

test('R2 R3 a draft is rolled like any pig, under the name DRAFT and its number', { tag: '@nodata' }, () => {
  // exe: 0x482765 → 0x482520. The seven others hold 1..7, so 4 is drawn again
  // and the buried pig's own 0 is free for its slot (0x48255C).
  const { random, left } = landing(9, [4, 0])
  const own = regroup(oneLost(), 6, 2, random).squad[7]
  expect(left()).toBe(0)
  // exe: 0x4827C9..0x4827E0 — the row's name is written over.
  expect(own).toMatchObject({ name: 'DRAFT7', identity: 0, face: 0, origin: 2 })
  // exe: 0x4825A4..0x4825B4 — a Team Lard team's draft is one of the twenty:
  // row 18 is face 0, identity 8, British (0x4D33A0); row 10 carries 3, held.
  const lard = landing(20, [10, 18])
  expect(regroup(oneLost(), 0, LARD, lard.random).squad[7]).toMatchObject({ name: 'DRAFT1', identity: 8, face: 0, origin: 0 })
  expect(lard.left()).toBe(0)
})

test('R3 an empty slot\'s old pig still holds its identity', { tag: '@nodata' }, () => {
  // Four fall in slot order, so two are buried, 0 and 1 (0x4509EE). exe:
  // 0x482559..0x482579 reads the other seven slots whatever they hold: the draft
  // for slot 0 is refused the buried 1 of slot 1, and may have 0 or 8. Slot 7's
  // draft then finds 8 in slot 6, where the swap put it (0x482852..0x48287C).
  const squad = oneLost()
  fall(squad, 3)
  const { random, left } = landing(9, [1, 8, 8, 0])
  const { squad: next } = regroup(squad, 0, 2, random)
  expect(left()).toBe(0)
  expect(next.map((pig) => [pig.name, pig.identity])).toEqual([
    ['G', 6], ['H', 7], ['C', 2], ['D', 3], ['E', 4], ['F', 5], ['DRAFT1', 8], ['DRAFT2', 0]
  ])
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

const ground = { isWater: () => false, height: () => 0 } as unknown as Parameters<typeof musterGame>[0]['ground']
const ROAD = [marker(0, true, 1), marker(0, true, 2), marker(1, false, 3), marker(1, false, 4)]

/** The enemy's pigs on ROAD's two markers, off a battle of this enemy. */
const enemyOf = (nation: number) => {
  const enemy = rollTeam(nation, BLANK_RECORD, seeded(7))
  const squads = mapSquads(ROAD, TEAMS, [2, nation], undefined, 1, undefined, null, null, undefined, enemy)
  const game = musterGame({ squads, map: 'ROAD', ground, bodyOf: () => NO_BODY })
  const fielded = game.players[1].pigs.map(({ name, voice, origin }) => ({ name, voice, origin }))
  return { rows: enemy.slice(0, 2), fielded, game }
}

test('R4 the enemy fields the launch\'s rolled pigs, each with its name\'s voice and eyes', { tag: '@nodata' }, () => {
  const { rows, fielded, game } = enemyOf(4)
  // exe: 0x482604..0x48264C — name, identity and language off one row; the voice
  // is the identity and one, and the resting eyes' column (anim/faces.md).
  expect(fielded).toEqual(rows.map((row) => ({ name: `T${0xa7 + 40 + row.name}`, voice: row.identity + 1, origin: 4 })))
  // UNCHANGED: the side with no roster behind it is the nation's first names.
  expect(game.players[0].pigs.map(({ name, voice, origin }) => ({ name, voice, origin }))).toEqual([
    { name: `T${0xa7 + 20}`, voice: 1, origin: 2 },
    { name: `T${0xa7 + 21}`, voice: 2, origin: 2 }
  ])
  // A battle no launch came before rolls them itself, not the same each time.
  const names = (seed: number): string => mapSquads(ROAD, TEAMS, [2, 4], undefined, 1, seeded(seed))[1].pigNames.join()
  expect(names(7)).toBe(fielded.map((pig) => pig.name).join())
  expect(new Set(SEEDS.map(names)).size).toBeGreaterThan(40)
})

test('R5 a Team Lard enemy\'s pig carries its own row: name, voice and origin', { tag: '@nodata' }, () => {
  const { rows, fielded } = enemyOf(LARD)
  // exe: 0x4825A9, 0x482604..0x482636 — fetext 0xE3 + the row.
  expect(fielded).toEqual(rows.map((row) => ({ name: `T${0xe3 + row.name}`, voice: row.identity + 1, origin: row.nation })))
})
