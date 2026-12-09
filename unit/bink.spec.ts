// PHASE 000 (formats) — the Bink reader's parts that need no film: the bit
// order, the tree descriptions, the placeholder answer, the transform's DC
// path and the refusal of a foreign DLL. Pure, no installation; the nine films
// themselves are decoded in e2e/000/bink.spec.ts.

import { expect, test } from '@playwright/test'

import { Refusal } from '../src/lib/failures'
import { binkTables, readBinkHeader } from '../src/lib/formats/bink'
import { BitReader } from '../src/lib/formats/bink/bits'
import { Fft } from '../src/lib/formats/bink/fft'
import { idctPut } from '../src/lib/formats/bink/idct'
import { identityTree, readTree } from '../src/lib/formats/bink/trees'

/** Bits written the way Bink reads them: each field from its bit 0, LSB-first. */
const stream = (...fields: [value: number, width: number][]): Uint8Array => {
  const out: number[] = []
  let at = 0
  for (const [value, width] of fields) {
    for (let b = 0; b < width; b++, at++) {
      if ((at & 7) === 0) out.push(0)
      out[at >> 3] |= ((value >> b) & 1) << (at & 7)
    }
  }
  return Uint8Array.from(out)
}

test('fields are read least-significant bit first, across bytes', { tag: '@nodata' }, () => {
  // MultimediaWiki, "Bink Video": bits are read LSB-first.
  const bits = new BitReader(Uint8Array.from([0b1011_0100, 0b0000_0001]))
  expect(bits.bits(3)).toBe(0b100)
  expect(bits.bits(5)).toBe(0b10110)
  expect(bits.bits(4)).toBe(1)
  expect(bits.left()).toBe(4)
})

test('a tree that names its first leaves puts the rest after them in order', { tag: '@nodata' }, () => {
  // MultimediaWiki, "Bink Video" § Huffman trees: the 4-bit shape, a set bit,
  // a 3-bit count n, n + 1 symbols, the unnamed ones following ascending.
  const tree = identityTree()
  readTree(new BitReader(stream([5, 4], [1, 1], [1, 3], [9, 4], [3, 4])), tree)
  expect(tree.shape).toBe(5)
  expect([...tree.symbols]).toEqual([9, 3, 0, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15])
})

test('a tree shuffled by one merge pass swaps each pair its bit says to', { tag: '@nodata' }, () => {
  // MultimediaWiki, "Bink Video" § Huffman trees: a clear bit, a 2-bit depth,
  // then per merge step one bit — 1 takes the right run's next symbol.
  const tree = identityTree()
  const pairs: [number, number][] = [1, 0, 0, 0, 0, 0, 0, 1].map((b) => [b, 1])
  readTree(new BitReader(stream([1, 4], [0, 1], [0, 2], ...pairs)), tree)
  expect([...tree.symbols]).toEqual([1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14])
})

test('the one-byte placeholder has no header, and reading it throws nothing', { tag: '@nodata' }, () => {
  // pigmap/films.md: FMV 02.bik and FMV 09.bik are the one byte `#`, which
  // the exe plays as nothing (BinkOpen gives no handle, 0x43EF22).
  const placeholder = Uint8Array.from([0x23])
  expect(readBinkHeader(placeholder)).toBeNull()
})

test('a block with only its DC is that DC, rounded, on every pixel, and wraps past 255', { tag: '@nodata' }, () => {
  // FFmpeg's Bink DSP: a column with no AC copies its DC down; the row pass
  // rounds with +127 and drops 8 bits; the byte is stored without a clamp.
  for (const [dc, pixel] of [
    [100 * 256, 100],
    [100 * 256 - 128, 99],
    [300 * 256, 300 - 256]
  ]) {
    const block = new Int32Array(64)
    block[0] = dc
    const plane = new Uint8Array(64)
    idctPut(block, plane, 0, 8)
    expect([...new Set(plane)]).toEqual([pixel])
  }
})

test('the inverse FFT of one bin is that bin’s wave', { tag: '@nodata' }, () => {
  const n = 16
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  re[3] = 1
  new Fft(n).inverse(re, im)
  for (let t = 0; t < n; t++) {
    expect(re[t]).toBeCloseTo(Math.cos((2 * Math.PI * 3 * t) / n), 12)
    expect(im[t]).toBeCloseTo(Math.sin((2 * Math.PI * 3 * t) / n), 12)
  }
})

test('a DLL that is not the install’s Bink 0.9g is refused', { tag: '@nodata' }, () => {
  // pigmap/bink.md: the install's binkw32.dll is 172 032 bytes.
  expect(() => binkTables(new Uint8Array(1000))).toThrow(Refusal)
  expect(() => binkTables(new Uint8Array(172_032))).toThrow(Refusal)
})
