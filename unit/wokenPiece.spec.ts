// PHASE 002 (domain) — A BREAKABLE KNOCKED LOOSE falls, meets what is at rest, wears
// out and goes; and while it lasts it is a solid body where it is drawn. Pure.
//
// `[exe]` in the disasm repo, every number cited beside its assertion:
// `objects/woken-matrix.md` and `movement/physics.md` (how it moves),
// `movement/prop-contact.md` and `movement/prop-impulse.md` (what a contact does),
// `objects/woken-life.md` (how long it lasts). lib/game/propBody.ts,
// lib/game/propBox.ts, lib/game/wokenPieces.ts. What is drawn is
// e2e/002/woken-piece.spec.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { surfaceImpulse, takeImpulse } from '../src/lib/game/contactResponse'
import type { BattleEvent } from '../src/lib/game/events'
import { setDownGround } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { ObstacleField, orientedOf } from '../src/lib/game/obstacles'
import { PROP_MASS, inertiaOf, propBoxAt, stepProp, wakeProp } from '../src/lib/game/propBody'
import type { PropBody } from '../src/lib/game/propBody'
import { filedBox } from '../src/lib/game/propBox'
import { normalized, turn } from '../src/lib/game/quaternion'
import { seeded } from '../src/lib/game/random'
import { targetsOf } from '../src/lib/game/targets'
import { createWokenPieces } from '../src/lib/game/wokenPieces'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** How far up a pig steps, as its locomotion asks (lib/game/locomotion.ts). */
const STEP = 64

/** A wall piece of a building set: it has the heal-back, so it lives past its first
 * update (`objects/breakable-wake.md` § The heal-back). */
const WALL = 'STW04PPP'

/** A record `up` over flat ground at 0 — its middle, as the map stores it. */
const record = (id: number, x: number, up: number, z: number, more: Partial<MapObject> = {}, health = 60): MapObject => {
  const fields = new Int16Array(31)
  fields[12] = health
  return {
    id,
    name: WALL,
    type: 0,
    x,
    y: up,
    z,
    // Turned by nothing: a record's yaw is a quarter ahead (lib/game/recordTurn.ts).
    yaw: Math.PI / 2,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 128, y: 128, z: 128 },
    flags: 0,
    contents: null,
    fields,
    ...more
  }
}

const field = (...objects: MapObject[]) => {
  const query = terrain(() => 0)
  const heard: BattleEvent[] = []
  const targets = targetsOf(objects)
  const obstacles = new ObstacleField(objects)
  const ground = {
    height: setDownGround(cellsOf(query)),
    normal: (x: number, z: number) => query.normal(x, z),
    tileType: (x: number, z: number) => query.tileType(x, z)
  }
  const woken = createWokenPieces(
    {
      targets,
      objects,
      obstacles,
      ground,
      turned: () => null,
      crates: () => [],
      vehicles: () => new Set(),
      buildings: () => new Set()
    },
    (event) => void heard.push(event)
  )
  /** `n` whole frames of the exe's. */
  const frames = (n: number): void => {
    for (let i = 0; i < n; i++) woken.update(FRAME_SECONDS)
  }
  const wake = (id: number): PropBody => {
    const body = woken.wake(id)
    if (body === null) throw new Error(`the piece ${id} did not wake`)
    return body
  }
  const target = (id: number) => targets.find((one) => one.id === id)
  return { woken, heard, targets, obstacles, ground, frames, wake, target }
}

test.describe('R1: a woken piece falls and turns', () => {
  test('it falls under plain gravity, the drag first and the fall after the move', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 4000, 0))
    const body = one.wake(1)
    const fell: number[] = []
    for (let i = 0; i < 4; i++) {
      one.frames(1)
      fell.push(body.y + 4000)
    }
    // exe: movement/physics.md, 0x410DE0 — v loses a 128th, moves the body, then
    // takes gravity's 10: 0, 10, 10 + 10·127/128, … each moved a frame later.
    const kept = 127 / 128
    const speeds = [0, 10, 10 * kept + 10, (10 * kept + 10) * kept + 10]
    let down = 0
    speeds.forEach((speed, i) => {
      down += speed * kept
      expect(fell[i]).toBeCloseTo(down, 9)
    })
  })

  test('its spin loses 5% a frame and turns it by 2·atan(|ω|/2) about the world axis', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 14000, 0))
    const body = one.wake(1)
    // exe: objects/vehicle-touch.md § The spin — a hull's shove, 0.09 about z.
    body.spin = { x: 0, y: 0, z: 0.09 }
    one.frames(1)
    // exe: weapons/fire/projectile-spin.md, 0x4147D0 — 5% off, then the turn.
    expect(body.spin.z).toBeCloseTo(0.09 * 0.95, 12)
    const nose = turn(body.turn, { x: 1, y: 0, z: 0 })
    expect(Math.atan2(nose.y, nose.x)).toBeCloseTo(2 * Math.atan((0.09 * 0.95) / 2), 9)
    one.frames(39)
    const after = turn(body.turn, { x: 1, y: 0, z: 0 })
    // exe: objects/vehicle-touch.md § The shoved piece on screen — with nothing met
    // it comes to some 100° in all; 40 frames are 87% of it.
    const whole = ((Math.atan2(after.y, after.x) + 2 * Math.PI) % (2 * Math.PI)) * (180 / Math.PI)
    expect(whole).toBeGreaterThan(80)
    expect(whole).toBeLessThan(100)
  })
})

test.describe('R2: it meets the ground and what is at rest', () => {
  test('a block that runs into a thing at rest comes off it as the exe works it', { tag: '@nodata' }, () => {
    // exe: movement/prop-contact.md § Worked numbers, its script on 0x410030 and
    // 0x4104E0: a 128 cube at 20 and 60 into a thing at rest, its own pair squared
    // (e 0.16, mu 0.36) and the bias at its first step, 0.195.
    const inertia = inertiaOf(propBoxAt({ x: 0, y: 0, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, [64, 64, 64]))
    const run = (speed: number, below: number) => {
      const body = { velocity: { x: speed, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 } }
      const lever = { x: 64, y: below, z: 0 }
      const impulse = surfaceImpulse(
        body,
        { normal: { x: -1, y: 0, z: 0 }, lever },
        { friction: 0.36, restitution: 0.16 },
        inertia
      )!
      const after = takeImpulse(body, lever, impulse, inertia, 0.195)
      return { along: after.velocity.x, spin: Math.abs(after.spin.z) }
    }
    expect(PROP_MASS).toBe(30)
    expect(run(20, 0).along).toBeCloseTo(-3.2, 1)
    expect(run(60, 0).along).toBeCloseTo(-9.6, 1)
    expect(run(20, 32).along).toBeCloseTo(3.1, 1)
    expect(run(60, 32).along).toBeCloseTo(9.4, 1)
    expect(run(20, 32).spin).toBeCloseTo(0.04, 2)
    expect(run(60, 32).spin).toBeCloseTo(0.12, 2)
  })

  test('it lands flat and comes back at its own 0.4 times the tile\'s', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 600, 0))
    const body = one.wake(1)
    let falling = 0
    while (body.velocity.y >= 0) {
      falling = body.velocity.y
      one.frames(1)
    }
    // exe: 0x48D47F..0x48D49C — its pair 0.6 / 0.4; type 0's row of 0x4C0088 is
    // 1638 / 1638 of 4096; 0x410030 — J = (1 + e)·|vn|·m square on. The step that
    // lands it takes the drag and gravity before the answer.
    const closing = (falling * 127) / 128 + 10
    expect(body.velocity.y).toBeCloseTo(-0.4 * (1638 / 4096) * closing, 6)
    // exe: 0x40E875..0x40E8C2 — its lowest corners left 1 to 2 under the ground.
    expect(body.y + 64).toBeGreaterThanOrEqual(1)
    expect(body.y + 64).toBeLessThan(2)
  })

  test('its spin takes 0.195 of the first impulse, and 0.015 from the 37th on', { tag: '@nodata' }, () => {
    const body = wakeProp({ x: 0, y: -1000, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, [64, 64, 64])
    const floor = { box: { centre: { x: 0, y: 0, z: 0 }, axes: propBoxAt(body, body.half).axes, half: [500, 500, 500] as const }, building: false }
    const ground = { height: () => 10000, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => 0 }
    const shares: number[] = []
    for (let i = 0; i < 40; i++) {
      // Pressed into the floor anew each frame: one impulse a step.
      body.y = -560
      body.velocity = { x: 0, y: 0, z: 0 }
      stepProp(body, [floor], ground)
      shares.push(body.share)
    }
    // exe: movement/prop-impulse.md § The bias (0x41067F..0x4106A0), script § 4.
    expect(shares[0]).toBeCloseTo(0.195, 6)
    expect(shares[9]).toBeCloseTo(0.15, 6)
    expect(shares[35]).toBeCloseTo(0.02, 6)
    expect(shares[36]).toBeCloseTo(0.015, 6)
    expect(shares[39]).toBe(shares[36])
  })

  test('it lands on a piece at rest, which does not move', { tag: '@nodata' }, () => {
    const still = record(2, 0, 64, 0)
    const one = field(record(1, 0, 400, 0), still)
    const before = { target: { ...one.target(2)! }, box: { ...one.obstacles.obstacles[1] } }
    const body = one.wake(1)
    let falling = 0
    while (body.velocity.y >= 0) {
      falling = body.velocity.y
      one.frames(1)
    }
    // exe: 0x40F1B2..0x40F20F — its OWN pair squared, e 0.16.
    expect(body.velocity.y).toBeCloseTo(-0.16 * ((falling * 127) / 128 + 10), 6)
    expect(body.y).toBeLessThan(-128)
    // UNCHANGED: the one never woken is the record it was.
    one.frames(20)
    expect(one.target(2)).toEqual(before.target)
    expect(one.obstacles.obstacles[1]).toEqual(before.box)
    expect(one.woken.awake()).toBe(1)
  })

  test('one thrown through a thin piece in a frame is stopped at it', { tag: '@nodata' }, () => {
    // exe: movement/box-box.md § A box through another in one frame — 433 up, as
    // fast as the strongest blast throws it, through a piece 64 thick (0x406E9A).
    const one = field(record(1, 0, 300, 0), record(2, 0, 600, 0, { box: { x: 512, y: 64, z: 512 } }))
    const body = one.wake(1)
    body.velocity = { x: 0, y: -433, z: 0 }
    one.frames(1)
    // Half of itself, its smallest half-extent, short of the face at 568 up
    // (0x4071A5..0x407242), where the two only touch.
    expect(-body.y).toBeGreaterThan(500)
    expect(-body.y).toBeLessThan(570)
    expect(body.velocity.y).toBeGreaterThan(0)
  })
})

test.describe('R2: the rest rule never puts it to sleep', () => {
  test('lying still for far more than 12 frames it is still awake', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 64, 0))
    one.wake(1)
    one.frames(60)
    // exe: 0x415477..0x415480 passes a body with bit 0x20 clear, and the piece
    // clears its own, 0x48E772..0x48E77E.
    expect(one.woken.awake()).toBe(1)
    expect(one.heard).toEqual([])
  })
})

test.describe('R2a: it wears out', () => {
  test('each contact costs an eighth of a point, and past 100 frames the next one breaks it', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 64, 0))
    one.wake(1)
    const health: number[] = []
    for (let i = 0; i < 101; i++) {
      one.frames(1)
      health.push(one.target(1)!.health)
    }
    // exe: 0x48E976..0x48E97C — TakeDamage(0x10), 0x10 of 128 to a point.
    const losses = health.map((left, i) => (i === 0 ? 60 : health[i - 1]) - left)
    expect(new Set(losses)).toEqual(new Set([0, 0.125]))
    expect(losses.filter((lost) => lost > 0).length).toBeGreaterThan(50)
    expect(one.woken.awake()).toBe(1)
    const last = health.at(-1)!
    while (one.target(1) !== undefined) one.frames(1)
    // exe: 0x48EA59..0x48EA6D — the count over 0x64, all it has at the next touch;
    // 0x48D9C2..0x48D9D4 lets only the kinds 0x43..0x4B print it, so a wall prints
    // none (damage/dummy.md).
    expect(one.heard.map((event) => event.kind)).toEqual(['damaged', 'broke'])
    expect(one.heard[0]).toMatchObject({ amount: Math.trunc(last - 0.125), structure: false })
    expect(one.heard[1]).toMatchObject({ target: 1, worn: true })
    expect(one.woken.awake()).toBe(0)
    expect(one.woken.drawn()).toEqual([])
  })

  test('one with no contact outlives the 100 frames', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 4000, 0))
    const body = one.wake(1)
    for (let i = 0; i < 150; i++) {
      body.y = -4000
      body.velocity = { x: 0, y: 0, z: 0 }
      one.frames(1)
    }
    expect(one.target(1)!.health).toBe(60)
  })

  test('a piece of one point breaks at its first contact', { tag: '@nodata' }, () => {
    // exe: 0x48DB20..0x48DB26 — 0x80 less 0x10 is under 0x80.
    const one = field(record(1, 0, 64, 0, { name: 'DUMMY' }, 1))
    one.wake(1)
    one.frames(3)
    expect(one.target(1)).toBeUndefined()
    expect(one.heard.map((event) => event.kind)).toEqual(['broke'])
  })

  test('a target its record makes last past 100 frames prints what it loses then', { tag: '@nodata' }, () => {
    // Field 12 gives it 60 points of its own (objects/name-table.md § A record may
    // carry its own health), so it lives to the count.
    const one = field(record(1, 0, 64, 0, { name: 'TARGET' }, 60))
    one.wake(1)
    while (one.target(1) !== undefined) one.frames(1)
    // exe: 0x48D9C2..0x48D9D4 — TARGET is kind 0x43, the first that prints.
    expect(one.heard.map((event) => event.kind)).toEqual(['damaged', 'broke'])
    expect(one.heard[0]).toMatchObject({ structure: true })
  })

  test('a tilted piece goes at its first touch of the ground', { tag: '@nodata' }, () => {
    // exe: 0x48E956..0x48E966, `[obj+0x8A]`.
    const one = field(record(1, 0, 900, 0, { name: 'BRR02PPP', shape: 1, box: { x: 512, y: 512, z: 1024 } }))
    const body = one.wake(1)
    // exe: objects/ramps.md § The tilted piece's box — the slope's plane, 512 wide
    // each way of it here: 1024 along the slope, 16 through, 724 across.
    expect(body.half.map((half) => Math.round(half * 2))).toEqual([1024, 16, 724])
    let frames = 0
    while (one.target(1) !== undefined && frames < 100) {
      one.frames(1)
      frames++
    }
    expect(frames).toBeLessThan(20)
    expect(one.heard.map((event) => event.kind)).toEqual(['broke'])
  })
})

test('R2b: a kind that does not move goes on its first update', { tag: '@nodata' }, () => {
  // exe: 0x48E748..0x48E752, `[obj+0xB2]` 0 (objects/breakable-wake.md).
  const one = field(record(1, 0, 4000, 0, { name: 'TREEG' }))
  one.wake(1)
  expect(one.heard).toEqual([])
  one.frames(1)
  expect(one.heard.map((event) => event.kind)).toEqual(['broke'])
  expect(one.target(1)).toBeUndefined()
})

test.describe('R3: it is solid where it is', () => {
  test('its box goes with it, and is gone from where it stood', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 64, 0))
    // Feet on the ground walk into it, and feet on its top stand on it.
    expect(one.obstacles.blocks(0, 0, 0, STEP)).toBe(true)
    const body = one.wake(1)
    body.velocity = { x: 60, y: -40, z: 0 }
    one.frames(40)
    expect(body.x).toBeGreaterThan(400)
    const at = { ...one.target(1)! }
    expect(one.obstacles.blocks(0, 0, 0, STEP)).toBe(false)
    expect(one.obstacles.blocks(at.x, at.z, 0, STEP)).toBe(true)
    expect(one.obstacles.standOn(at.x, at.z, at.y - 64, STEP)).toBeCloseTo(at.y - 64, 0)
    expect(one.obstacles.stopper(at.x, at.y, at.z)).toBe(1)
    // …and it is drawn there, and a blast's sweep meets it there (doubled heights).
    expect(one.woken.drawn()[0]).toMatchObject({ id: 1, x: at.x, y: at.y, z: at.z })
    expect(at.box!.centre).toMatchObject({ x: at.x, z: at.z })
    // …and the computer's own field, sent the change, agrees (lib/game/brainPort.ts).
    const far = new ObstacleField([record(1, 0, 64, 0)])
    for (const box of one.obstacles.changes().moved) far.moveTo(box.id, box)
    expect(far.obstacles).toEqual(one.obstacles.obstacles)
  })

  test('turned any way, the box filed is the body\'s own, standing on a side', { tag: '@nodata' }, () => {
    const random = seeded(7)
    const corners = (box: ReturnType<typeof orientedOf>): string[] =>
      [-1, 1]
        .flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [a * box.half[0], b * box.half[1], c * box.half[2]])))
        .map(([a, b, c]) =>
          (['x', 'y', 'z'] as const)
            .map((k) => Math.round((box.centre[k] + a * box.axes[0][k] + b * box.axes[1][k] + c * box.axes[2][k]) * 1000) / 1000 + 0)
            .join()
        )
        .sort()
    for (let i = 0; i < 200; i++) {
      const q = normalized({ x: random() - 0.5, y: random() - 0.5, z: random() - 0.5, w: random() - 0.5 })
      const at = { x: 10, y: -500, z: -20, turn: q }
      const filed = { ...filedBox(at, [32, 64, 160]), id: 1 }
      expect(corners(orientedOf({ ...filed, halfX: filed.halfX, halfZ: filed.halfZ, sloped: false }))).toEqual(
        corners(propBoxAt(at, [32, 64, 160]))
      )
      // Its top face is the one nearest up, never past 55 degrees off it.
      expect(orientedOf({ ...filed, sloped: false }).axes[1].y).toBeGreaterThan(0.577)
    }
  })
})

test.describe('R4: the map\'s edge', () => {
  test('past ±15871 it is put back where the last frame left it, whole, and goes', { tag: '@nodata' }, () => {
    const one = field(record(1, 15800, 4000, 100))
    const body = one.wake(1)
    body.velocity = { x: 50.5, y: 0, z: 0 }
    one.frames(1)
    const last = body.x
    expect(one.heard).toEqual([])
    one.frames(1)
    // exe: 0x48E7B0..0x48E7DD the test; 0x48E877..0x48E8A7 the words the object is
    // filed by, its height left where it was, and `[obj+0x31]` = 1.
    expect(one.heard).toEqual([
      { kind: 'broke', target: 1, at: { x: Math.trunc(last), y: body.y, z: 100 }, bog: false, worn: true }
    ])
    expect(one.target(1)).toBeUndefined()
  })
})

test.describe('what wakes', () => {
  test('a piece the map fixed is refused, and one awake is left as it is', { tag: '@nodata' }, () => {
    // exe: 0x4A97AE..0x4A97BB; 0x4A9741..0x4A9767. Bit 6 of the flags is the fixed bit.
    const one = field(record(1, 0, 4000, 0, { flags: 0x40 }), record(2, 900, 4000, 0))
    expect(one.woken.wake(1)).toBeNull()
    expect(one.target(1)!.atRest).toBe(true)
    const body = one.wake(2)
    body.velocity.x = 12
    expect(one.wake(2)).toBe(body)
    expect(one.woken.awake()).toBe(1)
    // exe: 0x4A97EC — and it is owed no heal-back from then on.
    expect(one.target(2)!.atRest).toBe(false)
    expect(one.woken.wake(3)).toBeNull()
  })

  test('one a blow breaks in the air is gone with the rest', { tag: '@nodata' }, () => {
    const one = field(record(1, 0, 4000, 0))
    one.wake(1)
    one.frames(2)
    one.targets.splice(0, 1)
    expect(one.woken.awake()).toBe(0)
    one.frames(2)
    expect(one.heard).toEqual([])
  })
})
