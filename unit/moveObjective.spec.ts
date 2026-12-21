// MOVE TO OBJECTIVE: a pig that arrives on its marker's drop point.
//
// `script/move-to-objective.md` in the disasm repo: the re-file 0x4A7730 runs
// an object's command of opcode 7, 8 or 9 on the frame its body enters a new
// tile (0x4A8A4E..0x4A8AD8), when the tile is the command's (0x4A77E8,
// 0x4A781D), the body is down on the ground (0x4A78B4) and, for a pig, it is
// the pig whose turn it is (0x4A78D9). 7 makes a crate at the pig's own spot
// and the sergeant says file 09 (06 after a health crate), 8 a medal and file
// 10, 9 nothing; every arm spends the command (0x4A7CD3). These are built
// records in the shape the shipped markers have; which maps carry them is
// e2e/002/objective-arrival.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { ARRIVAL_COUNT } from '../src/lib/game/crateCountdown'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { arrivalDrop, downOn, objectiveOf, tileOf } from '../src/lib/game/moveObjective'
import { createScenery } from '../src/lib/game/scenery'
import { createScript } from '../src/lib/game/script'
import { sargeFile } from '../src/lib/game/sergeant'
import { fromExeY } from '../src/lib/game/terrain'

/** A spawn marker of the player's side (field 28 bit 0) carrying one command:
 * field 14 the opcode, field 15's high byte the value, field 16 the amount,
 * fields 25/27 the drop point (the layout 0x4A7130 builds from). */
const marker = (id: number, opcode: number, value: number, amount: number, point: { x: number; z: number }): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = -7552 + 640 * id
  fields[2] = 7296
  fields[3] = id
  fields[14] = opcode
  fields[15] = value << 8
  fields[16] = amount
  fields[25] = point.x
  fields[27] = point.z
  fields[28] = 17
  return objectFromFields('GR_ME', fields)
}

/** BAY's five GR_ME, records 1..5: opcode 7, value 14, amount 5, the point at
 * (8481, 7424) — tile (48, 46) — measured (`script/move-objectives.py`). */
const BAY = { opcode: 7, value: 14, amount: 5, point: { x: 8481, z: 7424 } }
/** FOOT's five GR_ME: opcode 8, value 1, amount 0, tile (15, 50). */
const FOOT = { opcode: 8, value: 1, amount: 0, point: { x: -8458, z: 9420 } }

/** Inside BAY's tile (48, 46): x 8192..8703, z 7168..7679. */
const ON_BAY = { x: 8300.7, z: 7200.2 }
/** Still tile 48 in x, but the next row: z 7680.. is tile 47. */
const NEXT_TO_BAY = { x: 8300, z: 7700 }

const GROUND = -500
const ROLL = 0.3

const pigAt = (id: number, at: { x: number; z: number }, y = GROUND): Pig =>
  ({ id, health: 50, medals: 0, carrying: [], holding: null, body: NO_BODY, position: { x: at.x, y, z: at.z } }) as unknown as Pig

const bench = (
  objects: MapObject[],
  acting: () => Pig
): { heard: BattleEvent[]; scenery: ReturnType<typeof createScenery> } => {
  const heard: BattleEvent[] = []
  const scenery = createScenery(
    objects,
    false,
    false,
    acting,
    // Its count over, a made pickup comes down under a canopy
    // (unit/arrivalDrop.spec.ts); the descent is not this spec's.
    () => {},
    () => GROUND,
    () => ROLL,
    (event) => heard.push(event),
    () => false
  )
  return { heard, scenery }
}

const said = (heard: BattleEvent[]): string[] =>
  heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))
const made = (heard: BattleEvent[]): Extract<BattleEvent, { kind: 'crateMade' }>[] =>
  heard.flatMap((event) => (event.kind === 'crateMade' ? [event] : []))

/** Walk `pig` to `at` and let the scenery see it there. */
const walk = (scenery: ReturnType<typeof createScenery>, pig: Pig, record: number, at: { x: number; z: number }): void => {
  pig.position.x = at.x
  pig.position.z = at.z
  scenery.moved(pig, record)
}

test('opcodes 7, 8 and 9 are the arrival commands; 6 and 10 are not', { tag: '@nodata' }, () => {
  // exe: script/move-to-objective.md, 0x4A779E..0x4A77AC — `[cmd] <= 6` and
  // `>= 10` skip to the re-file, so 10's arm (0x4A7909) is never reached.
  for (const opcode of [6, 10, 1, 13, 20]) expect(objectiveOf(marker(1, opcode, 1, 1, BAY.point))).toBeNull()
  // exe: 0x4A7130 — `[cmd+3]` field 15 high, `[cmd+4]` field 16 low, `[cmd+8]`,
  // `[cmd+0xC]` `(field + 0x4000) >> 9`: BAY's 8481, 7424 is tile (48, 46).
  expect(objectiveOf(marker(1, BAY.opcode, BAY.value, BAY.amount, BAY.point))).toEqual({
    opcode: 7,
    value: 14,
    amount: 5,
    tx: 48,
    tz: 46
  })
  // exe: 0x4A77D7..0x4A77E3 — the object's own tile through `ftol`, truncated.
  expect(tileOf(-0.9)).toBe(tileOf(0))
})

test('7 makes a supply crate at the pig\'s own spot and file 09; 0xFF a health crate and file 06', { tag: '@nodata' }, () => {
  const supply = objectiveOf(marker(1, 7, 14, 5, BAY.point))
  if (supply === null) throw new Error('opcode 7 is an arrival command')
  const drop = arrivalDrop(supply, ON_BAY.x, ON_BAY.z)
  // exe: 0x4A7C55 — model 0x14, CRATE1, holding `[cmd+3]` × `[cmd+4]`, at the
  // body's own x, z through `ftol` (0x4A7C0D..0x4A7C37), not the tile's centre.
  expect(drop?.name).toBe('CRATE1')
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: 8300, z: 7200 })
  expect(drop === null ? null : [(drop.fields[15] >> 8) & 0xff, drop.fields[16]]).toEqual([14, 5])
  // exe: 0x4A7C9D — section 8: file 09, "here are some toys".
  expect(drop?.section).toBe(8)

  const medical = objectiveOf(marker(1, 7, 0xff, 25, BAY.point))
  if (medical === null) throw new Error('opcode 7 is an arrival command')
  const health = arrivalDrop(medical, ON_BAY.x, ON_BAY.z)
  // exe: 0x4A7A86, 0x4A7B6D — `[cmd+3] == 0xFF`: model 0x15, CRATE2, amount
  // `[cmd+4]`; 0x4A7C99 — section 5, file 06.
  expect(health?.name).toBe('CRATE2')
  expect(health?.fields[16]).toBe(25)
  expect(health?.section).toBe(5)

  const nothing = objectiveOf(marker(1, 9, 1, 1, BAY.point))
  if (nothing === null) throw new Error('opcode 9 is an arrival command')
  // exe: 0x4A7903 — 9 goes straight to 0x4A7CD3: nothing made.
  expect(arrivalDrop(nothing, ON_BAY.x, ON_BAY.z)).toBeNull()
})

test('8 makes a medal at the pig\'s spot and file 10', { tag: '@nodata' }, () => {
  const objective = objectiveOf(marker(1, FOOT.opcode, FOOT.value, FOOT.amount, FOOT.point))
  if (objective === null) throw new Error('opcode 8 is an arrival command')
  const drop = arrivalDrop(objective, -8450, 9430)
  // exe: 0x4A7A0D — model 0x17, PROPOINT; 0x4A7A53 — `0x43B850(9, 1, 8, 100,
  // 0)`, section 9, file 10.
  expect(drop?.name).toBe('PROPOINT')
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: -8450, z: 9430 })
  expect(drop?.section).toBe(9)
})

test('down on the ground means the soles less than 32 exe units over it', { tag: '@nodata' }, () => {
  // exe: 0x4A78B4 — `ftol(y) < g + half-height + 0x20`: the bottom of the box
  // under 32 over the ground (game space is Y-down here).
  expect(downOn(GROUND, GROUND)).toBe(true)
  expect(downOn(GROUND - fromExeY(31), GROUND)).toBe(true)
  expect(downOn(GROUND - fromExeY(32), GROUND)).toBe(false)
})

test('the acting pig entering the drop tile on its feet gets the crate, and the command is spent', { tag: '@nodata' }, () => {
  const bay = marker(1, BAY.opcode, BAY.value, BAY.amount, BAY.point)
  const pig = pigAt(7, { x: bay.x, z: bay.z })
  const { heard, scenery } = bench([bay], () => pig)
  // Where it was built: the first sight is no arrival (0x466FA8 files it there).
  scenery.moved(pig, bay.id)
  // exe: 0x4A77E8..0x4A781D — the next tile but not the command's: nothing.
  walk(scenery, pig, bay.id, NEXT_TO_BAY)
  expect(made(heard)).toEqual([])
  // exe: 0x4A8A4E..0x4A8AD8 — it enters tile (48, 46): 0x4A7730 runs 7's arm.
  walk(scenery, pig, bay.id, ON_BAY)
  const crates = made(heard)
  expect(crates.map((one) => one.name)).toEqual(['CRATE1'])
  expect({ x: crates[0].at.x, z: crates[0].at.z }).toEqual({ x: 8300, z: 7200 })
  // exe: 0x4A7CA5 — `0x43B850(8, 1, 8, 100, 0)`: file 09, its line rolled
  // `rand() % 8 + 1` (0x43B8EE) — 0.3 of eight is the third.
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN0903.wav'])
  // Held back for its fifty frames (unit/arrivalDrop.spec.ts), then there.
  expect(scenery.remaining()).toEqual([])
  scenery.countDown(ARRIVAL_COUNT)
  expect(scenery.remaining().map((one) => one.kind)).toEqual(['crate'])

  // exe: 0x4A7CD3 — `[obj+0x48] = 0`: off and back on makes nothing more.
  walk(scenery, pig, bay.id, NEXT_TO_BAY)
  walk(scenery, pig, bay.id, ON_BAY)
  expect(made(heard)).toHaveLength(1)
  // …and in the script itself: the second arrival of one record runs nothing.
  const script = createScript([bay], false)
  expect(script.arrive(bay.id, NEXT_TO_BAY.x, NEXT_TO_BAY.z)).toBeNull()
  expect(script.arrive(bay.id, ON_BAY.x, ON_BAY.z)?.name).toBe('CRATE1')
  expect(script.arrive(bay.id, ON_BAY.x, ON_BAY.z)).toBeNull()
})

test('a pig not on its own turn, or in the air, gets nothing and keeps its command', { tag: '@nodata' }, () => {
  const bay = marker(1, BAY.opcode, BAY.value, BAY.amount, BAY.point)
  const pig = pigAt(7, { x: bay.x, z: bay.z })
  const other = pigAt(8, { x: 0, z: 0 })
  let acting = other
  const { heard, scenery } = bench([bay], () => acting)
  scenery.moved(pig, bay.id)
  // exe: 0x4A78BC..0x4A78D9 — a pig, and not `[[game+0x4FC]+0x10]`: no arm.
  walk(scenery, pig, bay.id, ON_BAY)
  expect(made(heard)).toEqual([])
  // Its turn now, but it is ALREADY in the tile: the world step asks only on
  // a tile change (0x4A8A55, 0x4A8A83), so standing there does nothing.
  acting = pig
  scenery.moved(pig, bay.id)
  expect(made(heard)).toEqual([])
  // exe: 0x4A78B4 — off and back on, but 40 exe units over the ground: no arm.
  walk(scenery, pig, bay.id, NEXT_TO_BAY)
  pig.position.y = GROUND - fromExeY(40)
  walk(scenery, pig, bay.id, ON_BAY)
  expect(made(heard)).toEqual([])
  // …and every failed gate left the command: on its feet, it runs.
  walk(scenery, pig, bay.id, NEXT_TO_BAY)
  pig.position.y = GROUND
  walk(scenery, pig, bay.id, ON_BAY)
  expect(made(heard).map((one) => one.name)).toEqual(['CRATE1'])
})

test('each pig carries its own command: two pigs, two medals, each counted against its marker', { tag: '@nodata' }, () => {
  const markers = [1, 2].map((id) => marker(id, FOOT.opcode, FOOT.value, FOOT.amount, FOOT.point))
  const pigs = markers.map((one, at) => pigAt(10 + at, { x: one.x, z: one.z }))
  let acting = pigs[0]
  const { heard, scenery } = bench(markers, () => acting)
  for (const [at, pig] of pigs.entries()) scenery.moved(pig, markers[at].id)
  // exe: the loader hangs each marker's command on ITS pig (0x4A62A7), and
  // 0x4A7CD3 spends only that one.
  // Opposite corners of tile (15, 50): x −8704..−8193, z 9216..9727.
  walk(scenery, pigs[0], markers[0].id, { x: -8650, z: 9250 })
  acting = pigs[1]
  walk(scenery, pigs[1], markers[1].id, { x: -8250, z: 9700 })
  expect(made(heard).map((one) => one.name)).toEqual(['PROPOINT', 'PROPOINT'])
  // exe: 0x4A7A53 — file 10 each time.
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN1003.wav', 'Speech/Sku1/Sarge/SGEN1003.wav'])
  // exe: 0x4659D2 — walking into one is a medal on the tally, and the remake
  // names it by the record whose command made it, as a finished object's.
  // Once their fifty frames are over (unit/arrivalDrop.spec.ts).
  scenery.countDown(ARRIVAL_COUNT)
  scenery.collect(pigs[1])
  expect(pigs[1].medals).toBe(1)
  expect(heard).toContainEqual({ kind: 'promotionPoint', pig: pigs[1].id, id: markers[1].id, total: 1 })
})
