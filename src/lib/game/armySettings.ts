// WHAT AN ARMY KEEPS BESIDE ITS CAMPAIGN: the sound it plays at and the keys
// it is played with. The exe holds both in the team's own record and writes
// them with it: SFX, MASTER, VOICES and MODE at `+8..+0xC`
// (`army/header-fields.md`), the sixteen key words at `+0x0E` and the sixteen
// pad words at `+0x2E` (`frontend/control-bindings.md`).
//
// Pure: the live sound is `renderer/src/audio/armySound.ts`, the live bindings
// `renderer/src/input/bindings.ts`.

import { WORDS, defaultBindings } from './controlBindings'
import type { Bindings } from './controlBindings'
import { MODES, SLIDER_MAX, VOICES_MAX } from './volumeControl'
import type { VolumeSettings } from './volumeControl'

export interface ArmySettings {
  sound: VolumeSettings
  keys: Bindings['keys']
  pad: Bindings['pad']
}

/** The settings as they stand, copied: what SAVE ARMY writes. The bindings are
 * the ones in force, taken into the team as it is saved (0x42C39F..0x42C3C8). */
export const armySettings = (sound: VolumeSettings, bindings: Bindings): ArmySettings => ({
  sound: { mode: sound.mode, master: sound.master, sfx: sound.sfx, voices: sound.voices },
  keys: [...bindings.keys],
  pad: [...bindings.pad]
})

/** A new team's own, where no engine hands it levels: MASTER and SFX 10, MODE
 * and VOICES 1 (0x482322..0x48232E), and the default bindings. */
export const newArmySettings = (): ArmySettings =>
  armySettings({ mode: 1, master: SLIDER_MAX, sfx: SLIDER_MAX, voices: 1 }, defaultBindings())

const isUpTo = (value: unknown, most: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= most

/** A binding word is sixteen bits (0x5208D8, 0x5208F8: sixteen `word`s each). */
const WORD_MAX = 0xffff

const isWords = (value: unknown): boolean =>
  Array.isArray(value) && value.length === WORDS && value.every((word) => isUpTo(word, WORD_MAX))

/** Whether what a file holds is settings the sound and the keys can take. */
export function isArmySettings(value: unknown): value is ArmySettings {
  if (typeof value !== 'object' || value === null) return false
  const { sound, keys, pad } = value as Partial<ArmySettings>
  if (typeof sound !== 'object' || sound === null) return false
  return (
    isUpTo(sound.mode, MODES - 1) &&
    isUpTo(sound.master, SLIDER_MAX) &&
    isUpTo(sound.sfx, SLIDER_MAX) &&
    isUpTo(sound.voices, VOICES_MAX) &&
    isWords(keys) &&
    isWords(pad)
  )
}
