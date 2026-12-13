// Where a model's see-through faces fall in three's draw order.
//
// `[exe]` The library draws one model whole: its opaque faces, then its keyed
// ones, in one `afDrawObj` call (library/coplanar-faces.md § The order
// `afDrawObj` draws one model's faces, dll 0x1000D6C7..0x1000D797). The keyed
// ones are BLENDED (dll 0x10004831, factors SRCALPHA / INVSRCALPHA, dll
// 0x100063E6 / 0x100063F5) with Z writes on (dll 0x1000638C). The flush walks
// its depth buckets far to near, so the sprites and particles among the
// models go down after every model farther than them (weapons/fire/mark-over-
// projectile.md § The order, dll 0x10003BEF..0x10003C24): a puff in front of a
// fir lands on the fir.
//
// The remake's order: the see-through faces are blended in three's OPAQUE
// pass, so every model's faces are down before the transparent pass draws what
// is blended and writes no depth — the effects' puffs, rings and trails — and
// that lands over a fir in front of which it stands, as the original's does.
// (The water grid goes first of all, as the exe's does: three/waterGrid.ts.)
// In three's transparent pass the
// fir's faces would be sorted against those by renderOrder first, and the
// props' fixed renderOrder (three/props.ts) put them after all of it, so the
// leaves covered the smoke in front of them (#353, round 1).
//
// Within one renderOrder, an object's see-through faces are drawn after the
// opaque ones (`opaqueOrder`), the original's order inside one model.

import * as THREE from 'three'
import type { RenderItem } from 'three'

/**
 * A see-through model texture's blend, kept in the opaque pass: three's own
 * normal blending, written out as a custom one because three switches
 * blending off for an opaque-pass material whose blending is the normal one.
 * The colour by SRCALPHA / INVSRCALPHA, the device's start-up pair (dll
 * 0x100063E6, 0x100063F5); the canvas's alpha as three's normal blending
 * writes it.
 */
export const BLEND_IN_PLACE = {
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendEquationAlpha: THREE.AddEquation,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor
} as const

/** Whether a material in the opaque pass blends — a see-through model face. */
export const blendsInPlace = (material: THREE.Material): boolean =>
  material.blending !== THREE.NoBlending && material.blending !== THREE.NormalBlending

/** A material's running number, which three gives every material and its own
 * sort batches by; its typings leave it out. */
const idOf = (material: THREE.Material): number => (material as THREE.Material & { readonly id: number }).id

/**
 * Three's own opaque sort, with one key put in after the renderOrder: what
 * blends after what does not. So a model's see-through faces come after its
 * opaque ones — and a record's after its own, the props' renderOrder being
 * one per record (three/props.ts).
 */
export function opaqueOrder(a: RenderItem, b: RenderItem): number {
  if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder
  if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder
  const blends = Number(blendsInPlace(a.material)) - Number(blendsInPlace(b.material))
  if (blends !== 0) return blends
  if (idOf(a.material) !== idOf(b.material)) return idOf(a.material) - idOf(b.material)
  if (a.materialVariant !== b.materialVariant) return a.materialVariant - b.materialVariant
  if (a.z !== b.z) return a.z - b.z
  return a.id - b.id
}
