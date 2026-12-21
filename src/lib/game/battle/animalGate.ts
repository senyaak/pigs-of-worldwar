// THE FISH'S MODES — whether the battle is where a fish may leap
// (lib/game/fishLeap.ts, `objects/animals.md` § The fish): the game's mode 6
// NORMAL MODE, 7..9 the pauses, 10 the skill menu, 11 the wait for the pig's
// clip, or 18 (0x438CA3..0x438CD1, the names in `turns/notes.md`).
//
// The pauses step no world at all (`frontend/escape-and-pause.md`, 0x47FBB2),
// and mode 18 has no beat in this battle; what is left is the turn being
// played: the frame past every beat that holds the turn — the opening drop,
// the end of the game, the lost turn, the card at its top, the waits after a
// blow — with the turn not spent, or spent while the pig's clip still runs,
// the exe's mode 11 before its 13 (`turns/notes.md`, 0x494570).
//
// `[gap]` The exe also lets a fish leap in any other mode on a frame
// `[0x537FC0]` is 1 (0x438CD3): the world's "something moved this frame",
// written from some 25 places (`library/notes.md`), of which the remake keeps
// only a few, apart. Not built: see docs/facts/animals.md; the read is
// senyaak/pigs-disasm#958.

import type { Pig } from '../game'
import type { BattleCore } from './core'

/** The gate's place in the frame: after the beats that hold the turn. */
export const animalGate = (core: BattleCore, acting: Pig): void => {
  if (!core.state.spent || core.anim.animating(acting)) core.animals.leaping()
}
