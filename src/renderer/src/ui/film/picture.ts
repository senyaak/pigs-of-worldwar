// A decoded film picture into colours: YUV 4:2:0 as the decoder gives it
// (`lib/formats/bink.ts`) to the RGBA a canvas takes.
//
// The coefficients are ITU-R BT.601's at studio range, luma 16..235 — what
// FFmpeg applies when it turns the decode the films were checked against
// into colours (docs/facts/films.md § The decoder). Flat black, Y 16 with
// both chroma at 128, is the 0, 0, 0 the seven films open on.

import type { BinkPicture } from '../../../../lib/formats/bink'

const clamp = (value: number): number => (value < 0 ? 0 : value > 255 ? 255 : Math.round(value))

/** Write `picture` into `out`, `width × height × 4` bytes, opaque. */
export function pictureToRgba(picture: BinkPicture, out: Uint8ClampedArray): void {
  const { width, height, y, u, v } = picture
  const half = width >> 1
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const chroma = (row >> 1) * half + (column >> 1)
      const luma = 1.164 * (y[row * width + column] - 16)
      const blue = u[chroma] - 128
      const red = v[chroma] - 128
      const at = (row * width + column) * 4
      out[at] = clamp(luma + 1.596 * red)
      out[at + 1] = clamp(luma - 0.392 * blue - 0.813 * red)
      out[at + 2] = clamp(luma + 2.017 * blue)
      out[at + 3] = 255
    }
  }
}
