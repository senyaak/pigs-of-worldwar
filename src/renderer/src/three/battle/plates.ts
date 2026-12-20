// THE NAME PLATES, the scene's half: whether the camera has them up
// (lib/game/platesUp.ts), which pigs have one, and where each pig's body is on
// the screen. The dashboard stands them and paints them (ui/hud/plates.ts).

import * as THREE from 'three'

import { SKIN_COLOURS, skinOf } from '../../../../lib/game/nations'
import { plateHealth, platedInside, platesShowHealth } from '../../../../lib/game/plateHealth'
import { plateCamera, platesSpread, stepPlatesUp } from '../../../../lib/game/platesUp'
import { TURN_UNITS } from '../../../../lib/game/mapView'
import { HIDDEN_CLASSES } from '../../../../lib/game/scanner'
import { pigCastsShadow } from '../../../../lib/game/shadow'
import { toExeY } from '../../../../lib/game/terrain'
import type { PigPlate, PlatesFade } from '../../contracts/overlay'
import type { SceneCore } from './core'
import { pigShot } from './drawn'

const units = (radians: number): number => (radians / (Math.PI * 2)) * TURN_UNITS

/** One frame of the screen with the camera where it now stands: called once the
 * frame has placed it, under a pause too. */
export const stepPlates = ({ host, root, state }: SceneCore, delta: number): void => {
  const eye = root.worldToLocal(state.plateEye.copy(host.camera.position))
  host.camera.getWorldDirection(state.plateLook)
  const look = root.worldToLocal(state.plateLook.add(host.camera.position)).sub(eye)
  stepPlatesUp(
    state.plates,
    plateCamera(state.lastView, state.now.visited?.fallen === true),
    {
      x: eye.x,
      y: toExeY(eye.y),
      z: eye.z,
      yaw: units(Math.atan2(look.z, look.x)),
      pitch: units(Math.atan2(look.y, Math.hypot(look.x, look.z)))
    },
    delta
  )
}

/** How far in the plates are, and whether they are spread apart. */
export const platesFade = ({ state }: SceneCore): PlatesFade => ({
  level: state.plates.level,
  spread: platesSpread(state.lastView)
})

/**
 * Every pig with a plate, in a view this big: where its body's centre is on the
 * screen, how far before the camera, and what its plate says.
 */
export const plates = (core: SceneCore, width: number, height: number): PigPlate[] => {
  const { engine, game, host, map, squad, state } = core
  const { camera } = host
  const acting = game.players.indexOf(game.currentPlayer)
  const health = platesShowHealth(game.playerCount, map)
  const at = new THREE.Vector3()
  const out: PigPlate[] = []
  for (const { pig, node, side, nation } of squad.members) {
    const shot = pigShot(core, pig.id)
    if (shot === undefined) continue
    // A pig not drawn has none, but for one inside a mount (0x459B92): under a
    // disguise (lib/game/hide.ts) or aboard an airship (lib/game/airships.ts).
    if (pig.hidden || shot.aboard) continue
    // A scout, a sniper or a spy has none whenever it is not its own team's turn,
    // the identical test its blip takes (0x459BA7, lib/game/scanner.ts).
    if (HIDDEN_CLASSES.has(pig.pigClass) && side !== acting) continue
    if (!platedInside(shot.housing)) continue
    // The body's centre, which is the model's origin and so the node's own place,
    // strictly on the screen and before the camera (0x459CA6..0x459CDE).
    node.getWorldPosition(at).applyMatrix4(camera.matrixWorldInverse)
    const depth = -at.z
    if (depth <= 0) continue
    at.applyMatrix4(camera.projectionMatrix)
    const x = (at.x * 0.5 + 0.5) * width
    const y = (-at.y * 0.5 + 0.5) * height
    if (!(x > 0 && x < width && y > 0 && y < height)) continue
    out.push({
      x,
      y,
      depth,
      name: pig.name,
      health: health ? plateHealth(pig, shot.housing) : null,
      // The team's colour by SKIN, not nation — the art's own index, the way
      // every table of the exe's is keyed (lib/game/nations.ts).
      colour: SKIN_COLOURS[skinOf(nation)] ?? [255, 255, 255],
      poisoned: engine.poison.poisoned(pig),
      frozen: engine.freeze.frozen(pig),
      // The draw of a pig in a swim clip lays its plate where it would lay any
      // other's shadow (0x440D26 → 0x440D50), so the two take one test.
      swimming: node.visible && state.now.target === null && !pigCastsShadow(shot.clip, false)
    })
  }
  return out
}
