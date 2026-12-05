// PHASE 002 (domain) — the computer's way into a building or a vehicle, kinds
// 0x80 and 0x200 of the executor (lib/game/boardArm.ts). Pure, no Electron.

import { test, expect } from '@playwright/test'

import {
  BUILDING_DOOR,
  IN_GUN_MASK,
  IN_VEHICLE_MASK,
  VEHICLE_DOOR,
  boardArm
} from '../src/lib/game/boardArm'
import type { BoardAsk } from '../src/lib/game/boardArm'
import { Kind } from '../src/lib/game/lister'

// The building kinds in the remake's count (lib/game/buildings.ts).
const BIG_GUN = 1
const M_TENT1 = 2
const M_TENT2 = 3
const PILLBOX = 4
const SHELTER = 5
const TENT_S = 6

const building = (over: Partial<BoardAsk> = {}): BoardAsk => ({
  kind: Kind.IntoBuilding,
  named: 7,
  mount: { id: 7, kind: BIG_GUN, x: 1000.7, z: -2000.4, radius: 301 },
  seat: null,
  doorBuilding: null,
  doorVehicle: null,
  holding: false,
  ...over
})

const vehicle = (over: Partial<BoardAsk> = {}): BoardAsk => ({
  kind: Kind.IntoVehicle,
  named: 9,
  mount: { id: 9, kind: 3, x: 512.9, z: 768.2, radius: 400 },
  seat: null,
  doorVehicle: null,
  doorBuilding: null,
  holding: false,
  ...over
})

test('#438 R1: the door scan names the building, it asks for 61 without walking', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445065..0x445072 — `[pig+0x314]`
  // the record's building answers 0x3D020000, 61 BUILDING INOUT.
  expect(BUILDING_DOOR).toBe(61)
  expect(boardArm(building({ doorBuilding: 7 }))).toEqual({ kind: 'door', skill: 61 })
  // …a pig in another building asks for this one's door the same way: the
  // state-4 test needs `[pig+0x170]` to be the record's (0x444FF8..0x445003).
  expect(boardArm(building({ doorBuilding: 7, seat: { mount: 'building', id: 3 } }))).toEqual({ kind: 'door', skill: 61 })
})

test('#438 R1: otherwise it walks to the building, radius half its shape, and "there" drops the plan', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x4450EC..0x44510C — the shape's
  // `+0xC` made whole, `and 0xffff`, `shr 1`; the building's x and z made
  // whole words (0x4450A7, 0x4450D1); `[ai+0x108]` the building (0x445080);
  // the walk's −1 becomes −2 (0x445111..0x445116).
  expect(boardArm(building({ doorBuilding: 8 }))).toEqual({
    kind: 'walk',
    to: { x: 1000, z: -2000 },
    radius: 150,
    keep: 7,
    thereDrops: true
  })
})

test('#438 R1: in its tent or shelter it gives the target up', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x444FEC..0x445057 — in state 4 with
  // `[pig+0x170]` the record's building, 0x43F930 non-zero (damage/notes.md
  // § 0x43F930: M_TENT1 1, M_TENT2 2, SHELTER and TENT_S 3) is the give-up
  // 0x449FC0(0).
  for (const kind of [M_TENT1, M_TENT2, SHELTER, TENT_S]) {
    const ask = building({ mount: { id: 7, kind, x: 0, z: 0, radius: 300 }, seat: { mount: 'building', id: 7 }, doorBuilding: 7 })
    expect(boardArm(ask)).toEqual({ kind: 'giveUp' })
  }
})

test('#438 R1: in its gun it faces the target and re-thinks; in its pillbox it takes the head first', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445013..0x445047 — 0x43F930 0 for
  // BIG_GUN and PILLBOX; 0x448860(record, 0) faces the target; `[B+0xD4]` 3,
  // a PILLBOX, takes 0x448F70(pig, 1); both re-think with 0x2043.
  expect(IN_GUN_MASK).toBe(0x2043)
  const seat = { mount: 'building' as const, id: 7 }
  expect(boardArm(building({ seat }))).toEqual({ kind: 'face', head: false, mask: 0x2043 })
  const pillbox = building({ seat, mount: { id: 7, kind: PILLBOX, x: 0, z: 0, radius: 300 } })
  expect(boardArm(pillbox)).toEqual({ kind: 'face', head: true, mask: 0x2043 })
})

test('#438 R2: the door scan names the vehicle, it asks for 60, or waits with something in hand', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445200..0x445222 — `[pig+0x310]`
  // the record's vehicle: `[game+0x458]` 0 answers 0x3C020000, else 0.
  expect(VEHICLE_DOOR).toBe(60)
  expect(boardArm(vehicle({ doorVehicle: 9 }))).toEqual({ kind: 'door', skill: 60 })
  expect(boardArm(vehicle({ doorVehicle: 9, holding: true }))).toEqual({ kind: 'wait' })
  // From a building too: the arm tests only state 3 (0x4451CF;
  // objects/building-to-vehicle.md).
  expect(boardArm(vehicle({ doorVehicle: 9, seat: { mount: 'building', id: 7 } }))).toEqual({ kind: 'door', skill: 60 })
})

test('#438 R2: otherwise it walks to the vehicle with radius 0, and "there" keeps the plan', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x445230..0x4452AB — `[ai+0x108]` the
  // vehicle, its x and z made whole words, radius 0 (0x445289), the walk's
  // answer handed back as it is.
  expect(boardArm(vehicle())).toEqual({ kind: 'walk', to: { x: 512, z: 768 }, radius: 0, keep: 9, thereDrops: false })
})

test('#438 R2: in a vehicle, any, it faces the target and re-thinks with its shots', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x4451CF..0x4451F2 — state 3, with no
  // test of which vehicle: 0x448860(record, 0), then a re-think with 1.
  expect(IN_VEHICLE_MASK).toBe(1)
  expect(boardArm(vehicle({ seat: { mount: 'vehicle', id: 9 }, doorVehicle: 9 }))).toEqual({ kind: 'face', head: false, mask: 1 })
  expect(boardArm(vehicle({ seat: { mount: 'vehicle', id: 4 } }))).toEqual({ kind: 'face', head: false, mask: 1 })
})

test('#438: a building destroyed since the think: the walk, which the PC refuses, drops the plan', { tag: '@nodata' }, () => {
  // exe: ai/plan-mount-freed.md § Kind 0x80 — the in-it and door tests compare
  // the record's pointer, which no pig's `[pig+0x170]` or `[pig+0x314]` holds
  // after the finish (0x43F670, 0x46A78B); the walk then reads the freed object
  // and on the PC answers −2 whatever it reads (§ The walk's answer on the PC).
  expect(boardArm(building({ mount: null }))).toEqual({ kind: 'freed' })
  expect(boardArm(building({ mount: null, seat: { mount: 'building', id: 3 } }))).toEqual({ kind: 'freed' })
  // …and nobody sits in one: the finish put every occupant out (0x43F68F).
  expect(() => boardArm(building({ mount: null, seat: { mount: 'building', id: 7 } }))).toThrow()
})

test('#438: a vehicle destroyed since the think: in a vehicle it still faces, on foot the walk drops it', { tag: '@nodata' }, () => {
  // exe: ai/plan-mount-freed.md § Kind 0x200 — state 3 faces and re-thinks
  // with 1 without reading the record's vehicle (0x4451CF..0x4451F2) …
  expect(boardArm(vehicle({ mount: null, seat: { mount: 'vehicle', id: 4 } }))).toEqual({ kind: 'face', head: false, mask: 1 })
  // …otherwise the door test fails (cleared at 0x49A1A0) and the walk, refused
  // on the PC, answers −2.
  expect(boardArm(vehicle({ mount: null }))).toEqual({ kind: 'freed' })
  expect(boardArm(vehicle({ mount: null, seat: { mount: 'building', id: 7 } }))).toEqual({ kind: 'freed' })
})
