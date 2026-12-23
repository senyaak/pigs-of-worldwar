// PHASE 002 (domain) — A PIG IN THE AIR MEETS AN OBJECT'S SIDE: one contact,
// answered by the pig body's own response, and off again (#771;
// `movement/pig-contact.md`, `movement/flight-spin.md`). Pure, no Electron.
//
// The second half is the line under the turn's end: a turn waits for every body
// in the air (`movement/flight-asleep.md`, 0x4952D4), so a thrown pig that never
// comes to rest is a battle that never goes on.

import { test, expect } from '@playwright/test'

import { FIXED, FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import type { Bounciness, Velocity } from '../src/lib/game/ballistics'
import { sweepFlight } from '../src/lib/game/flightContact'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField, PIG_HEIGHT } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { PIG_HALF } from '../src/lib/game/pigBox'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { MapObject } from '../src/lib/formats/pog'
import { acrossTo, downTo } from './airFixture'
import { terrain } from './fixture'
import { unturnedYaw } from './unturnedYaw'

const STILL = { walk: 0, turn: 0, jump: false }
const FLAT = terrain(() => 0)

/** A .POG record standing on the ground of height 0 unless `lift` raises it, with
 * only the fields collision reads, turned by `turn` alone. */
const record = (
  name: string,
  { id = 1, x = 0, z = 0, size = [512, 512, 512], lift = 0, turn = 0 }: { id?: number; x?: number; z?: number; size?: [number, number, number]; lift?: number; turn?: number } = {}
): MapObject => ({
  name,
  id,
  type: 0,
  x,
  y: size[1] / 2 + lift,
  z,
  yaw: unturnedYaw(name) + turn,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: size[0], y: size[1], z: size[2] },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31)
})

/** Where a pig's middle is with its side on a face at `face`, to its −x. */
const beside = (face: number): number => face - PIG_HALF[0]

/** A pig thrown at (x, y, z), `v` exe units a frame, game space. */
function thrown(ground: TerrainQuery, at: { x: number; y: number; z: number }, v: Velocity, obstruction: Obstruction): LocomotionState {
  const state = createLocomotion(ground, at.x, at.z, 0, { y: at.y, obstruction })
  state.y = at.y
  state.airborne = {
    vx: fromExeSpeed(v.x),
    vy: fromExeSpeed(v.y),
    vz: fromExeSpeed(v.z),
    bouncing: true,
    pushIn: null,
    hurled: true
  }
  return state
}

/** The throw whose first frame ENDS on `v`, which is what a contact in it is answered
 * with (unit/airFixture.ts). */
const arriving = (v: Velocity): Velocity => ({ x: acrossTo(v.x), y: downTo(v.y), z: acrossTo(v.z) })

/** Its velocity now, exe units a frame. */
const speedOf = (state: LocomotionState): Velocity => {
  const a = state.airborne
  expect(a, 'still in the air').not.toBeNull()
  if (a === null) return { x: NaN, y: NaN, z: NaN }
  return { x: a.vx * FRAME_SECONDS, y: a.vy * FRAME_SECONDS, z: a.vz * FRAME_SECONDS }
}

/** One short step, of a pig already at the face. */
const HAIR = 1 / 600

const fixed = (pair: Bounciness): [number, number] => [Math.round(pair.friction * FIXED), Math.round(pair.restitution * FIXED)]

// ——— R1: off the side ———

test('R1 #771: a pig thrown into a crate’s side comes back off it at 0.42 of its speed, and the crate stays', { tag: '@nodata' }, () => {
  const field = new ObstacleField([record('CRATE1')])
  const before = JSON.stringify(field.obstacles)
  // exe: movement/pig-contact.md, 0x411652..0x4116AF — a body at rest is met with
  // the pig's own pair squared, 0.65² = 0.4225 back along the face's normal; the
  // note's own row, 100 in and 100 along: 42.2 back and 91.1 along.
  const pig = thrown(FLAT, { x: beside(-256) - 1, y: -100, z: 0 }, arriving({ x: 100, y: 0, z: 100 }), field)
  updateLocomotion(pig, FLAT, STILL, HAIR, field)
  const out = speedOf(pig)
  expect(out.x).toBeCloseTo(-42.2, 0)
  expect(out.z).toBeCloseTo(91.1, 0)
  // It is at the face, and the crate has not moved.
  expect(pig.x).toBeLessThanOrEqual(beside(-256))
  expect(pig.x).toBeCloseTo(beside(-256), 0)
  expect(JSON.stringify(field.obstacles)).toBe(before)
  // …and goes on off it: away from the face, frame after frame. The answer moves it
  // from the next frame on (0x4166A0: the contacts come after the move), so the rest of
  // this one is along the face.
  const x = pig.x
  updateLocomotion(pig, FLAT, STILL, FRAME_SECONDS - HAIR, field)
  expect(pig.x).toBeCloseTo(x, 6)
  updateLocomotion(pig, FLAT, STILL, FRAME_SECONDS, field)
  expect(pig.x).toBeLessThan(x - 35)
})

test('R1 #771: a building’s side answers with the building’s own pair', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x412070, 0x43F339..0x43F356 — 0.6 / 0.4: 26.0
  // back and 81.1 along, the note's row.
  const field = new ObstacleField([record('PILLBOX')])
  const pig = thrown(FLAT, { x: beside(-256) - 1, y: -100, z: 0 }, arriving({ x: 100, y: 0, z: 100 }), field)
  updateLocomotion(pig, FLAT, STILL, HAIR, field)
  const out = speedOf(pig)
  expect(out.x).toBeCloseTo(-26.0, 0)
  expect(out.z).toBeCloseTo(81.1, 0)
})

test('R1 #771: a crate turned 45° throws the pig off along its own face', { tag: '@nodata' }, () => {
  // exe: movement/box-box.md § What the record says, 0x403320 — the normal is the
  // face of the box that was hit, in the way that box is turned. Thrown along +x
  // against the middle of a face looking (−1, 0, −1)/√2: 100 in is 70.7 along the
  // normal and 70.7 across it. Back comes 0.4225 · 70.7 = 29.9, and the friction
  // takes 0.0625 · 1.4225 · 70.7 = 6.3 of the 70.7 across, 64.4.
  const field = new ObstacleField([record('CRATE1', { turn: Math.PI / 4 })])
  const face = 256 / Math.SQRT2
  const reach = PIG_HALF[0] // the pig's corner, (80, 80), is the part that touches
  const pig = thrown(FLAT, { x: -face - reach - 1, y: -100, z: -face - reach }, arriving({ x: 100, y: 0, z: 0 }), field)
  updateLocomotion(pig, FLAT, STILL, HAIR, field)
  const out = speedOf(pig)
  expect((-out.x - out.z) / Math.SQRT2, 'out along the face’s normal').toBeCloseTo(29.9, 0)
  expect((out.x - out.z) / Math.SQRT2, 'and on along the face').toBeCloseTo(64.4, 0)
})

test('R1 #771: a throw past the box’s own half-width a frame is met at the face it went in by', { tag: '@nodata' }, () => {
  // exe: movement/box-box.md § A box through another in one frame, 0x406D31..0x406D41,
  // 0x407083..0x4072B1 — a move longer than 80 has the way followed, so 216, the
  // most a blast throws across, does not carry a pig through a crate 64 wide.
  const field = new ObstacleField([record('CRATE2', { size: [64, 512, 512] })])
  const pig = thrown(FLAT, { x: beside(-32) - 20, y: -100, z: 0 }, { x: 216, y: 0, z: 0 }, field)
  updateLocomotion(pig, FLAT, STILL, FRAME_SECONDS, field)
  expect(pig.x).toBeCloseTo(beside(-32), -0.5)
  expect(speedOf(pig).x).toBeLessThan(-80)
})

test('a side is no landing: the flying clip stays on, and no thud, dust or fall is heard of', { tag: '@nodata' }, () => {
  // exe: the gate 0x479AD0 refuses a face that does not look up, 0.65 of it
  // (0x479B04..0x479B1A), so the impact handler 0x470D10 is never called
  // (`movement/pig-lands-on-pig.md` § FLYING's arm, 0x477783).
  const field = new ObstacleField([record('CRATE1')])
  for (const speed of [100, 10]) {
    const pig = thrown(FLAT, { x: beside(-256) - 0.1, y: -100, z: 0 }, { x: speed, y: 0, z: 0 }, field)
    updateLocomotion(pig, FLAT, STILL, HAIR, field)
    // Under 25 too: no settle on a side (0x4711DE is the handler's own).
    expect(speedOf(pig).x, `${speed} a frame`).toBeLessThan(0)
    expect(pig.impact).toBeNull()
    updateLocomotion(pig, FLAT, STILL, HAIR, field)
    expect(pig.clip).not.toBe(ANIM.BOUNCE)
  }
})

// ——— R2: one contact ———

test('R2 #771: the meeting halves the spin once and steps the pair once', { tag: '@nodata' }, () => {
  // High up a tall one, so the six frames hold no landing.
  const tall = new ObstacleField([record('CRATE1', { size: [512, 4096, 512] })])
  const pig = thrown(FLAT, { x: beside(-256) - 1, y: -2000, z: 0 }, { x: 60, y: 0, z: 0 }, tall)
  pig.spin = 100
  for (let frame = 0; frame < 6; frame++) updateLocomotion(pig, FLAT, STILL, FRAME_SECONDS, tall)
  // exe: movement/flight-spin.md, 0x4776D2..0x4776DF — halved by the contact.
  expect(pig.spin).toBe(50)
  // exe: movement/pig-contact.md, 0x477718..0x47777A — friction +0x15E, restitution
  // −0x199: 0x400 / 0xA66 to 0x55E / 0x8CD.
  expect(fixed(pig.bounciness)).toEqual([0x55e, 0x8cd])
  expect(speedOf(pig).x, 'and it is on its way').toBeLessThan(0)
})

// ——— the edges of a side ———

test('rising past the edge of a crate’s top the pig goes on over it; coming down onto the edge it lands on it', { tag: '@nodata' }, () => {
  // exe: movement/box-box.md § What the record says — with the feet a little under
  // the top the line from the pig's middle to the overlap passes through the top,
  // so the normal is up; movement/pig-contact.md, 0x41211D..0x41212C — a pig going
  // up off it is not closing, and nothing is answered.
  const field = new ObstacleField([record('CRATE1')])
  const top = -512
  const up = thrown(FLAT, { x: beside(-256) - 1, y: top + 10, z: 0 }, { x: 60, y: -60, z: 0 }, field)
  updateLocomotion(up, FLAT, STILL, FRAME_SECONDS, field)
  expect(speedOf(up).x, 'carried on over').toBeGreaterThan(50)
  // exe: 0x410DF3..0x410F0F — a frame's move is the speed less its 128th.
  expect(up.x).toBeCloseTo(beside(-256) - 1 + (60 * 127) / 128, 6)
  expect(up.impact, 'nothing landed on').toBeNull()
  // exe: 0x479B04..0x479B1A, 0x4777E2 — that face looking up is a landing: the
  // object's top, its thud and all.
  const down = thrown(FLAT, { x: beside(-256) - 1, y: top + 10, z: 0 }, { x: 60, y: 60, z: 0 }, field)
  updateLocomotion(down, FLAT, STILL, FRAME_SECONDS, field)
  expect(down.impact).toMatchObject({ flying: true, onObject: true })
  expect(down.y).toBe(top)
  expect(speedOf(down).y, 'and bounces up off it').toBeLessThan(0)
})

test('a pig thrown up under an overhang comes back down off its underside', { tag: '@nodata' }, () => {
  // exe: movement/box-box.md, 0x403320 — the hit box's lower face, its normal
  // down; met at rest, 0.4225 of the rise comes back (0x411662..0x41167C).
  const eaves = new ObstacleField([record('CRATE1', { lift: 600 })])
  const pig = thrown(FLAT, { x: 0, y: -(600 - PIG_HEIGHT) + 1, z: 0 }, arriving({ x: 0, y: -100, z: 0 }), eaves)
  updateLocomotion(pig, FLAT, STILL, HAIR, eaves)
  expect(speedOf(pig).y).toBeCloseTo(42.2, 0)
  expect(pig.y - PIG_HEIGHT, 'its head is under it').toBeGreaterThanOrEqual(-600)
})

// ——— it always comes to rest ———

/** Fly it until it is down, at most `seconds`; how long it took. */
function rests(ground: TerrainQuery, state: LocomotionState, obstruction: Obstruction, seconds = 20): number {
  for (let t = 0; t < seconds; t += FRAME_SECONDS) {
    if (state.airborne === null) return t
    updateLocomotion(state, ground, STILL, FRAME_SECONDS, obstruction)
  }
  return Infinity
}

/** Throws of every way round and some strengths, a blast's 2 up to 1 across
 * (`weapons/fire/blast-push-projectile.md`, 0x40A500). */
const THROWS: Velocity[] = [20, 60, 120, 216].flatMap((across) =>
  [0, 1, 2, 3, 4, 5, 6, 7].flatMap((eighth) => {
    const bearing = (eighth / 8) * 2 * Math.PI
    return [0.2, 2].map((rise) => ({ x: across * Math.sin(bearing), y: -across * rise, z: across * Math.cos(bearing) }))
  })
)

test('a thrown pig comes to rest on a slope against an object’s side', { tag: '@nodata' }, () => {
  // Rise over run, the side met uphill and down; flat at the foot and the head,
  // as a hill is.
  for (const grade of [-4, -2, -1, -0.5, 0.5, 1, 2, 4]) {
    const slope = terrain((x) => Math.min(4000, Math.max(0, 2000 + grade * x)))
    const field = new ObstacleField([record('CRATE1', { lift: 1400, size: [512, 1600, 2048] })])
    for (const v of THROWS) {
      const x = beside(-256) - 1
      const pig = thrown(slope, { x, y: slope.height(x, 0) - 1, z: 0 }, v, field)
      expect(rests(slope, pig, field), `grade ${grade}, ${JSON.stringify(v)}`).toBeLessThan(20)
    }
  }
})

test('a thrown pig comes to rest in a corner between two objects, and between two that face each other', { tag: '@nodata' }, () => {
  const corner = new ObstacleField([
    record('CRATE1', { id: 1, x: 0, size: [512, 2048, 2048] }),
    record('CRATE2', { id: 2, x: -1024, z: 600, size: [2048, 2048, 512] })
  ])
  // A slot the pig just fits, 170 across, and one it stands in with no room at all.
  for (const gap of [170, 150]) {
    const slot = new ObstacleField([
      record('CRATE1', { id: 1, x: 0, size: [512, 2048, 2048] }),
      record('CRATE2', { id: 2, x: -512 - gap, size: [512, 2048, 2048] })
    ])
    for (const v of THROWS) {
      const pig = thrown(FLAT, { x: -256 - gap / 2, y: -1, z: 0 }, v, slot)
      expect(rests(FLAT, pig, slot), `slot ${gap}, ${JSON.stringify(v)}`).toBeLessThan(20)
    }
  }
  for (const v of THROWS) {
    const pig = thrown(FLAT, { x: beside(-256) - 1, y: -1, z: 344 - PIG_HALF[2] - 1 }, v, corner)
    expect(rests(FLAT, pig, corner), JSON.stringify(v)).toBeLessThan(20)
  }
})

test('the acting pig comes to rest between an object and the line that holds it', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x46D5B2..0x46D721 — past ±0x3000 the acting pig is
  // put back at ±12256 and stilled.
  const field = new ObstacleField([record('CRATE1', { x: WORLD_LIMIT - 400, size: [512, 2048, 2048] })])
  for (const v of THROWS) {
    const pig = thrown(FLAT, { x: WORLD_LIMIT - 60, y: -1, z: 0 }, v, field)
    pig.heldAtLimit = true
    expect(rests(FLAT, pig, field), JSON.stringify(v)).toBeLessThan(20)
  }
})

test('a thrown pig comes to rest under an overhang, and one that starts inside an object gets out of it', { tag: '@nodata' }, () => {
  const eaves = new ObstacleField([
    record('CRATE1', { id: 1, lift: 400, size: [2048, 512, 2048] }),
    record('CRATE2', { id: 2, x: 600, size: [512, 400, 2048] })
  ])
  const slope = terrain((x) => Math.max(0, x / 4))
  for (const v of THROWS) {
    const pig = thrown(slope, { x: 200, y: slope.height(200, 0) - 1, z: 0 }, v, eaves)
    expect(rests(slope, pig, eaves), JSON.stringify(v)).toBeLessThan(20)
  }
  const crate = new ObstacleField([record('CRATE1', { size: [512, 2048, 512] })])
  for (const v of THROWS) {
    const pig = thrown(FLAT, { x: beside(-256) + 40, y: -1, z: 0 }, v, crate)
    expect(rests(FLAT, pig, crate), `from inside, ${JSON.stringify(v)}`).toBeLessThan(20)
  }
})

// ——— the sweep by itself ———

test('a way with nothing on it is gone the whole way; a body leaving an object it is in is let go', { tag: '@nodata' }, () => {
  const from = { x: 0, y: 0, z: 0 }
  const to = { x: 300, y: 0, z: 0 }
  expect(sweepFlight(from, to, { vx: 300, vy: 0, vz: 0 }, NO_OBSTACLES)).toEqual({ at: to, sides: [], top: null })
  // exe: movement/pig-contact.md, 0x41211D..0x41212C — nothing answers two bodies
  // that are not closing.
  const field = new ObstacleField([record('CRATE1')])
  const inside = { x: beside(-256) + 40, y: 0, z: 0 }
  const out = { x: beside(-256) + 10, y: 0, z: 0 } // still in it, by less
  expect(field.touches(inside).length, 'in it').toBe(1)
  expect(sweepFlight(inside, out, { vx: -50, vy: 0, vz: 0 }, field)).toEqual({ at: out, sides: [], top: null })
})
