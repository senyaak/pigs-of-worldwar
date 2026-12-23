// The battle VIEW's core: the elements, the dashboard, the voice and the
// controls it was built with, and its state — handed whole to each part in
// this folder. `ui/battle.ts` builds it.

import type { DetailInForce, DetailLevel } from '../../../../lib/game/detailLevel'
import type { DisplayMode } from '../../../../lib/game/launchSettings'
import type { Speech } from '../../audio/speech'
import type { VoiceRotations } from '../../../../lib/game/voiceRotations'
import type { BattleResults } from '../../../../lib/game/battleResults'
import type { FieldStates } from '../../../../lib/game/fieldConditions'
import type { Pig } from '../../../../lib/game/game'
import type { BattleInput } from '../../input/battleInput'
import type { BattleExit } from '../battle'
import type { Hud } from '../hud'
import type { UiState } from './state'

export interface UiCore {
  canvasHost: HTMLDivElement
  hudCanvas: HTMLCanvasElement
  hud: Hud
  tileEl: HTMLSpanElement
  speech: Speech
  battleEl: HTMLDivElement
  input: BattleInput
  onLeave: (
    exit: BattleExit,
    fallen: number[],
    kills: number[],
    medals: Pig['medals'],
    rotations: VoiceRotations[],
    results: BattleResults | null
  ) => void
  /** GENERATE ANOTHER on the pregame card: the battle is put away, and a new
   * level is wanted in its place (lib/game/pregameCard.ts). */
  onAnother: () => void
  /** The size a battle is drawn at: the launcher's Display Mode. */
  mode: DisplayMode
  /** The launcher's Detail Level, which the map's trees follow… */
  level: DetailLevel
  /** …and the two distances it leaves the library with, which the front end's
   * pigs share (lib/game/detailLevel.ts). */
  detail: DetailInForce
  /** FIELD CONDITIONS' rows as the front end keeps them, which the battle's
   * setup reads as each battle opens (lib/game/battleSetup.ts): HEALTH in
   * every battle, the rest in a game of more than one side. */
  fields: () => FieldStates
  state: UiState
}
