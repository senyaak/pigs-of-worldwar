// A PIG'S MEDAL TALLY — the exe's word at `[pig+0x1DE]`, the two things that
// move it, and the sum of them the debrief reads (`squadTally`).
//
// - **Up by one** when the pig walks into a PROPOINT: `Pig::GiveSkill`'s arm
//   for pickup kind 3 is that increment and the whoop, and nothing else
//   (0x4659D2; `skills/crate-makers.md`, `objects/vehicle-touch.md`). A map's
//   own PROPOINT and the medal a finished object makes (lib/game/scriptDrop.ts,
//   opcodes 2 and 14) are the same model 0x17 and count alike.
// - **Down by the record's value** when an object of opcode **4** or **16** is
//   finished (`script/notes.md`, "Still open"): the arm (0x4AA3B0; 16 falls
//   into it at 0x4AA3A7, past the head of 13..18) takes field 15's high byte,
//   `[cmd+3]`, off the tally of the pig whose turn it is —
//   `[[game+0x4FC]+0x10]`, 0x4AA3BB..0x4AA3C6 — whatever it was that broke
//   the object. It
//   makes nothing and calls no beat; the sergeant says section **7**, file 08
//   (0x4AA3EF) — "I told you not to blow that up".
//
// The value byte goes through no table: the loader remaps it for opcodes 1, 7
// and 13 alone (0x4A624A). Every shipped record of opcode 4 carries 1.
//
// The tally goes nowhere near the pig's inventory. When the battle is over the
// exe writes it into the pig's roster slot (`+0x22`, 0x497A0B) and the
// debrief adds the five slots up as SIGNED words (`movsx`, 0x48488B), so a
// medal taken back is a medal less on the SPECIAL BONUS row (0x484CEB) and in
// the award (0x484EFF; `debrief/notes.md`).
//
// Pure: a record in, a number out, and the pigs' own counts.

import type { MapObject } from '../formats/pog'
import type { Pig, Player } from './game'

/** The two opcodes whose arm takes medals back (0x4AA814: 4 → 0x4AA3B0; 16 →
 * the shared head 0x4AA369, then 0x4AA3A7 into the same arm). */
export const TAKE_BACK_OPCODE = 4
export const GUARDED_TAKE_BACK_OPCODE = 16

/** The sergeant's section for a medal taken back (0x4AA3EF) — file 08. */
export const SARGE_TAKE_BACK = 7

/** How many medals finishing this record takes back — field 15's high byte —
 * or null for a record whose opcode takes none. The guard of 16 is the
 * caller's (lib/game/script.ts). */
export function takeBackOf(object: MapObject): number | null {
  const opcode = object.fields[14]
  if (opcode !== TAKE_BACK_OPCODE && opcode !== GUARDED_TAKE_BACK_OPCODE) return null
  return (object.fields[15] >> 8) & 0xff
}

/** The pig has walked into a medal (0x4659D2). */
export function medalTaken(pig: Pig): void {
  pig.medals++
}

/** `value` medals off the pig's tally — which may go below nought: the exe
 * subtracts and never looks (0x4AA3C6). */
export function medalsTakenBack(pig: Pig, value: number): void {
  pig.medals -= value
}

/**
 * What the debrief reads of the tallies when the battle is over: the signed
 * sum of side 0's pigs' — the player's, in the campaign. The battle writes
 * each pig's word into its own roster slot (0x497A0B), the dead pig's
 * included, and the debrief adds team 0's five slots as signed words
 * (`movsx`, 0x48488B) and nobody else's (0x48486F..0x484897): so a medal
 * taken back is one less, and a computer pig's PROPOINT is paid to nobody
 * (`debrief/notes.md` § The award, `debrief/edit-squad.md`).
 */
export const squadTally = (players: readonly Pick<Player, 'pigs'>[]): Pig['medals'] =>
  players.length === 0 ? 0 : players[0].pigs.reduce((sum, pig) => sum + pig.medals, 0)
