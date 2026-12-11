// A CRATE'S COMMAND IS THE TRAINING GROUND'S ALONE.
//
// The loader's arm for field 14 = 19 — what `formats/pog.ts` calls CARRIES —
// builds a command only while the training flag is up and the record's field
// 15 low byte, the label it waits for, is not 0; the command is then opcode 21
// on that label. Off the training ground such a record gets no command at all,
// and nothing hides it: the loader's own hide is for opcodes 21 and 23, and the
// pickup arm's is the training ground's too (`script/notes.md` § The crate arm).
//
// Built records, the shape a shipped map stores. Over the 61 shipped POGs the
// only records with field 14 = 19 and a wait label are CAMP's eight crates and
// BHILL's BIG_GUN #18 (e2e/002/script.spec.ts reads BHILL's).

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { CRATE_TYPES } from '../src/lib/game/obstacles'
import { CRATE, commandOf, createScript, startsAbsent } from '../src/lib/game/script'

/** CRATE1's object type, as every shipped CRATE1 carries it. */
const CRATE1_TYPE = 67
/** BHILL's BIG_GUN #18: a gun, not a pickup, whose field 14 is 19 all the same. */
const BIG_GUN_TYPE = 1

/** A record: field 14 the opcode, field 15 the wait label low and the value
 * (or the label it signals) high. */
const record = (
  name: string,
  type: number,
  id: number,
  opcode: number,
  waits: number,
  high: number
): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 1000 * id
  fields[3] = id
  fields[7] = type
  fields[14] = opcode
  fields[15] = (high << 8) | waits
  fields[16] = 1
  return objectFromFields(name, fields)
}

/** A rifle crate waiting on 2 — CAMP's #11 has exactly these bytes. */
const rifleCrate = (id: number): MapObject => record('CRATE1', CRATE1_TYPE, id, CRATE, 2, 7)
/** A gun waiting on 3 — BHILL's #18 has exactly these bytes. */
const bigGun = (id: number): MapObject => record('BIG_GUN', BIG_GUN_TYPE, id, CRATE, 3, 58)

test('the crate record is a pickup the remake knows', { tag: '@nodata' }, () => {
  expect(CRATE_TYPES.has(CRATE1_TYPE)).toBe(true)
  expect(CRATE_TYPES.has(BIG_GUN_TYPE)).toBe(false)
})

test.describe('R1: off the training ground a crate has no command', () => {
  test('a crate with a wait label is on the map from the first frame', { tag: '@nodata' }, () => {
    const crate = rifleCrate(1)
    // exe: script/notes.md, 0x4A62B2 — the training flag down, the crate arm
    // builds no command whatever.
    expect(commandOf(crate, false)).toBeNull()
    // exe: 0x4A62E2..0x4A62F6 — only opcodes 21 and 23 start an object absent;
    // the pickup arm's hide needs the training flag (0x4A5C2A).
    expect(startsAbsent(crate, false)).toBe(false)
    const script = createScript([crate], false)
    expect(script.absent(crate.id)).toBe(false)
    expect(script.waiting()).toEqual([])
  })

  test("BHILL's big gun stands from the first frame", { tag: '@nodata' }, () => {
    const gun = bigGun(19)
    // exe: script/notes.md, 0x4A62B2 — field 14 = 19 on any record goes to the
    // crate arm, and off the training ground that arm builds nothing.
    expect(commandOf(gun, false)).toBeNull()
    expect(startsAbsent(gun, false)).toBe(false)
    expect(createScript([gun], false).absent(gun.id)).toBe(false)
  })

  test("a crate is nobody's partner: opcode 13's head no longer waits on it", { tag: '@nodata' }, () => {
    // RUMBLE's HV_ME carries opcode 13 on label 0 beside four health crates
    // whose low byte is 0 too. The head of 13..18 waits while ANOTHER live
    // command waits on the same label (script/notes.md, 0x4AA369..0x4AA393);
    // a crate off the training ground holds none (0x4A62B2), so it is no
    // partner and the marker's crate is made.
    const marker = record('HV_ME', 0, 28, 13, 0, 59)
    const crates = [45, 46, 47, 48].map((id) => record('CRATE2', 68, id, CRATE, 0, 0xff))
    const script = createScript([marker, ...crates], false)
    expect(script.finish(marker.id).drop).not.toBeNull()
  })
})

test.describe('R2: on the training ground a crate with a wait label gets opcode 21 on it', () => {
  test('the command is opcode 21 on the low byte, and the crate starts absent', { tag: '@nodata' }, () => {
    const crate = rifleCrate(12)
    // exe: script/notes.md, 0x4A62BB — the label is field 15's low byte;
    // 0x4A62C2 — the command is 0x15 on it, with no signal (the high byte is
    // the contents, never handed over).
    expect(commandOf(crate, true)).toEqual({ id: 12, opcode: 21, waits: 2, signals: 0, parachute: true })
    // exe: 0x4A5C2A..0x4A5C49 — the pickup arm hides it, training flag up and
    // a wait label set.
    expect(startsAbsent(crate, true)).toBe(true)
    expect(createScript([crate], true).absent(crate.id)).toBe(true)
  })

  test('a crate with no wait label has no command', { tag: '@nodata' }, () => {
    // CAMP's bayonet crate, #6: field 15 is 768, low byte 0.
    const crate = record('CRATE1', CRATE1_TYPE, 7, CRATE, 0, 3)
    // exe: script/notes.md, 0x4A62BB — a low byte of 0 builds no command.
    expect(commandOf(crate, true)).toBeNull()
    expect(startsAbsent(crate, true)).toBe(false)
  })

  test('the dummy that signals its label places it, under a canopy', { tag: '@nodata' }, () => {
    // CAMP's first dummy, #0: opcode 20, signalling 2.
    const dummy = record('DUMMY', 0, 1, 20, 0, 2)
    const crate = rifleCrate(12)
    const script = createScript([dummy, crate], true)
    // exe: script/notes.md, 0x4AA63C — the placer matches the runner's signal
    // on the candidate's wait label; 0x4AA64A — a pickup falls.
    expect(script.finish(dummy.id).placed).toEqual([{ id: 12, parachute: true }])
    expect(script.absent(crate.id)).toBe(false)
  })
})
