// How ONE of a cloud's records is laid out on screen: where it stands, how wide
// it is and its colour. How it blends is the same for every record of every cloud
// (`three/squareMaterial.ts`).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/cloudPool.ts` puts what this returns on a square and nothing else, a blast's,
// a hoof puff's and a fuse's alike.
//
// The exe draws every record through `0x489FA0`: one flat quad a record, no map
// (the texture field is −1, 0x489FED), the size `(200 − age) × size × 12.5` as the
// quad's whole width, divided by the depth and not by the focal length, so over the
// screen's height in world units (`effects/cloud.md`; `library/notes.md`, § The SIZE
// unit, `_d3d.dll` 0x1000F1B4). That is `cloudWidth` (`lib/game/cloud.ts`).
//
// A record is drawn where it stands, as far from the blast as it has flown and no
// less. Every record starts on the effect's own packed position (`[effect+0xa8]`,
// 0x489740), its velocity goes onto it each step (0x48A7E0), and the draw hands its
// x, y and z on as they are (0x489FA0): world units, with no scale between. The
// exe's models are drawn at half size as the remake's are, so its pig is this one,
// 320 (docs/facts/space-and-scale.md, 0x45de90, 0x45e443; `PIG_HEIGHT`).
//
// Game space (Y-down), under the battle's converted root.

import { cloudChannel, cloudWidth } from '../../../lib/game/cloud'
import type { Blob, Cloud, CloudRecords } from '../../../lib/game/cloud'

/** A record's authored colour, five bits a channel. */
export type CloudColour = Cloud['colour']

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
}

/**
 * Lay one record out, `colour` its own, on a screen `height` pixels tall.
 *
 * The engine's colour law is flat — `c * 400 >> 6` per channel, with nothing
 * dividing by the age (0x48A03E..0x48A086) — so unlike a ring a cloud does not flash
 * and does not fade. What it does is SHRINK, from twice its final size to it. It is
 * drawn whole while its age is under 100 and not at all from there (0x489FB5): the
 * engine takes the cloud away on that step (`cloudSpent`, `lib/game/cloud.ts`).
 */
export function cloudSprite(cloud: CloudRecords, blob: Blob, [r, g, b]: CloudColour, height: number): CloudSprite {
  return {
    x: blob.x,
    y: blob.y,
    z: blob.z,
    width: cloudWidth(cloud, height),
    colour: [cloudChannel(r) / 255, cloudChannel(g) / 255, cloudChannel(b) / 255]
  }
}
