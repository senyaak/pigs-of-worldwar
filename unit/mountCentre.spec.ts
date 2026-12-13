// WHERE A MOUNT IS DRAWN FROM (lib/game/mountCentre.ts): a set-down hull at its
// body, anything else at its box's middle. Pure: the ground is a function.
//
// `[exe]` objects/vehicle-art.md: the draw 0x45E110 hands the renderer the
// body's position (0x45E122) with nothing added, for every vehicle (the draw
// table 0x44E5E8 entry 1); the set-down 0x49E720 puts that body half its depth,
// 96, over the highest ground under its probes
// (objects/vehicle-collision.md § Setting the hull down).

import { test, expect } from '@playwright/test'

import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { levelLean } from '../src/lib/game/hullLean'
import type { Ground } from '../src/lib/game/hullLean'
import { setDownBody, setDownBox, setDownInPlace } from '../src/lib/game/hullSetDown'
import type { Building } from '../src/lib/game/indoors'
import { mountCentre } from '../src/lib/game/mountCentre'
import type { Obstacle } from '../src/lib/game/obstacles'

/** The vehicle kinds by their place in the exe's name table (lib/game/vehicles.ts). */
const AMLAUNCH = 0
const AM_TANK = 1
const TANK = 3
const CARRY = 4
const AIRSHIP1 = 5

/** A record's box 384 high, its bottom on the ground at −500 (Y-down) — every
 * shipped vehicle record's box is 384 high. */
const box = (): Obstacle => ({
  id: 1,
  x: 300,
  z: -200,
  top: -884,
  bottom: -500,
  halfX: 320,
  halfZ: 192,
  turn: 0.4,
  sloped: false
})

const vehicle = (kind: number, at: Obstacle): Pick<Building, 'box' | 'mount' | 'kind' | 'lean'> => ({
  mount: 'vehicle',
  kind,
  box: at,
  lean: levelLean()
})

test.describe('a hull is drawn at its body', () => {
  for (const [name, kind] of [
    ['AMLAUNCH', AMLAUNCH],
    ['AM_TANK', AM_TANK],
    ['TANK', TANK],
    ['CARRY', CARRY]
  ] as const) {
    test(`a ${name} set down on flat ground is drawn 96 over it`, { tag: '@nodata' }, () => {
      const flat: Ground = () => -500
      const one = vehicle(kind, box())
      one.box = { ...one.box, ...setDownInPlace(one, flat) }
      const at = mountCentre(one)
      // exe: objects/vehicle-art.md — drawn at the body (0x45E122), which the
      // set-down puts half of [+0x194] = 96 over flat ground (0x49E720,
      // 0x499CBF..0x499D3D: 192 deep on every ground kind).
      expect(at.y).toBe(-500 - 96)
      expect(at.x).toBe(300)
      expect(at.z).toBe(-200)
    })
  }

  test('…which is NOT the middle of its box: 96 lower, a quarter of the box down', { tag: '@nodata' }, () => {
    const one = vehicle(TANK, box())
    // The box stands on the ground, 384 high
    // (docs/facts/vehicles/set-down-and-lean.md, the remake's measured stand);
    // its middle is 192 over the ground.
    expect(mountCentre(one).y - (one.box.top + one.box.bottom) / 2).toBe(96)
  })

  test('wherever it is set down again, leaning or not, it is drawn at the body the set-down gives', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-art.md — "whatever moves the hull — the drive, the
    // set-down, the lean, the undo — moves the picture with it on the same
    // frame": the draw reads the body each frame (0x45E122), and 0x49E720
    // writes it (`setDownBody` is the exe's set-down, unit/hullSetDown.spec.ts).
    const shape = HULL_SHAPES[TANK]
    const rough: Ground = (x, z) => -40 * Math.sin(x / 300) - 25 * Math.cos(z / 200)
    for (const lean of [levelLean(), { pitch: -120, roll: 0 }, { pitch: 60, roll: 200 }]) {
      for (const spot of [
        { x: 0, z: 0, turn: 0 },
        { x: 1700, z: -900, turn: 1.1 },
        { x: -2300, z: 4100, turn: -2.6 }
      ]) {
        // Set down from a body at 0 (the height it is set down from decides
        // which way the whole-number write-back cuts, 0x49E767..0x49E788).
        const set = setDownBox(spot, lean, shape, 384, rough, 0)
        const one = vehicle(TANK, { ...box(), ...spot, ...set })
        expect(mountCentre(one).y, `${spot.x},${spot.z} ${lean.pitch}/${lean.roll}`).toBe(
          setDownBody(spot, lean, shape, rough, 0)
        )
      }
    }
  })
})

test.describe('anything else is drawn at its box’s middle', () => {
  test('a building: the record’s stored centre', { tag: '@nodata' }, () => {
    const pillbox = { mount: 'building', kind: 4, box: box() } as const
    expect(mountCentre(pillbox)).toEqual({ x: 300, y: -692, z: -200 })
  })

  test('a flyer, which the remake never sets down', { tag: '@nodata' }, () => {
    // exe: docs/facts/vehicles/set-down-and-lean.md — the two flyers never
    // lean (0x49A82C), and the remake sets down only a hull that leans
    // (lib/game/hullLean.ts, `leans`), so a flyer's body is where its record
    // placed it.
    expect(mountCentre({ mount: 'vehicle', kind: AIRSHIP1, box: box() }).y).toBe(-692)
  })
})
