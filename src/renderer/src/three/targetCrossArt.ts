// THE CROSSES of the targeting view, DRAWN: one sprite an X, a square of whole pixels about
// the pixel its pig's feet are in (three/screenSquare.ts). Which pigs have one, where and in
// what colour is lib/game/targetCross.ts.
//
// `[exe]` `weapons/targeting.md` § The flag over each pig, in the disasm repo:
//
// - **The image times the colour, byte by byte**, as every 2D record's
//   (three/squareMaterial.ts): the greys take the skin's colour and the near-black edge
//   stays black. Laid over the picture, not added to it (`_d3d.dll` 0x1000ED8B..0x1000EDD6),
//   its see-through texels dropped by the alpha test.
// - **Over the whole field**, at one depth near the eye.
// - **Among themselves far to near**, by the pig's own depth, eight units to a bucket, and
//   in one bucket the pig filed last goes first (0x10009193..0x10009198).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import type { Point } from '../../../lib/game/pose'
import { CROSS_DEPTH, CROSS_SIDE } from '../../../lib/game/targetCross'
import type { TimImage } from '../api'
import { CROSS_ORDER } from './addedOrder'
import { ALPHA_CUT } from './modelMesh'
import { layScreenSquare } from './screenSquare'
import { drawAsBytes, squareMap } from './squareMaterial'

/** World units of depth to a bucket of the library's sort list (`_d3d.dll` 0x10009198). */
const BUCKET_DEPTH = 8

/** How much nearer the eye than the one before it each X stands, so that the later drawn is
 * the one seen where two meet: the exe's stand at one depth to the bit, which two matrices
 * here need not come to. */
const STEP = 0.01

/** One X: whose, its middle, game space, and its colour, bytes. */
export interface TargetCross {
  pig: number
  at: Point
  colour: readonly [number, number, number]
}

export interface TargetCrossArt {
  /** Draw exactly these, in the order their pigs are filed. Once a frame. */
  draw(crosses: readonly TargetCross[]): void
  /** Lay them for one view, just before it is drawn. */
  lay(camera: THREE.Camera): void
  /** The crosses on the scene now. */
  drawn(): TargetCross[]
  /** Take every cross off the picture, or put them back, until the next `draw`: a paint
   * check's with and without over one frozen frame. */
  show(visible: boolean): void
  dispose(): void
}

/** `art` is `cross` out of `FLAGTIMS.MAD`; null is a battle that failed to load it, which
 * draws none rather than anything standing in for them. */
export function createTargetCrossArt(
  root: THREE.Object3D,
  picture: () => DisplayMode,
  art: TimImage | null
): TargetCrossArt {
  const map = art === null ? null : squareMap(art)
  const sprites: THREE.Sprite[] = []
  let shown: readonly TargetCross[] = []
  const at = new THREE.Vector3()

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const material = new THREE.SpriteMaterial({
        map,
        transparent: true,
        alphaTest: ALPHA_CUT,
        depthWrite: true,
        fog: false
      })
      drawAsBytes(material)
      const sprite = new THREE.Sprite(material)
      sprite.visible = false
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  // One stands hidden from the start, so that its shader is compiled with the battle's
  // others and not as the view opens (three/laterLooks.ts).
  if (map !== null) spriteAt(0)

  return {
    draw(crosses) {
      shown = map === null ? [] : crosses
      shown.forEach(({ at: { x, y, z }, colour: [r, g, b] }, i) => {
        const sprite = spriteAt(i)
        sprite.position.set(x, y, z)
        sprite.material.color.setRGB(r / 255, g / 255, b / 255)
        sprite.visible = true
      })
      for (let rest = shown.length; rest < sprites.length; rest++) sprites[rest].visible = false
    },
    lay(camera) {
      const depthOf = (sprite: THREE.Sprite): number =>
        -at.setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
      const filed = sprites
        .slice(0, shown.length)
        .map((sprite, place) => ({ sprite, place, depth: depthOf(sprite) }))
        .map((one) => ({ ...one, bucket: Math.trunc(one.depth / BUCKET_DEPTH) }))
      filed.sort((a, b) => b.bucket - a.bucket || b.place - a.place)
      filed.forEach(({ sprite, depth }, nth) => {
        sprite.renderOrder = CROSS_ORDER + nth
        // Behind the eye there is none (0x1000F135): no area, and so no pixel.
        if (depth <= 0) {
          sprite.matrixWorld.makeScale(0, 0, 0)
          return
        }
        at.setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        layScreenSquare(sprite, camera, picture(), at, CROSS_SIDE, CROSS_DEPTH - nth * STEP)
      })
    },
    drawn: () => shown.map((one) => ({ ...one, at: { ...one.at } })),
    show(visible) {
      sprites.forEach((sprite, i) => {
        sprite.visible = visible && i < shown.length
      })
    },
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      sprites.length = 0
      shown = []
      if (map !== null) map.dispose()
    }
  }
}
