// A MULTI-PLAYER game's sides as their PLAYER screens set them up
// (lib/game/multiPlayerSetup.ts; issue #693 R2, R3, R5, R7). Every value
// asserted is the exe's, cited beside it (`frontend/multi-player-setup.md` in
// the disasm repo).

import { test, expect } from '@playwright/test'

import {
  RANKS_OFFERED,
  changeTeam,
  isComputers,
  newSides,
  openSide,
  renameSetUpPig,
  renameSide,
  stepRank,
  swapSetUpPigs
} from '../src/lib/game/multiPlayerSetup'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import type { SetUpSide } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { mapSquads } from '../src/lib/game/muster'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import type { Team } from '../src/lib/game/teams'
import type { MapObject } from '../src/lib/formats/pog'

/** Six nations of nine pigs each, named for the nation and the row. */
const TEAMS: Team[] = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
}))

/** A roll that answers `rand() % n` with each of `values` in turn, then a
 * seeded stream. */
const rolls = (n: number, values: number[]): Random => {
  const rest = seeded(7)
  return () => {
    const next = values.shift()
    return next === undefined ? rest() : (next + 0.5) / n
  }
}

const { Player, Cpu } = SlotState
const COMMANDO = 4
const GUNNER = 1
const SCOUT = 8
const SAPPER = 5
const ORDERLY = 11
const GRUNT = 0

const fresh = (playedBy = [Player, Player, Cpu] as (typeof Player | typeof Cpu)[]): SetUpSide[] =>
  newSides(playedBy, TEAMS, seeded(1))

test('R2: a side first opened gets COMMANDO, GUNNER, SCOUT, SAPPER, GRUNT', { tag: '@nodata' }, () => {
  // exe: 0x42D130..0x42D18D → 0x450B20, the classes of the eight from the bytes
  // at 0x4D2A30: 4, 1, 8, 5, 0 and three COMMANDOs.
  const [first] = openSide(fresh(), 0, TEAMS, seeded(2))
  expect(first.pigs.map((pig) => pig.rank)).toEqual([COMMANDO, GUNNER, SCOUT, SAPPER, GRUNT, COMMANDO, COMMANDO, COMMANDO])
  expect(first.visited).toBe(true)
})

test('R2: its nation is a random one no EARLIER side has, drawn again until it is', { tag: '@nodata' }, () => {
  // exe: 0x42D1E0..0x42D20B — the nations of sides 0..t−1 marked, `rand() % 6`
  // drawn until one not marked comes up.
  let sides = openSide(fresh(), 0, TEAMS, rolls(6, [3]))
  expect(sides[0].nation).toBe(3)
  // Side 1 draws 3 (side 0's) and is refused, then 5.
  sides = openSide(sides, 1, TEAMS, rolls(6, [3, 5]))
  expect(sides[1].nation).toBe(5)
  // Side 2 draws both of theirs before one nobody has.
  sides = openSide(sides, 2, TEAMS, rolls(6, [5, 3, 0]))
  expect(sides[2].nation).toBe(0)
})

test("R2: the team is named for its nation and the five pigs with its nation's names", { tag: '@nodata' }, () => {
  // exe: 0x42A080 — the team's name `fetext(0xA6 + 10·nation)` (0x42A0C4..
  // 0x42A0FE) and a name of the nation for each of pigs 0..4 (0x482520), none
  // twice (0x482559..0x482579).
  const [side] = openSide(fresh(), 0, TEAMS, rolls(6, [4]))
  expect(side.name).toBe('TEAM 4')
  const five = side.pigs.slice(0, 5)
  for (const pig of five) {
    expect(TEAMS[4].pigNames).toContain(pig.name)
    expect(pig.name).toBe(TEAMS[4].pigNames[pig.identity])
  }
  expect(new Set(side.pigs.map((pig) => pig.identity)).size).toBe(8)
})

test('R2: a computer side is dressed the same way', { tag: '@nodata' }, () => {
  // exe: frontend/multi-player-setup.md § The order — neither NEXT PLAYER
  // (0x42BF4F..0x42BF8E) nor the entry (0x42D11D) tests the human flag.
  let sides = openSide(fresh(), 0, TEAMS, rolls(6, [3]))
  sides = openSide(sides, 1, TEAMS, rolls(6, [5]))
  sides = openSide(sides, 2, TEAMS, rolls(6, [1]))
  expect(sides[2].playedBy).toBe(Cpu)
  expect(sides[2].nation).toBe(1)
  expect(sides[2].pigs.slice(0, 5).map((pig) => pig.rank)).toEqual([COMMANDO, GUNNER, SCOUT, SAPPER, GRUNT])
})

test('R2: a side opened again stays as it was', { tag: '@nodata' }, () => {
  // exe: 0x42D130 and 0x42D19C — the ranks and the nation only while their
  // dwords are −1, which the first visit writes.
  const once = openSide(fresh(), 0, TEAMS, seeded(3))
  const ranked = stepRank(once, 0, 0, 1)
  expect(openSide(ranked, 0, TEAMS, seeded(4))[0]).toEqual(ranked[0])
})

test('R3: RENAME TEAM writes the name', { tag: '@nodata' }, () => {
  // exe: record 15 over the screen; the name accepted is the team's (0x42B161..0x42B18B).
  const sides = renameSide(openSide(fresh(), 0, TEAMS, seeded(3)), 0, 'SWINE')
  expect(sides[0].name).toBe('SWINE')
})

test('R3: CHANGE TEAM steps to the next nation not in use, and renames the team and the pigs not renamed by hand', { tag: '@nodata' }, () => {
  // exe: 0x42B914..0x42B94D — the nations of the sides set up marked, its own
  // included, the nation stepped (nation + 1) mod 6 until one is free; then
  // 0x42A080 names the team for it and every pig of 0..4 whose byte
  // 0x51A878 + 5t + i is 0.
  let sides = openSide(fresh(), 0, TEAMS, rolls(6, [5]))
  sides = openSide(sides, 1, TEAMS, rolls(6, [0]))
  sides = renameSide(sides, 1, 'TYPED')
  sides = renameSetUpPig(sides, 1, 2, 'MINE', sides.length)
  const changed = changeTeam(sides, 1, TEAMS, seeded(9))
  expect(changed[1].nation).toBe(1)
  // The typed team name is lost: `[0x51AB94 + t]` has no reader.
  expect(changed[1].name).toBe('TEAM 1')
  expect(changed[1].pigs[2].name).toBe('MINE')
  for (const slot of [0, 1, 3, 4]) expect(TEAMS[1].pigNames).toContain(changed[1].pigs[slot].name)
  // On through 2 and 3, which no side set up holds (side 2's screen has not
  // opened); from 4 the step passes side 0's 5 and comes round to 0, which
  // side 1 itself has left.
  const atFour = changeTeam(changeTeam(changeTeam(changed, 1, TEAMS, seeded(1)), 1, TEAMS, seeded(1)), 1, TEAMS, seeded(1))
  expect(atFour[1].nation).toBe(4)
  expect(changeTeam(atFour, 1, TEAMS, seeded(1))[1].nation).toBe(0)
})

test('R3: LEFT and RIGHT step a pig through COMMANDO, GUNNER, SCOUT, SAPPER, ORDERLY, GRUNT and round', { tag: '@nodata' }, () => {
  // exe: 0x42B7C6..0x42B812 — the six on the stack {4, 1, 8, 5, 11, 0}, the
  // index moved by n with wrap at 6 and −1 (0x42B814..0x42B822).
  expect(RANKS_OFFERED).toEqual([COMMANDO, GUNNER, SCOUT, SAPPER, ORDERLY, GRUNT])
  let sides = openSide(fresh(), 0, TEAMS, seeded(3))
  const walk: number[] = []
  for (let i = 0; i < 6; i++) {
    sides = stepRank(sides, 0, 0, 1)
    walk.push(sides[0].pigs[0].rank)
  }
  expect(walk).toEqual([GUNNER, SCOUT, SAPPER, ORDERLY, GRUNT, COMMANDO])
  expect(stepRank(sides, 0, 0, -1)[0].pigs[0].rank).toBe(GRUNT)
  expect(stepRank(sides, 0, 4, 1)[0].pigs[4].rank).toBe(COMMANDO)
})

test('R3: SWAP POSITION exchanges the pigs whole, and the renamed marks stay with the slots', { tag: '@nodata' }, () => {
  // exe: 0x42BCEA..0x42BD59 swaps the 64-byte records, class included; the
  // bytes 0x51A878 + 5t do not move (`refs 51A878`: 0x42A0AC, 0x42B152,
  // 0x42CF58) — the exe's defect, built as it is.
  let sides = openSide(fresh(), 0, TEAMS, seeded(3))
  sides = renameSetUpPig(sides, 0, 0, 'MINE', sides.length)
  const [a, b] = sides[0].pigs
  const swapped = swapSetUpPigs(sides, 0, 0, 1)
  expect(swapped[0].pigs[0]).toEqual(b)
  expect(swapped[0].pigs[1]).toEqual(a)
  expect(swapped[0].renamed.slice(0, 2)).toEqual([true, false])
  // So CHANGE TEAM keeps the name of the pig now in slot 0 and renames MINE.
  const changed = changeTeam(swapped, 0, TEAMS, seeded(5))
  expect(changed[0].pigs[0].name).toBe(b.name)
  expect(changed[0].pigs[1].name).not.toBe('MINE')
})

test('R5: a computer side takes the field with the nation, names and ranks its screen set', { tag: '@nodata' }, () => {
  // exe: a side fields its slots 0, 1, … in order on a listed level
  // (0x4A6390..0x4A64C3), the team record as the PLAYER screen left it.
  let sides = openSide(fresh([Player, Cpu]), 0, TEAMS, rolls(6, [2]))
  sides = openSide(sides, 1, TEAMS, rolls(6, [4]))
  sides = stepRank(sides, 1, 0, -1)
  // Five markers on each of sides 0..3, a listed level's shape
  // (`objects/multi-player-fielding.py`); two sides field four pigs each at
  // the default field conditions (`row − teams + 5`, 0x4A6328).
  const markers = Array.from({ length: 20 }, (_, at) => marker(at + 1, at % 4))
  const squads = mapSquads(markers, TEAMS, [], undefined, 2, seeded(1), null, { sides, pigs: FIRST_FIELD_STATES[FieldRow.Pigs] })
  expect(squads[1].name).toBe(sides[1].name)
  expect(squads[1].nation).toBe(4)
  expect(squads[1].pigNames).toEqual(sides[1].pigs.slice(0, 4).map((pig) => pig.name))
  expect(squads[1].spawns.map((at) => at.pigClass)).toEqual([GRUNT, GUNNER, SCOUT, SAPPER])
  // The voice is the name's row + 1 (`speech/pigs.md`, 0x482520).
  expect(squads[1].pigVoices).toEqual(sides[1].pigs.slice(0, 4).map((pig) => pig.identity + 1))
  expect(isComputers(sides[1])).toBe(true)
  expect(isComputers(sides[0])).toBe(false)
})

test('R7: with A and B both PLAYER, the machine plays neither', { tag: '@nodata' }, () => {
  // exe: the side's human flag +0x2A0 is the slot's, read by the battle's
  // build alone (0x485A7F, 0x485C02).
  const sides = fresh([Player, Player])
  expect(sides.map(isComputers)).toEqual([false, false])
})

/** A player's spawn marker of `side`: field 28 bit 0 (0x4A5D2A), which every
 * marker of a multi-player level carries. */
function marker(id: number, side: number): MapObject {
  const fields = new Int16Array(31)
  fields[28] = 1
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id * 512,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}
