// A pig under a canopy that comes down on an OBJECT stands on it, lifted
// clear, and never takes the water's landing — senyaak/pigs-of-worldwar#660.
//
// The read is `parachute/object-landing.md` § Landed (0x4717D0 on an object
// sends the body to the lift 0x4798B0 at 0x4718B1, not to the ground's
// height) and `movement/collision-box.md` § Where the box stands (the lift,
// 0x4798B0: 32 at a time, up to 128, until the body touches nothing).
//
// End to end through the level's drop-in (lib/game/dropIn.ts) on a real
// obstacle field, and the lift on its own (lib/game/liftClear.ts).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { Touchdown, descendPig } from '../src/lib/game/canopyLanding'
import { createDropIn } from '../src/lib/game/dropIn'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { LIFT_MOST, LIFT_STEP, liftClear } from '../src/lib/game/liftClear'
import { restingY } from '../src/lib/game/locomotion'
import { PIG_HALF } from '../src/lib/game/pigBox'
import { DropLift, hangAt } from '../src/lib/game/parachute'
import type { DropState } from '../src/lib/game/parachute'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import { bodiesOf, canopyOver, standing } from './canopyFixture'
import { terrain } from './fixture'

/** Type 4 with the water bit: a lake tile, where `IsInWater` agrees. */
const LAKE = TILE_WATER | 4

/** Where the pig drops, and the block it comes down on. */
const AT = { x: 1000, z: 1000 }

/** A plain box record 512 across and 352 tall, so its top is 352 up. */
const block = (): MapObject => standing(1, AT, { across: 512, tall: 352 })

/** The block's top, game space, Y-down. */
const TOP = -352

/** A pig that drops in at `AT`. */
const onePig = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['A1'] }],
    spawns: [{ ...AT, drop: DropLift.Pass }]
  })
  return game.players[0].pigs[0]
}

/** One pig dropping in from the loader's pass at `AT`, over `ground`, with
 * `objects` on the map; run until it is down. */
function dropOnto(ground: TerrainQuery, objects: MapObject[]): { y: number; events: BattleEvent[] } {
  const pigs = [onePig()]
  const events: BattleEvent[] = []
  const world = canopyOver(ground, { bodies: bodiesOf({ objects }) })
  const dropIn = createDropIn(pigs, world, (event) => events.push(event))
  for (let frame = 0; frame < 25 * 60 && dropIn.running(); frame++) dropIn.update(FRAME_SECONDS, false)
  expect(dropIn.running()).toBe(false)
  return { y: pigs[0].position.y, events }
}

const landedOn = (events: BattleEvent[]): BattleEvent | undefined =>
  events.find((event) => event.kind === 'dropLanded')

test('R1 a canopy over a block lands on the block\'s top, not the ground under it', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  // exe: parachute/object-landing.md § Landed, 0x471840 → 0x4718B1 — on an
  // object the y is not put on the ground; the lift 0x4798B0 leaves a body
  // that touches nothing where it is.
  const { y, events } = dropOnto(flat, [block()])
  expect(y).toBeCloseTo(TOP)
  expect(y).toBeLessThan(restingY(flat, AT.x, AT.z))
  expect(landedOn(events)).toMatchObject({ kind: 'dropLanded', wet: false })
})

test('#798 on a hillside a canopy lands once a corner of the box is down, on the ground under its centre', { tag: '@nodata' }, () => {
  const hill = terrain((x) => x / 2)
  const ground = restingY(hill, AT.x, AT.z)
  const pig = onePig()
  // exe: movement/pig-ground-step.md, 0x40E80C — the corners 80 up the hill are 40 up it,
  // so the feet 41 over the ground are clear and 39 over it are not.
  const from = (over: number) => {
    pig.position = { ...AT, y: ground - over }
    return descendPig(hangAt(ground - over), canopyOver(hill), pig, 0)
  }
  expect(from(41.5)).toBeNull()
  // exe: 0x47188F, 0x4718AA — put at `GetGroundY`.
  expect(from(39)).toEqual({ touchdown: Touchdown.Ground })
  expect(pig.position.y).toBeCloseTo(ground, 9)
})

test('R1 the lift: 32 at a time, up to 128, until the body touches nothing', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md § Where the box stands, 0x479A57 and
  // 0x479A8E..0x479AA3 — the steps are 32 and the last 128.
  expect(LIFT_STEP).toBe(32)
  expect(LIFT_MOST).toBe(128)

  /** Something whose top is `over` above feet landed at 0: the body touches
   * it until the feet are up at its top. */
  const inside = (over: number) => (footY: number): boolean => footY > -over
  // exe: 0x4798B0 → 0x479927 — touching nothing where it landed, it stays.
  expect(liftClear(inside(0), 0)).toBe(0)
  // exe: 0x479A57..0x479AA5 — the first clear height of a step, two, three
  // or four: 80 over the feet takes three steps of 32.
  expect(liftClear(inside(80), 0)).toBe(-96)
  expect(liftClear(inside(LIFT_STEP), 0)).toBe(-LIFT_STEP)
  // exe: 0x479A8E..0x479AA3 — none clear, it stays at the most, 128 up.
  expect(liftClear(inside(200), 0)).toBe(-LIFT_MOST)
})

test('R1 landed on an object, the canopy\'s landing ends in the lift', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  // A top 300 up under the pig, and beside it a post 80 higher that its body
  // is 5 into as it lands.
  const objects = [
    standing(1, AT, { across: 512, tall: 300 }),
    standing(2, { x: AT.x + PIG_HALF[0] - 5 + 20, z: AT.z }, { across: 40, tall: 380 })
  ]
  const bodies = bodiesOf({ objects })
  const pig = onePig()
  // The frame it lands in: 1 over the top, and coming down.
  pig.position = { ...AT, y: -301 }
  const drop: DropState = { ...hangAt(-301), vy: 100 }
  const end = descendPig(drop, canopyOver(flat, { bodies }), pig, FRAME_SECONDS)
  // exe: parachute/object-landing.md § Landed, 0x4718B1 — the lift, three
  // steps of 32 to clear the 80.
  expect(end).toEqual({ touchdown: Touchdown.Object })
  expect(drop.y).toBe(-300 - 96)
})

test('R2 a block standing in water: the canopy lands on it dry, not through the water\'s landing', { tag: '@nodata' }, () => {
  const lake = terrain(
    () => 0,
    () => ({ type: LAKE })
  )
  expect(lake.isWater(AT.x, AT.z)).toBe(true)
  // exe: parachute/object-landing.md § Landed — `Pig::OnHit`'s canopy arm
  // calls 0x4717D0 on an object; the water's 0x471BE0 is the landscape
  // callback's pick alone (0x477186, parachute/notes.md § Landing).
  const { y, events } = dropOnto(lake, [block()])
  expect(y).toBeCloseTo(TOP)
  expect(landedOn(events)).toMatchObject({ kind: 'dropLanded', wet: false })
})

test('UNCHANGED open ground and open water: the landscape\'s own landings', { tag: '@nodata' }, () => {
  // exe: parachute/notes.md § Landing, 0x477186 — on the landscape the
  // callback picks 0x471BE0 in water, 0x4717D0 on dry ground.
  const flat = terrain(() => 0)
  const dry = dropOnto(flat, [])
  expect(dry.y).toBeCloseTo(restingY(flat, AT.x, AT.z))
  expect(landedOn(dry.events)).toMatchObject({ kind: 'dropLanded', wet: false })

  const lake = terrain(
    () => 0,
    () => ({ type: LAKE })
  )
  const wet = dropOnto(lake, [])
  expect(wet.y).toBeCloseTo(restingY(lake, AT.x, AT.z))
  expect(landedOn(wet.events)).toMatchObject({ kind: 'dropLanded', wet: true })
})
