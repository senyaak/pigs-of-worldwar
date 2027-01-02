// A canopy's dry landing raises the ring of dust at the pig's feet, one and no
// more, whoever hangs under it and whatever it comes down on; the water's raises
// none — senyaak/pigs-of-worldwar#1311.
//
// `[exe]` `parachute/object-landing.md` § Landed: 0x4717D0 raises effect 0x1E at
// the body's point less its foot offset (0x4719B9), asking neither the speed nor
// the surface, and both the landscape's contact (0x477241) and an object's
// (0x47761E) end in it. The water's routine 0x471BE0 makes no ring. A generated
// level's first step is unit/generatedLanding.spec.ts's.
//
// Headless engines on flat ground at 0, the rings read off the effect field.

import { test, expect } from '@playwright/test'

import { LANDING_DUST_EFFECT } from '../src/lib/game/effects'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig, PigSpawn } from '../src/lib/game/game'
import { DropLift } from '../src/lib/game/parachute'
import type { Point } from '../src/lib/game/pose'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import { standing } from './canopyFixture'
import { terrain, terrainBlocks } from './fixture'

const AT = { x: 1000, z: 1000 }
/** Type 4 with the water bit: a lake tile, where `IsInWater` agrees. */
const LAKE = TILE_WATER | 4

/** The point alone, a flat ground's −0 as 0. */
const plain = ({ x, y, z }: Point): Point => ({ x, y: y + 0, z })

interface Rig {
  engine: Engine
  pig: Pig
  heard: BattleEvent[]
  /** Where the pig's feet were as it came down. */
  feet: Point[]
}

interface Scene {
  first?: PigSpawn
  /** The other side's pig, standing well off unless the scene puts it here. */
  other?: PigSpawn
  objects?: MapObject[]
  /** Every tile's. */
  type?: number
}

const rig = ({ first = { ...AT, drop: DropLift.Pass }, other = { x: 9000, z: 9000 }, objects = [], type = 0 }: Scene): Rig => {
  const game = new Game({ players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }], spawns: [first, other] })
  const [pig] = game.players[0].pigs
  const bus = createBus()
  const heard: BattleEvent[] = []
  const feet: Point[] = []
  bus.on((event) => {
    heard.push(event)
    if (event.kind === 'dropLanded' && event.pig === pig.id) feet.push(plain(pig.position))
  })
  const flat = (): number => 0
  const tile = (): { type: number } => ({ type })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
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
    query: terrain(flat, tile)
  })
  return { engine, pig, heard, feet }
}

const stepUntil = ({ engine }: Rig, done: () => boolean): void => {
  for (let step = 0; step < 60 * 60 && !done(); step++) engine.update(STEP_SECONDS)
  expect(done()).toBe(true)
}

/** Where the field's rings of dust are. */
const rings = ({ engine }: Rig): Point[] =>
  engine.effects
    .all()
    .filter(({ row }) => row?.id === LANDING_DUST_EFFECT.id)
    .map(({ at }) => plain(at))

/** On to the step the canopy comes down in: no ring before it, the one at the
 * feet with it, and no second behind it. */
const raisesOne = (one: Rig): Point => {
  stepUntil(one, () => one.feet.length > 0 || rings(one).length > 0)
  expect(one.feet).toHaveLength(1)
  // exe: 0x4719B9 — effect 0x1E, one, at the feet.
  expect(rings(one)).toEqual(one.feet)
  for (let step = 0; step < 4; step++) {
    one.engine.update(STEP_SECONDS)
    // exe: 0x4770D0..0x477246 — the callback's arms are one or the other, so
    // `Pig::Land`'s ring (0x470AE9) does not follow the canopy's.
    expect(rings(one)).toEqual(one.feet)
  }
  return one.feet[0]
}

test('R1 WHEN the opening drop lands on dry ground THEN one ring rises at its feet', { tag: '@nodata' }, () => {
  // exe: 0x477241 → 0x4717D0.
  expect(raisesOne(rig({}))).toEqual({ ...AT, y: 0 })
})

test('R1 WHEN it lands on an object THEN the ring is on the object, over water too', { tag: '@nodata' }, () => {
  // exe: 0x47761E → 0x4717D0, the lift 0x4718B1 ahead of the ring: where it stands now.
  const objects = [standing(1, AT, { across: 512, tall: 352 })]
  expect(raisesOne(rig({ objects }))).toEqual({ ...AT, y: -352 })
  // exe: 0x471BE0 is the landscape callback's pick alone (0x477203).
  expect(raisesOne(rig({ objects, type: LAKE }))).toEqual({ ...AT, y: -352 })
})

test('R1 WHEN it lands on a mine tile THEN the ring rises as on any ground', { tag: '@nodata' }, () => {
  // exe: 0x4771A0..0x4771A8 — the arm asks the tile for water and nothing else.
  const one = rig({ type: TILE_MINE })
  stepUntil(one, () => one.feet.length > 0)
  expect(rings(one)).toEqual([{ ...AT, y: 0 }])
})

test('R1 WHEN it lands on a pig THEN the ring is where it landed, before it is thrown off', { tag: '@nodata' }, () => {
  const one = rig({ other: AT })
  // exe: 0x47761E ahead of 0x477695 and 0x47769C.
  expect(raisesOne(one).y).toBeLessThan(0)
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'flung', pig: one.pig.id }))
  expect(one.pig.position.y).toBeLessThan(one.feet[0].y)
})

test("R1 WHEN a let-go jetpack's pilot comes down THEN one ring rises at its feet", { tag: '@nodata' }, () => {
  const one = rig({ first: AT })
  one.engine.update(STEP_SECONDS)
  expect(one.engine.jetpack.begin(one.pig, 512)).toBe(true)
  // At the top of the climb the pack is far enough off to leave it alone.
  stepUntil(one, () => one.pig.position.y < -1500)
  expect(one.engine.jetpack.bail()).toBe(true)
  // exe: weapons/jetpack-let-go.md § Landing — the same arm.
  expect(raisesOne(one).y).toBe(0)
})

test('R1 WHEN a pig that waited off the field arrives THEN one ring rises at its feet', { tag: '@nodata' }, () => {
  const one = rig({ first: AT })
  // exe: 0x46789E — 2560 up, under the same canopy (parachute/drop-heights.md).
  one.engine.dropIn.arrive(one.pig, 2560)
  expect(raisesOne(one)).toEqual({ ...AT, y: 0 })
})

test('UNCHANGED a landing in water raises no ring', { tag: '@nodata' }, () => {
  const one = rig({ type: LAKE })
  stepUntil(one, () => one.feet.length > 0)
  // exe: 0x471BE0..0x471D09 makes no 0x1E.
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', wet: true }))
  expect(rings(one)).toEqual([])
})

test("UNCHANGED a canopy lost on a side raises that routine's own one ring", { tag: '@nodata' }, () => {
  // A wall as tall as the drop, its side 5 into the pig's.
  const wall = standing(1, { x: AT.x + 80 - 5 + 256, z: AT.z }, { across: 512, tall: 9000 })
  const one = rig({ objects: [wall] })
  // The canopy's loss, not any ring: the thrown pig's hard landing raises one of its own.
  const lost = (): boolean =>
    one.heard.some((event) => event.kind === 'landed' && event.pig === one.pig.id && event.dropped)
  stepUntil(one, lost)
  // exe: 0x471B35, in 0x471A10.
  expect(rings(one)).toHaveLength(1)
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'landed', pig: one.pig.id, dropped: true }))
  expect(one.feet).toEqual([])
})
