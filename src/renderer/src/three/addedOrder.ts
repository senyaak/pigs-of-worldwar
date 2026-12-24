// WHEN WHAT IS ADDED TO THE PICTURE GOES DOWN, in three's transparent pass: the effects'
// squares, the flakes of the snow and the rain, and the marks over the projectiles.
//
// `[exe]` All three are nodes of the library's one sort list, drawn bucket by bucket far to
// near: a square in the bucket of its own depth, a hundred nearer (lib/game/librarySquare.ts),
// every flake in bucket 8 (`sky/snow-rain.md` § The depth) and every mark in bucket 1
// (`weapons/fire/mark-over-projectile.md` § The order, § What is drawn after it, in the
// disasm repo). What goes down first and is nearer hides what comes after it. So a puff far
// from the eye cuts the flakes and the marks behind it, and one near the eye cuts neither.

import type * as THREE from 'three'

type RenderOrder = THREE.Object3D['renderOrder']

/** The flakes' bucket and the marks'. */
const FLAKE_BUCKET = 8
const MARK_BUCKET = 1

/** The first place of the far squares: after the rings and the shadows, which are at 0. */
const FIRST = 11

/** The flakes' place, over any number of squares and a fading prop's (three/props.ts). */
export const FLAKE_ORDER: RenderOrder = 1_000_000
/** The marks'. */
export const MARK_ORDER: RenderOrder = 2_000_000

/** The place of the square drawn `nth` of all, far to near, out of `bucket`. */
export const squareOrder = (bucket: number, nth: number): RenderOrder => {
  if (bucket < MARK_BUCKET) return MARK_ORDER + 1 + nth
  if (bucket < FLAKE_BUCKET) return FLAKE_ORDER + 1 + nth
  return FIRST + nth
}

/** …and with a prop faded, before the prop, whatever the bucket: that fade is the
 * remake's own, and goes over them all. */
export const squareOrderUnderFade = (nth: number): RenderOrder => FIRST + nth
