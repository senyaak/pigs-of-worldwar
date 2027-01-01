// AFTER THE CAMPAIGN'S STOP: MULTI-PLAYER's screens with no side in play
// (`army/campaign-lap.md` § 7 in the disasm repo).
//
// FINAL first won with three or more fallen leaves the side count at 0
// (lib/game/missionStep.ts) and opens the front end on MULTI-PLAYER SELECT
// LEVEL. What is there then is an exe defect, built as the exe has it
// (docs/facts/exe-fixes.md):
//
// - one level of each list is lit (lib/game/skirmishLevels.ts);
// - a level picked opens the PLAYER screen on team record 0, which is the
//   campaign's own army (0x42A2C8..0x42A2E2), and NEXT PLAYER is START GAME at
//   once, side 1 not being below the count 0 (0x42BF4F..0x42BF64);
// - START GAME loads the level until the exe faults (lib/game/exeFault.ts,
//   `LOAD_NO_SIDE`).
//
// **The screen's marks are the sides', not the army's.** Which side has been
// dressed, which nation it was given and which names were typed are kept per
// side (0x4C1F48, 0x4C1F58, 0x51A878) from the last set-up on, until MULTI-PLAYER
// is entered (0x42CF55..0x42CF8D). Side 0's stand for the campaign's army: with
// none it is dealt anew as any new side is (`openSide`), and with one it stays
// as the campaign left it.
//
// Pure: a campaign and the last set-up in, sides out.

import { NOBODY } from './multiPlayerSetup'
import type { SetUpSide, SideNumber } from './multiPlayerSetup'
import { SlotState } from './multiPlayerSlots'
import type { Game } from './game'
import { FIELDED, standing } from './roster'
import type { SaveGame } from './save'

/** The side count the stop leaves, `[0x5206F0]` and `[0x51C568]` (0x450A63..0x450A6A). */
export const STOPPED_SIDES: Game['playerCount'] = 0

/**
 * The sides the PLAYER screen works on after the stop: the campaign's army as
 * the first, over the marks `last`, the last set-up, left. The other sides of
 * `last` stay behind it: they are in no game, and the nations they kept are
 * still taken for CHANGE TEAM (0x42B914..0x42B92F).
 */
export function stoppedSides(save: SaveGame, last: readonly SetUpSide[]): SetUpSide[] {
  const marks =
    last.length > 0
      ? { picked: last[0].picked, renamed: last[0].renamed, visited: last[0].visited }
      : { picked: NOBODY, renamed: Array.from({ length: FIELDED }, () => false), visited: false }
  const army: SetUpSide = {
    playedBy: SlotState.Player,
    nation: save.nation,
    name: save.name,
    pigs: save.squad.map((pig) => ({
      name: pig.name,
      identity: pig.identity,
      face: pig.face,
      origin: pig.origin,
      rank: pig.rank,
      missions: pig.missions,
      score: pig.score,
      here: standing(pig)
    })),
    ...marks
  }
  return [army, ...last.slice(1)]
}

/** The PLAYER screen's entry clears the army's promotion points, dealt anew or
 * not (0x42D23E). */
export const withoutPoints = (save: SaveGame): SaveGame => ({ ...save, tokens: 0 })

/** What SELECT on the PLAYER screen's last action does. */
export enum NextGoes {
  /** The next side's PLAYER screen. */
  Side = 'side',
  /** START GAME: the battle. */
  Battle = 'battle',
  /** START GAME with no side: the load the exe faults in. */
  Fault = 'fault'
}

/** NEXT PLAYER on side `at`'s screen, with `inPlay` sides in the game: the next
 * side while its number is below the count, otherwise the launch
 * (0x42BF4F..0x42BF8E). */
export function nextPlayerGoes(at: SideNumber, inPlay: Game['playerCount']): NextGoes {
  if (at + 1 < inPlay) return NextGoes.Side
  return inPlay === STOPPED_SIDES ? NextGoes.Fault : NextGoes.Battle
}
