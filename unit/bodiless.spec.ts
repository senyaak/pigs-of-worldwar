// PHASE 002 (domain) — a box one unit across is a body like any other, and the
// flowers, the grass and the animals have none whatever box they carry (#686).
// Pure, no Electron, no installation.
//
// `[exe]` `movement/sweep.md` (0x406BB0): the sweep walks every box, with no
// test of its size. `objects/breakable-box.md` § The switch: the constructor's
// arm 30 sets bit 0 of `[body+0x44]` on the flowers and the grass (0x48D46B),
// and `objects/animals.md` has the animals' constructor do the same
// (0x4387A2..0x4387A5). `movement/pairing.md` § The bits a body carries: a body
// with the bit is out of every sweep, a blast's included (0x406A3F).

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { WALL_CLIMB, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { ObstacleField, isSolid } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { targetsOf } from '../src/lib/game/targets'
import { HEIGHT_SCALE } from '../src/lib/game/terrain'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

const RIFLE = 7

/** One BOX_UNIT, 64 of the world's units: the loader hands the collider the
 * record's counts times 64 (`objects/pog-format.md` § Field 11, 0x4A6226). */
const UNIT = 64

/** A kind-0 record one unit square and `tall` high, standing on flat ground at
 * height 0 — its stored y is its centre's elevation, in the exe's height. */
const upright = (name: string, tall: number, x = 0, z = 0): MapObject => ({
  name,
  id: 1,
  type: 0,
  x,
  y: tall / 2 / HEIGHT_SCALE,
  z,
  yaw: -Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: UNIT, y: tall, z: UNIT },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31).fill(0xff, 12, 13)
})

// exe: objects/breakable-box.md § The switch, arm 30: kinds 104..109 (0x48D457)
const GREENERY = ['FLOWERS', 'FLOWERS2', 'FLOWERS3', 'GRASS', 'GRASS1', 'GRASS2']
// exe: objects/animals.md § Where an animal comes from (0x4385F0)
const ANIMALS = ['FISH', 'BYRD2', 'BEE', 'BUTTFLY']

test('R1: a one-unit box is a body; the flowers, the grass and the animals have none', { tag: '@nodata' }, () => {
  // The six kinds the shipped maps stand on one unit square with a body
  // (measured, docs/facts/map-records.md), each at its own records' height.
  // exe: movement/sweep.md, 0x406BB0 — every kind-0 record's box is walked.
  for (const [name, units] of [['LAMP', 5], ['CHIM', 2], ['PIST', 7], ['WIND2V', 5], ['S1W01PPP', 8], ['BRW01PPP', 8]] as const) {
    expect(isSolid(upright(name, units * UNIT)), name).toBe(true)
  }
  // exe: 0x48D46B and 0x4387A2 set bit 0 of [body+0x44] by the KIND, so no
  // size of box gives one of these a body.
  for (const name of [...GREENERY, ...ANIMALS]) {
    expect(isSolid(upright(name, 2 * UNIT)), name).toBe(false)
    expect(isSolid({ ...upright(name, 2 * UNIT), box: { x: 512, y: 512, z: 512 } }), `${name}, large`).toBe(false)
  }
})

/** A grunt walking +z from the origin for `frames` steps, every step kept. */
function walk(object: MapObject, frames: number): LocomotionState[] {
  const query = terrain(() => 0)
  const field = new ObstacleField([object])
  const state = createLocomotion(query, 0, 0, 0)
  const steps: LocomotionState[] = []
  for (let i = 0; i < frames; i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, field)
    steps.push({ ...state })
  }
  return steps
}

test('R2: a pig walking into a lamp post is stopped and sidesteps round it', { tag: '@nodata' }, () => {
  const away = 600
  const steps = walk(upright('LAMP', 5 * UNIT, 0, away), 120)
  // exe: movement/step.md, 0x478E8E — an object: step up, then sidestep. The
  // post is taller than the step up, so while the pig is straight in front of
  // it, it stays clear of the near face by its own half-width, 80
  // (movement/collision-box.md § A pig's box, 0x466F19), and scrapes sideways.
  // How it clears the post's corner is the walking body's own shape (#575).
  const ahead = steps.filter((one) => Math.abs(one.x) < 80)
  expect(ahead.length).toBeGreaterThan(0)
  for (const one of ahead) expect(one.z).toBeLessThanOrEqual(away - UNIT / 2 - 80)
  const last = steps[steps.length - 1]
  expect(Math.abs(last.x), 'it went round').toBeGreaterThanOrEqual(80)
  expect(last.z, 'and on').toBeGreaterThan(away)
})

test('R2: a one-unit box no taller than the step up is stepped onto', { tag: '@nodata' }, () => {
  const steps = walk(upright('CHIM', WALL_CLIMB, 0, 600), 120)
  // exe: movement/step.md, 0x478E8E — the step up comes first, and it moves the
  // pig forward and up: it never leaves its line. Game space is Y-down.
  expect(Math.min(...steps.map((one) => one.y))).toBeCloseTo(-WALL_CLIMB, 3)
  expect(steps.every((one) => Math.abs(one.x) < 1e-6)).toBe(true)
  expect(steps[steps.length - 1].z).toBeGreaterThan(600)
})

test('R2: a pig walks through the grass as through open ground', { tag: '@nodata' }, () => {
  const open = walk(upright('GRASS', 2 * UNIT, 8192, 8192), 120)
  // exe: objects/breakable-box.md § What the player sees — the flowers and the
  // grass are never bumped into (bit 0, 0x48D46B, 0x406A3F).
  for (const name of GREENERY) {
    const steps = walk(upright(name, 2 * UNIT, 0, 600), 120)
    expect(steps.map((one) => [one.x, one.y, one.z]), name).toEqual(open.map((one) => [one.x, one.y, one.z]))
  }
})

test('R1: a blast hurts a lamp post and leaves the grass beside it whole', { tag: '@nodata' }, () => {
  const targets = targetsOf([upright('LAMP', 2 * UNIT), { ...upright('GRASS', 2 * UNIT), id: 2 }, { ...upright('FLOWERS', 2 * UNIT), id: 3 }])
  const before = targets.map((one) => one.health)
  burst(
    { ...targets[0] },
    { damage: 99 * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => [], targets, present: () => true, training: false },
    () => {}
  )
  // exe: movement/pairing.md § The bits a body carries — a blast's sweep takes
  // no body with bit 0 as a candidate (0x406A3F), so the 99 points that nearly
  // fell the post do nothing to pieces of 50.
  expect(targets.map((one) => one.id)).toEqual([1, 2, 3])
  expect(targets[0].health).toBeLessThan(before[0])
  expect(targets.slice(1).map((one) => one.health)).toEqual(before.slice(1))
})

test('R1: a round stops at a lamp post and flies through the grass', { tag: '@nodata' }, () => {
  const shoot = (name: string): BattleEvent[] => {
    const object = upright(name, 2 * UNIT, 0, 512)
    const events: BattleEvent[] = []
    const shooter = { id: 99, holding: RIFLE, carrying: [], position: { x: 0, y: 0, z: 0 }, body: NO_BODY, heading: 0, gone: false } as unknown as Pig
    const bullets = createBullets(
      {
        pigs: () => [],
        targets: targetsOf([object]),
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([object]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => ({ x: 0, y: -object.y * HEIGHT_SCALE, z: 0 }) },
        random: () => 0.5
      },
      (event) => events.push(event)
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
    return events.filter((one) => one.kind === 'damaged')
  }
  // exe: objects/breakable-box.md § Which of them the player meets — a sweep
  // never meets a body with bit 0 (0x406A3F), and meets every other.
  expect(shoot('LAMP')).toHaveLength(1)
  for (const name of GREENERY) expect(shoot(name), name).toEqual([])
})
