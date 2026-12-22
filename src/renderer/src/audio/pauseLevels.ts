// THE PAUSE MENU ON THE ENGINE'S OWN LEVELS. Its MASTER, SFX and SPEECH rows
// show the sound engine's fields and write them there and nowhere else
// (`[mgr+0x14]`, `[mgr+0x1A]`, `[mgr+0x18]`; `frontend/escape-and-pause.md`),
// so what the menu shows and what is heard are one value. What a press means
// is lib/game/pauseMenu.ts.

import type { Game } from '../../../lib/game/game'
import { newPause, pausePress } from '../../../lib/game/pauseMenu'
import type { PauseOutcome, PauseState, PauseVerb } from '../../../lib/game/pauseMenu'
import { engineMix, setMasterVolume, setSfxVolume, setSpeechOn } from './mixer'

/** A pause as it opens: on the engine's levels, which VOLUME CONTROL on the
 * frontend writes too. */
export const pauseOnEngine = (players: Game['playerCount']): PauseState => newPause(players, engineMix())

/** One press against the menu, its settings handed to the engine at once. */
export function pressOnEngine(pause: PauseState, verb: PauseVerb): PauseOutcome {
  const outcome = pausePress(pause, verb)
  setMasterVolume(pause.master)
  setSfxVolume(pause.sfx)
  setSpeechOn(pause.speech)
  return outcome
}
