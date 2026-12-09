// Bink's inverse DCT: an integer 8-point transform of the AAN family run down
// the columns, then along the rows, the dequantisers having already folded in
// the transform's scale factors.
//
// The constants and the order of the butterflies are the ones FFmpeg's Bink
// DSP (libavcodec/binkdsp.c) documents, in 12-bit fixed point shifted down by
// 11: √2 (2896, i.e. 2·cos(π/4) in 1.11) and the three odd-part rotations 2217,
// 3784 and −5352. A column whose seven AC terms are all zero is its DC
// copied straight down. The row pass rounds with +127 and drops 8 bits. The
// result is written into the byte plane as it stands, MODULO 256 — no clamp —
// which is FFmpeg's behaviour too (both `put` and `add` store into 8-bit
// pixels without saturating).

const A1 = 2896
const A2 = 2217
const A3 = 3784
const A4 = -5352

const temp = new Int32Array(64)
const rows = new Int32Array(64)

/** One 8-point transform from `src` (stride `ss`) into `dst` (stride `ds`). */
function transform(
  src: Int32Array,
  s: number,
  ss: number,
  dst: Int32Array,
  d: number,
  ds: number,
  round: boolean
): void {
  const s0 = src[s]
  const s1 = src[s + ss]
  const s2 = src[s + 2 * ss]
  const s3 = src[s + 3 * ss]
  const s4 = src[s + 4 * ss]
  const s5 = src[s + 5 * ss]
  const s6 = src[s + 6 * ss]
  const s7 = src[s + 7 * ss]
  const a0 = (s0 + s4) | 0
  const a1 = (s0 - s4) | 0
  const a2 = (s2 + s6) | 0
  const a3 = Math.imul(A1, (s2 - s6) | 0) >> 11
  const a4 = (s5 + s3) | 0
  const a5 = (s5 - s3) | 0
  const a6 = (s1 + s7) | 0
  const a7 = (s1 - s7) | 0
  const b0 = (a4 + a6) | 0
  const b1 = Math.imul(A3, (a5 + a7) | 0) >> 11
  const b2 = ((Math.imul(A4, a5) >> 11) - b0 + b1) | 0
  const b3 = ((Math.imul(A1, (a6 - a4) | 0) >> 11) - b2) | 0
  const b4 = ((Math.imul(A2, a7) >> 11) + b3 - b1) | 0
  const out = [
    a0 + a2 + b0,
    a1 + a3 - a2 + b2,
    a1 - a3 + a2 + b3,
    a0 - a2 - b4,
    a0 - a2 + b4,
    a1 - a3 + a2 - b3,
    a1 + a3 - a2 - b2,
    a0 + a2 - b0
  ]
  for (let i = 0; i < 8; i++) dst[d + i * ds] = round ? ((out[i] | 0) + 0x7f) >> 8 : out[i] | 0
}

function columns(block: Int32Array): void {
  for (let c = 0; c < 8; c++) {
    if ((block[c + 8] | block[c + 16] | block[c + 24] | block[c + 32] | block[c + 40] | block[c + 48] | block[c + 56]) === 0) {
      for (let r = 0; r < 8; r++) temp[c + r * 8] = block[c]
    } else {
      transform(block, c, 8, temp, c, 8, false)
    }
  }
  for (let r = 0; r < 8; r++) transform(temp, r * 8, 1, rows, r * 8, 1, true)
}

/** The block's picture written over 8×8 pixels of `plane` at `at`. */
export function idctPut(block: Int32Array, plane: Uint8Array, at: number, stride: number): void {
  columns(block)
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) plane[at + r * stride + c] = rows[r * 8 + c]
}

/** The block's picture added onto 8×8 pixels of `plane` at `at`. */
export function idctAdd(block: Int32Array, plane: Uint8Array, at: number, stride: number): void {
  columns(block)
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) plane[at + r * stride + c] += rows[r * 8 + c]
  }
}
