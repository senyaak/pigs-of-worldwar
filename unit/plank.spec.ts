// PHASE 002 (domain) — A RAMP, STEP OR ROOF PIECE IS A THIN TURNED PLANK to
// everything that meets it (#393): how a pig's box rests on it, where its edges
// are, and which way a body that runs into it is pushed back.
//
// The plank's size and turn are objects/ramps.md § The tilted piece's box
// (0x4AAED8..0x4AAF3E, 0x4AAD65..0x4AAE86); what a pig's box makes of a box is
// movement/collision-box.md and movement/box-box.md (0x402610, its crossings of
// edges and faces 0x401000); what a point makes of one is movement/box-point.md
// (0x405F00). The walks over CAMP's and ISLAND's own pieces are
// e2e/002/ramp.spec.ts's.
//
// One BRID2_S stands on flat ground, its middle at x 0, z 0 and 256 up, climbing
// 512 along +x. Cut through its slope at 45°, the plank is 512 long and 16 thick
// about that middle, so its four corners are at (exe units, x and height):
//
//   lower end   (−186.7, 80.6) over (−175.4, 69.3)
//   upper end   ( 175.4, 442.7) over ( 186.7, 431.4)
//
// which are ±256·cos 45° and ±8·sin 45° either way. Heights are written UP here;
// the game's Y counts down.

import { test, expect } from '@playwright/test'

import { SHAPE_PIECE, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { boxEntry } from '../src/lib/game/boxEntry'
import { sweepFlight } from '../src/lib/game/flightContact'
import { ObstacleField, orientedOf } from '../src/lib/game/obstacles'
import type { Vec } from '../src/lib/game/orientedBox'

/** The step up `TryMove` allows, 128 (movement/step.md, 0x478EF9..0x4790D4). */
const STEP_UP = 128
/** Half a pig's box across, and its height (0x466F19). */
const PIG_SIDE = 80
/** One side of a 45° right triangle over its long side. */
const DIAGONAL = Math.SQRT1_2

/** A shipped BRID2_S's own fields: 512 on every side, field 11 = 1. Field 5 is
 * 0x400, the yaw that leaves the art as authored (0x48D54C). */
function bridgeRamp(): MapObject {
  const fields = new Int16Array(31)
  fields[1] = 256
  fields[3] = 7
  fields[5] = 0x400
  fields[8] = 8
  fields[9] = 8
  fields[10] = 8
  fields[11] = SHAPE_PIECE
  return objectFromFields('BRID2_S', fields)
}

const field = new ObstacleField([bridgeRamp()])
const plank = orientedOf(field.obstacles[0])

/** The height a pig over (x, z) is held at, coming from well over the piece. */
const heldAt = (x: number, z = 0): number | null => {
  const y = field.standOn(x, z, -1000, 0)
  return y === null ? null : -y
}

/** Whether the piece stops a pig whose step ends at (x, z), its feet `up`. */
const stops = (x: number, z: number, up: number): boolean => field.blocks(x, z, -up, STEP_UP)

const expectNormal = (normal: Vec, x: number, y: number, z: number, what: string): void => {
  expect(normal.x, `${what} x`).toBeCloseTo(x, 6)
  expect(normal.y, `${what} y`).toBeCloseTo(y, 6)
  expect(normal.z, `${what} z`).toBeCloseTo(z, 6)
}

test("R1 WHEN a pig is on the piece THEN its box rests on the turned top face, by its uphill side", { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x4AAB4A, 0x401000 — the pig's box, 80 each
  // way and never turned, against the turned plank. The top face is 8/cos 45° =
  // 11.31 over the slope's middle line, and the box's uphill side is 80 further
  // up the slope than its middle: 80 higher at 45°.
  const face = (x: number): number => 256 + x + 8 / DIAGONAL
  for (const x of [-200, -100, 0, 50]) expect(heldAt(x), `at ${x}`).toBeCloseTo(face(x + PIG_SIDE), 3)
})

test("R1 WHEN it reaches the slope's upper edge THEN that edge holds it, and past it nothing does", { tag: '@nodata' }, () => {
  // exe: 0x401000 — an edge of one box in a face of the other. The upper edge is
  // at (175.4, 442.7): the box's bottom lies on it from the moment its uphill
  // side is over it until its downhill side is.
  const edge = { x: (256 - 8) * DIAGONAL, up: 256 + (256 + 8) * DIAGONAL }
  for (const x of [edge.x - 79, edge.x, edge.x + 79]) expect(heldAt(x), `at ${x}`).toBeCloseTo(edge.up, 3)
  // The end face, looking up and away, goes on 11.3 further; then it is off.
  expect(heldAt((256 + 8) * DIAGONAL + PIG_SIDE + 0.01)).toBeNull()
})

test('R1 WHEN a pig walks at it THEN the lower edge is a step up and the slope past it a wall', { tag: '@nodata' }, () => {
  // exe: movement/step.md, 0x478EF9..0x4790D4 — the box where the step ends, then
  // raised by up to 128. The lower edge is 80.6 up; a step that ends with the
  // uphill side 47.4 past it needs 128.
  const lip = -(256 + 8) * DIAGONAL
  expect(heldAt(lip - PIG_SIDE - 0.01), 'short of it').toBeNull()
  expect(stops(lip - PIG_SIDE + 20, 0, 0), 'its front 20 past the edge').toBe(false)
  expect(stops(lip - PIG_SIDE + 47, 0, 0), '47 past').toBe(false)
  expect(stops(lip - PIG_SIDE + 48, 0, 0), '48 past').toBe(true)
})

test('R1 WHEN a pig is under it THEN it goes as far as its head does, and no wall stands under the slope', { tag: '@nodata' }, () => {
  // exe: movement/sweep.md, 0x406BB0 — box against box, and the plank is all there
  // is: 16 thick. Its underside is 11.31 under the middle line, so a pig 320 tall
  // fits where its downhill side is over 75.3 up the slope from the middle.
  const under = 320 - 256 + 8 / DIAGONAL + PIG_SIDE
  expect(stops(under - 1, 0, 0), 'its head in the plank').toBe(true)
  expect(stops(under + 1, 0, 0), 'its head clear').toBe(false)
  expect(stops(230, 0, 0), 'under the upper end').toBe(false)
})

test('R3 WHEN a pig walks beside the piece THEN the plank sticks out 106 past its side, and leaves the ends of the slope bare', { tag: '@nodata' }, () => {
  // exe: 0x4AAED8..0x4AAF3E — the sides exchanged: 512 along the slope, 724 across
  // it, on a piece 512 wide whose slope is 724 long. So the plank's side is 362
  // from the middle, the piece's 256.
  expect(heldAt(0, 256 + 105), 'over the overhang').toBeCloseTo(heldAt(0) ?? Number.NaN, 6)
  expect(heldAt(0, 362 + PIG_SIDE - 1), 'by its last unit').not.toBeNull()
  expect(heldAt(0, 362 + PIG_SIDE + 1), 'past it').toBeNull()
  expect(stops(0, 362 + PIG_SIDE - 1, 0), 'and it is a wall beside the slope').toBe(true)
  expect(stops(0, 362 + PIG_SIDE + 1, 0)).toBe(false)
  // The slope the art draws starts at −256, on the ground; the plank at −186.7. A
  // pig whose front is 60 over the drawn slope has nothing under it yet.
  expect(heldAt(-256 - PIG_SIDE + 60)).toBeNull()
})

test('R4 WHEN a point enters the plank through a face THEN it is pushed back out along that face', { tag: '@nodata' }, () => {
  // exe: 0x405F00, 0x4053F0, 0x405190 (movement/box-point.md § What the record
  // says) — met where it crossed the face it came in by, the normal that face's
  // own, out of the box, however far through it went. Y counts down.
  const from = (along: number, thick: number, across: number): Vec => ({
    // A point of the plank's own frame: up the slope, out of its top, across it.
    x: (along - thick) * DIAGONAL,
    y: -256 - (along + thick) * DIAGONAL,
    z: across
  })
  const ways: [string, Vec, Vec, Vec, Vec][] = [
    ['down on its top', from(0, 200, 0), from(0, -200, 0), from(0, 8, 0), { x: -DIAGONAL, y: -DIAGONAL, z: 0 }],
    ['up at its underside', from(30, -90, 0), from(30, 0, 0), from(30, -8, 0), { x: DIAGONAL, y: DIAGONAL, z: 0 }],
    ['at its lower end', from(-400, 0, 0), from(-100, 0, 0), from(-256, 0, 0), { x: -DIAGONAL, y: DIAGONAL, z: 0 }],
    ['at its upper end', from(400, 0, 0), from(100, 0, 0), from(256, 0, 0), { x: DIAGONAL, y: -DIAGONAL, z: 0 }],
    ['at its near side', from(0, 0, 500), from(0, 0, 300), from(0, 0, 362), { x: 0, y: 0, z: 1 }],
    ['at its far side', from(0, 0, -500), from(0, 0, -300), from(0, 0, -362), { x: 0, y: 0, z: -1 }]
  ]
  for (const [what, was, now, at, out] of ways) {
    const met = boxEntry(plank, was, now)
    if (met === null) throw new Error(`${what}: not met`)
    expectNormal(met.normal, out.x, out.y, out.z, what)
    expectNormal(met.point, at.x, at.y, at.z, `${what}, the point`)
  }
})

test('R4 WHEN a point starts inside the plank THEN it is pushed straight up, and one going out is not met', { tag: '@nodata' }, () => {
  // exe: 0x4063A2..0x40640C, 0x406427 — no face crossed going in and inside now:
  // the world's up, not the slope's. Out of it: no contact at all.
  const middle = { x: 0, y: -256, z: 0 }
  const met = boxEntry(plank, middle, { x: 3, y: -256, z: 0 })
  if (met === null) throw new Error('not met')
  expectNormal(met.normal, 0, -1, 0, 'inside')
  expect(boxEntry(plank, middle, { x: 0, y: -600, z: 0 }), 'going out').toBeNull()
})

test("R4 WHEN a pig in the air runs into it THEN it is stopped on the face it met, and pushed out along it", { tag: '@nodata' }, () => {
  // exe: movement/box-box.md § What the record says, 0x403320 — the box-and-box
  // contact's normal is an axis of the box that was hit, here the plank's own.
  /** A pig flung from `from` along `way`: the one face it meets. */
  const flung = (from: Vec, way: Vec): { normal: Vec; at: Vec; up: boolean } => {
    const to = { x: from.x + way.x, y: from.y + way.y, z: from.z + way.z }
    const swept = sweepFlight(from, to, { vx: way.x, vy: way.y, vz: way.z }, field)
    const faces = swept.top === null ? [...swept.sides] : [swept.top, ...swept.sides]
    expect(faces, 'one contact').toHaveLength(1)
    return { normal: faces[0].normal, at: swept.at, up: swept.top !== null }
  }
  // Uphill into the slope from over its foot: its top, which looks up by cos 45°
  // = 0.707, more than the 0.65 a landing asks (0x4BD344).
  const slope = flung({ x: -300, y: -200, z: 0 }, { x: 200, y: 0, z: 0 })
  expectNormal(slope.normal, -DIAGONAL, -DIAGONAL, 0, 'the slope')
  expect(slope.up).toBe(true)
  // Rising under it: its underside, the way it came from.
  const head = flung({ x: 100, y: 60, z: 0 }, { x: 0, y: -120, z: 0 })
  expectNormal(head.normal, DIAGONAL, DIAGONAL, 0, 'the underside')
  // Across, at the overhang: its side, 362 + 80 out, found to within a unit.
  const side = flung({ x: 0, y: -100, z: 600 }, { x: 0, y: 0, z: -240 })
  expectNormal(side.normal, 0, 0, 1, 'the side')
  expect(side.at.z, 'put back on the face').toBeGreaterThanOrEqual(362 + PIG_SIDE)
  expect(side.at.z, 'put back on the face').toBeLessThan(362 + PIG_SIDE + 1)
})

test('R4 WHEN a round goes right through the plank between two tests THEN it is stopped all the same', { tag: '@nodata' }, () => {
  // exe: movement/sweep-point-mover.md — a point is tested with the whole of its
  // travel, so none passes through a box 16 thick, however fast it flies.
  const { id } = field.obstacles[0]
  expect(field.stopper(40, -256, 0, { x: -40, y: -256, z: 0 }), 'through it').toBe(id)
  expect(field.stopper(40, -256, 0), 'nothing where it ends').toBeNull()
  expect(field.stopper(40, -256, 400, { x: -40, y: -256, z: 400 }), 'past its side').toBeNull()
})
