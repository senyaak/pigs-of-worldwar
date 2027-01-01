// How a turn ENDS: the beat it ends through (`endTurnBeat`, the exe's mode 13,
// the wait for everything to stop; lib/game/walkAway.ts has the modes by
// number), and the three things that start that beat — the clock running
// out or the acting pig dead, a weapon that has spent the turn, and (in
// lib/game/battle/firing.ts) SKIP TURN.

import { ClockHold } from '../clockHold'
import { standsWounded } from '../exertion'
import type { Pig } from '../game'
import { isDead } from '../health'
import { ANIM, inWater } from '../locomotion'
import type { WalkAway } from '../walkAway'
import type { BattleCore } from './core'
import { stillToMove } from './dropAndShove'
import { flyOn } from './flight'
import { turnEndPass } from './hurtWatch'
import { endTurnCamera } from './endTurnCamera'
import { mineLaid } from './mineLay'
import { cameraToCharge, putOffTheEnd } from './runOut'
import { stowsAloud } from './mayAct'
import { plantFalling } from './plantPass'
import { beginStillness } from './stillness'
import { dryInside, swims } from './swimmer'
import { turnStartHeld } from './turnStart'
import { committed, pressHoldsTurn, settling } from './waits'
import { stowWeapon } from './weaponOut'

/**
 * Finish the turn the way the exe finishes one: into mode 13's wait, and
 * only out the far side of it to the next pig.
 *
 * `Game::EndTurn` (0x494430) does not advance anybody — it raises the turn
 * clock's hold (0x4944B0), so the clock stands through what follows
 * (lib/game/clockHold.ts), sets mode 13 and lets that mode's own wait decide
 * when the handover happens (lib/game/walkAway.ts).
 *
 * `carry` is a mode 13 already running that becomes this one: a doused
 * pilot's wade whose clock ran out (lib/game/battle/wade.ts) — the exe stays
 * in the same mode 13 and the same swim goes on (`turns/clock-hold.md`).
 */
export const endTurnBeat = (core: BattleCore, carry?: WalkAway): void => {
  core.state.clockHold = ClockHold.Up
  waitOutTheTurn(core, carry)
}

/**
 * Mode 13 at the end of a turn, whoever wrote it. A weapon that spent the turn
 * comes here past `Game::EndTurn`, straight from the end of its clip
 * (0x494632..0x494641), and leaves the clock's hold as it is: up since the
 * press for an ordinary weapon, down for a 53 or a 55, which the menu fired.
 */
const waitOutTheTurn = (core: BattleCore, carry?: WalkAway): void => {
  const {
    game,
    anim,
    mines,
    tumbles,
    walkHome,
    emit,
    everyone,
    attack,
    state
  } = core
  // Mode 13: the line holds nobody from here on (`terrain/boundary.md`).
  state.loco.heldAtLimit = false
  // …and it is written over PIG SELECTION too, the turn's clock run out
  // before the side's pig was taken (0x4944DA over mode 5;
  // lib/game/battle/selection.ts).
  state.selection = null
  // …and a skill the menu fired that never got its step goes with the turn.
  state.menuFire = null
  // **THE LAID MINES BECOME THE GROUND.** Play's rule ("мина взрывается
  // когда ход кончается в оригинале"): the sapper's furniture beds into
  // the tile bits now — and one bedded under somebody's feet goes off in
  // this very beat, whose wait already holds for the fuse (`settling`
  // counts `mines.live`). Before the holster, so the bang is part of the
  // turn it was laid in.
  mines.bedAll()
  // **THE WEAPON GOES AWAY WITH THE TURN.** Play's report: "оружие не
  // убирается после выстрела — винтовка (и граната) остаётся в руке до
  // следующего хода." The exe's holster proper is `Pig::HoldWeapon(0)`
  // (0x469090); WHERE its after-the-shot call sits has not been read, so
  // the moment is the turn's own end — the shot and its whole beat are
  // over by here, and nobody walks away still shouldering a rifle. The
  // event is the sound's (S_UNHOLS, audio/battle.ts), and the exe's put-away
  // at the turn's end (0x494466) is silent off foot, and for a skill that is not
  // drawn, which the handover takes out of the hand (0x48F5DE; `stowsAloud`).
  if (game.currentPig.holding !== null && !isDead(game.currentPig)) {
    const aloud = stowsAloud(core, game.currentPig.holding)
    game.currentPig.holding = null
    // …and a mount's barrel comes down with it, or the pig's own aim, if the
    // weapon was still out (0x49451A; lib/game/battle/weaponOut.ts).
    stowWeapon(core, game.currentPig)
    // …and the AIMING ARMS come down with it: the overlay is written by the
    // driving frame (see `holdingUp` below), which this beat never reaches,
    // so left alone the pig walked into the next turn still sighting.
    anim.overlay(game.currentPig, -1, 0)
    if (aloud) emit({ kind: 'holstered', pig: game.currentPig.id })
    // …and 34 put away with its targeting view up closes it and places
    // nothing (0x493CFC, lib/game/homingAim.ts): the beat never reaches the
    // hands, which is where a change of skill would close it.
    core.homingAim.putAway()
  }
  // Nobody is being driven from here on, so nobody is mid-stride. Play: "когда
  // таймер кончился — анимация свина не возвращается обратно в идл" — the walk
  // cycle the pig was wearing when the clock ran out played on through the whole
  // beat, because nothing in it dressed anybody but the SWIMMERS.
  for (const pig of everyone()) {
    // A pig a blast threw is not standing about: its flight is still running and
    // the beat waits for it (`settling`).
    if (isDead(pig) || tumbles.has(pig) || walkHome.walking(pig)) continue
    if (pig === game.currentPig && state.loco.airborne !== null) continue
    // The wounded stand for the crippled and the winded here too — the hand
    // was emptied at the top of this beat, so the armed exemption cannot
    // apply.
    // …and a body IN THE WATER wears the swim, never a stand: a blast put
    // it there and nothing dresses it again until it sets off for the shore
    // (play: "позу сразу в плаванье надо").
    anim.setClip(
      pig,
      swims(core, pig)
        ? ANIM.SWIM
        : standsWounded(pig)
          ? ANIM.WOUNDED
          : ANIM.IDLE
    )
  }
  if (carry === undefined) beginStillness(core)
  else state.walkAway = carry
  state.jumpRequested = false
  state.actionRequested = null
  attack.swallow()
}

/**
 * The turn clock through the beats after a turn's end — modes 13 to 16: none
 * holds it by its number (0x48FECD..0x48FEFA), so it stands only while the hold
 * is up, and after a 53 or a 55 it runs on to the next turn. Running out there
 * ends nothing: the bounce is heard and the clock is held at its end
 * (0x4901A4..0x4901D2).
 */
export const clockRunsOn = (core: BattleCore, delta: number): void => {
  runClock(core, delta, clockHeld(core))
}

/**
 * A mine that came down once the turn was over — still falling as it ended, or
 * an AP MINE an explosion threw in this very wait — is planted or refused like
 * the rest once nothing is in the air: the plant pass is run from the wait
 * itself (0x4952B7 → 0x436E40), and what it refuses the wait then waits for.
 * With the oldest of them down it does not wait for the others
 * (lib/game/battle/plantPass.ts).
 */
const bedLateMines = (core: BattleCore): void => {
  const { grenades, mines } = core
  if (grenades.live() === 0 && mines.laid().length > 0) mines.bedAll()
  else plantFalling(core)
}

/**
 * The same pass for a weapon that spent the turn, from the end of its clip: the
 * exe is in mode 13 from there on (0x4951ED → 0x494570 → 0x494641), while the
 * remake comes to that wait only on the quiet after it (`spentBeat`).
 */
export const plantAfterShot = (core: BattleCore, acting: Pig): void => {
  if (core.state.spent && !core.attack.striking() && !core.anim.animating(acting)) plantFalling(core)
}

/** Mode 13's wait at the turn's end, while it runs; true while it has the frame. */
export const walkAwayBeat = (core: BattleCore, delta: number): boolean => {
  const { game, query, indoors, attack, state } = core
  // The beat at the END of a turn, mode 13's wait. Nobody is driving, and
  // everyone still in the water makes for the nearest shore, the acting pig now
  // too (lib/game/walkHome.ts). It holds until they are all out and the world
  // has been quiet for fifteen frames (WALK_AWAY_QUIET).
  if (state.walkAway) {
    bedLateMines(core)
    clockRunsOn(core, delta)
    state.jumpRequested = false
    attack.swallow()
    // Everything that runs on its own runs on: the engine's step advances all
    // of it after this call (lib/game/engine.ts). All this beat does is watch.
    // …and it holds for an unpaid script step too, so the turn cannot be handed
    // over on top of one. `focus` clears the debt, which is right for a warp and
    // fatal here.
    // A corpse whose dying PLAYS holds it (`settling`); one that lies waiting
    // does not, because what it waits for is the pass this beat ends in.
    // After a death this same beat is the exe's mode 14: fifteen quiet steps
    // from the end of mode 15's watch, the boots already down, held only by
    // what the corpse's blast threw (lib/game/battle/hurtWatch.ts). The BOOTS
    // hold nothing — their update never runs and their body is born asleep
    // (`turns/aftermath.md` § After a death, 0x495340, 0x49539C;
    // `damage/remains.md` § The boots' body).
    const done = state.walkAway.update(delta, settling(core) || state.pending.length > 0)
    // A pig thrown by the charge it planted is still in the air, and the beat is
    // waiting for it (`settling`). Its flight owns its position for as long as it
    // lasts; the swim to shore is for pigs on the ground.
    flyOn(core, delta)
    // The swim moves pigs itself (lib/game/walkHome.ts) and the one whose turn it
    // was is one of them, so the state the scene draws THAT one out of has to
    // follow it.
    if (state.loco.airborne === null) {
      state.loco.x = game.currentPig.position.x
      state.loco.y = game.currentPig.position.y
      state.loco.z = game.currentPig.position.z
      state.loco.heading = game.currentPig.heading
    }
    // The same careful test the driven pig uses: a deck over water is not
    // water (lib/game/locomotion.ts).
    state.loco.swimming = inWater(query, state.loco.x, state.loco.z, state.loco.y)
    if (indoors.holdsBody(game.currentPig)) dryInside(state.loco)
    if (done && stillToMove(core)) {
      state.walkAway.again()
    } else if (done) {
      state.walkAway = null
      // The mode machine goes on from mode 13 to the pass over who was hurt
      // (0x494570, `[game+0x518]` -> 0x497760): each pig brought to nothing
      // dies, the camera goes to each left badly hurt, then the sergeant or
      // the handover (lib/game/battle/hurtWatch.ts).
      // Its per-pig arm also zeroes the madness timer and released (0x467EC0,
      // 0x467EDE): nobody stays released into the next turn.
      core.madness.settle()
      turnEndPass(core)
    }
    return true
  }
  return false
}

/**
 * Whether a blow is still running: the press's own sequence, the swing, a
 * throw in the air, or the beat after a break. A dead acting pig hands the
 * turn on only once it is over.
 */
const blowRunning = (core: BattleCore): boolean => {
  const { grenades, swings, attack, state } = core
  return attack.busy() || state.aftermath !== null || swings.running() || grenades.thrown() > 0
}

/**
 * Whether the turn clock is held: the exe's `[game+0x4D8]` up
 * (lib/game/clockHold.ts) — from a press of FIRE to the shot of a skill that
 * keeps the turn, or to the end of the turn for every other one. The modes
 * that hold it by their number (0..4, 8, 9: `turns/clock-hold.md`, 0x48FECD,
 * 0x48FEEA) never reach this beat: the opening drop, the ending, the missed
 * turn and the pause return before it, and the start of the turn burns its
 * own beat instead (`Game.tick`). In every other mode the flag alone holds
 * it, the beat after a blow included: that beat is the exe's waits for the clip
 * and for everything to stop (modes 11 and 13), which hold nothing by their
 * number.
 */
export const clockHeld = ({ state }: BattleCore): boolean => state.clockHold !== ClockHold.Down

/**
 * A charge with a wait lets the hold go when the pig has laid it and is
 * handed back with the charge's seconds: the wait's own arm, 0x494607 — the
 * mode machine's wait for the pig's clip (mode 11), then normal mode.
 */
const handBack = ({ attack, state }: BattleCore): void => {
  if (state.clockHold === ClockHold.UpUntilHandBack && !attack.busy()) state.clockHold = ClockHold.Down
}

/**
 * One step of the turn clock; true on the step it ran out.
 *
 * It runs regardless of what anyone does, unless `held` — and it does not
 * start at once: `tick` burns the beat at the top of the turn first. The
 * battle's own beat runs it under the hold (`clockHeld`), and so do a doused
 * pilot's wade (lib/game/battle/wade.ts) and the beats after a turn's end
 * (`clockRunsOn`).
 */
export const runClock = (core: BattleCore, delta: number, held: boolean): boolean => {
  const { game, emit, state } = core
  const ranOut = !held && game.tick(delta, turnStartHeld(core))
  // The end of a mine's four seconds after a run-out in its clip: the turn's
  // run-out has been, and its arm is once a turn (`[game+0x4F9]`, 0x48FFFF).
  if (!ranOut || state.clockOut) return ranOut
  state.clockOut = true
  // The run-out's own sound, in whatever beat the time ran out
  // (0x48FFF9..0x490049); the tick stops with it (lib/game/battle/clockTick.ts).
  emit({ kind: 'clockRanOut' })
  // …and a TNT still lying takes the camera (0x490055..0x49009D).
  cameraToCharge(core)
  // **THE TURN NOBODY DID ANYTHING WITH.** The exe says a line about it, in
  // this exact block and on this exact condition (0x4900A2): the clock ran
  // out — not a pig dying, not a turn spent — and the weapon count is still
  // at nought. Writing 2 is what makes it once a level.
  if (core.training && state.weaponUses === 0) {
    state.weaponUses = 2
    emit({ kind: 'turnWasted' })
  }
  return ranOut
}

/** The turn clock; true when it, or a dead acting pig, ended the turn. */
export const clockBeat = (core: BattleCore, delta: number): boolean => {
  const { game } = core
  mineLaid(core)
  // A pig that FELL this turn ends it the same way the clock does — the exe
  // hands the turn on from inside the damage itself (0x467d4f).
  handBack(core)
  const ranOut = runClock(core, delta, clockHeld(core))
  // **RUNNING OUT INSIDE A BLOW** — one the hold let go of, a jetpack's ride
  // or a mine's clip: the turn is not cut there. The run-out finds the press
  // still busy, keeps the clock at its end and marks the turn, `[game+0x517]`,
  // to go to mode 13 once the blow is over (0x4900FF..0x4901E3,
  // `turns/clock-hold.md`) — the same quiet a spent turn waits for
  // (`spentBeat`), or a mine's own four seconds first
  // (lib/game/battle/runOut.ts). Busy is the pig's clip or a door's (mode 11) or anything
  // of the blow's still going (modes 13..16; `pressHoldsTurn`), and so is a turn
  // spent already, which is mode 13's.
  if (ranOut && (core.state.spent || pressHoldsTurn(core) || blowRunning(core))) {
    putOffTheEnd(core)
    return false
  }
  if (ranOut || (!blowRunning(core) && isDead(game.currentPig))) {
    // …and the turn does not hand over on the spot. `Game::EndTurn` goes into
    // mode 13 first — the beat above, which the next step runs.
    const held = game.currentPig.holding
    endTurnBeat(core)
    // A dead pig's own end has had its camera (lib/game/battle/endTurnCamera.ts).
    if (ranOut && !isDead(game.currentPig)) endTurnCamera(core, held)
    return true
  }
  return false
}

/** A weapon that spent the turn, cashed on the quiet after it. */
export const spentBeat = (core: BattleCore, acting: Pig): boolean => {
  const { anim, state } = core
  // **AND USING A WEAPON HAS ENDED THE TURN.** Play: "использование оружия
  // заканчивает ход — у нас нет."
  //
  // Not on the press — on the QUIET after it. The exe plays the clip out in mode
  // 11 and goes from it to mode 13 (0x4951ED -> 0x494570 -> 0x494641), which is
  // the same wait the beat after a blow is, so the bullet flies, the swing plays
  // out, the dummy comes apart and the crate lands first; this sits below the
  // aftermath block because that beat is part of the wait rather than something
  // that happens after it.
  //
  // `anim.animating` is the clip itself, mode 11's wait: a bayonet's 36-frame swing
  // is finished before the turn is taken away.
  if (state.spent && !committed(core) && !anim.animating(acting) && !settling(core)) {
    waitOutTheTurn(core)
    return true
  }
  return false
}
