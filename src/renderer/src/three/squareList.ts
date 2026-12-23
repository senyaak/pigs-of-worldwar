// THE SQUARES' PART OF THE SORT LIST: every sprite of an effect, laid for one view the way
// the library lays it: a whole and even number of pixels a side, at one depth, drawn in the
// library's order and hiding what it hides there (lib/game/librarySquare.ts has the law and
// its addresses; `effects/particle-sprite.md` in the disasm repo).
//
// A sprite's own position and scale stay what its owner put there, its centre and its width
// in the world. What a view makes of them goes into its world matrix alone, just before that
// view is drawn (three/sortList.ts, `orderEachView`), and three takes the matrix afresh from
// the position and the scale at the next one.
//
// A pixel is a pixel of the picture the battle is drawn in, one of the launcher's modes
// (lib/game/launchSettings.ts), as the exe's is of its screen; the page scales that picture
// to the window. So neither the window nor the display's pixel ratio changes a square.

import * as THREE from 'three'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import { squareBucket, squareDepth, squareSide } from '../../../lib/game/librarySquare'

/** The squares' first place in the transparent pass: after the rings, the shadows, the
 * marks and the weather, which has 10 (three/weather.ts). Rings and flakes add light and
 * write no depth, so before or after makes no difference to them, but a square drawn first
 * would cut them. */
const FIRST = 11

/** What each square is set nearer by than the one drawn before it, so that of two in one
 * step of the exe's depth no rounding on the way to the card hides the later one: so
 * little that a battle's hundreds of them come to less than a step. */
const HAIR = 0.001

/** How much of the camera's near distance over it the nearest square stands: the library has
 * no near cut on them (`effects/particle-sprite.md` § What hides it). */
const PAST_NEAR = 1.01

/** One sprite and its place in the frame's filing: the effects as the list has them, each
 * one's own in its order (0x489C40). */
export interface FiledSquare {
  sprite: THREE.Sprite
  place: number
}

export interface SquareList {
  /** The picture's height in pixels, which a sprite's width in the world goes by. */
  height(): number
  /** Have what `squares` gives laid in every view, until taken back. */
  add(squares: () => readonly FiledSquare[]): { dispose(): void }
  /** Lay them all for `camera`. `cut` is whether a square hides what is drawn after it. */
  lay(camera: THREE.Camera, cut: boolean): void
}

interface Laid extends FiledSquare {
  bucket: number
  depth: number
}

export function createSquareList(picture: () => DisplayMode): SquareList {
  const sources = new Set<() => readonly FiledSquare[]>()
  const at = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const upright = new THREE.Quaternion()

  /** The world matrix of a square `side` pixels across about the pixel its centre is in. */
  const lay = (camera: THREE.Camera, { sprite, depth }: Laid, side: number, stand: number): void => {
    const { width, height } = picture()
    const lens = camera.projectionMatrix.elements
    // The centre's pixel, cut to whole numbers from the top left (0x1000F177, 0x1000F19C).
    const across = Math.trunc((((lens[0] * at.x) / depth - lens[8] + 1) / 2) * width)
    const down = Math.trunc(((1 - ((lens[5] * at.y) / depth - lens[9])) / 2) * height)
    at.set(
      (stand * ((2 * across) / width - 1 + lens[8])) / lens[0],
      (stand * (1 - (2 * down) / height + lens[9])) / lens[5],
      -stand
    ).applyMatrix4(camera.matrixWorld)
    scale.set((2 * side * stand) / (width * lens[0]), (2 * side * stand) / (height * lens[5]), 1)
    sprite.matrixWorld.compose(at, upright, scale)
  }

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
        for (const { sprite, place } of squares()) {
          if (!sprite.visible) continue
          const depth = -at.setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
          filed.push({ sprite, place, depth, bucket: squareBucket(depth) })
        }
      }
      filed.sort((a, b) => b.bucket - a.bucket || b.place - a.place)
      filed.forEach((one, i) => {
        one.sprite.renderOrder = FIRST + i
        one.sprite.material.depthWrite = cut
        at.setFromMatrixPosition(one.sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        const side = squareSide(one.sprite.scale.x, height, one.depth)
        // Nothing of it: no area, and so no pixel.
        if (side === 0) one.sprite.matrixWorld.scale(scale.setScalar(0))
        else lay(camera, one, side, Math.max(squareDepth(one.depth) - i * HAIR, nearest))
      })
    }
  }
}
