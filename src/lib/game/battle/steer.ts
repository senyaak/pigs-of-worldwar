// THE GUIDED MISSILE'S KEYS, seen from the battle: while one flies, the walk
// keys — and, with none of them down, the stick — are its and not the pig's
// (lib/game/guided.ts).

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
