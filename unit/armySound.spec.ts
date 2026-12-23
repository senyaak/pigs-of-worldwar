// PHASE 002 (domain) — THE ARMY'S SOUND AND THE BATTLE'S (#761, #805, #886): what
// the engine holds as the menus open and as a battle starts, what the pause
// menu shows of it, and what the army keeps when the battle ends
// (audio/armySound.ts, audio/pauseLevels.ts).
//
// Source, in the disasm repo: `army/header-fields.md` § +0x08..+0x0D (the
// menus' entry 0x426E05..0x426EA3, the battle's start 0x4307B0, its end
// 0x430A40, the network game's way home 0x4271D6..0x427203) and `frontend/escape-and-pause.md` (the pause's rows
// work the engine itself).

import { test, expect } from '@playwright/test'

import {
  applyArmySound,
  armySound,
  endBattleSound,
  endShowSound,
  loadArmySound,
  openMenusSound,
  reopenMenusSound,
  startBattleSound,
  takeEngineSound
} from '../src/renderer/src/audio/armySound'
import { engineMix, setSpeechOn, speechIsOn } from '../src/renderer/src/audio/mixer'
import { pauseOnEngine, pressOnEngine } from '../src/renderer/src/audio/pauseLevels'
import { PAUSE_ROWS } from '../src/lib/game/pauseMenu'
import type { PauseState } from '../src/lib/game/pauseMenu'
import { VolumeRow, volumeStep } from '../src/lib/game/volumeControl'

const NEW_TEAM = { mode: 1, master: 10, sfx: 10, voices: 1 }

/** The lit row walked down to SPEECH. */
function toSpeech(pause: PauseState): void {
  const speech = PAUSE_ROWS.findIndex((row) => row.kind === 'speech')
  for (let row = 0; row < speech; row++) pressOnEngine(pause, 'down')
}

/** One step of a row of VOLUME CONTROL, which works the army's own bytes
 * (ui/volumeControl.ts). */
const step = (row: VolumeRow, by: number): void =>
  applyArmySound(volumeStep({ row, settings: armySound, preview: 0 }, by).apply)

test.beforeEach(() => {
  Object.assign(armySound, NEW_TEAM)
  startBattleSound(null)
})

test.afterAll(() => {
  Object.assign(armySound, NEW_TEAM)
  startBattleSound(null)
})

test('R1 a battle starts on the army\'s VOICES, and the pause menu shows it', { tag: '@nodata' }, () => {
  // exe: 0x430816..0x430826 — off the network the engine's speech flag is
  // record 0's +0x0A, whatever the engine held before.
  setSpeechOn(false)
  startBattleSound(null)
  expect(speechIsOn()).toBe(true)
  expect(pauseOnEngine(1).speech).toBe(true)

  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 0 })
  startBattleSound(null)
  // exe: 0x4307D6..0x4307FD — SFX and MASTER ten times the bytes; MODE copied
  // (0x4307B8).
  expect(engineMix()).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
  expect(pauseOnEngine(1)).toMatchObject({ master: 40, sfx: 60, speech: false })
})

test('R2 SPEECH set in the pause menu is the engine\'s, and stays set for the battles after', { tag: '@nodata' }, () => {
  startBattleSound(null)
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
  startBattleSound(null)
  expect(speechIsOn()).toBe(false)
  expect(pauseOnEngine(1).speech).toBe(false)
})

test('R3 a network battle starts with VOICES off whatever the army holds', { tag: '@nodata' }, () => {
  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 1 })
  startBattleSound(armySound)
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
  startBattleSound(NEW_TEAM)
  endBattleSound(1)
  expect(armySound).toEqual(NEW_TEAM)
  startBattleSound(null)
  expect(speechIsOn()).toBe(true)

  // exe: 0x48230A..0x48230D — but the engine's flag is still off until then,
  // and a new team made meanwhile takes it, on any machine.
  startBattleSound(NEW_TEAM)
  endBattleSound(1)
  takeEngineSound()
  expect(armySound.voices).toBe(0)
  Object.assign(armySound, NEW_TEAM)

  // exe: 0x430A40..0x430AB6 — the end writes record 0 AND its snapshot, so
  // what the first player's machine takes back is the battle's: VOICES off.
  startBattleSound(NEW_TEAM)
  endBattleSound(0)
  expect(armySound).toEqual({ ...NEW_TEAM, voices: 0 })
  startBattleSound(null)
  expect(speechIsOn()).toBe(false)
})

test('R3 after a joiner\'s network battle only the VOICES row brings the engine\'s voices back', { tag: '@nodata' }, () => {
  startBattleSound(NEW_TEAM)
  endBattleSound(1)
  // exe: 0x426E43..0x426EA3 — the menus come back at eight tenths, still off.
  reopenMenusSound()
  // exe: 0x42B3B6..0x42B3C6, 0x42B42D..0x42B444, 0x42B4CA..0x42B4E0 — MODE,
  // MASTER and SFX each hand the engine their own setting and nothing more,
  // so the army says ON and the engine stays off.
  step(VolumeRow.Master, -1)
  expect(engineMix()).toEqual({ master: 90, sfx: 80, speech: false, mode: 1 })
  step(VolumeRow.Sfx, -1)
  expect(engineMix()).toEqual({ master: 90, sfx: 90, speech: false, mode: 1 })
  step(VolumeRow.Mode, 1)
  expect(engineMix()).toEqual({ master: 90, sfx: 90, speech: false, mode: 2 })
  expect(armySound.voices).toBe(1)

  // exe: 0x48230A..0x48230D — a new team made then takes the engine's OFF.
  takeEngineSound()
  expect(armySound).toEqual({ mode: 2, master: 9, sfx: 9, voices: 0 })

  // exe: 0x42B59C..0x42B5B0 — the VOICES row writes the flag, at its stop too:
  // the army already says ON.
  armySound.voices = 1
  step(VolumeRow.Voices, 1)
  expect(speechIsOn()).toBe(true)
})

test('#886 R5 a network battle plays at the first player\'s MASTER, SFX and MODE on every machine', { tag: '@nodata' }, () => {
  const FIRST = { mode: 2, master: 4, sfx: 6, voices: 1 }
  Object.assign(armySound, { mode: 0, master: 9, sfx: 3, voices: 1 })
  startBattleSound(FIRST)
  // exe: 0x42ECA6..0x42ECB4 — the players' records are copied in by their
  // places, so the first team's record, which 0x4307B0..0x4307FD reads, is the
  // first player's; 0x430810 — no speech.
  expect(engineMix()).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
  expect(pauseOnEngine(2)).toMatchObject({ master: 40, sfx: 60, speech: false })
  expect(armySound).toEqual({ mode: 0, master: 9, sfx: 3, voices: 1 })

  endBattleSound(1)
  reopenMenusSound()
  // exe: 0x4271D6..0x427203 — a joiner has its own army back; 0x426E43..
  // 0x426EA3 ran before it, so its menus play the battle's at eight tenths.
  expect(armySound).toEqual({ mode: 0, master: 9, sfx: 3, voices: 1 })
  expect(engineMix()).toEqual({ master: 32, sfx: 48, speech: false, mode: 2 })
  // exe: 0x42B439..0x42B444 — a step of MASTER is this army's own, and leaves
  // the other rows the battle's.
  step(VolumeRow.Master, -1)
  expect(engineMix()).toEqual({ master: 80, sfx: 48, speech: false, mode: 2 })
  // …and the next battle of one machine is at this army's own.
  startBattleSound(null)
  expect(engineMix()).toEqual({ master: 80, sfx: 30, speech: true, mode: 0 })
})

test('#886 R5 the first player\'s army keeps what its network battle ended on', { tag: '@nodata' }, () => {
  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 1 })
  startBattleSound(armySound)
  const pause = pauseOnEngine(2)
  pressOnEngine(pause, 'down')
  for (let press = 0; press < 3; press++) pressOnEngine(pause, 'right')
  expect(engineMix().master).toBe(55)
  endBattleSound(0)
  // exe: 0x430A60..0x430AB3 — into the first record and its snapshot, which
  // this machine takes back (0x4271D6..0x427203): 55 as 5, VOICES off.
  expect(armySound).toEqual({ mode: 2, master: 5, sfx: 6, voices: 0 })
})

test('#805 R1 the program starts at 80 and 80, STEREO, the speech on, and the army at 8 and 8', { tag: '@nodata' }, () => {
  Object.assign(armySound, { mode: 0, master: 3, sfx: 2, voices: 0 })
  startBattleSound(null)
  openMenusSound()
  // exe: 0x426E09..0x426E39 — STEREO is 1 (0x426E14), SFX and MASTER 0x50.
  expect(engineMix()).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
  // exe: 0x426F02 → 0x4822C6..0x48231B — the records are filled from the
  // engine after that, a tenth of its levels.
  expect(armySound).toEqual({ mode: 1, master: 8, sfx: 8, voices: 1 })
  // exe: 0x4307D6..0x4307FD — so the first battle is at ten times 8.
  startBattleSound(null)
  expect(engineMix()).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
})

test('#805 R2 back from a battle the menus play at eight times the army\'s levels, VOICES and MODE as they are', { tag: '@nodata' }, () => {
  startBattleSound(null)
  endBattleSound(null)
  // exe: the pages after a battle are the battle's own; the menus' entry
  // comes after them (0x47E659, then 0x47E82E).
  expect(engineMix()).toEqual({ master: 100, sfx: 100, speech: true, mode: 1 })
  reopenMenusSound()
  // exe: 0x426E62, 0x426E82 — eight times 10 and not ten times.
  expect(engineMix()).toEqual({ master: 80, sfx: 80, speech: true, mode: 1 })
  expect(armySound).toEqual(NEW_TEAM)

  // exe: 0x42B43E, 0x42B4D4 — a step on VOLUME CONTROL is ten times again,
  // for its own row alone.
  step(VolumeRow.Master, -1)
  expect(engineMix()).toEqual({ master: 90, sfx: 80, speech: true, mode: 1 })
  // Going from screen to screen is no entry: the step stands.
  reopenMenusSound()
  expect(engineMix()).toEqual({ master: 90, sfx: 80, speech: true, mode: 1 })

  Object.assign(armySound, { mode: 2, master: 5, sfx: 3, voices: 0 })
  startBattleSound(null)
  endBattleSound(null)
  reopenMenusSound()
  // exe: 0x426E49..0x426E53, 0x426E98..0x426EA0 — MODE and VOICES copied.
  expect(engineMix()).toEqual({ master: 40, sfx: 24, speech: false, mode: 2 })
})

test('#805 R2 what the pause menu set comes back at eight tenths of its whole steps', { tag: '@nodata' }, () => {
  const pause = pauseOnEngine(1)
  pressOnEngine(pause, 'down')
  for (let press = 0; press < 3; press++) pressOnEngine(pause, 'left')
  expect(engineMix().master).toBe(85)
  endBattleSound(null)
  reopenMenusSound()
  // exe: 0x430A60..0x430AA7 — 85 is stored as 8; 0x426E82 — and played as 64.
  expect(armySound.master).toBe(8)
  expect(engineMix().master).toBe(64)
})

test('#805 a new team made after a battle starts lower each time, and a loaded one does not', { tag: '@nodata' }, () => {
  const battle = (): void => {
    startBattleSound(null)
    endBattleSound(null)
    reopenMenusSound()
  }
  battle()
  // exe: 0x42BC26 → 0x4822C6..0x482301 — a new team reads the menus' lowered
  // levels back: 10 becomes 8, and after its own battle 8 becomes 6.
  takeEngineSound()
  expect(armySound).toEqual({ ...NEW_TEAM, master: 8, sfx: 8 })
  // exe: 0x482260 writes the record and nothing of the engine, so another new
  // team with no battle between is no lower.
  takeEngineSound()
  expect(armySound).toEqual({ ...NEW_TEAM, master: 8, sfx: 8 })
  battle()
  takeEngineSound()
  expect(armySound).toEqual({ ...NEW_TEAM, master: 6, sfx: 6 })
  battle()
  expect(engineMix()).toEqual({ master: 48, sfx: 48, speech: true, mode: 1 })

  // exe: 0x42C48D writes the record and nothing of the engine, so a loaded
  // army is heard from its battle, at ten times its own bytes (0x4307B0).
  loadArmySound(NEW_TEAM)
  expect(engineMix()).toEqual({ master: 48, sfx: 48, speech: true, mode: 1 })
  startBattleSound(null)
  expect(engineMix()).toEqual({ master: 100, sfx: 100, speech: true, mode: 1 })
})

test('#805 a joiner\'s menus play the network battle\'s levels at eight tenths, with no speech', { tag: '@nodata' }, () => {
  startBattleSound(NEW_TEAM)
  const pause = pauseOnEngine(2)
  pressOnEngine(pause, 'down')
  for (let press = 0; press < 4; press++) pressOnEngine(pause, 'left')
  endBattleSound(1)
  reopenMenusSound()
  // exe: 0x426E43..0x426EA3 runs on the record the battle's end wrote, MASTER
  // 8 of the 80 and VOICES 0; the joiner's own army comes back after it
  // (0x4271D6..0x427203).
  expect(engineMix()).toEqual({ master: 64, sfx: 80, speech: false, mode: 1 })
  expect(armySound).toEqual(NEW_TEAM)
})

test('#805 the film show in place of a mission ends in the menus\' entry too', { tag: '@nodata' }, () => {
  startBattleSound(null)
  endBattleSound(null)
  reopenMenusSound()
  step(VolumeRow.Sfx, -1)
  expect(engineMix()).toEqual({ master: 80, sfx: 90, speech: true, mode: 1 })
  // exe: 0x47E894..0x47E89B — the show, then the front end in mode 1, which
  // applies the bytes times eight like any entry but the cold one.
  endShowSound()
  reopenMenusSound()
  expect(engineMix()).toEqual({ master: 80, sfx: 72, speech: true, mode: 1 })
  expect(armySound).toEqual({ ...NEW_TEAM, sfx: 9 })
})

test('a row of VOLUME CONTROL leaves the others as the engine has them', { tag: '@nodata' }, () => {
  // An army loaded over the engine's 100, 100, on, STEREO: each setting is
  // heard from its own row's step (0x42C48D writes the record alone).
  Object.assign(armySound, { mode: 0, master: 4, sfx: 6, voices: 0 })
  step(VolumeRow.Voices, -1)
  expect(engineMix()).toEqual({ master: 100, sfx: 100, speech: false, mode: 1 })
  // exe: 0x42B551..0x42B597 — VOICES stepped to ON plays its preview at full
  // SFX and then puts the army's SFX back, whatever the engine had.
  step(VolumeRow.Voices, 1)
  expect(engineMix()).toEqual({ master: 100, sfx: 60, speech: true, mode: 1 })
  step(VolumeRow.Master, 1)
  expect(engineMix()).toEqual({ master: 50, sfx: 60, speech: true, mode: 1 })
})
