// `Pig::MayAct` read off the battle: the one answer the player's press, the
// aim keys, the aim view's camera and the computer all ask for
// (lib/game/mayAct.ts; `weapons/fire/may-act.md`, 0x467A10).

import { mayAct } from '../mayAct'
import { drawSeconds } from '../weaponDraw'
import type { BattleCore } from './core'
import { gesturing } from './waits'

/**
 * Whether the acting pig is getting its weapon out, on foot: the clip the
 * hands started (lib/game/battle/hands.ts), and the frame before they do — the
 * exe empties the hand of its model and starts the clip in the call that takes
 * the skill (0x469100, 0x46911A), where the hands here see it at the frame's
 * end. Off foot nothing is drawn (0x4690D5 → 0x4691B1).
 */
const drawing = ({ game, indoors, clips, state }: BattleCore): boolean => {
  const { currentPig: pig } = game
  if (indoors.inside(pig) !== null) return false
  return pig.holding === state.holding ? state.readying > 0 : drawSeconds(pig.holding, clips) > 0
}

/** **Whether the acting pig may act now.** */
export const pigMayAct = (core: BattleCore): boolean => {
  const { game, indoors, jetpack, drowning, attack, state } = core
  const { currentPig: pig } = game
  return mayAct({
    holding: pig.holding,
    // A standing jump is state 5 from the first frame of its crouch (0x46C243).
    airborne: state.loco.airborne !== null || state.loco.windUp > 0 || jetpack.holds(pig),
    gettingUp: state.loco.getUp > 0,
    packOn: jetpack.worn(pig),
    drawing: drawing(core),
    // Going in zeroes the count (`objects/building-to-vehicle.md`, 0x469F7B),
    // and a pig inside is not on the map to be wedged.
    wedged: state.loco.wedgedFrames > 0 && indoors.inside(pig) === null,
    soaked: drowning.soaked(pig) > 0,
    attacking: attack.striking() || gesturing(core)
  })
}
