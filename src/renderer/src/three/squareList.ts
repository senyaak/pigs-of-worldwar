// THE SQUARES' PART OF THE SORT LIST: every sprite of an effect, laid for one view the way
// the library lays it: a whole and even number of pixels a side, at one depth, drawn in the
// library's order and hiding what it hides there (lib/game/librarySquare.ts has the law and
// its addresses; `effects/particle-sprite.md` in the disasm repo). A damage number's digits
// are in the same list by a law of their own (lib/game/numberDigits.ts).
//
// A sprite's own position and scale stay what its owner put there, its centre and its width
// in the world. What a view makes of them goes into its world matrix alone, just before that
// view is drawn (three/sortList.ts, `orderEachView`), and three takes the matrix afresh from
// the position and the scale at the next one (three/screenSquare.ts).

import * as THREE from 'three'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import type { SquareLaw, SquarePlace } from '../../../lib/game/librarySquare'
import { squareOrder } from './addedOrder'
import { layScreenSquare } from './screenSquare'

/** How much of the camera's near distance over it the nearest square stands: the library has
 * no near cut on them (`effects/particle-sprite.md` § What hides it). */
const PAST_NEAR = 1.01

/** One sprite, its place in the frame's filing: the effects as the list has them, each
 * one's own in its order (0x489C40), and what a view makes of it. */
export interface FiledSquare {
  sprite: THREE.Sprite
  place: number
  law: SquareLaw
}

export interface SquareList {
  /** The picture's height in pixels, which a sprite's width in the world goes by. */
  height(): number
  /** Have what `squares` gives laid in every view, until taken back. */
  add(squares: () => readonly FiledSquare[]): { dispose(): void }
  /** Lay them all for `camera`. `cut` is whether a square hides what is drawn after it. */
  lay(camera: THREE.Camera, cut: boolean): void
}

interface Laid extends SquarePlace, Pick<FiledSquare, 'sprite' | 'place'> {}

export function createSquareList(picture: () => DisplayMode): SquareList {
  const sources = new Set<() => readonly FiledSquare[]>()
  const at = new THREE.Vector3()
  const scale = new THREE.Vector3()

  return {
    height: () => picture().height,
    add(squares) {
      sources.add(squares)
      return { dispose: () => void sources.delete(squares) }
    },
    lay(camera, cut) {
      const { height } = picture()
      const lens = camera.projectionMatrix.elements
      const nearest = (lens[14] / (lens[10] - 1)) * PAST_NEAR
      const filed: Laid[] = []
      for (const squares of sources) {
        for (const { sprite, place, law } of squares()) {
          if (!sprite.visible) continue
          const depth = -at.setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
          filed.push({ sprite, place, ...law(sprite.scale.x, height, depth) })
        }
      }
      filed.sort((a, b) => b.bucket - a.bucket || b.place - a.place)
      filed.forEach((one, i) => {
        one.sprite.renderOrder = squareOrder(one.bucket, i)
        one.sprite.material.depthWrite = cut
        at.setFromMatrixPosition(one.sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        const { side, right, down } = one
        // The depth as the card has it, so that two squares on one value of the
        // exe's buffer come to one number there, and the later one passes. Nothing of it: no area, and so no pixel.
        if (side === 0) one.sprite.matrixWorld.scale(scale.setScalar(0))
        else layScreenSquare(one.sprite, camera, picture(), at, side, Math.fround(Math.max(one.stand, nearest)), right, down)
      })
    }
  }
}
