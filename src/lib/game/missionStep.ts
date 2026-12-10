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
//   the lap byte at 0 (0x450A63..0x450A6A);
// - on a later lap, whatever the fallen, the lap byte becomes 2 and the
//   position 1 (0x450A76..0x450A9B).
//
// This takes the fallen count as given. The exe's is how many of the eight
// slots carry an order of death (0x4509DE..0x4509EA), and a pig that fell in
// an earlier battle and came back keeps its order until it fights again
// (0x4509F5), so a reserve pig is counted — a defect of the exe
// (`army/campaign-lap.md` § 1). The remake clears the order when a pig gets
// up (`lib/game/roster.ts`, `regroup`), so what its caller passes today is
// only the pigs down now; building the exe's count, and where the stop it
// gives leads (MULTI-PLAYER SELECT LEVEL, `army/campaign-lap.md` § 6), is
// senyaak/pigs-of-worldwar#706's R6. What else that step writes on the army
// — the classes, the nation, the points — and what the save keeps of it is
// #706 too; the save still steps 25 to 26 whatever the fallen
// (`lib/game/save.ts`, `finishMission`). The victory films read the two
// bytes as this gives them (`lib/game/films.ts`).

import type { SaveGame } from './save'

/** The lap byte `team+0x54`: 0 on the first lap, 1 on the second, 2 after it. */
export type LapByte = number
/** The pigs fallen, as the caller counts them; the exe counts the eight slots
 * carrying an order of death (0x4509DE..0x4509EA), which the remake does not
 * yet (senyaak/pigs-of-worldwar#706). */
export type FallenCount = number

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
  if (played.lap !== 0) return { position: 1, lap: 2 }
  if (fallen <= FINISH_FORGIVES) return { position: 1, lap: 1 }
  return { position, lap: 0 }
}
