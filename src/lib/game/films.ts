// THE FILMS AFTER A WON MISSION — which of them play, by where the win left
// the campaign (`pigmap/films.md` § 2, 0x47E730..0x47E7D9).
//
// The host reaches the choice after the debrief, the newspaper and the
// battle's teardown, and only on a win continued with SPACE: its gates are
// the debrief's result (0x47E70E), not DEMO MODE (0x47E718) and the first
// team won (0x47E724). What it reads is the position byte and the lap byte
// as `Team::EndOfMission` has already stepped them (`lib/game/missionStep.ts`),
// and it picks out of a seven-name table, 0x4D18D0.
//
// The films play one after another, and nothing here skips the rest: the
// skip-the-rest flag `[0x520848]` ESC raises is read only by the cold start
// and the cheat show, so ESC ends the film on screen and the next still
// plays (0x47E7C9..0x47E7D4 read no `[0x520848]`).

import type { CampaignStep } from './missionStep'

/** A film, by the name the exe opens: `language\streams\<name>.bik`
 * (`pigmap/films.md` § The player, 0x43EE5B..0x43EEAF). */
export enum Film {
  Fmv03 = 'fmv 03',
  Fmv04 = 'fmv 04',
  Fmv05 = 'fmv 05',
  Fmv06 = 'fmv 06',
  Fmv07 = 'fmv 07',
  Fmv08 = 'fmv 08',
  Fmv09 = 'fmv 09'
}

/** The table 0x4D18D0, in its order: `fmv 03` … `fmv 09`
 * (strings 0x4D2054..0x4D1FAC). */
export const AFTER_WIN: readonly Film[] = [
  Film.Fmv03,
  Film.Fmv04,
  Film.Fmv05,
  Film.Fmv06,
  Film.Fmv07,
  Film.Fmv08,
  Film.Fmv09
]

/** The table's row the ending takes, `esi` = 5 (0x47E752): it plays `fmv 08`
 * and then the row after it, `fmv 09` (`[0x4D18E8]`, 0x47E7C9..0x47E7D4). */
const ENDING = 5
/** The position at which `fmv 07` plays, the last before FINAL
 * (`dec; cmp eax, 0x18`, 0x47E766..0x47E76C). */
const BEFORE_FINAL = 25
/** Its row (`esi` = 4, 0x47E76C). */
const BEFORE_FINAL_ROW = 4
/** A region is five positions (`idiv` by 5, 0x47E777..0x47E787). */
const REGION = 5

/** The row of 0x4D18D0 the stepped bytes pick, or −1 for none. */
function row(step: CampaignStep): number {
  if (step.position === 1 && step.lap > 0) return ENDING
  if (step.position === BEFORE_FINAL) return BEFORE_FINAL_ROW
  // (p − 1) mod 5 = 0 → (p − 1) / 5 − 1, so 6 is `fmv 03`, 11 `fmv 04` … 26
  // `fmv 07` again, and 1 is −1 (0x47E786..0x47E7AA).
  if ((step.position - 1) % REGION === 0) return (step.position - 1) / REGION - 1
  return -1
}

/** The films that play after a won mission, in order, for the position and
 * lap byte `Team::EndOfMission` left; none for most positions. */
export function filmsAfterWin(step: CampaignStep): readonly Film[] {
  const at = row(step)
  if (at < 0) return []
  return at === ENDING ? [AFTER_WIN[ENDING], AFTER_WIN[ENDING + 1]] : [AFTER_WIN[at]]
}
