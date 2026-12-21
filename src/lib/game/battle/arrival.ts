// THE PIGS THAT START OFF THE FIELD COMING IN — at the top of the turn the
// handover count reaches theirs, by aeroplane and under a canopy.
//
// `[exe]` `parachute/drop-heights.md` § The arrival and `army/final-army.md`
// § 5: `Game::NextTurn` picks the turn's pig and then runs 0x496E00, whose
// walker 0x4973A2..0x49743C lets the waiting pigs in (lib/game/game.ts,
// `letIn`) and hands each to the arrival 0x467820 (lib/game/dropIn.ts,
// `arrive`), with `[game+0x535]` up (0x4973EB): the start of the turn waits
// for whatever is coming down before its card goes up (mode 4's arm,
// 0x491119..0x491198, `parachute/notes.md` § The player can cut the canopy).

import type { BattleCore } from './core'

/**
 * Let in every off-field pig whose handover has come, and lift each one.
 * Answers whether anyone came in — the turn's card then waits for them to land
 * (lib/game/battle/handover.ts, `arrivalBeat`).
 */
export const letIn = (core: BattleCore): boolean => {
  const { game, dropIn, state } = core
  const coming = game.letIn()
  // A pig the score game sent back gives its point up and comes down from
  // where the respawn left it (0x46784B, lib/game/respawn.ts).
  for (const pig of coming) dropIn.arrive(pig, core.respawns.arrived(pig))
  if (coming.length > 0) state.arriving = true
  return coming.length > 0
}
