// An effect's colour, put on its material as the exe's byte.
//
// The exe packs an effect's colour into the record it hands the library, one
// byte a channel, and the library copies that word into the quad's vertices as
// their diffuse colour (`library/notes.md`, `afAdd2dPolyToSortList`, +0x14 at
// 0x1000F38D): a particle's (`effects/particle-sprite.md`, 0x489D5E..0x489D90)
// and a cloud record's (`effects/cloud.md`, 0x48A04A..0x48A086) alike. The card
// draws it as it is, so a channel of 50 is 50 on the screen.
//
// three.js takes a bare `setRGB` in its working space, which is LINEAR, and
// encodes it to sRGB on the way to the canvas: 50 of 255 handed over bare lands
// as about 124. Said to be sRGB, it comes back out as the byte it went in as.
// Every effect's colour goes through here, `three/sky.ts`'s haze the same way,
// but for a particle in the original's own art, whose shader encodes nothing
// (three/puffSprite.ts).

import * as THREE from 'three'

/** Put a colour of 0..1 a channel — the exe's byte over 255 — on `color`. */
export function setByteColour(color: THREE.Color, [r, g, b]: readonly [number, number, number]): void {
  color.setRGB(r, g, b, THREE.SRGBColorSpace)
}
