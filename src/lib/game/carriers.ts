// EVERY PROJECTILE AS WHAT CARRIES AN EFFECT (lib/game/projectileEffects.ts): the
// rounds, the lobs, the two missiles and the jetpack's pack, each kept by its own
// module, put in one shape.
//
// The effect stands on the projectile's body, whose centre a lob's own place is not
// (lib/game/shellShove.ts, `bodyCentre`; `weapons/fire/grenade-centre.md`).
//
// A round and a lob fly each frame's straight line in the battle's finer steps
// (lib/game/roundFlight.ts, lib/game/lobFlight.ts), so one is most often drawn part of
// the way into a frame. The exe has only the frames' ends, and there is where its
// effects are put: that far back along the line. The missiles and the pack move whole
// frames.
//
// Pure, game space (Y-down).

import { FRAME_SECONDS } from './ballistics'
import { lobOf } from './grenade'
import type { Lobbed } from './grenade'
import { framesFlown } from './frameClock'
import { GUIDED_KIND } from './guided'
import type { GuidedState } from './guided'
import { ARMING_FRAMES, HOMING_KIND } from './homing'
import type { HomingState } from './homing'
import { JETPACK_KIND } from './jetpack'
import type { JetpackState } from './jetpack'
import type { Point } from './pose'
import { projectileOf } from './projectile'
import type { Shot } from './projectile'
import type { Carrier } from './projectileEffects'
import { bodyCentre } from './shellShove'
import { lobTrail, trailOf } from './trailMap'
import { SINK_FRAMES } from './waterSink'

/** A round's arming frames, its row's `+0x14`: none for every fired round, the
 * guided missile's among them (`weapons/fire/round-trails.md`). */
const ROUND_ARMING = 0

/** A velocity a second as a distance a frame. */
const aFrame = (one: { vx: number; vy: number; vz: number }): Point => ({
  x: one.vx * FRAME_SECONDS,
  y: one.vy * FRAME_SECONDS,
  z: one.vz * FRAME_SECONDS
})

/** How far off a frame's end a round's age may sit and still count as on it
 * (lib/game/roundFlight.ts, `flyFrames`). */
const ON_THE_FRAME = 1e-9

/** What one that flies between frames' ends is at the last of them, `frames` ended of
 * the `age` it has reached. */
const atFrameEnd = (at: Point, velocity: Point, age: number, frames: number): Pick<Carrier, 'at' | 'velocity' | 'frames'> => {
  const past = Math.max(0, age - frames)
  return {
    at: { x: at.x - velocity.x * past, y: at.y - velocity.y * past, z: at.z - velocity.z * past },
    velocity,
    frames
  }
}

/** A gun's round. */
export function roundCarrier(shot: Shot): Carrier {
  const row = projectileOf(shot.skill)
  if (row === null) throw new Error(`a round of skill ${shot.skill} is not a gun's`)
  const { x, y, z } = shot
  return {
    key: shot,
    kind: row.kind,
    trail: trailOf(row.kind),
    ...atFrameEnd({ x, y, z }, aFrame(shot), shot.age, Math.floor(shot.age + ON_THE_FRAME)),
    arming: ROUND_ARMING,
    sinking: shot.sink !== null
  }
}

/** A lob: thrown, laid, dropped or let go by a burst. */
export function lobCarrier(shot: Lobbed): Carrier {
  const row = lobOf(shot.skill)
  if (row === null) throw new Error(`a lob of skill ${shot.skill} has no row`)
  const { x, y, z } = bodyCentre(shot, row.kind)
  return {
    key: shot,
    kind: row.kind,
    trail: lobTrail(shot.skill, row.kind),
    ...atFrameEnd({ x, y, z }, aFrame(shot), shot.age / FRAME_SECONDS, framesFlown(shot.age)),
    arming: row.arming,
    sinking: shot.sink !== null
  }
}

/** One that moves whole frames, `frames` of them so far. */
const wholeFrames = (
  one: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  frames: number
): Pick<Carrier, 'at' | 'velocity' | 'frames'> => ({
  at: { x: one.x, y: one.y, z: one.z },
  velocity: { x: one.vx, y: one.vy, z: one.vz },
  frames
})

/** 16 GUIDED MISSILE, or none. */
export const guidedCarrier = (one: GuidedState['missile']): Carrier[] =>
  one === null
    ? []
    : [{ key: 'guided', kind: GUIDED_KIND, trail: trailOf(GUIDED_KIND), ...wholeFrames(one, one.timer), arming: ROUND_ARMING, sinking: one.sinking }]

/** 34 HOMING MISSILE, or none. */
export const homingCarrier = (one: HomingState['missile']): Carrier[] =>
  one === null
    ? []
    : [{ key: 'homing', kind: HOMING_KIND, trail: trailOf(HOMING_KIND), ...wholeFrames(one, one.age), arming: ARMING_FRAMES, sinking: one.sinking }]

/** 50 JETPACK's pack, or none. Its age stops at the douse, whose own frame has taken
 * the first of the sink's. */
export const packCarrier = (one: JetpackState['pack']): Carrier[] =>
  one === null
    ? []
    : [
        {
          key: 'pack',
          kind: JETPACK_KIND,
          trail: trailOf(JETPACK_KIND),
          ...wholeFrames(one, one.age + (one.doused ? SINK_FRAMES - 1 - one.sinking : 0)),
          arming: 0,
          sinking: one.doused
        }
      ]
