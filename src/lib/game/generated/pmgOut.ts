// The generated ground written into a PMG buffer, as the exe writes it.
//
// `[exe]` `terrain/gen-ground.md` § Into the map's blocks: `Map::Load` gives a
// GEN map the 0x17000-byte PMG buffer `[map+0x10]` (0x4A52FE) and, instead of
// reading `MAPS\<name>.PMG` into it, has the heights 0x4541A0 and the tiles
// 0x454350 written there (0x4A5343, 0x4A534F); the PMG file is never opened
// (`objects/hull-water-reach.md` § The generated level makes its own ground).
// From there on the buffer is a map like any other, so the remake hands it to
// the same reader, `parsePmg`.
//
// The generator writes in each block only the 25 vertex words and, per tile,
// the words at +6 and +0xA (`terrain/gen-ground.md` § Reads before writes);
// the bytes it leaves — each vertex's baked light among them — are what the
// game's heap held, which is not known, and are 0 here as in the emulator.
//
// Pure: the work buffer and the stream in, bytes out.

import { BLOCK_SIZE, BLOCKS_PER_SIDE, TILES_PER_SIDE, VERTS_PER_SIDE } from '../../formats/pmg'
import type { CrtRand } from './crtRand'
import type { GenSettings } from './genFile'
import { tileTexture, tileType, wetCode } from './tileType'
import type { GenWork } from './work'
import { mineIndex } from './mineTiles'

/** The water bit of a tile's flag byte (0x454431). */
const WATER_BIT = 0x20
/** The mine bit of a tile's flag byte (0x454463). */
const MINE_BIT = 0x40
/** Where a block's vertex words start, and its tiles (16 bytes each). */
const VERTS_AT = 8
const TILES_AT = 0x70

/**
 * 0x4541A0 (read whole to 0x454234): block row R and inside it block column C,
 * the block's vertex k = 5i + j takes the grid's vertex (4C + j, 4R + i); only
 * the low word is written (0x4541C5..0x454207).
 */
function writeHeights(work: GenWork, view: DataView): void {
  for (let R = 0; R < BLOCKS_PER_SIDE; R++) {
    for (let C = 0; C < BLOCKS_PER_SIDE; C++) {
      const block = (R * BLOCKS_PER_SIDE + C) * BLOCK_SIZE
      for (let i = 0; i < VERTS_PER_SIDE; i++) {
        for (let j = 0; j < VERTS_PER_SIDE; j++) {
          const word = work.height(4 * C + j, 4 * R + i) & 0xffff
          view.setUint16(block + VERTS_AT + 4 * (VERTS_PER_SIDE * i + j), word, true)
        }
      }
    }
  }
}

/**
 * The tile pass 0x454350 (read whole to 0x4544D6): block row by block row,
 * block column, the block's 16 tiles four to a row; per tile its texture drawn
 * first (0x4543E1), the word at +0xA the turn's low three bits with the
 * texture above them (0x4543D0, 0x454480), the word at +6 its type with the
 * water bit (0x45440A, 0x454437).
 *
 * The mines (`objects/gen-objects.md` § The mines, the tile pass): a tile
 * given the water bit is cleared from the mine grid first (0x454442); a tile
 * still marked (0x454455) gets the mine bit (0x454463) and wears
 * `MINE_TEXTURES` plus the slot of the texture it drew, the texture over four
 * (0x45445F..0x454475).
 */
function writeTiles(work: GenWork, rand: CrtRand, settings: GenSettings, mines: Uint8Array, view: DataView): void {
  for (let R = 0; R < BLOCKS_PER_SIDE; R++) {
    for (let C = 0; C < BLOCKS_PER_SIDE; C++) {
      const block = (R * BLOCKS_PER_SIDE + C) * BLOCK_SIZE
      for (let t = 0; t < TILES_PER_SIDE * TILES_PER_SIDE; t++) {
        const col = 4 * C + (t % TILES_PER_SIDE)
        const row = 4 * R + Math.trunc(t / TILES_PER_SIDE)
        const code = work.code(col, row)
        const at = block + TILES_AT + 16 * t
        const drawn = tileTexture(settings, rand, code)
        const wet = wetCode(settings, code)
        const mined = !wet && mines[mineIndex(col, row)] === 1
        const texture = mined ? settings.mineTextures + Math.trunc(drawn / 4) : drawn
        view.setUint16(at + 0xa, (work.turn(col, row) & 7) | ((texture & 0xff) << 8), true)
        view.setUint16(at + 6, tileType(settings, code) | (wet ? WATER_BIT : 0) | (mined ? MINE_BIT : 0), true)
      }
    }
  }
}

/** The PMG buffer of a generated level: its heights, then its tiles, `mines` the mine grid (`mineTiles.ts`). */
export function writePmg(work: GenWork, rand: CrtRand, settings: GenSettings, mines: Uint8Array): Uint8Array {
  const pmg = new Uint8Array(BLOCKS_PER_SIDE * BLOCKS_PER_SIDE * BLOCK_SIZE)
  const view = new DataView(pmg.buffer)
  writeHeights(work, view)
  writeTiles(work, rand, settings, mines, view)
  return pmg
}
