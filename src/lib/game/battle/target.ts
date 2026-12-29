// 34 HOMING MISSILE'S TARGETING VIEW, seen from the battle: while it is up,
// the walk keys and the stick move its cursor and not the pig
// (lib/game/homingAim.ts).

import type { Pig } from '../game'
import type { BattleCore } from './core'

/**
 * Hand the walk keys to the targeting view and step its camera. While the
 * flag is up the battle runs the targeting input arm instead of the ordinary
 * handler (0x4916DA, `weapons/targeting.md`), so the pig itself takes
 * nothing from the same keys: the view counts as committed
 * (lib/game/battle/waits.ts).
 */
export const aimHoming = ({ homingAim, intent, stick }: BattleCore, acting: Pig, delta: number): void => {
  homingAim.update(delta, acting, intent.walk, intent.turn, intent.aim, intent.walkKeys, intent.pairs, stick.now)
}
