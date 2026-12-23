// THE END OF A PAUSE GIVES THE CAMERA BACK, WITH A CUT.
//
// `frontend/pause-camera.md` (the disasm repo): the pause puts the camera in
// mode 7, MAP VIEW, and remembers the mode it took it from (0x492038,
// 0x49205F); both of its closes, the pause button and CONTINUE, ask for that
// mode again with a second argument of 1 (0x491F61, 0x49219E), where every other
// request of a press or a death passes 0. The argument is the snap: the mode's
// handler cuts instead of gliding. What the two modes built here do with it:
//
// - **0x10, the press view**: cut to a place of its own, and then it stands
//   still for as long as the view has the camera (0x4A36C0..0x4A3894), whatever
//   the pig does. A second pause cuts it again, from the pig as it is then; what
//   ends it is what ends the view (lib/game/pressView.ts). On a TNT the clock ran
//   out over the place is off the charge, by its own turn (0x4A36CB..0x4A3765),
//   and the end is the charge's (lib/game/chargeCamera.ts). A defect of the exe,
//   built as the exe has it (docs/facts/exe-fixes.md);
// - **3, on the pig the turn's end looks at**: cut once more to its place over
//   the body, and the backing off from a dying one goes on from there
//   (lib/game/passCamera.ts, `cutAgain`).
//
// The other modes' cuts are not built (docs/facts/camera.md).
//
// The camera's own state and nothing else: no rule reads any of it, and it draws
// on no random stream. A NETWORK battle never comes here, because its pause
// button stops nothing (lib/game/pauseMenu.ts, `pauseStopsBattle`).

import { pressCut } from '../pressCamera'
import type { GroundAt } from '../pressCamera'
import type { BattleCore } from './core'
import { bodyOf } from './view'

export const giveCameraBack = (core: BattleCore): void => {
  const { game, query, chargeCamera, state } = core
  state.cameraReturns++
  // The press view has the camera until the turn's end or the sergeant puts it
  // in mode 3.
  if (state.visited !== null || state.sarge !== null) return
  const ground: GroundAt = (x, z) => -query.height(x, z)
  const charge = chargeCamera.view()
  if (charge !== null) {
    const { at, heading } = charge
    chargeCamera.stand(pressCut({ x: at.x, y: -at.y, z: at.z }, heading, ground))
    return
  }
  if (state.press === null) return
  const pig = game.currentPig
  state.pressCut = pressCut(bodyOf(core, pig), pig.heading, ground)
}
