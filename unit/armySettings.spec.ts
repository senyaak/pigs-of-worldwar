// WHAT AN ARMY KEEPS BESIDE ITS CAMPAIGN: its sound and its key bindings, in
// the file and back (#696). Pure, no Electron, no installation.
//
// `[exe]`: the sound is the team record's `+8..+0xC` (`army/header-fields.md`
// in the disasm repo) and the bindings its `+0x0E` and `+0x2E`
// (`frontend/control-bindings.md`); SAVE ARMY writes the record whole
// (0x42C414) and LOAD GAME reads it whole (0x42C48D).

import { test, expect } from '@playwright/test'

import { armySettings, newArmySettings } from '../src/lib/game/armySettings'
import type { ArmySettings } from '../src/lib/game/armySettings'
import {
  CONTROLLER_PAD_DEFAULTS,
  KEY_DEFAULTS,
  PAD_DEFAULTS,
  defaultBindings,
  loadBindings,
  storeKey,
  storePad
} from '../src/lib/game/controlBindings'
import { SQUAD_SIZE, newSquad } from '../src/lib/game/roster'
import { SAVE_VERSION, newGame, parse, serialise } from '../src/lib/game/save'
import { settingsOf } from '../src/lib/game/volumeControl'

const pigs = Array.from({ length: SQUAD_SIZE }, (_, i) => `PIG ${i + 1}`)
const campaign = newGame('LOUD', 2, newSquad(pigs, [], 2), '2026-12-20T00:00:00.000Z')

/** Settings no default agrees with: each byte its own value, a key and a
 * button rebound. `Z` is scan code 0x2C; FORWARD is the screen's first row and
 * FIRE's is 5 (`frontend/controller-setup.md`). */
function changed(): ArmySettings {
  const bindings = defaultBindings()
  storeKey(bindings, 0, 0x2c)
  storePad(bindings, 5, 0x0002)
  return armySettings({ mode: 2, master: 3, sfx: 7, voices: 0 }, bindings)
}

test('the sound and the bindings go out with the army and come back with it', { tag: '@nodata' }, () => {
  // exe: 0x42C39F..0x42C3C8 copy the bindings in force into the team, and
  // 0x42C414 writes the team, its four sound bytes among the rest.
  const settings = changed()
  expect(parse(serialise(campaign, settings))!.settings).toEqual(settings)
  // Each byte in its own place: the values `changed` was given.
  expect(settings.sound).toEqual({ mode: 2, master: 3, sfx: 7, voices: 0 })
  expect(settings.sound).not.toEqual(newArmySettings().sound)
  expect(settings.keys).not.toEqual(newArmySettings().keys)
  expect(settings.pad).not.toEqual(newArmySettings().pad)
})

test("a v4 file, which kept no settings, loads with a new team's", { tag: '@nodata' }, () => {
  // The v4 shape: a word of a career chosen (#91), and no settings.
  const chosen = { ...campaign, careerChosen: true }
  const old = JSON.parse(serialise(chosen, changed())) as { version: number; settings?: unknown }
  old.version = 4
  delete old.settings
  const read = parse(JSON.stringify(old))!
  expect(read.settings).toEqual({
    // exe: 0x482322..0x48232E: a new team with no sound manager to read.
    sound: { mode: 1, master: 10, sfx: 10, voices: 1 },
    // exe: 0x482345..0x482432: the frontend's defaults.
    keys: [...KEY_DEFAULTS],
    pad: [...PAD_DEFAULTS]
  })
  expect(read.position).toBe(campaign.position)
  // The file's own word on the career, over a squad that is all grunts.
  expect(read.careerChosen).toBe(true)
  expect(read.version).toBe(SAVE_VERSION)
})

test('settings the sound and the keys cannot take are no save at all', { tag: '@nodata' }, () => {
  const good = changed()
  const with_ = (settings: unknown): string => JSON.stringify({ ...campaign, settings })
  expect(parse(with_(good))).not.toBeNull()
  expect(parse(with_(undefined))).toBeNull()
  // exe: the bytes' ranges, 0..10, 0..10, 0..1 and 0..2 (0x42B408, 0x42B480,
  // 0x42B533, 0x42B3B1), and sixteen words a side.
  expect(parse(with_({ ...good, sound: { ...good.sound, master: 11 } }))).toBeNull()
  expect(parse(with_({ ...good, sound: { ...good.sound, sfx: -1 } }))).toBeNull()
  expect(parse(with_({ ...good, sound: { ...good.sound, voices: 2 } }))).toBeNull()
  expect(parse(with_({ ...good, sound: { ...good.sound, mode: 3 } }))).toBeNull()
  expect(parse(with_({ ...good, keys: good.keys.slice(1) }))).toBeNull()
  expect(parse(with_({ ...good, pad: good.pad.map(() => 0x10000) }))).toBeNull()
})

test("a loaded army's bindings come into force when nothing has been rebound", { tag: '@nodata' }, () => {
  // exe: 0x42C4A5 tests `[0x51AC54]`, and with it clear 0x42C4AF..0x42C4D0
  // copy the team's thirty-two words over the ones in force.
  const bindings = defaultBindings()
  const { keys, pad } = changed()
  loadBindings(bindings, { keys, pad })
  // …and 0x42C4D8 gives the front end's own controller the pad's words.
  expect(bindings).toEqual({ keys, pad, frontEndPad: pad, rebound: false })
})

test("after one rebind no loaded army brings its bindings: the exe's own defect", { tag: '@nodata' }, () => {
  // exe: `[0x51AC54]` is set by both stores and never cleared, and with it set
  // LOAD takes the other arm (0x42C4E2..0x42C503): the team gets the bindings
  // in force and the saved ones are lost.
  const bindings = defaultBindings()
  storeKey(bindings, 1, 0x1e)
  const inForce = { keys: [...bindings.keys], pad: [...bindings.pad] }
  loadBindings(bindings, changed())
  // The front end's controller is not written there: its class's own (0x45DD90).
  expect(bindings).toEqual({ ...inForce, frontEndPad: CONTROLLER_PAD_DEFAULTS, rebound: true })
})

test("the engine's levels become the army's in whole steps of ten", { tag: '@nodata' }, () => {
  // exe: 0x430A60..0x430AA7 at a battle's end and 0x4822C6..0x482301 at a new
  // team: the level over ten, its half step dropped; MODE and VOICES copied.
  expect(settingsOf({ master: 45, sfx: 99, speech: false, mode: 2 })).toEqual({ mode: 2, master: 4, sfx: 9, voices: 0 })
  expect(settingsOf({ master: 100, sfx: 0, speech: true, mode: 0 })).toEqual({ mode: 0, master: 10, sfx: 0, voices: 1 })
})
