// What the battle does to an open skill menu with no key pressed
// (lib/game/battle/menuGate.ts). It is built anew every fifty hundredths, and it
// is shut: the turn ended under it, or its pig may no longer have one. It slides
// out as after any other shut (lib/game/menuSlide.ts).
//
// On every machine of a network battle, off its own battle: neither is on
// anybody's tape (input/commandTape.ts).

import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import type { UiCore } from './core'

export const listenMenu = ({ hud }: UiCore, bus: BattleBus): void => {
  bus.on(
    handling({
      menuRebuilt: ({ offered }) => hud.skills.refill(offered),
      menuShut: () => hud.skills.close()
    })
  )
}
