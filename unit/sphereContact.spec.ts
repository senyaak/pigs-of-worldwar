// PHASE 002 (domain) — where and which way a sphere that touches a box is
// answered (lib/game/sphereContact.ts). Pure.
//
// Every row below is the exe's own routine 0x404200 run by its script in the
// disasm repo, `movement/box-sphere.py`, on a standing jetpack's box (half
// 32 × 64 × 32) about the origin: the normal and the point it wrote. The exe's
// y is up, game space's is down, so a row's y is turned over here.

import { test, expect } from '@playwright/test'

import { UNTURNED } from '../src/lib/game/projectileBody'
import { sphereTouches, turnedBox } from '../src/lib/game/orientedBox'
import type { Oriented, Vec } from '../src/lib/game/orientedBox'
import { seeded } from '../src/lib/game/random'
import { sphereContact } from '../src/lib/game/sphereContact'

const HALF = [32, 64, 32] as const
const UPRIGHT: Oriented = { centre: { x: 0, y: 0, z: 0 }, axes: UNTURNED, half: HALF }
/** …turned 45° about the vertical. */
const TURNED = turnedBox({ x: 0, y: 0, z: 0 }, Math.PI / 4, { pitch: 0, roll: 0 }, HALF)

/** An exe place in game space. */
const up = (x: number, y: number, z: number): Vec => ({ x, y: -y, z })

const ROWS: { at: string; box: Oriented; radius: number; centre: Vec; normal: Vec; point: Vec }[] = [
  {
    at: '120 out along +x, answered by the +z face',
    box: UPRIGHT,
    radius: 100,
    centre: up(120, 0, 0),
    normal: up(0.94, 0, -0.342),
    point: up(32, 0, 32)
  },
  {
    at: 'inside, 20 under the top face',
    box: UPRIGHT,
    radius: 100,
    centre: up(0, 44, 0),
    normal: up(-1, 0, 0),
    point: up(32, 44, 0)
  },
  {
    at: '60 out each past an upright edge',
    box: UPRIGHT,
    radius: 100,
    centre: up(92, 0, 92),
    normal: up(0.707, 0, 0.707),
    point: up(32, 0, 32)
  },
  {
    at: '60, 75 and 0.5 out past a corner',
    box: UPRIGHT,
    radius: 100,
    centre: up(92, 139, 32.5),
    normal: up(0.625, 0.781, 0.005),
    point: up(32, 64, 32)
  },
  {
    at: 'a wide one, the box turned 45°',
    box: TURNED,
    radius: 1024,
    centre: up(1400, 0, 0),
    normal: up(0.999, -0.047, 0),
    point: up(45.25, 64, 0)
  }
]

for (const { at, box, radius, centre, normal, point } of ROWS) {
  test(`#880 a sphere's contact as 0x404200 writes it: ${at}`, { tag: '@nodata' }, () => {
    // exe: movement/box-sphere.md § The test, § What the record says, 0x404200.
    const met = sphereContact(box, centre, radius)
    if (met === null) throw new Error('no contact')
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(met.normal[axis], `the normal's ${axis}`).toBeCloseTo(normal[axis], 2)
      expect(met.point[axis], `the point's ${axis}`).toBeCloseTo(point[axis], 1)
    }
  })
}

test('#880 there is a contact exactly when the two touch', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § When it hits — the area is over 0 exactly on
  // the closed form `sphereTouches` asks, whatever the wrong bound at 0x405DF4
  // makes of its size.
  const random = seeded(880)
  let met = 0
  for (let i = 0; i < 2000; i++) {
    const place = (): number => (random() - 0.5) * 500
    const centre = { x: place(), y: place(), z: place() }
    const box = i % 2 === 0 ? UPRIGHT : TURNED
    const touches = sphereTouches(box, centre, 128)
    expect(sphereContact(box, centre, 128) !== null, JSON.stringify(centre)).toBe(touches)
    if (touches) met++
  }
  expect(met).toBeGreaterThan(200)
  expect(met).toBeLessThan(1800)
})
