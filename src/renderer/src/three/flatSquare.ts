// The square a cloud's record is drawn as: a blast's, a hoof puff's, a fuse's.
//
// Every record of every cloud goes to the library as the same quad
// (`effects/cloud.md` § The draw, 0x489FA0), and this is its material:
//
// - **One colour, edge to edge.** The quad names no image (−1, 0x489FED) and all
//   four corners take the record's one colour (`_d3d.dll` 0x1000F38D).
// - **ONE : ONE.** The flags 0x5A (0x489FF5) add the colour to the picture
//   (`_d3d.dll` 0x1000ECC8..0x1000ED0E), whatever the colour: a near-black square
//   adds a little light and darkens nothing.
// - **No fog.** Its corners are nearer than any fog begins (rhw 15.0, `_d3d.dll`
//   0x1000F40F; `effects/particle-sprite.md` § No fog on it). Three's fog would mix
//   the haze into the colour, and a far square would add the haze.

import * as THREE from 'three'

/** One record's material. Its colour is the record's own (`three/byteColour.ts`). */
export const buildFlatSquare = (): THREE.SpriteMaterial =>
  new THREE.SpriteMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  })
