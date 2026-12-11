// AN OBJECT FINISHED RUNS ITS ACTION: the supply and the medical drop.
//
// `Object::RunScript` (0x4AA170) on a record of opcode 1 or 13 makes a crate at
// the command's own tile and has the sergeant remark on it (`script/notes.md`,
// "Still open"; `skills/crate-makers.md`). These are built records, the shape a
// shipped map stores; the same thing on MASHED's own bridge, blown up in a
// headless battle, is e2e/002/objective-drop.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { amountOf } from '../src/lib/game/inventory'
import { HELD_LIFT } from '../src/lib/game/crateTurn'
import { fromExeY } from '../src/lib/game/terrain'
import { createScenery } from '../src/lib/game/scenery'
import { createScript } from '../src/lib/game/script'
import { dropOf, tileCentre } from '../src/lib/game/scriptDrop'
import { sargeFile } from '../src/lib/game/sergeant'
import { skillFromCrate } from '../src/lib/game/skills'

/** A breakable record carrying one command: field 14 the opcode, field 15 the
 * wait label low and the value high, field 16 the amount, 25/27 the drop point
 * (the layout 0x4A7130 builds from — `script/notes.md`). */
const carrier = (
  id: number,
  opcode: number,
  waits: number,
  value: number,
  amount: number,
  at: { x: number; z: number }
): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 1000 * id
  fields[3] = id
  fields[14] = opcode
  fields[15] = (value << 8) | waits
  fields[16] = amount
  fields[25] = at.x
  fields[27] = at.z
  return objectFromFields('BRIDGE_C', fields)
}

/** MASHED's bridge pieces carry 0x43 = 67 for 1 and their drop point at
 * (10001, 505); 67 is the crate byte of 38 SUPER TNT (0x4D9DC8, lib/game/skills.ts). */
const SUPER_TNT_BYTE = 67
const DROP_AT = { x: 10001, z: 505 }

const pigAt = (x: number, z: number): Pig =>
  ({ id: 0, health: 50, medals: 0, carrying: [], holding: null, body: NO_BODY, position: { x, y: 0, z } }) as unknown as Pig

/** One canopy drop the scenery asked for (lib/game/airDrop.ts, `send`). */
interface Sent {
  id: number
  fromY: number
  lift: number
}

/** A scenery over these records, with flat ground at `GROUND`, a roll that
 * always answers `ROLL` and counts itself, and the sergeant talking or not. */
const GROUND = -500
const ROLL = 0.3
const bench = (
  objects: MapObject[],
  talking = false
): { heard: BattleEvent[]; sent: Sent[]; rolls: () => number; scenery: ReturnType<typeof createScenery> } => {
  const heard: BattleEvent[] = []
  const sent: Sent[] = []
  let rolled = 0
  const scenery = createScenery(
    objects,
    false,
    false,
    () => pigAt(0, 0),
    (id, fromY, lift) => sent.push({ id, fromY, lift }),
    () => GROUND,
    () => {
      rolled++
      return ROLL
    },
    (event) => heard.push(event),
    () => talking
  )
  return { heard, sent, rolls: () => rolled, scenery }
}

test('a finished record of opcode 13 makes a SUPPLY crate at its tile', { tag: '@nodata' }, () => {
  const bridge = carrier(1, 13, 30, SUPER_TNT_BYTE, 1, DROP_AT)
  const { placed, drop } = createScript([bridge], false).finish(bridge.id)
  expect(placed).toEqual([])
  // exe: script/notes.md, 0x4AA170 opcode 13 → 0x4AA4C8: a value byte that is
  // not 0xFF makes model 0x14, row 20 of the name table — CRATE1.
  expect(drop?.name).toBe('CRATE1')
  // exe: 0x4AA4C8..0x4AA4E2 — `tile << 9 − 0x3F00` from `(field + 0x4000) >> 9`
  // (0x4A7130): 10001 is tile 51, whose centre is 9984 — the bridge's own x;
  // 505 is tile 32, 256.
  expect(tileCentre(DROP_AT.x)).toBe(9984)
  expect(tileCentre(DROP_AT.z)).toBe(256)
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: 9984, z: 256 })
  // exe: 0x4AA60D — section 4, file 05: a supply drop.
  expect(drop?.section).toBe(4)
})

test('a finished record of opcode 1 makes a crate too, unguarded', { tag: '@nodata' }, () => {
  // ARTGUN's dummies are opcode 1 with value 51; the same arm shape, 0x4AA1BD.
  const dummy = carrier(1, 1, 0, 51, 1, { x: -9468, z: -9472 })
  const twin = carrier(2, 1, 0, 51, 1, { x: 9462, z: 9464 })
  const script = createScript([dummy, twin], false)
  // exe: 0x4AA170 — opcode 1 goes straight to 0x4AA1BD through 0x4AA814, so a
  // partner on the same label stops nothing, unlike 13's shared head.
  const drop = script.finish(dummy.id).drop
  expect(drop?.name).toBe('CRATE1')
  // exe: 0x4AA1CB..0x4AA1D7 — -9468 is tile 13, -9472 tile 13: centre -9472.
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: -9472, z: -9472 })
  expect(drop?.section).toBe(4)
})

test('a value byte of 0xFF makes a MEDICAL crate holding the amount', { tag: '@nodata' }, () => {
  // GENMUD's five records of opcode 13 carry 0xFF for 25.
  const gun = carrier(1, 13, 10, 0xff, 25, { x: 0, z: 0 })
  const drop = createScript([gun], false).finish(gun.id).drop
  // exe: 0x4AA4E8 — `[cmd+3] == 0xFF` makes model 0x15, CRATE2, amount `[cmd+4]`
  // and no skill (0x4AA547).
  expect(drop?.name).toBe('CRATE2')
  // exe: 0x4AA5FB — section 5, file 06: medical supplies.
  expect(drop?.section).toBe(5)
  // exe: 0x4A7130 — tile 32 on both axes: (0 + 0x4000) >> 9.
  expect({ x: drop?.x, z: drop?.z }).toEqual({ x: 256, z: 256 })
})

test('opcode 13 waits for its group: only the LAST of five pieces drops', { tag: '@nodata' }, () => {
  // MASHED: five bridge pieces, every one opcode 13 waiting on 30.
  const pieces = [1, 2, 3, 4, 5].map((id) => carrier(id, 13, 30, SUPER_TNT_BYTE, 1, DROP_AT))
  const script = createScript(pieces, false)
  // exe: script/notes.md — the head of 13..18 (0x4AA369..0x4AA393) walks the
  // live commands for another with the same `[cmd+2]` and does NOTHING while one
  // exists.
  for (const piece of pieces.slice(0, 4)) {
    expect(script.finish(piece.id).drop, `piece ${piece.id} of five`).toBeNull()
  }
  expect(script.finish(pieces[4].id).drop?.name).toBe('CRATE1')
  // …and a finished object is finished: no second crate out of the same piece.
  expect(script.finish(pieces[4].id).drop).toBeNull()
})

test('the made crate waits hidden for the crate turn, comes down from 2560 over its spot, and the sergeant says file 05', { tag: '@nodata' }, () => {
  const bridge = carrier(7, 13, 30, SUPER_TNT_BYTE, 1, DROP_AT)
  const { heard, sent, scenery } = bench([bridge])
  expect(scenery.remaining()).toEqual([])
  scenery.advance(bridge.id, 0)

  const made = heard.find((event) => event.kind === 'crateMade')
  expect(made, 'the scene is told to stand the crate').toBeDefined()
  if (made?.kind !== 'crateMade') return
  expect(made.name).toBe('CRATE1')
  // A new id, past every record's, so its art is told from the map's.
  expect(made.id).toBeGreaterThan(bridge.id)
  // exe: 0x4AA1CB — the tile's centre; standing on the ground there: its box's
  // bottom on the ground (objects/placement.md), the box CRATE1's records carry.
  expect({ x: made.at.x, z: made.at.z }).toEqual({ x: 9984, z: 256 })
  expect(made.at.y).toBeLessThan(GROUND)

  // R1, R2: exe: turns/crate-turn-camera.md § Which crates it meets — the
  // maker pushes 1 for the constructor's seventh argument (0x4AA592, call
  // 0x4AA5A8), the "just placed" byte (0x46422D), and the hold-back test
  // (0x46449F..0x4644B7) keeps it out: not drawn (0x464559), out of the
  // physics (0x464553). Hidden, nothing to walk into, and nothing yet sent.
  expect(heard).toContainEqual({ kind: 'shown', id: made.id, visible: false })
  expect(scenery.holding()).toBe(true)
  expect(scenery.remaining()).toEqual([])
  expect(scenery.collect(pigAt(made.at.x, made.at.z))).toBeNull()
  expect(heard.some((event) => event.kind === 'taken')).toBe(false)
  expect(sent).toEqual([])
  // …and where it waits: 0xA00 over its place (0x46450D..0x464559), the spot
  // 34 HOMING's snap finds it at (lib/game/snapObjects.ts).
  expect(scenery.heldAt(made.id)).toEqual({ x: made.at.x, y: made.at.y - HELD_LIFT, z: made.at.z })

  // R2: exe: 0x4661A0 — the crate turn switches it on (0x466010) and clears
  // the byte (0x4661DF): it is sent down under its canopy from where the hold
  // put it, 0xA00 = 2560 over its place (0x46450D..0x464559), a height out
  // of the exe and so halved like every other (`fromExeY`).
  expect(HELD_LIFT).toBe(fromExeY(0xa00))
  expect(scenery.crateTurn()).toEqual([made.id])
  expect(sent).toEqual([{ id: made.id, fromY: made.at.y, lift: HELD_LIFT }])
  expect(scenery.holding()).toBe(false)
  expect(scenery.heldAt(made.id)).toBeNull()
  // …once: the byte is down, so a second turn finds nothing.
  expect(scenery.crateTurn()).toEqual([])

  // exe: 0x4AA5A8 — model 0x14 with `[cmd+3]` as the skill and `[cmd+4]` the
  // count; the byte was a crate byte, read through 0x4D9DC8 (0x4A627E).
  const crate = scenery.remaining()
  expect(crate).toHaveLength(1)
  expect(crate[0].skill).toBe(skillFromCrate(SUPER_TNT_BYTE))
  expect(crate[0].skill).toBe(38)
  expect(crate[0].amount).toBe(1)

  // exe: 0x4AA60F — `0x43B850(4, 1, 8, 100, 0)`: section 4 is file 05, its line
  // `rand() % 8 + 1` (0x43B8EE) — 0.3 of eight is the third.
  const said = heard.filter((event) => event.kind === 'sergeant')
  expect(said).toEqual([{ kind: 'sergeant', section: 4, line: 3 }])
  if (said[0]?.kind !== 'sergeant') return
  expect(sargeFile(said[0].section, said[0].line)).toBe('Speech/Sku1/Sarge/SGEN0503.wav')

  // …and it is a crate like any other: walked into, handed over, taken off.
  const pig = pigAt(crate[0].x, crate[0].z)
  expect(scenery.collect(pig)).toBe(38)
  expect(amountOf(pig.carrying, 38)).toBe(1)
  expect(heard).toContainEqual({ kind: 'taken', id: made.id })
})

test('a medical crate heals the amount, and the sergeant says file 06', { tag: '@nodata' }, () => {
  const tent = carrier(3, 13, 10, 0xff, 25, { x: 0, z: 0 })
  const { heard, scenery } = bench([tent])
  scenery.advance(tent.id, 0)
  scenery.crateTurn()
  // exe: 0x4AA547 — model 0x15, no skill, `[cmd+4]` = 25 as the amount.
  const crate = scenery.remaining()
  expect(crate).toHaveLength(1)
  expect(crate[0].skill).toBeNull()
  expect(crate[0].amount).toBe(25)
  // exe: 0x4AA5FB — section 5, file 06.
  const said = heard.find((event) => event.kind === 'sergeant')
  if (said?.kind !== 'sergeant') throw new Error('the sergeant said nothing')
  expect(sargeFile(said.section, said.line)).toMatch(/SGEN06\d\d\.wav$/)

  const pig = pigAt(crate[0].x, crate[0].z)
  scenery.collect(pig)
  expect(pig.health).toBe(75)
})

test('a record whose opcode makes nothing finishes quietly', { tag: '@nodata' }, () => {
  // exe: 0x4AA814 — 7 is one of the opcodes whose arm falls straight out, and
  // its high byte is a crate byte, not a label to signal.
  const marker = carrier(1, 7, 0, 51, 1, DROP_AT)
  expect(dropOf(marker)).toBeNull()
  const { heard, scenery } = bench([marker])
  scenery.advance(marker.id, 0)
  expect(heard.filter((event) => event.kind === 'crateMade' || event.kind === 'sergeant')).toEqual([])
})

test('R4 one voice: with a line of his still playing the made crate comes, and he says nothing', { tag: '@nodata' }, () => {
  const bridge = carrier(7, 13, 30, SUPER_TNT_BYTE, 1, DROP_AT)
  const { heard, rolls, scenery } = bench([bridge], true)
  scenery.advance(bridge.id, 0)
  // exe: script/notes.md — opcode 13's tail skips the speech call when
  // `0x43BB10()` says 3 (0x4AA5DB): no line, and no roll either, the roll
  // being inside `0x43B850` (0x43B8EE).
  expect(heard.some((event) => event.kind === 'crateMade')).toBe(true)
  expect(heard.filter((event) => event.kind === 'sergeant')).toEqual([])
  expect(rolls()).toBe(0)
})

test('R4 one voice: opcode 1 keeps quiet the same way', { tag: '@nodata' }, () => {
  const dummy = carrier(1, 1, 0, 51, 1, { x: -9468, z: -9472 })
  const quiet = bench([dummy], true)
  quiet.scenery.advance(dummy.id, 0)
  // exe: script/notes.md — opcode 1's arm tests `0x43BB10()` against 3 at
  // 0x4AA2CE before it jumps into 13's speech tail.
  expect(quiet.heard.filter((event) => event.kind === 'sergeant')).toEqual([])
  expect(quiet.rolls()).toBe(0)
  // …and with him quiet the line is said: section 4, file 05 (0x4AA60D).
  const spoken = bench([dummy], false)
  spoken.scenery.advance(dummy.id, 0)
  expect(spoken.heard.filter((event) => event.kind === 'sergeant')).toEqual([{ kind: 'sergeant', section: 4, line: 3 }])
  expect(spoken.rolls()).toBe(1)
})
