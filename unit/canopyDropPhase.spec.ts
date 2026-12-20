// The level's drop with something in its way — senyaak/pigs-of-worldwar#659,
// on a headless engine over flat fixture ground: the bodies the engine lists
// under a canopy, the crate it hands over, and the turn waiting for a pig that
// was thrown off another.
//
// `[exe]` `parachute/object-landing.md` § Landed on a pig and § A pickup;
// `parachute/notes.md` § The player can cut the canopy: modes 1 and 4 wait for
// a still world (0x490C50, 0x491198) before the first card goes up.

import { test, expect } from '@playwright/test'

import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig, PigSpawn } from '../src/lib/game/game'
import { DropLift } from '../src/lib/game/parachute'
import type { MapObject } from '../src/lib/formats/pog'
import { standing } from './canopyFixture'
import { terrain, terrainBlocks } from './fixture'

interface Rig {
  engine: Engine
  pigs: Pig[]
  heard: BattleEvent[]
}

/** Side A's one pig, first, against side B's one, over `objects`. */
const rig = (spawns: [PigSpawn, PigSpawn], objects: MapObject[] = []): Rig => {
  const game = new Game({ players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }], spawns })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const none = (): Record<string, never> => ({})
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, none),
      terrainArt: [],
      objects,
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: true
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(flat, none)
  })
  return { engine, pigs: game.players.flatMap((player) => player.pigs), heard }
}

const stepUntil = ({ engine }: Rig, done: () => boolean, limit = 60 * 60): void => {
  for (let step = 0; step < limit && !done(); step++) engine.update(STEP_SECONDS)
  expect(done()).toBe(true)
}

const began = ({ heard }: Rig): boolean => heard.some((event) => event.kind === 'turnBegan')

test('R3 the acting pig, dropped onto another, is thrown off it, and the first turn waits until it is down', { tag: '@nodata' }, () => {
  const one = rig([
    { x: 0, z: 0, drop: DropLift.Pass },
    { x: 0, z: 0 }
  ])
  const { engine, heard } = one
  const [pig, under] = one.pigs
  const health = { pig: pig.health, under: under.health }
  stepUntil(one, () => !engine.dropIn.running())
  // exe: 0x4776AC — a point off the pig under.
  expect(under.health).toBe(health.under - 1)
  // Up off its head and off to a side, and the drop still has the battle:
  // 0x490C50's wait.
  expect(engine.battle.aloft(pig)).toBe(true)
  expect(engine.battle.situation().dropping).toBe(true)
  expect(began(one)).toBe(false)
  const at = { ...pig.position }
  for (let step = 0; step < 12; step++) engine.update(STEP_SECONDS)
  expect(Math.hypot(pig.position.x - at.x, pig.position.z - at.z)).toBeGreaterThan(50)
  stepUntil(one, () => began(one))
  expect(engine.battle.aloft(pig)).toBe(false)
  // exe: 0x467C56..0x467C6B — the pig under was not the acting one: the turn
  // that starts is the same pig's. And the fall is far under the gate that
  // charges one (movement/falling.md).
  expect(heard).toContainEqual(expect.objectContaining({ kind: 'turnBegan', pig: pig.id }))
  expect(pig.health).toBe(health.pig)
  expect(pig.position.y).toBeCloseTo(0)
})

test('R3 so it does for a pig that is not the acting one', { tag: '@nodata' }, () => {
  const one = rig([
    { x: 0, z: 0 },
    { x: 0, z: 0, drop: DropLift.Built }
  ])
  const { engine } = one
  const [under, pig] = one.pigs
  stepUntil(one, () => !engine.dropIn.running())
  expect(engine.battle.aloft(pig)).toBe(true)
  expect(under.health).toBeLessThan(pig.health)
  stepUntil(one, () => began(one))
  expect(engine.tumbles.aloft(pig)).toBe(false)
  expect(Math.hypot(pig.position.x, pig.position.z)).toBeGreaterThan(160)
})

test('R4 the crate in its way is in its kit as it comes down, and it comes down on the ground', { tag: '@nodata' }, () => {
  // CRATE1 (type 67), holding three of crate weapon 1 (lib/game/skills.ts).
  const crate = standing(7, { x: 0, z: 0 }, { across: 192, tall: 192 }, { name: 'CRATE1', type: 67, contents: { weapon: 1, amount: 3 } })
  const one = rig(
    [
      { x: 0, z: 0, drop: DropLift.Pass },
      { x: 4096, z: 0 }
    ],
    [crate]
  )
  const { engine, heard } = one
  const [pig] = one.pigs
  stepUntil(one, () => !engine.dropIn.running())
  // exe: parachute/object-landing.md § A pickup, 0x4775EF..0x477606 → 0x4776B4.
  expect(heard).toContainEqual(expect.objectContaining({ kind: 'collected', pig: pig.id }))
  expect(heard).toContainEqual({ kind: 'taken', id: crate.id })
  expect(pig.position.y).toBeCloseTo(0)
  // In the air, not once it stood there: the crate is gone before the canopy.
  const order = heard.map((event) => event.kind)
  expect(order.indexOf('collected')).toBeLessThan(order.indexOf('dropCut'))
})
