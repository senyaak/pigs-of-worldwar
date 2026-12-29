// PHASE 002 (domain) — THE CRATES THAT WAIT FOR A HANDOVER (#1666, #1667): not
// there at the start, down by parachute on the turn whose handover their number
// is, the computer's skip crate the same way. Pure: a headless engine on flat
// ground, no install.
//
// `[exe]` `objects/pickup-turn.md` and `turns/crate-turn-camera.md` in the disasm
// repo; docs/facts/counted-crates.md. Which maps carry them is
// `objects/pickup-turn.py`'s to say; EYRIE's own are e2e/002/counted-crates.spec.ts.

import { expect, test } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { BrainPort } from '../src/lib/game/brainPort'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { FIELD_CAP, Game } from '../src/lib/game/game'
import type { Pig, PigSpawn } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { DECOY_REACH, nearestDisguise } from '../src/lib/game/hide'
import { MISSED_TURN_FLOOR_SECONDS, MISSED_TURN_SECONDS } from '../src/lib/game/missedTurn'
import { passOrder } from '../src/lib/game/orders'
import { snapObjects } from '../src/lib/game/snapObjects'
import { ONE_POINT, SUDDEN_DEATH_OFF } from '../src/lib/game/suddenDeath'
import type { SuddenDeath } from '../src/lib/game/suddenDeath'
import { snapTarget } from '../src/lib/game/targeting'
import { terrain, terrainBlocks } from './fixture'

/** The lift of the hold and of the way down: 0xA00 (0x46450D, 0x466010). */
const LIFT = 0xa00
/** An exe frame, seconds (0x48F02B). */
const FRAME = 1 / 25

/** A pickup record of `name` at (x, z) on flat ground, its count in field 12: a
 * bazooka in a CRATE1, twenty points in a CRATE2, nothing in a drum. */
const pickup = (id: number, name: string, x: number, z: number, count: number): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[1] = 24
  fields[2] = z
  fields[3] = id
  fields[8] = 6
  fields[9] = 6
  fields[10] = 6
  fields[12] = count
  if (name === 'CRATE1' || name === 'CRATE2') {
    fields[7] = 67
    fields[14] = 19
    fields[15] = name === 'CRATE2' ? -256 : 0x300
    fields[16] = 20
  }
  return objectFromFields(name, fields)
}

/** A brain that only ever passes. */
const passing = (game: Game): BrainPort => {
  let asked = false
  return {
    ask() {
      asked = true
    },
    answer() {
      if (!asked) return null
      asked = false
      return { order: passOrder(game.currentPig.holding), thought: null, lateDroppable: false, replan: null }
    },
    thinking: () => false,
    drop() {
      asked = false
    },
    reset() {
      asked = false
    },
    close() {}
  }
}

interface Field {
  game: Game
  engine: Engine
  events: BattleEvent[]
  pigs: Pig[]
  /** The turn run out on the spot and handed over. */
  handOver(): void
  /** …what came down waited out, up to the card. */
  settle(): void
  /** …both, until the battle has had this many handovers. */
  reach(handovers: number): void
  /** The crates sent down since the last call. */
  sent(): number[]
}

const battle = (
  objects: MapObject[],
  {
    sides = [1, 1],
    spawns,
    map = 'SPEC',
    computer = false,
    suddenDeath = SUDDEN_DEATH_OFF
  }: { sides?: number[]; spawns?: PigSpawn[]; map?: string; computer?: boolean; suddenDeath?: SuddenDeath } = {}
): Field => {
  let at = 0
  const game = new Game({
    suddenDeath,
    players: sides.map((pigs, side) => ({
      name: `side ${side}`,
      pigNames: Array.from({ length: pigs }, (_, i) => `${side}.${i}`)
    })),
    spawns: spawns ?? sides.flatMap((pigs, side) => Array.from({ length: pigs }, () => ({ x: 8000 - 700 * at++, z: 8000 - 1500 * side })))
  })
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map, parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    seed: 7,
    ...(computer ? { computer: () => true, brain: passing(game) } : {})
  })
  engine.update(STEP_SECONDS)
  let heard = 0
  const one: Field = {
    game,
    engine,
    events,
    pigs: game.players.flatMap((player) => player.pigs),
    handOver() {
      game.cutTurnStart()
      game.hurryTurn(STEP_SECONDS / 2)
      engine.update(STEP_SECONDS)
      engine.battle.cutTurnBeat()
    },
    settle() {
      for (let steps = 0; engine.battle.situation().dropping && steps < 3000; steps++) engine.update(STEP_SECONDS)
      expect(engine.battle.situation().dropping, 'the turn has begun').toBe(false)
    },
    reach(handovers) {
      while (game.handovers < handovers) {
        one.settle()
        one.handOver()
      }
    },
    sent() {
      const fresh = events.slice(heard)
      heard = events.length
      return fresh.flatMap((event) => (event.kind === 'crateSent' ? [event.id] : []))
    }
  }
  return one
}

/** Whether anything of the battle finds this pickup standing on the field. */
const found = ({ engine: { scenery } }: Field, id: number): Record<string, boolean> => ({
  // what a pig walks into and the computer plans for (lib/game/battle/machineFacts.ts)
  taken: scenery.remaining().some((one) => one.id === id),
  // what a blast reaches and a body in the air meets (lib/game/crateWorld.ts)
  swept: scenery.lying().some((one) => one.id === id),
  // what stands in the way
  solid: scenery.obstacles.live().some((one) => one.id === id),
  // …the computer's own walk among it (lib/game/aiGround.ts)
  walked: !scenery.obstacles.changes().gone.includes(id)
})
const NOWHERE = { taken: false, swept: false, solid: false, walked: false }

const cameraOn = ({ engine }: Field): string | number | null => {
  const { visited, aftermath } = engine.snapshot()
  return visited?.pig ?? aftermath?.on ?? null
}

const turnsBegun = ({ events }: Field): number => events.filter((event) => event.kind === 'turnBegan').length

test('R1 a pickup with a number is not there when the battle opens, a drum and a medal too; one with 0 is', { tag: '@nodata' }, () => {
  const held = [pickup(1, 'CRATE1', 0, 0, 2), pickup(2, 'DRUM', 900, 0, 255), pickup(3, 'PROPOINT', 1800, 0, 255), pickup(4, 'CRATE4', 2700, 0, 1)]
  const field = battle([...held, pickup(5, 'CRATE1', 3600, 0, 0), pickup(6, 'DRUM', 4500, 0, 0)])
  for (const { id } of held) {
    // exe: 0x46450D..0x464559 — 0xA00 up, out of the physics, not drawn.
    expect(field.events, `pickup ${id}`).toContainEqual({ kind: 'shown', id, visible: false })
    expect(found(field, id), `pickup ${id}`).toEqual(NOWHERE)
  }
  // UNCHANGED: 0x46449F..0x4644B7 — no number, on the ground from the start.
  expect(field.events.some((event) => event.kind === 'shown' && (event.id === 5 || event.id === 6))).toBe(false)
  expect(found(field, 5)).toMatchObject({ taken: true, swept: true })
  expect(found(field, 6)).toMatchObject({ swept: true, solid: true })
  // …and a pig on its spot takes nothing.
  const [pig] = field.pigs
  pig.position = { x: 0, y: 0, z: 0 }
  expect(field.engine.scenery.collect(pig)).toBeNull()
})

test('R1 the count of live pickups has it from the start', { tag: '@nodata' }, () => {
  // exe: 0x464393 — the constructor counts every pickup it builds, whatever it is.
  const { engine } = battle([pickup(1, 'CRATE1', 0, 0, 9), pickup(2, 'DRUM', 900, 0, 9), pickup(3, 'CRATE2', 1800, 0, 0)])
  expect(engine.scenery.alive()).toBe(3)
})

test('R1 the homing missile\'s snap takes it, 2560 over its spot', { tag: '@nodata' }, () => {
  for (const name of ['CRATE1', 'DRUM']) {
    const { engine } = battle([pickup(1, name, 300, 0, 9)])
    const { scenery } = engine
    const things = snapObjects({ buildings: [], breakables: [], decoys: [], pickups: scenery.listed(), heldAt: scenery.heldAt, height: () => 0 })
    const rests = scenery.restingY(1)
    if (rests === null) throw new Error('no such pickup')
    // exe: 0x497D67..0x497E1C — the pass asks the body's type and no more.
    expect(snapTarget({ x: 0, y: 0, z: 0 }, [], things).target, name).toEqual({ x: 300, y: rests - LIFT, z: 0 })
  }
})

test('R1 HIDE measures it from 2560 up, and a pickup nearer than the nearest prop makes the disguise the crate', { tag: '@nodata' }, () => {
  const pig = { x: 0, y: -160, z: 0 }
  const tree = (x: number): MapObject => {
    const fields = new Int16Array(31)
    fields[0] = x
    return objectFromFields('TREEG', fields)
  }
  const near = (objects: MapObject[], x: number): string =>
    nearestDisguise([...objects, tree(x)], battle(objects).engine.scenery.listed().map(({ at }) => at), pig)
  // exe: 0x47D19E..0x47D231 — on the ground at 500 it is nearer than a tree at 2000…
  expect(near([pickup(1, 'CRATE1', 500, 0, 0)], 2000)).toBe('CRATE4')
  // …and held it is over 2400 away, up counting as along (0x44E850).
  expect(near([pickup(1, 'CRATE1', 500, 0, 9)], 2000)).toBe('TREEG')
  expect(near([pickup(1, 'CRATE1', 500, 0, 9)], 3000)).toBe('CRATE4')
  // exe: 0x47D195..0x47D239 — no prop in reach, the crate.
  expect(nearestDisguise([tree(DECOY_REACH + 1)], [], pig)).toBe('CRATE4')
})

test('R2 it comes down as turn n + 1 starts, from 2560 over its spot, and the turn waits for it', { tag: '@nodata' }, () => {
  const field = battle([pickup(1, 'CRATE1', 1000, -2000, 2)])
  const { engine, game } = field
  const { scenery, airDrops } = engine
  field.reach(1)
  field.settle()
  expect(field.sent(), 'not on the second turn').toEqual([])
  const cards = turnsBegun(field)
  field.handOver()
  // exe: 0x497353..0x497394 — the count reached is the handovers', and the walk is
  // the call's that counted it.
  expect(game.handovers).toBe(2)
  expect(field.sent()).toEqual([1])
  const rests = scenery.restingY(1)
  if (rests === null) throw new Error('no such crate')
  expect(airDrops.live()).toHaveLength(1)
  expect(airDrops.live()[0].drop).toMatchObject({ chute: true })
  expect(airDrops.live()[0].drop.y).toBeCloseTo(rests - LIFT)
  // exe: 0x497382 — the camera is on it…
  expect(cameraOn(field)).toBe('crate:1')
  // exe: 0x491119..0x491198 — …and the card cannot end, nor the clock start, while it falls.
  const clock = game.timeLeft
  let steps = 0
  while (airDrops.falling() > 0 && steps++ < 1000) {
    engine.update(STEP_SECONDS)
    expect(turnsBegun(field)).toBe(cards)
  }
  expect(cameraOn(field)).toBe('crate:1')
  expect(engine.snapshot().aftermath?.at).toMatchObject({ x: 1000, z: -2000 })
  // …then five still frames (0x491175, 0x415420), and the acting pig has the camera.
  const from = steps
  while (turnsBegun(field) === cards && steps++ < 1000) engine.update(STEP_SECONDS)
  expect((steps - from) * STEP_SECONDS).toBeGreaterThanOrEqual(5 * FRAME - 1e-9)
  expect((steps - from) * STEP_SECONDS).toBeLessThan(7 * FRAME)
  expect(cameraOn(field)).toBeNull()
  expect(game.timeLeft).toBe(clock)
  // …down on its own spot, a crate like any other.
  expect(found(field, 1)).toMatchObject({ taken: true, swept: true })
  expect(scenery.at(1)).toMatchObject({ x: 1000, z: -2000, y: rests })
})

test('R2 a wiped-out side\'s place costs a handover too, and a number jumped over still comes', { tag: '@nodata' }, () => {
  const field = battle([pickup(1, 'CRATE1', 1000, 0, 1)], { sides: [1, 1, 1] })
  const [, second] = field.pigs
  die(second)
  second.gone = true
  field.handOver()
  // exe: 0x4965DD..0x496628 — NextPlayer counts every side it steps onto, one with
  // nobody left among them.
  expect(field.game.currentPlayer).toBe(field.game.players[2])
  expect(field.game.handovers).toBe(2)
  // exe: 0x497369 — "not under", so 1 is reached at 2.
  expect(field.sent()).toEqual([1])
})

test('R2 a round that opens on a wiped-out side\'s place still brings its strip and SUDDEN DEATH, on the turn after it', { tag: '@nodata' }, () => {
  const field = battle([], { sides: [1, 1, 1], suddenDeath: 10 })
  const { events, game } = field
  const [first, second, third] = field.pigs
  const strips: number[] = []
  /** On to this many handovers, noting each that brought the strip. */
  const play = (handovers: number): void => {
    while (game.handovers < handovers) {
      const before = events.length
      field.reach(game.handovers + 1)
      if (events.slice(before).some((event) => event.kind === 'strengthStrip')) strips.push(game.handovers)
    }
  }
  play(4)
  die(first)
  first.gone = true
  play(28)
  // exe: 0x4965F9..0x496613 — the round is asked after inside the loop, for every
  // side stepped onto: 6 is the empty place, and the turn that follows it is 7.
  expect(strips).toEqual([3, 7, 10, 13, 16, 19, 22, 25, 28])
  expect(second.health).toBeGreaterThan(ONE_POINT)
  expect(third.health).toBeGreaterThan(ONE_POINT)
  // exe: 0x497329..0x497344 — round 10 opens on 30, the empty place again.
  play(31)
  expect(strips.at(-1)).toBe(31)
  expect([second.health, third.health]).toEqual([ONE_POINT, ONE_POINT])
})

test('R3 all of one step come at once in the file\'s order, and the camera is on the last', { tag: '@nodata' }, () => {
  const field = battle([
    pickup(3, 'CRATE2', 0, 0, 1),
    pickup(1, 'DRUM', 1000, 0, 1),
    pickup(2, 'CRATE1', 2000, 0, 1),
    pickup(4, 'CRATE1', 3000, 0, 2)
  ])
  field.handOver()
  // exe: 0x497353..0x497394 — the whole pickup list, each its own plane (0x46606B)
  // and each handed to the camera in turn.
  expect(field.sent()).toEqual([3, 1, 2])
  expect(field.engine.airDrops.falling()).toBe(3)
  expect(cameraOn(field)).toBe('crate:2')
  // exe: 0x4912B1 — on a crate the camera does not go to anybody else.
  for (let steps = 0; steps < 1.5 / STEP_SECONDS; steps++) field.engine.update(STEP_SECONDS)
  expect(cameraOn(field)).toBe('crate:2')
  field.settle()
  // A drum stands in the way once it is down.
  expect(found(field, 1)).toMatchObject({ swept: true, solid: true, walked: true })
})

/** EMPLACE's handover 30, sooner: one crate and four pigs off the field at the same
 * number, on a side with four standing. */
const emplace = (): Field => {
  const standing: PigSpawn[] = Array.from({ length: 4 }, (_, i) => ({ x: 1024 * i, z: 1024 }))
  const late: PigSpawn[] = Array.from({ length: 4 }, (_, i) => ({ x: 1024 * i, z: 5120, offField: { arrives: 2 } }))
  return battle([pickup(22, 'CRATE1', -4000, 0, 2)], { sides: [1, 8], spawns: [{ x: -8000, z: -8000 }, ...standing, ...late] })
}

test('R3 with four standing three of the four pigs come, the camera on the last of them and not on the crate', { tag: '@nodata' }, () => {
  const field = emplace()
  const { engine, game } = field
  const [, , , , , ...late] = field.pigs
  field.reach(2)
  expect(field.sent()).toEqual([22])
  // exe: 0x4973DF..0x4973E7 — seven on the field, asked before each pig.
  expect(FIELD_CAP).toBe(7)
  expect(late.map((pig) => game.waiting(pig))).toEqual([false, false, false, true])
  // exe: 0x4973FE, 0x49740C — each let in is handed to the camera, after the crates.
  expect(cameraOn(field)).toBe(late[2].id)
  // exe: 0x4912C0, 0x496CF0 — every 125 hundredths it goes to the next pig under a
  // canopy, round the list.
  const on: (string | number | null)[] = []
  for (let steps = 0; steps < 4 / STEP_SECONDS && engine.dropIn.running(); steps++) {
    engine.update(STEP_SECONDS)
    if (on[on.length - 1] !== cameraOn(field)) on.push(cameraOn(field))
  }
  expect(on.slice(0, 3)).toEqual([late[2].id, late[0].id, late[1].id])
  field.settle()
  // The one refused keeps its number, and comes at the first handover with room.
  const [, fallen] = field.pigs
  die(fallen)
  fallen.gone = true
  field.handOver()
  expect(game.waiting(late[3])).toBe(false)
  expect(cameraOn(field)).toBe(late[3].id)
})

test('R3 with one of the four gone all four pigs come, the camera on the fourth', { tag: '@nodata' }, () => {
  const field = emplace()
  const [, fallen, , , , ...late] = field.pigs
  die(fallen)
  fallen.gone = true
  field.reach(2)
  expect(late.some((pig) => field.game.waiting(pig))).toBe(false)
  expect(cameraOn(field)).toBe(late[3].id)
})

test('R4 255 is a count like any other', { tag: '@nodata' }, () => {
  const { engine } = battle([pickup(1, 'DRUM', 0, 0, 255)])
  // exe: 0x497360 — a signed compare with no word for "never".
  expect(engine.scenery.handedOver(254)).toEqual([])
  expect(engine.scenery.handedOver(255)).toEqual([1])
  expect(engine.airDrops.falling()).toBe(1)
})

test('R5 a handover that ends the battle brings nothing', { tag: '@nodata' }, () => {
  const field = battle([pickup(1, 'CRATE1', 0, 0, 1)])
  const [, theirs] = field.pigs
  die(theirs)
  field.handOver()
  // exe: 0x496EA9..0x496EB1 — the walk's own first test.
  expect(field.events.some((event) => event.kind === 'missionOver')).toBe(true)
  for (let steps = 0; steps < 200; steps++) field.engine.update(STEP_SECONDS)
  expect(field.sent()).toEqual([])
})

test('R5a on a lost turn the camera follows the crate and the card waits for nothing; the next turn waits instead', { tag: '@nodata' }, () => {
  const field = battle([pickup(1, 'CRATE1', 0, 0, 1)])
  const { engine, game } = field
  engine.freeze.afflict(field.pigs[1])
  field.handOver()
  expect(engine.battle.situation()).toMatchObject({ missing: true, dropping: false })
  expect(field.sent()).toEqual([1])
  expect(cameraOn(field)).toBe('crate:1')
  // exe: 0x491079 — a key takes it off after two seconds, the crate still in the air.
  let steps = 0
  while (game.handovers === 1 && steps++ < MISSED_TURN_SECONDS / STEP_SECONDS) {
    engine.battle.cutMissedTurn()
    engine.update(STEP_SECONDS)
  }
  expect(steps * STEP_SECONDS).toBeLessThan(MISSED_TURN_FLOOR_SECONDS + FRAME)
  expect(engine.airDrops.falling()).toBe(1)
  // exe: 0x491119 — [game+0x535] outlives the card: the next turn's start waits.
  const cards = turnsBegun(field)
  expect(engine.battle.situation()).toMatchObject({ missing: false, dropping: true })
  while (engine.airDrops.falling() > 0) {
    expect(turnsBegun(field)).toBe(cards)
    engine.update(STEP_SECONDS)
  }
  field.settle()
  expect(turnsBegun(field)).toBe(cards + 1)
})

test('R5a one frozen pig on a side that has another misses its turn, and the crate comes all the same', { tag: '@nodata' }, () => {
  const field = battle([pickup(1, 'CRATE1', 0, 0, 1)], { sides: [1, 2] })
  const { engine, game } = field
  // exe: 0x499370, 0x4992D0 — a side's first turn falls on its second pig.
  const frozen = field.pigs[2]
  engine.freeze.afflict(frozen)
  field.handOver()
  expect(game.currentPig).toBe(frozen)
  expect(engine.battle.situation()).toMatchObject({ missing: true, dropping: false })
  // exe: 0x48F91F, 0x496E00 — a missed turn runs the same walk as any other.
  expect(field.sent()).toEqual([1])
  expect(cameraOn(field)).toBe('crate:1')
})

test('R5a left alone the card goes at its own limit, a pig from off the field down through it with its canopy uncut', { tag: '@nodata' }, () => {
  const field = battle([], { sides: [1, 2], spawns: [{ x: 0, z: 0 }, { x: 4096, z: 0 }, { x: 0, z: 4096, offField: { arrives: 1 } }] })
  const { engine, game } = field
  const [, frozen, late] = field.pigs
  engine.freeze.afflict(frozen)
  field.handOver()
  expect(engine.battle.situation().missing).toBe(true)
  // exe: 0x4973FE — the last pig in has the camera on this turn too.
  expect(cameraOn(field)).toBe(late.id)
  let steps = 0
  while (game.handovers === 1 && steps++ < 1000) {
    // exe: 0x491126 — the cut is mode 4's, and this is mode 3.
    engine.battle.cutCanopies()
    engine.update(STEP_SECONDS)
    if (steps * STEP_SECONDS < 3) expect(engine.dropIn.underCanopy(late)).toBe(true)
    // exe: 0x4912C0 — …and so is the hop.
    if (game.handovers === 1) expect(cameraOn(field)).toBe(late.id)
  }
  // exe: 0x491093 — 498 hundredths.
  expect(steps * STEP_SECONDS).toBeCloseTo(MISSED_TURN_SECONDS, 1)
  field.settle()
  expect(late.position.y).toBeCloseTo(field.pigs[0].position.y)
})

test('UNCHANGED on the training ground the numbers mean nothing', { tag: '@nodata' }, () => {
  // exe: 0x4A5BA9 — CAMP's crates are handed no count.
  const field = battle([pickup(1, 'CRATE1', 0, 0, 1)], { map: 'CAMP' })
  expect(field.engine.scenery.alive()).toBe(1)
  expect(field.engine.scenery.heldAt(1)).toBeNull()
})

test('R6 the computer\'s skip crate comes by parachute over its pig, after the map\'s, with the camera on it', { tag: '@nodata' }, () => {
  // Each side has one pig, so side 0's fifth turn starts at handover 8.
  const field = battle([pickup(1, 'CRATE1', -5000, -5000, 8)], { computer: true })
  const { engine, game, events } = field
  const [pig] = field.pigs
  for (let steps = 0; game.handovers < 8 && steps < 60_000; steps++) engine.update(STEP_SECONDS)
  expect(game.handovers).toBe(8)
  expect(game.currentPig).toBe(pig)
  const made = events.find((event) => event.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('the ladder made nothing')
  // exe: 0x496FC8 — its count is the handovers as they stand, so 0x497353 lets it go
  // in the same call, the last of the list.
  expect(events).toContainEqual({ kind: 'shown', id: made.id, visible: false })
  expect(field.sent()).toEqual([1, made.id])
  expect(cameraOn(field)).toBe(`crate:${made.id}`)
  // exe: 0x497084, 0x46450D — 0xA00 over the pig's body centre, 160 over its soles.
  const descent = engine.airDrops.live().find(({ id }) => id === made.id)
  expect(descent?.drop.y).toBeCloseTo(pig.position.y - 160 - LIFT)
  expect({ x: made.at.x, z: made.at.z }).toEqual({ x: pig.position.x, z: pig.position.z })
  // exe: 0x466690 — it comes down on the pig, which has it at the touch, ahead of the card.
  const cards = turnsBegun(field)
  while (engine.airDrops.live().some(({ id }) => id === made.id)) engine.update(STEP_SECONDS)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'collected', skill: 29, pig: pig.id }))
  expect(turnsBegun(field)).toBe(cards)
})

test('R6 with nobody under it the skip crate comes to rest on the ground', { tag: '@nodata' }, () => {
  const { engine } = battle([])
  const { scenery } = engine
  scenery.handDown(29, 1, { x: 0, y: 0, z: 0 }, 3)
  const [id] = scenery.handedOver(3)
  while (engine.airDrops.falling() > 0) engine.update(STEP_SECONDS)
  // exe: objects/pickup-height.md — a CRATE1's half-height, 96, over the ground.
  expect(scenery.at(id)).toMatchObject({ x: 0, y: -96, z: 0 })
  expect(scenery.remaining().map((one) => one.id)).toEqual([id])
})
