// PHASE 002 (domain) — HOW A MAP'S PICKUP IS TURNED (#1670). Pure, no Electron, no
// installation.
//
// exe: movement/turned-bodies.md § The other classes, skills/crate-makers.md § How a
// crate is turned at birth — the loader hands the pickup's constructor field 5 of the
// record as it stands (0x4A5BD5, 0x4A5BF0), and that writes the body's 3x3 as
// Ry(field 5 & 0xFFF) (0x46443A..0x46444D). A prop's constructor and a building's take
// 0x400 off it first (0x48D51F, 0x43F3A3; unit/turnedBoxes.spec.ts). The one 3x3 turns
// the picture (0x45E110) and the box (movement/collision-box.md).
//
// The loader's arm takes the names 20 to 25 (0x4A5B40..0x4A5B4C), whatever they hold:
// the two skill crates, the health crate, the promotion point and the two drums.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { ObstacleField, orientedOf, pickupBox } from '../src/lib/game/obstacles'
import type { Oriented } from '../src/lib/game/orientedBox'
import { PickupModel } from '../src/lib/game/pickupModel'
import { pickupsOf, reached } from '../src/lib/game/pickups'
import { propBoxAt } from '../src/lib/game/propBody'
import { recordTurn } from '../src/lib/game/recordTurn'
import { createScenery } from '../src/lib/game/scenery'

/** A turn of 4096ths in radians. */
const radians = (units: number): number => (units / 4096) * 2 * Math.PI

/** Each pickup as the shipped maps store it: its type, and its box in the file's order
 * (z, y, x), counts of 64 (objects/pickup-box.md § The switch, 0x46459C). */
const PICKUPS: Record<PickupModel, { type: number; box: [number, number, number] }> = {
  [PickupModel.Crate]: { type: 67, box: [4, 3, 3] },
  [PickupModel.Health]: { type: 68, box: [4, 2, 2] },
  [PickupModel.Crate4]: { type: 388, box: [4, 3, 3] },
  [PickupModel.Medal]: { type: 395, box: [3, 6, 3] },
  [PickupModel.Drum]: { type: 393, box: [4, 6, 4] },
  [PickupModel.Drum2]: { type: 435, box: [4, 6, 4] }
}
const MODELS = Object.values(PickupModel)

/** A field 5 no quarter turn looks the same at: ISLAND's crates are stored at 0, CAMP's
 * first at 1584 and BOOM's at 3616 (`[measured]`, the POGs). */
const YAWS = [0, 0x400, 1584, 3616]

/** One on flat ground at the origin, its field 5 `yaw`; `holds` says whether field 14 is
 * the 19 of a record that hands something over. */
const pickup = (model: PickupModel, yaw: number, holds: boolean): MapObject => {
  const { type, box } = PICKUPS[model]
  const fields = new Int16Array(FIELD_COUNT)
  fields[1] = (box[1] * 64) / 2
  fields[3] = 7
  fields[5] = yaw
  fields[7] = type
  ;[fields[8], fields[9], fields[10]] = box
  if (holds) {
    fields[14] = 19
    fields[15] = 1 << 8
    fields[16] = 2
  }
  return objectFromFields(model, fields)
}

const sceneryOf = (objects: MapObject[], heard: BattleEvent[] = []): ReturnType<typeof createScenery> =>
  createScenery(
    objects,
    false,
    false,
    () => ({ id: 0, position: { x: 9000, y: 0, z: 9000 }, carrying: [], holding: null, body: NO_BODY }) as unknown as Pig,
    () => {},
    () => 0,
    () => 0,
    (event) => heard.push(event),
    () => false
  )

/** The box is turned by Ry(`units`) of 4096: its own x along (cos, 0, -sin), its own z
 * along (sin, 0, cos) (0x40F020), as unit/turnedBoxes.spec.ts holds a prop's. */
const expectTurnedBy = ({ axes }: Oriented, units: number, what: string): void => {
  const a = radians(units)
  const wanted = [
    { x: Math.cos(a), y: 0, z: -Math.sin(a) },
    { x: 0, y: 1, z: 0 },
    { x: Math.sin(a), y: 0, z: Math.cos(a) }
  ]
  for (const [i, axis] of axes.entries()) {
    expect(axis.x, `${what}, axis ${i}, x`).toBeCloseTo(wanted[i].x, 9)
    expect(axis.y, `${what}, axis ${i}, y`).toBeCloseTo(wanted[i].y, 9)
    expect(axis.z, `${what}, axis ${i}, z`).toBeCloseTo(wanted[i].z, 9)
  }
}

test('R1 WHEN a map\'s crate, health crate, drum or promotion point stands THEN its model is turned by field 5 with no quarter off', { tag: '@nodata' }, () => {
  for (const model of MODELS) {
    for (const yaw of YAWS) {
      // exe: 0x4A5BD5, 0x46443E, 0x46444D — field 5 & 0xFFF, nothing taken off. The turn
      // is the one three/props.ts gives the model.
      const turn = recordTurn(pickup(model, yaw, true))
      expect(Math.cos(turn), `${model} at ${yaw}`).toBeCloseTo(Math.cos(radians(yaw)), 9)
      expect(Math.sin(turn), `${model} at ${yaw}`).toBeCloseTo(Math.sin(radians(yaw)), 9)
    }
  }
})

test('R2 WHEN anything asks for a pickup\'s box THEN it is turned by field 5 with no quarter off, whatever it holds', { tag: '@nodata' }, () => {
  for (const model of MODELS) {
    for (const yaw of YAWS) {
      for (const holds of [true, false]) {
        const record = pickup(model, yaw, holds)
        const what = `${model} at ${yaw}, ${holds ? 'full' : 'empty'}`
        // exe: 0x46444D writes the one 3x3 every box test reads. What a blast, a round and
        // another body meet…
        const body = sceneryOf([record]).bodyOf(record.id)
        if (body === null) throw new Error(`${what}: the scenery has no body for it`)
        expectTurnedBy(propBoxAt(body.at, body.half), yaw, `${what}: its body`)
        // …what the computer's gun test meets (0x4A8F2A)…
        expectTurnedBy(orientedOf(pickupBox(record)), yaw, `${what}: the gun test's cube`)
        // …and what a pig meets: the box it is collected by, or the one it walks into.
        const met = [...pickupsOf([record]).map((one) => one.body), ...new ObstacleField([record]).obstacles]
        expect(met, `${what}: a pig meets it once`).toHaveLength(1)
        expectTurnedBy(orientedOf(met[0]), yaw, `${what}: what a pig meets`)
      }
    }
  }
})

test('R2 …so a crate stored at 0 is reached further off along z than along x, and one at 0x400 the other way', { tag: '@nodata' }, () => {
  // exe: 0x4643AF (objects/pickup-box.md) — a CRATE1 is 96 each side along its own x and
  // 128 along its own z; a pig's box is 80 each side (0x466F19). So the two touch within
  // 208 along the length and 176 across it.
  const BETWEEN = 192
  for (const [yaw, along] of [
    [0, 'z'],
    [0x400, 'x']
  ] as const) {
    const [crate] = pickupsOf([pickup(PickupModel.Crate, yaw, true)])
    expect(reached(crate, { x: 0, y: 0, z: BETWEEN }), `at ${yaw}, off along z`).toBe(along === 'z')
    expect(reached(crate, { x: BETWEEN, y: 0, z: 0 }), `at ${yaw}, off along x`).toBe(along === 'x')
    // One that holds nothing is walked into: the same box in the way.
    const field = new ObstacleField([pickup(PickupModel.Crate, yaw, false)])
    expect(field.blocks(0, BETWEEN, 0, 64), `empty at ${yaw}, off along z`).toBe(along === 'z')
    expect(field.blocks(BETWEEN, 0, 0, 64), `empty at ${yaw}, off along x`).toBe(along === 'x')
  }
})

test('UNCHANGED: a crate the map\'s command makes is turned by nothing, its picture and its box', { tag: '@nodata' }, () => {
  // A bridge piece of opcode 13 with a crate byte (unit/scriptDrop.spec.ts), itself stored
  // turned: its yaw is not the crate's.
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = 1
  fields[5] = 0x300
  fields[14] = 13
  fields[15] = 67 << 8
  fields[16] = 1
  const heard: BattleEvent[] = []
  const scenery = sceneryOf([objectFromFields('BRIDGE_C', fields)], heard)
  scenery.advance(1, 0)
  const made = heard.find((event) => event.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('no crate was made')
  // exe: skills/crate-makers.md § How a crate is turned at birth — the script's makers
  // hand the constructor 0 (0x4AA584, the call 0x4AA5A8). A land death's four, by their
  // bearings, are unit/thrownCrate.spec.ts's.
  expect(made.turn).toEqual({ x: 0, y: 0, z: 0, w: 1 })
  const body = scenery.bodyOf(made.id)
  if (body === null) throw new Error('the made crate has no body')
  expectTurnedBy(propBoxAt(body.at, body.half), 0, 'its body')
  const box = scenery.uncollected().find((one) => one.id === made.id)
  if (box === undefined) throw new Error('the made crate is not among the pickups')
  expectTurnedBy(orientedOf(box.body), 0, 'what a pig meets')
})
