// PHASE 002 (domain) — the CLUSTER GRENADE scatters five bomblets. Pure.
//
// Read out of the exe 2026-08-28 (weapons/cluster.md in the disasm repo):
// kind 25's destructor (0x43290E) spawns its own full 30-point blast
// (effect 0x46, the grenade's row 0) and FIVE projectiles of id 421,
// kind 33, at full charge — four pitched 0x3E8 with yaws a quarter turn
// apart, one dead vertical — each an ordinary timed grenade of its own row:
// fifteen points over 1024, bursting as effect 0x47 (row 6). The camera
// re-seats on the vertical one, which is why it is pushed FIRST.

import { test, expect } from '@playwright/test'

import { createLobs } from '../src/lib/game/lobs'
import { BOMBLET, lobOf } from '../src/lib/game/grenade'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'

const CLUSTER = 20
/** The pig that throws it, whose press it is. */
const THROWER = 9
/**
 * The frames a canister and a bomblet each spend ARMING: row +0x14 is 3 on
 * both (`weapons/cluster.md`: rows 25 and 33), and 0x435B90's entry turns a
 * press away while a shot is still in that state 0 (0x435BB3..0x435BC0,
 * `weapons/missiles.md` § The HAND-DETONATE). These presses are about what a
 * burst makes, so each comes once the shot it goes to has armed.
 */
const ARMING_FRAMES = 3

function field(): {
  throwIt: () => void
  /** Let every shot in the air through its arming frames. */
  arm: () => void
  lobs: ReturnType<typeof createLobs>
  events: BattleEvent[]
} {
  const events: BattleEvent[] = []
  const thrower = {
    id: THROWER,
    holding: CLUSTER,
    heading: 0,
    position: { x: 0, y: 0, z: 0 }
  } as unknown as Pig
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    (event) => events.push(event)
  )
  return {
    throwIt: () => {
      expect(lobs.throwOne(thrower, 512, 0xfff)).toBe(true)
    },
    arm: () => lobs.update(fromExeFrames(ARMING_FRAMES)),
    lobs,
    events
  }
}

test('the bomblet row is the read: id 421, kind 33, fifteen over 1024', { tag: '@nodata' }, () => {
  const row = lobOf(BOMBLET)!
  expect(row.id).toBe(421)
  expect(row.kind).toBe(33)
  expect(row.speed).toBe(250)
  expect(row.damage).toBe(1920)
  // exe: weapons/cluster.md § The bomblet, row 0x4C2030 + 33·40 — +0x04 the
  // range 1024 (0x4C255C), +0x08 the force 1300 (0x4C2560). The row once
  // carried the force in both.
  expect(row.blast).toBe(1024)
  expect(row.force).toBe(1300)
  expect(row.effect).toBe(0x47)
})

test('a cluster bursts into its own pop and five bomblets, vertical first', { tag: '@nodata' }, () => {
  const { throwIt, arm, lobs, events } = field()
  throwIt()
  arm()
  // The hand-detonator cuts the canister's fuse where it flies.
  lobs.detonateNow(THROWER)
  const pops = events.flatMap((one) => (one.kind === 'blasted' ? [one.effect] : []))
  expect(pops).toEqual([0x46])
  // Five children in the air, all the bomblet's own pseudo-skill — and the
  // FIRST is the vertical one (the exe re-seats the camera on it): straight
  // up is -y, with nothing sideways.
  const children = lobs.all()
  expect(children).toHaveLength(5)
  expect(children.every((one) => one.skill === BOMBLET)).toBe(true)
  const vertical = lobs.head()!
  expect(vertical.vy).toBeLessThan(0)
  expect(Math.abs(vertical.vx)).toBeLessThan(1e-6)
  expect(Math.abs(vertical.vz)).toBeLessThan(1e-6)
  // …and the other four fan a quarter turn apart, steeply up.
  for (const one of children.slice(1)) {
    expect(one.vy).toBeLessThan(0)
    expect(Math.hypot(one.vx, one.vz)).toBeGreaterThan(0)
  }
})

test("the camera's seat is the canister, then the vertical bomblet, then nobody", { tag: '@nodata' }, () => {
  const { throwIt, arm, lobs } = field()
  expect(lobs.head()).toBeNull()
  throwIt()
  // What left the hand is what the camera rides…
  const canister = lobs.head()!
  expect(canister.skill).toBe(CLUSTER)
  arm()
  lobs.detonateNow(THROWER)
  // …and the burst hands the seat to the head shard, the vertical one — NOT
  // to whichever was pushed last. Play caught the renderer taking the tail
  // and the camera parking on the burst (three/battle.ts).
  const seat = lobs.head()!
  expect(seat).not.toBe(canister)
  expect(seat).toBe(lobs.all()[0])
  expect(Math.abs(seat.vx) + Math.abs(seat.vz)).toBeLessThan(1e-6)
  // A childless burst leaves nothing to ride.
  arm()
  lobs.detonateNow(THROWER)
  expect(lobs.head()).toBeNull()
})

test('each bomblet then bursts as its own 0x47 crack', { tag: '@nodata' }, () => {
  const { throwIt, arm, lobs, events } = field()
  throwIt()
  arm()
  lobs.detonateNow(THROWER)
  arm()
  events.length = 0
  // A second press reaches all five: the burst parks the first bomblet made
  // on the thrower and chains the rest behind it, each with the flag
  // (weapons/missiles.md § Which shots one press reaches: 0x4358C3..0x4358D9,
  // 0x43290E's links, the recursion 0x435E6F; row 33 +0x1D = 1).
  lobs.detonateNow(THROWER)
  const pops = events.flatMap((one) => (one.kind === 'blasted' ? [one.effect] : []))
  expect(pops).toEqual([0x47, 0x47, 0x47, 0x47, 0x47])
  expect(lobs.all()).toHaveLength(0)
})
