// CHEAT LEVEL SELECT — record 44, the list a team named NAUGHTY PIGS gets in
// place of the next mission.
//
// Every rule here is the exe's (`frontend/cheat-mission-select.md` in the
// disasm repo):
//
// - **The way in is the team's NAME.** Each time the squad screen (record 12)
//   is entered, 0x42B1F0 compares the team's name with fetext 747, NAUGHTY
//   PIGS — exact letters, the one space — and raises the cheat's flag on a
//   match (0x42B1FD, 0x42B253; cleared first on every run, 0x42B202). START
//   MISSION then goes to record 44 instead of the launch, and the flag wins
//   over PLAY TRAINING MISSION? (0x42C10E..0x42C12A).
// - **The same match gives the team 99 promotion points**, a plain store over
//   whatever it had, on every run (0x42B24D; lib/game/squadEntry.ts has when).
// - **26 rows, the campaign's own maps in its own order**, each printed as the
//   map's RAW name — `MAP_NAMES[CAMPAIGN[i]]`, the tables at 0x4D17F0 and
//   0x4D1990 (0x429280..0x4292AE); the count is written at 0x427DE1.
// - **The lit item is pinned to the fourth box and the LIST scrolls past it.**
//   The selection routine holds the record's row at 3 (0x427D9F) and folds
//   every move into a cursor of its own, clamped to 0..25 — no wrap
//   (0x427D96..0x427DF1). The drawer prints the items within three of the
//   cursor, each in box `3 + item − cursor` (0x4291D8..0x42920C).
// - **Every row is written PLAIN**, the lit one too: record 44 is the one
//   record whose rows never take the light colour (0x429191..0x4291BA).
// - **The list opens on the campaign's own position**: the record's enter
//   action seeds the row with `position + 3` and the cursor with 0
//   (0x42D2AC..0x42D2BD), and the selection routine the arrival runs folds
//   the difference in (0x42A4F6..0x42A502 → 0x427D71).
// - **SELECT plays the lit mission and MOVES the campaign there**: kind 2's
//   select arm sends record 44 to the launch, record 22 (0x42BC0C..0x42BC15),
//   and the launch takes the map off the cursor and writes the cursor into the
//   team's position byte (0x41A2D5..0x41A2F7).
//
// Pure: a name, a cursor, a save in; a decision, rows, a save out.

import { CAMPAIGN, MAP_NAMES } from './missions'
import type { SaveGame } from './save'
import { Shade, shadeOf } from './textShade'

/** fetext 747, NAUGHTY PIGS — the string 0x42B1F0 compares the team's name
 * with (`push 0x2EB` at 0x42B1FD). */
export const NAUGHTY_PIGS_TEXT = 747

/** fetext 151, CHEAT LEVEL SELECT — record 44's title (`frontend/menus.js`). */
export const CHEAT_TITLE = 151

/** How many items the list holds: written into the record at 0x427DE1. */
export const CHEAT_ITEMS = 26

/** The kind-2 box the lit item stands in: the record's row pinned at 3
 * (0x427D9F). */
export const CHEAT_PIN = 3

/** The boxes the list is drawn in: the items within three of the cursor
 * either way (0x4291D8..0x4291EB), boxes 0..6 of the kind's eight. */
export const CHEAT_BOXES = 2 * CHEAT_PIN + 1

/** The colour every row is asked for, the lit one included: (80, 80, 45)
 * (0x429199, 0x4291A0; the light (120, 120, 75) is skipped for record 44 at
 * 0x4291A7). */
const ROW_COLOUR = [80, 80, 45] as const

/** One of the seven boxes as the drawer leaves it: a map's raw name, or
 * nothing where the window runs past either end of the list. */
export interface CheatRow {
  text: string
  shade: Shade
}

/**
 * Whether a team of this name gets the level select. The compare is a plain
 * `strcmp` of the name against the fetext string, so it is the exact letters
 * and nothing else (0x42B212..0x42B246). An empty string — the words not yet
 * read — matches nothing.
 */
export function isNaughtyPigs(team: SaveGame['name'], naughtyPigs: SaveGame['name']): boolean {
  return naughtyPigs !== '' && team === naughtyPigs
}

/** The promotion points a NAUGHTY PIGS team is given (0x42B24D). */
export const NAUGHTY_POINTS = 99

/** The compare's write on a match: the points are 99, however many they were.
 * Any other team comes back as it was, the same object. */
export function naughtyPoints(save: SaveGame, naughtyPigs: SaveGame['name']): SaveGame {
  if (!isNaughtyPigs(save.name, naughtyPigs) || save.tokens === NAUGHTY_POINTS) return save
  return { ...save, tokens: NAUGHTY_POINTS }
}

/** Keep a cursor on the list: 0..25, the selection routine's two clamps
 * (0x427DAD..0x427DB1, 0x427DE9..0x427DF1). */
const onList = (cursor: SaveGame['position']): SaveGame['position'] => Math.min(Math.max(cursor, 0), CHEAT_ITEMS - 1)

/** Where the cursor stands when the screen arrives: the campaign's position,
 * held on the list — a finished campaign's 26 lands on the last row. */
export function cheatOpen(position: SaveGame['position']): SaveGame['position'] {
  return onList(position)
}

/** One press up (−1) or down (+1): the cursor moves and stops at either end;
 * it never wraps. */
export function cheatStep(cursor: SaveGame['position'], by: number): SaveGame['position'] {
  return onList(cursor + by)
}

/** The map an item of the list is: the campaign's order, by the same index. */
const itemName = (item: SaveGame['position']): (typeof MAP_NAMES)[number] | '' => {
  const id = CAMPAIGN[item]
  return id === undefined ? '' : MAP_NAMES[id]
}

/** What the seven boxes print with the cursor on `cursor`: box `i` holds item
 * `cursor − 3 + i`, blank past either end of the list. */
export function cheatRows(cursor: SaveGame['position']): CheatRow[] {
  const shade = shadeOf(ROW_COLOUR)
  return Array.from({ length: CHEAT_BOXES }, (_, box) => {
    const item = cursor - CHEAT_PIN + box
    return {
      text: item >= 0 && item < CHEAT_ITEMS ? itemName(item) : '',
      shade
    }
  })
}

/** The campaign as SELECT leaves it for the launch: its position is the
 * chosen item. An unchanged position is the same save. */
export function cheatPick(save: SaveGame, cursor: SaveGame['position'], now: SaveGame['savedAt']): SaveGame {
  const position = onList(cursor)
  return position === save.position ? save : { ...save, position, savedAt: now }
}
