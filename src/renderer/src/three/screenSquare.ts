// A SQUARE OF WHOLE PIXELS, laid for one view: a sprite so many pixels a side about the
// pixel its centre is in, at one depth from edge to edge, as the library makes every 2D
// record it is handed with a point of the world (`effects/particle-sprite.md` in the disasm
// repo, 0x1000F177, 0x1000F19C).
//
// A pixel is a pixel of the picture the battle is drawn in, one of the launcher's modes
// (lib/game/launchSettings.ts), as the exe's is of its screen; the page scales that picture
// to the window. So neither the window nor the display's pixel ratio changes a square.
//
// It goes into the sprite's world matrix alone, just before the view is drawn
// (three/sortList.ts, `orderEachView`): three takes the matrix afresh from the sprite's own
// position and scale at the next one.

import * as THREE from 'three'
import type { DisplayMode } from '../../../lib/game/launchSettings'

const centre = new THREE.Vector3()
const scale = new THREE.Vector3()
const upright = new THREE.Quaternion()

/** Lay `sprite`, whose centre is at `at` in the space of `camera` and before it, `side`
 * pixels a side in a picture this big, at the depth `stand`. */
export function layScreenSquare(
  sprite: THREE.Sprite,
  camera: THREE.Camera,
  { width, height }: DisplayMode,
  at: Readonly<THREE.Vector3>,
  side: number,
  stand: number
): void {
  const lens = camera.projectionMatrix.elements
  const depth = -at.z
  // The centre's pixel, cut to whole numbers from the top left (0x1000F177, 0x1000F19C).
  const across = Math.trunc((((lens[0] * at.x) / depth - lens[8] + 1) / 2) * width)
  const down = Math.trunc(((1 - ((lens[5] * at.y) / depth - lens[9])) / 2) * height)
  centre
    .set(
      (stand * ((2 * across) / width - 1 + lens[8])) / lens[0],
      (stand * (1 - (2 * down) / height + lens[9])) / lens[5],
      -stand
    )
    .applyMatrix4(camera.matrixWorld)
  scale.set((2 * side * stand) / (width * lens[0]), (2 * side * stand) / (height * lens[5]), 1)
  sprite.matrixWorld.compose(centre, upright, scale)
}
