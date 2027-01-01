// THE BATTLE'S LAST FRAME, kept as it is put away: after every battle the load
// screen copies the screen as it stands and runs its pig over the copy
// (`[exe]` pigmap/load-screen.md § The two branches, 0x480327..0x480385;
// § Where it is called, 0x47E588) — and the skins the battle's sides wore,
// the ones its pig is picked among (§ Which nation; display-overlay.md
// § Which skin).

import { missionOf } from '../../../../lib/game/generated/mission'
import { missionColoursFor } from '../../../../lib/game/missionColours'
import type { PaletteChange } from '../../../../lib/formats/repaint'
import { skinOf } from '../../../../lib/game/nations'
import type { UiCore } from './core'

export interface LastScreen {
  /** The 3D view with the dashboard over it, at the view's own size. */
  copy: HTMLCanvasElement
  /** Each side's skin. */
  skins: number[]
  /** The colours they were loaded in, the battle's: the pig after it is drawn
   * before the front end's skins are loaded again (0x47E588 ahead of 0x47E6C6). */
  colours: PaletteChange
}

/** Copy the view and its dashboard into one canvas, before the scene goes. */
export function captureScreen(core: UiCore): LastScreen | null {
  const view = core.canvasHost.querySelector('canvas')
  if (!view || view.width === 0 || view.height === 0) {
    console.warn('the battle was put away with no view to copy: the load screen after it has nothing to lie over')
    return null
  }
  const copy = document.createElement('canvas')
  copy.width = view.width
  copy.height = view.height
  const context = copy.getContext('2d')
  if (!context) {
    console.warn('no 2D context to copy the battle into: the load screen after it has nothing to lie over')
    return null
  }
  context.drawImage(view, 0, 0)
  context.drawImage(core.hudCanvas, 0, 0, copy.width, copy.height)
  const skins = core.state.game ? core.state.game.players.map((player) => skinOf(player.nation)) : []
  return { copy, skins, colours: missionColoursFor(missionOf(core.state.map, core.state.generated)) }
}
