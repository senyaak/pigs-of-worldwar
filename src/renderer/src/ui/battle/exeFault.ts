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

/** What the log says of it: what happened, where the game stood, the exe's
 * address and where to read on. */
export const faultLine = (fault: ExeFault, where: string): string =>
  `[exe-fault] the game closes here, as the PC exe crashes here: ${fault.what} ` +
  `(${where}; exe 0x${fault.address.toString(16).toUpperCase()}; ${fault.see})`

/** The app's two ways out, handed in so that a spec can count them. */
export interface AppExit {
  log: (line: string) => void
  quit: () => void
}

/** …and the app's own: the session log, and QUIT APPLICATION's quit. */
export const APP_EXIT: AppExit = {
  log: (line) => {
    console.log(line)
    window.api.logTelemetry(line)
  },
  quit: () => void window.api.quit()
}

/** The app logs the fault and quits. */
export const closeAsExe = (fault: ExeFault, where: string, app: AppExit): void => {
  app.log(faultLine(fault, where))
  app.quit()
}

/** A battle's fault closes the app. */
export const listenExeFault = (bus: BattleBus, map: string, app: AppExit): void => {
  bus.on(
    handling({
      exeFaulted: ({ fault, name }) => closeAsExe(fault, `${name}'s turn on ${map}`, app)
    })
  )
}
