// THE HANDOVER: one turn ending into the next pig's — or into the END OF
// GAME — and the moment every turn starts: the card going up, the acting pig
// focused, the opening drop that holds the first one off.

import { ClockHold } from '../clockHold'
import { stopTick } from './clockTick'
import { EndCode, beginEndOfGame, endCodeOf, outcomeOf } from '../endOfGame'
import { targetReached } from '../deathMatch'
import { hangOn } from '../doorway'
import type { Pig } from '../game'
import { TURN_ROW } from '../handRow'
import { isDead } from '../health'
import { createLocomotion } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { missesTurn, nobodyCanAct } from '../missedTurn'
import { mountBarrel } from '../mounts'
import { isDummySide } from '../provingDummies'
import { sargeAtTurnStart, sargeHint } from '../sergeant'
import type { SargeLine, SideCount } from '../sergeant'
import { pickupCap } from '../skipLadder'
import { SKILL } from '../skills'
import { openingReact } from '../turnReact'
import { ArmsPose } from './armsPose'
import { arrivalWait, bringIn, stillEnough } from './arrival'
import { onCrate } from './bodies'
import { celebrate } from './celebration'
import { handleLeavers } from './departure'
import { handoversCounted, nextTurnBegins, roundStrip } from './roundStrip'
import type { BattleCore } from './core'
import { answerContact, anyoneAloft, flyOn } from './flight'
import { hintField, sideCount } from './hintField'
import { enterMissedTurn } from './missedTurn'
import { standing } from './sargeBeat'
import { nationAtTurnStart } from './sargeMultiplayer'
import { openSelection, seatSelected } from './selection'
import { sargeMute } from './sargeVoice'
import { dryInside } from './swimmer'
import { endTurnBeat } from './turnEnd'
import { turnPass } from './turnPass'
import { drawWeapon } from './weaponOut'

/**
 * **A TURN THAT IS PLAYED STARTS** — the end of `Game::NextTurn`, in its order
 * (`turns/sarge-turn-start.md`, `turns/start-waits.md`): the sergeant's remark first
 * (0x48FBC0), then the card with the turn's opening, and neither over what is still
 * coming down: there the card waits for the drop (0x48FBD9; `arrivalBeat`), and the
 * drop for his line.
 *
 * **His hint or his goad skips the opening** (0x48FBC7), but not the one a drop has put
 * off: what ends the drop never asks him (0x491198..0x491240).
 *
 * The battle's first turn starts here in no battle: START OF GAME goes to its card by
 * itself (0x490CF9), so he has no remark on it (`openingDrop`).
 */
export const startTurn = (core: BattleCore): void => {
  const opens = !remarkTakesOpening(core)
  if (core.state.arriving) return
  announceTurn(core, opens)
}

/**
 * **THE CARD GOES UP** — the exe's mode 4 entry (0x4911e0), run once a turn,
 * and the moment two different noises hang off (audio/battleSound.ts).
 *
 * Not a poll on `game.starting`: the beat can be cut before any step reads
 * it — a spec's own door does exactly that (`cutTurnStart`) — and a turn
 * whose card was never seen would go by in silence. So it is announced where
 * the turn actually STARTS, and there are three such places: the handover, and
 * the frame the opening drop or a turn's own lands.
 *
 * `opens` is whether the turn has its opening, `Pig::React(7)`: the pig's clip, and
 * its line or its hum.
 */
export const announceTurn = (core: BattleCore, opens: boolean): void => {
  const { game, emit, computerTurn, poison, indoors } = core
  emit({
    kind: 'turnBegan',
    pig: game.currentPig.id,
    player: game.players.indexOf(game.currentPlayer),
    // The exe splits on the side's kind (`cmp eax,2` at 0x4724e5): 2 is the
    // COMPUTER (`army/team-kind.md`), and this is that split.
    computer: computerTurn(),
    health: game.currentPig.health,
    voice: game.currentPig.voice,
    origin: game.currentPig.origin,
    // …and what `Pig::React(7)` tests before it speaks: the gas's bit
    // (0x472512, 0x4725CE) and whether the pig is inside a vehicle or a
    // building (0x4724FE, `[pig+0x2ec]` 3 or 4) — `anim/idle.md`.
    poisoned: poison.poisoned(game.currentPig),
    sheltered: indoors.inside(game.currentPig) !== null,
    opens
  })
  // …and the same arm's clip, by the same split: 0x37 on a human's pig, 0x1C
  // on the computer's, one pass from the first frame (lib/game/turnReact.ts).
  // The pig then stands about through the card (`startingBeat`), and with no
  // opening it stands about from the start.
  if (opens) {
    const opening = openingReact(computerTurn())
    core.anim.replay(game.currentPig, opening.clip, opening.passes)
  }
  // …and under SELECT PIG the turn goes to PIG SELECTION once the card is
  // over, mode 5 for NORMAL's 6 (0x48FE4B..0x48FE61) — the first turn's too,
  // which START OF GAME hands to mode 4 the same way (0x490D05..0x490D0F).
  if (game.selectPig) openSelection(core)
}

/**
 * The SERGEANT's own remark on the top of a turn (0x497F80), and its answer: whether
 * the turn goes without its opening. The goad is file 04 when the player leads and the
 * enemy is nearly beaten, 02 when he trails with three of his own gone, one turn in
 * four (lib/game/sergeant.ts, `sargeAtTurnStart`). The line plays over the card.
 *
 * **Only over the player's OWN turn**: the arm wants the acting side of kind
 * 0, the human at this machine, where 2 is the computer (0x498009,
 * `army/team-kind.md`).
 *
 * **His two HINTS come first, in the same arm** (lib/game/sergeant.ts,
 * `sargeHint`): once the enemy is down to its last pig, medals still to be
 * had and a medal on the ground. A hint said is the turn's one remark, the
 * goad is not looked at (0x498166).
 *
 * **Not a word of it for a side with no pig on the map (0x497FBD), with
 * SPEECH off, or while he is still talking.** Three gates over the whole
 * arm leave it before anything is looked at or rolled: that one, the sound
 * manager's SPEECH byte clear (0x497FCE; the pause menu's switch,
 * `frontend/escape-and-pause.md`), and a line of his still playing
 * (`0x43BB10() == 3`, 0x497FDC). So a hint owed waits for a turn he is
 * quiet at, its latch with it, and the stream is not touched.
 *
 * **A game of more than one player has an arm of its own** (0x497FF6): the
 * acting side praised in its own nation's file, and neither hint nor goad
 * (lib/game/battle/sargeMultiplayer.ts). **That praise takes no opening away**: it
 * raises `[game+0x538]`, and what is answered is `[game+0x537]` (0x4982D2, 0x4982D9).
 * The exe's oversight, built as it has it (docs/facts/exe-fixes.md).
 */
const remarkTakesOpening = (core: BattleCore): boolean => {
  const { game, state, emit } = core
  const own = sideCount(game.currentPlayer.pigs)
  if (own.standing === 0 || sargeMute(state)) return false
  const nation = game.playerCount > 1
  const said = nation ? nationAtTurnStart(core, standing(core)) : hintOrGoad(core, own.gone)
  if (said === null) return false
  emit({ kind: 'sergeant', section: said.section, line: said.line })
  return !nation
}

/** The one-player arm (0x497FFC): a hint, else the goad. `gone` is how many of
 * the acting side's own pigs are gone. */
const hintOrGoad = (core: BattleCore, gone: SideCount['gone']): SargeLine | null => {
  const { state } = core
  const field = hintField(core)
  return (
    sargeHint(field, state.sargeHints, core.random) ??
    sargeAtTurnStart(field, gone, standing(core), core.random, state.sargeLines)
  )
}

/**
 * **THE HANDOVER, and the one place a mission can END.**
 *
 * `Game::NextTurn` (0x48F490) asks 0x4966A0 for the state of the game before it
 * advances anybody, and on anything but "carry on" it goes to mode 2 instead of
 * to the next pig (lib/game/endOfGame.ts). Play: "убить последний манекен — не
 * заканчивает миссию… очевидно что заканчивает миссию."
 *
 * Asking it HERE rather than the moment the last dummy falls is the original's
 * own timing and it is what gives the blow room: the dummy comes apart, its
 * crate lands, the beat at the end of the turn runs, and only then does anyone
 * notice there is nothing left to knock down.
 */
export const handOver = (core: BattleCore): void => {
  const { game, poison, freeze, emit, state } = core
  // A network battle's leavers are handled first (0x48F4D4,
  // lib/game/battle/departure.ts): a departed side's line is queued on the bar
  // ahead of the cut below, which drops it again (0x48F4F7).
  handleLeavers(core)
  // The bar is cut (lib/game/battle/roundStrip.ts)…
  nextTurnBegins(core)
  // …and `[game+0x541]` cleared, the remote clock waiting again (0x48F4FC).
  core.network.turnPassed()
  // …and the barrel the barrel cam hid is drawn again, whatever comes next: a
  // turn whose clock ran out down that view waits here for it (0x48F597;
  // lib/game/hiddenBarrel.ts).
  core.hiddenBarrel.show()
  // Side 0 is OURS — the campaign's own, which `spawnTeams` orders first off
  // the map's player bit — and the verdict tells it apart from the rest the
  // way the exe's two counters do (lib/game/endOfGame.ts).
  //
  // **A SIDE OF DUMMIES IS NEVER DOWN** (lib/game/provingDummies.ts): every one
  // of them coming back is what bringing them all down leads to, whether its
  // death has finished yet or not.
  //
  // **A SIDE WHOSE ONLY PIGS LEFT ARE OFF THE FIELD IS DOWN**: the counters
  // 0x496660 fills ask 0x4990D0, which calls a side out when each of its pigs
  // is in state 8 or, outside the score game, state 1 (0x4990D0..0x499111;
  // `objects/dead-pig-put-out.md`). The verdict is asked before the walker
  // lets anyone in (lib/game/battle/arrival.ts).
  const sidesUp = game.players.map(
    (player, side) =>
      (core.proving && isDummySide(side)) ||
      player.pigs.some((pig) => !isDead(pig) && !game.waiting(pig))
  )
  const othersUp = sidesUp.filter((up, side) => up && side > 0).length
  // The turn's weapon count starts over — from 1 or less, because 2 is what
  // the wasted-turn line writes and it must survive the handover (0x48F50C).
  if (core.training && state.weaponUses <= 1) state.weaponUses = 0
  // The turn's kills fold into the acting pig's best turn before the game is
  // asked whether it is over, so the last turn counts (0x48F6F7..0x48F717,
  // lib/game/scoreboard.ts).
  core.scoreboard.turnEnded()
  // **THE SCORE GAME ENDS ON THE SCORE, AND ON NOTHING ELSE**: 0x4966A0 answers
  // 1 once a side's score has reached the target, 0 otherwise, and never asks
  // who is left standing (0x4966EA..0x49672C; lib/game/deathMatch.ts). Nobody
  // wins: the code is the emptied game's, whose outcome names no leader
  // (0x47E50D..0x47E531).
  if (game.scoreGame !== null) {
    const scores = game.players.map((_, side) => core.scoreboard.score(side))
    if (targetReached(scores, game.scoreGame.target)) {
      endGame(core, false, EndCode.Emptied)
      return
    }
  } else {
    const outcome = outcomeOf(core.training, sidesUp[0] === true, othersUp, core.targetsLeft())
    if (outcome !== 'playing') {
      endGame(core, outcome === 'won', endCodeOf(outcome, game.playerCount, sidesUp, core.computer))
      return
    }
  }
  // Before anybody is advanced: `endTurn` passes over the fallen, and a dummy
  // back on its feet is one who can be handed this very turn.
  if (core.proving) core.dummies.standUp()
  // …and the ground the detectors lit goes back before the turn passes, a
  // trodden mine's tile still wearing the stamp included (`Game::NextTurn`,
  // 0x48F73C; scanner/visibility.md; lib/game/mines.ts, `restoreAll`).
  core.mines.restoreAll()
  // …and under SELECT PIG the freeze's thaw by the round, over every pig,
  // before the handover count moves on (0x48F741..0x48F74C, 0x496D90;
  // lib/game/freeze.ts, `roundThaw`).
  if (game.selectPig) freeze.roundThaw(game.handovers, game.players.length)
  const before = game.handovers
  game.endTurn()
  handoversCounted(core, before)
  // …and the option's cursor moved off a pig that cannot play
  // (0x48F870..0x48F8BB; lib/game/battle/selection.ts).
  if (game.selectPig) seatSelected(core)
  focus(core, game.currentPig)
  // On the proving ground a crate taken last turn stands in its place again,
  // whoever's turn this is, ahead of the card (lib/game/scenery.ts).
  core.scenery.turnStarted()
  // **CAN THE SIDE'S NEXT PIG ACT AT ALL?** `Pig::CanTakeTurn` (0x46A7C0),
  // asked BEFORE the per-turn pass (0x48F8E0, a missed turn's at 0x48F91F):
  // false on the freeze's bit, and then the side MISSES this turn — mode 3,
  // the card, and the next side (lib/game/battle/missedTurn.ts). The pass
  // still runs on the frozen pig, and it is the pass that thaws it. A pig
  // that can act goes the same way when it is poisoned on ten points or
  // fewer (0x48F8F2..0x48F902), and the pass below kills it.
  const next = game.currentPig
  // Under SELECT PIG `NextTurn` asks neither (0x48F86E jumps the test;
  // `turns/poison-death-turn-start.md` § Under SELECT PIG there is no test).
  const missing = !game.selectPig && missesTurn(freeze.frozen(next), poison.poisoned(next), next.health)
  // …and whether NOBODY on the side can act, asked before the pig is
  // (0x499120 at 0x48F830): then the pass below runs first and mode 3 is
  // written after it (0x48F946, 0x48F95B), over the end of turn a death in it
  // asks for, and the card's end hands over with no pass (0x4910A1).
  // A pig off the field counts only outside the score game (`Game.sitsOut`).
  const lost = nobodyCanAct(game.currentPlayer.pigs, freeze.frozen, (pig) => game.sitsOut(pig))
  // **THE PER-TURN PASS** on the pig the handover has reached
  // (lib/game/battle/turnPass.ts), here on a lost or a missed turn alone
  // (0x48F946, 0x48F91F). A turn that is played gets it once START OF TURN is
  // over (0x48FE8C, `newTurnBeat`), and under SELECT PIG at the pick instead
  // (0x48FE61; lib/game/battle/selection.ts).
  const played = !lost && !missing
  state.newTurn = played
  if (!played) turnPass(core, next)
  // **A LOST TURN'S POISON LEAVES ITS CORPSE LYING** — on land, through the
  // turns after, until one ends the ordinary way (`turns/lost-turn-corpse.md`;
  // lib/game/corpses.ts, `mark`): the card's end hands over with no pass. The
  // exe's defect, built as it has it (docs/facts/exe-fixes.md).
  //
  // **The walk that brings things down runs on these turns too** (0x48FBB9 →
  // 0x496E00; `objects/pickup-turn.md`), and their card does not wait for it.
  //
  // A side with every pig gone loses its turn too (0x499131..0x49915E). The
  // game is over before that everywhere but on the training ground, which
  // carries on while a dummy stands: its one pig crushed is handed no turn.
  if (lost) {
    bringIn(core)
    roundStrip(core)
    enterMissedTurn(core)
    return
  }
  if (missing) {
    bringIn(core)
    roundStrip(core)
    // **A PIG THE PASS KILLED SHOWS NO CARD**: mode 3 was written before the
    // pass (0x48F916), and the death's `Game::EndTurn` (0x467D4F) writes mode
    // 13 over it (0x4944DA). The turn ends like any other, and no turn starts,
    // so there is no GET READY over it either (`turns/lost-turn-corpse.md`,
    // way 1; `turns/poison-death-turn-start.md`).
    if (isDead(next)) {
      game.cutTurnStart()
      endTurnBeat(core)
    } else enterMissedTurn(core)
    return
  }
  ladderAtTurnStart(core)
  // **THE CRATES THAT WAITED FOR THIS HANDOVER COME DOWN, AND THE OFF-FIELD PIGS
  // COME IN** — after the ladder, in the same 0x496E00 (the ladder
  // 0x496EB7..0x4972F9, the walks 0x497353..0x49743C). The card waits for them, and
  // for what a missed turn before this one brought (`arrivalBeat`).
  bringIn(core)
  roundStrip(core)
  startTurn(core)
}

/**
 * The battle is over: the tour of the survivors starts, and the end is
 * announced with its code (lib/game/endOfGame.ts).
 */
const endGame = (core: BattleCore, won: boolean, end: EndCode): void => {
  const { game, state, emit } = core
  // The turn that has just been played is the count the closer is picked by —
  // the exe's `[gameMode+0x40C]`, which its own `NextPlayer` has just
  // incremented (lib/game/tutorial.ts).
  const acting = game.pigAtTheEnd()
  state.ending = beginEndOfGame(won, acting.id)
  state.endingPig = acting
  // The spot a spent turn's camera was left on (see the aftermath block):
  // the tour owns the camera from here, and only `focus` would otherwise
  // clear it — which a battle that is over never reaches.
  state.aftermath = null
  // …and off the pig the turn's end or the sergeant left it on: the last
  // handover takes the camera out of mode 3 too and cuts to the turn's own view
  // (0x48FB43, 0x48FB51), and the tour asks for mode 3 again
  // (lib/game/battle/ending.ts).
  state.visited = null
  // …on the row every turn opens on (0x48FB2E).
  state.handRow = TURN_ROW
  core.shotCamera.clear()
  emit({ kind: 'cameraReset' })
  celebrate(core)
  emit({ kind: 'missionOver', won, end, turns: game.turn })
}

/**
 * **THE SKIP-TURN LADDER** at the top of the turn (0x496EB7..0x4972F9,
 * lib/game/skipLadder.ts): a computer pig that has passed enough turns in a
 * row is sent a crate, by parachute over its head: it waits for the handover count as
 * it stands, which the walk right after this lets go (0x496FC8; `bringIn`).
 */
const ladderAtTurnStart = (core: BattleCore): void => {
  const { game, scenery, computerTurn } = core
  const pig = game.currentPig
  const rung = core.skipLadder.turnStarted(pig, {
    // vtbl+0x18 answering 2 (0x496ED6, `army/team-kind.md`): the side the
    // machine plays, latched by `focus` above.
    computer: computerTurn(),
    pickups: scenery.alive(),
    cap: pickupCap(game.playerCount),
    scoreGame: game.scoreGame !== null
  })
  // At the pig's own position (0x496F4A..0x496FA0 hand the constructor its
  // coordinates), not turned (0x496F64).
  if (rung === null) return
  scenery.handDown(rung.skill, rung.amount, pig.position, game.handovers)
  // The air strikes' rung raises `[game+0x536]` with its crate (0x4972F9).
  if (rung.skill === SKILL.AIR_STRIKE) core.state.airCalled = true
}

/**
 * A fresh locomotion state for wherever this pig ACTUALLY is.
 *
 * WHERE THE PIG ALREADY IS, and not just where the ground under it is: a turn
 * that starts on a bridge starts on the DECK. The pig's own y plus the objects
 * is what settles that (lib/game/locomotion.ts `Footing`) — the squad is not in
 * it, because a pig is never something to stand on.
 *
 * Two things need it now: a turn beginning, and a pig stepping back out of a
 * shelter onto the spot it jumped from.
 *
 * A pig inside a mount that stands on water is out of it
 * (lib/game/battle/swimmer.ts). One hanging where it climbed to an airship has
 * no footing: it is where it hangs (`hangOn`). One a slide beside a slope left off the
 * ground is still at that height (lib/game/sidestep.ts).
 *
 * One put on top of a crate it was refused (lib/game/battle/crateMeeting.ts) is where it
 * was put, until its first step: the walking world holds no crate (#1226).
 */
export const footingAt = (core: BattleCore, pig: Pig): LocomotionState => {
  const { query, scenery, indoors } = core
  const loco = createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
    y: pig.position.y,
    obstruction: scenery.obstacles,
    steps: pig.steps
  })
  if (indoors.holdsBody(pig)) dryInside(loco)
  if (indoors.hanging(pig)) hangOn(loco, pig)
  if (pig.position.y < loco.y && onCrate(core, pig)) loco.y = pig.position.y
  return loco
}

export const focus = (core: BattleCore, pig: Pig): void => {
  const {
    game,
    indoors,
    swings,
    heals,
    pockets,
    hides,
    sacrifice,
    firstAid,
    shockwave,
    jetpack,
    guided,
    emit,
    computer,
    sights,
    attack,
    actuator,
    brain,
    state
  } = core
  state.loco = footingAt(core, pig)
  // …on the wedge count the pig is already on: `[pig+0x388]` is the pig's own,
  // and none of its writers is the turn's (`movement/walls.md` § What 250 needs;
  // lib/game/standingWedge.ts).
  Object.assign(state.loco, core.standingWedge.countOf(pig))
  // A climb belongs to the pig that started it, and `settling` waits on this —
  // so a turn handed over on top of one (a pig killed mid-clip) must not leave
  // it set, or nothing ever ends again.
  state.climbing = null
  state.climbingInto = null
  state.climbThrown = false
  // …and the step in which a blast's damage was still on its way to the last
  // pig (lib/game/battle/doorCut.ts).
  state.blowInFlight = 0
  // …and so does a door half-opened: the glide belongs to the pig that started
  // it (lib/game/doorway.ts).
  state.leaving = null
  state.doorSkill = null
  state.carry = null
  state.doorstep = null
  state.holding = pig.holding
  {
    const housing = indoors.inside(pig)
    sights.rearm(pig.holding, housing ? mountBarrel(housing.mount, housing.kind) : null, housing !== null)
  }
  // A turn begins with the hands empty, but a training step and the console bring
  // a pig up with a weapon in them. It is out already: the hands' own step sees no
  // change to draw it by (lib/game/battle/hands.ts).
  if (pig.holding !== null) drawWeapon(core, pig)
  state.readying = 0
  // …and what the water took off the last pig's arms is no concern of this one's
  // (lib/game/battle/armsPose.ts).
  state.armsPose = ArmsPose.Up
  // A charge belongs to the pig that started it: a turn handed over mid-hold
  // must not throw for whoever comes next.
  attack.reset()
  state.aftermath = null
  state.pressedAtHurt = false
  state.spotUnseen = false
  state.pending.length = 0
  state.spent = false
  // …and so has its run-out, and what that left (`Game::NextTurn`, 0x48F66A;
  // lib/game/battle/runOut.ts).
  state.clockOut = false
  state.endsWithMove = false
  state.mineLay = null
  state.mineAgainFrom = null
  state.leftLook = 0
  // …and the turn clock's hold goes down with the turn (`Game::NextTurn`,
  // 0x48F591; lib/game/clockHold.ts).
  state.clockHold = ClockHold.Down
  state.menuFire = null
  // …and the clock's tick is stopped, whatever was sounding (0x48F53F).
  stopTick(state.clockTick)
  state.minesLaid = 0
  state.chargeWait = false
  state.blowPressed = false
  state.blowAnswered = false
  // …and the sergeant's two bytes of the turn, the clock's line and the
  // end-of-turn remark's (`Game::NextTurn`, 0x48F75F, 0x48F759;
  // lib/game/sargeMultiplayer.ts).
  state.sargeClock.said = false
  state.sargeSpoken = false
  // …and every turn starts on mode 4's blade row (`Game::NextTurn`, 0x48FB2E;
  // lib/game/handRow.ts).
  state.handRow = TURN_ROW
  // …and the press view belongs to the pig that pressed: a MEDIC or a HIDE
  // keeps it until the turn moves on (lib/game/pressView.ts).
  state.press = null
  sights.setHeld(false)
  swings.reset()
  heals.reset()
  pockets.reset()
  hides.reset()
  sacrifice.reset()
  firstAid.reset()
  shockwave.reset()
  // …and an air strike's call: one cut short still sends its airship, which
  // flies on through the handover (lib/game/airships.ts).
  core.airStrike.reset()
  // …and the camera a strike airship took is the turn's again: the pass at the
  // end of the wait moves it on (`objects/airship-camera.md` § When it hands
  // back, 0x497760; lib/game/strikeCamera.ts).
  core.strikeCamera.clear()
  // …and the one on a charge the clock ran out over (lib/game/chargeCamera.ts).
  core.chargeCamera.clear()
  // …and the one on a shot, or on what it left (lib/game/shotCamera.ts).
  core.shotCamera.clear()
  // …and so is the one a blast took, after the suicide's cut short has gone
  // off above: the next turn's camera takes over (lib/game/blastCamera.ts).
  core.blastCamera.reset()
  // …and off the last pig the turn's end looked at (lib/game/passCamera.ts).
  state.visited = null
  state.hitLying = null
  // …and off the crate that came down on a missed turn (lib/game/battle/arrival.ts).
  state.crateLook = null
  // …and a jetpack belongs to the pig that took off on it.
  jetpack.reset()
  // …and a guided missile to the pig that fired it.
  guided.reset()
  // …and a homing one, and the target and view it was aimed with.
  core.homing.reset()
  core.homingAim.reset()
  state.riding = false
  // …and so does the wade its douse started (lib/game/battle/wade.ts).
  state.wade = null
  // …and the settle beat a drop point or a vehicle's way out opened, or owes
  // (lib/game/battle/settleBeat.ts).
  state.settle = null
  state.settleOwed = false
  // A turn is a fresh start for the machine too (lib/game/ai.ts) — and the
  // moment its SEAT is decided (`machineTurn` above). The hands let go of
  // whatever they were doing and still every control they hold.
  brain.reset()
  actuator.reset()
  state.cardSeconds = 0
  state.mullSeconds = 0
  state.lastOrder = null
  state.lateDroppable = false
  state.replan = null
  state.armOwed = false
  state.askedOn = null
  state.machineTurn = computer(game.players.indexOf(game.currentPlayer))
  emit({ kind: 'cameraReset' })
}

/** One frame of the opening drop; whether it still holds. The ONE
 * thing it answers is FIRE, which cuts the canopies away (0x490BEC;
 * `parachute/cut-inputs.md`), but under the pregame card, where no cut is asked
 * (lib/game/battle/pregame.ts) — so `cutRequested` is spent here rather than
 * saved up for the first frame of the turn. */
export const descend = (core: BattleCore, delta: number): boolean => {
  const { dropIn, attack, state } = core
  const cut = state.cutRequested
  state.cutRequested = false
  const down = dropIn.update(delta, cut)
  if (!down && !anyoneAloft(core)) return false
  // The acting pig's own flight, if that is who was thrown; everybody else's
  // is stepped in every frame (lib/game/tumble.ts).
  flyOn(core, delta)
  attack.swallow()
  return true
}

/** The level's opening drop, and the first turn's card the frame it lands. */
export const openingDrop = (core: BattleCore, delta: number): boolean => {
  const { attack, state } = core
  // Once it has landed it is over: a pig that comes in later is the
  // arrival's (`arrivalBeat`).
  if (!state.wasDropping) return false
  answerContact(core)
  // The level's opening drop stops everything else: no turn clock, no
  // walking, because the original's parachute branch does nothing else
  // either.
  if (descend(core, delta)) {
    state.arrivalStill = 0
    return true
  }
  // …and then START OF GAME's wait, if the battle started with it owed
  // (lib/game/battle/openingWait.ts).
  if (state.openingWaits) {
    if (!stillEnough(core, delta)) {
      attack.swallow()
      return true
    }
    state.openingWaits = false
  }
  // …and the frame it lands is the frame the FIRST turn's card goes up. Every
  // later one is announced by the handover; this one has no handover behind
  // it, and the drop is what has been holding it off.
  state.wasDropping = false
  announceTurn(core, true)
  return false
}

/** What came down at the top of a turn, waited out, and that turn's card the frame the
 * wait is over (lib/game/battle/arrival.ts). */
export const arrivalBeat = (core: BattleCore, delta: number): boolean => {
  if (!core.state.arriving) return false
  if (arrivalWait(core, delta)) return true
  announceTurn(core, true)
  return false
}
