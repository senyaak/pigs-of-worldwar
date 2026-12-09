// The two coefficient walks of a Bink 1 block: the DCT's and the residue's.
//
// After FFmpeg's libavcodec/bink.c, which reads MultimediaWiki's "Bink Video"
// block types 4 (residue), 5 (intra) and 7 (inter) this way. Both walk a list
// of coefficient groups in scan order — the groups starting at 4, 24 and 44,
// and the first four coefficients — one bit plane at a time from the top:
// a set bit on a listed group either splits it into its four quarters (a
// group of sixteen) or reads its four coefficients, each of which may itself
// be put back on the list to be read at a lower plane.

import type { BitReader } from './bits'

/**
 * DCT coefficients into `block`, dequantised. The DC comes from its
 * bundle; the 63 others are coded as a bit-plane walk over a list of
 * coefficient groups (from the top bit width down, each listed group
 * either splits into four or yields its coefficients), then a 4-bit
 * quantiser picks the matrix row.
 */
export function readDct(bits: BitReader, block: Int32Array, dc: number, scan: Uint8Array, quant: Uint32Array): void {
  block.fill(0)
  block[0] = dc
  const idx = new Int32Array(64)
  let found = 0
  const list = new Int32Array(128)
  const mode = new Int32Array(128)
  let start = 64
  let end = 64
  const push = (c: number, m: number): void => {
    list[end] = c
    mode[end++] = m
  }
  push(4, 0)
  push(24, 0)
  push(44, 0)
  push(1, 3)
  push(2, 3)
  push(3, 3)
  const value = (width: number): number => {
    if (!width) return bits.bit() ? -1 : 1
    const t = bits.bits(width) | (1 << width)
    return bits.bit() ? -t : t
  }
  for (let width = bits.bits(4) - 1; width >= 0; width--) {
    let pos = start
    while (pos < end) {
      if (!(mode[pos] | list[pos]) || !bits.bit()) {
        pos++
        continue
      }
      let c = list[pos]
      const m = mode[pos]
      if (m === 1) {
        mode[pos] = 2
        for (let i = 0; i < 3; i++) {
          c += 4
          push(c, 2)
        }
      } else if (m === 3) {
        block[scan[c]] = value(width)
        idx[found++] = c
        list[pos] = 0
        mode[pos++] = 0
      } else {
        if (m === 0) {
          list[pos] = c + 4
          mode[pos] = 1
        } else {
          list[pos] = 0
          mode[pos++] = 0
        }
        for (let i = 0; i < 4; i++, c++) {
          if (bits.bit()) {
            list[--start] = c
            mode[start] = 3
          } else {
            block[scan[c]] = value(width)
            idx[found++] = c
          }
        }
      }
    }
  }
  // The DLL's matrices are in pixel order, so a coefficient's dequantiser
  // is found at its place in the block, not at its place in the scan.
  const row = bits.bits(4) * 64
  block[0] = Math.imul(block[0], quant[row]) >> 11
  for (let i = 0; i < found; i++) {
    const at = scan[idx[i]]
    block[at] = Math.imul(block[at], quant[row + at]) >> 11
  }
}

/** A residue: `masks` signed powers of two, top bit plane first, into
 * `block` — the same group walk as the DCT, plus a pass that
 * grows the coefficients already found. */
export function readResidue(bits: BitReader, block: Int16Array, masks: number, scan: Uint8Array): void {
  block.fill(0)
  const nonzero = new Int32Array(64)
  let found = 0
  const list = new Int32Array(128)
  const mode = new Int32Array(128)
  let start = 64
  let end = 64
  const push = (c: number, m: number): void => {
    list[end] = c
    mode[end++] = m
  }
  push(4, 0)
  push(24, 0)
  push(44, 0)
  push(0, 2)
  let left = masks
  for (let mask = 1 << bits.bits(3); mask; mask >>= 1) {
    for (let i = 0; i < found; i++) {
      if (!bits.bit()) continue
      const at = nonzero[i]
      block[at] += block[at] < 0 ? -mask : mask
      if (--left < 0) return
    }
    let pos = start
    while (pos < end) {
      if (!(list[pos] | mode[pos]) || !bits.bit()) {
        pos++
        continue
      }
      let c = list[pos]
      const m = mode[pos]
      if (m === 1) {
        mode[pos] = 2
        for (let i = 0; i < 3; i++) {
          c += 4
          push(c, 2)
        }
      } else if (m === 3) {
        nonzero[found++] = scan[c]
        block[scan[c]] = bits.bit() ? -mask : mask
        list[pos] = 0
        mode[pos++] = 0
        if (--left < 0) return
      } else {
        if (m === 0) {
          list[pos] = c + 4
          mode[pos] = 1
        } else {
          list[pos] = 0
          mode[pos++] = 0
        }
        for (let i = 0; i < 4; i++, c++) {
          if (bits.bit()) {
            list[--start] = c
            mode[start] = 3
          } else {
            nonzero[found++] = scan[c]
            block[scan[c]] = bits.bit() ? -mask : mask
            if (--left < 0) return
          }
        }
      }
    }
  }
}
