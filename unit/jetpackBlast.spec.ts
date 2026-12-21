// PHASE 002 (domain) — 50 JETPACK set off by a blast. Pure.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast,
// `weapons/jetpack.md` § Meeting a box, a building or a pig and
// `weapons/fire/blast-push-projectile.md` (the disasm repo): a blast's one
// sweep reaches the flying pack, adds its push, and the pack's own effect arm
// sets it off in any state (0x4383E6..0x4383F6 → 0x43845C); the rider, out of
// the physics for the ride, is not reached at all (0x47C877, 0x406A3F). Every
// number asserted here says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burstPoint } from '../src/lib/game/burstPoint'
import { HEAL_EFFECT_ID, JETPACK_EFFECT_ID, LOB_EFFECT_ID, burst } from '../src/lib/game/blast'
import { PROJECTILE_MASS, pushes, sweepPush, sweeps } from '../src/lib/game/blastSweep'
import type { Sweep } from '../src/lib/game/blastSweep'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { createHulls } from '../src/lib/game/hullDamage'
import { ARMING_FRAMES, JETPACK_KIND, PACK_DAMAGE, createJetpack } from '../src/lib/game/jetpack'
import type { PackState } from '../src/lib/game/jetpack'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import type { SightWorld } from '../src/lib/game/blastSight'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import { createWrecks } from '../src/lib/game/wreck'
import type { BattleEvent } from '../src/lib/game/events'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { fromExeY, toExeY } from '../src/lib/game/terrain'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'
import type { Point } from '../src/lib/game/pose'
import { colliderRadius, projectileCollider } from '../src/lib/game/projectileCollider'

/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/** The COMMANDO, whose kit carries the jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** A GRENADE's blast, row 24 (kind 24 at 0x4C23F0): radius 1024, force 2600
 * (`weapons/fire/phantom-sweep.md`, the force column), effect 0x54. */
const GRENADE_RADIUS = 1024
const GRENADE_FORCE = 2600

/** A commando at the origin, and a jetpack over flat ground at 0 that
 * records what it says, hears its own blasts' sweeps the way the engine
 * wires it (lib/game/engine.ts), and knocks nobody but into a list. */
const rig = (query: TerrainQuery = terrain(() => 0), sight?: SightWorld) => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot', 'other'] }],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: COMMANDO },
      { x: 20000, z: 0, heading: 0, pigClass: COMMANDO }
    ]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const events: BattleEvent[] = []
  const knocked: Pig[] = []
  const emit = (event: BattleEvent): void => {
    events.push(event)
    if (event.kind === 'blasted') jetpack.blasted(event)
  }
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      knock: (pig) => knocked.push(pig),
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(query),
      sight
    },
    emit
  )
  const frame = (): void => jetpack.update(FRAME_SECONDS)
  const pack = (): PackState => {
    const one = jetpack.state().pack
    if (one === null) throw new Error('the pack is gone')
    return one
  }
  const bursts = (): BattleEvent[] =>
    events.filter((event) => event.kind === 'blasted' && event.effect === JETPACK_EFFECT_ID)
  return { pig: pigs[0], pigs, jetpack, events, knocked, frame, pack, bursts, emit }
}

/** A grenade's blast `across` units to the −x side of the pack, level with it. */
const grenadeBeside = (pack: PackState, across: number, effect = LOB_EFFECT_ID): Sweep => ({
  at: { x: pack.x - across, y: pack.y, z: pack.z },
  effect,
  radius: GRENADE_RADIUS,
  force: GRENADE_FORCE
})

test('R3 the numbers: the pack\'s box and the mass', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md, 0x4322A2 — kind 47's collider is the
  // box resized (0, 0x40, 0x80, 0x40); movement/collision-box.md, 0x4056E2 —
  // its corner radius sqrt(32² + 64² + 32²).
  expect(projectileCollider(JETPACK_KIND)).toEqual({ box: [0x40, 0x80, 0x40] })
  expect(colliderRadius(JETPACK_KIND)).toBeCloseTo(78.38, 2)
  // exe: weapons/fire/blast-push-projectile.md, 0x4321D7 — the mass is the
  // literal 30, every kind.
  expect(PROJECTILE_MASS).toBe(30)
})

test('R3 a blast sets the pack off in its first five frames, after one frame of its push', { tag: '@nodata' }, () => {
  const { pig, jetpack, frame, pack, bursts, knocked } = rig()
  jetpack.begin(pig, AIM_45)
  frame()
  const was = pack()
  // Still arming: a body met now would do nothing (0x438462 asks state 2).
  expect(was.live).toBe(false)
  expect(was.age).toBeLessThanOrEqual(ARMING_FRAMES)
  jetpack.blasted(grenadeBeside(was, 512))
  // exe: 0x4383E6..0x4383F6 → 0x43845C — the effect arm sets state 6 in any
  // state but 6, for kind 47 alone; nothing bursts before the next frame's
  // pump delivers it (weapons/fire/phantom-sweep.md).
  expect(bursts()).toHaveLength(0)
  frame()
  expect(jetpack.state().pack).toBeNull()
  // exe: weapons/fire/blast-push-projectile.md, 0x40A500 — 512 across, level:
  // the push (1625, 3250 up, 0) over the mass 30, added to the velocity
  // (0x40A41A..0x40A468); the next step moves it one frame along v + Δv
  // (0x410DE0) and it bursts there.
  const across = (GRENADE_FORCE * (1 - (3 * 512) / (4 * GRENADE_RADIUS))) / PROJECTILE_MASS
  expect(across).toBeCloseTo(54.17, 2)
  const blast = bursts()
  expect(blast).toHaveLength(1)
  const at = (blast[0] as Extract<BattleEvent, { kind: 'blasted' }>).at
  // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
  const there = burstPoint({ x: was.x + was.vx + across, y: was.y + was.vy - 2 * across, z: was.z + was.vz })
  expect(at.x).toBeCloseTo(there.x, 6)
  expect(at.y).toBeCloseTo(there.y, 6)
  expect(at.z).toBeCloseTo(there.z, 6)
  // exe: weapons/jetpack.md, 0x434E48 — the landing's own burst: the pilot
  // thrown off the top.
  expect(knocked).toEqual([pig])
})

/** Whether a grenade going off at `off` from the pack, in the exe's space, sets
 * it off; `off` is told from the pack's latest move. */
const setOffFrom = (off: (pack: PackState) => Point): boolean => {
  const { pig, jetpack, frame, pack, bursts } = rig()
  jetpack.begin(pig, AIM_45)
  frame()
  const was = pack()
  const at = off(was)
  jetpack.blasted({
    at: { x: was.x + at.x, y: was.y + fromExeY(at.y), z: was.z + at.z },
    effect: LOB_EFFECT_ID,
    radius: GRENADE_RADIUS,
    force: GRENADE_FORCE
  })
  frame()
  return bursts().length === 1
}

test('#677 R2 the sweep reaches the pack 64 past its radius along its flight and 32 beside it', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § The flying jetpack's box, the table's R 1024:
  // 1088.0 along the long axis, ahead and behind; 1056.0 across, face on.
  const along = (distance: number) => (pack: PackState): Point => {
    const move = { x: pack.vx, y: toExeY(pack.vy), z: pack.vz }
    const share = distance / Math.hypot(move.x, move.y, move.z)
    return { x: move.x * share, y: move.y * share, z: move.z * share }
  }
  // Its pose is whole angle units of 4096 to a turn, so the flight and the box's
  // long axis are up to 1/1300 apart: a unit either side of the edge is clear of it.
  for (const way of [1, -1]) {
    expect(setOffFrom(along(way * 1086.5))).toBe(true)
    expect(setOffFrom(along(way * 1089.5))).toBe(false)
    expect(setOffFrom(() => ({ x: way * 1055, y: 0, z: 0 }))).toBe(true)
    expect(setOffFrom(() => ({ x: way * 1057, y: 0, z: 0 }))).toBe(false)
  }
})

/** A grenade's blast straight below the pack by `below` units of the EXE's
 * own space, its heights doubled (lib/game/terrain.ts, `fromExeY`). Game
 * space is Y-down, so below is +y. */
const grenadeBelow = (pack: PackState, below: number): Sweep => ({
  at: { x: pack.x, y: pack.y + fromExeY(below), z: pack.z },
  effect: LOB_EFFECT_ID,
  radius: GRENADE_RADIUS,
  force: GRENADE_FORCE
})

test('R3 the sweep measures the height between them in the exe\'s space', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § The test, 0x40438F — the burst is taken into
  // the box's frame in the exe's own space, where heights are doubled, against
  // the radius 1024: a burst 1000 below in the exe (500 here) reaches; one 1600
  // below (800 here) is past every corner of the region, 1492.7, though 800 of
  // our own height would be well inside.
  const near = rig()
  near.jetpack.begin(near.pig, AIM_45)
  near.frame()
  near.jetpack.blasted(grenadeBelow(near.pack(), 1000))
  near.frame()
  expect(near.bursts()).toHaveLength(1)

  const far = rig()
  far.jetpack.begin(far.pig, AIM_45)
  far.frame()
  far.jetpack.blasted(grenadeBelow(far.pack(), 1600))
  far.frame()
  expect(far.bursts()).toHaveLength(0)
  expect(far.jetpack.state().pack).not.toBeNull()
})

test('R3 the push from a burst below and to the side is the exe\'s', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-push-projectile.md, 0x40A500 run on the exe's own
  // code (F 2600, R 1024) — a body 362 across and 362 below the burst in the
  // exe's space gets (1149, 3250, 0), over the mass 30 (0x40A356..0x40A386);
  // the up is 2M whatever the side (0x40A82A..0x40A83A), so a body as far
  // ABOVE the burst — the burst below and to the side — gets the same.
  for (const side of [1, -1]) {
    const sweep: Sweep = {
      at: { x: 0, y: side * fromExeY(362), z: 0 },
      effect: LOB_EFFECT_ID,
      radius: GRENADE_RADIUS,
      force: GRENADE_FORCE
    }
    const push = sweepPush(sweep, { x: 362, y: 0, z: 0 })
    expect(push.vx * PROJECTILE_MASS).toBeCloseTo(1149, 0)
    expect(push.vy * PROJECTILE_MASS).toBeCloseTo(-3250, 0)
    expect(push.vz).toBe(0)
  }
})

test('R3 a gas or healing cloud sets it off too, with no push', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, 0x489AAA..0x489AB3 — ids 0x5D..0x60
  // get the phantom flags (0, 0, 1): no push (`[ph+0x51]`, 0x40A30E); the
  // contact is queued before the push gate, so the effect arm still sets the
  // pack off (weapons/projectile-contacts.md § Meeting a blast).
  for (const effect of [0x5e, HEAL_EFFECT_ID]) {
    expect(pushes(effect)).toBe(false)
    const { pig, jetpack, frame, pack, bursts } = rig()
    jetpack.begin(pig, AIM_45)
    frame()
    const was = pack()
    jetpack.blasted(grenadeBeside(was, 256, effect))
    frame()
    const blast = bursts()
    expect(blast).toHaveLength(1)
    const at = (blast[0] as Extract<BattleEvent, { kind: 'blasted' }>).at
    // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
    const there = burstPoint({ x: was.x + was.vx, y: was.y + was.vy, z: was.z + was.vz })
    expect(at.x).toBeCloseTo(there.x, 6)
    expect(at.y).toBeCloseTo(there.y, 6)
    expect(at.z).toBeCloseTo(there.z, 6)
  }
})

test('#553 R1 a pack hidden from the burst behind a wall is neither pushed nor set off', { tag: '@nodata' }, () => {
  // A wall 512 across, standing from well under the pack to well over it,
  // halfway between the pack and a grenade 512 to its side: both of the
  // sweep's sight lines run through it.
  const wallBetween = (pack: PackState): Obstacle => ({
    id: 1,
    x: pack.x - 256,
    z: pack.z,
    top: pack.y - 400,
    bottom: pack.y + 400,
    halfX: 16,
    halfZ: 256,
    turn: 0,
    sloped: false
  })
  let wall: Obstacle | null = null
  const ground = terrain(() => 0)
  const { pig, jetpack, frame, pack, bursts } = rig(ground, { ground, boxes: () => (wall === null ? [] : [wall]), spheres: () => [] })
  jetpack.begin(pig, AIM_45)
  frame()
  const was = { ...pack() }
  wall = wallBetween(was)
  jetpack.blasted(grenadeBeside(was, 512))
  // exe: weapons/fire/blast-sight-rays.md, 0x40A272 — both lines cut: no
  // contact, so the effect arm never sets it off (0x4383E6), and no push.
  expect(pack().vx).toBe(was.vx)
  expect(pack().vy).toBe(was.vy)
  frame()
  expect(bursts()).toHaveLength(0)
  expect(jetpack.state().pack).not.toBeNull()
})

test('R3 only an effect with a phantom sweeps: ids 0x42..0x62', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, Init's common tail 0x489493 — the
  // phantom, and so the sweep, for 0x41 < id < 0x63.
  for (const effect of [0x41, 0x63, 0x03]) {
    expect(sweeps(effect)).toBe(false)
    const { pig, jetpack, frame, pack, bursts } = rig()
    jetpack.begin(pig, AIM_45)
    frame()
    jetpack.blasted(grenadeBeside(pack(), 256, effect))
    frame()
    expect(bursts()).toHaveLength(0)
  }
  for (const effect of [0x42, 0x62]) {
    const { pig, jetpack, frame, pack, bursts } = rig()
    jetpack.begin(pig, AIM_45)
    frame()
    jetpack.blasted(grenadeBeside(pack(), 256, effect))
    frame()
    expect(bursts()).toHaveLength(1)
  }
})

test('R3 once a blast has it, a press does not let go', { tag: '@nodata' }, () => {
  const { pig, jetpack, frame, pack, bursts } = rig()
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k <= ARMING_FRAMES; k++) frame()
  expect(jetpack.bailable()).toBe(true)
  jetpack.blasted(grenadeBeside(pack(), 512))
  // exe: weapons/jetpack.md, 0x435BB3..0x435BC0 — the hand-cut refuses a pack
  // in state 6.
  expect(jetpack.bailable()).toBe(false)
  expect(jetpack.bail()).toBe(false)
  frame()
  expect(bursts()).toHaveLength(1)
})

test('R3 a doused pack sinking is not reached', { tag: '@nodata' }, () => {
  // Water past z 6000: the ride comes down plunging into it and is put out.
  const lake = terrain(() => 0, (_x, z) => (z > 6000 ? { type: TILE_WATER | 4 } : {}))
  const { pig, jetpack, frame, pack, bursts } = rig(lake)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 2000 && jetpack.state().pack?.sinking === 0; k++) frame()
  expect(pack().sinking).toBeGreaterThan(0)
  // exe: weapons/projectile-contacts.md, 0x437D57..0x437D60 — the douse sets
  // bit 0 of the body's [+0x44]; movement/pairing.md, 0x406A3F — the sweep's
  // candidates skip it.
  jetpack.blasted(grenadeBeside(pack(), 256))
  // Neither pushed nor set off: it sinks on, stilled
  // (weapons/jetpack-doused.md, 0x437D4B), and is gone with no burst
  // (0x435FF0).
  expect([pack().vx, pack().vy, pack().vz]).toEqual([0, 0, 0])
  for (let k = 0; k < 40 && jetpack.state().pack !== null; k++) frame()
  expect(jetpack.state().pack).toBeNull()
  expect(bursts()).toHaveLength(0)
})

test('R3 the rider is not reached by the blast that sets the pack off', { tag: '@nodata' }, () => {
  const { pig, pigs, jetpack, frame, pack, emit } = rig()
  // What the engine hangs on a blast (lib/game/engine.ts): the bodies out of
  // the physics — inside a building, or on the pack — sit out of its sweep.
  const buildings = createWrecks({
    objects: [],
    pigs: () => pigs,
    random: seeded(7),
    inside: (one) => jetpack.rides(one),
    mounts: () => [],
    evict: () => [],
    setDown: () => {},
    hulls: createHulls({ objects: [], mounts: () => [] }, emit),
    // No ambient airship in this sky (lib/game/ambientAirships.ts).
    ambient: { standing: () => [], blasted: () => {} }
  })
  const flung: Pig[] = []
  const world = {
    pigs: () => pigs,
    targets: [],
    present: () => true,
    training: false,
    fling: (one: Pig) => void flung.push(one),
    buildings
  }
  jetpack.begin(pig, AIM_45)
  frame()
  const health = pig.health
  const was = pack()
  burst(
    { x: was.x - 256, y: was.y, z: was.z },
    { damage: 30 * DAMAGE_UNIT, reach: blastReach(GRENADE_RADIUS), effect: LOB_EFFECT_ID, force: GRENADE_FORCE },
    world,
    emit
  )
  // exe: weapons/projectile-contacts.md § Meeting a blast — the rider's body
  // is out of the physics for the ride (weapons/jetpack.md, 0x47C877) and the
  // candidate builder skips it (0x406A3F): not hurt, not thrown.
  expect(pig.health).toBe(health)
  expect(flung).toEqual([])
  // …while the pack under it is set off, and its own burst, the pilot thrown
  // off first (0x434E48), reaches him like anybody.
  frame()
  expect(jetpack.state().pack).toBeNull()
  expect(pig.health).toBeLessThan(health)
  expect(health - pig.health).toBeLessThanOrEqual(PACK_DAMAGE / DAMAGE_UNIT)
})
