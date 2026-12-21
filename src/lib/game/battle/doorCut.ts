// A DOOR CLIP CUT SHORT: the pig hurt while it climbs in or out, the press that
// comes in the step after a blast swept it, and the climb another pig's plain
// landing throws (`objects/climb-hit.md`, `objects/climb-thrown.md` in the
// disasm repo; docs/facts/doors.md).

import { FRAME_SECONDS } from '../ballistics'
import { ClockHold } from '../clockHold'
import { handling } from '../events'
import type { Pig } from '../game'
import { ANIM } from '../locomotion'
import { ActionPress, isCall } from './actionKey'
import type { BattleCore } from './core'
import { climbInto, doorShot } from './doors'
import { fling } from './flight'

/**
 * **Whether this pig's body is out of the physics for its climb in**: the IN arm
 * raises `[body+0x44]` bit 0 as its last write (building 0x46A3F4, vehicle
 * 0x46A0ED) and the clip's end keeps it up (0x47CB70), so a blast's sweep never
 * finds it (0x406A3F, 0x416867; `objects/climb-hit.md` § When the arm can run).
 * A thrown climb is back in the physics: 0x470C70 clears the bit (0x470D09).
 */
export const climbingIn = (core: BattleCore, pig: Pig): boolean =>
  core.state.climbing === pig && !core.state.climbThrown

/** The flying state with nothing in it: 0x470C70 writes no velocity
 * (0x470C70..0x470D0E), and the IN arm stilled the body (0x46A264), so the pig
 * drops from where it is, in clip 0x26 (0x470CF5). */
const dropInPlace = (core: BattleCore, acting: Pig): void => {
  // The door's clip gives way to the tumbling one at once (0x471EF0 at
  // 0x470CF5), whichever beat dresses the pig next.
  core.anim.setClip(acting, ANIM.EJECTED)
  fling(core, acting, { vx: 0, vy: 0, vz: 0 }, true)
}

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
  state.climbing = null
  state.climbingInto = null
  state.climbThrown = false
  state.leaving = null
  state.carry = null
  state.doorstep = null
  doorShot(core, acting)
  dropInPlace(core, acting)
}

/**
 * **A climb in thrown by another pig's plain landing**: `Pig::Land` runs 0x47D800
 * (0x470B20), which sends a climber in state 0 with bit 0 up to 0x470C70, both
 * its sweeps finding nothing (0x47D96A, 0x47D9CD, 0x47D9E6). The climb goes on:
 * `[pig+0x2FC]`, the skill and the list are left as they were, and the pig goes
 * in after it has landed and got up (`objects/climb-thrown.md` § The throw).
 * Not a pig climbing out of a building into a vehicle, whose state 4 the walk
 * skips (0x47D857..0x47D89B).
 */
const throwClimber = (core: BattleCore, acting: Pig): void => {
  const { state } = core
  state.climbThrown = true
  state.carry = null
  dropInPlace(core, acting)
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
  if (state.climbing !== null || state.leaving !== null || state.carry !== null) return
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
  const { game, indoors, state } = core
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
        if (pig !== acting.id) return
        const leaving = state.leaving !== null && state.leaving.pig === acting
        if (state.climbing === acting || leaving) cutDoorClip(core, acting)
      },
      // Another pig's plain landing, `Pig::Land`'s, while the acting pig climbs in
      // on foot.
      landed: ({ pig }) => {
        const acting = game.currentPig
        if (pig === acting.id || !climbingIn(core, acting)) return
        if (indoors.inside(acting) !== null) return
        throwClimber(core, acting)
      }
    })
  )
}
