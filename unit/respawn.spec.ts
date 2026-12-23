// PHASE 002 (domain) — A DEATH MATCH: a dead pig comes back at the next
// player's turn, and the target score ends the battle at a handover (#542).
// A whole headless engine on flat ground; no installation.
//
// `damage/respawn.md` (the respawn 0x467220, its picker 0x4995F0, the drop-in
// 0x467820), `turns/notes.md` § The game ends at the handover (0x4966A0),
// `debrief/death-match-page.md` § The score it shows (0x499240) and
// `damage/remains.md` (the death dispatcher 0x4680E0) in the disasm repo.
// lib/game/respawn.ts, lib/game/deathMatch.ts.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { recordFor } from '../src/lib/game/classRecords'
import { EndCode } from '../src/lib/game/endOfGame'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { kill, maxHealthFor } from '../src/lib/game/health'
import { outfit } from '../src/lib/game/kits'
import { ANIM, restingY } from '../src/lib/game/locomotion'
import { ARRIVAL_HEIGHT } from '../src/lib/game/parachute'
import { RESPAWN_RISE } from '../src/lib/game/respawn'
import { Side } from '../src/lib/game/sidestep'
import { headingOfYaw } from '../src/lib/game/targeting'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0
/** The ground's height everywhere. */
const GROUND = 0

/** A player's spawn marker of side `side` (field 28 bit 0, field 13's side
 * mask) at x, z with `yaw`: what `Map::Load` keeps as a respawn point
 * (0x4A5F4F..0x4A604D). */
const marker = (id: number, side: number, x: number, z: number, yaw: number): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[2] = z
  fields[5] = yaw
  fields[28] = 1
  return {
    name: 'GR_ME',
    id,
    type: GRUNT,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 1,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

/** Side 1's one respawn point, far from every pig. */
const POINT = { x: 6144, z: -6144, yaw: 0x123 }

interface Rig {
  game: Game
  engine: Engine
  bus: BattleBus
  events: BattleEvent[]
  ours: Pig[]
  theirs: Pig[]
}

/** Two players, two pigs a side, our turn, the card cut. `scoreGame` null is
 * the survival game. */
function rig(scoreGame: ScoreGame | null): Rig {
  const spot = (x: number, z: number) => ({ x, z, pigClass: GRUNT })
  const game = new Game(
    {
      players: [
        { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
        { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
      ],
      spawns: [spot(0, 0), spot(1024, 0), spot(4096, 4096), spot(-4096, 4096)]
    },
    2,
    false,
    scoreGame
  )
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => GROUND
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [marker(1, 0, -6144, -6144, 0), marker(2, 1, POINT.x, POINT.z, POINT.yaw)],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)
  return { game, engine, bus, events, ours: game.players[0].pigs, theirs: game.players[1].pigs }
}

/** Kill `pig` on our turn, marked at once as the turn-end pass marks it, and
 * step until its death has played out. */
function killed(on: Rig, pig: Pig): void {
  kill(pig, on.bus.emit)
  on.engine.corpses.mark(pig)
  for (let step = 0; step < 20 / STEP_SECONDS; step++) {
    if (on.events.some((event) => event.kind === 'remains' && event.pig === pig.id)) return
    on.engine.update(STEP_SECONDS)
  }
  throw new Error(`pig ${pig.id}'s death never played out`)
}

const missionOver = (on: Rig): BattleEvent | undefined => on.events.find((event) => event.kind === 'missionOver')

/** Run the turn out and step through the beat at its end until the handover
 * (or the end of the battle) has come. */
function handOver(on: Rig): void {
  const from = on.game.handovers
  on.game.cutTurnStart()
  on.game.hurryTurn(STEP_SECONDS / 2)
  for (let step = 0; step < 30 / STEP_SECONDS; step++) {
    on.engine.update(STEP_SECONDS)
    on.engine.battle.cutTurnBeat()
    if (on.game.handovers > from || missionOver(on) !== undefined) return
  }
  throw new Error('the turn never handed over')
}

test('R2: a pig killed in a death match is off the field until the next turn, made whole at its side\'s point', { tag: '@nodata' }, () => {
  const on = rig({ target: 5 })
  const [charlie] = on.theirs
  // Winded, smoking aside, holding something, disguised, poisoned and frozen.
  charlie.exertion = 40
  charlie.steps.side = Side.Right
  charlie.steps.refusals = 5
  charlie.carrying = []
  charlie.holding = 7
  charlie.hidden = true
  on.engine.poison.afflict(charlie)
  on.engine.freeze.afflict(charlie)
  killed(on, charlie)

  // exe: 0x4676F7, 0x467702 — state 1 with `[pig+0x3A2]` the handover count
  // and one: off the field, neither dying nor removed.
  expect(on.game.waiting(charlie)).toBe(true)
  expect(charlie.dead).toBe(false)
  expect(charlie.gone).toBe(false)
  // exe: 0x4672D7 — the record's full health; with two players the record is
  // the family's (0x4669DE..0x466A65).
  expect(charlie.record).toBe(recordFor(GRUNT, 2))
  expect(charlie.health).toBe(maxHealthFor(charlie.record))
  // exe: 0x46742B..0x467488 — the record's kit and nothing else; 0x46749B the
  // hand emptied; 0x467358 the exertion zeroed; 0x467595 the disguise;
  // 0x467570 the status byte, poison and freeze.
  expect(charlie.carrying).toEqual(outfit(charlie.record))
  expect(charlie.holding).toBeNull()
  expect(charlie.exertion).toBe(0)
  // exe: 0x4675B5..0x4675C1 — no side, no refusal; the updates count on from 0.
  expect([charlie.steps.side, charlie.steps.refusals]).toEqual([Side.None, 0])
  expect(charlie.hidden).toBe(false)
  expect(on.engine.poison.poisoned(charlie)).toBe(false)
  expect(on.engine.freeze.frozen(charlie)).toBe(false)
  // exe: 0x4675EA — SetAnim(0x1B), standing.
  expect(ANIM.IDLE).toBe(0x1b)
  // exe: 0x46762E — its side's one point; 0x467664..0x46767A at its x and z,
  // 0x40 over the ground; 0x4676D0..0x4676E0 facing the point's yaw & 0xFFF.
  expect([charlie.position.x, charlie.position.z]).toEqual([POINT.x, POINT.z])
  expect(RESPAWN_RISE).toBe(0x40)
  expect(charlie.position.y).toBeCloseTo(GROUND - RESPAWN_RISE)
  expect(charlie.heading).toBeCloseTo(headingOfYaw(POINT.yaw))
  // No body meanwhile: a blast cannot reach it (`Game.onField`).
  expect(on.game.onField().includes(charlie)).toBe(false)

  // exe: the walker 0x4973A2 at the next turn's top lets it in, and the
  // arrival 0x467820 lifts it 0xA00 from where it waited (0x46789E..
  // 0x4678C9): 2624 over the ground in all (`parachute/drop-heights.md`).
  handOver(on)
  expect(on.game.waiting(charlie)).toBe(false)
  expect(restingY(terrain(() => GROUND), POINT.x, POINT.z) - charlie.position.y).toBeCloseTo(
    RESPAWN_RISE + ARRIVAL_HEIGHT
  )
  expect(on.events.some((event) => event.kind === 'arrived' && event.pig === charlie.id)).toBe(true)
})

test('R2: in the survival game the same death is for good', { tag: '@nodata' }, () => {
  const on = rig(null)
  const [charlie] = on.theirs
  killed(on, charlie)
  // exe: 0x468B0A — `[game+0x33D] == 1` alone reaches the respawn.
  expect(charlie.gone).toBe(true)
  expect(on.game.waiting(charlie)).toBe(false)
})

test('R2: a pig waiting to come back can be the turn\'s pig: it comes down first, and the turn is its', { tag: '@nodata' }, () => {
  const on = rig({ target: 5 })
  const [charlie, dog] = on.theirs
  killed(on, charlie)
  killed(on, dog)
  handOver(on)
  // exe: `Team::NextPig` lets a state-1 pig be chosen in the score game
  // (0x4993CB..0x4993ED) and `Pig::CanTakeTurn` passes it (0x46A7CB..
  // 0x46A7DE); the walker runs after the pick (0x48FBB9).
  expect(on.game.currentPlayer).toBe(on.game.players[1])
  expect(on.theirs.includes(on.game.currentPig)).toBe(true)
  expect(on.game.waiting(on.game.currentPig)).toBe(false)
})

test('R3: the death match ends at the handover once a side\'s score reaches the target, and on nothing else', { tag: '@nodata' }, () => {
  // Both their pigs killed on our turn: 2 a kill to us, 1 off them, never
  // below 0 — 4 to 0 (0x467DFF..0x467E5B, 0x499240). Against 5 it goes on,
  // though their side has nobody on the field: the survival half is never
  // asked (0x4966EA..0x49672C).
  const short = rig({ target: 5 })
  for (const pig of short.theirs) killed(short, pig)
  handOver(short)
  expect(missionOver(short)).toBeUndefined()

  // …against 3 it is over at that handover, with the emptied game's code
  // (0x4966A0 answers 1; 0x47E50D..0x47E531 name no leader).
  const reached = rig({ target: 3 })
  for (const pig of reached.theirs) killed(reached, pig)
  expect(missionOver(reached)).toBeUndefined()
  handOver(reached)
  expect(missionOver(reached)).toEqual({ kind: 'missionOver', won: false, end: EndCode.Emptied, turns: 1 })
})

test('R4: a land death in a death match leaves no boots', { tag: '@nodata' }, () => {
  // exe: 0x468525..0x468533 — `[game+0x33D]` set jumps past the boots.
  const match = rig({ target: 5 })
  killed(match, match.theirs[0])
  const remains = (on: Rig) => on.events.find((event) => event.kind === 'remains')
  expect(remains(match)).toMatchObject({ kind: 'remains', boots: null })
  // …which the survival game leaves (0x468634).
  const survival = rig(null)
  killed(survival, survival.theirs[0])
  expect(remains(survival)).toMatchObject({ kind: 'remains', boots: expect.objectContaining({ x: 4096, z: 4096 }) })
})
