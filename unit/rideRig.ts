// The ride round a thrown weapon (three/chase.ts, `pursue`) driven headless: a
// camera, a map, `seat` to stand the camera somewhere and look at something, then
// one exe frame at a time, with the exe's own point carried beside it.

import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** A place over the ground: x and z the game's, `up` its height. */
export interface Place {
  x: number
  up: number
  z: number
}

/** The acting pig: its feet on the ground at the origin, facing game +z. */
export const PIG = { x: 0, y: 0, z: 0, heading: 0 }

/** One 4096th of a turn, the exe's angle unit. */
export const UNIT = (2 * Math.PI) / 4096

export const gameOf = (p: Place): { x: number; y: number; z: number } => ({ x: p.x, y: -p.up, z: p.z })
export const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.up - b.up, a.z - b.z)
export const flatly = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.z - b.z)
/** The heading of `to` from `from`, radians. */
export const headingTo = (from: Place, to: Place): number => Math.atan2(to.x - from.x, to.z - from.z)
/** How far `to` is above level from `from`, radians. */
export const riseTo = (from: Place, to: Place): number => Math.atan2(to.up - from.up, flatly(from, to))
/** The turn from the heading `b` to `a`, radians, the short way: more than none
 * is to the right. */
export const turned = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b))

export interface Frame {
  /** The exe's point after this frame. */
  aim: Place
  /** Where the camera stood before the frame, and after it. */
  from: Place
  to: Place
  /** The way the picture looks: its heading, and radians above level. */
  heading: number
  pitch: number
}

export interface RideSetup {
  /** Where the camera stands as the ride begins… */
  seat: Place
  /** …and what the view before looked at: the shot, unless told otherwise. */
  look?: Place
  shotAt: (frame: number) => Place
  frames: number
  ground?: (x: number, z: number) => number
  pig?: typeof PIG
  /** From this frame on the shot is another one: the piece it burst into. */
  pieceFrom?: number
  /** How many pictures are drawn a frame. */
  pictures?: number
}

export const ride = ({
  seat,
  shotAt,
  frames,
  look = shotAt(0),
  ground = () => 0,
  pig = PIG,
  pieceFrom = Infinity,
  pictures = 1
}: RideSetup): Frame[] => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(ground))
  const stands = (): Place => ({ x: camera.position.x, up: camera.position.y, z: -camera.position.z })
  chase.seat(gameOf(seat), gameOf(look), null)
  const aim = { ...look }
  const seen: Frame[] = []
  for (let frame = 1; frame <= frames; frame++) {
    const from = stands()
    const before = shotAt(frame - 1)
    const shot = shotAt(frame)
    for (let picture = 1; picture <= pictures; picture++) {
      const part = picture / pictures
      const between = (a: number, b: number): number => a + (b - a) * part
      chase.pursue(
        gameOf({ x: between(before.x, shot.x), up: between(before.up, shot.up), z: between(before.z, shot.z) }),
        pig,
        frame < pieceFrom ? 1 : 2,
        FRAME_SECONDS / pictures
      )
    }
    // exe: weapons/fire/shot-camera-modes.md, 0x4a3bf0, 0x4a3c17 — the point's x
    // and z a third of the way to the shot a frame…
    aim.x += (shot.x - aim.x) / 3
    aim.z += (shot.z - aim.z) / 3
    // …0x4a3b69, 0x4a3ba8, 0x4a3bc2 — its height a sixth of the way to a third
    // of the way up to the shot from the ground under it.
    const under = ground(shot.x, shot.z)
    aim.up += (under + (shot.up - under) / 3 - aim.up) / 6
    const forward = camera.getWorldDirection(new THREE.Vector3())
    seen.push({
      aim: { ...aim },
      from,
      to: stands(),
      heading: Math.atan2(forward.x, -forward.z),
      pitch: Math.asin(forward.y)
    })
  }
  return seen
}

/**
 * Where the frame wanted the camera, told from how far the camera went.
 *
 * exe: frontend/pause-camera.md § What every mode gets, 0x4A0C54..0x4A0D6C — in
 * mode 0x0D the camera closes 0.333 of the gap a frame in x and z ([0x4BD698])
 * and 0.2 of it in height ([0x4BD6A0]).
 */
export const wantedOf = ({ from, to }: Frame): Place => ({
  x: from.x + (to.x - from.x) / 0.333,
  up: from.up + (to.up - from.up) / 0.2,
  z: from.z + (to.z - from.z) / 0.333
})

/** A shot hanging in the air: its point comes to rest under it. */
export const hanging = (at: Place) => (): Place => at

/** Long enough for the turn's 0x300 at 10 a frame, 77 frames, and the camera's
 * coming to rest after it. */
export const RESTED = 160
