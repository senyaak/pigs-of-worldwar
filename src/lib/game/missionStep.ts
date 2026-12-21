// THE STEP A WON MISSION GIVES THE CAMPAIGN — the position byte and the lap
// byte as `Team::EndOfMission` leaves them (`army/campaign-lap.md` § 1,
// 0x450A19..0x450A9B).
//
// The position `team+0x53` steps by one (0x450A19..0x450A20), and only when
// it reaches 26 does anything more happen (0x450A23):
//
// - on the first lap (the lap byte `team+0x54` is 0) with two or fewer pigs
//   fallen (0x450A2E), the lap byte becomes 1 and the position 1
//   (0x450A35..0x450A3D);
// - on the first lap with three or more fallen, the position STAYS at 26 and
//   the lap byte at 0 (0x450A63..0x450A6A): the campaign stops;
// - on a later lap, whatever the fallen, the lap byte becomes 2 and the
//   position 1 (0x450A76..0x450A9B).
//
// The fallen it counts are `endFallen`'s, the exe's own count over the eight
// slots, a reserve pig included — a defect (docs/facts/exe-fixes.md). What
// else the step writes on the army, and what the save keeps of it, is
// `finishMission` (lib/game/save.ts); the victory films read the two bytes as
// this gives them (lib/game/films.ts).

import { SQUAD_SIZE, standingCount, type Pig } from './roster'
import type { SaveGame } from './save'

/** The lap byte `team+0x54`: 0 on the first lap, 1 on the second, 2 after it. */
export type LapByte = number
/** The pigs fallen, as `Team::EndOfMission` counts them (`endFallen`). */
export type FallenCount = number

/** The first lap. */
export const FIRST_LAP: LapByte = 0
/** The second, against the former nation (0x450A3A). */
export const SECOND_LAP: LapByte = 1
/** After the second completion (0x450A78). */
export const LAPS_DONE: LapByte = 2

/** The position at which `Team::EndOfMission` acts (`cmp al, 1Ah`, 0x450A23). */
export const CAMPAIGN_END = 26

/** The most fallen the first finish forgives (`≤ 2`, 0x450A2E). */
export const FINISH_FORGIVES = 2

/** The two bytes the films read: the position `team+0x53` and the lap byte
 * `team+0x54` (`[0x51F17B]` and `[0x51F17C]` on the player's team). */
export interface CampaignStep {
  position: SaveGame['position']
  lap: LapByte
}

/** The position and lap byte after winning `played`, with `fallen` pigs
 * fallen. */
export function missionStep(played: CampaignStep, fallen: FallenCount): CampaignStep {
  const position = played.position + 1
  if (position !== CAMPAIGN_END) return { position, lap: played.lap }
  if (played.lap !== FIRST_LAP) return { position: 1, lap: LAPS_DONE }
  if (fallen <= FINISH_FORGIVES) return { position: 1, lap: SECOND_LAP }
  return { position, lap: FIRST_LAP }
}

/** Whether a step wrapped the campaign round to position 1: the two arms that
 * make every pig a Grunt and clear the points (0x450A40..0x450A56,
 * 0x450A82..0x450A9B). */
export const wrapped = (played: CampaignStep, step: CampaignStep): boolean => step.lap !== played.lap

/**
 * `Team::EndOfMission`'s fallen count, `[esp+0x10]`: when the recount of the
 * slots holding a pig (0x450930) is under eight (0x4509C2..0x4509C8), every
 * one of the eight slots whose order of death `+0x2C` is not −1
 * (0x4509D6..0x450A08); with all eight standing, 0. `squad` is the roster as
 * the writeback left it (lib/game/roster.ts, `writeBack`).
 *
 * The debrief counts the empty slots among the first five (lib/game/roster.ts,
 * `fallenCount`). The two disagree over a pig that fell in an earlier battle,
 * got up and has sat in reserve since: it keeps its order, and this counts it
 * again — a defect of the exe (`army/campaign-lap.md` § 1, 0x4509E5), built as
 * it is.
 */
export function endFallen(squad: readonly Pig[]): FallenCount {
  if (standingCount(squad) >= SQUAD_SIZE) return 0
  return squad.filter((pig) => pig.deathOrder !== -1).length
}
