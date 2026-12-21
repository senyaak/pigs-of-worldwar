// A MULTI-PLAYER battle fields every side that was set up, two to four, each
// pig on a random marker of its own side (lib/game/multiPlayerFielding.ts,
// lib/game/muster.ts; issue #323 R1..R5). Every value asserted is the exe's,
// cited beside it (`objects/multi-player-fielding.md` in the disasm repo).
//
// The map is a listed level's shape: BOOM's twenty player markers, five on
// each of sides 0..3 (measured: `objects/multi-player-fielding.py`, and every
// player marker of the 24 listed levels carries one side bit, 0x01..0x08).

import { test, expect } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { outcomeOf } from '../src/lib/game/endOfGame'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { drawStarts, pigsPerSide, startList } from '../src/lib/game/multiPlayerFielding'
import { newSides, openSide } from '../src/lib/game/multiPlayerSetup'
import type { SetUpSide } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { mapSquads, musterGame } from '../src/lib/game/muster'
import type { Squad } from '../src/lib/game/muster'
import { DropLift } from '../src/lib/game/parachute'
import { seeded } from '../src/lib/game/random'
import type { Team } from '../src/lib/game/teams'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** Six nations of nine pigs each, named for the nation and the row. */
const TEAMS: Team[] = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
}))

/** Field 28: bit 0 the player's marker (0x4A5D2A), bit 5 starts inside
 * (0x4A5D0F). */
const PLAYER = 0x01
const INSIDE = 0x20
/** The flags' low byte: placed, in games of one to four players
 * (`existsForPlayers`, 0x4a58cb). */
const PLACED_FOR_ALL = 0x20 | 0x0f

/** A player's GR_ME marker of `side` with record id `id`, standing at x = id. */
function marker(id: number, side: number, { inside = false } = {}): MapObject {
  const fields = new Int16Array(31)
  fields[28] = PLAYER | (inside ? INSIDE : 0)
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: (1 << (8 + side)) | PLACED_FOR_ALL,
    contents: null,
    fields
  } as unknown as MapObject
}

/** BOOM's shape: five markers on each of sides 0..3, in file order. */
const LISTED = Array.from({ length: 20 }, (_, at) => marker(at + 1, at % 4, { inside: at === 0 }))
/** The side of the marker a pig stands on, off its x. */
const sideAt = (map: MapObject[], x: number): number => {
  const found = map.find((one) => one.x === x)
  if (!found) throw new Error(`no marker at x ${x}`)
  return Math.log2((found.flags >> 8) & 0xff)
}

const { Player, Cpu } = SlotState
const COMMANDO = 4
const GUNNER = 1
const SCOUT = 8
const SAPPER = 5

/** `count` sides set up, every screen opened once: COMMANDO, GUNNER, SCOUT,
 * SAPPER, GRUNT in slots 0..4 (0x4D2A30). */
function sidesOf(count: number): SetUpSide[] {
  let sides = newSides(Array.from({ length: count }, (_, at) => (at === count - 1 ? Cpu : Player)), TEAMS, seeded(1))
  for (let at = 0; at < count; at++) sides = openSide(sides, at, TEAMS, seeded(10 + at))
  return sides
}

/** FIELD CONDITIONS' PIGS row at its first-time state, NORMAL (0x41AB02). */
const NORMAL_PIGS = FIRST_FIELD_STATES[FieldRow.Pigs]

const field = (map: MapObject[], count: number, seed = 5, pigs = NORMAL_PIGS): Squad[] =>
  mapSquads(map, TEAMS, [], undefined, count, seeded(seed), null, { sides: sidesOf(count), pigs })

for (const count of [2, 3, 4]) {
  test(`R1 every one of ${count} sides set up is fielded and takes its turn`, { tag: '@nodata' }, () => {
    // exe: 0x4A634F..0x4A64DA — the pass runs p = 0 .. players − 1, each the
    // team whose [team+0xDC] is p.
    const sides = sidesOf(count)
    const squads = field(LISTED, count)
    expect(squads.map((squad) => squad.name)).toEqual(sides.map((side) => side.name))
    const game = musterGame({ squads, map: 'BOOM', ground: terrain(() => 0), bodyOf: () => NO_BODY }, count)
    const turns = [game.players.indexOf(game.currentPlayer)]
    for (let turn = 1; turn <= count; turn++) {
      game.endTurn()
      turns.push(game.players.indexOf(game.currentPlayer))
    }
    expect(turns).toEqual([...Array.from({ length: count }, (_, at) => at), 0])
  })

  test(`R2 with ${count} sides each fields 6 less the sides, its slots in order`, { tag: '@nodata' }, () => {
    // exe: 0x450AB0..0x450ACA, read at 0x4A6328 — `row − teams + 5`, the row 1
    // by default (0x41AA88, 0x41AB02): four, three or two.
    expect(NORMAL_PIGS).toBe(1)
    expect(pigsPerSide(count, NORMAL_PIGS)).toBe(6 - count)
    const sides = sidesOf(count)
    for (const [at, squad] of field(LISTED, count).entries()) {
      // exe: 0x4A637E..0x4A6409 — slot 0, 1, … the class off each slot's byte +1.
      expect(squad.spawns.map((one) => one.pigClass)).toEqual([COMMANDO, GUNNER, SCOUT, SAPPER].slice(0, 6 - count))
      expect(squad.pigNames).toEqual(sides[at].pigs.slice(0, 6 - count).map((pig) => pig.name))
    }
  })

  test(`#695 R5 with ${count} sides PIGS −1 fields one fewer a side, +1 one more`, { tag: '@nodata' }, () => {
    // exe: 0x450ABB..0x450ACD — `[0x5207B2] − teams + 5`: the row's states 0,
    // 1, 2 are fetext 314 −1, 315 NORMAL, 316 +1 (0x429B99).
    expect(pigsPerSide(count, 0)).toBe(5 - count)
    expect(pigsPerSide(count, 2)).toBe(7 - count)
    // …and the pass fields that many off each side's slots (0x4A6328).
    expect(field(LISTED, count, 5, 0).map((squad) => squad.spawns.length)).toEqual(Array.from({ length: count }, () => 5 - count))
    expect(field(LISTED, count, 5, 2).map((squad) => squad.spawns.length)).toEqual(Array.from({ length: count }, () => 7 - count))
  })

  test(`R5 with ${count} sides every pig drops in and none starts inside`, { tag: '@nodata' }, () => {
    // exe: 0x4A644C pushes start-inside 0 and 0x4A6462 drop 1, whatever the
    // marker says (`parachute/drop-heights.md` § Who passes the gate) — the
    // first marker of the map carries the start-inside bit and no parachute.
    for (let seed = 1; seed <= 20; seed++) {
      for (const squad of field(LISTED, count, seed)) {
        for (const one of squad.spawns) expect(one).toMatchObject({ drop: DropLift.Built, startsInside: false, offField: undefined })
      }
    }
  })
}

test('R3 with three and four sides each pig stands on a free marker of its own side, drawn at random', { tag: '@nodata' }, () => {
  // exe: 0x4A63AF..0x4A6407 draws `rand() % count` until the entry is the
  // wanted side's, and 0x4A64BB marks it used; with three or four players the
  // wanted side is p (0x4A6390).
  for (const count of [3, 4]) {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const squads = field(LISTED, count, seed)
      const xs = squads.flatMap((squad) => squad.spawns.map((one) => one.x))
      expect(new Set(xs).size, 'no marker twice').toBe(xs.length)
      for (const [side, squad] of squads.entries()) {
        for (const one of squad.spawns) expect(sideAt(LISTED, one.x)).toBe(side)
      }
      seen.add(xs.join(','))
    }
    // Random, not the first markers of each side every time.
    expect(seen.size).toBeGreaterThan(20)
  }
})

test('R4 with two sides the odd slots take side + 2’s markers, but on a list of ten', { tag: '@nodata' }, () => {
  // exe: 0x4A6395..0x4A63A9 — exactly two players and a list not ten long: an
  // odd slot wants p + 2.
  for (let seed = 1; seed <= 20; seed++) {
    const squads = field(LISTED, 2, seed)
    expect(squads.map((squad) => squad.spawns.map((one) => sideAt(LISTED, one.x)))).toEqual([
      [0, 2, 0, 2],
      [1, 3, 1, 3]
    ])
  }
  // DVAL's shape: ten markers, five on each of sides 0 and 1 — every slot its own.
  const dval = Array.from({ length: 10 }, (_, at) => marker(at + 1, at % 2))
  for (let seed = 1; seed <= 20; seed++) {
    const squads = field(dval, 2, seed)
    expect(squads.map((squad) => squad.spawns.map((one) => sideAt(dval, one.x)))).toEqual([
      [0, 0, 0, 0],
      [1, 1, 1, 1]
    ])
  }
})

test('a map with too few markers of a side is refused, not drawn for ever', { tag: '@nodata' }, () => {
  // exe: with no free entry of the wanted side the draw never ends, and on an
  // empty list it divides by zero (0x4A63B5). LIBERATE's shape: five player
  // markers, all side 0 (`multi-player-fielding.py`).
  const liberate = Array.from({ length: 5 }, (_, at) => marker(at + 1, 0))
  for (const count of [2, 3, 4]) {
    expect(field(liberate, count)).toEqual([])
    expect(field([], count)).toEqual([])
  }
  expect(drawStarts(startList(liberate), 2, pigsPerSide(2, NORMAL_PIGS), seeded(1))).toBeNull()
})

test('R1 three or four sides: side 0 out goes on while two others stand', { tag: '@nodata' }, () => {
  // exe: turns/game-over-counters.md — every row with two or more sides still
  // in answers 0 (0x49675F..0x49676E, 0x496785); one side alone or none ends it.
  expect(outcomeOf(false, false, 2, 0)).toBe('playing')
  expect(outcomeOf(false, false, 3, 0)).toBe('playing')
  expect(outcomeOf(false, false, 1, 0)).toBe('lost')
  expect(outcomeOf(false, false, 0, 0)).toBe('lost')
  expect(outcomeOf(false, true, 2, 0)).toBe('playing')
  expect(outcomeOf(false, true, 0, 0)).toBe('won')
})
