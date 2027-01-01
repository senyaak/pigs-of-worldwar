// THE SPRITES of one kind of effect: a pool of them, one for every square it is handed, in
// one image or in none (three/squareMaterial.ts), laid for each view with every other
// effect's (three/squareList.ts).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { squareAtPoint } from '../../../lib/game/librarySquare'
import type { SquareLaw } from '../../../lib/game/librarySquare'
import type { TimImage } from '../api'
import type { FiledSquare, SquareList } from './squareList'
import { squareMap, squareMaterial, tintSquare } from './squareMaterial'

/** One square: its point, game space, its width, world units, its colour, 0..1 a channel,
 * its place in the frame's filing (`filedAt`), and what a view makes of it, where that is not
 * an effect's square about its point. */
export interface Square {
  x: number
  y: number
  z: number
  width: number
  colour: readonly [number, number, number]
  place: number
  law?: SquareLaw
}

/** What every art made of squares is made with: the battle's root, and the list its squares
 * are laid by. */
export interface SquareParts {
  root: THREE.Object3D
  squares: SquareList
}

/** More squares than any effect has: an array of particles is a hundred and twenty at the
 * most (the count table, 0x487D34..0x488088), and the fullest cloud 1140 records
 * (lib/game/rowMinusOne.ts). */
const ONE_EFFECT = 2048

/** The place in the filing of the `nth` square of the `effect`th effect of the list: the
 * frame draws the effects as the list has them, and each its own in its array's order
 * (0x44E42B, 0x489CA8). */
export const filedAt = (effect: number, nth: number): Square['place'] => effect * ONE_EFFECT + nth

export interface SquarePool {
  /** Lay out exactly these and hide the rest. */
  draw(squares: readonly Square[]): void
  /** Show those of the last layout that pass, by their place in it, and hide the rest. */
  show(which: (nth: number) => boolean): void
  dispose(): void
}

/** `art` is what they wear, null for the bare square of a cloud's record. */
export function createSquarePool({ root, squares: list }: SquareParts, art: TimImage | null): SquarePool {
  const map = art === null ? null : squareMap(art)
  const filed: FiledSquare[] = []
  let used = 0

  const squareAt = (i: number): FiledSquare => {
    while (filed.length <= i) {
      const sprite = new THREE.Sprite(squareMaterial(map))
      root.add(sprite)
      filed.push({ sprite, place: 0, law: squareAtPoint })
    }
    return filed[i]
  }

  // One stands hidden from the start, so that its shader is compiled with the battle's
  // others and not at the first puff (three/laterLooks.ts).
  squareAt(0).sprite.visible = false
  const listed = list.add(() => filed.slice(0, used))

  return {
    draw(squares) {
      squares.forEach(({ x, y, z, width, colour, place, law = squareAtPoint }, i) => {
        const one = squareAt(i)
        one.place = place
        one.law = law
        one.sprite.visible = true
        one.sprite.position.set(x, y, z)
        one.sprite.scale.setScalar(width)
        tintSquare(one.sprite.material, colour)
      })
      used = squares.length
      for (let rest = used; rest < filed.length; rest++) filed[rest].sprite.visible = false
    },
    show(which) {
      filed.forEach(({ sprite }, n) => {
        sprite.visible = n < used && which(n)
      })
    },
    dispose() {
      listed.dispose()
      for (const { sprite } of filed) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      map?.dispose()
      filed.length = 0
      used = 0
    }
  }
}
