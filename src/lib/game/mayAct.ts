// `Pig::MayAct` 0x467A10 — the gate every press of every pig goes through,
// read whole in `weapons/fire/may-act.md` (0x467A10..0x467ABD). One gate,
// asked by everybody: the player's press (lib/game/battle/firing.ts), the aim
// keys (lib/game/sights.ts), the aim view's camera (lib/game/battle/view.ts),
// and the computer, its fire (lib/game/fireStep.ts) and its arms
// (lib/game/ai.ts, `AiFacts['mayAct']`).
//
// Each of the exe's tests, and what the engine keeps of it:
//
// - the pause (0x467A1A) is not asked: no press, no aim key and no think is
//   run in it;
// - in the air (0x467A28): a jump from its crouch on (0x46C243), a fall, a
//   flight, a jetpack's ride and its canopy;
// - landing or getting up (0x467A35, 0x467A41): the locomotion's get-up, which
//   the clip's end or a move key ends;
// - a skill in hand, and not 64 BINOCULARS (0x467A49..0x467A56). A weapon
//   being put away is this test too: the remake empties the hand where the
//   exe's holster clip starts;
// - 50 JETPACK with its pack on the back (0x467A58..0x467A65);
// - the draw, on foot (0x467A67..0x467A7C, the hand with no model until its
//   event 45; 0x467A92..0x467AA2, the weapon channel on a clip 12..18). The
//   channel's test outlasts the model's, so the clip is the whole of both. A
//   draw off foot or in the water plays no clip (0x4690D5..0x4690E7 →
//   0x4691B1);
// - wedged in a wall (0x467A7E): `[pig+0x388]`, the wedge count
//   (lib/game/wedge.ts);
// - in the water (0x467A88): the frames in water, `[pig+0x384]`;
// - a shot pending (0x467AA4), from the press to the attack's start, and an
//   attack clip running (0x467AAC).
//
// No test reads the gauge: the exe raises `[pig+0x230]` at `Pig::Fire`
// (0x469374), which the release calls, so a pig may act all through its
// charge and the gate is asked again on every frame of it.
//
// Pure: the readings in, the answer out. `lib/game/battle/mayAct.ts` reads
// them off the battle.

import { SKILL } from './skills'

/** 64 BINOCULARS, which nothing gives and the gate refuses as it refuses an
 * empty hand (0x467A49..0x467A56; `skills/menu.md` § 63, 64, 66). */
export const BINOCULARS = 64

/** What the battle reads of the acting pig for the gate. */
export interface MayActReadings {
  /** `[pig+0x2F4]`, the skill in hand, or null for none. */
  holding: number | null
  /** State 5: jumping (its crouch included), falling, flying, under a canopy. */
  airborne: boolean
  /** A landing's clip, or the get-up after a flight, still playing. */
  gettingUp: boolean
  /** 50's pack on the back, `[pig+0x5C]` = 0x19 (lib/game/jetpack.ts, `worn`). */
  packOn: boolean
  /** The draw clip still running, on foot. */
  drawing: boolean
  /** The wedge count above 0 (lib/game/wedge.ts). */
  wedged: boolean
  /** Frames in water above 0 (lib/game/drowning.ts, `soaked`). */
  soaked: boolean
  /** A shot pending, or its attack clip running. */
  attacking: boolean
}

/** **`Pig::MayAct`**: true only when every test passes (0x467AB4). */
export const mayAct = (pig: MayActReadings): boolean =>
  pig.holding !== null &&
  pig.holding !== BINOCULARS &&
  // 50 needs its pack, and has no hand model (0x467A58..0x467A65).
  (pig.holding !== SKILL.JETPACK || pig.packOn) &&
  !pig.airborne &&
  !pig.gettingUp &&
  !pig.drawing &&
  !pig.wedged &&
  !pig.soaked &&
  !pig.attacking
