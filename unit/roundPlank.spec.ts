// PHASE 002 (domain) — what a flying round makes of a RAMP, whose box is a thin
// turned plank (#393), by its own kind's collider (#880): the null point, a box, a
// sphere. None of them has its middle go through it, however long its step. Pure.
//
// Read in `movement/sweep.md` § The test (the disasm repo): a shape that moved
// farther than its extent (a sphere's radius, a box's smallest half-side, 0x406D31)
// has its centre followed, is set back that much from where it went in, and is
// tested there (0x406E9A..0x4076C2). The null point skips all that and is handed
// its whole travel (`movement/sweep-point-mover.md`, 0x406E7F, 0x405F00). The pair
// tests are 0x4084C0, 0x402610 and 0x404200; the plank is objects/ramps.md's.
//
// The ramp is unit/plank.spec.ts's: its middle 256 up over x 0, z 0, climbing 45°
// along +x, 512 along the slope, 724 across it and 16 thick.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { boxesMet, contactOn } from '../src/lib/game/boxesMet'
import type { BoxesMet, SolidBody } from '../src/lib/game/boxesMet'
import { ObstacleField, orientedOf } from '../src/lib/game/obstacles'
import type { Vec } from '../src/lib/game/orientedBox'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import type { ProjectileBody } from '../src/lib/game/projectileBody'
import type { ProjectileKind } from '../src/lib/game/waterContact'
import { bridgeRamp } from './bridgeRamp'
import { guns, inTheAir } from './roundFlight'

const DIAGONAL = Math.SQRT1_2
/** Half its thickness, and half its width across the slope. */
const HALF_THICK = 8
const HALF_ACROSS = 362

const field = new ObstacleField([bridgeRamp()])

/** `out` square off the middle of the plank's top (negative under it), `across`
 * along its width. */
const off = (out: number, across = 0): Vec => ({ x: -out * DIAGONAL, y: -256 - out * DIAGONAL, z: across })
/** How far square off that middle a place is. */
const outOf = ({ x, y }: Vec): number => -(x + y + 256) * DIAGONAL

/** What a round of `kind` meets having come from one place to the other. */
const step = (kind: ProjectileKind, from: Vec, to: Vec): BoxesMet => boxesMet(field, bodyOf(kind, to, UNTURNED), from)
/** …and one that has not moved. */
const stands = (kind: ProjectileKind, at: Vec): number => step(kind, at, at).boxes.length

const solid = (body: ProjectileBody): SolidBody => {
  if ('point' in body) throw new Error('a point has no size')
  return body
}

/** exe: 0x432243 the null point, a rifle's round; 0x43225C a box 64 a side, the
 * guided missile; 0x4322AE a sphere of 64, a grenade. */
const ROUND: ProjectileKind = 13
const MISSILE: ProjectileKind = 34
const GRENADE: ProjectileKind = 24

test('#393 a point is met anywhere on its step through the plank, and nowhere beside it', { tag: '@nodata' }, () => {
  // exe: 0x4084C0 — where it stands: inside the 16 of it, not the piece's cube.
  expect(stands(ROUND, off(HALF_THICK - 0.1))).toBe(1)
  expect(stands(ROUND, off(HALF_THICK + 0.1))).toBe(0)
  // exe: movement/sweep-point-mover.md — the whole travel, 80 of it here.
  expect(step(ROUND, off(40), off(-40)).boxes, 'down through it').toHaveLength(1)
  expect(step(ROUND, off(-40), off(40)).boxes, 'up through it').toHaveLength(1)
  expect(step(ROUND, off(90), off(10)).boxes, 'short of it').toEqual([])
  expect(step(ROUND, off(40, HALF_ACROSS + 1), off(-40, HALF_ACROSS + 1)).boxes, 'past its side').toEqual([])
})

test('#393 a box is met by its corner where it stands, and set back on the way in when its step was longer', { tag: '@nodata' }, () => {
  // exe: 0x402610 — a box 64 a side, square to the world, has its edge 32·√2 from
  // its middle along the slope's normal.
  const reach = HALF_THICK + 32 / DIAGONAL
  expect(stands(MISSILE, off(reach - 0.1))).toBe(1)
  expect(stands(MISSILE, off(reach + 0.1))).toBe(0)
  // Clear of it at both ends of a step of 160: met, and left 32, its extent
  // (0x402210), short of the face it went in by (0x4071A5..0x407242).
  const { boxes, body } = step(MISSILE, off(80), off(-80))
  expect(boxes, 'through it').toHaveLength(1)
  const contact = contactOn(solid(body), orientedOf(boxes[0]))
  if (contact === null || !('box' in body)) throw new Error('no contact')
  expect(outOf(body.box.centre)).toBeCloseTo(HALF_THICK + 32, 6)
  // exe: 0x403320 — pushed back out of the top it came in by.
  expect(contact.normal.x).toBeCloseTo(-DIAGONAL, 6)
  expect(contact.normal.y).toBeCloseTo(-DIAGONAL, 6)
})

test('#393 a sphere is met by its radius where it stands, and on the way in when its step was longer', { tag: '@nodata' }, () => {
  // exe: 0x404200 — out to its radius from the face.
  const reach = HALF_THICK + 64
  expect(stands(GRENADE, off(reach - 0.1))).toBe(1)
  expect(stands(GRENADE, off(reach + 0.1))).toBe(0)
  // Clear of it at both ends of a step of 200.
  for (const side of [1, -1]) {
    const { boxes, body } = step(GRENADE, off(100 * side), off(-100 * side))
    expect(boxes, 'through it').toHaveLength(1)
    const contact = contactOn(solid(body), orientedOf(boxes[0]))
    if (contact === null || !('sphere' in body)) throw new Error('no contact')
    // exe: 0x407083..0x40762E — left on the side it came from, a radius short of
    // the face or half that, and pushed back out that way.
    expect(outOf(body.sphere) * side).toBeGreaterThanOrEqual(HALF_THICK + 32 - 1e-6)
    expect(contact.normal.y * side).toBeCloseTo(-DIAGONAL, 6)
  }
})

test("#393 a box or a sphere whose middle misses the plank's edge goes by it in a long step", { tag: '@nodata' }, () => {
  // exe: movement/box-box.md § A box through another in one frame, "Past the edge"
  // — only the centre is followed (0x406FE5), and at the end it is clear.
  const past = HALF_ACROSS + 20
  for (const [kind, far] of [
    [MISSILE, 80],
    [GRENADE, 100]
  ] as const) {
    expect(stands(kind, off(0, past)), 'its side reaches it').toBe(1)
    expect(step(kind, off(far, past), off(-far, past)).boxes).toEqual([])
  }
})

test("#393 a rifle's round flown at the ramp ends on it", { tag: '@nodata' }, () => {
  // Level along +z at a ramp turned a quarter, which slopes that way: 80 a test at
  // the most, and the plank 22.6 deep along the round's line.
  const { bullets, ends } = guns({ obstacles: new ObstacleField([bridgeRamp(0)]) })
  // exe: 0x432243, movement/sweep-point-mover.md — met wherever its tests fall.
  for (let start = 0; start < 80; start += 10) {
    bullets.release(7, { x: 0, y: -256, z: -300 - start }, 0, 0, undefined)
  }
  for (let i = 0; i < 25; i++) bullets.update(FRAME_SECONDS)
  expect(ends()).toHaveLength(8)
  for (const { z } of ends()) {
    expect(z).toBeGreaterThanOrEqual(-HALF_THICK / DIAGONAL)
    expect(z).toBeLessThanOrEqual(HALF_THICK / DIAGONAL + 80)
  }
})

test('#393 a grenade thrown down at the ramp comes back off its slope', { tag: '@nodata' }, () => {
  // Falling straight at the middle of the slope, 45° up along +x.
  const { lobs, shot } = inTheAir(19, { x: 0, y: -700, z: 0 }, { x: 0, y: 100, z: 0 }, { obstacles: field })
  let lowest = Infinity
  for (let i = 0; i < 8; i++) {
    lobs.update(FRAME_SECONDS)
    lowest = Math.min(lowest, outOf(shot))
  }
  // exe: 0x404200, 0x414010 — back along the slope's own normal, down the hill.
  expect(shot.vx).toBeLessThan(0)
  expect(lowest, 'never under it').toBeGreaterThan(HALF_THICK)
})
