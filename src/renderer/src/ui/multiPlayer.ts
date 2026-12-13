// MULTI-PLAYER — record 16, on SELECT TEAM's kind-2 layout.
//
// Record 16 wears kind 2 (`frontend/fifty-two-menus.md`), so the console, the
// carriage, the reel, the lamp, the motion and the mouse are the kind's own,
// `ui/kindTwo.ts`, the same as SELECT TEAM's. Its six items are title 59
// MULTI-PLAYER over TEAM A..D, DONE and NETWORK, and what each row prints is
// `lib/game/multiPlayerRows.ts`: a TEAM row its slot's word with a running
// number (PLAYER 1, PLAYER 2, CPU 1, OFF), never the words TEAM A.
//
// **No pig.** The pig on the turntable is record 3's: the display is switched
// on only by 0x426610, and none of its seven callers is on record 16's way
// (`frontend/multi-player-rows.md`).
//
// What is not built, each with the issue that owns it:
//
// - **The slots do not move**, and they are not the exe's defaults. The exe
//   opens on A and B PLAYER, C CPU, D OFF (0x41AA70) and SELECT on a TEAM row
//   steps it PLAYER → CPU → OFF (0x42B738); DONE refuses, with a sound, when
//   the slots make no game (0x42BFCD). Here the four stand at two PLAYERs and
//   two OFF, because the battle DONE opens fields two sides:
//   senyaak/pigs-of-worldwar#693.
// - **NETWORK leads nowhere yet** — record 47 and the screens after it:
//   senyaak/pigs-of-worldwar#701.
// - **DONE goes straight to a battle on LIBERATE.** The exe's DONE is action
//   11 to record 28, MULTI-PLAYER SELECT LEVEL: senyaak/pigs-of-worldwar#694.
// - **Record 16's own furniture** — the four team slots' art and the sine
//   wobble the furniture arm draws from 0x41D099, on the four slot springs
//   the update steps (0x4242AD..0x42432F): senyaak/pigs-disasm#643.

import { byId } from './dom'
import { feText } from './barScreen'
import { initKindTwo } from './kindTwo'
import type { KindTwoScreen } from './kindTwo'
import {
  MULTI_PLAYER_TITLE,
  MultiPlayerRow,
  ROW_COUNT,
  SlotState,
  fielded,
  multiPlayerRows
} from '../../../lib/game/multiPlayerRows'
import type { RowWords, Slots } from '../../../lib/game/multiPlayerRows'

/**
 * How the four slots stand. Two players and two empty, because that is what
 * the battle can field — see the header. Not a default a player may move away
 * from yet; it is the only arrangement there is.
 */
const SLOTS: Slots = [SlotState.Player, SlotState.Player, SlotState.Off, SlotState.Off]

/**
 * Which map DONE opens.
 *
 * The original goes to MULTI-PLAYER SELECT LEVEL (105) from here — SURVIVAL
 * and DEATH MATCH over its own list of arena names (720-744) — and that
 * screen is not built, so there is nowhere to choose from. LIBERATE is picked
 * because it is a shipped map that fields two real squads: a saboteur, a hero
 * and three grunts against four spies and a gunner, off its own spawn
 * markers. The training ground the ONE PLAYER bar opens carries one side of
 * one pig and so cannot be taken in turns.
 */
const DEFAULT_MAP = 'LIBERATE'

/**
 * Whether DONE's battle is a DEATH MATCH: no. The death match is record 28's
 * item 3 (`[0x5207A9]`, 0x4282BC; senyaak/pigs-of-worldwar#694) and its score
 * game is senyaak/pigs-of-worldwar#542; until then every game off this screen
 * is a survival game, and ends on the skirmish table (ui/battleResults.ts).
 */
const DEATH_MATCH = false

export type MultiPlayerScreen = KindTwoScreen

/**
 * How many PLAYERS a battle off this screen is for: every slot that is not
 * OFF, a CPU slot included (`frontend/multi-player-slots.md`, 0x42BFB6). Two
 * today, both PLAYER. It is the battle's `[0x5206F0]` everywhere the exe asks
 * it: which map records exist (lib/game/muster.ts, `fieldMap`), the record each
 * pig is built from (lib/game/classRecords.ts), who drops in, whether the
 * commando is spared the water (lib/game/drowning.ts) and the pause's abort
 * row (lib/game/pauseMenu.ts).
 */
export const playersFielded = (): number => fielded(SLOTS)

/** A row's words as they read: the fetext word, and its number after a space
 * — the exe appends `" %d"` (0x4C0E74). Nothing until the strings are in. */
const read = (row: RowWords): string => {
  const word = feText(row.text)
  return row.number === null || word === '' ? word : `${word} ${row.number}`
}

export function initMultiPlayer(handlers: {
  /** Start the battle on a map, for this many players, a death match or not. */
  onStart: (map: string, players: number, deathMatch: boolean) => void
  /** Back to the main menu. */
  onBack: () => void
}): MultiPlayerScreen {
  return initKindTwo({
    canvas: byId<HTMLCanvasElement>('mp-screen'),
    title: MULTI_PLAYER_TITLE,
    count: ROW_COUNT,
    scroll: null,
    rows: (lit) =>
      multiPlayerRows(SLOTS, lit).map((row) => ({
        text: read(row),
        shade: row.shade
      })),
    // Record 3's pig and turntable are not on this record — see the header.
    pig: false,
    underlay: () => {},
    onStep: () => {},
    // Only DONE leads anywhere yet; a TEAM row and NETWORK stay (the header).
    choose: (row) => (row === MultiPlayerRow.Done ? () => handlers.onStart(DEFAULT_MAP, playersFielded(), DEATH_MATCH) : null),
    onBack: handlers.onBack
  })
}
