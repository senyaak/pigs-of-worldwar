// WHAT GOES ON IN EVERY MODE: the water, the walks home, the mad, the wedge
// counts, the legs, the doors, the hulls, the script's debts. The frame runs it
// ahead of every beat (lib/game/battle.ts), and so does the pregame card, under
// which the world steps (lib/game/battle/pregame.ts).

import { payScriptStep } from './aftermathBeat'
import type { BattleCore } from './core'
import { inTheDoor } from './doorClip'
import { ShovedFrom, dropAndShove } from './dropAndShove'
import { tireEveryone } from './exertion'
import { runIntoPigs, stepIntoWalkers } from './homeThrow'
import { leanHulls } from './lean'
import { midAttack } from './mayAct'
import { watchObjectives } from './objectives'
import { runIntoPieces } from './pieceBump'
import { flyHulls, runIntoHull } from './toss'
import { walkingAway } from './wade'

export const worldBeat = (core: BattleCore, delta: number): void => {
  const { game, drowning, tumbles, state } = core
  // WATER: it is the tail of the exe's own
  // per-pig ground update and that runs in every mode, so a pig goes on
  // drowning through the beat at the top of a turn and through the beat after
  // a blow alike (lib/game/drowning.ts). Every pig on the map, not just the
  // one being driven — and the one being driven pays twice, except in the
  // beat at the end of a turn, which is the exe's own exemption.
  drowning.update(delta, {
    acting: game.currentPig,
    walkAway: walkingAway(state),
    aloft: (pig) => (pig === game.currentPig ? state.loco.airborne !== null : tumbles.aloft(pig)),
    attacking: (pig) => midAttack(core, pig),
    riding: core.indoors.holdsBody
  })
  // …and out of the water, and back from past the line, the same: on every frame
  // of every pig, in every mode (lib/game/walkHome.ts).
  core.walkHome.update(delta, {
    acting: game.currentPig,
    walkAway: walkingAway(state),
    loco: state.loco,
    fall: (loco) => {
      state.loco = loco
    },
    stepsTo: (pig, at) => {
      runIntoHull(core, pig, at)
      runIntoPigs(core, pig, at)
      runIntoPieces(core, pig, at)
    }
  })
  // …and every MAD pig twitches or runs, the same way (lib/game/madRun.ts).
  core.madRun.update(delta, {
    acting: game.currentPig,
    loco: state.loco,
    stepped: (pig, at) => stepIntoWalkers(core, pig, at)
  })
  // …and every pig's wedge count, the one nothing else steps included
  // (lib/game/standingWedge.ts).
  core.standingWedge.update(delta, { acting: game.currentPig, loco: state.loco })
  // …and every pig's legs on its exertion counter, the same way
  // (lib/game/battle/exertion.ts).
  tireEveryone(core, delta)
  // …and every pig's door scan, which its own update runs (lib/game/indoors.ts).
  for (const pig of core.everyone()) {
    if (inTheDoor(state, pig)) core.indoors.carried(pig)
    else core.indoors.doorScan(pig)
  }
  // …and a passenger a carrier's EJECT put out glides off its side in every
  // mode, the turn's end included (lib/game/ejectPig.ts).
  // …and one it set down on dry ground raises the settle beat as the driver
  // getting out does: the toggle is whichever pig's it runs on (0x47CAA0).
  // The toggle asks after who is left on nothing first, and raises the beat whatever
  // the answer (0x47CA95..0x47CAA0).
  for (const pig of core.ejects.update(delta)) {
    dropAndShove(core, pig.id, ShovedFrom.WayOut)
    state.settleOwed = true
  }
  // …and every hull a pig walking home has tossed flies on, in every mode: the
  // world step moves it, whoever's turn it is (lib/game/battle/toss.ts).
  flyHulls(core, delta)
  // …and every hull settles onto the ground it stopped on (lib/game/hullLean.ts).
  leanHulls(core, delta)

  // **THE SCRIPT STEP IS OWED BY THE BATTLE, not by the beat that happened to
  // be running.** It used to be paid inside the `aftermath` branch alone, and
  // that is where the training ground stopped dead: TNT's fuse outlasts the
  // four seconds planting hands back, so the DOOR breaks inside the beat at the
  // END of the turn — which returns three branches above this one and never
  // reaches it — and then `focus` cleared the debt on the handover. Play:
  // "когда взрываю дверь — должна базука падать - щас нет." The crate the whole
  // rest of the tutorial waits on was being dropped on the floor.
  //
  // The exe owes no wait at all — `Object::RunScript` is the last thing the
  // break handler does (0x48d972). The wait is the remake's own pacing, so it
  // stays; what it must not do is depend on which mode the game is in.
  payScriptStep(core)
  // …and every pig that has entered another tile is asked about its drop
  // point, in every mode as the exe's world step asks (lib/game/battle/objectives.ts).
  watchObjectives(core)
}
