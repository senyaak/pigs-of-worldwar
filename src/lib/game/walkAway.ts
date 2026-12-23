// The beat at the END of a turn: the wait for everything to stop.
//
// A turn does not hand over the moment the clock stops. `Game::EndTurn`
// (0x494430) takes the camera off the pig, plays a sound, remembers the mode it
// came from and goes to **mode 13** (0x4944DA), the wait for everything to stop
// moving (0x4918EA, 0x495240). Nobody is driving in it, and the turn clock
// stands because `Game::EndTurn` raises its hold, `[game+0x4D8]` (0x4944B0):
// the mode holds nothing by its number. What 0x4900FF does for modes 11..16 is
// put off a run-out, so that a clock running out in one of them does not end
// the turn on the spot (`turns/clock-hold.md`).
//
// **THE MODES A TURN ENDS THROUGH**, `[game+0x510]`, in the exe's own words: the
// line each one's arm prints (`turns/mode-machine.md`; the exe's table of names,
// 0x4D72B0, is one off from the machine from 11 on).
//
// | mode | the exe's words | entered |
// | ---- | --------------- | ------- |
// | 11 | "Waiting for an animation to finish" (0x491838) | by a press whose clip runs (0x494584) |
// | 12 | "RUN AWAY!!! %d" (0x491879), WALK AWAY MODE in the table | never: nothing writes a 12 |
// | 13 | "Waiting for all objects to stop moving" (0x4918EA) | at the turn's end (0x4944DA), after a spent press's clip (0x494641), and by two beats of its own (0x495450, 0x4978CD) |
// | 14 | the same (0x4919BF) | after a dying pig was watched (0x4919B0) |
// | 15 | "Pig DYING" (0x491908) | by the pass over the hurt, on a dead pig (0x4977FC) |
// | 16 | "Pig damaged" (0x4919DD) | by the same pass, on a living one (0x497868) |
//
// The two beats are the settle beat of a drop point or a vehicle's way out
// (lib/game/battle/settleBeat.ts) and the sergeant's remark (lib/game/battle/sargeBeat.ts).
//
// No turn has a run-away phase: a pig that planted TNT runs in NORMAL MODE, on
// four seconds of the turn clock (lib/game/spend.ts). **`walkAway` in this code
// is the remake's own name for mode 13's wait**, not the exe's mode 12.
//
// The mode is also the one the ACTING pig leaves the water in by itself: every
// other pig swims ashore after six frames in it whatever the mode, that one only
// when the mode is 13 (0x47006d..0x470077). So the pig you were driving heads for
// dry land exactly when you stop driving it, which is what play remembers:
// "когда кончается ход — управление отключается и все кто в воде плывут к берегу
// ближайшим путём." The swim is lib/game/walkHome.ts's, which is told of the mode
// (`walkingAway`, lib/game/battle/wade.ts) and holds this wait for every pig in
// the water (`waiting`).
//
// Pure: a clock in, whether the wait is over out.

import { fromExeFrames } from './ballistics'
import { BEAT_QUIET_FRAMES } from './aftermath'

/**
 * The quiet the beat wants before the turn is handed on.
 *
 * Mode 13's wait, 0x495240, ends on the fifteen QUIET frames of `0x415420`
 * (`n = 15` at 0x4952BC, with `[game+0x518]` up; turns/aftermath.md) and has no
 * countdown of its own. `[game+0x4F0]` is not one: it is the wait a skill's
 * record carries, 400 hundredths on the two TNTs and zero on everything else
 * (0x4D7318), and it is spent as turn clock in NORMAL MODE (0x494598..0x494607;
 * lib/game/spend.ts). Fifteen frames at the battle's step are 0.6 s
 * (`scale/frame-rate.md`, 0x48F02B).
 */
export const WALK_AWAY_QUIET = fromExeFrames(BEAT_QUIET_FRAMES)

export interface WalkAway {
  /**
   * One step of the beat. True when it is over and the turn may be handed on.
   *
   * `busy` is whatever the battle is still waiting for — the same list the
   * beat after a blow waits on (lib/game/battle/waits.ts, `settling`).
   */
  update(delta: number, busy: boolean): boolean
  /**
   * End on a different quiet from here on. The wait reads `[game+0x518]` on
   * every frame (0x4952BC), so a flag raised mid-beat lengthens the rest of it
   * — the turn clock running out in a doused pilot's wade does that
   * (`turns/clock-hold.md`, 0x49004E; lib/game/battle/wade.ts).
   */
  settleOn(settle: number): void
  /** The quiet starts again from nought, the wait staying: its last hold has moved a
   * pig (0x495329..0x49533D; lib/game/battle/dropAndShove.ts). */
  again(): void
}

/**
 * Begin the beat.
 *
 * `settle` is the quiet it ends on: the wait asks for fifteen quiet frames when
 * `[game+0x518]` is up and ONE when it is down (0x4952BC, `turns/aftermath.md`).
 * The end of a turn is the fifteen (`WALK_AWAY_QUIET`); the mode 13 a
 * jetpack's pilot is in with the turn kept is the one (lib/game/battle/wade.ts).
 */
export function beginWalkAway(settle: number): WalkAway {
  /** The quiet the beat ends on, which `settleOn` may change mid-beat. */
  let ending = settle
  let quiet = settle
  return {
    update(delta, busy) {
      if (busy) {
        quiet = ending
        return false
      }
      quiet -= delta
      return quiet <= 0
    },
    settleOn(next) {
      // The quiet already counted still counts, against the new length.
      quiet += next - ending
      ending = next
    },
    again() {
      quiet = ending
    }
  }
}
