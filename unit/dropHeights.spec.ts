// PHASE 002 (domain) — who drops in as a level opens, and from how high. Pure.
//
// `[exe]` `parachute/drop-heights.md`: two places lift a pig as the level
// opens. The loader's closing pass (0x4A6704, `parachute/notes.md`) lifts the
// PLAYER's flagged pigs in a one-player game 0xC00 + (rand & 0x1FF) above their
// markers; the pig constructor's arm (0x466FE4) lifts every other pig that
// drops 0xA00 + (rand & 0x1FF) — a COMPUTER marker by its own parachute bit
// at any number of players (0x4A60C0), and every pig of the PLAYERS' sides in
// a game of two to four players (0x4A6462). Both are per marker: nothing drops
// a computer pig whose marker does not say so.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { Game } from '../src/lib/game/game'
import { createDropIn } from '../src/lib/game/dropIn'
import { restingY } from '../src/lib/game/locomotion'
import { mapSquads, musterGame } from '../src/lib/game/muster'
import { PIG_HALF } from '../src/lib/game/pigBox'
import {
  BUILT_DROP_HEIGHT,
  DROP_HEIGHT,
  DROP_SPREAD,
  DropLift,
  createDrop,
  liftHeight
} from '../src/lib/game/parachute'
import { fromExeY } from '../src/lib/game/terrain'
import { bodiesOf, canopyOver, standing } from './canopyFixture'
import { terrain } from './fixture'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import type { Team } from '../src/lib/game/teams'

/** The marker flags' parachute bit — bit 6 of field 13's low byte
 * (`parachute/notes.md`, 0x4a5f11 and 0x4A60C0). */
const CHUTE = 0x40
/** Field 28 bit 0: the player's marker (0x4A5D2A). */
const PLAYER = 1
/** Field 28 bit 5: the pig starts inside (0x4A5D0F, `objects/getting-inside.md`). */
const INSIDE = 0x20

/** A spawn marker of side `side` (the flags' high byte), the player's or the
 * computer's, with the parachute bit or without. */
const marker = (id: number, side: number, player: boolean, chute: boolean, inside = false): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = (player ? PLAYER : 0) | (inside ? INSIDE : 0)
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id * 512,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: (1 << (8 + side)) | (chute ? CHUTE : 0),
    contents: null,
    fields
  } as unknown as MapObject
}

const TEAMS: Team[] = [
  { name: 'A', pigNames: ['A1', 'A2', 'A3'] },
  { name: 'B', pigNames: ['B1', 'B2', 'B3'] }
]

const drops = (objects: MapObject[], players?: number): (DropLift | undefined)[][] =>
  mapSquads(objects, TEAMS, [], undefined, players).map((squad) => squad.spawns.map((at) => at.drop))

test('the computer\'s lift is 0xA00, 512 lower than the player\'s 0xC00', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md, 0x46701B — `lea eax,[edi+eax+0xA00]`, the
  // constructor's arm; through fromExeY like DROP_HEIGHT.
  expect(BUILT_DROP_HEIGHT).toBe(fromExeY(0xa00))
  // exe: parachute/notes.md, 0x4a67ab — the pass's 0xC00, unchanged.
  expect(DROP_HEIGHT).toBe(fromExeY(0xc00))
  expect(liftHeight(DropLift.Pass) - liftHeight(DropLift.Built)).toBe(fromExeY(0x200))
  // exe: 0x467010 and 0x4a67a0 — both spreads are `rand & 0x1FF`.
  expect(DROP_SPREAD).toBe(fromExeY(0x200))
})

test('a computer pig starts 2560 + its roll above its marker', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md, 0x46701B — y + 0xA00 + (rand & 0x1FF).
  expect(createDrop(100, 0, DropLift.Built).y).toBeCloseTo(100 - fromExeY(0xa00))
  expect(createDrop(100, 0.5, DropLift.Built).y).toBeCloseTo(100 - fromExeY(0xa00) - fromExeY(0x100))
  // The top of the computer's range is still under the bottom of the player's:
  // 2560 + 511 against 3072 (0x46701B against 0x4a67ab).
  const highest = createDrop(0, 511 / 512, DropLift.Built).y
  const lowestPlayer = createDrop(0, 0, DropLift.Pass).y
  expect(highest).toBeGreaterThan(lowestPlayer)
})

test('one player: each marker drops by its own bit, the player\'s from the pass and the computer\'s from the constructor', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md § Who passes the gate — the player's marker
  // through the pass (0x4A6704), a computer marker through 0x4A60C0 to the
  // constructor's arm (0x466FE4). Per marker, so one flagged marker drops
  // nobody else.
  const objects = [
    marker(1, 0, true, true),
    marker(2, 0, true, false),
    marker(3, 1, false, true),
    marker(4, 1, false, false)
  ]
  expect(drops(objects)).toEqual([
    [DropLift.Pass, undefined],
    [DropLift.Built, undefined]
  ])
})

test('one player: MEDIX\'s shape — the player\'s squad stands and only the flagged computer pigs drop', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md § What the shipped maps hold — on MEDIX the
  // player's markers carry no bit and two computer markers do (`ai-drop.py`).
  const objects = [
    marker(1, 0, true, false),
    marker(2, 0, true, false),
    marker(3, 1, false, true),
    marker(4, 1, false, false),
    marker(5, 1, false, true)
  ]
  expect(drops(objects)).toEqual([
    [undefined, undefined],
    [DropLift.Built, undefined, DropLift.Built]
  ])
})

test('one player: the player\'s flagged squad drops and the computer\'s unflagged one stands', { tag: '@nodata' }, () => {
  // exe: parachute/notes.md — on a campaign map the bit picks out the player's
  // side and the enemy stands; nothing makes the rest of the battle drop with
  // it (0x4A60C0 reads each computer marker's own bit).
  const objects = [marker(1, 0, true, true), marker(2, 0, true, true), marker(3, 1, false, false)]
  expect(drops(objects)).toEqual([[DropLift.Pass, DropLift.Pass], [undefined]])
})

test('two to four players: the players\' pigs drop from the constructor\'s lift, the computer\'s by their own bit', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md § Who passes the gate — 0x4A649A adds every
  // pig of every PLAYER's team with `push 1` (0x4A6462), which the
  // constructor's arm lifts (0x466FE4); a computer marker goes through 0x4A6110
  // at any number of players and passes its own bit (0x4A60C0). `ai-drop.py`:
  // at two to four players the computer markers without the bit stand.
  const objects = [
    marker(1, 0, true, true),
    marker(2, 0, true, false),
    marker(3, 1, false, true),
    marker(4, 1, false, false)
  ]
  for (const players of [2, 3, 4]) {
    expect(drops(objects, players)).toEqual([
      [DropLift.Built, DropLift.Built],
      [DropLift.Built, undefined]
    ])
  }
})

test('two to four players: a player\'s marker that starts inside drops and is not seated', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md, 0x4A644C — the multi-player call passes the
  // start-inside argument as 0, and 0x4A6462 the drop as 1;
  // objects/getting-inside.md: "two or more players … 0", a multiplayer game
  // seats nobody on the human sides. In one player the same marker seats its
  // pig and keeps it off the canopy (0x4A6768).
  const objects = [marker(1, 0, true, false, true), marker(2, 1, false, false)]
  for (const players of [2, 3, 4]) {
    const [own] = mapSquads(objects, TEAMS, [], undefined, players)
    expect(own.spawns.map((at) => [at.drop, at.startsInside])).toEqual([[DropLift.Built, false]])
  }
  const [own] = mapSquads(objects, TEAMS, [])
  expect(own.spawns.map((at) => [at.drop, at.startsInside])).toEqual([[undefined, true]])
})

test('the drop-in lifts each pig by its own lift and its own roll, and stands the rest', { tag: '@nodata' }, () => {
  // exe: parachute/drop-heights.md — the pass and the arm each call `rand`
  // per pig (0x4a6795, 0x467005), so each pig rolls its own spread.
  const ground = terrain(() => 0)
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['A1', 'A2'] },
      { name: 'B', pigNames: ['B1', 'B2'] }
    ],
    spawns: [
      { x: 1000, z: 1000, drop: DropLift.Pass },
      { x: 1500, z: 1000 },
      { x: 2000, z: 1000, drop: DropLift.Built },
      { x: 2500, z: 1000, drop: DropLift.Built }
    ]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const rolls = [0.25, 0, 0.75]
  const events: BattleEvent[] = []
  const dropIn = createDropIn(pigs, canopyOver(ground, { random: () => rolls.shift() ?? 0 }), (event) => events.push(event))

  const lift = (index: number): number => restingY(ground, pigs[index].position.x, pigs[index].position.z) - pigs[index].position.y
  expect(lift(0)).toBeCloseTo(fromExeY(0xc00) + 0.25 * fromExeY(0x200))
  expect(lift(1)).toBeCloseTo(0)
  expect(lift(2)).toBeCloseTo(fromExeY(0xa00))
  expect(lift(3)).toBeCloseTo(fromExeY(0xa00) + 0.75 * fromExeY(0x200))
  expect(dropIn.state().pigs.map((one) => one.name)).toEqual(['A1', 'B1', 'B2'])
  // Opening a canopy is the canopy and the clip — both lifts pass 0 to
  // `StartParachuting`, so no sound (0x46702C, parachute/notes.md).
  expect(new Set(events.map((event) => event.kind))).toEqual(new Set(['dropOpened', 'clip']))
})

test('a pig whose marker stands on a tower drops from over the marker, and its canopy comes down on the top', { tag: '@nodata' }, () => {
  // senyaak/pigs-of-worldwar#1362: BOOM's side 0 and 1 markers stand on its
  // watchtowers (`LE_ME` at y 2848 over a `BRIDG_C2` deck at 2656, the ground
  // 1088 under it). Lifted from the ground, the pig started inside the tower
  // and lost its canopy on the first frame.
  const flat = terrain(() => 0)
  const TOWER = { x: 3000, z: 0 }
  const TOP = -1600
  const tower = standing(9, TOWER, { across: 512, tall: -TOP })
  // exe: objects/multi-player-fielding.md, 0x4A5F53 — the list keeps the
  // marker's x, y and z, and the pass builds the pig there (0x4A644C);
  // parachute/drop-heights.md, 0x466F87..0x466F99 — into the body's centre.
  // movement/collision-box.md § Where the box stands — a standing pig's centre
  // is 160 over what it stands on, so a marker 160 over the top is a pig
  // standing on it.
  const onTower = { ...marker(1, 0, true, true), ...TOWER, y: -TOP + PIG_HALF[1] }
  const onGround = { ...marker(2, 1, true, true), y: PIG_HALF[1] }
  const squads = mapSquads([onTower, onGround], TEAMS, [], undefined, 2).map((squad) => ({
    ...squad,
    pigNames: squad.pigNames.slice(0, 1),
    spawns: squad.spawns.slice(0, 1)
  }))
  const game = musterGame({ squads, map: 'BOOM', ground: flat, bodyOf: () => NO_BODY }, 2)
  const pigs = game.players.flatMap((player) => player.pigs)
  const events: BattleEvent[] = []
  const dropIn = createDropIn(pigs, canopyOver(flat, { bodies: bodiesOf({ objects: [tower], pigs }) }), (event) =>
    events.push(event)
  )

  // exe: parachute/drop-heights.md, 0x466FF7..0x46701B — the lift is above
  // the y the pig was BUILT at, the marker's, not the ground's under it.
  expect(pigs[0].position.y).toBeCloseTo(TOP - BUILT_DROP_HEIGHT)
  expect(pigs[1].position.y).toBeCloseTo(restingY(flat, onGround.x, onGround.z) - BUILT_DROP_HEIGHT)

  // …so the canopy rides the whole drop down and lands on the deck
  // (parachute/object-landing.md § Landed, 0x4717D0).
  dropIn.update(FRAME_SECONDS, false)
  expect(dropIn.state().pigs.map((one) => one.name)).toEqual(['A1', 'B1'])
  for (let frame = 0; frame < 25 * 60 && dropIn.running(); frame++) dropIn.update(FRAME_SECONDS, false)
  expect(pigs[0].position.y).toBeCloseTo(TOP)
  expect(events.filter((event) => event.kind === 'dropLanded')).toHaveLength(2)
})
