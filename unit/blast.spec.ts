// PHASE 002 (domain) — WHERE a blast throws a pig. Pure, no Electron.
//
// The exe's force builder, one routine for every body a blast's sweep reaches
// (weapons/fire/blast-push-projectile.md § The push, 0x40A500): a push of
// strength M = F · (1 − 3d/4R) from the burst to the body's centre, across
// along the bearing from the burst, and UP by 2M whatever the bearing — the
// vertical is replaced, not the bearing's own vertical doubled (0x40A82A) —
// all over the pig's mass of 30 (lib/game/blast.ts `burst`, `blastThrow`). It
// replaces the stand-in play had shaped (the 45° knock past the footprint,
// straight up or down inside it), which the issue retires (#223).
//
// The worlds here are synthetic — a squad with a measured body, no terrain —
// because what is pinned is the GEOMETRY of the launch, not the flight; the
// flight itself is e2e/002/tumble.spec.ts's, on CAMP's own minefield.

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import { fromExeSpeed } from '../src/lib/game/ballistics'
import type { Velocity } from '../src/lib/game/tumble'
import { blastReach } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createBus } from '../src/lib/game/events'

/** A body with a real waist: the centre of gravity stands 100 above the
 * soles, the way a measured pig's does (lib/game/body.ts). */
const BODY = { footOffset: 100, crownRise: 80 }

// A GRENADE's own row: thirty points over 1024, thrown with its FORCE of
// 2600 (lib/game/blast.ts — the throw is the force's, not the damage's).
const GRENADE_FORCE = 2600
/** …and its radius, the row's +0x04: the phantom's `R`. */
const GRENADE_RADIUS = 1024
const CHARGE = { damage: 30 * DAMAGE_UNIT, reach: blastReach(GRENADE_RADIUS), force: GRENADE_FORCE }

/** A velocity in the exe's own unit, a distance a frame, game space (up −y). */
const perFrame = (v: Velocity): Velocity => ({
  vx: v.vx / fromExeSpeed(1),
  vy: v.vy / fromExeSpeed(1),
  vz: v.vz / fromExeSpeed(1)
})

/**
 * The push's strength on a body whose centre is `d` from the burst, over a
 * pig's mass, a distance a frame. exe: weapons/fire/blast-push-projectile.md,
 * 0x40A726..0x40A7D5 — `M = F − 3·F·d / 4R`, from the burst itself with no
 * core; over a pig's mass of 30 (weapons/fire/phantom-sweep.md, 0x40A500).
 */
const strengthAt = (d: number): number => (GRENADE_FORCE / 30) * (1 - (3 * d) / (4 * GRENADE_RADIUS))

/**
 * One pig standing at the origin (soles at y = 0, centre at y = −100), a
 * burst at `at`, and the velocity the blast handed it, a distance a frame —
 * null when the blast never threw it at all.
 */
function thrown(at: { x: number; y: number; z: number }): Velocity | null {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: 0, z: 0, y: 0, body: BODY }]
  })
  const pig = game.currentPig
  let velocity: Velocity | null = null
  burst(
    at,
    CHARGE,
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      fling: (_flung, given) => {
        velocity = perFrame(given)
      }
    },
    createBus().emit
  )
  return velocity
}

/** The throw the exe gives a body centred `off` from the burst (body − burst,
 * game space): across `off` made a unit line times M, up 2M. exe:
 * weapons/fire/blast-push-projectile.md, 0x40A7DC..0x40A861. */
function expectExeThrow(v: Velocity | null, off: { x: number; y: number; z: number }): void {
  expect(v, 'the blast threw nobody').not.toBeNull()
  if (v === null) return
  const d = Math.hypot(off.x, off.y, off.z)
  const m = strengthAt(d)
  // Up is −y: the vertical is a flat 2M whatever the bearing (0x40A82A..0x40A83A).
  expect(v.vy).toBeCloseTo(-2 * m, 6)
  // …and across is the bearing's own part of M (0x40A7DC..0x40A81F).
  expect(v.vx).toBeCloseTo((off.x / d) * m, 6)
  expect(v.vz).toBeCloseTo((off.z / d) * m, 6)
}

test('R1: a blast throws a pig up at twice its push, whatever the bearing', { tag: '@nodata' }, () => {
  // Beside the body, level with its centre, on the ground short of it, above
  // it and off to one side, and on a diagonal bearing: each is thrown up by 2M
  // and across by M along the bearing from the burst.
  // exe: weapons/fire/blast-push-projectile.md, 0x40A500, 0x40A82A.
  const centre = -BODY.footOffset
  for (const at of [
    { x: -300, y: centre, z: 0 },
    { x: -300, y: 0, z: 0 },
    { x: -120, y: 0, z: 0 },
    { x: -100, y: -400, z: 0 },
    { x: 200, y: centre - 150, z: -350 }
  ]) {
    const v = thrown(at)
    expectExeThrow(v, { x: 0 - at.x, y: centre - at.y, z: 0 - at.z })
    // Never down, from any side.
    expect(v === null ? 0 : v.vy).toBeLessThan(0)
  }
})

test('R1: the push the exe itself gives at three bearings, over a pig\'s mass', { tag: '@nodata' }, () => {
  // The note's worked table for F 2600, R 1024, run on the exe's own code
  // (weapons/fire/blast-push-projectile.md § The push, the push before the
  // mass, agreeing within 6·10⁻⁴ of F): 512 across, level → (1624, 3250, 0);
  // 512 straight below the burst → (0, 3250, 0); 362 across, 362 below →
  // (1149, 3250, 0). Over the pig's mass of 30, and up is −y here.
  const centre = -BODY.footOffset
  const cases = [
    { at: { x: -512, y: centre, z: 0 }, push: { across: 1624, up: 3250 } },
    { at: { x: 0, y: centre - 512, z: 0 }, push: { across: 0, up: 3250 } },
    { at: { x: -362, y: centre - 362, z: 0 }, push: { across: 1149, up: 3250 } }
  ]
  for (const { at, push } of cases) {
    const v = thrown(at)
    expect(v).not.toBeNull()
    if (v === null) continue
    expect(Math.abs(v.vx * 30 - push.across)).toBeLessThan(2)
    expect(Math.abs(-v.vy * 30 - push.up)).toBeLessThan(2)
    expect(Math.abs(v.vz)).toBeLessThan(1e-6)
  }
})

test('R1: a burst under the footprint still throws up at 2M, never down', { tag: '@nodata' }, () => {
  // Dead centre at the soles, and 50 off the axis on the ground: inside the
  // trotters' circle, where the remake's stand-in once chose up or down. The
  // exe has no such choice: up by 2M, across by the bearing's part of M.
  // exe: weapons/fire/blast-push-projectile.md, 0x40A82A..0x40A83A.
  const centre = -BODY.footOffset
  for (const at of [
    { x: 0, y: 0, z: 0 },
    { x: -50, y: 0, z: 0 }
  ]) {
    expectExeThrow(thrown(at), { x: 0 - at.x, y: centre - at.y, z: 0 - at.z })
  }
})

test('R1: a burst right over the body throws it UP, not down onto its behind', { tag: '@nodata' }, () => {
  // Dead overhead and 50 off the axis overhead: the vertical is still 2M up.
  // exe: weapons/fire/blast-push-projectile.md, 0x40A500 — "a body level with
  // the burst, or under it, is thrown up exactly as hard".
  const centre = -BODY.footOffset
  for (const at of [
    { x: 0, y: -400, z: 0 },
    { x: -50, y: -400, z: 0 }
  ]) {
    const v = thrown(at)
    expectExeThrow(v, { x: 0 - at.x, y: centre - at.y, z: 0 - at.z })
    expect(v === null ? 0 : v.vy).toBeLessThan(0)
  }
})

test('a burst AT the centre of gravity throws straight up with the whole force, twice over', { tag: '@nodata' }, () => {
  // Body − burst is nothing, so the direction is straight up and there is no
  // across; the falloff takes nothing at the burst itself.
  // exe: weapons/fire/blast-push-projectile.md, 0x40A5C0..0x40A629 (the
  // direction), 0x40A726..0x40A7D5 (the strength) — the note's "at the burst
  // itself (0, 5200, 0)" over the mass of 30.
  const v = thrown({ x: 0, y: -BODY.footOffset, z: 0 })
  expect(v).not.toBeNull()
  if (v === null) return
  expect(v.vy).toBeCloseTo((-2 * GRENADE_FORCE) / 30, 6)
  expect(Math.abs(v.vx)).toBeLessThan(1e-6)
  expect(Math.abs(v.vz)).toBeLessThan(1e-6)
})

test('the farther pig is thrown slower — the push rides the falloff', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby', 'Percy'] }],
    spawns: [
      { x: 0, z: 0, y: 0, body: BODY },
      { x: 900, z: 0, y: 0, body: BODY }
    ]
  })
  const pigs = game.players[0].pigs
  const ups = new Map<number, number>()
  burst(
    { x: 0, y: 0, z: 0 },
    CHARGE,
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      fling: (pig: Pig, v: Velocity) => ups.set(pig.id, -perFrame(v).vy)
    },
    createBus().emit
  )
  const [near, far] = pigs
  const nearUp = ups.get(near.id) ?? 0
  const farUp = ups.get(far.id) ?? 0
  // exe: weapons/fire/blast-push-projectile.md, 0x40A726..0x40A7D5 and
  // 0x40A82A — 2M up, M falling off from the burst.
  expect(nearUp).toBeCloseTo(2 * strengthAt(100), 6)
  expect(farUp).toBeCloseTo(2 * strengthAt(Math.hypot(900, 100)), 6)
  expect(farUp).toBeGreaterThan(0)
  expect(farUp).toBeLessThan(nearUp)
})

test('a blast\'s throw has NO CORE: it falls off from the burst itself', { tag: '@nodata' }, () => {
  // Each burst level with the body's centre, `d` out along −x, so the distance
  // to the centre is `d` exactly and the push's strength is the across part.
  // exe: weapons/fire/blast-push-projectile.md, 0x40A726..0x40A7D5 —
  // `M = F − 3·F·d / 4R`, R the row's 1024; over a pig's mass of 30
  // (weapons/fire/phantom-sweep.md, 0x40A500). The damage's 512 of full
  // points (weapons/fire/damage.md, 0x48CC33) is not in it.
  const strength = (d: number): number => {
    const v = thrown({ x: -d, y: -BODY.footOffset, z: 0 })
    return v === null ? 0 : -v.vy / 2
  }
  // At the burst itself, the whole 2600 / 30.
  expect(strength(0)).toBeCloseTo(2600 / 30, 6)
  // Inside the damage's core it already falls off: 78.2 at 133.5, where the
  // damage is still whole (the lob bench's case).
  expect(strength(133.5)).toBeCloseTo(78.2, 1)
  expect(strength(133.5)).toBeLessThan(2600 / 30)
  // At the row's radius, a quarter: 3d/4R is three quarters.
  expect(strength(GRENADE_RADIUS)).toBeCloseTo(2600 / 30 / 4, 6)
  // …and 16.7 at 1103, the last step inside the sweep's square (0x404200).
  expect(strength(1103)).toBeCloseTo(16.7, 1)
})

test('a blast of no force throws nobody, wherever the body stands', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, the force column — the gases carry 0,
  // and M = 0 · (1 − 3d/4R) is nothing at any distance, across and up.
  for (const d of [0, 133.5, 600]) {
    let flung = 0
    const game = new Game({
      players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
      spawns: [{ x: 0, z: 0, y: 0, body: BODY }]
    })
    const pig = game.currentPig
    burst(
      { x: -d, y: -BODY.footOffset, z: 0 },
      { ...CHARGE, force: 0 },
      {
        pigs: () => [pig],
        targets: [],
        present: () => true,
        training: false,
        fling: (_flung, given) => {
          if (Math.hypot(given.vx, given.vy, given.vz) > 0) flung++
        }
      },
      createBus().emit
    )
    expect(flung).toBe(0)
  }
})
