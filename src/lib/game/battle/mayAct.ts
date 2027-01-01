// `Pig::MayAct` read off the battle: the one answer the player's press, the
// aim keys, the aim view's camera and the computer all ask for
// (lib/game/mayAct.ts; `weapons/fire/may-act.md`, 0x467A10).

import { mayAct } from '../mayAct'
import type { Pig } from '../game'
import { drawSeconds, drawsWeapon } from '../weaponDraw'
import type { BattleCore } from './core'
import { inTheDoor } from './doorClip'
import { gesturing } from './waits'

/** State 5, the acting pig off the ground (0x467A28, 0x468B96). A standing jump
 * is in it from the first frame of its crouch (0x46C243), and one asked for on a walk
 * from that frame on, the step it still takes there included (0x46B6B9, 0x46C199). */
export const offTheGround = ({ game, jetpack, state }: BattleCore): boolean =>
  state.loco.airborne !== null ||
  state.loco.windUp > 0 ||
  state.loco.jumpBehind !== null ||
  jetpack.holds(game.currentPig)

/** `[pig+0x388]` above 0 (0x467A7E, 0x468BA8). Going in zeroes the count
 * (`objects/building-to-vehicle.md`, 0x469F7B), and a pig inside is not on the
 * map to be wedged. */
export const wedged = ({ game, indoors, state }: BattleCore): boolean =>
  state.loco.wedgedFrames > 0 && !indoors.holdsBody(game.currentPig)

/** `[pig+0x384]` above 0 (0x467A88, 0x468BB2). */
export const soaked = ({ game, drowning }: BattleCore): boolean => drowning.soaked(game.currentPig) > 0

/** A shot pending or its attack running, `[pig+0x230]` and `[pig+0x2FC]`
 * (0x467AA4..0x467AAC, 0x468BBE..0x468BC6). */
export const attacking = (core: BattleCore): boolean => core.attack.striking() || gesturing(core)

/**
 * Whether this pig is mid-attack, `[pig+0x2FC]`: up from `Pig::Attack` (0x469743)
 * to the clip's end (0x46E70F), and a door's clip is one, the acting pig's, a
 * passenger's and a chum's alike (`objects/climb-hit.md`). `attacking` also holds
 * through the fuse before it, which the exe's byte does not; a pig in the water
 * has none, its press being refused (`soaked`).
 */
export const midAttack = (core: BattleCore, pig: Pig): boolean =>
  inTheDoor(core.state, pig) || core.ejects.has(pig) || (pig === core.game.currentPig && attacking(core))

/** Whether a skill taken in hand is out at once, with no clip: inside a mount,
 * off the ground or in the water (0x4690D5..0x4690E7 → 0x4691B1). */
export const drawsAtOnce = (core: BattleCore): boolean =>
  core.indoors.inside(core.game.currentPig) !== null || offTheGround(core) || soaked(core)

/**
 * Whether putting this skill away is heard: its draw clip played backward, whose
 * event 45 is the sound (0x469194, 0x4746AC). A skill that is not drawn has none
 * put on (0x493BD0; ACTION leaves it in the hand), nor has a pig the draw itself
 * plays none for (0x4690D5..0x4690E7 → 0x4692AE).
 */
export const stowsAloud = (core: BattleCore, skill: Pig['holding']): boolean =>
  skill !== null && drawsWeapon(skill) && !drawsAtOnce(core)

/**
 * Whether the acting pig is getting its weapon out, on foot: the clip the
 * hands started (lib/game/battle/hands.ts), and the frame before they do — the
 * exe empties the hand of its model and starts the clip in the call that takes
 * the skill (0x469100, 0x46911A), where the hands here see it at the frame's
 * end. Off foot nothing is drawn (`drawsAtOnce`).
 */
const drawing = (core: BattleCore): boolean => {
  const { game, clips, state } = core
  const { currentPig: pig } = game
  if (drawsAtOnce(core)) return false
  return pig.holding === state.holding ? state.readying > 0 : drawSeconds(pig.holding, clips) > 0
}

/** **Whether the acting pig may act now.** */
export const pigMayAct = (core: BattleCore): boolean => {
  const { game, jetpack, state } = core
  const { currentPig: pig } = game
  return mayAct({
    holding: pig.holding,
    airborne: offTheGround(core),
    gettingUp: state.loco.getUp > 0,
    packOn: jetpack.worn(pig),
    drawing: drawing(core),
    wedged: wedged(core),
    soaked: soaked(core),
    attacking: attacking(core)
  })
}
