// PHASE 002 (domain) — THE ARMY'S SOUND AND THE BATTLE'S (#761): what the
// engine holds as a battle starts, what the pause menu shows of it, and what
// the army keeps when the battle ends (audio/armySound.ts,
// audio/pauseLevels.ts).
//
// Source, in the disasm repo: `army/header-fields.md` § +0x08..+0x0D (the
// battle's start 0x4307B0, its end 0x430A40, the network game's way home
// 0x4271D6..0x427203) and `frontend/escape-and-pause.md` (the pause's rows
// work the engine itself).

import { test, expect } from '@playwright/test'

import { applyArmySound, armySound, endBattleSound, startBattleSound, takeEngineSound } from '../src/renderer/src/audio/armySound'
import { engineMix, setSpeechOn, speechIsOn } from '../src/renderer/src/audio/mixer'
import { pauseOnEngine, pressOnEngine } from '../src/renderer/src/audio/pauseLevels'
import { PAUSE_ROWS } from '../src/lib/game/pauseMenu'
import type { PauseState } from '../src/lib/game/pauseMenu'

const NEW_TEAM = { mode: 1, master: 10, sfx: 10, voices: 1 }

/** The lit row walked down to SPEECH. */
function toSpeech(pause: PauseState): void {
  const speech = PAUSE_ROWS.findIndex((row) => row.kind === 'speech')
  for (let row = 0; row < speech; row++) pressOnEngine(pause, 'down')
}

test.beforeEach(() => {
  Object.assign(armySound, NEW_TEAM)
  applyArmySound()
})

test.afterAll(() => {
  Object.assign(armySound, NEW_TEAM)
  applyArmySound()
})

test('R1 a battle starts on the army\'s VOICES, and the pause menu shows it', { tag: '@nodata' }, () => {
  // exe: 0x430816..0x430826 — off the network the engine's speech flag is
  // record 0's +0x0A, whatever the engine held before.
  setSpeechOn(false)
  startBattleSound(false)
  expect(speechIsOn()).toBe(true)
  expect(pauseOnEngine(1).speech).toBe(true)

  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 0 })
  startBattleSound(false)
  // exe: 0x4307D6..0x4307FD — SFX and MASTER ten times the bytes; MODE copied
  // (0x4307B8).
  expect(engineMix()).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
  expect(pauseOnEngine(1)).toMatchObject({ master: 40, sfx: 60, speech: false })
})

test('R2 SPEECH set in the pause menu is the engine\'s, and stays set for the battles after', { tag: '@nodata' }, () => {
  startBattleSound(false)
  const pause = pauseOnEngine(1)
  toSpeech(pause)
  // exe: 0x4923E1 — LEFT writes 0 into the engine's own flag; 0x492529 —
  // RIGHT writes 1.
  pressOnEngine(pause, 'left')
  expect([pause.speech, speechIsOn()]).toEqual([false, false])
  pressOnEngine(pause, 'right')
  expect([pause.speech, speechIsOn()]).toEqual([true, true])
  pressOnEngine(pause, 'left')
  expect(pauseOnEngine(1).speech).toBe(false)

  // exe: 0x430AB0..0x430AB3 — the battle's end copies the flag into the army,
  // so the next battle starts with it (0x43081E).
  endBattleSound(null)
  expect(armySound.voices).toBe(0)
  startBattleSound(false)
  expect(speechIsOn()).toBe(false)
  expect(pauseOnEngine(1).speech).toBe(false)
})

test('R3 a network battle starts with VOICES off whatever the army holds', { tag: '@nodata' }, () => {
  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 1 })
  startBattleSound(true)
  // exe: 0x430802..0x430814 — with [0x51ABC8] set the flag is 0 and the
  // army's byte is not read; the levels and MODE are the army's as in any
  // battle, set before the test of the network game.
  expect(engineMix()).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
  // …and the panel, which shows the engine's (0x45AFFB, 0x45B023), says OFF.
  expect(pauseOnEngine(2).speech).toBe(false)
  // The arm writes the engine alone: the army's own byte stands.
  expect(armySound).toEqual({ mode: 2, master: 4, sfx: 6, voices: 1 })
})

test('R3 after a network battle every army but the first player\'s has its VOICES back', { tag: '@nodata' }, () => {
  // exe: 0x4271D6..0x427203 — the machine at another place takes its own
  // army as the launch kept it, which the battle's end never wrote.
  startBattleSound(true)
  endBattleSound(1)
  expect(armySound).toEqual(NEW_TEAM)
  startBattleSound(false)
  expect(speechIsOn()).toBe(true)

  // exe: 0x48230A..0x48230D — but the engine's flag is still off until then,
  // and a new team made meanwhile takes it, on any machine.
  startBattleSound(true)
  endBattleSound(1)
  takeEngineSound()
  expect(armySound.voices).toBe(0)
  Object.assign(armySound, NEW_TEAM)

  // exe: 0x430A40..0x430AB6 — the end writes record 0 AND its snapshot, so
  // what the first player's machine takes back is the battle's: VOICES off.
  startBattleSound(true)
  endBattleSound(0)
  expect(armySound).toEqual({ ...NEW_TEAM, voices: 0 })
  startBattleSound(false)
  expect(speechIsOn()).toBe(false)
})
