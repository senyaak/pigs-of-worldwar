// START OF GAME WAITS for a generated level's landing: whether the first turn's
// card is held back until the world has stood still.
//
// `[exe]` `parachute/generated-drop.md` § What it holds up: `StartGame` raises
// `[game+0x535]` when it finds a pig under its canopy (0x49695C..0x4969A4), and
// with it up mode 1 asks for five still steps in a row (0x490C35..0x490C83). It
// runs ahead of the battle's first step, and again as the pregame card closes:
// - a network game opens with every pig still up, so it waits;
// - on one machine the first step under the card has landed them all, so it does
//   not, unless a FIRE already held takes the card before that step.
//
// `[gap]` A listed level's opening asks for the same still steps, and here its
// card goes up as the last pig lands: the rest of START OF GAME is
// senyaak/pigs-of-worldwar#1816.

import { DropLift } from '../parachute'
import type { BattleCore } from './core'

export const raiseOpeningWait = ({ dropIn, state }: Pick<BattleCore, 'dropIn' | 'state'>): void => {
  state.openingWaits = dropIn.live().some(({ pig }) => pig.drop === DropLift.Placed)
}
