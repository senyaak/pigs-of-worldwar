// The MINES as models: the two kinds that are objects. A BURIED mine is not one,
// and what a detector sees of it is the ground's own (three/mineGround.ts).
//
// **A TRODDEN mine is the engine's own art.** Row 428/429 of the object name
// table is `WE_APMIN` (`lib/game/ammo.ts`), a mine model of its own that lives in
// every MAP's archive rather than in `Chars/WEAPONS.MAD` — so the thing lying in
// the ground with four tenths of a second left on it is not the mine a pig
// carries, and this file used to draw the carried one for want of a path to the
// other.
//
// **A LAID mine is the laying projectile's own art**, rows 426/427 — `WE_APMIN`
// as well (`projectileModel`, lib/game/ammo.ts). The exe draws it like any other
// object from the frame it appears to the turn's end, and its draw asks no
// side, class, camera or pig on turn (`weapons/laid-mine-draw.md`, 0x45E110), so
// neither does this: everybody watching the battle sees it. Once the turn's end
// plants it the object is deleted (0x4A8985..0x4A899F) and the engine's list no
// longer holds it, so nothing is drawn of it here either.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { TRIPPED_MINE_MODEL, projectileModel } from '../../../lib/game/ammo'
import type { Laid } from '../../../lib/game/mines'
import type { Point } from '../../../lib/game/pose'

/** Where a fresh mesh of one of the MAP's models comes from (three/props.ts). */
export type SpawnModel = (name: string) => THREE.Mesh | null

/** A laid mine's mesh as it was last drawn: the model's name off the node,
 * where the node stands in the root's game space, and its geometry's extent in
 * MODEL units — which tells the map's copy of a model from any other. */
export interface DrawnMine {
  name: string
  at: Point
  box: { min: Point; max: Point }
}

export interface MineArt {
  /** Show exactly these and nothing else. Once a frame. */
  draw(
    tripped: readonly Point[],
    /** The sapper's mines still lying ON the ground — the engine's whole list,
     * not filtered by anybody's side: the exe's draw has no gate
     * (lib/game/mines.ts, `laid`). */
    laid?: readonly Pick<Laid, 'x' | 'y' | 'z' | 'skill'>[]
  ): void
  /** How many are on the scene, both kinds — what a spec counts, since a model
   * is art and a screenshot cannot tell one from a stone. */
  shown(): number
  /** …and how many of those are TRODDEN ones, wearing the engine's own model. */
  tripped(): number
  /** Every LAID mine's mesh on the scene — what a spec reads to know WHICH
   * model lies there, since the engine's list only knows the skill. */
  laid(): DrawnMine[]
  /** Take the laid mines' meshes off the picture, or put them back; it stays
   * until put back — a paint check's with and without over one frozen frame. */
  showLaid(visible: boolean): void
  clear(): void
  dispose(): void
}

export function createMineArt(root: THREE.Object3D, spawn?: SpawnModel): MineArt {
  /** The trodden ones, out of the map's archive. */
  const live: THREE.Mesh[] = []
  /** …and the sapper's, lying on the ground before they bed in. */
  const lying: THREE.Mesh[] = []
  /** `showLaid`'s switch, which a mesh made later follows too. */
  let laidShown = true

  const shrink = (pool: THREE.Mesh[], to: number): void => {
    for (let i = to; i < pool.length; i++) root.remove(pool[i])
    pool.length = Math.max(to, 0)
  }

  /** Put one pool's meshes where the list says, each wearing the model its
   * entry names. `lift` is in MODEL units. */
  const place = <T extends Point>(
    pool: THREE.Mesh[],
    at: readonly T[],
    modelOf: (one: T) => string | null,
    lift: number
  ): void => {
    // Grown and shrunk to fit, the way the grenades' pool is: a marker has no
    // identity worth tracking and there are never many in range.
    for (let i = 0; i < at.length; i++) {
      const name = modelOf(at[i])
      if (name === null) return
      if (!pool[i] || pool[i].name !== name) {
        // A map whose archive has none simply shows nothing rather than
        // borrowing the carried model back, as the exe's builder draws nothing
        // for a map without the entry (0x45E44E).
        const mesh = spawn?.(name) ?? null
        if (!mesh) return
        mesh.scale.setScalar(MODEL_SCALE)
        if (pool[i]) root.remove(pool[i])
        root.add(mesh)
        pool[i] = mesh
      }
      // ON the ground rather than in it: the model hangs around its own origin,
      // and game space is Y-DOWN, so lifting is subtracting.
      pool[i].position.set(at[i].x, at[i].y - lift * MODEL_SCALE, at[i].z)
    }
  }

  return {
    draw(tripped, laid = []) {
      if (live.length > tripped.length) shrink(live, tripped.length)
      if (lying.length > laid.length) shrink(lying, laid.length)
      // The trodden ones off the MAP, which is where `WE_APMIN` is.
      place(live, tripped, () => TRIPPED_MINE_MODEL, APMIN_LIFT)
      // The laid ones wear their own projectile row's model — in the exe they
      // ARE that projectile, lying where the sapper put them until the turn
      // ends.
      place(lying, laid, (one) => projectileModel(one.skill), APMIN_LIFT)
      for (const mesh of lying) mesh.visible = laidShown
    },
    shown: () => live.length + lying.length,
    tripped: () => live.length,
    laid: () =>
      lying.flatMap((mesh) => {
        // Shared geometry, so it is measured once and kept.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const extent = mesh.geometry.boundingBox
        if (!extent) return []
        const { min, max } = extent
        return [
          {
            name: mesh.name,
            at: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            box: { min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z } }
          }
        ]
      }),
    showLaid(visible) {
      laidShown = visible
      for (const mesh of lying) mesh.visible = visible
    },
    clear() {
      shrink(live, 0)
      shrink(lying, 0)
    },
    dispose() {
      shrink(live, 0)
      shrink(lying, 0)
    }
  }
}

/**
 * `WE_APMIN`'s lift off the ground, measured rather than guessed.
 *
 * The model runs **y −46..44** over 24 vertices and 22 quads, and game space is
 * Y-DOWN, so the number that has to come off the ground is the GREATEST y — the
 * same rule `three/grenades.ts` applies to a standing charge. 44, not 46.
 *
 * Which the art agrees with: the one flat plane at y 44 carries `APMIN002` and the
 * one at −46 carries `AMMO006`, the same 4×4 red the carried mine has. A red
 * plunger on top of a plate is a mine the right way up, so +y really is its
 * underside.
 */
const APMIN_LIFT = 44
