// THE JETPACK PILOT'S MODE 13 with the turn kept: a jetpack the water put out
// drops its pilot in, and a pilot that LET GO comes down on dry ground. Nobody
// drives until the pig is the player's again (`weapons/jetpack-doused.md`
// § The turn comes back in the water; `weapons/jetpack-let-go.md` § The turn).
//
// The press has already put the game into mode 13, the wait for everything to
// stop (0x494641; lib/game/walkAway.ts), and the douse keeps it there with no
// `Game::EndTurn` (0x437D89..0x437E58). In mode 13 the pad does nothing
// (0x495283 → 0x4947F0 returns at 0x49518A).
//
// - **The doused pilot lands in the water and is handed back there.** The
//   impact handler's water arm settles it with argument 1 (0x470FBE..0x470FC2),
//   and the settle's arm for that, on a water tile with 50 JETPACK in hand and
//   `[game+0x518]` down, calls 0x494570 itself (0x4714B4..0x4714E0): NORMAL
//   MODE on the same pig, the camera on it (0x494729). Nothing walks it out —
//   `Pig::MakeForShore` runs for the acting pig only in mode 13 (0x470072) —
//   so the player has it in the water, where the water bites it twice a frame
//   (0x470101..0x47011C, lib/game/drowning.ts), FIRE does nothing (0x467A88,
//   lib/game/battle/firing.ts) and the skill menu does not open (0x468B90 at
//   0x492A29, `turns/kept-turn.md`).
// - **On dry ground nothing is called** (the settle's dry path 0x4714E7, the
//   canopy's 0x4717D0), and mode 13's wait hands the pig back once everything
//   is still: ONE quiet frame with `[game+0x518]` down (0x4952BC..0x4952D3),
//   then 0x494570 takes 0x494729.
//
// The turn clock runs through it, from the douse on, the pack's sinking
// included (`turns/clock-hold.md`): mode 13 holds the clock only while
// `[game+0x4D8]` is up (0x48FEE1), and `Pig::Shoot` let that go at the launch
// for skill 50 (0x479FAF). If it runs out before the pilot is down, the mode
// stays 13 with `[game+0x518]` up (0x49004E, 0x4901D8): the landing's arm is
// skipped (0x4714CC), the pilot makes for the nearest shore by itself after
// five frames in the water (0x470072 → 0x472DD0) — the end-of-turn beat's own
// swim (lib/game/walkAway.ts) — the wait asks the end of a turn's fifteen
// frames (0x4952BC), and the turn passes (0x494676 → 0x497760).

import { FRAME_SECONDS } from '../ballistics'
import type { Pig } from '../game'
import { HANDBACK_ROW } from '../handRow'
import { isDead } from '../health'
import { amountOf } from '../inventory'
import { inWater } from '../locomotion'
import { SKILL } from '../skills'
import { WALK_AWAY_QUIET, beginWalkAway } from '../walkAway'
import type { BattleCore } from './core'
import { stillToMove } from './dropAndShove'
import type { BattleState } from './state'
import { flyOn } from './flight'
import { footingAt } from './handover'
import { syncRider } from './ride'
import { clockHeld, endTurnBeat, runClock } from './turnEnd'
import { settling } from './waits'

/** The one quiet frame the wait asks for with `[game+0x518]` down (0x4952BC). */
export const WADE_QUIET = FRAME_SECONDS

/** Whether the game is in mode 13 — at the end of a turn, in the wade or in a
 * settle beat (lib/game/battle/settleBeat.ts). The drowning's
 * doubled bite and the walk home both ask it (lib/game/drowning.ts, lib/game/walkHome.ts). */
export const walkingAway = (state: BattleState): boolean =>
  state.walkAway !== null || state.wade !== null || state.settle !== null

/**
 * The pack is out and its pilot thrown (`pilotDoused`, lib/game/jetpack.ts),
 * or a let-go pilot is down on dry ground (`pilotLanded`) or off its canopy
 * and falling (`pilotFallen`): the wade begins,
 * and lasts until the doused pilot lands in the water (`wadeBeat`) or the wait
 * hands the pig back. Neither calls `Game::EndTurn` (0x437E58; 0x4717D0 calls
 * no turn routine) and
 * the press spent nothing (lib/game/spend.ts), so the turn is kept — unless
 * the clock already ran out under the ride, which spent it: then the wait
 * passes the turn (0x47721A..0x477222, 0x494676), which is the spent turn's
 * own beat (lib/game/battle/turnEnd.ts `spentBeat`). Only the acting pig ever
 * rides the pack — the jetpack is reset at every handover.
 */
export const beginWade = (core: BattleCore, pig: Pig['id']): void => {
  const { game, query, anim, drowning, walkHome, everyone, emit, state } = core
  if (pig !== game.currentPig.id) {
    console.warn(`a jetpack's pilot ${pig} is not the acting pig ${game.currentPig.id}`)
    return
  }
  if (state.spent) return
  // Mode 13 holds nobody at the line (`terrain/boundary.md`).
  state.loco.heldAtLimit = false
  state.wade = beginWalkAway(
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

/**
 * 0x494729, NORMAL MODE on the same pig with the camera on it (0x494729..0x49475E),
 * and the arm the jetpack's press flag adds there, still up at every pilot's
 * handback (`turns/press-flag.md` § The jetpack's pilot): mode 4's row stamped
 * the blade row (0x49476C, `weapons/fire/weapon-in-hand-stamp.md`), and the
 * skill put away when no rounds of it are left (0x494781..0x494794) — with
 * jetpacks left it stays in hand.
 *
 * **Whatever the pack is still doing.** Down in water the pilot is handed back
 * with the abandoned pack flying on (`weapons/jetpack-let-go.md` § The turn,
 * 0x477235) or the doused one still sinking (`weapons/jetpack-doused.md`
 * § The turn comes back in the water): normal mode holds the pig for neither,
 * so the shot's sequence lets go of it here (lib/game/attack.ts `release`),
 * and the pack holds only the waits, through `settling`. The let-go pack's
 * burst is no pilot's and ends nothing (0x434F81 asks for the acting pilot on
 * it, lib/game/jetpack.ts `end`).
 */
export const handBack = (core: BattleCore): void => {
  const { game, attack, emit, state } = core
  const acting = game.currentPig
  attack.release()
  state.loco = footingAt(core, acting)
  state.handRow = HANDBACK_ROW
  if (acting.holding !== null && amountOf(acting.carrying, acting.holding) === 0) acting.holding = null
  emit({ kind: 'cameraReset' })
}

/**
 * A let-go pilot is down (`pilotLanded`, lib/game/jetpack.ts). In water the
 * landing calls 0x494570 itself (0x477208..0x477235): the pig is handed back
 * at once, standing in the water. On dry ground it calls nothing, and mode
 * 13's wait does it once everything is still — the wade (`beginWade`). A turn
 * the clock already spent is passed instead (`beginWade`).
 */
export const pilotDown = (core: BattleCore, pig: Pig['id'], wet: boolean): void => {
  const { game, state } = core
  if (!wet) {
    beginWade(core, pig)
    return
  }
  if (pig !== game.currentPig.id) {
    console.warn(`a jetpack's pilot ${pig} is not the acting pig ${game.currentPig.id}`)
    return
  }
  if (state.spent) return
  handBack(core)
}

/** The wade, while it runs; true while it has the frame. */
export const wadeBeat = (core: BattleCore, delta: number): boolean => {
  const { game, query, attack, state } = core
  const wade = state.wade
  if (wade === null) return false
  const acting = game.currentPig
  // Drowned for want of a shore, or killed: the death hands the turn on
  // (0x4731FA → 0x494430), which is the clock's beat to see
  // (lib/game/battle/turnEnd.ts).
  if (isDead(acting)) {
    state.wade = null
    return false
  }
  // The controls are off: the pad steers nothing the pilot holds (0x49518A).
  state.jumpRequested = false
  attack.swallow()
  // The pilot's fall is a flight like any thrown pig's (lib/game/battle/flight.ts),
  // and the jetpack has let go of it.
  syncRider(core)
  // The clock runs on, and running out turns this beat into the end of the
  // turn: the same walk, now ending on the end of a turn's quiet. The exe's
  // clock is the mode machine's head, before the mode's own arm (0x48FEAE).
  // Mode 13's one hold is `[game+0x4D8]` (0x48FEE1), and the launch let it
  // go (0x479FAF): nothing holds it here from the douse on, though the shot
  // is still `busy` until the pilot is handed back (`handBack`).
  if (runClock(core, delta, clockHeld(core))) {
    state.wade = null
    wade.settleOn(WALK_AWAY_QUIET)
    endTurnBeat(core, wade)
    return true
  }
  const done = wade.update(delta, settling(core) || state.pending.length > 0)
  const aloft = state.loco.airborne !== null
  flyOn(core, delta)
  // The swim moves the pig itself, so what the scene draws it from follows.
  if (state.loco.airborne === null) {
    state.loco.x = acting.position.x
    state.loco.y = acting.position.y
    state.loco.z = acting.position.z
    state.loco.heading = acting.heading
  }
  state.loco.swimming = inWater(query, state.loco.x, state.loco.z, state.loco.y)
  // The shot is over once the pack has gone, or once the pig is handed back
  // (`handBack`), whichever comes first (lib/game/attack.ts).
  attack.settled()
  // **A FLIGHT THAT ENDS IN THE WATER WITH 50 IN HAND HANDS THE PIG BACK**
  // there and then: the impact handler's water arm settles the pilot with
  // argument 1 (0x470FBE..0x470FC2), and the settle's arm, on a water tile,
  // with skill 50 in hand (0x4714B4) and `[game+0x518]` down — the clock has
  // not run out, or this beat would be the end of the turn's by now —
  // clears `[game+0x517]` and calls 0x494570 (0x4714D4..0x4714E0), which
  // takes 0x494729 (`weapons/jetpack-doused.md` § The turn comes back in the
  // water). The pilot stands in the water, nobody walking it out.
  if (aloft && state.loco.airborne === null && state.loco.swimming && acting.holding === SKILL.JETPACK) {
    state.wade = null
    handBack(core)
    return true
  }
  if (done && stillToMove(core)) {
    wade.again()
  } else if (done) {
    state.wade = null
    handBack(core)
  }
  return true
}
