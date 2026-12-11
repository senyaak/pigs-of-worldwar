// THE MEDAL TALLY: a medal dropped, and medals taken back.
//
// `Object::RunScript` (0x4AA170) on a record of opcode 2 or 14 makes model 0x17,
// a PROPOINT, at the command's own tile and has the sergeant say file 07; on a
// record of opcode 4 or 16 it takes field 15's high byte off the tally of the
// pig whose turn it is, `[pig+0x1DE]`, and he says file 08 (`script/notes.md`,
// "Still open"; `skills/crate-makers.md`). Walking into a PROPOINT puts one on
// the tally (0x4659D2). These are built records, the shape a shipped map
// stores; which maps carry them is e2e/002/objective-medal.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { takeBackOf } from '../src/lib/game/medalTally'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { createScenery } from '../src/lib/game/scenery'
import { createScript } from '../src/lib/game/script'
import { dropOf } from '../src/lib/game/scriptDrop'
import { sargeFile } from '../src/lib/game/sergeant'

/** A breakable record carrying one command: field 14 the opcode, field 15 the
 * wait label low and the value high, field 16 the amount, 25/27 the drop point
 * (the layout 0x4A7130 builds from — `script/notes.md`). */
const carrier = (
  id: number,
  opcode: number,
  waits: number,
  value: number,
  amount: number,
  at: { x: number; z: number },
  name = 'BIG_GUN'
): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 1000 * id
  fields[3] = id
  fields[14] = opcode
  fields[15] = (value << 8) | waits
  fields[16] = amount
  fields[25] = at.x
  fields[27] = at.z
  return objectFromFields(name, fields)
}

/** A PROPOINT as the shipped maps place one: type 395, box (3, 6, 3), field
 * 14 = 19, weapon 1 × 1 (LIBERATE's record 22, measured). */
const propoint = (id: number, x: number, z: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = x
  fields[2] = z
  fields[3] = id
  fields[7] = PROPOINT_TYPE
  ;[fields[8], fields[9], fields[10]] = [3, 6, 3]
  fields[14] = 19
  fields[15] = 1 << 8
  fields[16] = 1
  return objectFromFields('PROPOINT', fields)
}

/** KEEP's first BIG_GUN (record 6): opcode 2, value 1, amount 0, its drop
 * point at (12042, −12021). */
const KEEP_GUN = { value: 1, amount: 0, at: { x: 12042, z: -12021 } }

const pigAt = (id: number, x: number, z: number): Pig =>
  ({ id, health: 50, medals: 0, carrying: [], holding: null, body: NO_BODY, position: { x, y: 0, z } }) as unknown as Pig

/** A scenery over these records, with flat ground at `GROUND`, a roll that
 * always answers `ROLL`, `acting` as the pig whose turn it is, and the
 * sergeant talking or not. */
const GROUND = -500
const ROLL = 0.3
const bench = (
  objects: MapObject[],
  acting: Pig,
  talking = false
): { heard: BattleEvent[]; sent: number[]; scenery: ReturnType<typeof createScenery> } => {
  const heard: BattleEvent[] = []
  const sent: number[] = []
  const scenery = createScenery(
    objects,
    false,
    false,
    () => acting,
    (id) => sent.push(id),
    () => GROUND,
    () => ROLL,
    (event) => heard.push(event),
    () => talking
  )
  return { heard, sent, scenery }
}

const said = (heard: BattleEvent[]): string[] =>
  heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))

test('a finished record of opcode 2 makes a MEDAL at its tile, unguarded', { tag: '@nodata' }, () => {
  const gun = carrier(6, 2, 0, KEEP_GUN.value, KEEP_GUN.amount, KEEP_GUN.at)
  const twin = carrier(7, 2, 0, 1, 0, { x: 5414, z: -766 })
  const { placed, drop, takeBack } = createScript([gun, twin], false).finish(gun.id)
  expect(placed).toEqual([])
  expect(takeBack).toBeNull()
  // exe: script/notes.md, 0x4AA814 sends 2 straight to 0x4AA2E0, so a partner
  // on the same label stops nothing; the arm makes model 0x17 (0x4AA357), row
  // 23 of the name table — PROPOINT (objects/name-table.md).
  expect(drop?.name).toBe('PROPOINT')
  // exe: 0x4AA2E0..0x4AA2F7 — `tile << 9 − 0x3F00` of `(field + 0x4000) >> 9`
  // (0x4A7130): 12042 is tile 55, centre 12032; −12021 is tile 8, −12032.
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: 12032, z: -12032 })
  // exe: 0x4AA4BC — section 6, file 07: "I am dropping you a medal".
  expect(drop?.section).toBe(6)
})

test('opcode 14 waits for its group: only the LAST of three makes the medal', { tag: '@nodata' }, () => {
  // OASIS: three TANKs of opcode 14, every one waiting on label 2, value 1.
  const tanks = [9, 10, 11].map((id) => carrier(id, 14, 2, 1, 0, { x: -3842, z: -233 }, 'TANK'))
  const script = createScript(tanks, false)
  // exe: script/notes.md — the head of 13..18 (0x4AA369..0x4AA393) does
  // NOTHING while another live command waits on the same `[cmd+2]`; 14 then
  // goes to 0x4AA3FB (0x4AA3A5).
  expect(script.finish(tanks[0].id).drop).toBeNull()
  expect(script.finish(tanks[1].id).drop).toBeNull()
  expect(script.finish(tanks[2].id).drop?.name).toBe('PROPOINT')
  // exe: 0x4AA4BC — the same tail as 2: section 6.
  expect(dropOf(tanks[2])?.section).toBe(6)
})

test('the made medal is on the ground, the sergeant says file 07, and walking into it is one on the tally', { tag: '@nodata' }, () => {
  const gun = carrier(6, 2, 0, KEEP_GUN.value, KEEP_GUN.amount, KEEP_GUN.at)
  const acting = pigAt(1, 0, 0)
  const { heard, sent, scenery } = bench([gun], acting)
  scenery.advance(gun.id, 0)

  const made = heard.find((event) => event.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('the scene is not told to stand the medal')
  // exe: 0x4AA357 — model 0x17, PROPOINT, out of the map's own archive.
  expect(made.name).toBe('PROPOINT')
  expect(made.id).toBeGreaterThan(gun.id)
  expect({ x: made.at.x, z: made.at.z }).toEqual({ x: 12032, z: -12032 })
  // On the ground there: its box's bottom on it (objects/placement.md).
  expect(made.at.y).toBeLessThan(GROUND)

  // exe: 0x4AA4BE — `0x43B850(6, 1, 8, 100, 0)`: section 6 is file 07, its line
  // `rand() % 8 + 1` (0x43B8EE) — 0.3 of eight is the third.
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN0703.wav'])

  // exe: turns/crate-turn-camera.md § Which crates it meets — opcode 2's
  // maker pushes 1 for the "just placed" byte too (0x4AA345, call 0x4AA35B):
  // the medal waits hidden for the crate turn, then comes down like a crate.
  expect(heard).toContainEqual({ kind: 'shown', id: made.id, visible: false })
  expect(scenery.remaining()).toEqual([])
  expect(scenery.crateTurn()).toEqual([made.id])
  expect(sent).toEqual([made.id])

  // It is a PROPOINT like a placed one: a point, not a crate.
  const medal = scenery.remaining()
  expect(medal.map((one) => one.kind)).toEqual(['point'])
  expect(scenery.alive()).toBe(1)

  // exe: 0x4659D2 — kind 3 is `[pig+0x1DE]` + 1, and nothing else: no skill.
  const finder = pigAt(2, medal[0].x, medal[0].z)
  expect(scenery.collect(finder)).toBeNull()
  expect(finder.medals).toBe(1)
  expect(finder.carrying).toEqual([])
  expect(heard).toContainEqual({ kind: 'taken', id: made.id })
  // The record it is counted against is the gun whose command made it — the
  // same in every run of the map, where the made medal's own id is not.
  expect(heard).toContainEqual({ kind: 'promotionPoint', pig: finder.id, id: gun.id, total: 1 })
})

test("a map's own PROPOINT is one on the finder's tally", { tag: '@nodata' }, () => {
  const point = propoint(22, 9472, -7424)
  const finder = pigAt(3, 9472, -7424)
  finder.medals = 2
  const { heard, scenery } = bench([point], pigAt(1, 0, 0))
  // exe: 0x4659D2 — `inc word [pig+0x1DE]`.
  scenery.collect(finder)
  expect(finder.medals).toBe(3)
  expect(heard).toContainEqual({ kind: 'promotionPoint', pig: finder.id, id: point.id, total: 3 })
})

test('a finished record of opcode 4 takes its value off the ACTING pig, and the sergeant says file 08', { tag: '@nodata' }, () => {
  // BAY's wall, record 24: opcode 4, value 1.
  const wall = carrier(24, 4, 0, 1, 0, { x: 0, z: 0 }, 'W1R06PPP')
  const acting = pigAt(1, 0, 0)
  acting.medals = 1
  const bystander = pigAt(2, 0, 0)
  bystander.medals = 1
  const { heard, scenery } = bench([wall], acting)

  // exe: 0x4AA3B0 — `[cmd+3]`, field 15's high byte, and nothing made.
  expect(takeBackOf(wall)).toBe(1)
  scenery.advance(wall.id, 0)
  // exe: 0x4AA3B0..0x4AA3C6 — negated and added to the word at `[pig+0x1DE]` of
  // `[[game+0x4FC]+0x10]`, the pig whose turn it is; no other pig's.
  expect(acting.medals).toBe(0)
  expect(bystander.medals).toBe(1)
  expect(heard.some((event) => event.kind === 'crateMade')).toBe(false)
  // exe: 0x4AA3F1 — `0x43B850(7, 1, 8, 100, 0)`: section 7 is file 08.
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN0803.wav'])
})

test('a tally goes below nought, and the value is not read through any table', { tag: '@nodata' }, () => {
  const wall = carrier(24, 4, 0, 3, 0, { x: 0, z: 0 }, 'W1R06PPP')
  const acting = pigAt(1, 0, 0)
  const { scenery } = bench([wall], acting)
  scenery.advance(wall.id, 0)
  // exe: 0x4AA3B6 `movzx` of the raw byte — the loader remaps only opcodes 1, 7
  // and 13 (0x4A624A) — and 0x4AA3C6 adds without a test.
  expect(acting.medals).toBe(-3)
  // …and a finished object is finished: a second finish takes nothing more.
  scenery.advance(wall.id, 0)
  expect(acting.medals).toBe(-3)
})

test('with a line of his still playing, the medals go and the sergeant says nothing', { tag: '@nodata' }, () => {
  const wall = carrier(24, 4, 0, 1, 0, { x: 0, z: 0 }, 'W1R06PPP')
  const acting = pigAt(1, 0, 0)
  acting.medals = 1
  const { heard, scenery } = bench([wall], acting, true)
  scenery.advance(wall.id, 0)
  // exe: script/notes.md — opcode 4's arm skips its speech call when
  // `0x43BB10()` says 3 (0x4AA3D8); the tally is taken all the same.
  expect(acting.medals).toBe(0)
  expect(said(heard)).toEqual([])
})

test('opcode 16 waits for its group, then takes back like 4', { tag: '@nodata' }, () => {
  const pair = [1, 2].map((id) => carrier(id, 16, 5, 2, 0, { x: 0, z: 0 }))
  const script = createScript(pair, false)
  // exe: 0x4AA369..0x4AA393 — a partner still waiting on label 5: nothing.
  expect(script.finish(pair[0].id).takeBack).toBeNull()
  // exe: 0x4AA3A7 — 16 falls into 4's arm: field 15's high byte, 2.
  expect(script.finish(pair[1].id)).toEqual({ placed: [], drop: null, takeBack: 2 })
})
