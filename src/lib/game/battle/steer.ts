// THE GUIDED MISSILE'S KEYS, seen from the battle: while one flies, the walk
// keys are its and not the pig's (lib/game/guided.ts).

import type { BattleCore } from './core'

/**
 * Hand the walk keys to the missile in the air. The exe's battle input
 * handler steers the shot parked on the pig and runs none of the pig's own
 * controls while it does (0x494829, `weapons/missiles.md`); the pig is
 * committed to its blow in the meantime, so the walk takes nothing from the
 * same keys (lib/game/battle/driving.ts).
 */
export const steerMissile = ({ guided, intent }: BattleCore): void => {
  if (guided.live()) guided.steer(intent.walk, intent.turn)
}
