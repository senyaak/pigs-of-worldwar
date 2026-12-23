// PHASE 002 (domain) — a bullet SHOVES the body it hits. Pure, no Electron.
//
// Read, not ruled (2026-08-24): `Pig::HitByProjectile` (0x478710) ends every
// bullet path in `0x4A9260(0x30, [proj+0x90], [proj+0x94], 0)` — ADD 48 units
// a frame along the projectile's own pitch and bearing — and knocks the body
// down (state 5, clip 39) unless it is already falling. The one gate is the
// body being GONE (state 8). `SHOT_SHOVE` in lib/game/bullets.ts carries the
// whole derivation.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { createBullets, SHOT_SHOVE } from '../src/lib/game/bullets'
import { createFreeze } from '../src/lib/game/freeze'
import type { Freeze } from '../src/lib/game/freeze'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { GIB_BELOW, isDead, hurtPig } from '../src/lib/game/health'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { heldRig } from './launchHoldFixture'

const RIFLE = 7
const RIFLE_BURST = 8
const MACHINE_GUN = 9
const HEAVY_M_GUN = 10
const SHOTGUN = 12
const SUPER_SHOTGUN = 13
const FLAME_THROWER = 14
const MEDIC_DART = 17
const TRANQUILLISER_DART = 18

/** A body at rest. */
const STILL: Velocity = { vx: 0, vy: 0, vz: 0 }

const pigAt = (x: number, z: number, id = 1, health = 100): Pig =>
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

/** A rifleman at the origin, a victim a tile down +z, flat open ground. The
 * muzzle is answered directly — the pose port is a spec's to answer. */
function range(
  victim: Pig,
  onKilled?: (events: BattleEvent[]) => void,
  skill = RIFLE
): { fire: () => void; flung: { pig: number; velocity: Velocity }[]; events: BattleEvent[]; freeze: Freeze } {
  const events: BattleEvent[] = []
  /** The FREEZE bit, announcing into the same list (lib/game/freeze.ts). */
  const freeze = createFreeze((event) => events.push(event), () => 0, false)
  const flung: { pig: number; velocity: Velocity }[] = []
  /** The body's flight as the last throw left it: nothing steps it here, so the
   * pellets of one volley, which land with no frame between them, find the speed
   * the one before them gave. */
  const flight = new Map<number, Velocity>()
  const shooter = pigAt(0, 0, 99)
  shooter.holding = skill
  const from = { x: 0, y: -160, z: 0 }
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => from },
      // 0.5 rolls a jitter of exactly ZERO (`floor(0.5·32) − 16`), so every
      // pellet flies the sights' own line and the counts below are exact.
      random: () => 0.5,
      freeze,
      knock: {
        moving: (pig) => flight.get(pig.id) ?? STILL,
        fling: (pig, velocity) => {
          flight.set(pig.id, velocity)
          flung.push({ pig: pig.id, velocity })
        }
      }
    },
    (event) => {
      events.push(event)
      if (event.kind === 'killed') onKilled?.(events)
    }
  )
  return {
    fire: () => {
      expect(bullets.fire(shooter, 0)).toBe(true)
      for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
    },
    flung,
    events,
    freeze
  }
}

test('a hit knocks the body along the bullet\'s own line, at the exe\'s 0x30', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512)
  const { fire, flung, events } = range(victim)
  fire()
  expect(events.some((one) => one.kind === 'damaged')).toBe(true)
  expect(flung).toHaveLength(1)
  const { vx, vy, vz } = flung[0].velocity
  // exe: weapons/fire/hit-by-projectile.md, 0x478AA1 — 0x4A9260(0x30,
  // [proj+0x90], [proj+0x94], 0): 48 a frame (0x478A9D) along the projectile's
  // own launch pitch and bearing. This round is fired level (aim 0) down +z, so
  // the knock is level down +z, with nothing up.
  expect(vz).toBeCloseTo(SHOT_SHOVE, 5)
  expect(vy).toBeCloseTo(0, 5)
  expect(vx).toBeCloseTo(0, 5)
})

test('a round fired upwards knocks along its own pitch', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512)
  // An eighth of a quarter turn up (aim in 4096ths, lib/game/aim.ts): shallow
  // enough that the climbing round still meets the body a tile away.
  const flung: Velocity[] = []
  const shooter = pigAt(0, 0, 99)
  shooter.holding = RIFLE
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5,
      knock: { moving: () => STILL, fling: (_pig, velocity) => flung.push(velocity) }
    },
    () => {}
  )
  const PITCH = 0x80
  expect(bullets.fire(shooter, PITCH)).toBe(true)
  for (let step = 0; step < 600 && flung.length === 0; step++) bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
  expect(flung).toHaveLength(1)
  // exe: weapons/fire/hit-by-projectile.md, 0x478AA1 — the add is along the
  // projectile's launch pitch [proj+0x90] as well as its bearing: 48 a frame,
  // 0x80 of 4096 up (game space, up is −y), down +z.
  const angle = (PITCH / 4096) * 2 * Math.PI
  expect(flung[0].vz).toBeCloseTo(SHOT_SHOVE * Math.cos(angle), 5)
  expect(flung[0].vy).toBeCloseTo(-SHOT_SHOVE * Math.sin(angle), 5)
  expect(flung[0].vx).toBeCloseTo(0, 5)
})

test('the shotgun looses ten pellets — the first prepays five, one report, a soft shove', { tag: '@nodata' }, () => {
  // Skill 12 is the SHOTGUN (gtext 108 — the old "RIFLE BELL" was the
  // icon's name), and every number here is the exe's, re-read TWICE on
  // play's challenges ("точно 1 только летит?", then "а не 15 + 3*5?"):
  // the fire arm at 0x47a776 LOOPS ten `new`+init pairs per press with a
  // ±16 jitter on both angles, and the hit handler's first hit deals ×5
  // (byte map 0x478B18 → `mov edi,5`) PREPAYING pellets 2..5 — absorbed,
  // no damage, still shoving — while pellets 6..10 each pay their own 3
  // (`cmp eax,edi; jl` at 0x478891 skips the damage only while the
  // counter is under five). Point-blank into one pig: 15 + 3×5 = 30.
  const victim = pigAt(0, 512)
  const { fire, flung, events } = range(victim, undefined, SHOTGUN)
  fire()
  const amounts = events.flatMap((one) => (one.kind === 'damaged' ? [one.amount] : []))
  expect(amounts).toEqual([15, 3, 3, 3, 3, 3])
  expect(victim.health).toBe(100 - 30)
  // ONE press is ONE report, however many pellets leave.
  expect(events.filter((one) => one.kind === 'fired')).toHaveLength(1)
  // Every pellet stops in the body and knocks it — the four ABSORBED ones
  // included — and the adds STACK, because the exe's 0x4A9260 is an ADD:
  // each pellet puts its 6 (0x478A99) on top of the speed the one before it
  // gave, with no frame between them to change it, so the last one leaves the
  // pig with the full 60 — half again a rifle bullet's 48, and still under the
  // knife's 125, which is the exe's own ladder ("нож сильнее чем дробовик" is
  // the read, not a bug).
  expect(flung).toHaveLength(10)
  const first = flung[0].velocity
  expect(Math.hypot(first.vx, first.vy, first.vz)).toBeCloseTo(fromExeSpeed(6), 5)
  const last = flung[9].velocity
  expect(Math.hypot(last.vx, last.vy, last.vz)).toBeCloseTo(fromExeSpeed(60), 5)
  // exe: 0x478AA1 — along the pellets' own line ([proj+0x90], [proj+0x94]),
  // which with the jitter rolled to zero here is the level aim down +z.
  expect(last.vz).toBeCloseTo(fromExeSpeed(60), 5)
  expect(last.vy).toBeCloseTo(0, 5)
})

test('the super shotgun knocks 48 a pellet — the 6 is the shotgun\'s alone', { tag: '@nodata' }, () => {
  // Skill 13 throws kind 0x13 (weapons/fire/projectile-class.md). Its ten
  // pellets land like the shotgun's, but the knock is not the shotgun's.
  const victim = pigAt(0, 512)
  const { fire, flung } = range(victim, undefined, SUPER_SHOTGUN)
  fire()
  expect(flung).toHaveLength(10)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A92 — `cmp ebp, 0x12` picks
  // the 6 for kind 0x12 ALONE; kind 0x13 falls to the literal 0x30 at
  // 0x478A9D, 48 a pellet. 0x4A9260 is an ADD, so ten pellets stack to 480.
  const speeds = flung.map(({ velocity: { vx, vy, vz } }) => Math.hypot(vx, vy, vz))
  speeds.forEach((speed, pellet) => expect(speed).toBeCloseTo(fromExeSpeed(48 * (pellet + 1)), 5))
  expect(speeds[9]).toBeCloseTo(fromExeSpeed(480), 5)
})

/** Four updates to the exe's frame (lib/game/ballistics.ts `FRAME_SECONDS`),
 * so the frame a round goes off on is read off the update count. */
const STEPS_A_FRAME = 4

/** One press of a burst gun at a victim a tile down +z, stepped until the gun
 * is done: the exe frame each round went off on, the frames the burst made its
 * own noise on, the damage each round did, and the knocks — the victim is not moved by them, so every round lands.
 * `health` is enough to live through the whole burst. */
function burstAt(
  skill: number,
  health = 100
): { frames: number[]; noises: number[]; amounts: number[]; flung: number; victim: Pig } {
  const victim = pigAt(0, 512, 1, health)
  const events: BattleEvent[] = []
  let flung = 0
  let step = 0
  const frames: number[] = []
  const noises: number[] = []
  const shooter = pigAt(0, 0, 99)
  shooter.holding = skill
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5,
      knock: { moving: () => STILL, fling: () => flung++ }
    },
    (event) => {
      events.push(event)
      if (event.kind === 'fired') frames.push(step / STEPS_A_FRAME)
      if (event.kind === 'burstNoise') noises.push(step / STEPS_A_FRAME)
    }
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (step = 1; step < 600 && bullets.busy(); step++) bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
  expect(bullets.busy()).toBe(false)
  const amounts = events.flatMap((one) => (one.kind === 'damaged' ? [one.amount] : []))
  return { frames, noises, amounts, flung, victim }
}

test('8 RIFLE BURST: one press, three rounds ten frames apart, 15 each', { tag: '@nodata' }, () => {
  const { frames, amounts, flung, victim } = burstAt(RIFLE_BURST)
  // exe: weapons/fire/burst.md, 0x479C97 — a round when the count is a multiple
  // of 10 (0x479BFD), from frame 0, through the last frame 20 (0x479C02); each
  // round a whole call of the fire routine, its own report (0x47A41F).
  expect(frames).toEqual([0, 10, 20])
  // exe: weapons/fire/burst.md — kind 0x0E has `edi` 1, so the first-hit rule is
  // not this gun's and each round pays the row's 15 (+0x0C 1920,
  // weapons/fire/damage.md).
  expect(amounts).toEqual([15, 15, 15])
  expect(victim.health).toBe(100 - 45)
  // exe: weapons/fire/hit-by-projectile.md, 0x478AA1 — every landing round knocks.
  expect(flung).toBe(3)
})

test('9 MACHINE GUN: a twenty-frame wind-up, then eleven rounds, the first ×5', { tag: '@nodata' }, () => {
  const { frames, amounts, flung, victim } = burstAt(MACHINE_GUN)
  // exe: weapons/fire/burst.md, 0x479CC7 — a round when the count is a multiple
  // of 4 (0x479C1A) and at least 20 (0x479CD6), through the last frame 60
  // (0x479C1F): nothing at the press, then 20, 24 .. 60, each its own report
  // (0x47A5BD).
  expect(frames).toEqual([20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60])
  // exe: weapons/fire/burst.md — kind 0x10 has `edi` 5 (byte map 0x478B18) and
  // the burst runs on one hit counter: the first round 4 × 5 (0x47882F), rounds
  // 2..5 absorbed (0x478893), the six after pay the row's 4 (0x4788AC).
  expect(amounts).toEqual([20, 4, 4, 4, 4, 4, 4])
  expect(victim.health).toBe(100 - 44)
  // exe: weapons/fire/hit-by-projectile.md, 0x47896A / 0x478AA1 — absorbed rounds
  // still count and still knock.
  expect(flung).toBe(11)
})

test('10 HEAVY M-GUN: the machine gun\'s wind-up and eleven rounds, the first ×5', { tag: '@nodata' }, () => {
  const { frames, noises, amounts, flung, victim } = burstAt(HEAVY_M_GUN)
  // exe: weapons/fire/burst.md, 0x479CC7 — 10 takes 9's set-up arm 0x479C09 (byte
  // map 0x479EF8): a round when the count is a multiple of 4 (0x479C1A) and at
  // least 20 (0x479CD6), through the last frame 60 (0x479C1F); each round one
  // projectile (fire arm 0x47A67D).
  expect(frames).toEqual([20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60])
  // exe: weapons/fire/burst.md, 0x479D0C — the burst's own sound is for 14 and 46
  // only; 10's noise is its rounds' reports (0x47A6B2).
  expect(noises).toEqual([])
  // exe: weapons/fire/burst.md — kind 0x11 has `edi` 5 (byte map 0x478B18) on one
  // hit counter: the first round 8 × 5 (0x47882F), rounds 2..5 absorbed
  // (0x478893), the six after pay the row's 8 (0x4788AC; +0x0C 1024,
  // weapons/fire/damage.md).
  expect(amounts).toEqual([40, 8, 8, 8, 8, 8, 8])
  expect(victim.health).toBe(100 - 88)
  // exe: weapons/fire/hit-by-projectile.md, 0x47896A / 0x478AA1 — absorbed rounds
  // still count and still knock.
  expect(flung).toBe(11)
})

test('14 FLAME THROWER: a twenty-frame wind-up, then seventeen rounds five frames apart, the first ×5', { tag: '@nodata' }, () => {
  // 150 points, so the dummy lives through all 102 and takes every round.
  const { frames, noises, amounts, flung, victim } = burstAt(FLAME_THROWER, 150)
  // exe: weapons/fire/burst.md, 0x479CC7 — set-up arm 0x479C26: a round when the
  // count is a multiple of 5 (0x479C53) and at least 20 (0x479CD6), through the
  // last frame 100 (0x479C58); each round one projectile (fire arm 0x47A951).
  expect(frames).toEqual([20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100])
  // exe: weapons/fire/burst.md, 0x479D0C..0x479E3C — the burst of 14 plays its own
  // sound on frames 20 (0x479D20) and 60 (0x479DA4), and its rounds none
  // (0x47A951..0x47AA0F).
  expect(noises).toEqual([20, 60])
  // exe: weapons/fire/burst.md — kind 0x17 has `edi` 5 (byte map 0x478B18) on one
  // hit counter: the first round 6 × 5 (0x47882F), rounds 2..5 absorbed
  // (0x478893), the twelve after pay the row's 6 (0x4788AC; +0x0C 768,
  // weapons/fire/damage.md).
  expect(amounts).toEqual([30, ...Array<number>(12).fill(6)])
  expect(victim.health).toBe(150 - 102)
  // exe: weapons/fire/hit-by-projectile.md, 0x47896A / 0x478AA1 — absorbed rounds
  // still count and still knock.
  expect(flung).toBe(17)
})

test('a burst is not over between its rounds, nor until its last frame has passed', { tag: '@nodata' }, () => {
  // The rifle burst's first round lands at once on a body at the muzzle, and
  // the gun is still busy until its last frame has passed (0x479E41).
  const victim = pigAt(0, 100)
  const shooter = pigAt(0, 0, 99)
  shooter.holding = RIFLE_BURST
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 60 }) },
      random: () => 0.5
    },
    () => {}
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  expect(bullets.live()).toHaveLength(0)
  expect(bullets.busy()).toBe(true)
  expect(bullets.bursting()).toBe(true)
  // Up to frame 20, the third round's (0x479C97): from there the burst owes
  // nothing — the beat after a blow may begin on that round's landing — but it
  // is not over until the count passes its last frame (0x479E41).
  for (let step = 0; step < 20 * STEPS_A_FRAME; step++) bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
  expect(bullets.bursting()).toBe(false)
  expect(bullets.busy()).toBe(true)
  for (let step = 0; step < STEPS_A_FRAME; step++) bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
  expect(bullets.busy()).toBe(false)
  // …and a fresh battle forgets a burst part-way through.
  expect(bullets.fire(shooter, 0)).toBe(true)
  bullets.clear()
  expect(bullets.busy()).toBe(false)
})

/** A press of a burst gun with a gunner that writes down what is asked of it, and
 * `onTurn` run in each turn, with the frames turned so far; `parts` updates to one of
 * the exe's frames. */
function gunnerAt(skill: number, parts: number, onTurn?: (cut: () => void, turned: number) => void) {
  const shooter = pigAt(0, 0, 99)
  shooter.holding = skill
  const said: string[] = []
  const frames: number[] = []
  let step = 0
  let turned = 0
  const bullets = createBullets(
    {
      pigs: () => [],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5,
      gunner: {
        line: () => ({ aim: 0, mounted: undefined }),
        kick: (_, units) => void said.push(`kick ${units}`),
        turn: (_, __, seconds) => {
          turned += seconds / FRAME_SECONDS
          onTurn?.(() => bullets.cut(shooter.id), turned)
        }
      }
    },
    (event) => {
      if (event.kind !== 'fired') return
      said.push('round')
      frames.push(step / parts)
    }
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  const turning = [bullets.turning(shooter.id), bullets.turning(1)]
  for (step = 1; step < 200 * parts && bullets.busy(); step++) bullets.update(FRAME_SECONDS / parts)
  return { said, frames, turning }
}

test('8 kicks its shooter after each round, and 9 never does', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, 0x479CB5 then 0x479CBD; 9's arm 0x479CC7..0x479D05
  // calls no ChangeAimAngle.
  expect(gunnerAt(RIFLE_BURST, 4).said).toEqual(['round', 'kick 16', 'round', 'kick 16', 'round', 'kick 16'])
  expect(gunnerAt(MACHINE_GUN, 4).said).toEqual(Array<string>(11).fill('round'))
})

test('a burst turns the pig that fires it and no other', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, 0x479C09 — 9 a frame to the left from frame 0.
  expect(gunnerAt(MACHINE_GUN, 4).turning).toEqual([-9, 0])
})

test('a burst cut inside its own turn looses no round more', { tag: '@nodata' }, () => {
  // exe: damage/hit-cancels-attack.md, 0x467BD6 — the hit clears the burst's flag,
  // and the routine is only called while it is up. The turn cut is frame 27's, with
  // the round of 28 next.
  const { frames } = gunnerAt(MACHINE_GUN, 1, (cut, turned) => {
    if (turned > 27.5) cut()
  })
  expect(frames).toEqual([20, 24])
})

test('a round leaves on its frame however the frame is cut up', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, 0x479C97 — frames 0, 10 and 20. Ten tenths of a
  // frame fall a hair short of one.
  expect(gunnerAt(RIFLE_BURST, 10).frames).toEqual([0, 10, 20])
})

/** A machine gun's burst at a victim a tile down +z, with the shooter taking
 * `damage` points through the pig's one damage path (`hurtPig`) on exe frame
 * 26 — after the rounds of frames 20 and 24, before the one of 28. The hurt is
 * routed to `cut` the way the engine routes it (lib/game/engine.ts). Returns
 * the frames the rounds went off on. */
function burstHitOnFrame26(damage: number): { frames: number[]; shooter: Pig } {
  const victim = pigAt(0, 512, 1, 100)
  const shooter = pigAt(0, 0, 99)
  shooter.holding = MACHINE_GUN
  const frames: number[] = []
  let step = 0
  const emit = (event: BattleEvent): void => {
    if (event.kind === 'fired') frames.push(step / STEPS_A_FRAME)
    if (event.kind === 'hurt') bullets.cut(event.pig)
  }
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5
    },
    emit
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (step = 1; step < 600 && bullets.busy(); step++) {
    bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
    if (step === 26 * STEPS_A_FRAME) hurtPig(shooter, damage, false, emit)
  }
  expect(bullets.busy()).toBe(false)
  return { frames, shooter }
}

test('R1: a hit on the shooter on frame 26 stops its burst — no round on 28 or after', { tag: '@nodata' }, () => {
  const { frames, shooter } = burstHitOnFrame26(5)
  // exe: damage/hit-cancels-attack.md, 0x467BD6 — `Pig::TakeDamage` clears the
  // burst flag [pig+0x228], and the pig's update calls the burst routine
  // 0x479BD0 only while it is set (0x46E112, 0x46E42D): the rounds of 20 and 24
  // are out, the nine still owed never leave.
  expect(frames).toEqual([20, 24])
  expect(shooter.health).toBe(100 - 5)
})

test('R1: a hit for 0 damage leaves the burst running — all eleven rounds', { tag: '@nodata' }, () => {
  const { frames } = burstHitOnFrame26(0)
  // exe: damage/hit-cancels-attack.md, 0x467B7F — an amount of exactly 0 jumps
  // to 0x467C70, past the arm at 0x467BD6, so nothing is cancelled; the burst
  // fires on as weapons/fire/burst.md, 0x479CC7 has it: 20, 24 .. 60.
  expect(frames).toEqual([20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60])
})

test('R1: the machine gun\'s round of frame 24 adds its 48 to the speed the body has by then', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512)
  const shooter = pigAt(0, 0, 99)
  shooter.holding = MACHINE_GUN
  /** The body's flight: what the last throw set, until the spec moves it on. */
  let flight = STILL
  const flung: { frame: number; velocity: Velocity }[] = []
  let step = 0
  const bullets = createBullets(
    {
      pigs: () => [victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5,
      knock: {
        moving: () => flight,
        fling: (_pig, velocity) => {
          flight = velocity
          flung.push({ frame: step / STEPS_A_FRAME, velocity })
        }
      }
    },
    () => {}
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  /** Where the flight has got the body to by frame 24, whatever it is: falling
   * back, drifting off the line. Any speed but the first throw's will do. */
  const byThen: Velocity = { vx: 7, vy: 15, vz: 20 }
  for (step = 1; step < 600 && flung.length < 2; step++) {
    bullets.update(FRAME_SECONDS / STEPS_A_FRAME)
    if (step === 23 * STEPS_A_FRAME) flight = byThen
  }
  expect(flung).toHaveLength(2)
  // exe: weapons/fire/burst.md, 0x479CC7 — the rounds of 9 leave on frames 20 and
  // 24, so the first lands before the flight is moved on and the second after.
  expect(flung[0].frame).toBeLessThan(23)
  expect(flung[1].frame).toBeGreaterThan(24)
  // exe: weapons/fire/hit-by-projectile.md, 0x478AA1 — 0x4A9260(0x30, …) ADDS 48
  // (0x478A9D) to the body's velocity (fadds, 0x4A9386..0x4A939E): the second
  // round's knock goes on top of the speed the body has when it lands, not a fresh
  // throw of the burst's running total 96. The 48 goes along the round's own
  // launch pitch and bearing ([proj+0x90], [proj+0x94]): this burst is fired
  // level (aim 0) down +z, so all of it lands on vz.
  const { vx, vy, vz } = flung[1].velocity
  expect(vx).toBeCloseTo(byThen.vx, 5)
  expect(vy).toBeCloseTo(byThen.vy, 5)
  expect(vz).toBeCloseTo(byThen.vz + SHOT_SHOVE, 5)
  expect(Math.hypot(vx, vy, vz)).not.toBeCloseTo(fromExeSpeed(96), 1)
})

test('R1 a hit that leaves a pig under a point kills nobody, and still shoves it', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512, 1, 5)
  const { fire, flung, events } = range(victim)
  fire()
  // exe: damage/dying-body.md § No blow kills on the spot, 0x467D23 — cause 0
  // is out with the pig alive, whatever the weapon.
  expect(victim.health).toBeLessThan(1)
  expect(isDead(victim)).toBe(false)
  expect(events.some((one) => one.kind === 'killed')).toBe(false)
  expect(flung).toHaveLength(1)
})

/** A range the spec places the muzzle on itself — the point-blank cases are
 * ABOUT where the round is born, so `range`'s fixed barrel will not do. */
function pointBlank(
  muzzle: { x: number; y: number; z: number },
  victim: Pig
): { shooter: Pig; fire: () => void; events: BattleEvent[] } {
  const events: BattleEvent[] = []
  const held = heldRig()
  const shooter = pigAt(0, 0, 99)
  shooter.holding = 6 // PISTOL — the weapon play caught missing point-blank.
  const bullets = createBullets(
    {
      pigs: () => [shooter, victim],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => muzzle },
      holds: held.holds,
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  return {
    shooter,
    fire: () => {
      expect(bullets.fire(shooter, 0)).toBe(true)
      for (let step = 0; step < 240 && bullets.live().length > 0; step++) held.step(() => bullets.update(1 / 60), 1 / 60)
    },
    events
  }
}

test('a point-blank shot lands — the muzzle itself is tested', { tag: '@nodata' }, () => {
  // Two pigs body to body: centres 160 apart, the victim's box 80..240 down
  // +z. The pistol's barrel reaches ~155-190 world units past the shooter's
  // centre, so the round is BORN inside the box — and the update's first test
  // used to come only after a first substep, 75+ units on, which
  // for a deep spawn is already past the far wall. Play, mission 2:
  // "пистолет в плотную использованый както мимо стрельнул".
  const victim = pigAt(0, 160)
  const { fire, events } = pointBlank({ x: 0, y: -160, z: 230 }, victim)
  fire()
  expect(events.some((one) => one.kind === 'damaged' && one.pig === victim.id)).toBe(true)
  expect(events.some((one) => one.kind === 'shotLanded' && one.hit === 'flesh')).toBe(true)
})

test('a round born inside its shooter leaves it', { tag: '@nodata' }, () => {
  // exe: weapons/projectile-contacts.md § Meeting its own shooter, 0x47A24B — the
  // shooter's body is out of the world as the round leaves, so a barrel leaned
  // back over the shoulder, which starts inside it, does not gun it down. The
  // victim a tile on still takes the bullet.
  const victim = pigAt(0, 512)
  const { shooter, fire, events } = pointBlank({ x: 0, y: -160, z: 40 }, victim)
  fire()
  expect(events.some((one) => one.kind === 'damaged' && one.pig === shooter.id)).toBe(false)
  expect(events.some((one) => one.kind === 'damaged' && one.pig === victim.id)).toBe(true)
})

test('R1: the medic dart heals its cap of forty, no damage — then knocks the pig over like a bullet', { tag: '@nodata' }, () => {
  // exe: weapons/medic.md § The DART's heal, 0x4787F8 — kind 0x24's own arm
  // in `Pig::HitByProjectile`: `min(deficit, 0x1400)` through `Pig::Heal`.
  // A grunt at 5 of its 50 is 45 short, so the cap is what lands.
  const victim = pigAt(0, 512, 1, 5)
  const { fire, flung, events } = range(victim, undefined, MEDIC_DART)
  fire()
  const healed = events.flatMap((one) => (one.kind === 'healed' ? [one.amount] : []))
  expect(healed).toEqual([40])
  expect(victim.health).toBe(45)
  expect(events.some((one) => one.kind === 'damaged')).toBe(false)
  // exe: weapons/medic.md § The DART's heal, 0x478970, 0x478AA1, 0x478AC4 —
  // the heal arm rejoins the common tail, and nothing before the shove tests
  // the kind but the shotgun's: 0x4A9260(0x30, the dart's pitch, its bearing)
  // and clip 0x27, the knockdown `knock.fling` throws (lib/game/engine.ts,
  // STRUCK). Fired level down +z, so the knock is the rifle round's 48, level.
  expect(flung).toHaveLength(1)
  const { vx, vy, vz } = flung[0].velocity
  expect(vz).toBeCloseTo(SHOT_SHOVE, 5)
  expect(vy).toBeCloseTo(0, 5)
  expect(vx).toBeCloseTo(0, 5)
  // …the heal first, then the tail: the face the round sets (0x478AD9).
  const order = events.flatMap((one) => (one.kind === 'healed' || one.kind === 'hit' ? [one.kind] : []))
  expect(order).toEqual(['healed', 'hit'])
})

test('…and is clamped to the deficit, never past the ceiling', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512, 1, 45)
  const { fire, events } = range(victim, undefined, MEDIC_DART)
  fire()
  const healed = events.flatMap((one) => (one.kind === 'healed' ? [one.amount] : []))
  expect(healed).toEqual([5])
  expect(victim.health).toBe(50)
})

test('18 TRANQUILLISER DART: twenty points, the knock, and the FREEZE bit after the damage', { tag: '@nodata' }, () => {
  const victim = pigAt(0, 512, 1, 50)
  const { fire, flung, events, freeze } = range(victim, undefined, TRANQUILLISER_DART)
  fire()
  // exe: weapons/medic.md § 18 TRANQUILLISER DART — kind 0x36's row amount
  // 2560 = 20 points through TakeDamage (0x478835), and the rifle round's
  // shove (0x478AA1).
  expect(victim.health).toBe(30)
  expect(flung).toHaveLength(1)
  // exe: 0x47893E — `[pig+0x3A4] |= 2`, FREEZE's own bit (weapons/gas.md
  // § FREEZE), set AFTER the damage is paid.
  expect(freeze.frozen(victim)).toBe(true)
  const order = events.flatMap((one) => (one.kind === 'damaged' || one.kind === 'frozen' ? [one.kind] : []))
  expect(order).toEqual(['damaged', 'frozen'])
})

test('…a pig the dart brings to nothing is frozen all the same', { tag: '@nodata' }, () => {
  // exe: weapons/medic.md § 18 TRANQUILLISER DART — the damage is paid before
  // the bit (0x478835, then 0x47893E), and nothing between tests the health: a
  // pig on twenty points or fewer takes the bit all the same, and is alive
  // until the turn-end pass (damage/dying-body.md, 0x467D23).
  const victim = pigAt(0, 512, 1, 20)
  const { fire, events, freeze } = range(victim, undefined, TRANQUILLISER_DART)
  fire()
  expect(victim.health).toBe(0)
  expect(events.some((one) => one.kind === 'killed')).toBe(false)
  expect(freeze.frozen(victim)).toBe(true)
})

test('…a second dart costs twenty more and is a silent refresh', { tag: '@nodata' }, () => {
  // exe: weapons/medic.md § 18 TRANQUILLISER DART — a second dart on a pig
  // already out deals its 20 again (0x478895) and writes the same bit.
  const victim = pigAt(0, 512, 1, 50)
  const { fire, events, freeze } = range(victim, undefined, TRANQUILLISER_DART)
  fire()
  fire()
  expect(victim.health).toBe(10)
  expect(freeze.frozen(victim)).toBe(true)
  expect(events.filter((one) => one.kind === 'frozen')).toHaveLength(1)
})

test("…and no other round sets the bit: not the rifle's, not the medic dart's", { tag: '@nodata' }, () => {
  // exe: weapons/medic.md § Every reader of bit 2 — the writers are the
  // FREEZE cloud (0x4779FA) and the dart (0x478943); kind 0x24's arm is a heal.
  for (const skill of [RIFLE, MEDIC_DART]) {
    const victim = pigAt(0, 512, 1, 30)
    const { fire, freeze } = range(victim, undefined, skill)
    fire()
    expect(freeze.frozen(victim), `skill ${skill}`).toBe(false)
  }
})

test('an overkill body has left the world and is not shoved', { tag: '@nodata' }, () => {
  // The exe's one gate (state 8, 0x4789EF): the engine's `killed` listener
  // claims a gibbed pig synchronously and marks it gone (lib/game/engine.ts,
  // lib/game/corpses.ts) — by the time the shove runs there is nothing to
  // throw. The listener here does what that one does. Left sixty under by an
  // earlier blow, the round takes it past the overkill (exe: 0x467CB1).
  const victim = pigAt(0, 512, 1, GIB_BELOW)
  const { fire, flung } = range(victim, () => {
    victim.gone = true
  })
  fire()
  expect(flung).toHaveLength(0)
})

const ROCKET = 15
const PISTOL = 6

/** A shooter at the origin over a flat sheet of WATER (tile flag 0x20 on
 * terrain type 4, which is what every wet sample of CAMP, BAY and ARCHI
 * carries), nobody in the way, firing `aim` below the level. */
function pond(skill: number, aim: number): BattleEvent[] {
  const events: BattleEvent[] = []
  const shooter = pigAt(0, 0, 99)
  shooter.holding = skill
  const bullets = createBullets(
    {
      pigs: () => [shooter],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0, () => ({ type: TILE_WATER | 4 })),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, aim)).toBe(true)
  for (let step = 0; step < 240 && bullets.live().length > 0; step++) bullets.update(1 / 60)
  expect(bullets.live()).toHaveLength(0)
  return events
}

/** 0x80 of 4096 is 11.25° down: a round at 300 a frame meets the water fast
 * and GRAZING — the contact that skims when the kind lets it. */
const FLAT = -0x80
/** …and 0x300 is 67.5° down: PLUNGING (exe: 0x437c92). */
const STEEP = -0x300

const landed = (events: BattleEvent[]): string[] =>
  events.flatMap((one) => (one.kind === 'shotLanded' ? [one.hit] : []))

test('a 15 ROCKET fired fast and flat into water is put out, not skimmed', { tag: '@nodata' }, () => {
  // exe: 0x437cb0 — kind 0x2E douses however fast and flat
  // (weapons/fire/water-skip.md § Which rows skip); the douse plays FT_WATER,
  // spawns the 0x0E splash and stops the projectile with nothing set off
  // (0x437cce..0x437d4b) — `doused` on the bus, and the round is over.
  const events = pond(ROCKET, FLAT)
  const doused = events.flatMap((one) => (one.kind === 'doused' ? [one.at] : []))
  expect(doused).toHaveLength(1)
  // On the water line (the sheet is at 0 here).
  expect(doused[0].y).toBeCloseTo(0, 6)
  expect(landed(events)).toEqual(['water'])
  expect(events.some((one) => one.kind === 'skimmed')).toBe(false)
  // …and it does not go off: the douse sets the quiet flag `[+0x84]`, which
  // the destructor tests before its kind's arm (0x4328C1;
  // weapons/missiles/hits-nothing.md), so no effect 0x4B rises from the water.
  expect(events.some((one) => one.kind === 'blasted')).toBe(false)
})

test('…and so is a round of skill 6, the same way', { tag: '@nodata' }, () => {
  // exe: 0x437ca3..0x437cab — the pistol's kind 0x0C is inside 0x0C..0x17.
  const events = pond(PISTOL, FLAT)
  expect(events.filter((one) => one.kind === 'doused')).toHaveLength(1)
  expect(landed(events)).toEqual(['water'])
})

test('R1: the medic dart, kind 0x24, fired fast and flat into water skims and flies on', { tag: '@nodata' }, () => {
  // exe: weapons/fire/water-skip.md § After the kick — kind 0x24 is outside
  // both kind lists with a +0x1C of 0, so the arm SKIMS it (0x437e5d): the
  // spray, and a fifth of its speed added up (0x437ED6..0x437F0B). It is not
  // ended on the water, and nothing under it ends it either: with nothing else
  // in the pond it flies on to the map's edge (0x436044..0x43614C), which
  // ends it with no sound (lib/game/dart.ts).
  const events = pond(MEDIC_DART, FLAT)
  expect(events.some((one) => one.kind === 'doused')).toBe(false)
  expect(events.filter((one) => one.kind === 'skimmed').length).toBeGreaterThanOrEqual(1)
  expect(landed(events)).toEqual(['air'])
})

test('R1: …and the tranquilliser dart, kind 0x36, the same', { tag: '@nodata' }, () => {
  // exe: water-skip.md § After the kick — both darts' rows fly the same way.
  const events = pond(TRANQUILLISER_DART, FLAT)
  expect(events.filter((one) => one.kind === 'skimmed').length).toBeGreaterThanOrEqual(1)
  expect(landed(events)).toEqual(['air'])
})

test('…but fired steeply into water, the dart is put out too', { tag: '@nodata' }, () => {
  // exe: 0x437c92 — a PLUNGING contact douses whatever the kind and the speed.
  const events = pond(MEDIC_DART, STEEP)
  expect(events.filter((one) => one.kind === 'doused')).toHaveLength(1)
  expect(landed(events)).toEqual(['water'])
})
