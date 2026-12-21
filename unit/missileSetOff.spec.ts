// PHASE 002 (domain) — 16 GUIDED MISSILE and 34 HOMING MISSILE set off by a
// blast or by another projectile. Pure.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast and § Meeting
// another projectile, and `weapons/fire/blast-push-projectile.md` § A missile
// in flight (the disasm repo): a blast's one sweep reaches the flying missile
// and adds its push; the missile's own handler, whose row's a2 is 3 or 4, sets
// it off in any state (0x438481) — and on touching any other projectile, which
// takes nothing from the touch (0x4382DE → 0x438401 → 0x438481). Every number
// asserted here says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burstPoint } from '../src/lib/game/burstPoint'
import { GUIDED_EFFECT_ID, HEAL_EFFECT_ID, HOMING_EFFECT_ID, LOB_EFFECT_ID } from '../src/lib/game/blast'
import { PROJECTILE_MASS, pushes } from '../src/lib/game/blastSweep'
import type { Sweep } from '../src/lib/game/blastSweep'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { GUIDED_KIND, createGuided } from '../src/lib/game/guided'
import { ARMING_FRAMES, HOMING_KIND, createHoming } from '../src/lib/game/homing'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import type { ProjectileBody } from '../src/lib/game/projectileBody'
import { toExeY } from '../src/lib/game/terrain'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'
import { colliderRadius } from '../src/lib/game/projectileCollider'

/** 45° up in the aim's own units. */
const AIM_45 = 512
/** A GRENADE's blast, row 24 (kind 24 at 0x4C23F0): radius 1024, force 2600
 * (`weapons/fire/blast-push-projectile.md`, the rows table), effect 0x54. */
const GRENADE_RADIUS = 1024
const GRENADE_FORCE = 2600
/** Where the missile leaves from: 500 over the ground at the origin. */
const MUZZLE: Point = { x: 0, y: -500, z: 0 }
/** No crate anywhere. */
const NO_CRATES: Bodies['crates'] = { touching: () => null, touched: () => {} }

/** One pig at the origin on flat ground, far from anything a missile meets. */
const firer = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['firer'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

/** What both missiles look like to these specs: where it is now, and its
 * velocity, a distance a frame. */
interface Flight {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/** A missile in the air over flat ground at 0, the other projectiles at
 * `shells`, recording what it says. */
interface Rig {
  name: string
  effect: number
  corner: number
  /** One exe frame. */
  frame(): void
  flight(): Flight | null
  blasted(sweep: Sweep): void
  bursts(): Extract<BattleEvent, { kind: 'blasted' }>[]
  events: BattleEvent[]
}

const world = (pig: Pig, events: BattleEvent[], shells: () => readonly ProjectileBody[]) => ({
  pigs: () => [pig],
  targets: [],
  present: () => true,
  training: false,
  query: terrain(() => 0),
  obstacles: NO_OBSTACLES,
  crates: NO_CRATES,
  mines: { tread: () => false },
  random: () => 0,
  pose: { boneToWorld: () => ({ ...MUZZLE }) },
  shells
})

const burstsOf = (events: BattleEvent[], effect: number): Extract<BattleEvent, { kind: 'blasted' }>[] =>
  events.flatMap((one) => (one.kind === 'blasted' && one.effect === effect ? [one] : []))

/** 16 GUIDED, launched at 45° along heading 0 and left alone. */
const guidedRig = (shells: () => readonly ProjectileBody[] = () => []): Rig => {
  const pig = firer()
  const events: BattleEvent[] = []
  const guided = createGuided(world(pig, events, shells), (event) => events.push(event))
  guided.launch(pig, AIM_45)
  return {
    name: 'guided',
    effect: GUIDED_EFFECT_ID,
    corner: colliderRadius(GUIDED_KIND),
    frame: () => guided.update(FRAME_SECONDS),
    flight: () => guided.state().missile,
    blasted: (sweep) => guided.blasted(sweep),
    bursts: () => burstsOf(events, GUIDED_EFFECT_ID),
    events
  }
}

/** 34 HOMING, launched at 45° along heading 0 at a full gauge, at a point far
 * ahead. */
const homingRig = (shells: () => readonly ProjectileBody[] = () => []): Rig => {
  const pig = firer()
  const events: BattleEvent[] = []
  const homing = createHoming(world(pig, events, shells), (event) => events.push(event))
  homing.launch(pig, MUZZLE, AIM_45, GAUGE_FULL, { x: 0, y: -500, z: 20000 })
  return {
    name: 'homing',
    effect: HOMING_EFFECT_ID,
    corner: colliderRadius(HOMING_KIND),
    frame: () => homing.update(FRAME_SECONDS),
    flight: () => homing.state().missile,
    blasted: (sweep) => homing.blasted(sweep),
    bursts: () => burstsOf(events, HOMING_EFFECT_ID),
    events
  }
}

const RIGS = [guidedRig, homingRig]

const flying = (rig: Rig): Flight => {
  const one = rig.flight()
  if (one === null) throw new Error(`${rig.name}: the missile is gone`)
  return one
}

/** A grenade's blast `across` units to the −x side of `at`, level with it. */
const beside = (at: Point, across: number, effect = LOB_EFFECT_ID): Sweep => ({
  at: { x: at.x - across, y: at.y, z: at.z },
  effect,
  radius: GRENADE_RADIUS,
  force: GRENADE_FORCE
})

test('R1 the numbers: the missiles\' box', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md, 0x43225C — kinds 34 and 35 get the
  // box resized (0, 0x40, 0x40, 0x40); movement/collision-box.md, 0x4056E2 —
  // its corner radius sqrt(32² + 32² + 32²).
  for (const corner of [colliderRadius(GUIDED_KIND), colliderRadius(HOMING_KIND)]) {
    expect(corner).toBeCloseTo(Math.sqrt(3072), 9)
    expect(corner).toBeCloseTo(55.43, 2)
  }
})

test('R1 an explosion beside it sets it off, one frame along its push', { tag: '@nodata' }, () => {
  for (const make of RIGS) {
    const rig = make()
    rig.frame()
    const was = { ...flying(rig) }
    rig.blasted(beside(was, 512))
    // exe: 0x438481 — state 6 comes with the next frame's pump: nothing
    // bursts before it (weapons/fire/blast-push-projectile.md § A missile in
    // flight).
    expect(rig.bursts()).toHaveLength(0)
    rig.frame()
    expect(rig.flight()).toBeNull()
    // exe: weapons/fire/blast-push-projectile.md, 0x40A500 — 512 across,
    // level, F 2600, R 1024: the push (1625, 3250 up, 0) over the mass 30
    // (0x4321D7), added to the velocity (0x40A41A..0x40A468); the step moves
    // it one frame along v + Δv (0x410DE0) and it bursts there.
    const across = (GRENADE_FORCE * (1 - (3 * 512) / (4 * GRENADE_RADIUS))) / PROJECTILE_MASS
    expect(across).toBeCloseTo(54.17, 2)
    const blast = rig.bursts()
    expect(blast, rig.name).toHaveLength(1)
    // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
    const there = burstPoint({ x: was.x + was.vx + across, y: was.y + was.vy - 2 * across, z: was.z + was.vz })
    expect(blast[0].at.x).toBeCloseTo(there.x, 6)
    expect(blast[0].at.y).toBeCloseTo(there.y, 6)
    expect(blast[0].at.z).toBeCloseTo(there.z, 6)
  }
})

test('R1 the sweep reaches it straight beside it out to the blast\'s radius and the box\'s 32', { tag: '@nodata' }, () => {
  for (const make of RIGS) {
    // exe: movement/box-sphere.md § When it hits, 0x404200 — straight out from a
    // face of its box, nearer than the radius past it: the box is turned to its
    // flight, so its side face looks at the burst.
    const inside = make()
    inside.frame()
    inside.blasted(beside(flying(inside), GRENADE_RADIUS + MISSILE_HALF - 1))
    inside.frame()
    expect(inside.bursts(), inside.name).toHaveLength(1)

    const outside = make()
    outside.frame()
    outside.blasted(beside(flying(outside), GRENADE_RADIUS + MISSILE_HALF + 1))
    outside.frame()
    expect(outside.bursts(), outside.name).toHaveLength(0)
    expect(outside.flight()).not.toBeNull()
  }
})

test('R1 a gas or healing cloud sets it off too, with no push', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, 0x489AAA..0x489AB3 — ids 0x5D..0x60
  // get the phantom flags (0, 0, 1): no rays, no push (0x40A12B, 0x40A30E);
  // the contact is queued before the push gate, so the missile's handler
  // still sets it off (weapons/projectile-contacts.md § Meeting a blast).
  for (const effect of [0x5e, HEAL_EFFECT_ID]) {
    expect(pushes(effect)).toBe(false)
    for (const make of RIGS) {
      const rig = make()
      rig.frame()
      const was = { ...flying(rig) }
      rig.blasted(beside(was, 256, effect))
      rig.frame()
      const blast = rig.bursts()
      expect(blast, rig.name).toHaveLength(1)
      // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
      const there = burstPoint({ x: was.x + was.vx, y: was.y + was.vy, z: was.z + was.vz })
      expect(blast[0].at.x).toBeCloseTo(there.x, 6)
      expect(blast[0].at.y).toBeCloseTo(there.y, 6)
      expect(blast[0].at.z).toBeCloseTo(there.z, 6)
    }
  }
})

test('R1 flying into the blast\'s reach after its first moment sets nothing off', { tag: '@nodata' }, () => {
  for (const make of RIGS) {
    const rig = make()
    rig.frame()
    const was = { ...flying(rig) }
    // A burst ahead on its path, just out of reach now; the missile flies
    // into the sphere over the next frames.
    const speed = Math.hypot(was.vx, was.vy, was.vz)
    const ahead = (GRENADE_RADIUS + rig.corner + 1 + speed) / speed
    const sweep: Sweep = {
      at: { x: was.x + was.vx * ahead, y: was.y + was.vy * ahead, z: was.z + was.vz * ahead },
      effect: LOB_EFFECT_ID,
      radius: GRENADE_RADIUS,
      force: GRENADE_FORCE
    }
    rig.blasted(sweep)
    rig.frame()
    rig.frame()
    rig.frame()
    // exe: weapons/projectile-contacts.md § Meeting a blast — the effect
    // sweeps once, at its first update (0x48A579..0x48A593; `[eff+0x6D]`
    // written only at 0x4894BF and 0x48A58F): it meets nothing afterwards.
    const now = flying(rig)
    expect(Math.hypot(now.x - sweep.at.x, now.y - sweep.at.y, now.z - sweep.at.z)).toBeLessThan(GRENADE_RADIUS)
    expect(rig.bursts(), rig.name).toHaveLength(0)
  }
})

test('R1 the homing missile is set off in its arming fall too', { tag: '@nodata' }, () => {
  const rig = homingRig()
  rig.frame()
  const was = { ...flying(rig) }
  // Still in state 0, the twelve falling frames (0x436961).
  expect(ARMING_FRAMES).toBe(12)
  rig.blasted(beside(was, 512))
  rig.frame()
  // exe: 0x438481 — row 35's a2 of 4 sets state 6 with no test of the
  // state; weapons/fire/blast-push-projectile.md § A missile in flight — "a
  // homing missile in its first twelve frames … takes the same single frame":
  // p += v (gravity already on v from the last step), then the burst.
  const across = (GRENADE_FORCE * (1 - (3 * 512) / (4 * GRENADE_RADIUS))) / PROJECTILE_MASS
  const blast = rig.bursts()
  expect(blast).toHaveLength(1)
  // exe: 0x432862..0x4328A8 — the burst is that point made whole (lib/game/burstPoint.ts).
  const there = burstPoint({ x: was.x + was.vx + across, y: was.y + was.vy - 2 * across, z: 0 })
  expect(blast[0].at.x).toBeCloseTo(there.x, 6)
  expect(blast[0].at.y).toBeCloseTo(there.y, 6)
})

test('R1 once a blast has the guided missile, a FIRE press does not set it off again', { tag: '@nodata' }, () => {
  const pig = firer()
  const events: BattleEvent[] = []
  const guided = createGuided(world(pig, events, () => []), (event) => events.push(event))
  guided.launch(pig, AIM_45)
  guided.update(FRAME_SECONDS)
  const at = guided.state().missile
  if (at === null) throw new Error('gone')
  guided.blasted(beside(at, 512))
  // exe: weapons/missiles.md, 0x435BB3..0x435BCD — the hand-detonate's entry
  // turns state 6 away; the blast's state 6 bursts it at the next frame.
  expect(guided.detonate()).toBe(false)
  expect(burstsOf(events, GUIDED_EFFECT_ID)).toHaveLength(0)
  guided.update(FRAME_SECONDS)
  expect(burstsOf(events, GUIDED_EFFECT_ID)).toHaveLength(1)
})

/** A GRENADE's kind, 24 (row 19, lib/game/grenade.ts): its collider is a
 * sphere of 64 (exe: weapons/fire/collider-by-kind.md, the arm 0x4322AE of
 * the switch at 0x432211). */
const GRENADE_KIND = 24
const GRENADE_SPHERE = 64
/** Half the missiles' box, 64 on every side (exe: 0x43225C, halved by
 * 0x405650). */
const MISSILE_HALF = 32

/** A grenade's body with its centre at `at`. */
const grenadeAt = (at: Point): ProjectileBody => bodyOf(GRENADE_KIND, at, UNTURNED)

/** Where the missile will be `frames` frames on, flying straight at its
 * velocity now — the guided missile always, the homing missile while its
 * velocity is not changed under it. */
const onPath = (flight: Flight, frames: number): Point => ({
  x: flight.x + flight.vx * frames,
  y: flight.y + flight.vy * frames,
  z: flight.z + flight.vz * frames
})

test('R2 it goes off on touching another projectile, which takes nothing', { tag: '@nodata' }, () => {
  for (const make of RIGS) {
    let shell: Point | null = null
    const rig = make(() => (shell === null ? [] : [grenadeAt(shell)]))
    rig.frame()
    const was = { ...flying(rig) }
    // Another projectile lying on its path, a frame ahead.
    shell = onPath(was, 1)
    const placed = { ...shell }
    const before = rig.events.length
    rig.frame()
    // exe: weapons/projectile-contacts.md § Meeting another projectile —
    // 0x4382DE → 0x438401 → 0x438481: a2 3 or 4, state 6.
    expect(rig.flight(), rig.name).toBeNull()
    const blast = rig.bursts()
    expect(blast, rig.name).toHaveLength(1)
    const at = blast[0].at
    // Met where the missile's box reaches the grenade's sphere (0x404200):
    // no farther on any axis than the box's corner radius and the sphere's
    // radius, in the exe's space, where heights are doubled.
    const reach = rig.corner + GRENADE_SPHERE
    expect(Math.abs(at.x - placed.x)).toBeLessThanOrEqual(reach)
    expect(Math.abs(toExeY(at.y - placed.y))).toBeLessThanOrEqual(reach)
    expect(Math.abs(at.z - placed.z)).toBeLessThanOrEqual(reach)
    // exe: 0x4382DE — the touch passes the damage call for a projectile
    // toucher: nothing is said of the other before the missile's own burst,
    // and the other is left where it was.
    expect(rig.events[before], rig.name).toBe(blast[0])
    expect(shell).toEqual(placed)
  }
})

test('R2 the homing missile goes off on another projectile while it seeks', { tag: '@nodata' }, () => {
  let shell: Point | null = null
  const rig = homingRig(() => (shell === null ? [] : [grenadeAt(shell)]))
  // Past the arming: gravity off and steering, flying straight at its target.
  for (let k = 0; k < ARMING_FRAMES + 4; k++) rig.frame()
  // Another projectile right where it is: the seek turns the velocity
  // before the move, so its path a frame on is not the one it has now, but
  // the move's first piece, no longer than a lob's step (LOB_STEP, 35), stays
  // within the touch.
  shell = { ...flying(rig) }
  rig.frame()
  // exe: 0x438481 — no test of the state.
  expect(rig.flight()).toBeNull()
  expect(rig.bursts()).toHaveLength(1)
})

test('#483 R1 a GRENADE beside the path touches it as a sphere of 64', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — a grenade is a sphere of 64
  // (0x4322AE), the missile a box of 64 turned to its flight (0x43225C; row
  // +0x26 = 1, weapons/fire/projectile-pose.md), and the box meets the sphere
  // by 0x404200 (movement/box-sphere.md § When it hits): level and square to
  // the path — along the box's own level axis — it reaches the box's 32 and
  // the sphere's 64. So a grenade 90 off the path sets the missile off, past
  // the birth boxes' 17.5 + 17.5, and one 101 off is passed by.
  for (const [off, touched] of [
    [MISSILE_HALF + GRENADE_SPHERE - 6, true],
    [MISSILE_HALF + GRENADE_SPHERE + 5, false]
  ] as const) {
    for (const make of RIGS) {
      let shell: Point | null = null
      const rig = make(() => (shell === null ? [] : [grenadeAt(shell)]))
      rig.frame()
      const was = { ...flying(rig) }
      // A frame ahead and `off` to the side, level and square to the path.
      const ahead = onPath(was, 1)
      const flat = Math.hypot(was.vx, was.vz)
      shell = { x: ahead.x - (was.vz / flat) * off, y: ahead.y, z: ahead.z + (was.vx / flat) * off }
      rig.frame()
      rig.frame()
      expect(rig.bursts(), `${rig.name}, a grenade ${off} off`).toHaveLength(touched ? 1 : 0)
    }
  }
})
