// THE GUIDED MISSILE'S KEYS, seen from the battle: while one flies, the walk
// keys — and, with none of them down, the stick — are its and not the pig's
// (lib/game/guided.ts). And a let-go JETPACK pilot's under its canopy
// (lib/game/canopySteer.ts).

import type { BattleCore } from './core'

/**
 * Hand the walk keys and the stick to the missile in the air. The exe's
 * battle input handler steers the shot parked on the pig and runs none of the pig's own
 * controls while it does (0x494829, `weapons/missiles.md`); the pig is
 * committed to its blow in the meantime, so the walk takes nothing from the
 * same keys (lib/game/battle/driving.ts).
 */
export const steerMissile = ({
  guided,
  intent,
  stick
}: Pick<BattleCore, 'guided' | 'intent' | 'stick'>): void => {
  if (!guided.live()) return
  // The same handler reads the stick's bytes of this pass, `[game+0x444]`,
  // whenever no walk key is down (0x4948EE..0x494938, lib/game/guided.ts).
  guided.steer({ walk: intent.walk, turn: intent.turn, walkKeys: intent.walkKeys, stick: stick.now })
}

/**
 * Hand the same keys and stick to a jetpack's pilot under its canopy: the
 * input call of modes 11 and 13 has an arm after the shot's for the acting pig
 * holding no shot and parachuting (0x49486C, 0x494945), which drifts it by the
 * pad (`weapons/jetpack-let-go.md`). The pig is the jetpack's to move in the
 * meantime, so the walk takes nothing from the keys (lib/game/battle/ride.ts).
 */
export const steerCanopy = ({
  jetpack,
  intent,
  stick
}: Pick<BattleCore, 'jetpack' | 'intent' | 'stick'>): void => {
  if (!jetpack.steerable()) return
  jetpack.steer({ walk: intent.walk, turn: intent.turn, walkKeys: intent.walkKeys, stick: stick.now })
}
