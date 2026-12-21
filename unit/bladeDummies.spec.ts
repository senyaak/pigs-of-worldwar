// PHASE 002 (domain) — a blade against the training ground's dummies (#753).
// Pure, no Electron, no installation.
//
// `[exe]` `damage/dummy.md` § What reaches it, and `weapons/melee.md` § The
// training dummy gets the same test: after the pigs, the melee strike makes a
// second pass over the breakable list (0x4762E0). It returns at once unless the
// training flag `[0x5207A8]` is set (0x4762E0..0x4762E7), which only the battle
// on map id 10, CAMP, sets (0x41A63D). It answers only the kinds 0x43, 0x44,
// 0x45 and 0x4B — TARGET, TARGET2, TARGET3 and DUMMY (0x4762FB..0x476313) —
// walks the WHOLE list, and hands each one in reach `TakeDamage(0x500, 0)`:
// ten points whatever the blade (0x47671A..0x476723). The breakable's
// TakeDamage floats the number of a hit of a point or more over every kind
// 0x43..0x4B (0x48D9B6, 0x48D9C2..0x48D9D4).

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { burst } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { createStrikes } from '../src/lib/game/strikes'
import type { StrikeReport } from '../src/lib/game/strikes'
import { DUMMY_HEALTH, targetsOf } from '../src/lib/game/targets'
import type { Target } from '../src/lib/game/targets'
import { fromExeY } from '../src/lib/game/terrain'
import { isTrainingGround } from '../src/lib/game/tutorial'
import { terrain } from './fixture'
import { standInBox } from './standInBox'

const TROTTER = 1
const KNIFE = 2
const BAYONET = 3
const SWORD = 4
const CATTLE_PROD = 5
const RIFLE = 7

/** A map record of this model, standing at `at` (game space, y 0 on flat
 * ground), with field 12 left to the table and no fixed bit. */
const record = (name: string, id: number, at: { x: number; z: number }): MapObject =>
  ({
    name,
    id,
    type: 0,
    flags: 0,
    x: at.x,
    y: 0,
    z: at.z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    box: { x: 64, y: 64, z: 64 },
    fields: Array(16).fill(0xff)
  }) as unknown as MapObject

/** Where the blade is sampled: a tile's fifth ahead of a swinger at the origin
 * facing +z, on the dummies' own spot — so whatever the pass answers, the
 * box and the 67.5° cone catch. */
const AHEAD = { x: 0, y: 0, z: 200 }

/** One whole swing of `skill` from the origin, facing +z, into `targets`. */
function swing(
  skill: number,
  targets: Target[],
  training: boolean
): { events: BattleEvent[]; report: StrikeReport | null } {
  const events: BattleEvent[] = []
  const swinger = {
    id: 1,
    name: 'GRUNT',
    holding: skill,
    carrying: [{ skill, amount: 99 }],
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    gone: false
  } as unknown as Pig
  const strikes = createStrikes(
    {
      pigs: () => [swinger],
      targets,
      present: () => true,
      training,
      pose: { boneToWorld: (): Point => ({ ...AHEAD }) },
      clips: Array.from({ length: 128 }, () => ({ frameCount: 25 }))
    },
    (event) => events.push(event)
  )
  expect(strikes.begin(swinger)).toBe(true)
  for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(1 / 60, swinger)
  return { events, report: strikes.lastStrike() }
}

const damaged = (events: BattleEvent[]): Extract<BattleEvent, { kind: 'damaged' }>[] =>
  events.filter((one): one is Extract<BattleEvent, { kind: 'damaged' }> => one.kind === 'damaged')

const broke = (events: BattleEvent[]): Target['id'][] =>
  events.flatMap((one) => (one.kind === 'broke' ? [one.target] : []))

test('R1: on the training ground every blade counts ten against a dummy, floats 10 and breaks it', { tag: '@nodata' }, () => {
  for (const skill of [TROTTER, KNIFE, BAYONET, SWORD, CATTLE_PROD]) {
    const targets = targetsOf([record('DUMMY', 7, AHEAD)])
    const { events } = swing(skill, targets, true)
    // exe: damage/dummy.md § What reaches it — the pass hands TakeDamage
    // 0x500, ten points, and never reads the weapon's own damage (15 trotters,
    // 25 sword) (0x47671A..0x476723).
    expect(damaged(events).map((one) => one.amount), `skill ${skill}`).toEqual([10])
    // exe: damage/dummy.md § TakeDamage — a hit of a point or more floats its
    // number over a kind 0x43..0x4B (0x48D9B6, 0x48D9C2..0x48D9D4);
    // `structure` is what the engine floats a scenery number by.
    expect(damaged(events)[0].structure, `skill ${skill}: the number floats`).toBe(true)
    // exe: damage/dummy.md § The class — one point, 0x80 at 0x4D6E44; any
    // positive amount breaks it (0x48DB20).
    expect(broke(events), `skill ${skill}`).toEqual([7])
    expect(targets, `skill ${skill}: gone from the list`).toEqual([])
  }
})

test('R1: the blade strikes only TARGET, TARGET2, TARGET3 and DUMMY; every other breakable it passes through', { tag: '@nodata' }, () => {
  const names = ['DUMMY', 'TARGET', 'TARGET2', 'TARGET3', 'TARGET4', 'TARGET5', 'T_SUP', 'TREEB', 'STW01PPP', 'BUSH1', 'GATE']
  const targets = targetsOf(names.map((name, index) => record(name, index + 1, AHEAD)))
  expect(targets, 'every name is a breakable').toHaveLength(names.length)
  const health = new Map(targets.map((one) => [one.id, one.health]))
  const { events } = swing(SWORD, targets, true)
  // exe: damage/dummy.md § What reaches it — each piece of kind 0x43, 0x44,
  // 0x45 or 0x4B (0x4762FB..0x476313): TARGET, TARGET2, TARGET3, DUMMY.
  expect(broke(events).sort((a, b) => a - b)).toEqual([1, 2, 3, 4])
  expect(damaged(events)).toHaveLength(4)
  // …and the rest — a fourth and fifth target, a stand, a fir, a wall, a bush,
  // a gate — keep every point they had.
  for (const one of targets) {
    expect(one.health, `${names[one.id - 1]} is untouched`).toBe(health.get(one.id))
  }
})

test('R2: one swing breaks every dummy in front and in reach', { tag: '@nodata' }, () => {
  const targets = targetsOf([
    record('DUMMY', 1, { x: -60, z: 200 }),
    record('DUMMY', 2, { x: 0, z: 200 }),
    record('DUMMY', 3, { x: 60, z: 240 })
  ])
  const { events } = swing(BAYONET, targets, true)
  // exe: damage/dummy.md § What reaches it — the pass walks the WHOLE list
  // from [0x537DF0] on +0x7C (0x4762ED, 0x476746..0x47674B) and hits every
  // dummy in the box and cone, one swing for all of them.
  expect(broke(events).sort((a, b) => a - b)).toEqual([1, 2, 3])
  expect(damaged(events).map((one) => one.amount)).toEqual([10, 10, 10])
  expect(targets).toEqual([])
})

test('R3: off the training ground a blade does not touch a dummy', { tag: '@nodata' }, () => {
  // exe: script/notes.md — the training flag [0x5207A8] is set only when the
  // map id is 10, CAMP (0x41A63D); ARTGUN, the one other map with dummies
  // (damage/dummy.md § The class: CAMP 11, ARTGUN 4), is not it.
  expect(isTrainingGround('CAMP')).toBe(true)
  expect(isTrainingGround('ARTGUN')).toBe(false)
  const targets = targetsOf([record('DUMMY', 7, AHEAD)])
  const { events, report } = swing(SWORD, targets, false)
  // exe: damage/dummy.md § What reaches it — the pass returns at once unless
  // the flag is 1 (0x4762E0..0x4762E7): no number, no sound, no break.
  expect(events.filter((one) => one.kind === 'damaged' || one.kind === 'struck' || one.kind === 'broke')).toEqual([])
  expect(targets.map((one) => one.health)).toEqual([DUMMY_HEALTH])
  if (report === null) throw new Error('the swing resolved no strike at all')
  expect(report.dummies, 'the pass did not run').toEqual([])
})

/** Where a dummy stands on flat ground for a round fired level from a muzzle
 * at this height (the same height bootsProp's rifleman fires at). */
const MUZZLE = -fromExeY(64)

/** A one-point dummy at `at`, by hand: no box, so a round meets it by the
 * point test every boxless target has (lib/game/bullets.ts). */
const handDummy = (at: Point, box: boolean): Target => ({
  id: 7,
  ...at,
  health: DUMMY_HEALTH,
  fixed: false,
  atRest: true,
  healBack: null,
  structure: false,
  metal: false,
  bog: false,
  bodiless: false,
  bladed: true,
  box: box ? standInBox(at) : null
})

for (const training of [true, false]) {
  const where = training ? 'on the training ground' : 'off it'

  test(`UNCHANGED: a rifle round breaks a dummy ${where}`, { tag: '@nodata' }, () => {
    const events: BattleEvent[] = []
    const targets = [handDummy({ x: 0, y: MUZZLE, z: 512 }, false)]
    const shooter = { id: 99, holding: RIFLE, carrying: [], position: { x: 0, y: 0, z: 0 }, body: NO_BODY, heading: 0, gone: false } as unknown as Pig
    const bullets = createBullets(
      {
        pigs: () => [],
        targets,
        present: () => true,
        training,
        query: terrain(() => 0),
        obstacles: new ObstacleField([]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => ({ x: 0, y: MUZZLE, z: 0 }) },
        random: () => 0.5,
        knock: { moving: () => ({ vx: 0, vy: 0, vz: 0 }), fling: () => {} }
      },
      (event) => events.push(event)
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
    // exe: damage/dummy.md § What reaches it — a gun's round hands its row
    // whole to the dummy's TakeDamage (0x43831E..0x43832D), with no training
    // test on the way; one point, so it breaks.
    expect(broke(events)).toEqual([7])
  })

  test(`UNCHANGED: a blast breaks a dummy ${where}`, { tag: '@nodata' }, () => {
    const events: BattleEvent[] = []
    const at = { x: 0, y: MUZZLE, z: 0 }
    const targets = [handDummy(at, true)]
    burst(
      at,
      { damage: 50 * DAMAGE_UNIT, reach: blastReach(1024) },
      { pigs: () => [], targets, present: () => true, training },
      (event) => events.push(event)
    )
    // exe: damage/dummy.md § What reaches it — the breakable's OnHit hands a
    // blast's falloff to TakeDamage (0x48EB00..0x48EB36), with no training
    // test on the way.
    expect(broke(events)).toEqual([7])
  })
}
