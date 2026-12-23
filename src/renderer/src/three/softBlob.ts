// The blob a puff wears that does not wear the exe's own yet: a soft round fade. The
// remake's own; which of `ptp0` and `ptp1` each is to wear is
// https://github.com/senyaak/pigs-of-worldwar/issues/1568.
//
// It is drawn as the exe's puffs are, texel times colour, added (three/squareMaterial.ts), so
// the fade is in its colour, and its alpha plays no part. It is as bright as the grey `ptp1`
// at its brightest texel, 21 of 31, and gives about as much light over its square, 0.27 of
// the particle's colour to `ptp1`'s 0.28 (`[measured]` `effects/particle-sprite.md` § The
// puff textures: 8.6 of 31).

import type { TimImage } from '../api'

const SIZE = 64
/** How bright it is in the middle. */
const MIDDLE = 21 / 31

/** The brightness `out` of the way from the middle to the rim, 0..1. */
const fade = (out: number): number => MIDDLE * Math.max(0, 1 - out * out)

export function softBlob(): TimImage {
  const rgba = new Uint8Array(SIZE * SIZE * 4)
  const half = SIZE / 2
  for (let i = 0; i < SIZE * SIZE; i++) {
    const across = (i % SIZE) + 0.5 - half
    const down = Math.floor(i / SIZE) + 0.5 - half
    const grey = Math.round(255 * fade(Math.hypot(across, down) / half))
    rgba.set([grey, grey, grey, 255], i * 4)
  }
  return { name: 'soft blob', rgba, width: SIZE, height: SIZE }
}
