// The battle view (phase 002): New Game lands here, on the map's OWN
// squads — a turn HUD and an End Turn button over them. Assets come through
// the same IPCs the debug viewers use; the rules live in lib/game.
//
// Its parts live in `battle/`, sharing one core (`battle/core.ts`).

import type { DetailInForce } from '../../../lib/game/detailLevel'
import type { LaunchSettings } from '../../../lib/game/launchSettings'
import type { FieldStates } from '../../../lib/game/fieldConditions'
import type { SetUpSide } from '../../../lib/game/multiPlayerSetup'
import type { ScoreGame } from '../../../lib/game/deathMatch'
import type { GeneratedLevel } from '../../../lib/game/generated/launch'
import type { Random } from '../../../lib/game/random'
import { createSpeech } from '../audio/speech'
import { createBattleInput } from '../input/battleInput'
import { battleKeys } from '../input/bindings'
import { controller } from '../input/controller'
import { exposeConsole } from './battle/console'
import type { UiCore } from './battle/core'
import { DEFAULT_MAP, freeSound, leave, putAway, start } from './battle/open'
import { tapedBattle, tapedSkills } from '../input/commandTape'
import type { CommandTape } from '../input/commandTape'
import { Command } from '../../../lib/game/network/frameRecord'
import type { Battle } from '../../../lib/game/battle'
import { listenBattleLine } from './network/battleTyping'
import type { BattleChannel } from './network/session'
import type { CampaignSquad, Opened } from './battle/open'
import { isBattleUp, pauseVerb, setPaused } from './battle/pause'
import { createUiState } from './battle/state'
import type { LastScreen } from './battle/lastScreen'
import { byId } from './dom'
import { createHud } from './hud'

/** How a battle came to be over: the engine's verdict, or the LEAVE button
 * before it gave one — which is the player walking out on the mission. */
export type BattleExit = 'won' | 'lost' | 'aborted'

export interface BattleView {
  /**
   * Open a battle. With no name it reopens whatever map the view is on,
   * which is the training ground until something asks for another — the
   * MULTI-PLAYER screen asks for a two-sided one (ui/multiPlayer.ts).
   *
   * `wearing` is which NATION each side fields, campaign side first: the
   * player's own choice and then whoever the save says this mission is against
   * (lib/game/nations.ts). Left out, each side wears its slot — which is what a
   * battle opened from the console gets, and what every spec that does not care
   * about uniforms sees.
   *
   * `own` is the campaign's squad off the SAVE — the team's name and the pigs
   * that take the field, each under its own name and rank-class
   * (lib/game/muster.ts), and its lap byte, which the computer reads
   * (`CampaignSquad`), and the enemy its launch rolled. Left out, side 0 is dressed from `fetext` like
   * everybody else.
   *
   * `drop` is whether the level opens with its squads coming down under
   * canopies, as every level does; false stands them on their markers at once,
   * which is what `pow.open` asks for.
   *
   * `players` is how many the game is for (lib/game/game.ts, `playerCount`):
   * the MULTI-PLAYER screen's count for a skirmish. Left out, it is the
   * campaign's one.
   *
   * `roll` is what a skirmish's markers are drawn from, and the computer's pigs
   * where no launch rolled them (lib/game/nameRoll.ts): a campaign's come with
   * `own`, so that RETRY meets the same ones. Left out, every opening rolls
   * afresh.
   *
   * `trees` is what the map's trees are picked by at High Detail
   * (lib/game/treeSwap.ts). Left out, every load picks its own, RETRY's too.
   *
   * `setUp` is a MULTI-PLAYER game's sides as their PLAYER screens left them
   * (lib/game/multiPlayerSetup.ts): who they are, and which the machine plays.
   * Left out, the machine plays every side but the first.
   *
   * `scoreGame` is a DEATH MATCH's score game and its target, or null for any
   * other battle (lib/game/deathMatch.ts, `scoreGameFor`).
   *
   * `generated` is the level GENERATE made, whose map `name` is its set's
   * (lib/game/generated/launch.ts); null for a level with files.
   *
   * `stage` is called once at the end of each of the load's 17 stages — what
   * steps the loading page's bar (ui/briefing.ts).
   */
  open(
    name: string | undefined,
    drop: boolean,
    wearing?: readonly number[],
    own?: CampaignSquad,
    players?: number,
    roll?: Random,
    trees?: Random,
    setUp?: readonly SetUpSide[],
    scoreGame?: ScoreGame | null,
    generated?: GeneratedLevel | null,
    channel?: BattleChannel | null,
    stage?: () => void
  ): Promise<Opened>
  close(): void
  /** The last battle's music stopped, if it still plays: the battle's sound
   * manager is freed (0x47E6DA). */
  freeSound(): void
  /** Whether the dashboard has finished arriving over the battle — what the
   * person is still waiting on once the view is up. */
  arrived(): boolean
  /** The last battle's last frame and its sides' skins, once it has been put
   * away (ui/battle/lastScreen.ts). */
  lastScreen(): LastScreen | null
}

/**
 * `launch` is what the launcher was started on: the size the battle is drawn at
 * and its Detail Level; `detail` the distances that level leaves in force.
 *
 * `fallen` on the way out is the roster SLOTS of side 0's dead, in the order
 * they went down — what `fall` marks the save's squad with (lib/game/roster.ts).
 * Empty on an abort, on a skirmish, and on a mission nobody died in.
 * `kills` is side 0's kill tally by roster slot — what `credit` adds to the
 * lifetime scores when a win is taken. `rotations` is where each of side 0's
 * pigs stands in its voice lines, by roster slot — what `voiced` puts on the
 * roster (lib/game/roster.ts).
 */
export function initBattle(
  { mode, detail: level }: LaunchSettings,
  detail: DetailInForce,
  onLeave: UiCore['onLeave'],
  onAnother: UiCore['onAnother'],
  fields: () => FieldStates
): BattleView {
  const canvasHost = byId<HTMLDivElement>('battle-canvas')
  const hudCanvas = byId<HTMLCanvasElement>('battle-hud')
  const hud = createHud(hudCanvas, mode)
  // Nothing to do with the dashboard: this is the debug readout for
  // reporting a tile that looks wrong in play.
  const tileEl = byId<HTMLSpanElement>('battle-tile')
  // The instructor. One voice for the whole app: a battle restarting on
  // another map does not want a second sergeant talking over the first.
  const speech = createSpeech()
  const state = createUiState()

  // Tank controls, original style — but the battle view never touches keys:
  // it listens to the controller, which the keyboard AND the e2e suite drive
  // through the same three methods (input/controller.ts).
  const battleEl = byId<HTMLDivElement>('battle')

  /**
   * The controls, read once a frame in the SCENE's own loop
   * (`input/battleInput.ts`). This file used to interpret them itself, on a
   * change notification, and both halves of that were wrong: a control set can
   * change while nothing on the keyboard moves, and the dashboard's loop is not
   * the one the game steps in.
   */
  /** The tape a network battle's own turn puts the controls' calls on
   * (ui/network/battleLink.ts), or null. */
  const tape = (): CommandTape | null => (state.link === null ? null : state.link.tape())
  /** The battle as the controls drive it: on a tape, on a network battle's own
   * turn, kept for the battle and the tape it was made for. */
  let taped: { battle: Battle; tape: CommandTape; seen: Battle } | null = null
  const drivenBattle = (): Battle | null => {
    const battle = state.scene === null ? null : state.scene.battle
    const on = tape()
    if (battle === null || on === null) return battle
    if (taped === null || taped.battle !== battle || taped.tape !== on) {
      taped = { battle, tape: on, seen: tapedBattle(battle, on) }
    }
    return taped.seen
  }
  const input = createBattleInput({
    // The ENGINE, not the scene: input drives the game and knows nothing about
    // what is drawing it (lib/game/battle.ts).
    battle: drivenBattle,
    game: () => state.game,
    // …and what a control ANNOUNCES goes on the battle's own bus, so the noise
    // of the inventory opening belongs to the audio bank like every other
    // (lib/game/events.ts).
    emit: (event) => {
      const on = tape()
      if (on !== null) on.put({ c: Command.Announce, event })
      state.scene?.battle.announce(event)
    },
    skills: tapedSkills(hud.skills, tape),
    hold: (skill) => {
      const on = tape()
      if (on !== null) on.put({ c: Command.Hold, skill })
      if (state.game !== null) state.game.currentPig.holding = skill
    },
    up: () => isBattleUp(core),
    drives: () => state.link === null || state.link.drives(),
    chatKey: () => {
      if (state.link !== null) state.link.chatKey()
    },
    paused: () => state.paused,
    pauseVerb: (verb) => pauseVerb(core, verb),
    // PAUSE, read in the battle's own poll like every other verb — and the
    // poll rides the scene's INPUT pass, which is ahead of the frame the
    // pause freezes, so the key that starts a pause is also the key that can
    // end one (three/scene.ts).
    togglePause: () => setPaused(core, !state.paused)
  })
  controller.bindKeyboard(() => isBattleUp(core), battleKeys)
  listenBattleLine(() => (isBattleUp(core) ? state.link : null))

  const core: UiCore = {
    canvasHost,
    hudCanvas,
    hud,
    tileEl,
    speech,
    battleEl,
    input,
    onLeave,
    onAnother,
    mode,
    level,
    detail,
    fields,
    state
  }

  // The button is just another way to fire the action.
  byId<HTMLButtonElement>('battle-end-turn').addEventListener('click', () => {
    // The whole gesture in one click, because that is what a button labelled END
    // TURN means: take SKIP TURN in hand, then use it. It is not the menu applying
    // a skill on being chosen — the menu still only hands it over — it is the
    // remake's own shortcut for both halves (lib/game/controls.ts).
    controller.tap('endTurn')
    controller.tap('fire')
  })

  byId<HTMLButtonElement>('battle-leave').addEventListener('click', () => leave(core))

  // The console IS the map selector — no UI for it, by request. `pow.swapMap()`
  // with no argument lists what ships; with a name it restarts the battle
  // there. The scene rebuild re-merges `pow.debug`, so the spread keeps this.
  exposeConsole(core)

  return {
    // No name means ONE PLAYER, and ONE PLAYER is the training ground — not
    // "wherever the battle was last". It used to fall back to the current map,
    // which was harmless while only `pow.swapMap` could change it; the
    // MULTI-PLAYER screen made a MENU action change it, and then ONE PLAYER
    // opened CAMP's squad on LIBERATE's terrain. It cost a spec three phases
    // away — the pig walked into water it should never have been near.
    open: (name, drop, wearing, own, players, roll, trees, setUp, scoreGame, generated, channel, stage) =>
      start(core, name ?? DEFAULT_MAP, drop, wearing, own, players, roll, trees, setUp, scoreGame, generated, channel, stage),
    arrived: () => hud.arrived(),
    lastScreen: () => state.lastScreen,
    close: () => putAway(core),
    freeSound: () => freeSound(core)
  }
}
