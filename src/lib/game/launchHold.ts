// THE LAUNCH HOLD: while a shot leaves, its shooter is out of the world.
//
// `[exe]` Every fire arm that builds a projectile writes 0x0A to the firer's count
// `[pig+0x1A2]` and sets bit 0 of a body's `[+0x44]` (0x47A241..0x47B796): the
// pig's own, or, for a mount's own gun, the MOUNT's (0x47B46D, 0x47B538, 0x47B603,
// 0x47B6CE, 0x47B788). SHOCKWAVE's writes 2 (0x47CCC8). A body with the bit is a
// mover and a candidate of nothing (0x416867, 0x4171A8, 0x406A3F, 0x406AEA): not
// its own shot, not another's, not a blast, a crate or a pig in the air. Nothing on
// the way from a touch to its damage asks whose the shot is, so once the body is
// back an own shot hits like any other (`weapons/projectile-contacts.md` § Meeting
// its own shooter).
//
// It comes back (0x476CE0) at whichever is first:
//
// - the pig's update has counted ten down (0x46D17F..0x46D19A). It counts after the
//   physics step, so the shot's first ten steps pass the body and the eleventh meets it;
// - an owned shot TOUCHES anything, the ground, water or a blast's sphere among them
//   (0x43828C, 0x437869), handed over after the step that found it: the body is in
//   from the next step, and in for a blast that same touch sets off;
// - an owned shot is set off by hand (0x435E57), at once.
//
// It asks only whose the shot is, not which shot of its owner raised the hold.
//
// `[gap]` A pig that dies, or is lost off the map, inside the count keeps its bit up in
// the exe (states 1, 7 and 8, 0x476CE6..0x476CF3); nothing can hurt it in that time.
//
// Pure. The counts are the exe's frames and are kept in seconds, since the engine's own
// step is shorter than a frame (lib/game/engine.ts, `STEP_SECONDS`).

import { fromExeFrames } from './ballistics'
import type { Pig } from './game'
import type { Obstacle } from './obstacles'

/** The count a fire arm writes: 0x0A. */
export const LAUNCH_HOLD = 10

/** …and SHOCKWAVE's (0x47CCC8): enough for its own burst's one sweep. */
export const SHOCKWAVE_HOLD = 2

/** A sum of steps may land a hair short of a whole frame. */
const ON_THE_FRAME = 1e-9

/** Whom a hold keeps out of a physics step: what a flying thing asks of the pigs it
 * could meet (lib/game/bodyTouch.ts, `bodied`). */
export interface Held {
  /** Whether this pig's own body is out of the step being taken. */
  passes(pig: Pick<Pig, 'id'>): boolean
}

export interface LaunchHolds extends Held {
  /** `pig` has fired: its body, or the box of the `mount` whose own gun it was, is out.
   * A burst's every round calls it, and so renews the count. */
  raise(pig: Pick<Pig, 'id'>, mount?: Obstacle['id'], frames?: number): void
  /** A shot of this pig's has touched something in the step being taken. Nobody's shot
   * ends nothing. */
  touched(owner: Pig['id'] | undefined): void
  /** …has been reached by a blast's sweep, a contact the next step's end hands over. */
  reached(owner: Pig['id'] | undefined): void
  /** …was set off by its owner's press. */
  setOff(owner: Pig['id'] | undefined): void
  /** …and whether this mount's box is out of the step being taken. */
  passesMount(id: Obstacle['id']): boolean
  /** Whether a BLAST going off now misses this pig: it sweeps after the step's touches
   * and counts, so the body may be back for it already. */
  misses(pig: Pick<Pig, 'id'>): boolean
  /** …and this mount. */
  missesMount(id: Obstacle['id']): boolean
  /** The projectiles are about to take a step of so many seconds… */
  begin(delta: number): void
  /** …and everything that moves has: the counts go down. */
  end(): void
}

interface Hold {
  mount: Obstacle['id'] | undefined
  /** The seconds left, the step being taken among them. */
  left: number
  /** The body is back, but for the step being taken — or the coming one, between two. */
  over: boolean
}

export function createLaunchHolds(): LaunchHolds {
  const holds = new Map<Pig['id'], Hold>()
  /** The length of the step being taken, 0 between two. */
  let step = 0

  /** The step being taken is counted at its end; a blast in it comes after the count. */
  const swept = (hold: Hold): boolean => !hold.over && hold.left - step > ON_THE_FRAME

  const mountHold = (id: Obstacle['id']): Hold | undefined => {
    for (const hold of holds.values()) if (hold.mount === id) return hold
    return undefined
  }

  const own = (pig: Pick<Pig, 'id'>): Hold | undefined => {
    const hold = holds.get(pig.id)
    return hold?.mount === undefined ? hold : undefined
  }

  const of = (owner: Pig['id'] | undefined): Hold | undefined => (owner === undefined ? undefined : holds.get(owner))

  return {
    raise(pig, mount, frames = LAUNCH_HOLD) {
      holds.set(pig.id, { mount, left: fromExeFrames(frames), over: false })
    },
    touched(owner) {
      const hold = of(owner)
      if (hold !== undefined) hold.over = true
    },
    reached(owner) {
      const hold = of(owner)
      if (hold !== undefined) hold.left = Math.min(hold.left, step + fromExeFrames(1))
    },
    setOff(owner) {
      if (owner !== undefined) holds.delete(owner)
    },
    passes: (pig) => own(pig) !== undefined,
    passesMount: (id) => mountHold(id) !== undefined,
    misses(pig) {
      const hold = own(pig)
      return hold !== undefined && swept(hold)
    },
    missesMount(id) {
      const hold = mountHold(id)
      return hold !== undefined && swept(hold)
    },
    begin(delta) {
      step = delta
    },
    end() {
      for (const [id, hold] of holds) {
        hold.left -= step
        if (hold.over || hold.left <= ON_THE_FRAME) holds.delete(id)
      }
      step = 0
    }
  }
}
