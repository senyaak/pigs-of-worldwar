// The constant tables a Bink 1 decoder needs, read out of the install's own
// player, `binkw32.dll` ("Bink Video" 0.9g, the DLL the exe imports its ten
// Bink calls from — `pigmap/films.md`).
//
// A Bink decoder is the algorithm plus a handful of fixed tables: sixteen
// Huffman trees, sixteen 8×8 fill patterns, a coefficient scan, two sets of
// sixteen dequantisation matrices, and three small lists the audio and the
// block types use. The algorithm is the public description (see `../bink.ts`);
// the tables are not copied into this tree: they are read here, at run time,
// out of the DLL the player owns, so nothing of RAD's is redistributed.
//
// Where each table sits in the DLL, and the checks that prove it is that
// table, are `pigmap/bink.md` § The tables and its script `pigmap/bink.py tables`
// [measured]. The offsets are FILE offsets; the DLL's sections are stored
// at their virtual addresses less the image base, so each is also its RVA.

import { Refusal } from '../../failures'

/** The tables, as the decoder indexes them. */
export interface BinkTables {
  /** Tree t's code length for symbol s at `t * 16 + s` (1..7 bits). */
  treeLengths: Uint8Array
  /** Tree t's code for symbol s at `t * 16 + s`, first bit read in bit 0. */
  treeCodes: Uint8Array
  /** Pattern p's 64 pixel positions (row * 8 + column) at `p * 64`. */
  patterns: Uint8Array
  /** The DCT coefficient order: scan position → row * 8 + column. */
  scan: Uint8Array
  /** Intra-block dequantisers: quantiser q, scan position i at `q * 64 + i`. */
  intraQuant: Uint32Array
  /** Inter-block dequantisers, laid out like `intraQuant`. */
  interQuant: Uint32Array
  /** How far a block-type run code (12..15) repeats the last type. */
  blockTypeRuns: Uint8Array
  /** Audio: the run lengths, in groups of eight coefficients, a 4-bit code picks. */
  audioRuns: Uint8Array
  /** Audio: the band edges in Hz the quantisers change at. */
  bandEdges: Uint32Array
}

/** The install's `binkw32.dll`, by its size (pigmap/bink.md § The tables). */
const DLL_BYTES = 172_032

// File offsets, pigmap/bink.md § The tables [measured].
const TREE_LENGTHS = 0x1ef2c
const TREE_CODES = 0x1f02c
const PATTERNS = 0x1e140
const SCAN = 0x25d90
const INTRA_QUANT = 0x1a140
const INTER_QUANT = 0x1c140
const BLOCK_TYPE_RUNS = 0x1e920
const AUDIO_RUNS = 0x25c38
const BAND_EDGES = 0x25a48
const BAND_EDGE_COUNT = 24

const isOrderOf64 = (bytes: Uint8Array): boolean => {
  const seen = new Uint8Array(64)
  for (const b of bytes) {
    if (b > 63 || seen[b]) return false
    seen[b] = 1
  }
  return true
}

/** The tables out of the install's `binkw32.dll`; a Refusal for any other file. */
export function binkTables(dll: Uint8Array): BinkTables {
  if (dll.length !== DLL_BYTES) {
    throw new Refusal(`binkw32.dll is ${dll.length} bytes, not the ${DLL_BYTES} of the install's Bink 0.9g`)
  }
  const view = new DataView(dll.buffer, dll.byteOffset, dll.byteLength)
  const words = (at: number, count: number): Uint32Array => {
    const out = new Uint32Array(count)
    for (let i = 0; i < count; i++) out[i] = view.getUint32(at + i * 4, true)
    return out
  }
  const bytes = (at: number, count: number): Uint8Array => dll.slice(at, at + count)
  const tables: BinkTables = {
    treeLengths: bytes(TREE_LENGTHS, 256),
    treeCodes: bytes(TREE_CODES, 256),
    patterns: bytes(PATTERNS, 16 * 64),
    scan: bytes(SCAN, 64),
    intraQuant: words(INTRA_QUANT, 16 * 64),
    interQuant: words(INTER_QUANT, 16 * 64),
    blockTypeRuns: bytes(BLOCK_TYPE_RUNS, 4),
    audioRuns: bytes(AUDIO_RUNS, 16),
    bandEdges: words(BAND_EDGES, BAND_EDGE_COUNT)
  }
  // The same checks the measurement makes, so a different DLL of the same size
  // is refused rather than decoded into noise.
  const ok =
    isOrderOf64(tables.scan) &&
    Array.from({ length: 16 }, (_, p) => tables.patterns.subarray(p * 64, p * 64 + 64)).every(isOrderOf64) &&
    tables.treeLengths.subarray(0, 16).every((len) => len === 4) &&
    tables.treeCodes.subarray(0, 16).every((code, s) => code === s) &&
    tables.intraQuant[0] === 0x10000 &&
    tables.interQuant[0] === 0x10000 &&
    tables.bandEdges[0] === 100
  if (!ok) throw new Refusal('binkw32.dll does not hold the Bink 0.9g tables where the install’s does')
  return tables
}
