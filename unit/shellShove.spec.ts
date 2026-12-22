// PHASE 002 (domain) — a blast shoves a rocket, a flame or a grenade in
// flight, never meets a gun's round or a dart, the explosion-proof kinds stay
// as they fly, and two shells that touch. Pure.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast and § Meeting
// another projectile, and `weapons/fire/blast-push-projectile.md` (the disasm
// repo). Every number asserted here says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import { BLAST_PROOF, PROJECTILE_MASS } from '../src/lib/game/blastSweep'
import type { Sweep } from '../src/lib/game/blastSweep'
import { ENDS_ON_A_MINE, MINE_HALF } from '../src/lib/game/bodyTouch'
import { createBullets } from '../src/lib/game/bullets'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { AIRSHIP_BOMB, BOMBLET, SUB_SHELL, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { projectileOf } from '../src/lib/game/projectile'
import type { Shot } from '../src/lib/game/projectile'
import { colliderRadius, isNullPoint } from '../src/lib/game/projectileCollider'
import { shoveRound } from '../src/lib/game/shellShove'
import { ROCKET_KIND } from '../src/lib/game/rocket'
import { fromExeY } from '../src/lib/game/terrain'
import type { Velocity } from '../src/lib/game/tumble'
import { terrain } from './fixture'

const GRENADE = 19
const ROCKET = 15
const RIFLE = 7
const FLAME_THROWER = 14
const MEDIC_DART = 17
const TRANQUILLISER_DART = 18
/** The PILLBOX's own two guns: 45 HEAVY M-GUN (kind 44) and 46 FLAME THROWER
 * (kind 45). */
const PILLBOX_HMG = 45
const PILLBOX_FLAME = 46
/** 31 AIRBURST (kind 0) and 47, the tank's airburst (kind 48). */
const AIRBURST = 31
const TANK_AIRBURST = 47

/** A GRENADE's blast (kind 24's row): radius 1024, force 2600
 * (`weapons/fire/blast-push-projectile.md` § The push, the rows table). */
const RADIUS = 1024
const FORCE = 2600
/** A gas cloud's effect: 26 POISON's 0x5E, inside the gases' ids 0x5D..0x60
 * whose phantom does not push (0x489AAA..0x489AB3, 0x40A30E). */
const POISON_CLOUD = 0x5e

/** The push's strength at `d` from the burst, `F · (1 − 3d / 4R)`
 * (`weapons/fire/blast-push-projectile.md`, 0x40A726..0x40A7D5), over the
 * mass 30 (0x4321D7): across along the bearing, and up TWICE it whatever the
 * side (0x40A82A..0x40A83A). Units a frame. */
const pushAt = (d: number, force = FORCE, radius = RADIUS): number =>
  (force * (1 - (3 * d) / (4 * radius))) / PROJECTILE_MASS

const sweep = (at: Point, effect = LOB_EFFECT_ID): Sweep => ({ at, effect, radius: RADIUS, force: FORCE })

const perFrame = (perSecond: number): number => perSecond * FRAME_SECONDS

/** A battle of lobs over flat ground at 0, that records what it says. */
const lobRig = (): { lobs: Lobs; events: BattleEvent[]; one: (skill: number, at: Point, velocity: Velocity) => Lobbed } => {
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => events.push(event)
  )
  const one = (skill: number, at: Point, velocity: Velocity): Lobbed => {
    expect(lobs.drop(skill, at, 0, 0, 0)).not.toBeNull()
    const shot = lobs.all()[lobs.all().length - 1]
    shot.vx = fromExeSpeed(velocity.vx)
    shot.vy = fromExeSpeed(velocity.vy)
    shot.vz = fromExeSpeed(velocity.vz)
    return shot
  }
  return { lobs, events, one }
}

/** A grenade's centre: its sphere of 64 sits `lobLift` over its place
 * (lib/game/lobFlight.ts). */
const centreY = (shot: Lobbed): number => shot.y - lobLift(64)

test('R1 the numbers: the bodies the sweep reaches, and the mass', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md, § Every kind — a grenade (kind 24)
  // is a sphere of 64, `[shape+0xC]` 64; the 15 ROCKET (kind 46) a box of 64,
  // 55.4.
  expect(colliderRadius(24)).toBe(64)
  expect(colliderRadius(ROCKET_KIND)).toBeCloseTo(55.4, 1)
  // exe: weapons/fire/blast-push-projectile.md, 0x4321D7 — 30, every kind.
  expect(PROJECTILE_MASS).toBe(30)
  // The 15 ROCKET's round is kind 46 (its record's id 434).
  const row = projectileOf(ROCKET)
  if (row === null) throw new Error('15 ROCKET has no row')
  expect(row.kind).toBe(ROCKET_KIND)
})

test('R1 a grenade in flight takes the push, is not set off, and flies on along it', { tag: '@nodata' }, () => {
  const { lobs, events, one } = lobRig()
  const shot = one(GRENADE, { x: 0, y: -2000, z: 0 }, { vx: 0, vy: 0, vz: 100 })
  // A grenade's burst 512 to its −x side, level with its centre.
  lobs.blasted(sweep({ x: -512, y: centreY(shot), z: 0 }))
  // exe: weapons/fire/blast-push-projectile.md § The push — 512 across,
  // level: (1624, 3250, 0) run on 0x40A500 (F 2600, R 1024), over the mass
  // 30, ADDED to the velocity (0x40A41A..0x40A468). Y-down: up is −y.
  expect(pushAt(512)).toBeCloseTo(1624 / 30, 1)
  expect(perFrame(shot.vx)).toBeCloseTo(pushAt(512), 9)
  expect(perFrame(shot.vy)).toBeCloseTo(-2 * pushAt(512), 9)
  expect(perFrame(shot.vz)).toBeCloseTo(100, 9)
  // exe: 0x438462 → 0x438481 → 0x43849B — its handler does nothing with the
  // contact: it does not go off.
  expect(lobs.all()).toHaveLength(1)
  expect(events.filter((event) => event.kind === 'blasted')).toHaveLength(0)
  // exe: 0x410DE0 — the next step moves it one frame along v + Δv.
  lobs.update(FRAME_SECONDS)
  expect(shot.x).toBeCloseTo(pushAt(512), 6)
  expect(shot.z).toBeCloseTo(100, 6)
  expect(shot.y).toBeCloseTo(-2000 - 2 * pushAt(512), 6)
})

test('R1 a grenade lying still is thrown back into the air', { tag: '@nodata' }, () => {
  const { lobs, one } = lobRig()
  const shot = one(GRENADE, { x: 0, y: 0, z: 0 }, { vx: 0, vy: 0, vz: 0 })
  shot.resting = true
  lobs.blasted(sweep({ x: 512, y: centreY(shot), z: 0 }))
  // exe: weapons/fire/blast-push-projectile.md § A grenade — at rest it takes
  // the same Δv and flies on under gravity: away from the burst, and up.
  expect(shot.resting).toBe(false)
  expect(perFrame(shot.vx)).toBeCloseTo(-pushAt(512), 9)
  expect(perFrame(shot.vy)).toBeCloseTo(-2 * pushAt(512), 9)
  lobs.update(FRAME_SECONDS)
  expect(shot.y).toBeLessThan(0)
  expect(shot.x).toBeLessThan(0)
})

test('R1 the sweep reaches a grenade out to its radius and the sphere\'s 64', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-push-projectile.md § 5, 0x408D60 — a sphere is met
  // nearer than the two radii together, strictly.
  for (const [across, reached] of [
    [RADIUS + 64 - 1, true],
    [RADIUS + 64, false]
  ] as const) {
    const { lobs, one } = lobRig()
    const shot = one(GRENADE, { x: 0, y: -2000, z: 0 }, { vx: 0, vy: 0, vz: 0 })
    lobs.blasted(sweep({ x: -across, y: centreY(shot), z: 0 }))
    expect(shot.vx !== 0).toBe(reached)
  }
})

test('R1 a gas cloud reaches a grenade and shoves nothing', { tag: '@nodata' }, () => {
  const { lobs, one } = lobRig()
  const shot = one(GRENADE, { x: 0, y: -2000, z: 0 }, { vx: 0, vy: 0, vz: 100 })
  // exe: weapons/projectile-contacts.md, 0x40A30E — `[ph+0x51]` 0 for the
  // gases' ids (0x489AAA..0x489AB3): no push.
  lobs.blasted(sweep({ x: -512, y: centreY(shot), z: 0 }, POISON_CLOUD))
  expect(shot.vx).toBe(0)
  expect(shot.vy).toBe(0)
  expect(perFrame(shot.vz)).toBeCloseTo(100, 9)
  // …and does not wake one lying still (0x40A2FA..0x40A309, the wake behind
  // the same flag).
  const lying = one(GRENADE, { x: 0, y: 0, z: 0 }, { vx: 0, vy: 0, vz: 0 })
  lying.resting = true
  lobs.blasted(sweep({ x: -512, y: centreY(lying), z: 0 }, POISON_CLOUD))
  expect(lying.resting).toBe(true)
})

const pigAt = (x: number, z: number, id: number, heading: number): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** Guns over flat ground at 0 with nobody to hit, the muzzle at each
 * shooter's own (x, `height`, z), and the mines laid at `laid`. */
const gunRig = (height: number, laid: Point[] = []) => {
  const events: BattleEvent[] = []
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      laid: () => laid,
      pose: { boneToWorld: (pig) => ({ x: pig.position.x, y: height, z: pig.position.z }) },
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  /** Pull the trigger; the newest round in the air, if the press loosed one. */
  const fire = (skill: number, x = 0, z = 0, heading = 0, id = 1): Shot | undefined => {
    const shooter = pigAt(x, z, id, heading)
    shooter.holding = skill
    expect(bullets.fire(shooter, 0)).toBe(true)
    const live = bullets.live()
    return live[live.length - 1]
  }
  /** …one that does. */
  const fired = (skill: number, x = 0, z = 0, heading = 0, id = 1): Shot => {
    const shot = fire(skill, x, z, heading, id)
    if (shot === undefined) throw new Error(`skill ${skill} loosed nothing on the press`)
    return shot
  }
  const landed = (): Extract<BattleEvent, { kind: 'shotLanded' }>[] =>
    events.filter((event): event is Extract<BattleEvent, { kind: 'shotLanded' }> => event.kind === 'shotLanded')
  return { bullets, events, fire, fired, landed }
}

test('R1 the 15 ROCKET in flight veers away and up, and flies on in a straight line', { tag: '@nodata' }, () => {
  const { bullets, fired, landed } = gunRig(-160)
  const shot = fired(ROCKET)
  const before = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
  bullets.blasted(sweep({ x: shot.x - 256, y: shot.y, z: shot.z }))
  // exe: weapons/fire/blast-push-projectile.md § A missile in flight — a
  // grenade's burst 256 to its side at its own height: +70.4 sideways and
  // +140.8 up a frame, added to its own.
  expect(pushAt(256)).toBeCloseTo(70.4, 1)
  expect(perFrame(shot.vx - before.vx)).toBeCloseTo(pushAt(256), 9)
  expect(perFrame(shot.vy - before.vy)).toBeCloseTo(-2 * pushAt(256), 9)
  expect(perFrame(shot.vz - before.vz)).toBeCloseTo(0, 9)
  // …a path that push makes on a round flying level at 299 a frame
  // (weapons/fire/gauge.md, 0x493eec and 0x432159): the note's "13.2° aside
  // and 24.6° up", which it rounds from atan(70.4 / 299) = 13.25° and
  // atan(140.8 / |(299, 70.4)|) = 24.62°.
  const degrees = (radians: number): number => (radians * 180) / Math.PI
  expect(perFrame(before.vz)).toBeCloseTo(299, 9)
  expect(degrees(Math.atan2(shot.vx, shot.vz))).toBeCloseTo(degrees(Math.atan2(pushAt(256), 299)), 9)
  expect(degrees(Math.atan2(shot.vx, shot.vz))).toBeCloseTo(13.25, 2)
  expect(degrees(Math.atan2(-shot.vy, Math.hypot(shot.vx, shot.vz)))).toBeCloseTo(24.6, 1)
  // exe: row +0x24 is 0 (0x4C2784) — no gravity — and state 2 sets no
  // velocity: it keeps v + Δv for good, and does not go off (0x43849B).
  const velocity = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
  for (let step = 0; step < 25; step++) bullets.update(1 / 60)
  expect(landed()).toHaveLength(0)
  expect(bullets.live()).toContain(shot)
  expect(shot.vx).toBe(velocity.vx)
  expect(shot.vy).toBe(velocity.vy)
  expect(shot.vz).toBe(velocity.vz)
})

test('R1 a gas cloud shoves no rocket', { tag: '@nodata' }, () => {
  const { bullets, fired } = gunRig(-160)
  const shot = fired(ROCKET)
  const before = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
  // exe: 0x40A30E — no push for the gases' phantom.
  bullets.blasted(sweep({ x: shot.x - 256, y: shot.y, z: shot.z }, POISON_CLOUD))
  expect({ vx: shot.vx, vy: shot.vy, vz: shot.vz }).toEqual(before)
})

test('R2 the explosion-proof kinds are the exe\'s list', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md § The projectile's body — bit 1 of
  // `[body+0x44]` for kinds 0, 2, 3, 11, 21, 22, 33, 38, 48 and 50 only (the
  // compares 0x4322D3..0x432302), which the sweep skips (0x406A44, 0x40A11B).
  // The compares name 22, but the exe never builds one (0x431F00).
  expect([...BLAST_PROOF].sort((a, b) => a - b)).toEqual([0, 2, 3, 11, 21, 22, 33, 38, 48, 50])
})

test('R2 a blast neither sets off nor moves an airburst shell, a sub-shell, a bomblet or a bomb', { tag: '@nodata' }, () => {
  // exe: 0x406A44, 0x40A11B — the airburst (kind 0), the tank's airburst
  // (48), the sub-shell (11), the cluster's bomblet (33) and the air strike's
  // bomb (2) are not reached: no push, no contact.
  for (const skill of [AIRBURST, TANK_AIRBURST, SUB_SHELL, BOMBLET, AIRSHIP_BOMB]) {
    const row = lobOf(skill)
    if (row === null) throw new Error(`skill ${skill} has no row`)
    expect(BLAST_PROOF.has(row.kind)).toBe(true)
    const { lobs, events, one } = lobRig()
    const shot = one(skill, { x: 0, y: -2000, z: 0 }, { vx: 0, vy: 0, vz: 100 })
    lobs.blasted(sweep({ x: -256, y: shot.y, z: 0 }))
    expect(shot.vx).toBe(0)
    expect(shot.vy).toBe(0)
    expect(perFrame(shot.vz)).toBeCloseTo(100, 9)
    expect(lobs.all()).toEqual([shot])
    expect(events).toHaveLength(0)
  }
})

/** The first round a press of `skill` looses: a single shot at once, a burst's
 * after its wind-up (lib/game/projectile.ts, `cadence`). */
const firstRound = (rig: ReturnType<typeof gunRig>, skill: number): Shot => {
  const shot = rig.fire(skill)
  if (shot !== undefined) return shot
  for (let frame = 0; frame < 30 && rig.bullets.live().length === 0; frame++) rig.bullets.update(FRAME_SECONDS)
  const live = rig.bullets.live()
  if (live.length === 0) throw new Error(`skill ${skill} loosed no round`)
  return live[0]
}

/** A TNT's blast (kind 53's row): radius 2048, force 5200
 * (`weapons/fire/blast-push-projectile.md` § The push, the rows table). */
const TNT_BLAST = { radius: 2048, force: 5200 }

test('#626 R1 a blast never reaches a gun\'s round, the HMG\'s or a dart in flight', { tag: '@nodata' }, () => {
  // The rifle's round (kind 13), the pillbox HMG's (44), the medic dart (36)
  // and the tranquilliser dart (54).
  for (const skill of [RIFLE, PILLBOX_HMG, MEDIC_DART, TRANQUILLISER_DART]) {
    const row = projectileOf(skill)
    if (row === null) throw new Error(`skill ${skill} has no row`)
    // exe: weapons/fire/collider-by-kind.md, 0x432243 — kinds 12..19, 36, 44
    // and 54 are the null point.
    expect(isNullPoint(row.kind)).toBe(true)
    for (const blast of [{ radius: RADIUS, force: FORCE }, TNT_BLAST]) {
      // exe: weapons/fire/blast-push-projectile.md § A gun's round, a dart and
      // a flame, 0x408AF7 — the blast's move has length zero, both roots of
      // the point's swept test are 0, and `0 < 0` fails: no hit, no contact,
      // no push, measured at 0, 1, 16, R/2 and R − 1 from the burst.
      for (const across of [0, 1, 16, blast.radius / 2, blast.radius - 1]) {
        const rig = gunRig(-160)
        const shot = firstRound(rig, skill)
        const before = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
        const burst: Sweep = { at: { x: shot.x - across, y: shot.y, z: shot.z }, effect: LOB_EFFECT_ID, ...blast }
        expect(shoveRound(burst, shot)).toBe(false)
        rig.bullets.blasted(burst)
        expect({ vx: shot.vx, vy: shot.vy, vz: shot.vz }).toEqual(before)
        expect(rig.landed()).toHaveLength(0)
      }
    }
  }
})

test('#626 R2 a flame within the blast\'s radius and 64 is pushed once and flies on straight', { tag: '@nodata' }, () => {
  // 14 FLAME THROWER (kind 23) and the pillbox's 46 FLAME THROWER (kind 45).
  for (const skill of [FLAME_THROWER, PILLBOX_FLAME]) {
    const row = projectileOf(skill)
    if (row === null) throw new Error(`skill ${skill} has no row`)
    // exe: weapons/fire/collider-by-kind.md, 0x4322AE — kinds 23 and 45 are a
    // sphere of 64, `[shape+0xC]` 64.
    expect(isNullPoint(row.kind)).toBe(false)
    expect(colliderRadius(row.kind)).toBe(64)
    // exe: weapons/fire/blast-push-projectile.md § A gun's round, a dart and
    // a flame — a flame's sphere is met out to R + 64, strictly
    // (blast-push-round.py § 5): pushed at R + 63, not at R + 65.
    for (const [across, reached] of [
      [RADIUS + 63, true],
      [RADIUS + 65, false]
    ] as const) {
      const rig = gunRig(-160)
      const shot = firstRound(rig, skill)
      const before = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
      rig.bullets.blasted(sweep({ x: shot.x - across, y: shot.y, z: shot.z }))
      if (!reached) {
        expect({ vx: shot.vx, vy: shot.vy, vz: shot.vz }).toEqual(before)
        continue
      }
      // exe: 0x40A500 over the mass 30 (0x4321D7), added once
      // (0x40A41A..0x40A468): away from the burst by `F · (1 − 3d / 4R)` / 30,
      // up by twice it. Y-down: up is −y.
      expect(perFrame(shot.vx - before.vx)).toBeCloseTo(pushAt(across), 9)
      expect(perFrame(shot.vy - before.vy)).toBeCloseTo(-2 * pushAt(across), 9)
      expect(perFrame(shot.vz - before.vz)).toBeCloseTo(0, 9)
      // exe: row +0x24 is 0 (0x4C23EC, 0x4C275C) — no gravity — and state 2
      // sets no velocity (0x436150); the handler does nothing with the blast
      // (0x4383E6 → 0x438462 → 0x438495): it keeps v + Δv, a straight line,
      // and does not go out on the blast.
      const velocity = { vx: shot.vx, vy: shot.vy, vz: shot.vz }
      const from = { x: shot.x, y: shot.y, z: shot.z }
      for (let step = 0; step < 6; step++) rig.bullets.update(1 / 60)
      expect(rig.bullets.live()).toContain(shot)
      expect({ vx: shot.vx, vy: shot.vy, vz: shot.vz }).toEqual(velocity)
      const moved = { x: shot.x - from.x, y: shot.y - from.y, z: shot.z - from.z }
      expect(moved.x / velocity.vx).toBeCloseTo(moved.y / velocity.vy, 9)
      expect(moved.x / velocity.vx).toBeCloseTo(moved.z / velocity.vz, 9)
    }
  }
})

/** Fly every round until the guns are done. */
const flyOut = (bullets: ReturnType<typeof createBullets>): void => {
  for (let step = 0; step < 600 && bullets.busy(); step++) bullets.update(1 / 60)
}

test('R3 a gun\'s round that touches a laid mine ends there, and the mine stays', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md § Meeting another projectile —
  // 0x438429: own kind 12..19, 21, 22, 23, 36, 44, 45, 54 touching kinds
  // 38..41 → state 6 (0x43845C). The arm takes 22, but the exe never builds
  // one (0x431F00).
  expect([...ENDS_ON_A_MINE].sort((a, b) => a - b)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 44, 45, 54])
  // exe: weapons/projectile-contacts.md § The projectile's body, 0x432243 —
  // the guns' rounds, the darts and the HMG's are the null point, met as a
  // point (movement/collision-box.md § Box and point, 0x403ED0). The flames,
  // kinds 23 and 45, are spheres of 64 (0x4322AE): unit/flameOnMine.spec.ts;
  // the droplet, kind 21, a sphere of 128 (0x432232): unit/droplet.spec.ts.
  expect([...ENDS_ON_A_MINE].filter(isNullPoint).sort((a, b) => a - b)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 36, 44, 54])
  // exe: weapons/fire/collider-by-kind.md — kinds 38..41 a box of 64, 32 a
  // side from its centre; weapons/laid-charge-rest.md, 0x437FA5..0x438048 —
  // seated with its centre half its height over the ground, so its top is 64
  // of the exe's heights up.
  expect(MINE_HALF).toBe(32)
  const mine: Point = { x: 0, y: 0, z: 1024 }
  const laid = [mine]
  // Level, a hair under the box's top.
  const { bullets, fire, landed } = gunRig(-fromExeY(64) + 1, laid)
  fire(RIFLE)
  flyOut(bullets)
  const ends = landed()
  expect(ends).toHaveLength(1)
  expect(ends[0].hit).toBe('hard')
  // exe: movement/collision-box.md § Box and point — it meets the box when
  // its centre is inside it or on a face: in the box, just past its near face.
  expect(ends[0].at.z).toBeGreaterThanOrEqual(mine.z - MINE_HALF)
  expect(ends[0].at.z).toBeLessThan(mine.z + MINE_HALF)
  // exe: the mine's own handler does nothing to the round (0x438401 →
  // 0x438462): it stays.
  expect(laid).toEqual([mine])
})

test('R3 a round over a laid mine\'s box, and a rocket into it, fly on', { tag: '@nodata' }, () => {
  const mine: Point = { x: 0, y: 0, z: 1024 }
  // A hair over the box's top, in the exe's doubled heights (lib/game/terrain.ts).
  const over = gunRig(-fromExeY(64) - 1, [mine])
  over.fire(RIFLE)
  flyOut(over.bullets)
  // It flies on over the mine and comes down far past it (lib/game/roundFlight.ts).
  const [end] = over.landed()
  expect(over.landed()).toHaveLength(1)
  expect(end.at.z).toBeGreaterThan(8000)
  // exe: 0x438429 — kind 46 is not on the list: the rocket's handler goes on
  // to nothing (0x438462).
  const rocket = gunRig(-fromExeY(64) + 1, [mine])
  const shot = rocket.fired(ROCKET)
  for (let step = 0; step < 60; step++) rocket.bullets.update(1 / 60)
  expect(rocket.landed()).toHaveLength(0)
  expect(shot.z).toBeGreaterThan(mine.z + MINE_HALF)
})

test('R3 two bullets meet in flight and pass through each other', { tag: '@nodata' }, () => {
  // exe: movement/pairing.md, 0x4073C2..0x4073DE and 0x406F43 — two disabled
  // shapes, the guns' null points, are never paired.
  const { bullets, fired, landed } = gunRig(-160)
  const one = fired(RIFLE, 0, 0, 0, 1)
  const other = fired(RIFLE, 0, 2000, Math.PI, 2)
  flyOut(bullets)
  const ends = landed()
  expect(ends).toHaveLength(2)
  // Each flew on past where the other was met, for its whole life of 30 frames
  // at 299 and the fall after it (lib/game/roundFlight.ts).
  expect(one.z).toBeGreaterThan(8000)
  expect(other.z).toBeLessThan(2000 - 8000)
})
