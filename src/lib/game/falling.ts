// What a HARD LANDING costs — fall damage, read end to end (2026-08-27). What
// else the same contact does is lib/game/landing.ts.
//
// The exe's pig has three airborne regimes, and only ONE of them can be hurt
// by the ground. A plain jump or step-off (`+0x1fd`) lands through 0x470910,
// which has no damage code at all; a PARACHUTE (`+0x225`) lands through
// 0x4717d0, none either — the campaign drop-in is exempt STRUCTURALLY, and
// cutting the canopy deliberately leaves the flag set. What can be hurt is
// FLYING (`+0x21c`, clip 38): a pig thrown by anything, a pig ejected from a
// wall — and a plain fall past a count of 25 frames (`FLY_PAST`), which 0x46e95d
// converts (with a yelp) into the flying state mid-drop.
//
// The damage arm is `0x4aa010`, two call sites in the whole image: the
// landscape hit at 0x477282 (threshold 200) and the object hit at 0x477713
// (threshold 250). Read to its ret: the impact speed — `[hit+0x14]`, the full
// length of the relative velocity per frame — is only the GATE; the damage is
// FLAT, `threshold/50` points (200·1/50 = 4, snapped to 508/128ths by a
// divide-through-127 dance; 250·1/50 = 5, to 635/128ths), kind 4, with sound
// 0x47 — 71, P_LAND1, at volume 90 — played ahead of it (`slammed`;
// audio/battle.ts). The landscape's site skips the water types and the object's
// a handful of object types. So: a qualifying contact costs four points on the ground and
// five on an object's top, a soft one nothing, and a chain of hard bounces is
// charged per bounce.
//
// Both call sites are built: a contact on a roof (`onObject`, a map object's
// top — never a projectile, an effect or an animal, the object types the
// object site skips) takes the object's gate and price. The full read is
// `movement/falling.md` in the disasm repo.
//
// Pure: a pig, a locomotion state, an emit.

import { Approach } from './approach'
import { fromExeSpeed } from './ballistics'
import { Cause, hurtPig, isDead } from './health'
import { originY } from './body'
import { answerLanding, answerPlain, answerWater } from './landing'
import type { LocomotionState } from './locomotion'
import { WATER_TYPES } from './terrain'
import type { Emit } from './events'
import type { Pig } from './game'

/**
 * The GATE: the arrival speed a landing must reach to cost anything. The arm
 * truncates the speed first (0x4aa01e, through 0x4ae390, which sets the FPU to
 * chop) and only then compares it with 0xc8 (0x4aa02c, `jbe` past everything),
 * so "over 200" is a whole 201: 200.9 a frame costs nothing — the same cut every
 * rung of lib/game/landing.ts makes. Per frame, so `fromExeSpeed` like every
 * other speed in the engine. It is the same number as the cattle prod's knock
 * (lib/game/melee.ts), and that is all: the prod's throw is a launch the drag
 * wears down, and on flat ground it arrives at 125, well under the gate
 * (`weapons/melee.md` § "Where the throw lands"). A blast's throw is its row's
 * force over the pig's mass, unclamped (lib/game/blast.ts `flingSpeed`).
 */
export const FALL_GATE = fromExeSpeed(0xc8 + 1)

/**
 * …and the FLAT price of crossing it: `(200 · 1 / 50) << 7`, then the
 * arm's divide-through-127 leaves 508 of 128ths — 3.97 points, kind 4.
 * The impact speed never scales it.
 */
export const FALL_POINTS = 508 / 128

/**
 * The OBJECT hit's gate: the same arm, called with `push 0xfa` (0x47770b) from
 * the object hit (0x477713), so a landing on an object's top costs anything
 * only from a whole 251 a frame — the truncation is the arm's, not the site's.
 */
export const OBJECT_FALL_GATE = fromExeSpeed(0xfa + 1)

/**
 * …and its price: `(250 · 1 / 50) << 7` is 640, and the arm's
 * divide-through-127 (0x4aa053..0x4aa079) leaves 5 · 127 = 635 of 128ths —
 * 4.96 points, kind 4.
 */
export const OBJECT_FALL_POINTS = 635 / 128

/**
 * Take the landing recorded on `state` (lib/game/locomotion.ts `fly` writes
 * one per ground contact) and charge it if it qualifies: a FLYING body,
 * arriving harder than the gate. Clears the record either way, so a caller
 * may run every frame.
 *
 * A FLYING contact then climbs the impact handler's ladder, which the exe calls
 * straight after the damage arm (0x477282, then 0x4772bb): lib/game/landing.ts.
 * A plain contact does neither, because its landing path is another routine
 * (0x470910): its ring, sound and scuff, lib/game/landing.ts `answerPlain`.
 *
 * A flying pig that met an object's top in the same frame is charged for that one too, at
 * the object's gate and price (0x477713), and winded again (0x471325): `topImpact`,
 * `movement/landing.md` § A top and the ground in one frame.
 *
 * The ground's own contact on a tile of a water type (`WATER_TYPES`) passes the
 * damage arm by, and P_LAND1 with it (0x47726c..0x477274). The type alone is
 * asked, so the dry half of a shore or a swamp costs nothing either
 * (`water/see-through-dry.md`), while the ladder is climbed there as on land. An
 * object's contact asks no tile (0x4776e5..0x477713). On a wet point there is no
 * landing at all: the handler takes its water arm, whose noise `answerWater` makes.
 */
export function chargeLanding(
  pig: Pig,
  state: LocomotionState,
  training: boolean,
  emit: Emit
): void {
  answerWater(pig, state, emit)
  const { impact: landed, topImpact: top } = state
  state.impact = null
  state.topImpact = null
  if (landed !== null && !landed.flying) {
    answerPlain(pig, landed, emit)
  } else if (landed !== null) {
    if (landed.onObject || !WATER_TYPES.has(landed.surface)) chargeFall(pig, landed, training, emit)
    answerLanding(pig, state, landed, emit)
  }
  if (top === null) return
  // The top's own contact, after the landscape's: a grazing one costs nothing (0x4776EA),
  // and the ladder is climbed again, the landscape's thud having just shut the gate.
  if (top.approach !== Approach.Grazing) chargeFall(pig, top, training, emit)
  answerLanding(pig, state, top, emit)
}

/** A FLYING pig met by a body in the air, a piece of scenery knocked loose
 * (lib/game/battle/loosePigs.ts): the object hit's own price (0x47770B). */
export const slamOnObject = (pig: Pig, speed: number, training: boolean, emit: Emit): void =>
  chargeFall(pig, { speed, onObject: true }, training, emit)

function chargeFall(
  pig: Pig,
  landed: Pick<NonNullable<LocomotionState['impact']>, 'speed' | 'onObject'>,
  training: boolean,
  emit: Emit
): void {
  // Which call site: the landscape hit passes 0xc8 (0x47727a), the object hit
  // 0xfa (0x47770b); the arm's gate and price are both its argument's.
  const gate = landed.onObject ? OBJECT_FALL_GATE : FALL_GATE
  const points = landed.onObject ? OBJECT_FALL_POINTS : FALL_POINTS
  if (landed.speed < gate) return
  // The arm's own noise comes first, P_LAND1 (0x4aa08f): behind the gate, and
  // ahead of both the test of what the body is (0x4aa094) and the TakeDamage
  // call, so the arm asks nothing about the body's life before it sounds.
  emit({ kind: 'slammed', pig: pig.id, at: { ...pig.position } })
  // A corpse slamming down is not hurt again — it has nothing to lose, and
  // the exe's own arm goes through TakeDamage, which a dead pig's death path
  // has already run.
  if (isDead(pig)) return
  const outcome = hurtPig(pig, points, training, emit, Cause.Landing)
  emit({
    kind: 'damaged',
    at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z },
    amount: Math.round(points),
    pig: pig.id
  })
  // Cause 4 kills nobody (0x467D1F, `damage/dying-body.md`), but it can gib: a
  // pig a blow left just over the line comes apart on the ground it meets.
  if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, gibbed: true })
}
