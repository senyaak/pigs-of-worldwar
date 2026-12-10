// THE CAMERA A STRIKE AIRSHIP TOOK: standing at its seat and turned on the
// airship or its third bomb (lib/game/strikeCamera.ts says which and where).
// At that bomb's end mode 2 has it (three/battle/blastWatch.ts), and the pig
// 57's airship lets go is watched by the ordinary chain, in mode 0x0A
// (three/battle/watch.ts).

import { StrikeLook } from '../../../../lib/game/strikeCamera'
import { unseen } from '../../../../lib/game/snapshot'
import type { Point } from '../../../../lib/game/pose'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawnAt, pigShot } from './drawn'

/** What the seat looks at this frame, or null when its subject is gone. */
const lookAt = (core: SceneCore): { seat: Point; look: Point | null } | null => {
  const { strike, airships, lobs } = core.state.now
  if (strike === null) return null
  switch (strike.look) {
    case StrikeLook.Ship: {
      const ship = airships.find((one) => one.id === strike.ship)
      return { seat: strike.seat, look: ship === undefined ? null : drawnAt(core, `airship:${ship.id}`, ship) }
    }
    case StrikeLook.Bomb: {
      const bomb = lobs.find((one) => one.id === strike.bomb)
      return { seat: strike.seat, look: bomb === undefined ? null : drawnAt(core, `lob:${bomb.id}`, bomb) }
    }
    case StrikeLook.Pig:
      return null
  }
}

/**
 * Put the camera where a strike airship has it; false when no strike has it
 * at its seat, and the ordinary chain goes on.
 *
 * `active` is the acting pig, whose visibility the ordinary chain keeps: a pig
 * aboard 57's airship is not drawn (lib/game/snapshot.ts, `unseen`).
 */
export const watchStrike = (core: SceneCore, active: Soldier, delta: number): boolean => {
  const seated = lookAt(core)
  if (seated === null) return false
  // A subject gone — the airship out of the map — is looked after by
  // nothing: the camera stands as it last stood. A sinking bomb is still in
  // the lobs, and the camera turns down after it (lib/game/strikeCamera.ts).
  if (seated.look !== null) core.chase.seat(seated.seat, seated.look, delta)
  const shot = pigShot(core, active.pig.id)
  active.node.visible = shot === undefined || !unseen(shot)
  core.state.lastView = 'strike'
  return true
}
