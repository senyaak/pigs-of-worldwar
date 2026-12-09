// Bink's Huffman trees: sixteen fixed 16-leaf code shapes, and per use a
// choice of shape and an order of the sixteen 4-bit symbols on its leaves.
//
// After MultimediaWiki, "Bink Video", § Huffman trees, and FFmpeg's Bink
// decoder (libavcodec/bink.c), which reads the description the same way:
//
// - 4 bits pick the shape. Shape 0 is the identity: four raw bits.
// - Otherwise one bit says how the leaves are ordered. Set: a 3-bit count n,
//   then n + 1 symbols of 4 bits each take the first leaves, and the symbols
//   not named follow in ascending order. Clear: a 2-bit depth d, and the
//   identity order is shuffled by d + 1 merge passes — pass k merges
//   neighbouring runs of 2^k symbols, one bit per step choosing whether the
//   next symbol comes from the left run (0) or the right (1), the rest of
//   whichever run is left over following as it stands.
//
// The codes are read least-significant bit first, like every Bink field
// (`bits.ts`), so a shape is decoded through a table indexed by the next
// seven bits.

import type { BitReader } from './bits'
import type { BinkTables } from './tables'

/** Longest code of any shape, in bits. */
const MAX_CODE_BITS = 7

/**
 * Each shape's lookup: entry `s * 128 + next7bits` holds the leaf index in
 * its low 4 bits and the code's length above them.
 */
export type ShapeLookups = Uint8Array

export function shapeLookups(tables: BinkTables): ShapeLookups {
  const size = 1 << MAX_CODE_BITS
  const out = new Uint8Array(16 * size)
  for (let shape = 0; shape < 16; shape++) {
    for (let leaf = 0; leaf < 16; leaf++) {
      const len = tables.treeLengths[shape * 16 + leaf]
      const code = tables.treeCodes[shape * 16 + leaf]
      for (let high = 0; high < 1 << (MAX_CODE_BITS - len); high++) {
        out[shape * size + (code | (high << len))] = leaf | (len << 4)
      }
    }
  }
  return out
}

/** One tree in use: its shape and the symbol on each leaf. */
export interface Tree {
  shape: number
  symbols: Uint8Array
}

export const identityTree = (): Tree => ({ shape: 0, symbols: Uint8Array.from({ length: 16 }, (_, i) => i) })

/** Reads a tree's description into `tree`. */
export function readTree(bits: BitReader, tree: Tree): void {
  tree.shape = bits.bits(4)
  const symbols = tree.symbols
  if (tree.shape === 0) {
    for (let i = 0; i < 16; i++) symbols[i] = i
    return
  }
  if (bits.bit()) {
    const named = new Uint8Array(16)
    let last = bits.bits(3)
    for (let i = 0; i <= last; i++) {
      symbols[i] = bits.bits(4)
      named[symbols[i]] = 1
    }
    for (let s = 0; s < 16 && last < 15; s++) if (!named[s]) symbols[++last] = s
    return
  }
  const depth = bits.bits(2)
  let from = Uint8Array.from({ length: 16 }, (_, i) => i)
  let to = new Uint8Array(16)
  for (let pass = 0; pass <= depth; pass++) {
    const run = 1 << pass
    for (let start = 0; start < 16; start += run * 2) mergeRuns(bits, from, to, start, run)
    const swap = from
    from = to
    to = swap
  }
  symbols.set(from)
}

function mergeRuns(bits: BitReader, from: Uint8Array, to: Uint8Array, start: number, run: number): void {
  let left = start
  let right = start + run
  const leftEnd = right
  const rightEnd = right + run
  let out = start
  while (left < leftEnd && right < rightEnd) to[out++] = bits.bit() ? from[right++] : from[left++]
  while (left < leftEnd) to[out++] = from[left++]
  while (right < rightEnd) to[out++] = from[right++]
}

/** The next symbol through `tree`. */
export function readSymbol(bits: BitReader, lookups: ShapeLookups, tree: Tree): number {
  const entry = lookups[(tree.shape << MAX_CODE_BITS) | bits.peek(MAX_CODE_BITS)]
  bits.skip(entry >>> 4)
  return tree.symbols[entry & 15]
}
