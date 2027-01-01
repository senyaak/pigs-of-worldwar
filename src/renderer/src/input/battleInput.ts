// The battle's controls, READ ONCE A FRAME.
//
// Play asked for this in so many words — "onchange вообще плохой способ в играх;
// можно ведь подцепить контроль к каждому кадру" — and it is a bug rather than a
// preference. A control SET can change while nothing on the keyboard moves: the
// inventory opening is the plain case, and a listener on the held set is never
// told, so the pig walks on under a menu. Every verb that could change the set
// used to call the push by hand, which was one patch per verb over the shape of
// the thing.
//
// Three things this needs, and the first attempt died on all three at once
// (five specs), so they are named here rather than rediscovered:
//
//  - **a press LATCH.** A press and its release can both land between two
//    frames, and `isDown` is false at either end — `controller.tookPress`.
//  - **a GATE on the beat at the top of a turn.** A poll runs whether the player
//    touched anything or not, so `starting` would resolve on the first frame of
//    every turn and the beat would never be seen — `wakes` in
//    `lib/game/controls.ts`.
//  - **ONE loop.** This runs in the SCENE's frame, ahead of the game's step
//    (`three/scene.ts`, `onInput`), so a press is read and acted on in the same
//    frame. The dashboard's own loop only draws.
//
// What a key MEANS is not decided here: `lib/game/controls.ts` is that table and
// it is pure. This file is the plumbing — collect what is held, ask, act.

import { DEBUG_ACTIONS, DRIVING_ACTIONS, HELD_ACTIONS, MENU_ACTIONS } from './actions'
import type { Action } from './actions'
import { WORD_ACTIONS, bindings } from './bindings'
import { controller } from './controller'
import { readPadWord } from './padWord'
import { BattlePad, endsWait, holdsWaits } from '../../../lib/game/battlePad'
import type { InputWord } from '../../../lib/game/controlBindings'
import { EMPTY_WORD } from '../../../lib/game/pregameCard'
import type { PregameWord } from '../../../lib/game/pregameCard'
import { WaitingWord } from '../../../lib/game/waitingWord'
import { NO_PAIRS, cursorSteps, machineTurnVerb, modeOf, readControls, verbOf, wakes } from '../../../lib/game/controls'
import type { ControlMode, Held } from '../../../lib/game/controls'
import { ActionPress } from '../../../lib/game/battle/actionKey'
import { SKILL } from '../../../lib/game/skills'
import { STILL_STICK, stickIsDpad } from '../../../lib/game/stick'
import type { StickBytes } from '../../../lib/game/stick'
import type { PauseVerb } from '../../../lib/game/pauseMenu'
import { choosableIn } from '../../../lib/game/indoors'
import type { Battle } from '../../../lib/game/battle'
import type { Emit } from '../../../lib/game/events'
import type { Game } from '../../../lib/game/game'
import type { SkillMenu } from '../ui/skillMenu'

export interface BattleInputHost {
  /** The BATTLE, or null between them — it is rebuilt on every map swap, so
   * this is asked for rather than held. Input drives the ENGINE and holds no
   * reference to whatever is drawing it (lib/game/battle.ts). */
  battle(): Battle | null
  game(): Game | null
  /** Where a control announces itself: opening the inventory makes a noise, and
   * which noise is the audio bank's business (lib/game/events.ts). */
  emit: Emit
  /** The skill menu, which is one of the control sets. */
  skills: SkillMenu
  /** Take a skill in hand (`Pig.holding`) for the acting pig. */
  hold(skill: number | null): void
  /** Whether the battle is the view on screen. */
  up(): boolean
  /** Whether this machine's controls drive the battle now: always in a battle
   * of one machine; in a network battle on its own turns alone
   * (ui/network/battleLink.ts). */
  drives(): boolean
  /** The chat key, pressed while they do not (lib/game/network/battleLine.ts).
   * On this machine's own turn it does nothing. */
  chatKey(): void
  /** Whether the game is frozen. While it is, nothing here drives the pig. */
  paused(): boolean
  /** Freeze the game, or let it go again (ui/battle.ts). */
  togglePause(): void
  /** One press against the pause menu, while it is up (ui/battle.ts). */
  pauseVerb(verb: PauseVerb): void
}

export interface BattleInput {
  /** Read the controls and act on them. Once a frame, before the game steps. */
  poll(): void
}

/**
 * The battle's own keys, while the PAUSE MENU has them: the walking pair for
 * the cursor, the turning pair for a slider, FIRE // SELECT to choose (bit
 * 0x20, 0x493796).
 */
const PAUSED_KEYS: readonly [Action, PauseVerb][] = [
  ['walkForward', 'up'],
  ['walkBack', 'down'],
  ['turnLeft', 'left'],
  ['turnRight', 'right'],
  ['fire', 'select']
]

/**
 * The bits of the input word as actions: a pad's button gives the bit its key
 * does (0x45DA47..0x45DB55), and so does the stick while it is the d-pad
 * (0x45DA0B..0x45DA43).
 */
const actionsIn = (word: InputWord): ReadonlySet<Action> =>
  new Set(WORD_ACTIONS.filter((_, bit) => (word & (1 << bit)) !== 0))

/** The bits whose action is one of these. */
const wordOf = (actions: ReadonlySet<Action>): InputWord =>
  WORD_ACTIONS.reduce((word, action, bit) => (actions.has(action) ? word | (1 << bit) : word), 0)

/** The bits the KEYS hold, off the controller. */
const keyWord = (): InputWord =>
  WORD_ACTIONS.reduce((word, action, bit) => (controller.isDown(action) ? word | (1 << bit) : word), 0)

export function createBattleInput(host: BattleInputHost): BattleInput {
  /**
   * One-shot presses waiting for the next poll, IN ORDER.
   *
   * A queue and not a set of "what went down", because the order is
   * load-bearing: two presses land in one frame easily, and a set cannot say
   * which came first.
   */
  const pending: Action[] = []
  controller.onAction((action) => {
    // The remake's own keys are not input to the RULES and must not be queued as
    // one: `wakes` counts a queued verb, and a tool's key would end the beat at
    // the top of a turn (input/actions.ts, `DEBUG_ACTIONS`).
    if (!host.up()) return
    if (DEBUG_ACTIONS.includes(action) || MENU_ACTIONS.includes(action)) return
    // The pad holds the same bit already: a key under it presses nothing.
    if (padHeld.has(action)) return
    pending.push(action)
  })

  /** Held actions that went down since the last poll. Read once, at the top of
   * the poll, because asking CONSUMES them. */
  let pressed = new Set<Action>()
  /**
   * What the PAD holds this pass, its buttons and the stick as the d-pad, and
   * what it pressed (lib/game/battlePad.ts says which of the held is a press).
   * Kept apart from the controller's own held set, so that a button let go
   * never lets go of a key, nor a key of a button.
   */
  const battlePad = new BattlePad()
  let padWord: InputWord = 0
  let padHeld: ReadonlySet<Action> = new Set()
  let padPressed: ReadonlySet<Action> = new Set()
  /** The stick's bytes this pass, which the battle set walks and turns by
   * (lib/game/stickDrive.ts). */
  let stickNow: StickBytes = STILL_STICK
  const down = (action: Action): boolean =>
    controller.isDown(action) || pressed.has(action) || padHeld.has(action)

  /** The held actions a key pressed since the last pass. Asking consumes them,
   * so every one is asked; `under` is what the pad held on that pass, and a key
   * pressed under its own button is no press. */
  const keyPresses = (under: ReadonlySet<Action>): Action[] =>
    HELD_ACTIONS.filter((action) => controller.tookPress(action)).filter((action) => !under.has(action))

  /**
   * The set that was live last time we looked. A CHANGE drops every driving key,
   * so the new set starts from nothing held and the player presses again — which
   * is what the sights already did and what opening the inventory did not.
   *
   * The verbs are left alone deliberately: `aimMode` and `fire` are what DEFINE
   * two of the sets, and releasing them would flap straight back out again.
   */
  let wasMode: ControlMode | null = null
  /**
   * The battle whose machine turn the player's controls were last stilled
   * for, or null once a frame of a player's turn has been read. The machine's
   * turn stills them ONCE, on its first frame, and then writes nothing: from
   * there the controls are the hands' (lib/game/actuator.ts).
   */
  let stilledFor: Battle | null = null
  /** The battle whose PREGAME CARD has had a pass. */
  let cardOf: Battle | null = null
  /** What the players who wait at this machine hold while it stands. */
  const waitingWord = new WaitingWord()

  const blank = {
    ending: false,
    pregame: false,
    dropping: false,
    missing: false,
    watching: false,
    starting: false,
    selecting: false,
    locked: false,
    charging: false,
    steering: false,
    armed: false,
    looking: false,
    sights: false,
    downBarrel: false,
    menuShut: false,
    computerTurn: false
  }

  /** The axes, by whichever test the caller wants: everything that is DOWN, or
   * only what went down this frame. */
  const heldBy = (test: (action: Action) => boolean): Held => ({
    walk: (test('walkForward') ? 1 : 0) - (test('walkBack') ? 1 : 0),
    turn: (test('turnRight') ? 1 : 0) - (test('turnLeft') ? 1 : 0),
    // …and whether any of the four is down, which the axes lose when a pair
    // cancels: the guided missile reads the stick only while none is
    // (lib/game/guided.ts).
    walkKeys: test('walkForward') || test('walkBack') || test('turnLeft') || test('turnRight'),
    // …and which pair that was.
    pairs: {
      walk: test('walkForward') && test('walkBack'),
      turn: test('turnLeft') && test('turnRight')
    },
    stick: stickNow,
    aim: (test('aimUp') ? 1 : 0) - (test('aimDown') ? 1 : 0),
    // AIM // LOOK is the aim view and it is HELD — the original tests its two pad bits
    // every frame and puts the remembered camera mode back the frame they go up
    // (`weapons/fire.md`).
    sighting: test('aimMode'),
    // …and so is FIRE, because that is what the power gauge is (lib/game/gauge.ts).
    firing: test('fire'),
    // The PRESS goes separately and always comes off the latch: an edge worked
    // out from the held state rising is a different thing and a wrong one, since
    // a set that does not read the fire key reports it up while the player holds
    // it — so leaving that set read as a fresh press.
    fired: pressed.has('fire'),
    idle: test('idle') || (test('idleOwnTurn') && host.battle()?.situation().computerTurn !== true)
  })
  const readHeld = (): Held => heldBy(down)
  /** What went down THIS frame, which is what the beat at the top of a turn ends
   * on — a key left held through the handover of a turn is not a press. */
  const freshHeld = (): Held => heldBy((action) => pressed.has(action))

  /** The set the situation makes live, with nothing acted on. */
  const ask = (sighting: boolean): ControlMode => {
    // `sights` is whether the aim view is REACHABLE — the scene's to answer,
    // because it is the record in the pig's hands that decides. The key alone
    // is not enough: a set change drops the driving keys, so the aim key with nothing
    // that points used to stop the pig for no reason at all.
    const { sights, ...situation } = host.battle()?.situation() ?? blank
    return modeOf({
      ...situation,
      inventory: host.skills.open(),
      sighting: sighting && sights
    })
  }

  /**
   * Which set is live — and if it is the beat at the top of a turn, resolve it
   * away when there is something to resolve it WITH.
   *
   * `starting` cannot simply consume the input: a held key never produces a
   * one-shot verb, so a set that swallowed the axes would have nothing to end
   * it. Its rule is "any input starts the turn, and the same input is then read
   * again in the set that follows".
   */
  const liveMode = (sighting: boolean, woke: boolean): ControlMode => {
    let mode = ask(sighting)
    if (mode === 'starting' && woke) {
      host.battle()?.beginTurn()
      mode = ask(sighting)
    }
    // The ending takes any key too — and unlike the beat above it does NOT
    // re-ask: there is no set behind it to read the press in, and the engine is
    // the one that decides whether it was early enough to ignore
    // (lib/game/endOfGame.ts).
    if (mode === 'ending' && woke) host.battle()?.leaveMission()
    // …and so does a side's MISSED turn, for the same reason: the turn after
    // it is the next side's, behind its own GET READY.
    if (mode === 'missing' && woke) host.battle()?.cutMissedTurn()
    if (mode !== wasMode) {
      // Two changes CARRY the keys instead of dropping them, and each cost a
      // failing spec on the way in:
      //
      //  - the FIRST look of a battle. There is no set to have come from, so the
      //    key that opened the battle's first frame is not a leftover — dropping
      //    it left a pig that never walked at all.
      //  - leaving the BEAT at the top of a turn, because that is the beat's own
      //    rule: any input ends it and the SAME input is then read in the set
      //    that follows. Dropping it would eat the very key that woke the turn,
      //    and `starting` drives nothing, so there is nothing stale to drop.
      const carries = wasMode === null || wasMode === 'starting'
      /**
       * …and leaving the DROP keeps what is HELD without keeping the LATCH,
       * which is a case of its own and was found the hard way.
       *
       * The drop drives nothing, so a key the player is still holding across it
       * is not stale — and releasing it is not harmless, because the drop ENDS
       * inside the game's step, which runs AFTER this poll. So the frame that
       * sees the mode change is one frame LATER than the frame the drop
       * finished, and anything pressed in between was wiped: a pig stood on the
       * landing frame with FORWARD down and never walked, which is two specs
       * (`002/walkcycle.spec.ts`, `002/ramp.spec.ts`) and would have been the
       * next thing play reported.
       *
       * The LATCH still goes, because a one-shot press that arrived while the
       * squad was in the air belongs to the drop and not to the turn.
       */
      //
      // …and so does the pregame card, which drives nothing either.
      //
      // …and leaving PIG SELECTION keeps them too: a walk key held is what can
      // take the pig, and the pass after it is NORMAL's, where the same key
      // walks it (0x492741, 0x4927B8).
      const keepsHeld = carries || wasMode === 'dropping' || wasMode === 'selecting' || wasMode === 'pregame'
      wasMode = mode
      // The LATCH goes with the keys, or a key that went down on this very
      // frame would drive the set it was not pressed in.
      for (const action of DRIVING_ACTIONS) {
        if (!keepsHeld) controller.release(action)
        if (!carries) pressed.delete(action)
      }
    }
    return mode
  }

  /**
   * **What the menu OFFERS — and inside a building it is not what the pig
   * carries.**
   *
   * Play: "в инвентаре скилы только постройки, и у бомбоубежища это только
   * пропустить ход." A shelter's own list is empty (lib/game/buildings.ts), so
   * the menu comes up with the one entry it always adds and that entry is SKIP
   * TURN — which is exactly what a pig sitting one turn out in a bomb shelter
   * should be able to reach. The one thing the exe adds of the pig's own is its
   * 57..59, after the mount's cells (lib/game/indoors.ts, `choosableIn`).
   */
  const choosable = (): { skill: number; amount: number }[] => {
    const game = host.game()
    if (!game) return []
    const battle = host.battle()
    if (!battle) return choosableIn(game.currentPig.carrying, null, 0)
    const { inside, aboard } = battle.view()
    return choosableIn(game.currentPig.carrying, inside, aboard)
  }

  /** What a press DOES, which is the mode's to say: FIRE is SELECT in the
   * inventory and the canopies' knife while somebody is coming down, and
   * ACTION is the door, the put-away or the menu's CANCEL. */
  const runVerb = (mode: ControlMode, action: Action): void => {
    const game = host.game()
    switch (verbOf(mode, action)) {
      case 'openInventory': {
        // It opens what the pig is carrying — plus what it can always do. It
        // drives in from the right, with a noise.
        // …but not for a pig off the ground, wedged or in the water, nor once a
        // planted charge's wait has run this turn (0x492A29, 0x492A36;
        // `turns/kept-turn.md` § The skill menu opens again;
        // lib/game/battle/view.ts `menuShut`).
        if (host.battle()?.situation().menuShut === true) return
        const offered = choosable()
        if (game && host.skills.toggle(offered)) {
          // What is in the FIRST cell goes with it: the training ground's script
          // reads the menu's own first entry and nothing else
          // (lib/game/tutorial.ts, `clipForMenu`).
          host.emit({ kind: 'menuOpened', first: offered[0]?.skill ?? null })
        }
        return
      }
      case 'action':
        // Which of the two it is, the engine answers inside the step: it
        // knows whether the pig stands at a door.
        host.battle()?.action(ActionPress.DoorOrPutAway)
        return
      case 'putAway':
        host.battle()?.action(ActionPress.PutAway)
        return
      case 'closeInventory':
        if (game) {
          host.skills.toggle(choosable())
          host.emit({ kind: 'menuCancelled' })
          // The pig keeps the skill it had and draws it again (0x4934F3).
          host.battle()?.drawAgain()
        }
        return
      case 'choose':
        if (game) {
          // Everything the pig reaches for and HOLDS (three/battle.ts) — SKIP
          // TURN included, which is the correction play asked for: "пропуск хода
          // должен применяться на стрелять, а не на выборе". Nothing fires here;
          // 53 and 55, which SELECT fires in the original, go off in the battle,
          // which hears `chose` (lib/game/battle/menuFire.ts).
          //
          // A cell with nothing left in it is listed and cannot be taken: the
          // menu stays up and the hands are left as they were (`[exe]`
          // `weapons/skill-in-hand.md`, the SELECT's state test 0x493333). A
          // carrier's EJECT with nobody else aboard is the one that shows.
          if (!host.skills.selectable()) return
          const skill = host.skills.chosen()
          host.hold(skill)
          host.skills.close()
          // The training ground counts this: a weapon coming out of the menu is
          // the beat the sergeant says what to do with it (lib/game/tutorial.ts).
          if (skill !== null) host.emit({ kind: 'chose', skill })
        }
        return
      case 'jump':
        host.battle()?.jump()
        return
      case 'cutChute':
        host.battle()?.cutCanopies()
        return
      case 'leaveMission':
        // Same shape as `beginTurn` below: `liveMode` has already offered the
        // press, because a queued verb is exactly what `wakes` counts.
        return
      case 'cutMissedTurn':
        // Same shape again: `liveMode` has already offered the press.
        return
      case 'cutHurtWatch':
        // …and again: offered by the poll, held keys included.
        return
      case 'beginTurn':
        // Unreachable: `liveMode` has already resolved the beat away, because a
        // queued verb is exactly what `wakes` counts. Named so the switch is
        // total.
        return
      case 'holdSkipTurn':
        // The dashboard's own button, and nothing else:
        // it takes the skill in hand rather than applying it. FIRE applies it.
        if (game) host.hold(SKILL.SKIP_TURN)
        return
      default:
        return
    }
  }

  /**
   * The skill menu's cursor, a step a press. Each press is HEARD, one at the end
   * of a row that moves nothing included: the sound is played before the arm looks
   * for a cell (0x4930BF, 0x493164, 0x4931EB, 0x49328E). Only a menu whose first
   * cell is empty has no cursor and no sound (0x493083): the menu of a pig that
   * holds nothing, or of a shelter, SKIP TURN's cell being the last
   * (`skills/menu.md` § The builder, 0x468F13). It is the menu's own cell that
   * is asked, so a kit that changed under it counts from the next build on.
   */
  const moveCursor = (): void => {
    if (!host.skills.cursorMoves()) return
    for (const { dx, dy } of cursorSteps((key) => pressed.has(key))) {
      host.skills.move(dx, dy)
      host.emit({ kind: 'menuMoved' })
    }
  }

  /**
   * FIRE as a verb, in the two sets where its press is one: SELECT in the
   * skill menu and the canopies' knife (lib/game/controls.ts, `verbOf`). The
   * press is SPENT there, or the same one would go on to fire the weapon it
   * has just chosen — the exe's press handler tests for a fresh bit, and by
   * the pass after the menu's it is not one (0x493796).
   */
  const runFire = (mode: ControlMode): boolean => {
    if (!pressed.has('fire') || (mode !== 'inventory' && mode !== 'dropping')) return false
    pressed.delete('fire')
    runVerb(mode, 'fire')
    return true
  }

  /** What the players who wait hold on this pass of the card's, paused or not
   * (lib/game/waitingWord.ts). */
  const passWaiting = (battle: Battle, struck: ReadonlySet<Action>): PregameWord => {
    const { computerTurn, othersWait } = battle.situation()
    const pass = waitingWord.pass(padWord | keyWord() | wordOf(struck), {
      battle,
      computer: computerTurn,
      othersWait,
      paused: host.paused()
    })
    const held = actionsIn(pass.held)
    const fresh = actionsIn(pass.fresh)
    return {
      left: held.has('turnLeft'),
      right: held.has('turnRight'),
      freshLeft: fresh.has('turnLeft'),
      freshRight: fresh.has('turnRight'),
      freshFire: fresh.has('fire')
    }
  }

  /**
   * One pass of the PREGAME CARD, which any player at this machine works
   * whichever side acts, the computer's included (0x490976..0x490B71).
   *
   * The two words open apart. The acting side's opens with every bit of last
   * pass's up (0x48F19C): what is held off the page before is no press in it.
   * The waiting players' opens empty (0x48F1A8), and is empty again after a pause
   * a player's own side opened (0x490470..0x490477): there it is a press.
   */
  const cardPass = (battle: Battle): void => {
    const waiting = passWaiting(battle, pressed)
    if (cardOf !== battle) pressed = new Set()
    cardOf = battle
    const acting: PregameWord = computerActs(battle)
      ? EMPTY_WORD
      : {
          left: down('turnLeft'),
          right: down('turnRight'),
          freshLeft: pressed.has('turnLeft'),
          freshRight: pressed.has('turnRight'),
          freshFire: pressed.has('fire')
        }
    battle.pregamePass({ acting, waiting })
  }

  /** Whether the computer acts. */
  const computerActs = (battle: Battle): boolean => battle.situation().computerTurn === true

  /**
   * One pass of the PAD, through the bindings in force: every side played at
   * this machine has them, whichever acts (0x485B2D..0x485B72,
   * 0x485CB9..0x485CFE). The stick gives its bytes, and — while the set at the
   * head of the pass is one the exe passes its flag 0 — the walk keys as the
   * d-pad. The flag is decided before anything is acted on, as the mode machine
   * decides it before it calls the controller (0x490498..0x490547). No pad, or
   * one that does not answer, is a stick at rest and no button.
   *
   * A press of an action that happens once joins the keys' queue; one the key
   * has put there on this very pass is the same press.
   */
  const passPad = (battle: Battle): void => {
    const game = host.game()
    const read = readPadWord(bindings.pad, stickIsDpad(ask(false), host.paused()))
    const pass = battlePad.pass(read.word, keyWord(), {
      battle: game === null ? battle : game,
      handovers: game === null ? 0 : game.handovers,
      computer: computerActs(battle)
    })
    padWord = pass.held
    padHeld = actionsIn(pass.held)
    padPressed = actionsIn(pass.fresh)
    stickNow = read.bytes
    for (const action of padPressed) {
      if (!HELD_ACTIONS.includes(action) && !pending.includes(action)) pending.push(action)
    }
  }

  /** Nothing to act on and nothing to remember: a key pressed while the
   * battle is not up, or not this machine's to drive, does not queue up for
   * when it is. */
  const forget = (): void => {
    pending.length = 0
    padWord = 0
    padHeld = new Set()
    padPressed = new Set()
    stickNow = STILL_STICK
  }

  const poll = (): void => {
    const battle = host.battle()
    if (!battle || !host.up()) {
      forget()
      return
    }
    // ANOTHER MACHINE'S TURN: its own controls drive the battle here, played
    // from its records, and nothing of this machine's is read or kept — the
    // latches of the held keys included, or a press made while the turn was
    // theirs would be a press of the next one of ours.
    //
    // …but the CHAT KEY, which is read on exactly these passes. The line it
    // opens is this machine's own: the battle and its records never hear of it.
    if (!host.drives()) {
      forget()
      if (controller.tookPress('chatLine')) host.chatKey()
      for (const action of HELD_ACTIONS) controller.tookPress(action)
      return
    }
    const under = padHeld
    passPad(battle)
    // FROZEN. The poll still runs — it rides the scene's input pass, which is
    // ahead of the frame the pause stops — but the only verb that means
    // anything is the one that ends the pause. Everything else is dropped
    // rather than banked, the same way a key pressed off-screen is: a queue
    // emptied on resume would spend a turn's worth of presses at once.
    if (host.paused()) {
      // THE MENU TAKES THE PIG'S OWN KEYS. The exe reads one pad and the same
      // buttons mean the menu's rows while the pause is up; here the walking
      // pair steps the cursor, the turning pair works a slider, and FIRE
      // chooses — exactly the way the skill menu borrows them. PAUSE steps
      // back out.
      //
      // Everything is read on the EDGE. `tookPress` consumes the latch a held
      // key sets, so holding FORWARD walks the cursor one row and no more.
      const held = pending.splice(0, pending.length)
      const struck = new Set<Action>([...keyPresses(under), ...padPressed])
      if (battle.situation().pregame) passWaiting(battle, struck)
      for (const action of held) {
        if (action === 'pause') host.pauseVerb('back')
      }
      for (const [action, verb] of PAUSED_KEYS) {
        if (struck.has(action)) host.pauseVerb(verb)
      }
      pressed = new Set()
      return
    }
    pressed = new Set([...keyPresses(under), ...padPressed])
    const queued = pending.splice(0, pending.length)
    // PAUSE never reaches the rules. It is not a thing a pig does and it has
    // no mode: whatever the control set, whatever is in hand, it freezes the
    // game (ui/battle.ts). Taken out here rather than added to `verbOf`,
    // which is the ENGINE's table of what a control MEANS.
    const verbs = queued.filter((action) => action !== 'pause')
    if (verbs.length !== queued.length) {
      host.togglePause()
      // …and the pause is spent alone. Anything queued alongside it belongs to
      // the frame the player has just stopped.
      return
    }

    // THE PREGAME CARD has the word to itself: FIRE there takes its item, and
    // neither cuts a canopy nor reaches the turn after it.
    if (battle.situation().pregame) {
      wasMode = 'pregame'
      cardPass(battle)
      return
    }

    // THE MACHINE'S TURN IS NOT THE PLAYER'S. Every verb and every axis is
    // dropped rather than banked — the same rule the pause takes — so nothing
    // here opens the enemy's menu, arms its weapon or cuts its GET READY
    // short. PAUSE was taken out above and still pauses; the battle answers
    // the machine's turn itself (lib/game/ai.ts).
    //
    // …but THE ENDING OUTRANKS IT. A mission that ends on the machine's own
    // turn never hands over, so `computerTurn` stays latched through the
    // whole END OF GAME beat — and this mute was swallowing the any-key that
    // leaves it: a player who LOST sat out the full twenty seconds with a
    // dead spacebar. The ending reads exactly one thing (leaveMission, via
    // the 'ending' control set below), so it is read.
    // Whether the skill menu is up, on every turn: the sergeant's clock line
    // asks it of the machine's too (lib/game/sargeMultiplayer.ts).
    battle.setSkillMenu(host.skills.open())
    //
    // **THE CONTROLS ARE STILLED ONCE, NOT EVERY FRAME.** The machine's hands
    // write the same controls the player's keys do, and hold the walk's word
    // from one exe frame to the next (lib/game/actuator.ts, `walkPath`;
    // `ai/walk.md` § The walk, 0x444920). Stilling them on every frame wrote
    // over that word between the hands' writes, so the walk strode only on
    // the steps between and took about three times its battle frames
    // (senyaak/pigs-of-worldwar#621; e2e/002/machine-input.spec.ts). Once, on
    // the turn's first frame, still lets go of a key the player held over the
    // handover.
    if (battle.situation().computerTurn && !battle.situation().ending) {
      if (stilledFor !== battle) {
        battle.setIntent(0, 0, false)
        battle.setPairs(NO_PAIRS)
        battle.setStick(STILL_STICK)
        battle.setAim(0)
        battle.setSighting(false)
        battle.setFiring(false, false)
        stilledFor = battle
      }
      // …but the CANOPY CUT is the player's whoever acts: the battle reads the
      // player's own word beside the computer's, so a FIRE while something
      // comes down at the start of the battle or of a turn cuts every canopy
      // in the air (lib/game/controls.ts, `machineTurnVerb`).
      const live = ask(false)
      if (machineTurnVerb(live, 'fire') !== null) runFire(live)
      return
    }
    stilledFor = null

    const before = wasMode
    // The waits any key ends take whatever the pad HOLDS, a button kept down
    // over the handover as well (lib/game/battlePad.ts, `endsWait`).
    // Under PAUSE none of them ends, whether a key or a button holds it.
    const waitsHeld = holdsWaits(padWord | keyWord())
    const padWakes = endsWait(padWord, computerActs(battle))
    let mode = liveMode(down('aimMode'), !waitsHeld && (padWakes || wakes(freshHeld(), verbs.length)))
    // **PIG SELECTION reads the side's word itself** (0x492660): AIM held, the
    // two ANGLE keys fresh, the walk keys held, the stick and a fresh FIRE
    // (lib/game/selectPig.ts, `selectionPass`). Not on the poll that ended
    // the card before it: the mode comes the pass after START OF TURN's
    // (0x48FD3E..0x48FE61), when that press is no longer fresh.
    if (mode === 'selecting' && before === 'selecting') {
      battle.selectPass({
        look: down('aimMode'),
        before: pressed.has('aimDown'),
        after: pressed.has('aimUp'),
        walkKeys: down('walkForward') || down('walkBack') || down('turnLeft') || down('turnRight'),
        stick: stickNow,
        fire: pressed.has('fire')
      })
    }
    // The camera on a hurt pig at the turn's end takes a key HELD as well as a
    // fresh one: mode 16's arm reads the whole acting word, held or new
    // (0x491A37, `frontend/battle-input-bits.md` § The readers that take any
    // key; lib/game/hurtWatch.ts).
    if (mode === 'watching' && !waitsHeld && (padWakes || wakes(readHeld(), verbs.length))) battle.cutHurtWatch()
    // The VERBS go first, because some of them hand over a different set — the
    // menu opens, or shuts on the skill chosen — and the axes belong to the set
    // that is live after it rather than to the one before. Then ask again: the change is what drops
    // the driving keys, so what follows reads them as let go.
    // FIRE is read in the set that stood at the head of the pass, as the exe
    // dispatches a pass by the mode it opened in: pressed with the menu's own
    // key it chooses nothing from a menu that was not up yet.
    // …and the menu's pass is the cursor, then SELECT, then BACK, which a pass
    // that had a SELECT never reaches, whether or not the cell was taken
    // (0x493090, 0x4932E4, 0x4934B7).
    if (mode === 'inventory') moveCursor()
    const fireSpent = runFire(mode)
    for (const action of verbs) {
      if (mode === 'inventory' && (fireSpent || !host.skills.open())) break
      runVerb(mode, action)
    }
    if (fireSpent || verbs.length > 0) mode = liveMode(down('aimMode'), false)

    const intent = readControls(mode, readHeld())
    battle.setIntent(intent.walk, intent.turn, intent.walkKeys)
    battle.setPairs(intent.pairs)
    battle.setStick(stickNow)
    battle.setAim(intent.aim)
    battle.setSighting(intent.sighting)
    battle.setFiring(intent.firing, intent.fired)
  }

  return { poll }
}
