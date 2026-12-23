// THE SETTLE BEAT, 0x495420: mode 13 with the turn kept. Nobody drives until
// everything is still; then the pig is the player's again. Three things open it:
// a pig's crate or medal made at its drop point, a pig out of a vehicle on dry
// ground, and a pig dropped or shoved by a plain landing or by a way out of a
// building (lib/game/battle/dropAndShove.ts).
//
// **THE DROP POINT.** From the frame the pickup is made until it is down.
// Both move-to-objective arms call the settle beat 0x495420 once their pickup
// is made (0x4A7A2E, 0x4A7C72; `script/move-to-objective.md`). Below mode 11 —
// the turn being played — it puts the game in mode 13 with
// `[game+0x517]` up and `[game+0x516]`, `[game+0x518]` down (0x495437..0x495450;
// `weapons/fire/empty-hand-camera.md`, the row for 0x464BBD). In mode 11 or 12
// it only raises `[game+0x517]`, and in 13 or above it does nothing
// (0x495426..0x49545B; `turns/crate-turn-camera.md` § The settle beat changes no
// camera): the beat that stands carries on, and holds on the same countdown.
//
// Mode 13's wait 0x495288 holds while `[0x537FC0]` is up, which the pickup's
// count raises on each of its fifty frames (lib/game/crateCountdown.ts), and
// while the crate is still coming down (`settling`). Then, `[game+0x518]` being
// down, it asks ONE quiet frame (0x4952BC), lowers `[game+0x517]` (0x495316) and
// calls 0x494570, which falls to 0x494729: normal mode on the same pig, the
// camera on it in mode 4 (0x49474F, 0x49475E). The pad does nothing in mode 13
// (0x495283 → 0x4947F0, which returns at 0x49518A), and the turn clock holds in
// it only while `[game+0x4D8]` is up (0x48FEE1), which the arm raised beside the
// pickup (lib/game/crateClock.ts).
//
// **THE WAY OUT OF A VEHICLE** (`turns/run-away-modes.md` § The door button). The
// toggle at the clip's end calls the beat whatever 0x47D800 answers
// (0x47CA95..0x47CAA0), unless the pig stands on a water tile
// (0x47CA79..0x47CA93). The clip is mode 11, so the call only raises
// `[game+0x517]` (`BattleState.settleOwed`), and mode 13 opens as it ends
// (0x494632..0x494641). With nothing about, that is one quiet frame. With a
// charge planted (lib/game/spend.ts) the wait holds for it (0x49529B →
// 0x436DD0), its fuse outlasts the four seconds, the clock runs out in here, and
// the beat is the end of the turn's.
//
// **A PLAIN LANDING, AND A WAY OUT OF A BUILDING**: only when 0x47D800 has moved a
// pig (0x470B25..0x470B2F, 0x47CB43..0x47CB51). It is the wait's own last test too
// (0x49530B), so the beat ends on the first walk that moves nobody.
//
// The beat itself changes no camera. The count's own turn of the camera to the
// crate (0x464BB0..0x464BBD) is senyaak/pigs-of-worldwar#1185's and not built:
// the view stays where it was, on the pig.

import { isDead } from '../health'
import { inWater } from '../locomotion'
import { WALK_AWAY_QUIET, beginWalkAway } from '../walkAway'
import type { BattleCore } from './core'
import { standIdle } from './dress'
import { stillToMove } from './dropAndShove'
import { flyOn, wallThrow } from './flight'
import { restHands } from './hands'
import { footingAt } from './handover'
import { belowEleven } from './normalMode'
import { dryInside } from './swimmer'
import { clockHeld, endTurnBeat, runClock } from './turnEnd'
import { letBlowGo } from './vehicleBlow'
import { WADE_QUIET } from './wade'
import { doorPlaying, settling } from './waits'

/** 0x495420: mode 13, the turn kept, on the one quiet frame of `[game+0x518]`
 * down — only from the turn being played, or, raised in a door's clip, once that
 * is over (0x49542B..0x49545B). */
export const beginSettle = (core: BattleCore): void => {
  const { query, anim, drowning, walkHome, everyone, emit, state } = core
  if (doorPlaying(core)) {
    state.settleOwed = true
    return
  }
  if (!belowEleven(core)) return
  // Mode 13 holds nobody at the line (`terrain/boundary.md`).
  state.loco.heldAtLimit = false
  state.settle = beginWalkAway(
    {
      pigs: everyone,
      query,
      soaked: drowning.soaked,
      outside: walkHome.outside,
      riding: core.indoors.holdsBody,
      wear: (one, clip) => anim.setClip(one, clip),
      emit
    },
    WADE_QUIET
  )
}

/** The settle beat, while it runs; true while it has the frame. */
export const settleBeat = (core: BattleCore, delta: number): boolean => {
  const { game, query, attack, emit, state } = core
  // Mode 11's exit, 0x494570: `[game+0x517]` up gives mode 13.
  if (state.settleOwed && !doorPlaying(core)) {
    state.settleOwed = false
    beginSettle(core)
  }
  const settle = state.settle
  if (settle === null) return false
  const acting = game.currentPig
  // A death hands the turn on (0x494430), which is the clock's beat to see
  // (lib/game/battle/turnEnd.ts).
  if (isDead(acting)) {
    state.settle = null
    return false
  }
  // The controls are off: the pad steers nothing (0x49518A).
  state.jumpRequested = false
  state.actionRequested = null
  attack.swallow()
  // The clock is the mode machine's head, before the mode's own arm (0x48FEAE):
  // run out — the hold let go, the crate down — it turns this beat into the end
  // of the turn, on the end of a turn's quiet (0x49004E, 0x4901D8).
  if (runClock(core, delta, clockHeld(core))) {
    state.settle = null
    settle.settleOn(WALK_AWAY_QUIET)
    endTurnBeat(core, settle)
    return true
  }
  const done = settle.update(delta, settling(core) || state.pending.length > 0)
  // A pig a vehicle set down on a wall tile is hopped off it in here: its own
  // update runs in every mode (0x46D8A9).
  if (!wallThrow(core, delta)) flyOn(core, delta)
  // A swim for the shore moves the pig itself, so what the scene draws it from
  // follows.
  if (state.loco.airborne === null) {
    state.loco.x = acting.position.x
    state.loco.y = acting.position.y
    state.loco.z = acting.position.z
    state.loco.heading = acting.heading
  }
  state.loco.swimming = inWater(query, state.loco.x, state.loco.z, state.loco.y)
  if (core.indoors.holdsBody(acting)) dryInside(state.loco)
  // The pig stands about through the beat, as the standing state has it in mode
  // 13: the whistle's three passes, then the idle picker (0x46F3A6..0x46F4C7).
  // Not in the air, which the flight owns, nor in the water, the swim's.
  if (state.loco.airborne === null && !state.loco.swimming) standIdle(core, acting)
  // …with its weapon in its hand, into the water and out of it too.
  restHands(core, acting, delta)
  if (done && stillToMove(core)) {
    settle.again()
  } else if (done) {
    // 0x494729: normal mode on the same pig, the camera on it, and a computer's
    // blow from a vehicle let go of.
    state.settle = null
    letBlowGo(core)
    state.loco = footingAt(core, acting)
    emit({ kind: 'cameraReset' })
  }
  return true
}
