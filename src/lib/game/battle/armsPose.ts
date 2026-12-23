// WHETHER THE ARMS HOLD THE WEAPON UP after the water took them (#970). The splash
// clears the weapon's own animation channel (`weapons/fire/may-act.md`,
// 0x47030A..0x470313), and nothing asks for the aim pose every frame: it is set by
// events, and stays off until one of them comes.
//
// - **A way out of the water**: the step ashore (0x46BE63) and the lift-off
//   (0x46BFCF), each only when its new point is dry. A climb onto a thing with
//   the water still under it is neither, and leaves the pig out of the water, so
//   no later step is either.
// - **The aim moved** on foot (0x492D30, 0x492DCA → 0x46A8FC..0x46A91E), by 8's
//   own rounds too (0x479CBD). Any other gun's shot has no clip and sets nothing.
// - **Another weapon drawn** (0x46E7EE).
// - **The end of an attack's clip, and of the get-up after a flight** (0x46E757,
//   0x46ECA2). A plain landing sets nothing (0x46E9B2..0x46EA16).
//
// Inside a mount nobody sees the arms, and the way out empties the hand
// (lib/game/battle/doors.ts), so what is drawn after it is held up by its draw.
//
// The turn's start puts the weapon away (`Game::NextTurn`, 0x48F5DE), so the next
// pig, or the next turn, begins with nothing of it (`focus`,
// lib/game/battle/handover.ts).

import { caughtGettingUp } from '../locomotion'
import { SKILL } from '../skills'
import type { BattleCore } from './core'

export enum ArmsPose {
  /** Nothing has taken it off: the weapon is held up whenever one is. */
  Up,
  /** In the water. */
  Wet,
  /** Out of it, and nothing has put it back yet. */
  Down,
  /** A clip plays whose end puts it back. */
  Due
}

/** One frame of it, once the pig's clip for the frame is on. */
export const updateArmsPose = (core: BattleCore): void => {
  const { query, sights, swings, state } = core
  const { loco } = state
  /** An attack's clip plays, or the get-up after a flight, in the air included. */
  const busy = swings.swinging() || loco.airborne !== null || caughtGettingUp(loco)
  if (loco.swimming) {
    state.armsPose = ArmsPose.Wet
    return
  }
  if (state.readying > 0) state.armsPose = ArmsPose.Up
  switch (state.armsPose) {
    case ArmsPose.Up:
      return
    case ArmsPose.Wet:
      state.armsPose = query.isWater(loco.x, loco.z) ? ArmsPose.Down : ArmsPose.Up
      return
    case ArmsPose.Down:
      if (sights.handed() !== 0 || climbs(core)) state.armsPose = ArmsPose.Up
      else if (loco.airborne === null && busy) state.armsPose = ArmsPose.Due
      return
    case ArmsPose.Due:
      if (!busy) state.armsPose = ArmsPose.Up
  }
}

/** Whether 8's burst is on its way: its sights climb with every round, which is a
 * change of the aim (`weapons/fire/burst.md` § 8, 0x479CBD). */
const climbs = ({ attack, state }: BattleCore): boolean => {
  const firing = attack.firing()
  return state.holding === SKILL.RIFLE_BURST && firing !== null && firing.phase === 'flight'
}
