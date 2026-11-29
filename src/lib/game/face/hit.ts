// The face a HIT sets on the spot.
//
// Both of the exe's routines for a blow landing on a pig end by setting the
// face themselves (`anim/faces.md` in the disasm repo, § When a face is drawn
// again):
//
// - `Pig::HitByHandToHand` (0x4785C0) — a trotter, a knife, a bayonet, a
//   sword, a cattle prod, a boot: shut eyes (0x4786D1) and the mouth
//   `2 + rand%3` (0x4786E9). Every one of its five arms reaches that tail.
// - `Pig::HitByProjectile` (0x478710) — a round: the eyes `rand%5` (0x478AD9),
//   then the mouth `2 + rand%3` (0x478AF1). Every round past its filters
//   reaches the tail, a pellet the volley absorbed and the medic's dart
//   included; only a body already GONE skips it (0x4789EF).
//
// Both come after the clip the blow starts has rolled its own face, so they
// win until the next blink ends (./roll.ts). A blast is neither routine — a
// grenade's kind leaves `HitByProjectile` at its filter (0x478756) — and sets
// no face of its own.
//
// Pure: the rolls come from the `Random` handed in.

import type { Random } from '../random'
import { below, Eyes } from './pick'
import type { Face, Mouth } from './pick'
import type { FaceRoll } from './roll'

/** Which of the two routines the blow went through. */
export enum HitBy {
  HandToHand = 'hand',
  Projectile = 'projectile'
}

/** The face the blow sets, its rolls in the exe's order. */
export function hitFace(by: HitBy, random: Random): Face {
  if (by === HitBy.HandToHand) return { eyes: Eyes.Shut, mouth: (2 + below(random, 3)) as Mouth }
  const eyes = below(random, 5) as Eyes
  return { eyes, mouth: (2 + below(random, 3)) as Mouth }
}

/** A blow landed: the face is set, the blink and the lips run on — neither
 * setter touches their counters (0x441240, 0x4412D0). */
export const wasHit = (roll: FaceRoll, by: HitBy, random: Random): FaceRoll => ({
  ...roll,
  face: hitFace(by, random)
})
