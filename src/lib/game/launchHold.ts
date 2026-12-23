// THE LAUNCH HOLD: while a shot leaves, its shooter is out of the world.
//
// `[exe]` Every fire arm that builds a projectile, except those of 35..38 and 50, writes
// 0x0A to the firer's count `[pig+0x1A2]` and sets bit 0 of a body's `[+0x44]`
// (0x47A241..0x47B796): the pig's own, or, for a mount's own gun, the MOUNT's
// (0x47B46D, 0x47B538, 0x47B603, 0x47B6CE, 0x47B788). SHOCKWAVE's writes 2 (0x47CCC8).
// The exceptions: 35..38 are laid and leave the pig in the world; 50 is the JETPACK,
// whose arm sets the bit with no count, for the whole ride (0x47C877;
// lib/game/jetpack.ts, `rides`).
//
// A body with the bit is a mover and a candidate of nothing (0x416867, 0x4171A8,
// 0x406A3F, 0x406AEA): not its own shot, not another's, not a blast, a crate or a pig in
// the air. Nothing on the way from a touch to its damage asks whose the shot is, so once
// the body is back an own shot hits like any other (`weapons/projectile-contacts.md`
// § Meeting its own shooter).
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
// Pure. The count is the exe's frames since the shot left, told by the same clock the
// shot's own frames are (lib/game/frameClock.ts): the engine's step is shorter than a
// frame, and the two have to end their tenth in the same one.

import { framesFlown } from './frameClock'
import type { Pig } from './game'
import type { Obstacle } from './obstacles'

/** The count a fire arm writes: 0x0A. */
export const LAUNCH_HOLD = 10

/** …and SHOCKWAVE's (0x47CCC8): enough for its own burst's one sweep. */
export const SHOCKWAVE_HOLD = 2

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
  /** …has been reached by a blast's sweep, a contact the end of the shot's next frame
   * hands over. */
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
  /** The seconds since the shot left, less the step being taken. */
  age: number
  /** How many frames the body is out for. */
  frames: number
  /** The body is back, but for the step being taken — or the coming one, between two. */
  over: boolean
}

export function createLaunchHolds(): LaunchHolds {
  const holds = new Map<Pig['id'], Hold>()
  /** The length of the step being taken, 0 between two. */
  let step = 0

  /** The step being taken is counted at its end; a blast in it comes after the count. */
  const swept = (hold: Hold): boolean => !hold.over && framesFlown(hold.age + step) < hold.frames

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
      holds.set(pig.id, { mount, age: 0, frames, over: false })
    },
    touched(owner) {
      const hold = of(owner)
      if (hold !== undefined) hold.over = true
    },
    reached(owner) {
      const hold = of(owner)
      if (hold !== undefined) hold.frames = Math.min(hold.frames, framesFlown(hold.age + step) + 1)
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
        hold.age += step
        if (hold.over || framesFlown(hold.age) >= hold.frames) holds.delete(id)
      }
      step = 0
    }
  }
}
