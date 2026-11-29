// WHICH RECORD of the class table a pig is built from.
//
// The table at 0x4d02e0 holds 24 records of 128 bytes: a health, a walk grant
// and a kit each (lib/game/health.ts, lib/game/kits.ts). Records 0..16 are
// the classes' own. The pig constructor does not simply index it by the
// class: it turns the class into a record number first, and in a game of
// more than one player that number is the class's FAMILY, 17..22
// (`skills/class-records.md` § The picker, `Pig::Pig` 0x4669DE..0x466A65).
// So in such a game a pig's rank picks only its family, and its kit and
// health are that family's, the class's own row unread. The picker has no
// team test: the computer's pigs get the same.
//
// Record 23, the everything-unlimited kit, has an arm of its own in a game of
// one player, behind a flag that is only ever written 0 (0x5207A6, the same
// note § The flag at 0x5207A6 is never set). It never reaches a pig, so it is
// not here.
//
// Pure: a class and a player count in, a record out. No dice: the picker
// chooses by the class alone.

/** A record of the class table, 0..22 — the classes' own 0..16, the families
 * 17..22. */
export type ClassRecord = number

/**
 * The player count of a ONE-player game, the campaign's — the exe's
 * `[0x5206F0] == 1` test (the picker, 0x4669DE). Not how many sides stand on the map: a
 * campaign map fields two for one player (lib/game/muster.ts, `PLAYERS`).
 */
export const ONE_PLAYER = 1

/** The first family record — what a GRUNT is in a game of more than one
 * player (0x466A0A). */
export const FIRST_FAMILY: ClassRecord = 17

/**
 * The record a pig of `pigClass` is built from, in a game of `players`.
 *
 * One player: the class itself (0x4669F5). More: its family, by bands of the
 * class (0x466A0A..0x466A65) — 0 → 17, 1..3 → 18, 5..7 → 19, 8..10 → 20,
 * 11..13 → 21, and 4 or 14 and up → 22. Every class lands in one band.
 */
export function recordFor(pigClass: number, players: number): ClassRecord {
  if (players === ONE_PLAYER) return pigClass
  if (pigClass === 0) return 17
  if (pigClass >= 1 && pigClass <= 3) return 18
  if (pigClass >= 5 && pigClass <= 7) return 19
  if (pigClass >= 8 && pigClass <= 10) return 20
  if (pigClass >= 11 && pigClass <= 13) return 21
  return 22
}
