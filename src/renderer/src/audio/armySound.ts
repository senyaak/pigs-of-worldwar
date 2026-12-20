// THE ARMY'S SOUND: the team's four bytes, MODE, MASTER, SFX and VOICES
// (`army/header-fields.md`), one live copy for the app. VOLUME CONTROL works
// it, SAVE ARMY writes it and LOAD GAME puts a saved one here. The engine
// (./mixer.ts) holds levels of its own, and the two meet at four moments: a
// step of VOLUME CONTROL, a new team, a battle's start and a battle's end.

import { engineLevels, settingsOf } from '../../../lib/game/volumeControl'
import type { VolumeSettings } from '../../../lib/game/volumeControl'
import { engineMix, setMasterVolume, setSfxVolume, setSoundMode, setSpeechOn } from './mixer'

export const armySound: VolumeSettings = settingsOf(engineMix())

/** The engine takes the army's sound: every step of VOLUME CONTROL
 * (0x42B43E, 0x42B4D4) and a battle's start (0x4307B0 at 0x47E2B2). */
export function applyArmySound(): void {
  const levels = engineLevels(armySound)
  setMasterVolume(levels.master)
  setSfxVolume(levels.sfx)
  setSpeechOn(levels.speech)
  setSoundMode(levels.mode)
}

/** The army takes the engine's sound, in whole steps of ten: a new team
 * (0x4822C6..0x48231B) and a battle's end, the pause menu's changes with it
 * (0x430A40 at 0x47E5A3). */
export function takeEngineSound(): void {
  Object.assign(armySound, settingsOf(engineMix()))
}

/** A saved army is loaded: its sound shows on VOLUME CONTROL, and the engine
 * plays on as it was until the next battle starts (0x42C425 writes the team's
 * record and nothing of the engine). */
export function loadArmySound(saved: VolumeSettings): void {
  Object.assign(armySound, saved)
}
