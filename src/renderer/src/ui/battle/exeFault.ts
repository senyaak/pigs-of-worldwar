// THE PROGRAM ENDS where the PC exe crashes (lib/game/exeFault.ts): the line in
// the session log that says why the game closed, and the app's own way out, the
// one QUIT APPLICATION takes (src/main/ipc.ts, `app:quit`).
//
// The exe leaves Windows' crash box over the picture and writes nothing
// (`library/exception-filter.md`). The box is Windows', not the game's, so there
// is none here, and the line in the log is the remake's.

import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import type { ExeFault } from '../../../../lib/game/exeFault'

/** What the log says of it: what happened, whose turn it was, the exe's address
 * and where to read on. */
export const faultLine = (fault: ExeFault, map: string, pig: string): string =>
  `[exe-fault] the game closes here, as the PC exe crashes here: ${fault.what} ` +
  `(${pig}'s turn on ${map}; exe 0x${fault.address.toString(16).toUpperCase()}; ${fault.see})`

/** The app logs the fault and quits. The two ways out are handed in, so that
 * this file loads without the app. */
export const listenExeFault = (
  bus: BattleBus,
  map: string,
  app: { log: (line: string) => void; quit: () => void }
): void => {
  bus.on(
    handling({
      exeFaulted: ({ fault, name }) => {
        app.log(faultLine(fault, map, name))
        app.quit()
      }
    })
  )
}
