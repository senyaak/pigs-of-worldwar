// PHASE 002 (domain) — the map's script, read off the shipped CAMP (and
// BHILL, for a crate-coded record off the training ground).
//
// Field 14 is an opcode and the objects are the program: each carries one
// command, and it runs when the object is FINISHED. Field 15's low byte is
// the label it waits for and its high byte the one it signals — except on a
// crate, where the high byte is the contents instead, and a crate gets its
// command on the training ground only.
// `script/notes.md`.

import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { CRATE, CRATE_OPCODE, commandOf, createScript, startsAbsent } from '../../src/lib/game/script'

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
/** Not the training ground, and the one other map with a crate-coded record
 * waiting on a label. */
const BHILL = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'BHILL.POG')))
const byId = (id: number): (typeof CAMP)[number] => CAMP.find((one) => one.id === id)!
/** The record at a given index of the file, which is what the notes name. */
const at = (index: number): (typeof CAMP)[number] => CAMP[index]

test('CAMP holds most of itself back — the script is why the map fills in', () => {
  const absent = CAMP.filter((one) => startsAbsent(one, true))
  expect(absent.length).toBeGreaterThan(10)
  // The tutorial's second bridge is in there: seven records — two ramps, four
  // supports and a centre — all waiting on the same label, which is why it
  // arrives assembled rather than a plank at a time.
  const bridge = absent.filter((one) => one.fields[15] === -1530)
  expect(bridge.length).toBe(7)
  expect(bridge.map((one) => one.name)).toContain('BRID2_C')
  expect(bridge.map((one) => one.name)).toContain('BRID2_S')
})

test("a crate's high byte is its CONTENTS, so it signals nothing", () => {
  // #11 is the rifle crate: waits on 2, and its high byte is 7, the rifle.
  // exe: script/notes.md, 0x4A62C2 — the crate arm builds opcode 21 on the low
  // byte and never hands the high one over.
  const rifle = at(11)
  expect(rifle.fields[14]).toBe(CRATE)
  expect(rifle.contents?.weapon).toBe(7)
  expect(commandOf(rifle, true)).toMatchObject({ opcode: CRATE_OPCODE, waits: 2, signals: 0 })
})

test('the bayonet crate, with no wait label, has no command and is there from the start', () => {
  // #6 is the bayonet crate: field 15 is 768, whose high byte is 3 — the
  // skill — and whose low byte is 0.
  const bayonet = at(6)
  expect(bayonet.fields[14]).toBe(CRATE)
  expect(bayonet.contents?.weapon).toBe(3)
  // exe: script/notes.md, 0x4A62BB — a low byte of 0 builds no command, even
  // on the training ground; 0x4A5C37 — and the pickup arm does not hide it.
  expect(commandOf(bayonet, true)).toBeNull()
  expect(startsAbsent(bayonet, true)).toBe(false)
})

test("off the training ground BHILL's BIG_GUN #18 stands from the first frame", () => {
  // The one record over the 61 shipped POGs, outside CAMP, with field 14 = 19
  // and a wait label: BHILL's #18, waiting on 3 (measured for #394).
  const gun = BHILL[18]
  expect(gun.name).toBe('BIG_GUN')
  expect(gun.fields[14]).toBe(CRATE)
  expect(gun.fields[15] & 0xff).toBe(3)
  // exe: script/notes.md, 0x4A62B2 — the training flag down, the crate arm
  // builds no command; 0x4A62E2..0x4A62F6 — only 21 and 23 start absent.
  expect(commandOf(gun, false)).toBeNull()
  expect(startsAbsent(gun, false)).toBe(false)
  const script = createScript(BHILL, false)
  expect(script.absent(gun.id)).toBe(false)
  expect(script.waiting()).toEqual([])
})

test('a dummy signals, and what waits on it comes on', () => {
  // #0 is the dummy that is there from the first frame — opcode 20, which is
  // not one of the two the loader hides. It signals 2.
  const first = at(0)
  expect(startsAbsent(first, true)).toBe(false)
  expect(commandOf(first, true)!.signals).toBe(2)

  const script = createScript(CAMP, true)
  // The two dummies waiting on 2 are held back until it breaks.
  expect(script.absent(at(7).id)).toBe(true)
  expect(script.absent(at(10).id)).toBe(true)

  const placed = script.finish(first.id).placed
  const rising = (a: number, b: number): number => a - b
  expect(placed.map((one) => one.id).sort(rising)).toEqual(
    [at(7).id, at(10).id, at(11).id].sort(rising)
  )
  expect(script.absent(at(7).id)).toBe(false)
})

test('killing the FIRST dummy drops a crate in, and it holds the rifle', () => {
  // Play named this one before the disassembly did — "когда убиваешь первый —
  // падает ящик на парашутике с винтовкой" — and the record agrees down to
  // the contents: #11 is a crate waiting on 2, and its high byte is 7, which
  // is the RIFLE the tutorial's own script speaks a line about.
  const rifle = at(11)
  expect(rifle.name).toBe('CRATE1')
  expect(rifle.contents?.weapon).toBe(7)
  expect(commandOf(rifle, true)!.waits).toBe(2)

  const script = createScript(CAMP, true)
  expect(script.absent(rifle.id)).toBe(true)
  const placed = script.finish(at(0).id).placed
  const crate = placed.find((one) => one.id === rifle.id)
  expect(crate, 'breaking the first dummy places the rifle crate').toBeDefined()
  // A pickup, and the placer drops those from 0xC00 up rather than switching
  // them on where they stand — the two dummies beside it just appear.
  expect(crate!.parachute).toBe(true)
  expect(placed.filter((one) => one.parachute)).toHaveLength(1)
})

test('a PAIR must both fall — the sniper rifle waits for the second dummy', () => {
  // Play reported this as a bug against the remake — "после убийства двух
  // ближних не падает снайперская винтовка" — and the exe puts the rule in
  // one place. #7 and #10 both wait on 2 and both signal 3, and their arm is
  // the GUARDED one (opcode 23): before it places anything it asks whether
  // any other object is still waiting on the label IT waited on, and does
  // nothing if there is (0x4aa700). So the first of the pair is silent and
  // the second speaks for both.
  const script = createScript(CAMP, true)
  expect(commandOf(at(7), true)!.signals).toBe(3)
  expect(commandOf(at(10), true)!.signals).toBe(3)

  // The whole chain, from the top, because the guard counts what is LEFT: the
  // rifle crate waits on 2 as well, and only breaking the first dummy takes
  // it out of the reckoning.
  script.finish(at(0).id)
  expect(script.finish(at(7).id).placed, 'one of a pair placed something on its own').toEqual([])
  const placed = script.finish(at(10).id).placed
  expect(placed.length, 'the second of the pair placed nothing either').toBeGreaterThan(0)

  // …and what it places is the sniper rifle, under a canopy — #9 waits on 3
  // and its high byte is 11.
  const sniper = at(9)
  expect(sniper.contents?.weapon).toBe(11)
  const crate = placed.find((one) => one.id === sniper.id)
  expect(crate, 'the pair going down drops the sniper rifle in').toBeDefined()
  expect(crate!.parachute).toBe(true)
})

test('a placed DUMMY keeps its script; a placed CRATE loses it', () => {
  // The two branches of the placer part company on exactly this: the pickup
  // path clears the placed object's command (0x4aa6d0) and the dummy path
  // jumps straight over that line (0x4aa659). If a dummy lost its command
  // the chain could never run more than one step, and CAMP runs seven.
  const script = createScript(CAMP, true)
  script.finish(at(0).id)
  // #7 and #10 were just placed, and they still signal — proved by the pair
  // above going on to drop the sniper. The crate placed alongside them does
  // not: collecting it puts nothing on the map.
  expect(script.finish(at(11).id).placed).toEqual([])
})

test('a record with no command finishes quietly', () => {
  const plain = CAMP.find((one) => one.fields[14] === 0)!
  expect(commandOf(plain, true)).toBeNull()
  expect(createScript(CAMP, true).finish(plain.id).placed).toEqual([])
  expect(byId(plain.id)).toBeDefined()
})
