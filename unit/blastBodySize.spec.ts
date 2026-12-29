// PHASE 002 (domain) — a blast's hurt fades over the size of the body it STRUCK (#1260).
// Pure, no Electron, no installation.
//
// `[exe]` weapons/fire/blast-range-and-rim.md (the disasm repo): the falloff every body
// runs, 0x48CBA0, divides by the blast's radius + the struck body's own corner radius
// − 512, cut to a whole number (0x48CC40..0x48CC4F). A pig's is unit/reach.spec.ts's. The
// corner radius is √(a² + b² + c²) over the box's half-extents (0x4056E2,
// movement/collision-box.md). What each body does with a fraction of a point is its own:
// a building and a hull drop it (0x4406F4, 0x49C69E), a breakable takes it (0x48EB2E..0x48EB36).

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { AMBIENT_WRECK } from '../src/lib/game/ambientWreck'
import { burst } from '../src/lib/game/blast'
import type { BlastWorld, Charge } from '../src/lib/game/blast'
import type { BattleEvent } from '../src/lib/game/events'
import { blastReach } from '../src/lib/game/grenade'
import { createHulls } from '../src/lib/game/hullDamage'
import { createIndoors } from '../src/lib/game/indoors'
import { mountCentre } from '../src/lib/game/mountCentre'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import { targetsOf } from '../src/lib/game/targets'
import type { Target } from '../src/lib/game/targets'
import { createWrecks } from '../src/lib/game/wreck'

/** A grenade: thirty points at the core over 1024 (row 24). */
const GRENADE: Charge = { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024), effect: 0x54, force: 2600 }

/** Everything here stands this far from the burst, level with it: 512 past the core. Off a
 * pig a grenade takes 13.71 of its 30 there, over 707. */
const OFF = 1024

/** A shipped record of `name` at the origin, its box in the map's own units of 64
 * across z, up and along x (objects/pog-format.md, fields 8 to 10). */
const record = (name: string, [z, y, x]: readonly [number, number, number]): MapObject => {
  const fields = new Int16Array(31)
  fields[3] = 9
  fields[8] = z
  fields[9] = y
  fields[10] = x
  // 255: the table's health, not the record's own.
  fields[12] = 0xff
  fields[13] = 0x21
  return objectFromFields(name, fields)
}

/** The points a grenade `OFF` from this building or vehicle takes off it, and the number shown. */
const offMount = (object: MapObject): { taken: number; shown: number[] } => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const objects = [object]
  const indoors = createIndoors(objects, emit, () => 0)
  const mounts = () => indoors.all()
  const hulls = createHulls({ objects, mounts }, emit)
  const buildings = createWrecks(
    {
      objects,
      pigs: () => [],
      random: seeded(7),
      inside: () => false,
      firing: () => false,
      mounts,
      evict: (id) => indoors.remove(id),
      setDown: () => {},
      hulls,
      ambient: { standing: () => [], blasted: () => {} },
      revive: () => {},
      patches: SHIPPED_PATCHES
    },
    emit
  )
  const health = (): number =>
    buildings.standing.reduce((sum, one) => sum + one.health, 0) +
    hulls.standing().reduce((sum, one) => sum + one.hull.health / DAMAGE_UNIT, 0)
  const whole = health()
  const [hull] = hulls.standing()
  const at = hull === undefined ? buildings.standing[0] : mountCentre(mounts()[0])
  const world: BlastWorld = { pigs: () => [], targets: [], present: () => true, training: false, buildings }
  burst({ x: at.x + OFF, y: at.y, z: at.z }, GRENADE, world, emit)
  return { taken: whole - health(), shown: events.flatMap((one) => (one.kind === 'damaged' ? [one.amount] : [])) }
}

/** Set `charge` off `OFF` from this piece of scenery. */
const offPiece = (object: MapObject, charge: Charge) => {
  const events: BattleEvent[] = []
  const targets = targetsOf([object])
  const [piece]: Target[] = targets
  const whole = piece.health
  burst(
    { x: piece.x + OFF, y: piece.y, z: piece.z },
    charge,
    { pigs: () => [], targets, present: () => true, training: false },
    (event) => events.push(event)
  )
  return {
    taken: whole - piece.health,
    standing: targets.length === 1,
    shown: events.flatMap((one) => (one.kind === 'damaged' ? [one.amount] : []))
  }
}

test('R1 a vehicle: a grenade two tiles off takes 17 off a TANK and 18 off a CARRY', { tag: '@nodata' }, () => {
  // exe: 0x48CC40..0x48CC4F — a TANK's corner radius is 444.6 (0x499D1F), the divisor
  // 1024 + 444.6 − 512 cut to 956, and 17.95 is left of the thirty; whole points (0x49C69E).
  // The loader then gives it its record's box, 419.7 (0x4A6245): over 931, 17.63, so 17
  // by either.
  expect(offMount(record('TANK', [6, 6, 10]))).toEqual({ taken: 17, shown: [17] })
  // exe: a CARRY's is 499.9 (0x499D3D), the divisor 1011: 18.61.
  expect(offMount(record('CARRY', [8, 6, 12]))).toEqual({ taken: 18, shown: [18] })
})

test('R1 a building: the bigger it is, the more the same grenade takes', { tag: '@nodata' }, () => {
  // exe: 0x48CC40..0x48CC4F over each record's own box (0x4A6245), cut (0x4406F4).
  // BIG_GUN 544 × 512 × 480 by half, 887.96: over 1399, 21.77.
  expect(offMount(record('BIG_GUN', [15, 16, 17]))).toEqual({ taken: 21, shown: [21] })
  // PILLBOX 448 × 224 × 448, 672: over 1184, 20.27.
  expect(offMount(record('PILLBOX', [14, 7, 14]))).toEqual({ taken: 20, shown: [20] })
  // TENT_S 224 × 160 × 160, 318.4: over 830, 16.13.
  expect(offMount(record('TENT_S', [5, 5, 7]))).toEqual({ taken: 16, shown: [16] })
})

test('R1 R2 a breakable: by its own size, the fraction taken and the whole points shown', { tag: '@nodata' }, () => {
  // exe: 0x48CC40..0x48CC4F — a wall 64 × 512 × 512, 363.45: over 875, and what is left
  // of 3840 is 2155 (0x48CC5D..0x48CC6F). The breakable's contact hands it on uncut
  // (0x48EB2E..0x48EB36, damage/dummy.md): 16.84 off. The 16 is the number the remake floats over a
  // wall; the exe floats none there (0x48D9C2..0x48D9D4), which is #1341.
  expect(offPiece(record('STW04PPP', [8, 8, 1]), GRENADE)).toEqual({ taken: 2155 / 128, standing: true, shown: [16] })
})

test('R1 R2 a dummy: 15 shown, and gone', { tag: '@nodata' }, () => {
  // exe: CAMP's DUMMY is 128 × 512 × 256, 293.28: over 805, 15.70. It has one point.
  expect(offPiece(record('DUMMY', [4, 8, 2]), GRENADE)).toMatchObject({ standing: false, shown: [15] })
})

test('R2 a share under a point is taken, with no number: it breaks a dummy', { tag: '@nodata' }, () => {
  // exe: 0x48D9B6 — 0x7F or less makes no number, and the health has lost it already
  // (0x48D9B9). An airship's wreck does one point over 2048 (0x49AC5B): over 1899 off
  // the wall, 25 of its 128 are lost and 103 taken.
  expect(offPiece(record('STW04PPP', [8, 8, 1]), AMBIENT_WRECK)).toEqual({ taken: 103 / 128, standing: true, shown: [] })
  // exe: damage/dummy.md § TakeDamage — "any positive amount breaks a dummy": what is left
  // of its one point is 0x7F or less (0x48DB20).
  expect(offPiece(record('DUMMY', [4, 8, 2]), AMBIENT_WRECK)).toMatchObject({ standing: false, shown: [] })
})
