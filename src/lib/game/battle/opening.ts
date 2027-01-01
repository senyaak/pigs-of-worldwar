// THE BATTLE STARTS: the half of `StartGame` 0x496850 that the pregame card holds
// back (0x49695C..0x496C3C; `turns/pregame-card.md`), said once a battle.
//
// The mode machine's first pass runs it (0x48FCFF), ahead of the step itself, so
// with the squads still under their canopies; a battle that opens on the card runs
// it as PLAY THIS LEVEL is taken (0x490B2D). Its latch is cleared by each battle's
// new game object (0x48EFD2), a RETRY's among them.

import type { BattleCore } from './core'

export const startBattle = ({ state, emit }: Pick<BattleCore, 'state' | 'emit'>): void => {
  state.opened = true
  emit({ kind: 'battleOpened' })
}
