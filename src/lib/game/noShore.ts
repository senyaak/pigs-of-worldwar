// A pig with NO SHORE IN REACH: `Pig::MakeForShore` with no candidate on any of
// its eight rays (`water/notes.md` § Out of the water, `damage/remains.md` § The
// drowning with no way out picks it from the wrong tile, 0x4730D5..0x47321E).
//
// Two callers meet it, both the same routine's end: the end of a turn's swim
// (lib/game/walkAway.ts) and the walk home from past the line
// (lib/game/walkHome.ts). What the player sees, in the order the arm runs:
//
// - **no dying at all.** States 6 and 7 are skipped and nothing on the path sets
//   a clip: the pig goes from alive to removed on the spot, the death dispatcher
//   called straight away (0x4731F5);
// - **its kind from the wrong tile.** Bit 5, the water bit, of the tile at
//   index `(x & 0x3F) − ((z & 0x3F) << 6)` — the low six bits of the position,
//   not the tile it is on (0x473152..0x47317E) — gives kind 1, the wet death;
//   otherwise the masked type of the tile really under it, 0x0B, gives kind 2,
//   the swamp's (0x4731B0..0x4731ED); anything else kind 0, the land death,
//   boots and crates and all (0x4731F1). A defect of the exe, built as the exe
//   has it (docs/facts/exe-fixes.md);
// - **no kill for anyone.** The arm bumps the side counters (0x4730D5..0x47310D)
//   and never calls the kill handler 0x467DB0 (`damage/kill-handler.md` § The
//   deaths that reach none of them), so nobody's KILLS or damage dealt changes;
// - the turn handed on if it was the acting pig (0x4731FA..0x47320F), which the
//   battle does the moment it sees its acting pig dead (lib/game/battle/turnEnd.ts).
//
// Pure: a pig and a terrain query in, the death's announcement out.

import { TILE_WATER } from '../formats/pmg'
import { DeathKind } from './corpses'
import type { BattleEvent } from './events'
import type { Pig } from './game'
import { die } from './health'
import { SWAMP_TILE } from './terrain'
import type { TerrainQuery } from './terrain'

/**
 * The tile the first test reads, as a column and a row of the map: the low six
 * bits of the body's x and z, each made whole by truncating (`ftol` 0x4AE390 at
 * 0x473152 and 0x473163, then `and eax,0x3F`), and put through the same index the
 * real tile goes through (0x47316B against 0x4731DB). A negative coordinate keeps
 * its low bits as a two's complement word does.
 */
export const wrongTile = (x: number, z: number): { col: number; row: number } => ({
  col: Math.trunc(x) & 0x3f,
  row: Math.trunc(z) & 0x3f
})

/** The type byte of the tile at a column and row of the map, through its centre,
 * `(col << 9) − 0x3F00` (0x4732B0). The exe's map always holds all 64 × 64; a
 * query missing one is said, and read as a tile with no bits. */
const typeAt = (query: TerrainQuery, col: number, row: number): number => {
  const tile = query.tileAddress((col << 9) - 0x3f00, (row << 9) - 0x3f00)
  if (tile === null) {
    console.warn(`the map holds no tile at col ${col} row ${row}`)
    return 0
  }
  return tile.type
}

/**
 * The kind a pig at (x, z) with no shore in reach hands the death dispatcher
 * (`damage/remains.md`, 0x473170..0x4731F1): kind 1 when the wrong tile
 * (`wrongTile`) has the water bit, kind 2 when the tile really under the pig is
 * masked type 0x0B, kind 0 otherwise. The second test asks the type alone, no
 * water bit and no art.
 */
export const noShoreKind = (query: TerrainQuery, x: number, z: number): DeathKind => {
  const wrong = wrongTile(x, z)
  if ((typeAt(query, wrong.col, wrong.row) & TILE_WATER) !== 0) return DeathKind.Water
  return query.tileType(Math.trunc(x), Math.trunc(z)) === SWAMP_TILE ? DeathKind.Swamp : DeathKind.Land
}

/** The no-shore death: the pig's health gone, and the `killed` that tells the
 * corpse list its kind and the tally that it is nobody's kill (`noShore`,
 * lib/game/events.ts). */
export const noShoreDeath = (query: TerrainQuery, pig: Pig): Extract<BattleEvent, { kind: 'killed' }> => {
  die(pig)
  return { kind: 'killed', pig: pig.id, noShore: noShoreKind(query, pig.position.x, pig.position.z) }
}
