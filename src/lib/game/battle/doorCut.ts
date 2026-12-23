// A DOOR CLIP CUT SHORT: the pig hurt while it climbs in or out, and the press that
// comes in the step after a blast swept it (`objects/climb-hit.md` in the disasm repo;
// docs/facts/doors.md). A climb thrown by another pig's landing goes on, and is
// lib/game/battle/dropAndShove.ts's.

import { FRAME_SECONDS } from '../ballistics'
import { ClockHold } from '../clockHold'
import { handling } from '../events'
import type { Pig } from '../game'
import { ActionPress, isCall } from './actionKey'
import type { BattleCore } from './core'
import { dropDoorClip, inTheDoor } from './doorClip'
import { climbInto, doorShot } from './doors'
import { motionOf, tumbleInPlace } from './flight'
import { doorPlaying } from './waits'

/**
 * **A pig hurt in the middle of its door clip**, in or out: `Pig::TakeDamage`'s
 * arm for 60 and 61 (0x467BAA..0x467BD1). It shoots the door's skill, whose
 * toggle takes its OUT half and whose tail puts the skill away (0x467BBE,
 * 0x47CB13..0x47CB56, 0x4944F0), and puts the pig in the flying state
 * (0x467BD1 → 0x470C70). It takes nobody off a list: no remover is on its way
 * (`callers 43F880`, `callers 49A3D0`), so a pig cut on its way IN stays on the
 * mount's list, counted and holding it, an exe defect (docs/facts/exe-fixes.md).
 * One cut on its way OUT is off already: the OUT arms unlist it on their first
 * frame (0x46A217, 0x469F10).
 */
export const cutDoorClip = (core: BattleCore, acting: Pig): void => {
  const { state } = core
  dropDoorClip(state)
  doorShot(core, acting)
  // The IN arm stilled the body (0x46A264), so the pig drops from where it is.
  tumbleInPlace(core, acting, { vx: 0, vy: 0, vz: 0 })
}

/**
 * **A door press in the step after a blast swept the acting pig.** The blast's
 * contact is queued in the step it goes off and delivered by the next step's
 * physics pump, after that step's game logic (0x40A296, 0x4A8955 before
 * 0x4A8982): so a press read in that logic is taken, the climb starts, and the
 * blast's damage lands in the middle of it — the cut above, and the push lost to
 * the IN arm's stilling (`objects/climb-hit.md` § The press the step after the
 * blast is taken). The remake hurts at the sweep, so the press is what waits:
 * for one exe step after it, a door press is still taken, and cut at once.
 * Asked before the beat after a blow, which would swallow it.
 */
export const doorAfterBlow = (core: BattleCore, acting: Pig, delta: number): void => {
  const { indoors, state } = core
  if (state.blowInFlight <= 0) return
  state.blowInFlight -= delta
  if (state.blowInFlight < 0) {
    state.blowInFlight = 0
    return
  }
  if (state.actionRequested !== ActionPress.DoorOrPutAway) return
  if (doorPlaying(core)) return
  if (indoors.inside(acting) !== null || isCall(acting.holding)) return
  const doorway = indoors.reachable(acting)
  if (doorway === null) return
  state.actionRequested = null
  // The door empties the hands first (0x49298C, 0x492F61).
  acting.holding = null
  climbInto(core, acting, doorway)
  cutDoorClip(core, acting)
  // …and the hurt that cut it is the acting pig's blow, cause 0: `Game::EndTurn`
  // after the arm (0x467C56), which raises the clock's hold (0x4944B0) over the
  // one the arm's shot let go.
  state.clockHold = ClockHold.Up
}

/** What the door hears on the battle's bus. */
export const listenDoorCut = (core: BattleCore): void => {
  const { ejects, game, state } = core
  core.bus.on(
    handling({
      // A blast's sweep reaching the acting pig: its damage is on its way for
      // one exe step (`doorAfterBlow`).
      damaged: ({ pig, swept }) => {
        if (swept === true && pig === game.currentPig.id) state.blowInFlight = FRAME_SECONDS
      },
      // Any hurt but one of 0 reaching the acting pig in its door clip runs the
      // arm (0x467B7F, 0x467B91..0x467B9A), whatever its cause.
      hurt: ({ pig }) => {
        const acting = game.currentPig
        if (pig === acting.id) {
          if (inTheDoor(state, acting)) cutDoorClip(core, acting)
          return
        }
        // …and so does one reaching a pig thrown out of its climb into the vehicle
        // somebody else drives, back in the physics and in its clip yet.
        const climber = ejects.cutThrown(pig)
        if (climber !== null) tumbleInPlace(core, climber, motionOf(core, climber))
      }
    })
  )
}
