// How ONE of a cloud's records is laid out on screen: where it stands, how wide
// it is, its colour, how solid it is and whether it adds light or covers.
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/effects.ts` puts what this returns on a sprite and nothing else.
//
// The exe draws every record through `0x489FA0`: one flat quad a record, no map
// (the texture field is −1, 0x489FED), the size `(200 − age) × size × 12.5` as the
// quad's whole width, divided by the depth and not by the focal length, so over 480
// in world units in a battle (`effects/cloud.md`; `library/notes.md`, § The SIZE
// unit, `_d3d.dll` 0x1000F1B4). That is `cloudWidth` (`lib/game/cloud.ts`), which
// the fuse draws by as well (`three/fuse.ts`).
//
// Game space (Y-down), under the battle's converted root.

import { CLOUD_DEAD, cloudChannel, cloudWidth } from '../../../lib/game/cloud'
import type { Blob, Cloud } from '../../../lib/game/cloud'
import { MODEL_SCALE } from '../../../lib/game/scale'

/** A point in game space, Y-down. */
type Spot = { x: number; y: number; z: number }

/**
 * How far a record has flown from where the blast went off is drawn at the model
 * scale, the same as a ring's radius, and **that halving is the remake's own**.
 *
 * The positions and the velocities go straight onto `[effect+0xa8]`, the world's
 * own packed position; the exe does not halve them. Only the OFFSET rides this:
 * where the blast happened is a world coordinate and stays one.
 */
export const BLOB_SCALE = MODEL_SCALE

/**
 * How solid a MATTER cloud's record is drawn: thin layers. It went to 0.8 chasing
 * the original's solid mass and play sent it back — "дым должен быть прозрачнее…
 * не накладываться": the mass comes from many soft blobs overlapping, not from each
 * one being paint. The remake's own.
 *
 * A cloud that is not matter is drawn whole, 1: the exe's record is a flat quad in
 * its own colour with nothing in the struct to thin it (`effects/cloud.md`,
 * 0x489FA0, 0x489FED), which is how the fuse draws the same records
 * (`three/fuse.ts`).
 */
export const MATTER_ALPHA = 0.5

/**
 * The line between a cloud that is LIGHT and one that COVERS: a cloud whose
 * brightest authored channel is this or more is added, a darker one is laid over.
 *
 * The blend mode lives in `wh32LIB.DLL` and cannot be read out of the exe, so this
 * is the remake's pick — but it is not arbitrary, because row 0's two clouds sit on
 * opposite sides of any sensible line and each can only have been meant one way:
 *
 * - **(16,0,0)** is a saturated red with nothing else in it. A colour like that is
 *   LIGHT: added, it is the flash. Laid over the map it is a red stain, which play
 *   read as a spray of dirt — "граната делает взрыв землёй".
 * - **(4,3,0)** comes out of the draw's gain as (25,18,0), a near-black. A colour
 *   like that is SHADOW: added it is invisible, which is why the smoke was missing
 *   — "чёрного дыма нет на взрыве". Laid over, it is the smoke.
 *
 * So a cloud bright enough to read as light is added and a dark one covers. Row 0
 * then draws what play describes: a red flash with black smoke rolling out of it,
 * and no dirt in sight — which matters, because the exe has NO ground test anywhere
 * in the blast (the destructor's arm is unconditional and its tail, 0x4357f9, is
 * camera work), so the dirt could only ever have been the rendering.
 */
export const LIT = 8

/** What one record comes to on screen. */
export interface CloudSprite {
  /** Where it is drawn, game space. */
  x: number
  y: number
  z: number
  /** Edge to edge, world units: the quad is square. */
  width: number
  /** 0..1 a channel. */
  colour: [number, number, number]
  opacity: number
  /** Added to what is behind it, or laid over it. */
  lit: boolean
}

/**
 * Whether a cloud adds light (`LIT`). MATTER never glows, whatever its colour —
 * the gas's green is past the brightness line and added it read as sparks
 * (`lib/game/cloud.ts`, `CloudStage.matter`).
 */
export const cloudLit = (cloud: Pick<Cloud, 'colour' | 'matter'>): boolean =>
  cloud.matter !== true && Math.max(...cloud.colour) >= LIT

/**
 * Lay one record out.
 *
 * The engine's colour law is flat — `c * 400 >> 6` per channel, with nothing
 * dividing by the age — so unlike a ring a cloud does not flash and does not fade.
 * What it does is SHRINK, from twice its final size to it. The last tenth of the
 * life takes the alpha out for the same reason the ring's does (`three/effects.ts`,
 * `shape`), and like the ring's that line is the remake's own.
 */
export function cloudSprite(cloud: Cloud, blob: Blob, at: Spot): CloudSprite {
  const fade = Math.min(1, (CLOUD_DEAD - cloud.age) / (CLOUD_DEAD * 0.1))
  return {
    x: at.x + (blob.x - at.x) * BLOB_SCALE,
    y: at.y + (blob.y - at.y) * BLOB_SCALE,
    z: at.z + (blob.z - at.z) * BLOB_SCALE,
    width: cloudWidth(cloud),
    colour: [
      cloudChannel(cloud.colour[0]) / 255,
      cloudChannel(cloud.colour[1]) / 255,
      cloudChannel(cloud.colour[2]) / 255
    ],
    opacity: (cloud.matter === true ? MATTER_ALPHA : 1) * fade,
    lit: cloudLit(cloud)
  }
}
