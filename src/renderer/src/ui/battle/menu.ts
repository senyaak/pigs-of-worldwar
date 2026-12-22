// The skill menu shut by the battle and not by a key: the turn ended under it,
// or its pig may no longer have one (lib/game/battle/menuGate.ts). It slides out
// as after any other shut (lib/game/menuSlide.ts).
//
// On every machine of a network battle, off its own battle: the shut is on
// nobody's tape (input/commandTape.ts).

import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import type { UiCore } from './core'

export const listenMenu = ({ hud }: UiCore, bus: BattleBus): void => {
  bus.on(handling({ menuShut: () => hud.skills.close() }))
}
