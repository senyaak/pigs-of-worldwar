// ONE PIG, THREE BODIES: the models the library picks among by distance
// (lib/game/detailLevel.ts), hung on one skeleton. A pig wears one at a time;
// its bones, its hat and whatever it holds are the pig's own and are the same
// under all three, as the exe's attached pieces are (`[exe]`
// `frontend/detail-level.md`, dll 0x1000DC03, 0x1000DC37, 0x1000DC6B).

import * as THREE from 'three'

import { BodyModel, threeBodies } from '../../../lib/game/detailLevel'
import type { Bone, Model, Texture } from '../api'
import { disposeMesh } from './modelMesh'
import { buildPig, skinnedBody } from './pig'
import type { Pig } from './pig'

/** A model and the skins it is dressed in. */
export interface BodyArt {
  model: Model
  textures: Texture[]
}

/** The three of one class in one nation's skins. */
export type BodyArts = Readonly<Record<BodyModel, BodyArt>>

/** One material painting the eyes or the mouth of one of the bodies. */
interface FaceSlot {
  part: 'eyes' | 'gob'
  material: THREE.MeshStandardMaterial
}

export interface PigBodies {
  /** Draw the pig with this one of the three. */
  wear(which: BodyModel): void
  worn(): BodyModel
  /** What each of the three is painted with. */
  readonly materials: Readonly<Record<BodyModel, readonly THREE.Material[]>>
  /** Every face material of all three, so that a pig keeps its expression
   * whichever body it is seen in. */
  readonly faces: readonly FaceSlot[]
  /** …and the ones of the body it is wearing. */
  shownFaces(): readonly FaceSlot[]
  /** All three, the pig's own among them. */
  dispose(): void
}

/** Found by the texture the draw group references, because the materials come
 * out of `buildTextureMaterials` one per group in group order. */
const faceSlots = ({ model, textures }: BodyArt, materials: readonly THREE.Material[]): FaceSlot[] =>
  model.groups.flatMap((group, index) => {
    const name = (textures[group.texture]?.name ?? '').toLowerCase()
    const part = name.startsWith('eyes') ? 'eyes' : name.startsWith('gobs') ? 'gob' : null
    const material = materials[index]
    if (!part || !(material instanceof THREE.MeshStandardMaterial)) return []
    return [{ part, material }]
  })

/**
 * A pig in its three bodies, wearing `first`, which is the one its size is
 * measured on. `look` is how all three are drawn (three/modelMesh.ts).
 */
export function buildWholePig(
  arts: BodyArts,
  skeleton: Bone[],
  first: BodyModel,
  look: Parameters<typeof skinnedBody>[2] = {}
): { pig: Pig; bodies: PigBodies } {
  const pig = buildPig(arts[first].model, arts[first].textures, skeleton, look)
  const bodies = threeBodies((which) =>
    which === first ? pig.body : skinnedBody(arts[which].model, arts[which].textures, look)
  )
  const slots = threeBodies((which) => faceSlots(arts[which], bodies[which].materials))
  let worn = first
  const wardrobe: PigBodies = {
    wear(which) {
      if (which === worn) return
      worn = which
      pig.mesh.geometry = bodies[which].geometry
      pig.mesh.material = bodies[which].materials
    },
    worn: () => worn,
    materials: threeBodies((which) => bodies[which].materials),
    faces: [...slots[BodyModel.Finest], ...slots[BodyModel.Middle], ...slots[BodyModel.Coarsest]],
    shownFaces: () => slots[worn],
    dispose() {
      threeBodies((which) => disposeMesh(bodies[which].geometry, bodies[which].materials))
    }
  }
  return { pig, bodies: wardrobe }
}
