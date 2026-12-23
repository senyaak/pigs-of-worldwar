// WHO COVERS WHOM in a plane two props share: the later drawn, whole.
//
// The drawing order says which one it is (three/sortList.ts), and in the
// original that settles it: its depth buffer has 16 bits, a step of 7.6 units
// (library/coplanar-faces.md § Depth: tested and written, less-or-equal, 16
// bits), so two faces in one plane come to the same depth and the later one
// covers the other. This depth buffer is 24 bits deep and holds the rounding of
// each triangle's own depth: the two faces come out a hair apart, either way,
// pixel by pixel, and the picture is a stipple of both. So of two props known to
// share a plane (three/coplanar.ts) the later drawn is drawn a hair nearer: by
// more than that rounding, and by less than the original's step.

import type * as THREE from 'three'

/** How much nearer a prop is drawn than one it shares a plane with and covers,
 * in the smallest steps the depth buffer tells apart. `[measured]` on the canvas,
 * the pairs of MASHED, RIDGE, KEEP, BRIDGE, RUMBLE, LAKE and BAY: 2 leaves a
 * third of the stipple, 8 some of it past 3000 units, 32 none but at a face's
 * edge. It is under the original's 7.6 units out to 6000. */
const LIFT = 32

export interface PlaneLift {
  /** Tell it that two arts have overlapping faces in one plane. */
  tie(one: THREE.Mesh, other: THREE.Mesh): void
  /** Forget an art that is off the map. */
  remove(art: THREE.Mesh): void
  /** Lift each art over those it covers in this view, once their `renderOrder`
   * is set. */
  settle(): void
}

/** One art that shares a plane with another. */
interface Tied {
  art: THREE.Mesh
  /** Those it shares one with. */
  beside: Tied[]
  /** How many of them, one over the other, it covers in this view. */
  over: number
}

/**
 * Draw this art nearer by its `over`. Its materials are every other record's of
 * the model too (three/props.ts), so the offset is put on for this one drawing
 * and taken off again. A faded record is left alone: it draws where its depth
 * mask is EQUAL (three/props.ts).
 */
function lifted(tied: Tied): Tied {
  tied.art.onBeforeRender = (_renderer, _scene, _camera, _geometry, material) => {
    if (material.transparent) return
    material.polygonOffset = true
    material.polygonOffsetUnits = -tied.over * LIFT
  }
  tied.art.onAfterRender = (_renderer, _scene, _camera, _geometry, material) => {
    material.polygonOffset = false
  }
  return tied
}

export function createPlaneLift(): PlaneLift {
  /** In the order the last view drew them. */
  const tied: Tied[] = []
  const tiedOf = (art: THREE.Mesh): Tied => {
    const had = tied.find((one) => one.art === art)
    if (had) return had
    const made = lifted({ art, beside: [], over: 0 })
    tied.push(made)
    return made
  }

  return {
    tie(one, other) {
      const [a, b] = [tiedOf(one), tiedOf(other)]
      a.beside.push(b)
      b.beside.push(a)
    },
    remove(art) {
      const gone = tied.findIndex((one) => one.art === art)
      if (gone < 0) return
      for (const other of tied[gone].beside) other.beside.splice(other.beside.indexOf(tied[gone]), 1)
      tied.splice(gone, 1)
    },
    settle() {
      // Sorted where it stands, the first drawn first: from one view to the next
      // almost nothing moves, and nothing is allocated.
      for (let i = 1; i < tied.length; i++) {
        const one = tied[i]
        let before = i - 1
        for (; before >= 0 && tied[before].art.renderOrder > one.art.renderOrder; before--) tied[before + 1] = tied[before]
        tied[before + 1] = one
      }
      for (let i = 0; i < tied.length; i++) {
        const { art, beside } = tied[i]
        let over = 0
        for (let k = 0; k < beside.length; k++) {
          if (beside[k].art.renderOrder < art.renderOrder) over = Math.max(over, beside[k].over + 1)
        }
        tied[i].over = over
      }
    }
  }
}
