// THE LOAD SCREEN'S GRUNT, drawn the way the front end's display overlay draws
// a whole pig over a 2D screen (`[exe]` frontend/display-overlay.md, 0x4808C0):
//
// - Where: its model's own origin at the call's (x, y, z), seen by the camera
//   the debrief's token is seen by — a level camera 50 up looking straight
//   along +z, the focal length the screen's height (0x481BB0;
//   debrief/token.md § The camera; three/tokenScene.ts holds the height and
//   three/fieldOfView.ts the field of view).
// - How it turns: rows `(c, 0, s)`, `(0, −1, 0)`, `(−s, 0, c)` of
//   `bearing − 0x400` (0x480AB1..0x480B2E) — the token's own matrix, so
//   `three/tokenTurn.ts` builds it; the model stays y-down inside it.
// - Its body: the library poses the root at its bind offset plus the
//   keyframe's head (dll 0x10011AFE..0x10011B5F) and scales every bone by a
//   half (0x1002ECB0), which is `MODEL_SCALE` on the mesh.
// - Its alpha: `[obj+0x35C]`, every part's vertex alpha (0x47FF6D;
//   anim/faces.md) — the whole model fades together.
//
// - Its model: one of its class's three by the depth it stands at, the pick
//   every whole pig is drawn by (frontend/detail-level.md § The two distances,
//   dll 0x10011F8A..0x10011FCA; lib/game/detailLevel.ts). The overlay never
//   stands it farther than 1000, so High draws the finest all the way across,
//   Medium the middle one and Low the coarsest.
//
// What the library does to its colours on this path (the light `+0x358` = 0,
// dll 0x1000DAC4) is not read (senyaak/pigs-disasm#886); the textures are
// drawn as they were loaded, unlit.

import * as THREE from 'three'

import type { Pig } from './pig'
import { buildWholePig } from './pigBodies'
import type { BodyArts, PigBodies } from './pigBodies'
import { FIELD_OF_VIEW } from './fieldOfView'
import { EYE_HEIGHT } from './tokenScene'
import { tokenRows } from './tokenTurn'
import type { Bone } from '../api'
import { BodyModel, bodyModel } from '../../../lib/game/detailLevel'
import type { DetailDistances } from '../../../lib/game/detailLevel'
import type { PosedBody } from '../../../lib/game/loadingPig/overlayPose'

/** What one draw places: the overlay's x, y, z and bearing, and the alpha. */
export interface OverlayPlace {
  x: number
  y: number
  z: number
  bearing: number
  alpha: number
}

export interface PigParts {
  arts: BodyArts
  skeleton: Bone[]
}

export interface OverlayPigScene {
  /** Put on another nation's uniform — a rebuild, as the frontend's pig does. */
  dress(parts: PigParts): void
  /** Draw the pig at `place` in `body`'s pose, in the model `distances` has for
   * its depth, or nothing when `body` is null;
   * the canvas is `width`×`height` and see-through where no pig is. */
  render(place: OverlayPlace, body: PosedBody | null, distances: DetailDistances): HTMLCanvasElement
  /** Which of its three models it was last drawn in: the debug surface's. */
  worn(): BodyModel | null
  resize(width: number, height: number): void
  dispose(): void
}

/** Close enough that the pig at z 112 is not cut: the library's own near
 * plane is unread. */
const NEAR = 1
const FAR = 100000

export function createOverlayPig(width: number, height: number): OverlayPigScene {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, width / height, NEAR, FAR)
  camera.position.set(0, EYE_HEIGHT, 0)

  // The overlay's matrix, written whole every draw.
  const place = new THREE.Group()
  place.matrixAutoUpdate = false
  scene.add(place)

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true })
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 0)

  let pig: Pig | null = null
  let rootBind = { x: 0, y: 0, z: 0 }

  let bodies: PigBodies | null = null

  /** Each of its materials' own alpha cut. */
  const cuts = new Map<THREE.Material, number>()

  const undress = (): void => {
    cuts.clear()
    if (pig) place.remove(pig.mesh)
    if (bodies) bodies.dispose()
    pig = null
    bodies = null
  }

  return {
    dress(parts) {
      undress()
      // Unlit, see-through: the textures as they are, at the model's alpha.
      const built = buildWholePig(parts.arts, parts.skeleton, BodyModel.Middle, { lit: false })
      pig = built.pig
      bodies = built.bodies
      for (const material of Object.values(bodies.materials).flat()) {
        cuts.set(material, material.alphaTest)
        material.transparent = true
      }
      // The mesh alone, model space y-down: the overlay's matrix does the
      // flip (its middle row), not the group `buildPig` hangs it in.
      pig.group.remove(pig.mesh)
      place.add(pig.mesh)
      const root = parts.skeleton[0]
      rootBind = root ? { x: root.x, y: root.y, z: root.z } : { x: 0, y: 0, z: 0 }
    },
    render(at, body, distances) {
      const shown = pig
      if (shown && bodies && body) {
        bodies.wear(bodyModel(distances, at.z))
        const rows = tokenRows(at.bearing)
        // The exe's row-vector matrix in three's column form, its z (away
        // from the eye) negated into three's: a proper turn, no mirror.
        place.matrix.set(
          rows[0][0], rows[1][0], rows[2][0], at.x,
          rows[0][1], rows[1][1], rows[2][1], at.y,
          -rows[0][2], -rows[1][2], -rows[2][2], -at.z,
          0, 0, 0, 1
        )
        place.matrixWorldNeedsUpdate = true
        const count = Math.min(body.turns.length, shown.bones.length)
        for (let bone = 0; bone < count; bone++) {
          const { x, y, z, w } = body.turns[bone]
          shown.bones[bone].quaternion.set(x, y, z, w)
        }
        shown.bones[0].position.set(
          rootBind.x + body.root.x,
          rootBind.y + body.root.y,
          rootBind.z + body.root.z
        )
        // Three cuts on the texel's alpha TIMES the opacity, so the cut is
        // scaled with it: the texture's own holes stay holes and the rest
        // fades whole. Never 0, which would rebuild the shader.
        const opacity = at.alpha / 255
        for (const [material, cut] of cuts) {
          material.opacity = opacity
          material.alphaTest = cut * Math.max(opacity, 1 / 255)
        }
        shown.mesh.visible = true
      } else if (shown) {
        shown.mesh.visible = false
      }
      renderer.render(scene, camera)
      return renderer.domElement
    },
    worn: () => (bodies ? bodies.worn() : null),
    resize(newWidth, newHeight) {
      renderer.setSize(newWidth, newHeight, false)
      camera.aspect = newWidth / newHeight
      camera.updateProjectionMatrix()
    },
    dispose() {
      undress()
      renderer.dispose()
    }
  }
}
