// THE TURN CLOCK'S HOLD: the game's one flag that stops a turn's clock, and
// what the skill's own record does to it at the shot.
//
// Read whole in `turns/clock-hold.md` (the disasm repo). The turn clock is a
// start stamp the mode machine pushes forward while it holds (0x48FEAE): it
// holds in modes 0..4, 8 and 9 by their number, and in every other mode only
// while `[game+0x4D8]` is up (0x48FECD). Every writer of that flag is listed
// in the note:
//
// - a press of FIRE raises it (0x493B50), the moment the charge is above
//   nought — at once for a skill with no gauge, from the first frame of the
//   charge for one with a gauge;
// - `Game::EndTurn` raises it (0x4944B0);
// - `Pig::Shoot`'s head lets it go (0x479FAF) for a skill whose record has
//   neither a wait (+0x18) nor "watch the hurt" (+0x1D);
// - the post-shot wait's planted-charge arm lets it go (0x494607), the moment
//   it hands the pig back with the charge's seconds;
// - `Game::NextTurn` lets it go (0x48F591);
// - the map script's move-to-objective crate and medal raise it (0x4A7A5F,
//   0x4A7CB1), and that crate's landing or a touch lets it go (0x466421,
//   0x46651C; lib/game/crateClock.ts). A door clip's end is a shot of 60 or
//   61, which lets it go too (lib/game/battle/doors.ts), for a passenger 62
//   EJECT PIG put out as well (lib/game/ejectPig.ts).
//
// So an ordinary weapon holds the clock from its press to the end of the
// turn, and the skills that keep the turn without a wait let it run again
// from the shot. Pure, and a table: nothing here knows when a shot happens,
// only what it does to the hold.

import type { Pig } from './game'
import { SKILL } from './skills'
import { hurryFor } from './spend'

/** A skill a pig can hold. */
type Skill = NonNullable<Pig['holding']>

/** Where the hold stands. */
export enum ClockHold {
  /** The clock runs. */
  Down,
  /** The clock is held. */
  Up,
  /**
   * Held, and let go when the pig has finished laying its charge and is
   * handed back with the charge's seconds (0x494607): the flag is up as in
   * `Up`, the remake only remembers which writer lowers it.
   */
  UpUntilHandBack,
  /**
   * Held here, with the clock's tick sounding on: 53 MEDIC and 55 HIDE. In
   * the exe they are fired by the skill menu and raise no hold, so its tick
   * goes on through them (`turns/clock-hold.md` § 53 MEDIC and 55 HIDE). The
   * clock's own count through them is
   * [#959](https://github.com/senyaak/pigs-of-worldwar/issues/959), which
   * leaves the hold `Down` for them and this value without a writer.
   */
  UpTicking
}

/** The hold a press that went anywhere raises (0x493B50), and for 53 and 55,
 * which the menu's SELECT fires instead (0x4935E5), the one above. */
export const holdAtPress = (pressed: Pig['holding']): ClockHold =>
  pressed === SKILL.MEDIC || pressed === SKILL.HIDE ? ClockHold.UpTicking : ClockHold.Up

/**
 * The skills whose record has "watch the hurt" (+0x1D) clear — the thirteen
 * that keep the turn (lib/game/spend.ts) with 50 JETPACK added and 66
 * SURRENDER taken out, measured over all 67 records (`turns/notes.md` § The
 * per-SKILL wait).
 */
const HURT_UNWATCHED = new Set<Skill>([0, 35, 36, 37, 38, 50, 52, 54, 60, 61, 62, 63, 64])

/**
 * Whether the shot with this skill lets the clock go: +0x1D and +0x18 both
 * clear (0x479F98, 0x479FA2, 0x479FAF). Of the skills a player meets that is
 * the mines, the jetpack, the healing hands, the pickpocket and the two doors;
 * the two TNTs carry a wait and are let go later (`holdAfterShot`).
 */
export const letsGoAtShot = (skill: Skill): boolean => HURT_UNWATCHED.has(skill) && hurryFor(skill) === 0

/** The hold after a shot with `skill`. Shoot only ever lowers it. */
export const holdAfterShot = (hold: ClockHold, skill: Skill): ClockHold => {
  if (hold === ClockHold.Down || letsGoAtShot(skill)) return ClockHold.Down
  // A charge with a wait keeps the flag up past its shot, until the wait's
  // own arm hands the pig back (0x494607).
  if (hurryFor(skill) > 0) return ClockHold.UpUntilHandBack
  return hold
}
