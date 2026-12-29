// WHEN THE LAST OF THE PICTURE GOES DOWN, in three's transparent pass: the effects'
// squares, the flakes of the snow and the rain, the marks over the projectiles, and over
// them all a prop faded out of the camera's way.
//
// `[exe]` All three are nodes of the library's one sort list, drawn bucket by bucket far to
// near: a square in the bucket of its own depth, a hundred nearer (lib/game/librarySquare.ts),
// every flake in bucket 8 (`sky/snow-rain.md` § The depth) and every mark in bucket 1
// (`weapons/fire/mark-over-projectile.md` § The order, § What is drawn after it, in the
// disasm repo). In one bucket the last filed goes first (_d3d.dll 0x100090DE, 0x100090FD),
// and the weather is filed after the effects (0x44E577). Each writes its depth, so what goes
// down first and is nearer hides what comes after it: a puff far from the eye cuts the flakes
// and the marks behind it and one near the eye cuts neither, and a flake cuts a mark and a
// later flake behind it.
//
// The targeting view's crosses (three/targetCrossArt.ts) are in the buckets of their pigs'
// depths and stand a step before the eye, so that whatever is farther than that is under them
// whenever it is drawn. Here they are laid after the far squares and before the flakes.
//
// The fade is the remake's own (three/props.ts). A faded prop goes down last, and while one
// is up no square and no flake writes its depth, or it would cut a hole in the prop.

import type * as THREE from 'three'
import { FLAKES } from './weatherField'

type RenderOrder = THREE.Object3D['renderOrder']

/** The flakes' bucket and the marks'. */
const FLAKE_BUCKET = 8
const MARK_BUCKET = 1

/** The first place of the far squares: after the rings and the shadows, which are at 0, and
 * the mines and the shots, at 1. */
const FIRST = 11

/** The crosses' first place, over the far squares. */
export const CROSS_ORDER: RenderOrder = 500_000
/** The flakes' first place, over any number of squares. */
export const FLAKE_ORDER: RenderOrder = 1_000_000
/** The marks'. */
export const MARK_ORDER: RenderOrder = 2_000_000
/** A faded prop's, over the near squares too. */
export const FADE_ORDER: RenderOrder = 3_000_000

/** The place of the square drawn `nth` of all, far to near, out of `bucket`. */
export const squareOrder = (bucket: number, nth: number): RenderOrder => {
  if (bucket < MARK_BUCKET) return MARK_ORDER + 1 + nth
  if (bucket <= FLAKE_BUCKET) return FLAKE_ORDER + FLAKES + nth
  return FIRST + nth
}

/** The place of flake `i`, filed in that order (0x450190). */
export const flakeOrder = (i: number): RenderOrder => FLAKE_ORDER + FLAKES - 1 - i
