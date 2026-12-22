// A BREAKABLE'S BOX as a body that moves: how it stands when it is knocked loose,
// and where the collision world has it once it has turned.
//
// The collision world's boxes stand upright, turned about the vertical, and may
// lean from there (lib/game/obstacles.ts, `Obstacle.tilt`). A piece in the air is
// turned any way at all. A box has no front, so the one of its three axes nearest
// the vertical is taken as its upright one: whichever way the piece lies, what is
// filed is a box standing on a side and leaning less than half a right angle or so
// from it, and its top is the face that is up.
//
// Pure, game space, Y-down, world units one to one.

import type { MapObject } from '../formats/pog'
import { boxOf } from './obstacles'
import type { Obstacle, ObstacleField, ObstaclePose } from './obstacles'
import type { Oriented, Vec } from './orientedBox'
import { exeBox } from './projectileBody'
import { propBoxAt } from './propBody'
import type { PropPose } from './propBody'
import { aboutY, multiply } from './quaternion'
import type { Quat } from './quaternion'
import { isTilted, tiltRadians } from './ramps'
import type { Target } from './targets'

/** Half the plank a tilted piece's box is: 16 through (0x4AAED8..0x4AAF3E). */
const PLANK_HALF = 8

/** A turn about a piece's own z. */
const aboutZ = (radians: number): Quat => ({ x: 0, y: 0, z: Math.sin(radians / 2), w: Math.cos(radians / 2) })

/**
 * **The body a map's record was placed with**: where it stands, how it is turned —
 * as its art is, the one 3×3 (three/props.ts) — and its box's half-extents.
 *
 * A TILTED piece, a ramp, a step or a roof, is turned about its own z as well, and
 * its box is the exe's: a plank 16 through the slope's plane, as long along the
 * slope as the piece is wide and the other way about (`objects/ramps.md` § The
 * tilted piece's box). At rest it is still the remake's sloped stand-in (#393).
 */
export function placedBody(object: MapObject): { at: PropPose; half: Oriented['half'] } {
  const box = boxOf(object)
  const at = { x: box.x, y: (box.top + box.bottom) / 2, z: box.z }
  const yaw = aboutY(box.turn)
  if (!isTilted(object)) return { at: { ...at, turn: yaw }, half: [box.halfX, (box.bottom - box.top) / 2, box.halfZ] }
  return {
    at: { ...at, turn: multiply(yaw, aboutZ(-tiltRadians(object))) },
    half: [object.box.z / 2, PLANK_HALF, Math.hypot(object.box.y, object.box.x) / 2]
  }
}

/** The 4096ths of a circle a lean is counted in (lib/game/hullFrame.ts). */
const LEAN_UNITS = 4096 / (2 * Math.PI)

const back = (a: Vec): Vec => ({ x: -a.x, y: -a.y, z: -a.z })

/** The box filed for the collision world: upright on the side nearest up. */
export function filedBox(at: PropPose, half: Oriented['half']): ObstaclePose & Pick<Obstacle, 'halfX' | 'halfZ' | 'sloped'> {
  const { axes } = propBoxAt(at, half)
  const up = [0, 1, 2].reduce((best, i) => (Math.abs(axes[i].y) > Math.abs(axes[best].y) ? i : best))
  // The other two in the order that keeps the three right-handed…
  const along = (up + 2) % 3
  const across = (up + 1) % 3
  // …and half a turn about the first when that stands the box on its head.
  const headlong = axes[up].y < 0
  const own = axes[along]
  const top = headlong ? back(axes[up]) : axes[up]
  const side = headlong ? back(axes[across]) : axes[across]
  return {
    x: at.x,
    z: at.z,
    // `leanBasis` undone: its x axis is (cos p·cos t, sin p, −cos p·sin t), and
    // the y of its other two cos p·cos r and −cos p·sin r.
    turn: Math.atan2(-own.z, own.x),
    tilt: {
      pitch: Math.asin(Math.max(-1, Math.min(1, own.y))) * LEAN_UNITS,
      roll: Math.atan2(-side.y, top.y) * LEAN_UNITS
    },
    top: at.y - half[up],
    bottom: at.y + half[up],
    halfX: half[along],
    halfZ: half[across],
    sloped: false
  }
}

/** Put a piece where it now is, for everything that asks: what a blast catches and
 * what a pig, a shot and a hull run into. */
export function standAt(target: Target, obstacles: Pick<ObstacleField, 'moveTo'>, at: PropPose, half: Oriented['half']): void {
  target.x = at.x
  target.y = at.y
  target.z = at.z
  target.box = exeBox(propBoxAt(at, half))
  obstacles.moveTo(target.id, filedBox(at, half))
}
