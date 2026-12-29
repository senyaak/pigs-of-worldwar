// PHASE 002 (domain) — the FIRE-RAIN DROPLET, projectile id 409, kind 21: it
// flies and lies as its row has it, burns out with nothing, burns and throws
// a pig that touches it, and sets off the other projectiles it meets. Pure.
//
// 42 FIRE RAIN SHELL's sowing and 59 F-RAIN AIRSTRIKE's are their own specs
// (unit/fireRainShell.spec.ts, unit/clusterAirStrike.spec.ts), so each spec
// here lets one go from no hand (`Lobs.drop`).

import { test, expect } from '@playwright/test'

import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS, fromExeFrames, fromExeSpeed } from '../src/lib/game/ballistics'
import { MINE_EFFECT_ID } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import { drawsNothing, dropletBodies, touchesDroplet } from '../src/lib/game/droplet'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { DROPLET, FUSE_JITTER, MINE_LAYER, bounceLob, fuseSeconds, lobBounce, lobOf } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { LobWorld, Lobs } from '../src/lib/game/lobs'
import type { Laid } from '../src/lib/game/mines'
import { createMines } from '../src/lib/game/mines'
import { lobMark } from '../src/lib/game/projectileMark'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import type { Velocity } from '../src/lib/game/tumble'
import { terrain } from './fixture'
import { NO_SHELLS, restMine } from './mineWorld'

const ROW = lobOf(DROPLET)!
/** A thrown grenade, skill 19 (kind 24). */
const GRENADE = 19
/** The planted TNT, skill 37 (kind 53). */
const TNT = 37
/** A whole gauge: `row.speed * charge >> 12` leaves the row's speed. */
const FULL = 1 << 12
/** The rifle, skill 7 (kind 13), a null point. */
const RIFLE = 7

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
    hidden: false,
    drop: null
  }) as unknown as Pig

interface Tossed {
  pig: Pig['id']
  velocity: Velocity
  from: Point
}

/** A battle of lobs on flat grass with `pigs` in it, nothing in the air yet. */
const battle = (
  pigs: Pig[] = [],
  more: Partial<LobWorld> = {}
): { lobs: Lobs; events: BattleEvent[]; tossed: Tossed[] } => {
  const events: BattleEvent[] = []
  const tossed: Tossed[] = []
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false, laid: () => [], put: () => null } as never,
      pose: NO_POSE,
      random: () => 0,
      toss: (pig, velocity, from) => tossed.push({ pig: pig.id, velocity, from }),
      ...more
    },
    (event) => {
      events.push(event)
    }
  )
  return { lobs, events, tossed }
}

const steps = (lobs: Lobs, frames: number): void => {
  const count = Math.ceil((frames * FRAME_SECONDS) / STEP_SECONDS - 1e-9)
  for (let i = 0; i < count; i++) lobs.update(STEP_SECONDS)
}

const ORIGIN = { x: 0, y: 0, z: 0 }

// ── R1 ──────────────────────────────────────────────────────────────────────

test('R1: a droplet leaves at its row\'s 150 with the 0.8 / 0.1 material', { tag: '@nodata' }, () => {
  // exe: weapons/artillery.md § 42 FIRE RAIN SHELL — row 21 at 0x4C2378: speed
  // 150, friction +0x20 3276 (0.80), restitution +0x22 409 (0.10); id 409.
  expect(ROW.id).toBe(409)
  expect(ROW.kind).toBe(21)
  expect(ROW.friction).toBeCloseTo(0.8, 3)
  expect(ROW.restitution).toBeCloseTo(0.1, 3)
  const { lobs } = battle()
  const shot = lobs.drop(DROPLET, ORIGIN, 0, 0, FULL)!
  // exe: the constructor's `row.speed * charge >> 12` (lib/game/gauge.ts).
  expect(Math.hypot(shot.vx, shot.vy, shot.vz)).toBeCloseTo(fromExeSpeed(150), 6)
})

test('R1: its fuse is 100 + (rand & 7) + (rand & 0xF) frames after two of arming', { tag: '@nodata' }, () => {
  const rolls = (...values: number[]): (() => number) => {
    let i = 0
    return () => values[i++]
  }
  // exe: 0x432066..0x4320AD — row +0x14 2 frames of state 0, then +0x18 100
  // plus `rand() & 7`, then for kind 0x15 alone `rand() & 0xF`. Off on its update
  // 105 (0x436967, 0x436A68, 0x43614C), the first in the step it is made.
  expect(fuseSeconds(ROW, rolls(0, 0))).toBeCloseTo(fromExeFrames(104), 9)
  expect(fuseSeconds(ROW, rolls(0.999, 0))).toBeCloseTo(fromExeFrames(104 + 7), 9)
  expect(fuseSeconds(ROW, rolls(0, 0.999))).toBeCloseTo(fromExeFrames(104 + 15), 9)
  expect(fuseSeconds(ROW, rolls(0.999, 0.999))).toBeCloseTo(fromExeFrames(104 + 7 + 15), 9)
  // UNCHANGED: every other row rolls the one jitter (0x432080..0x432095).
  const grenade = lobOf(GRENADE)!
  expect(fuseSeconds(grenade, rolls(0.999, 0.999))).toBeCloseTo(
    fromExeFrames(3 + 150 + FUSE_JITTER + 2),
    9
  )
})

test('R1: landing at 40 down it comes up at e = 0.10 × the grass\'s 0.40', { tag: '@nodata' }, () => {
  const { lobs } = battle()
  const shot = lobs.drop(DROPLET, ORIGIN, 0, 0, 0)!
  shot.vy = fromExeSpeed(40)
  // Flat ground: up is −y, the contact `lobLift` straight under the centre.
  bounceLob(shot, { normal: { x: 0, y: -1, z: 0 }, lever: { x: 0, y: lobLift(128), z: 0 } }, 0, lobBounce(ROW))
  // exe: weapons/artillery.md § 42 — +0x22 409 (0.10), multiplied by the
  // grass's own 0.40 (0x40F690) in the static response 0x414010
  // (`weapons/fire/static-contact-response.md`): 1.6 up of 40 down.
  expect(-shot.vy * FRAME_SECONDS).toBeCloseTo(40 * 0.1 * 0.4, 2)
})

test('R1: let fall, it lies where it stops', { tag: '@nodata' }, () => {
  const { lobs } = battle()
  const shot = lobs.drop(DROPLET, { x: 0, y: -400, z: 0 }, 0, 0, 0)!
  steps(lobs, 40)
  // exe: weapons/artillery.md § 42 — nothing moves it once down, short of its
  // 104 frames.
  expect(lobs.all()).toEqual([shot])
  expect(Math.hypot(shot.x, shot.z)).toBeLessThan(1)
  expect(Math.abs(shot.y)).toBeLessThan(1)
  steps(lobs, 30)
  expect(lobs.all()).toEqual([shot])
  expect(Math.abs(shot.y)).toBeLessThan(1)
})

test('R1: when its fuse runs out it is gone, with no blast, no sound and no effect', { tag: '@nodata' }, () => {
  const { lobs, events } = battle()
  lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  // exe: rolls of 0 leave an arming of 2 and a fuse of 100 (0x432066..0x4320AD):
  // off on update 105, frame 104's (0x436967, 0x436A68, 0x43614C).
  steps(lobs, 103)
  expect(lobs.all()).toHaveLength(1)
  steps(lobs, 1)
  expect(lobs.all()).toHaveLength(0)
  // exe: its destructor slot is the common tail 0x4357F9 (`weapons/artillery.md`
  // § 42), which makes no effect and no sound: all that is said is that it is gone,
  // for the scorch the tail lays (`effects/blast-scorch.md`, 0x4358E5).
  expect(events.map((event) => event.kind)).toEqual(['detonated'])
})

test('R1: nothing of it is drawn — no model, no shadow, no countdown', { tag: '@nodata' }, () => {
  const { lobs } = battle()
  const shot = lobs.drop(DROPLET, ORIGIN, 0, 0, 0)!
  steps(lobs, 10)
  // exe: 0x4324F2 clears the draw gate `[obj+0x30]` the object draw loop tests
  // (0x44E43E..0x44E446), and the countdown is that draw's own text
  // (`effects/fire-rain-flame.md`, `weapons/mines/exclamation-mark.md`).
  expect(drawsNothing(ROW.kind)).toBe(true)
  expect(lobMark(shot)).toBeNull()
  // UNCHANGED: a grenade past its arming still counts down.
  const grenade = lobs.drop(GRENADE, { x: 2048, y: 0, z: 0 }, 0, 0, 0)!
  steps(lobs, 10)
  expect(lobMark(grenade)).not.toBeNull()
})

// ── R2 ──────────────────────────────────────────────────────────────────────

test('R2: a pig that touches it loses 25, smokes 125, and the droplet is gone that frame', { tag: '@nodata' }, () => {
  const pig = pigAt(0, 100)
  const { lobs, events } = battle([pig])
  lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  lobs.update(STEP_SECONDS)
  // exe: 0x477DC5..0x477DD6 — TakeDamage with row +0x0C, 3200, 25 points.
  expect(pig.health).toBe(75)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'damaged', amount: 25, pig: pig.id, blow: true }))
  // exe: 0x477E05..0x477E13 — the smoke word to 125 (`effects/hurt-smoke.md`).
  expect(events).toContainEqual({ kind: 'scorched', pig: pig.id, frames: 125 })
  // exe: 0x477FEE — `[proj+0x31]` = 1 on every path; it ends with nothing.
  expect(lobs.all()).toHaveLength(0)
  expect(events.some((one) => one.kind === 'blasted')).toBe(false)
})

test('R2: it lifts the pig 50 and throws it 96 a frame at 900/4096 of a turn, from the droplet', { tag: '@nodata' }, () => {
  for (const [x, z] of [
    [0, 100],
    [100, 0],
    [-70, -70]
  ]) {
    const pig = pigAt(x, z)
    const { lobs, tossed } = battle([pig])
    lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
    lobs.update(STEP_SECONDS)
    expect(tossed).toHaveLength(1)
    const [{ velocity, from }] = tossed
    // exe: 0x477FA2..0x477FC7 — the body's y plus 0x32, up (Y-down here).
    expect(from).toEqual({ x, y: -50, z })
    // exe: 0x4A9100(0x60, 0x384, bearing, 0) at 0x477FD6 — 96 a frame…
    const flat = Math.hypot(velocity.vx, velocity.vz)
    expect(Math.hypot(flat, velocity.vy)).toBeCloseTo(fromExeSpeed(0x60), 6)
    // …900/4096 of a turn above level…
    expect(Math.atan2(-velocity.vy, flat)).toBeCloseTo((0x384 / AIM_UNITS) * 2 * Math.PI, 6)
    // …along the bearing from the droplet to the pig (0x44E8E0 at 0x477F7E).
    expect(Math.atan2(velocity.vx, velocity.vz)).toBeCloseTo(Math.atan2(x, z), 6)
  }
})

test('R2: a pig in the air or dead is not thrown', { tag: '@nodata' }, () => {
  // exe: 0x477E1A..0x477E4B — states 5, 6, 7 and 8 jump past the throw.
  const flying = pigAt(0, 100)
  const aloft = battle([flying], { aloft: () => true })
  aloft.lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  aloft.lobs.update(STEP_SECONDS)
  expect(flying.health).toBe(75)
  expect(aloft.tossed).toHaveLength(0)
  expect(aloft.lobs.all()).toHaveLength(0)
  // exe: 0x467AC9 — TakeDamage does nothing to a pig in states 6..8.
  const dead = pigAt(0, 100, 1, 0)
  die(dead)
  const corpse = battle([dead])
  corpse.lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  corpse.lobs.update(STEP_SECONDS)
  expect(dead.health).toBe(0)
  expect(corpse.events.some((one) => one.kind === 'damaged')).toBe(false)
  expect(corpse.tossed).toHaveLength(0)
})

// ── R3 ──────────────────────────────────────────────────────────────────────

test('R3: a grenade that touches a droplet goes off; the droplet burns on', { tag: '@nodata' }, () => {
  // Control: the same grenade with no droplet lies on its fuse.
  const alone = battle()
  alone.lobs.drop(GRENADE, { x: 0, y: 0, z: 100 }, 0, 0, 0)
  alone.lobs.update(STEP_SECONDS)
  expect(alone.lobs.all()).toHaveLength(1)
  expect(alone.events.some((one) => one.kind === 'blasted')).toBe(false)

  const { lobs, events } = battle()
  const droplet = lobs.drop(DROPLET, ORIGIN, 0, 0, 0)!
  lobs.drop(GRENADE, { x: 0, y: 0, z: 100 }, 0, 0, 0)
  lobs.update(STEP_SECONDS)
  // exe: 0x438401 → 0x43841E → 0x43845C — a kind-21 toucher sends any kind but
  // 21 to state 6, and the grenade's destructor is its blast
  // (`weapons/projectile-contacts.md` § Meeting another projectile).
  expect(events.some((one) => one.kind === 'blasted')).toBe(true)
  // exe: the droplet's own map entry for kind 24 is 0x438462, which leaves a
  // droplet burning; and kind 21 is out of every blast's sweep.
  expect(lobs.all()).toEqual([droplet])
})

test('R3: a planted TNT a droplet falls on goes off where it lies', { tag: '@nodata' }, () => {
  const { lobs, events } = battle()
  const charge = lobs.drop(TNT, ORIGIN, 0, 0, 0)!
  steps(lobs, 3)
  expect(charge.resting).toBe(true)
  const droplet = lobs.drop(DROPLET, { x: 0, y: -400, z: 60 }, 0, 0, 0)!
  steps(lobs, 20)
  // exe: 0x43841E → 0x43845C, kind 53 being neither 21 nor a mine.
  expect(events.some((one) => one.kind === 'blasted')).toBe(true)
  // exe: kinds 52 and 53 are past the byte map at 0x4385A4: the droplet burns on.
  expect(lobs.all()).toEqual([droplet])
})

test('R3: a droplet that touches a laid mine ends there, and sets it off', { tag: '@nodata' }, () => {
  // Both on the flat: the droplet's sphere of 128 stands on the ground
  // (exe: 0x432232) and the mine's box is 64 on a side, its bottom on it
  // (0x432226; weapons/laid-charge-rest.md, 0x437FA5..0x438048). From the
  // sphere's centre the box is 68 across and 63 or so down: 93, inside 128.
  const mine: Laid = { id: 1, x: 0, y: 0, z: 100, skill: 35, heading: 0, arming: 0 }
  const setOff: Laid[] = []
  const { lobs } = battle([], {
    mines: { tread: () => false, laid: () => [mine], put: () => null, setOff: (one: Laid) => setOff.push(one) } as never
  })
  lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  lobs.update(STEP_SECONDS)
  // exe: 0x438429 — a kind 38..41 toucher sends a droplet to state 6…
  expect(lobs.all()).toHaveLength(0)
  // …and the mine's own handler takes kind 21 to 0x43841E → 0x43845C.
  expect(setOff).toEqual([mine])
})

test('R3: a laid mine set off blows its own blast where it lies, at once', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const mines = createMines(
    {
      ...NO_SHELLS,
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      random: () => 0
    },
    (event) => {
      events.push(event)
    }
  )
  const laid = restMine(mines, { x: 0, y: 0, z: 0 })
  mines.setOff(laid)
  // exe: state 6 runs the destructor that update — rows 38 and 39's arm of
  // 0x435A6C, the mine's effect 0x4C (`weapons/tripped-mine.md`) — with no
  // click and no fuse.
  expect(mines.laid()).toHaveLength(0)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'blasted', effect: MINE_EFFECT_ID }))
  expect(events.some((one) => one.kind === 'mineTripped')).toBe(false)
})

test('R3: a droplet ends on a mine-layer in the air, which goes off', { tag: '@nodata' }, () => {
  const { lobs, events } = battle()
  // Level: the layer's box centre with the droplet's sphere centre (127 over
  // its place, lib/game/lobFlight.ts; the box's 16 over its own).
  lobs.drop(MINE_LAYER, { x: 0, y: -400 - 127 + 16, z: 100 }, 0, 0, 0)
  lobs.drop(DROPLET, { x: 0, y: -400, z: 0 }, 0, 0, 0)
  lobs.update(STEP_SECONDS)
  // exe: 0x438429 for the droplet (kind 38), 0x43841E → 0x43845C for the layer…
  expect(lobs.all()).toHaveLength(0)
  // …whose destructor is the laid mine's, 0x433CD0 (`weapons/tripped-mine.md`).
  expect(events).toContainEqual(expect.objectContaining({ kind: 'blasted', effect: MINE_EFFECT_ID }))
})

test('R3: two droplets that touch both burn on', { tag: '@nodata' }, () => {
  const { lobs } = battle()
  lobs.drop(DROPLET, ORIGIN, 0, 0, 0)
  lobs.drop(DROPLET, { x: 0, y: 0, z: 100 }, 0, 0, 0)
  lobs.update(STEP_SECONDS)
  // exe: 0x43841E sends a toucher to state 6 unless its own kind is 0x15.
  expect(lobs.all()).toHaveLength(2)
})

test('R3: a gun\'s round that touches a droplet ends there', { tag: '@nodata' }, () => {
  const fly = (droplets: boolean): BattleEvent[] => {
    const events: BattleEvent[] = []
    const shooter = pigAt(0, 0, 99)
    shooter.holding = RIFLE
    const from = { x: 0, y: -160, z: 0 }
    const lying = battle()
    lying.lobs.drop(DROPLET, { x: 0, y: 0, z: 1024 }, 0, 0, 0)
    const bullets = createBullets(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => from },
        random: () => 0.5,
        droplets: droplets ? () => dropletBodies(lying.lobs.all()) : undefined
      },
      (event) => {
        events.push(event)
      }
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(STEP_SECONDS)
    return events
  }
  const landed = (events: BattleEvent[]): Point => {
    const end = events.find((one) => one.kind === 'shotLanded')
    if (end === undefined || end.kind !== 'shotLanded') throw new Error('the round never landed')
    return end.at
  }
  // Control: with nothing in the way the round flies past z 1024.
  expect(landed(fly(false)).z).toBeGreaterThan(1024 + 128)
  // exe: 0x43841E → 0x43845C — the rifle's point inside the droplet's sphere
  // of 128 (0x432232) ends it, short of the droplet's centre.
  const end = landed(fly(true))
  expect(end.z).toBeLessThan(1024)
  expect(end.z).toBeGreaterThan(1024 - 128 - fromExeSpeed(300) * FRAME_SECONDS)
})

test('the pair tests against a droplet\'s sphere are strict', { tag: '@nodata' }, () => {
  const droplet = { sphere: ORIGIN, radius: 128 }
  const at = (z: number): Point => ({ x: 0, y: 0, z })
  // exe: 0x408FC0's no-move arm, 0x409967..0x409971 — a point strictly inside.
  expect(touchesDroplet({ point: at(127.9) }, [droplet])).toBe(true)
  expect(touchesDroplet({ point: at(128) }, [droplet])).toBe(false)
  // exe: 0x408D60 — two spheres closer than R1 + R2, strictly
  // (`weapons/fire/blast-push-projectile.md` § 5).
  expect(touchesDroplet({ sphere: at(191.9), radius: 64 }, [droplet])).toBe(true)
  expect(touchesDroplet({ sphere: at(192), radius: 64 }, [droplet])).toBe(false)
})
