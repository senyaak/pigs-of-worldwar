// PHASE 002 (domain) — 15 ROCKET goes off on what it meets. Pure, no Electron.
//
// Read in `weapons/missiles/rows.md`, `weapons/missiles/destructors.md`,
// `weapons/missiles/contacts.md` § The ROCKET, kind 46 and
// `weapons/fire/damage.md` (the disasm repo): row 46 at 0x4C2760 is radius
// 1024, force 3900, damage 6400; any touch but water's or another shell's sets
// state 6 (0x437F31, 0x43847B), whose destructor arm 0x433344 puts down effect
// 0x4B with those three; the touch itself hurts nothing
// (0x47872F..0x478756, 0x4382EB..0x43831C) and plays nothing (0x438168,
// 0x438462). The repro of #629: it ended as a plain round, paying its 50 whole
// to the pig it touched and knocking it, with no blast at all.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { createBullets } from '../src/lib/game/bullets'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { Target } from '../src/lib/game/targets'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { ROCKET_EFFECT } from '../src/lib/game/effects'
import { GIB_BELOW } from '../src/lib/game/health'
import { terrain } from './fixture'
import { standInBox, standInField } from './standInBox'

/** exe: weapons/missiles/rows.md — skill 15's record +0x10 is id 434, kind 46. */
const ROCKET = 15
/** exe: weapons/missiles/destructors.md, 0x433388 — `push 0x4B`. */
const ROCKET_EFFECT_ID = 0x4b
/** exe: row 46 +0x04 (0x4C2764), handed 0x487AD0 at 0x433387 as the sphere. */
const ROCKET_RADIUS = 1024
/** exe: row 46 +0x08 (0x4C2768), handed 0x487AD0 at 0x433384. */
const ROCKET_FORCE = 3900
/** exe: row 46 +0x0C, 6400 in 128ths (0x4C276C, 0x433376): 50 points at the
 * centre — and a body inside the blast's core of 512 takes it whole
 * (weapons/fire/blast-range-and-rim.md). */
const CORE_POINTS = 50

const pigAt = (x: number, z: number, id: number, health = 100): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

const SHOOTER = 99

/** A rocketeer at the origin on flat open ground, its muzzle 160 up, firing
 * down +z at `aim` (4096ths, up-positive). Every throw the touch or the blast
 * makes is recorded apart. */
function fireRocket(
  victims: Pig[],
  aim: number,
  targets: Target[] = []
): { events: BattleEvent[]; knocked: Velocity[]; thrown: { pig: number; velocity: Velocity }[] } {
  const events: BattleEvent[] = []
  const knocked: Velocity[] = []
  const thrown: { pig: number; velocity: Velocity }[] = []
  const shooter = pigAt(0, 0, SHOOTER)
  shooter.holding = ROCKET
  const bullets = createBullets(
    {
      pigs: () => [shooter, ...victims],
      holds: createLaunchHolds(),
      targets,
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: standInField(targets),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5,
      knock: { moving: () => ({ vx: 0, vy: 0, vz: 0 }), fling: (_pig, velocity) => knocked.push(velocity) },
      blast: { fling: (pig, velocity) => thrown.push({ pig: pig.id, velocity }) }
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, aim)).toBe(true)
  for (let step = 0; step < 600 && bullets.busy(); step++) bullets.update(1 / 60)
  expect(bullets.live()).toHaveLength(0)
  return { events, knocked, thrown }
}

const blasts = (events: BattleEvent[]): Extract<BattleEvent, { kind: 'blasted' }>[] =>
  events.flatMap((one) => (one.kind === 'blasted' ? [one] : []))
const blows = (events: BattleEvent[], pig: number): number[] =>
  events.flatMap((one) => (one.kind === 'damaged' && one.pig === pig ? [one.amount] : []))

test('R1: a 15 ROCKET into a pig goes off in its blast, and the touch hurts nothing', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 1024, 1)
  const { events, knocked, thrown } = fireRocket([victim], 0)
  // exe: 0x43847B — the object contact sets state 6 on a pig; its destructor
  // 0x433344 puts down effect 0x4B with row 46's radius and force.
  const seen = blasts(events)
  expect(seen).toHaveLength(1)
  expect(seen[0].effect).toBe(ROCKET_EFFECT_ID)
  expect(seen[0].radius).toBe(ROCKET_RADIUS)
  expect(seen[0].force).toBe(ROCKET_FORCE)
  // …where it met the pig: at the near face of its box, on the round's line.
  expect(seen[0].at.x).toBeCloseTo(0, 6)
  expect(seen[0].at.y).toBeCloseTo(-160, 6)
  expect(seen[0].at.z).toBeGreaterThan(1024 - 200)
  expect(seen[0].at.z).toBeLessThan(1024)
  // …made whole: Detonate cuts each axis of the burst toward zero
  // (`weapons/fire/blast-push-projectile.md` § Where the blast is centred,
  // 0x4AE390 at 0x4328A1, the word at 0x4328A8).
  expect(Number.isInteger(seen[0].at.z)).toBe(true)
  // exe: 0x47872F..0x478756 — `Pig::HitByProjectile` refuses kind 0x2E, so the
  // touch pays nothing, knocks nothing and sets no face; the one blow is the
  // blast's, inside its core.
  expect(blows(events, victim.id)).toEqual([CORE_POINTS])
  expect(victim.health).toBe(100 - CORE_POINTS)
  expect(knocked).toHaveLength(0)
  expect(events.some((one) => one.kind === 'hit')).toBe(false)
  // …and the blast throws it, with row 46's force (weapons/fire/phantom-sweep.md):
  // the blast's throw, the only one it takes.
  expect(thrown.filter((one) => one.pig === victim.id)).toHaveLength(1)
  // exe: 0x438330 → byte 34 of 0x43856C is 6 → 0x438462: no sound from the
  // touch; the noise is the burst's (`ownSound`).
  const landed = events.flatMap((one) => (one.kind === 'shotLanded' ? [one] : []))
  expect(landed).toHaveLength(1)
  expect(landed[0].ownSound).toBe(true)
})

test('R1: a 15 ROCKET into the ground goes off there, and reaches only as far as its rim', { tag: '@nodata' }, () => {
  // 0x300 of 4096 down from 160 up: it meets the ground about 66 out.
  const near = pigAt(0, 400, 1)
  const far = pigAt(0, 2000, 2)
  const { events } = fireRocket([near, far], -0x300)
  // exe: 0x437F31 — the landscape contact sets state 6 for a round in state 2,
  // and 0x43804B → byte 34 of 0x4381C4 is 6 → 0x438168, no sound of its own.
  const seen = blasts(events)
  expect(seen).toHaveLength(1)
  expect(seen[0].effect).toBe(ROCKET_EFFECT_ID)
  expect(seen[0].at.y).toBeCloseTo(0, 6)
  expect(seen[0].at.z).toBeGreaterThan(0)
  expect(seen[0].at.z).toBeLessThan(150)
  // A pig 334 off is inside the core of 512: the row's 50 whole.
  expect(blows(events, near.id)).toEqual([CORE_POINTS])
  // exe: weapons/fire/blast-range-and-rim.md — the falloff's rim is radius +
  // the body − 512 past the core; a pig some 1930 off is far past it.
  expect(blows(events, far.id)).toEqual([])
  // …and the shooter 66 behind it is inside the core too: a blast spares
  // nobody in reach, its firer included (lib/game/blast.ts `burst`). Those two
  // are every blow: the touch of the ground hurt nobody.
  expect(blows(events, SHOOTER)).toEqual([CORE_POINTS])
  expect(events.filter((one) => one.kind === 'damaged')).toHaveLength(2)
})

test('R1: a 15 ROCKET into a dummy pays only its blast, not a round\'s 50 on top', { tag: '@nodata' }, () => {
  const dummy: Target = { id: 7, x: 0, y: -160, z: 1024, health: 200, fixed: false, atRest: true, healBack: null, structure: false, metal: false, bog: false, bodiless: false, bladed: false, box: standInBox({ x: 0, y: -160, z: 1024 }) }
  const { events } = fireRocket([], 0, [dummy])
  // exe: 0x4382EB..0x43831C — the other-body arm hands TakeDamage only to the
  // guns' kinds, not 0x2E; then 0x438330 → 0x438462 sets state 6. One blow,
  // the blast's, the dummy inside its core.
  expect(blasts(events)).toHaveLength(1)
  const struck = events.flatMap((one) => (one.kind === 'damaged' && one.pig === undefined ? [one.amount] : []))
  expect(struck).toEqual([CORE_POINTS])
  expect(dummy.health).toBe(200 - CORE_POINTS)
})

test('R1: the blast is credited to whoever fired the rocket', { tag: '@nodata' }, () => {
  // At the overkill's line already, so the blast's points take it past (exe:
  // damage/dying-body.md, 0x467CB1): the one kill a blow deals on the spot.
  const victim = pigAt(0, 1024, 1, GIB_BELOW)
  const { events } = fireRocket([victim], 0)
  // exe: the destructor's blast is the shooter's weapon as any other's is
  // (lib/game/blast.ts `burst`, `by`).
  const kills = events.flatMap((one) => (one.kind === 'killed' ? [one] : []))
  expect(kills).toHaveLength(1)
  expect(kills[0].pig).toBe(victim.id)
  expect(kills[0].by).toBe(SHOOTER)
})

test('R1: the burst is drawn as row 13, to the number', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 13 — the row at 0x4D692B through the scale table
  // at 0x4D6C88, read by id 0x4B; a stage's frame is its `when` + 1
  // (effects/stages.md, 0x48BC81). Its clouds A and B are off.
  expect(ROCKET_EFFECT).toMatchObject({ id: ROCKET_EFFECT_ID, kind: 13 })
  expect(ROCKET_EFFECT.clouds).toBeUndefined()
  // G when 0: radius 8, growth 85, drift -3, width 0, spread 21, step 4, 15,2,0;
  // F when 2: 2, 75, -2, 6, 25, 4, 15,7,0; H when 5: 2, 70, -2, 0, 30, 4,
  // 15,10,5 — every lift 0.
  expect(ROCKET_EFFECT.rings).toEqual([
    { at: 1, radius: 8, growth: 85, drift: -3, width: 0, spread: 21, step: 4, colour: [15, 2, 0], lift: 0 },
    { at: 3, radius: 2, growth: 75, drift: -2, width: 6, spread: 25, step: 4, colour: [15, 7, 0], lift: 0 },
    { at: 6, radius: 2, growth: 70, drift: -2, width: 0, spread: 30, step: 4, colour: [15, 10, 5], lift: 0 }
  ])
  // I when 0: 6, up 0, out 0, jitter 25, gravity 0, step 5, in 0x48c160's grey
  // 0x4210 (effects/burst.md); K: 4, jitter 30, step 7, colour 12,9,0 out of the
  // row; L: 3, jitter 15, step 10, colour 16,16,16 out of the row.
  const still = { at: 1, out: 0, up: 0, gravity: 0 }
  expect(ROCKET_EFFECT.bursts).toEqual([
    { ...still, count: 6, colour: [16, 16, 16], jitter: 25, step: 5, size: 4, growth: 10, brightness: 13 },
    { ...still, count: 4, colour: [12, 9, 0], jitter: 30, step: 7, size: 7, growth: -4, brightness: 20 },
    { ...still, count: 3, colour: [16, 16, 16], jitter: 15, step: 10, size: 5, growth: -4, brightness: 16 }
  ])
})

test('R1: the field draws 0x4B with row 13, not the grenade\'s row 0', { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.blast({ x: 0, y: 0, z: 0 }, ROCKET_EFFECT_ID)
  field.update(FRAME_SECONDS)
  // exe: effects/rows.md, § Row 13 — frame 1 is G's ring and the I, K and L
  // bursts, thirteen in all, and no fireball (row 0 would be 70 fire sprites
  // and no ring).
  expect(field.rings()).toBe(1)
  expect(field.smoke()).toBe(13)
  expect(field.fire()).toBe(0)
})
