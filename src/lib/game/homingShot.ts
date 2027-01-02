// 34 HOMING MISSILE as the snapshot carries it: what the scene draws and the
// camera rides (lib/game/snapshot.ts `homing`).
//
// A flight like the guided missile's, whose velocity goes over in units a
// SECOND as a bullet's does, and whose fuse is what is left of the arming and
// the seek (lib/game/homing.ts) — or −1 once the water has put it out, as every
// doused flight's (lib/game/engine.ts `flightOf`). Its heading is its own yaw `[+0x94]`, which
// camera mode 0x0A turns by for a projectile subject (`weapons/missiles.md`
// § Camera mode 0x0A, 0x4A444F), as a heading of the remake's.
//
// Pure, game space (Y-down), like the rest of lib/game.

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { ARMING_FRAMES } from './homing'
import type { HomingState } from './homing'
import type { HomingShot } from './snapshot'
import { HOMING_SKILL, headingOfYaw } from './targeting'

export const homingShot = (one: HomingState['missile']): HomingShot | null =>
  one === null
    ? null
    : {
        id: 0,
        skill: HOMING_SKILL,
        fuse: one.sinking ? -1 : Math.max(0, (one.seeking ? 0 : ARMING_FRAMES) + one.fuse - one.timer) * FRAME_SECONDS,
        x: one.x,
        y: one.y,
        z: one.z,
        vx: fromExeSpeed(one.vx),
        vy: fromExeSpeed(one.vy),
        vz: fromExeSpeed(one.vz),
        // Doused, it sinks (lib/game/homing.ts `touch`, lib/game/waterSink.ts).
        sinking: one.sinking,
        alpha: one.alpha,
        heading: headingOfYaw(one.yaw)
      }
