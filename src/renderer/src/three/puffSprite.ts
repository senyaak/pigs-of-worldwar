// A setter particle wearing the original's OWN art: an image of
// `EXPLTIMS.MAD` on a sprite, added to the picture the way the library adds it
// (`effects/particle-sprite.md`). What an image is tinted, and where and how
// wide it is drawn, is the particle's (three/moteSprite.ts).
//
// - **Texel times colour, byte by byte.** The library's stage 0 is the default
//   MODULATE of the texture and the vertex's colour, with no gamma anywhere
//   (§ What it adds to the screen). three.js multiplies in linear light and
//   encodes the product to sRGB, which for colours as low as a marker puff's
//   comes out well darker than the exe's. So both go in as bare numbers and the
//   encoding is taken out of the shader.
// - **ONE : ONE** (0x1000ECD3..0x1000ED0E): the alpha plays no part, and a
//   transparent texel is colour 0 and adds nothing.
// - **No fog.** Every corner is handed rhw 15.0 (0x1000F40F), so the device's
//   fog reads it nearer than any mood's fog begins (`sky/fog-distance.md`).
// - **Upright, half a texel in.** The image's first row is the square's top on
//   the screen, and the corners take the texture half a texel inside its edges
//   (0x1000EED2..0x1000EF39, 0x1000F2C2..0x1000F307).

import * as THREE from 'three'
import type { TimImage } from '../api'

/** The image as a sprite's texture, with the library's linear filters on stage 0
 * (0x10006521, 0x10006535). A sprite's v runs UP from its bottom edge and the
 * image's rows run down, so the turn is in the transform. */
export function buildPuffMap(art: TimImage): THREE.DataTexture {
  const map = new THREE.DataTexture(art.rgba, art.width, art.height, THREE.RGBAFormat)
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.NoColorSpace
  map.repeat.set(1 - 1 / art.width, -(1 - 1 / art.height))
  map.offset.set(0.5 / art.width, 1 - 0.5 / art.height)
  map.needsUpdate = true
  return map
}

/** The sRGB encoding three.js ends every shader with, left out: what is drawn is
 * the product itself. One function, so every material shares one program. */
const asBytes: THREE.Material['onBeforeCompile'] = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', '')
}

/** One particle's material over `map`. */
export function buildPuffMaterial(map: THREE.Texture): THREE.SpriteMaterial {
  const material = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor
  })
  material.onBeforeCompile = asBytes
  return material
}

/** Tint it: the exe's byte over 255 a channel, bare, since nothing encodes it
 * on the way out. */
export function tintPuff(material: THREE.SpriteMaterial, [r, g, b]: readonly [number, number, number]): void {
  material.color.setRGB(r, g, b)
}
