// `Pig::MayAct` 0x467A10 — the gate every press goes through, read whole in
// `weapons/fire/may-act.md` (0x467A10..0x467ABD) — as the computer's fire
// asks it (`ai/fire.md` § 3, 0x448CF4 and 0x448E97; lib/game/fireStep.ts).
//
// Each of the exe's tests that the engine keeps, and what keeps it:
//
// - in the air (0x467A28): the locomotion's flight;
// - landing or getting up (0x467A35, 0x467A41): the locomotion's get-up;
// - a skill in hand, and not 64 BINOCULARS (0x467A49..0x467A56);
// - 50 JETPACK with its pack on the back (0x467A58..0x467A65);
// - the draw, on foot (0x467A67..0x467A7C, the empty hand until its event 45;
//   0x467A92..0x467AA2, the weapon channel on a clip 12..18): the draw clip
//   the battle plays when the skill in hand changes. A draw off foot or in
//   the water plays no clip (0x4690D5..0x4690E7 → 0x4691B1);
// - in the water (0x467A88): the frames in water, `[pig+0x384]`;
// - a shot pending or an attack clip running (0x467AA4, 0x467AAC): the pig
//   committed to a blow (lib/game/battle/waits.ts, `committed`) — but not
//   while the gauge fills. The exe raises `[pig+0x230]` at `Pig::Fire`
//   (0x469374), which the release calls, and none of the gate's tests reads
//   the gauge, so a pig may act all through its charge: the fire's FIRE is
//   asked again on every held frame (0x448E97) and keeps the hold.
//
// The pause (0x467A1A) is not asked: the brain is never stepped in it. The
// wedge (0x467A7E) is not kept by the engine.
//
// Pure: the readings in, the answer out.

import { SKILL } from './skills'

/** 64 BINOCULARS, which nothing gives and the gate refuses as it refuses an
 * empty hand (0x467A49..0x467A56; `skills/menu.md` § 63, 64, 66). */
export const BINOCULARS = 64

/** What the battle reads of the acting pig for the gate. */
export interface MayActReadings {
  /** `[pig+0x2F4]`, the skill in hand, or null for none. */
  holding: number | null
  /** In the air: jumping, falling, flying, under a canopy. */
  airborne: boolean
  /** The landing's get-up still playing. */
  gettingUp: boolean
  /** 50's pack on the back, `[pig+0x5C]` = 0x19 (lib/game/jetpack.ts, `worn`). */
  packOn: boolean
  /** The draw clip still running, on foot. */
  drawing: boolean
  /** Frames in water above 0 (lib/game/drowning.ts, `soaked`). */
  soaked: boolean
  /** Committed to a blow (lib/game/battle/waits.ts, `committed`). */
  committed: boolean
  /** A gauge filling (lib/game/attack.ts, `charging`). */
  charging: boolean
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
  !pig.soaked &&
  (pig.charging || !pig.committed)
