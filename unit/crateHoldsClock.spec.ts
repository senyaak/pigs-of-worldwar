// PHASE 002 (domain) — a map script's crate or medal holds the turn clock
// until that crate lands.
//
// `turns/clock-hold.md` § `[game+0x4D8]` and `script/move-to-objective.md` in
// the disasm repo: after a crate or a medal, both move-to-objective arms of
// 0x4A7730 raise the game's clock hold and the pickup's own flag `[+0x90]`
// beside it (0x4A7A5F/0x4A7A66, 0x4A7CB1/0x4A7CB8). The pickup's two contact
// slots lower both: its landing on the ground (0x466413..0x466421) and any
// body touching it, before anything else is asked (0x46650E..0x46651C,
// `objects/vehicle-touch.md` § The head, for any toucher). The pickup
// constructor writes the flag 0 (0x464233), so no other crate carries it.
//
// Driven through the real scenery, the battle's real listeners and the real
// turn clock, on built markers in the shape the shipped ones have
// (unit/moveObjective.spec.ts); the engine hands a landing to the scenery
// (`crateLanded`, lib/game/engine.ts), which is `touched` here.

import { expect, test } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { BattleCore } from '../src/lib/game/battle/core'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { clockHeld, runClock } from '../src/lib/game/battle/turnEnd'
import { NO_BODY } from '../src/lib/game/body'
import { ClockHold } from '../src/lib/game/clockHold'
import { ARRIVAL_COUNT } from '../src/lib/game/crateCountdown'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { terrain, terrainBlocks } from './fixture'
import { quietCamera } from './quietPress'

/** A spawn marker of the player's side carrying one command (the layout
 * 0x4A7130 builds from; unit/moveObjective.spec.ts). */
const marker = (id: number, opcode: number, value: number, amount: number, point: { x: number; z: number }): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = id
  fields[14] = opcode
  fields[15] = value << 8
  fields[16] = amount
  fields[25] = point.x
  fields[27] = point.z
  fields[28] = 17
  return objectFromFields('GR_ME', fields)
}

/** BAY's GR_ME: opcode 7, value 14, amount 5, tile (48, 46)
 * (`script/move-objectives.py`). */
const BAY = marker(1, 7, 14, 5, { x: 8481, z: 7424 })
/** FOOT's GR_ME: opcode 8, a medal, tile (15, 50). */
const FOOT = marker(1, 8, 1, 0, { x: -8458, z: 9420 })
/** An ordinary crate an object's FINISH makes: a dummy (record 2) whose
 * command is opcode 1, `Object::RunScript`'s maker, which passes no clock. */
const DUMMY = ((): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = 2
  fields[14] = 1
  fields[15] = 14 << 8
  fields[16] = 5
  return objectFromFields('DUMMY', fields)
})()

interface Bench {
  core: BattleCore
  game: Game
  pig: Pig
  scenery: Scenery
  heard: BattleEvent[]
  /** One step of the turn clock, under the hold. */
  tick: () => void
}

/** The acting pig of a one-pig side on flat ground at 0, its turn begun, with
 * the map's records `objects` and the battle listening. */
const bench = (objects: MapObject[]): Bench => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting'] }],
    spawns: [{ x: 0, z: 0, y: 0, heading: 0, body: NO_BODY }]
  })
  game.cutTurnStart()
  const pig = game.currentPig
  const query = terrain(() => 0)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const scenery = createScenery(
    objects,
    false,
    false,
    () => game.currentPig,
    () => {},
    () => 0,
    () => 0,
    bus.emit,
    () => false
  )
  const state = createState(game, query, () => false)
  const core = {
    game,
    query,
    bus,
    emit: bus.emit,
    state,
    scenery,
    everyone: () => [pig],
    walkHome: { struck: () => {}, hurt: () => {} },
    training: false,
    ...quietCamera()
  } as unknown as BattleCore
  listen(core)
  return { core, game, pig, scenery, heard, tick: () => void runClock(core, STEP_SECONDS, clockHeld(core)) }
}

/** Walk the pig onto BAY's or FOOT's tile from the next one, the scenery
 * seeing each step (the world step's re-file, 0x4A8A4E..0x4A8AD8). */
const arrive = ({ pig, scenery }: Bench, record: MapObject): void => {
  const tx = ((record.fields[25] + 0x4000) >> 9) * 512 - 0x4000
  const tz = ((record.fields[27] + 0x4000) >> 9) * 512 - 0x4000
  pig.position = { x: tx + 100, y: 0, z: tz - 400 }
  scenery.moved(pig, record.id)
  pig.position = { x: tx + 100, y: 0, z: tz + 100 }
  scenery.moved(pig, record.id)
}

const madeId = (heard: BattleEvent[]): number => {
  const made = heard.filter((event) => event.kind === 'crateMade')
  if (made.length !== 1) throw new Error(`${made.length} crates made`)
  return made[0].kind === 'crateMade' ? made[0].id : -1
}

test('R1 WHEN a map script\'s crate command runs THEN the turn clock stops, and it runs again when that crate lands', { tag: '@nodata' }, () => {
  const one = bench([BAY])
  for (let k = 0; k < 10; k++) one.tick()
  const before = one.game.timeLeft
  arrive(one, BAY)
  const crate = madeId(one.heard)
  // exe: script/move-to-objective.md, 0x4A7CB1 (with the pickup's flag,
  // 0x4A7CB8) — after opcode 7's crate the arm raises the clock hold.
  expect(one.heard).toContainEqual({ kind: 'crateHeldClock', id: crate })
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  for (let k = 0; k < 50; k++) one.tick()
  // exe: turns/clock-hold.md, 0x48FECD — the flag up, the clock holds.
  expect(one.game.timeLeft).toBe(before)
  // exe: objects/airship-crate-fall.md, 0x466413..0x466421 — the landing slot
  // finds `[+0x90]` up and lets the hold go…
  one.scenery.touched(crate)
  expect(one.heard).toContainEqual({ kind: 'crateFreedClock', id: crate })
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  // …and the clock runs again.
  for (let k = 0; k < 10; k++) one.tick()
  expect(one.game.timeLeft).toBeCloseTo(before - 10 * STEP_SECONDS, 9)
})

test('R1 WHEN a map script\'s medal command runs THEN the clock stops until a pig touches the medal', { tag: '@nodata' }, () => {
  const one = bench([FOOT])
  arrive(one, FOOT)
  const medal = madeId(one.heard)
  // exe: 0x4A7A5F (with 0x4A7A66) — opcode 8's medal raises it the same way.
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  const before = one.game.timeLeft
  for (let k = 0; k < 20; k++) one.tick()
  expect(one.game.timeLeft).toBe(before)
  // Its fifty frames over, it is there to be touched (unit/arrivalDrop.spec.ts).
  one.scenery.countDown(ARRIVAL_COUNT)
  // exe: objects/vehicle-touch.md, 0x46650E..0x46651C — the contact slot's
  // head lets the hold go for any toucher: the pig walking into it.
  one.scenery.collect(one.pig)
  expect(one.heard).toContainEqual({ kind: 'crateFreedClock', id: medal })
  expect(one.heard.some((event) => event.kind === 'promotionPoint')).toBe(true)
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  one.tick()
  expect(one.game.timeLeft).toBeLessThan(before)
})

test('R1 a full pig touching the crate lets the clock go though it cannot take it', { tag: '@nodata' }, () => {
  const one = bench([BAY])
  arrive(one, BAY)
  const crate = madeId(one.heard)
  one.scenery.countDown(ARRIVAL_COUNT)
  // Fifteen skills: the contact slot leaves it where it is (`objects/vehicle-touch.md` § On the
  // ground, 0x466851)…
  const inside = one.scenery.remaining().find((pickup) => pickup.id === crate)?.skill
  const others = Array.from({ length: 16 }, (_, k) => 1 + k).filter((skill) => skill !== inside).slice(0, 15)
  one.pig.carrying.splice(0, one.pig.carrying.length, ...others.map((skill) => ({ skill, amount: 1 })))
  one.scenery.collect(one.pig)
  expect(one.scenery.remaining().map((pickup) => pickup.id)).toContain(crate)
  // …but the head came first: exe: 0x46650E..0x46651C.
  expect(one.heard).toContainEqual({ kind: 'crateFreedClock', id: crate })
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
})

test('R1 the crate lets go of the hold once, and whoever raised it', { tag: '@nodata' }, () => {
  const one = bench([BAY])
  arrive(one, BAY)
  const crate = madeId(one.heard)
  // A blow on the acting pig raises it again meanwhile (`Game::EndTurn`,
  // 0x4944B0): the landing still writes 0 (0x466421 asks only the crate's flag).
  one.core.emit({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.pig.id, amount: 1, blow: true })
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  one.scenery.touched(crate)
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  // exe: 0x466421 lowers `[+0x90]` with it, so a second contact writes nothing:
  // a hold raised after it stands.
  one.core.state.clockHold = ClockHold.Up
  one.scenery.touched(crate)
  expect(one.heard.filter((event) => event.kind === 'crateFreedClock')).toHaveLength(1)
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
})

test('R1 a crate an object\'s finish makes holds nothing: only the arrival arms raise the flag', { tag: '@nodata' }, () => {
  const one = bench([DUMMY])
  one.scenery.advance(DUMMY.id, 0)
  const crate = madeId(one.heard)
  // exe: objects/airship-crate-fall.md, 0x464233 — the constructor writes
  // `[+0x90]` 0, and `Object::RunScript`'s makers do not raise it: the clock
  // runs, and the crate's landing lets go of nothing a press raised.
  expect(one.heard.some((event) => event.kind === 'crateHeldClock')).toBe(false)
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  one.core.state.clockHold = ClockHold.Up
  one.scenery.touched(crate)
  expect(one.heard.some((event) => event.kind === 'crateFreedClock')).toBe(false)
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
})

test('R1 the engine hands a crate\'s landing to its slot: the hold is let go when it is down', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting'] }],
    spawns: [{ x: 0, z: 0, heading: 0 }]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [BAY], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const one = { pig: game.currentPig, scenery: engine.scenery } as unknown as Bench
  arrive(one, BAY)
  const crate = madeId(heard)
  expect(heard).toContainEqual({ kind: 'crateHeldClock', id: crate })
  // exe: objects/airship-crate-fall.md, 0x46640E..0x466421 — the landing slot
  // runs on the crate's first contact with the ground, and finds `[+0x90]` up.
  bus.emit({ kind: 'crateLanded', id: crate })
  expect(heard).toContainEqual({ kind: 'crateFreedClock', id: crate })
})
