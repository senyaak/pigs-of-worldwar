// What the battle VIEW remembers: the battle it has up, the tutorial's
// counters, the training ground's step, the pause, and what the battle will
// hand back when it is put away.

import type { EndCode } from '../../../../lib/game/endOfGame'
import type { Game } from '../../../../lib/game/game'
import type { PauseState } from '../../../../lib/game/pauseMenu'
import type { TerrainQuery } from '../../../../lib/game/terrain'
import type { Cue } from '../../../../lib/game/tutorial'
import type { BattleSound } from '../../audio/battleSound'
import type { BattleScene } from '../../three/battle'
import type { BattleLink } from '../network/battleLink'
import type { BattleExit } from '../battle'
import type { LastScreen } from './lastScreen'
import { DEFAULT_MAP } from './open'

export interface UiState {
  game: Game | null
  scene: BattleScene | null
  /** A NETWORK battle's link to the other machines (ui/network/battleLink.ts),
   * null in a battle of one machine. */
  link: BattleLink | null
  /** The battle's sound, hung off the same bus the scene listens to. */
  sound: BattleSound | null
  query: TerrainQuery | null
  map: string
  /** How many opens have BEGUN since the app started (`open.ts`, `start`),
   * whether they went on to finish or not — `pow.opens()`. */
  opens: number
  /** What the opening card says on this map — null on a map the game names
   * nothing for (ui/titleCard.ts). */
  title: string | null
  /** `gtext`, the battle's own strings: the mission titles, and 210..237,
   * which are the 28 lines the tutorial speaks. */
  battleText: string[]
  /** Which cues have already been spoken this battle — each fires once. */
  cued: Set<Cue>
  /**
   * The script's own counter, `[gameMode+0x32C]` — zeroed by every crate line,
   * armed when the skill menu opens, spent by what comes out of it
   * (lib/game/tutorial.ts).
   */
  step: number
  /**
   * `[gameMode+0x330]`, the MINE line's own flag — and it is the other way up
   * from what it looks: the game object is built with it SET, so the sergeant
   * has nothing to say about mines until a crate sends the pig into a minefield
   * and CLEARS it (lib/game/tutorial.ts). Once per minefield.
   */
  mineLineArmed: boolean
  /**
   * Which of the training ground's steps the battle has been jumped to, and one
   * waiting to be applied once the level's opening drop is out of the way
   * (lib/game/training.ts).
   *
   * A jump BACK is the level starting over — the chain runs one way — and a
   * battle that has just started is still under its canopies, where the pig
   * cannot be stood anywhere. So the step is WANTED first and paid in the paint
   * loop, which is the one place that knows the drop has finished, and the want
   * is what a second call counts from: a step on, asked for twice while the
   * canopies are still up, is two steps and not one.
   */
  trainingStep: number
  stepWanted: number | null
  /** …and whether the battle a want is meant for is still LOADING. Without it
   * the paint loop pays the want into the battle being replaced — which, being
   * a step or two further on already, has nothing left to collect and hands the
   * pig whatever it was carrying instead. */
  reloading: boolean
  /** The dashboard's own animation frame, and when it last painted (`paint.ts`). */
  frame: number
  painted: number
  /**
   * THE PAUSE, and it is one flag with three consequences.
   *
   * It is ESCAPE's, and nothing else's: an alt-tab stops nothing of the
   * battle, in the exe or here (`docs/facts/pause.md`, audio/focus.ts). The
   * frame clamp in `three/scene.ts` stops a long step resolving a whole shot
   * at once; it was never a pause and says so.
   *
   * The three consequences, each in the domain that owns it:
   *
   * - the WORLD stops — `running` is what `three/battle.ts` gates its whole
   *   frame on, so `engine.update` is never reached and the fixed-step
   *   accumulator never sees the time (lib/game/engine.ts);
   * - the SOUND stops, by suspending the one shared context, which keeps a
   *   half-spoken line exactly where it was (audio/mixer.ts);
   * - the DASHBOARD keeps drawing but stops moving (ui/hud.ts).
   *
   * EVERY battle of one machine pauses, MULTI-PLAYER on it included: only
   * the NETWORK game's pause button sets no mode and leaves the battle
   * running under the panel (0x45BF43..0x45BF55,
   * `frontend/network-pause.md`), and that game is not built here.
   */
  paused: boolean
  /** The menu's own state while it is up, and nothing while it is not. The
   * three settings it works are not kept here: they are the engine's, and
   * live on the sound manager (audio/mixer.ts, `engineMix`) — which is why a
   * volume set in a mission is not on VOLUME CONTROL's knobs afterwards, the
   * knobs being the team's (ui/volumeControl.ts). */
  pause: PauseState | null
  /** The engine's verdict, once it has given one. The LEAVE button before
   * that is an ABORT — the player walking out, not an outcome. */
  verdict: Extract<BattleExit, 'won' | 'lost'> | null
  /** The code the battle ENDED ITSELF with — the game-over test's answer at a
   * handover — or null: the pause menu's ABORT leaves a verdict and no code, and
   * the pages after a skirmish tell the two apart (lib/game/battleResults.ts). */
  ended: EndCode | null
  /** Side 0's dead, as roster slots in the order they went down — collected
   * off the bus's own `killed` and handed out with the verdict, because the
   * campaign's fall marks are exactly this list (lib/game/roster.ts). */
  fallen: number[]
  /** WHICH promotion points were picked up off the ground this battle, by
   * the map object's own id - what the debrief pays as its SPECIAL BONUS,
   * medal by medal (lib/game/scenery.ts, lib/game/save.ts `Medals`). */
  points: number[]
  /** The screen as the battle left it, and the skins its sides wore — what
   * the load screen after it lies over and picks among (ui/battle/lastScreen.ts). */
  lastScreen: LastScreen | null
}

export const createUiState = (): UiState => ({
  game: null,
  scene: null,
  link: null,
  sound: null,
  query: null,
  map: DEFAULT_MAP,
  opens: 0,
  title: null,
  battleText: [],
  cued: new Set<Cue>(),
  step: 0,
  mineLineArmed: false,
  trainingStep: 0,
  stepWanted: null,
  reloading: false,
  frame: 0,
  painted: 0,
  paused: false,
  pause: null,
  verdict: null,
  ended: null,
  fallen: [],
  points: [],
  lastScreen: null
})
