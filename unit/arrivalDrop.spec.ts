// PHASE 002 (domain) — A DROP POINT'S CRATE OR MEDAL waits fifty frames, comes
// down under a canopy while the game holds in mode 13, and the pig whistles.
//
// `script/move-to-objective.md` and `weapons/fire/empty-hand-camera.md` (the
// row for 0x464BBD) in the disasm repo: the three makers of the move-to-
// objective arms pass the pickup constructor a count of 0x32 (0x4A7A0D,
// 0x4A7B6D, 0x4A7C55), which holds the pickup back, hidden and 0xA00 up
// (0x4644A9, 0x46450D..0x464559); its own update counts it down a frame at a
// time and on 0 switches it on under a canopy (0x464B85..0x464BA4 → 0x466010).
// Each arm then calls the settle beat 0x495420 (0x4A7A2E, 0x4A7C72): from the
// turn being played, mode 13 with `[game+0x518]` down, whose wait holds on the
// count's `[0x537FC0]` and the descent and hands the same pig back after one
// quiet frame (0x495288 → 0x494570 → 0x494729). And the pig whose turn it is
// whistles, `Pig::React(14)` (0x4A7CCE; `anim/idle.md`, 0x472746).
//
// The count and the hold through the real scenery (the markers are the shape
// unit/moveObjective.spec.ts builds); the beat and the whistle through the real
// engine on flat ground, the pig walked onto BAY's drop point.

import { expect, test } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { ARRIVAL_COUNT, ARRIVAL_COUNT_FRAMES } from '../src/lib/game/crateCountdown'
import { HELD_LIFT } from '../src/lib/game/crateTurn'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { ARRIVAL_WHISTLE } from '../src/lib/game/turnReact'
import { terrain, terrainBlocks } from './fixture'

/** A spawn marker of the player's side carrying one command (the layout
 * 0x4A7130 builds from). */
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

/** A corner of the record's tile and the tile beside it, game space. */
const tileCorner = (record: MapObject): { x: number; z: number } => ({
  x: ((record.fields[25] + 0x4000) >> 9) * 512 - 0x4000,
  z: ((record.fields[27] + 0x4000) >> 9) * 512 - 0x4000
})

interface Sent {
  id: number
  fromY: number
  lift: number
}

/** The scenery alone, its acting pig on flat ground at 0. */
const bench = (record: MapObject): { scenery: Scenery; pig: Pig; heard: BattleEvent[]; sent: Sent[] } => {
  const pig = { id: 7, health: 50, medals: 0, carrying: [], holding: null, body: NO_BODY, position: { x: 0, y: 0, z: 0 } } as unknown as Pig
  const heard: BattleEvent[] = []
  const sent: Sent[] = []
  const scenery = createScenery(
    [record],
    false,
    false,
    () => pig,
    (id, fromY, lift) => sent.push({ id, fromY, lift }),
    () => 0,
    () => 0,
    (event) => heard.push(event),
    () => false
  )
  return { scenery, pig, heard, sent }
}

/** Walk the pig onto the record's tile from the one beside it, the scenery
 * seeing each step (the world step's re-file, 0x4A8A4E..0x4A8AD8). The id made. */
const arrive = (scenery: Scenery, pig: Pig, record: MapObject): number => {
  const corner = tileCorner(record)
  pig.position = { x: corner.x + 100, y: 0, z: corner.z - 400 }
  expect(scenery.moved(pig, record.id)).toBeNull()
  pig.position = { x: corner.x + 100, y: 0, z: corner.z + 100 }
  const id = scenery.moved(pig, record.id)
  if (id === null) throw new Error('the arrival made nothing')
  return id
}

for (const [name, record, kind] of [
  ['crate', BAY, 'crate'],
  ['medal', FOOT, 'point']
] as const) {
  test(`R1 WHEN a drop point's ${name} is made THEN nothing shows for 50 frames, then it comes down`, { tag: '@nodata' }, () => {
    const { scenery, pig, heard, sent } = bench(record)
    const id = arrive(scenery, pig, record)
    // exe: weapons/fire/empty-hand-camera.md, 0x4A7A0D/0x4A7B6D/0x4A7C55 —
    // the arrival's makers pass 0x32 for the count `[pickup+0x8D]`.
    expect(ARRIVAL_COUNT_FRAMES).toBe(50)
    expect(ARRIVAL_COUNT).toBeCloseTo(2, 12)
    // exe: turns/crate-turn-camera.md, 0x4644A9 and 0x46450D..0x464559 — a
    // count not 0 holds it back: not drawn, out of the world, 0xA00 up.
    expect(heard).toContainEqual({ kind: 'shown', id, visible: false })
    expect(scenery.remaining()).toEqual([])
    expect(scenery.collect(pig)).toBeNull()
    expect(heard.some((event) => event.kind === 'collected' || event.kind === 'promotionPoint')).toBe(false)
    const place = scenery.at(id)
    if (place === null) throw new Error('made with no place')
    expect(scenery.heldAt(id)).toEqual({ x: place.x, y: place.y - HELD_LIFT, z: place.z })
    // exe: 0x464B85..0x464B94 — a frame at a time, `[0x537FC0]` up on each.
    scenery.countDown(fromExeFrames(49))
    expect(scenery.counting()).toBe(true)
    expect(sent).toEqual([])
    expect(scenery.remaining()).toEqual([])
    // exe: 0x464B9C..0x464BA4 — on the frame it reaches 0, 0x466010 switches
    // it on and it comes down from where it waited.
    expect(scenery.countDown(fromExeFrames(1))).toEqual([id])
    expect(sent).toEqual([{ id, fromY: place.y, lift: HELD_LIFT }])
    expect(scenery.counting()).toBe(false)
    expect(scenery.heldAt(id)).toBeNull()
    expect(scenery.remaining().map((one) => one.kind)).toEqual([kind])
    // Once is all: the count is spent.
    expect(scenery.countDown(fromExeFrames(60))).toEqual([])
    expect(sent).toHaveLength(1)
  })
}

test('R1 a crate an object\'s finish makes waits for the crate turn, not for a count', { tag: '@nodata' }, () => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = 2
  fields[14] = 1
  fields[15] = 14 << 8
  fields[16] = 5
  const { scenery, sent } = bench(objectFromFields('DUMMY', fields))
  scenery.advance(2, 0)
  // exe: turns/crate-turn-camera.md — `Object::RunScript`'s makers pass 0 for
  // the count and 1 for the "just placed" byte: no count runs.
  expect(scenery.counting()).toBe(false)
  expect(scenery.countDown(fromExeFrames(60))).toEqual([])
  expect(sent).toEqual([])
  expect(scenery.holding()).toBe(true)
})

interface Field {
  engine: Engine
  game: Game
  pig: Pig
  heard: BattleEvent[]
}

/** Every clip twenty frames long: enough for the whistle's passes to be seen
 * (the engine's clip table is the CHARS archive's, absent here). */
const CLIPS = Array.from({ length: 0x60 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 15 * 3) }))

/** BAY's marker on flat ground, one pig of the player's on its turn. */
const field = (): Field => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting'] }],
    spawns: [{ x: 0, z: 0, heading: 0 }]
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [BAY], clips: CLIPS, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  engine.update(STEP_SECONDS)
  return { engine, game, pig: game.currentPig, heard }
}

/** The marker's command is the acting pig's own (0x4A62A7). */
const carry = (one: Field): void => {
  const game = one.game as unknown as { recordOf: (pig: number) => number | null }
  game.recordOf = (pig) => (pig === one.pig.id ? BAY.id : null)
}

/** Put the pig beside the tile, let the watch see it, then onto it: the frame
 * it enters the tile. */
const walkOn = (one: Field): void => {
  const corner = tileCorner(BAY)
  one.pig.position = { x: corner.x + 100, y: 0, z: corner.z - 400 }
  one.engine.update(STEP_SECONDS)
  one.pig.position = { x: corner.x + 100, y: 0, z: corner.z + 100 }
  one.engine.update(STEP_SECONDS)
}

const count = (one: Field, kind: BattleEvent['kind']): number => one.heard.filter((event) => event.kind === kind).length

test('R2 WHEN the 50 frames end THEN the crate comes down under its canopy, and the settle beat holds the turn until the pig under it has it', { tag: '@nodata' }, () => {
  const one = field()
  carry(one)
  const from = one.heard.length
  walkOn(one)
  expect(count(one, 'crateMade')).toBe(1)
  const made = one.heard.slice(from).find((event) => event.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('nothing made')
  const timeLeft = one.game.timeLeft
  // exe: weapons/fire/empty-hand-camera.md, 0x495437..0x495450 — the settle
  // beat puts the turn being played into mode 13, where the pad does nothing
  // (0x49518A): the controls are locked, and a walk key moves nobody.
  expect(one.engine.battle.situation().locked).toBe(true)
  const stood = { ...one.pig.position }
  one.engine.battle.setIntent(1, 0, true)
  // exe: 0x464B85..0x464BA4 — the arrival frame is the first of the 50; no
  // canopy before the 50th.
  for (let k = 1; k < Math.round(49 * 2.4); k++) one.engine.update(STEP_SECONDS)
  expect(count(one, 'crateSent')).toBe(0)
  expect({ x: one.pig.position.x, z: one.pig.position.z }).toEqual({ x: stood.x, z: stood.z })
  for (let k = Math.round(49 * 2.4); k < Math.round(50 * 2.4); k++) one.engine.update(STEP_SECONDS)
  // exe: 0x466010 — switched on: the crate under its canopy (`crateSent`
  // opens it, three/airDrop.ts) from 0xA00 over its spot.
  expect(one.heard.filter((event) => event.kind === 'crateSent')).toEqual([{ kind: 'crateSent', id: made.id }])
  expect(one.engine.airDrops.falling()).toBe(1)
  // exe: 0x495288 — the wait holds while it comes down…
  let steps = 0
  while (one.engine.airDrops.falling() > 0 && steps++ < 2000) {
    one.engine.update(STEP_SECONDS)
    expect(one.engine.battle.situation().locked).toBe(true)
  }
  // exe: 0x466690, movement/pairing.md — it comes down on the pig, which has it at the
  // touch, over its head: never down on the ground.
  expect(count(one, 'collected')).toBe(1)
  expect(count(one, 'crateLanded')).toBe(0)
  // …and the clock with it: `[game+0x4D8]`, raised by the arm, holds mode 13's
  // clock until its first touch lets it go (0x48FEE1, 0x466421).
  expect(one.game.timeLeft).toBe(timeLeft)
  // exe: 0x4952BC — `[game+0x518]` down, one quiet frame once all is still
  // (lib/game/battle/waits.ts); then 0x494570 →
  // 0x494729, normal mode on the same pig, the camera on it.
  const resets = count(one, 'cameraReset')
  for (let k = 0; k < 2000 && one.engine.battle.situation().locked; k++) one.engine.update(STEP_SECONDS)
  expect(one.engine.battle.situation().locked).toBe(false)
  expect(count(one, 'cameraReset')).toBe(resets + 1)
  expect(one.game.currentPig).toBe(one.pig)
})

test('R3 WHEN the drop point\'s crate is made THEN the pig whose turn it is whistles', { tag: '@nodata' }, () => {
  const one = field()
  carry(one)
  const from = one.heard.length
  walkOn(one)
  // exe: script/move-to-objective.md, 0x4A7CBF..0x4A7CCE — `Pig::React(14)`
  // on `[[game+0x4FC]+0x10]`: the sound, P_WHISTL at 90 (anim/idle.md,
  // 0x47277D)…
  expect(one.heard.slice(from).filter((event) => event.kind === 'dropWhistled')).toEqual([
    { kind: 'dropWhistled', pig: one.pig.id }
  ])
  // …and clip 0x50 for three passes (0x472755, 0x47275F).
  expect(ARRIVAL_WHISTLE).toEqual({ clip: 0x50, passes: 3 })
  const worn = one.engine.anim.wornBy(one.pig)
  expect({ index: worn.index, passes: worn.passes }).toEqual({ index: 0x50, passes: 3 })
})
