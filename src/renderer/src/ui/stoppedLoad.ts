// A LEVEL LOADED WITH NO SIDE, after the campaign's stop: the multi-player
// loading picture with its bar to 15 of 17, and then the program ends, as the
// exe faults there (lib/game/exeFault.ts, `LOAD_NO_SIDE`).
//
// No battle is begun and no level is read: whichever was picked, nothing of it
// is ever seen. The page is drawn at each stage, as the exe draws it
// (0x45CF90), so every step of the bar is on the screen before the next. How
// long a stage of the exe's takes is its disk's; here it is one drawn frame.

import { LOAD_NO_SIDE, NO_SIDE_STAGES } from '../../../lib/game/exeFault'
import { closeAsExe } from './battle/exeFault'
import type { AppExit } from './battle/exeFault'
import type { Briefing } from './briefing'

/** The load, as `Briefing.show` takes one. It never ends: the picture stands as
 * the fault left it until the program is gone. */
export async function loadWithNoSide(
  stage: () => void,
  painted: Briefing['painted'],
  app: AppExit
): Promise<boolean> {
  for (let done = 0; done < NO_SIDE_STAGES; done++) {
    await painted()
    stage()
  }
  await painted()
  closeAsExe(LOAD_NO_SIDE, 'on the loading page', app)
  return new Promise(() => {})
}
