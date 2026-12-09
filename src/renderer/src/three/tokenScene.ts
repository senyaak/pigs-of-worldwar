// THE DEBRIEF'S TOKENS, drawn the way the exe draws them: the map's own PROPOINT
// model as a real 3D object over the 640×480 page, seen by the page's own camera
// and lit by the library's one object light (`[exe]` debrief/token.md).
//
// - Where: each token stands where the page's draw call puts it (0x480BC0's
//   x, y, z), seen from a level camera 50 units up looking straight along +z
//   (0x481BB0), whose focal length is the screen's height — `f = H·zoom/15`
//   at the unzoomed 15 (`_d3d.dll` 0x10006709..0x10006731), a 53.13° vertical
//   field of view.
// - How it turns: by the page's one angle, through the matrix the draw writes
//   (`three/tokenTurn.ts`), on top of the half turn baked into the model when
//   it was built.
// - How it is lit: a colour per vertex from its normal (`three/objectLight.ts`),
//   which MULTIPLIES the texture — the library never sets the colour operation,
//   so stage 0 keeps Direct3D's MODULATE of texture and diffuse
//   (`objects/prop-texturing.md`), and the alpha is the texture's times the
//   vertex's (ALPHAOP MODULATE). Texels under alpha 8 are cut (ALPHAREF 8,
//   GREATEREQUAL), and the textures are filtered bilinear both ways with no mip
//   levels.
// - A dimmed token is the same colours at alpha 100/255 (0x480C84..0x480CA0,
//   `_d3d.dll` 0x10008303): the alpha byte, not a darker colour. That the
//   alpha BLENDS, so the token is see-through, is the remake's choice: the
//   object draw sets no blend state on this path and whether the original
//   blends it is unread (`debrief/token.md` § What is still open,
//   senyaak/pigs-disasm#739).
// - One side of every face is drawn: the library culls counter-clockwise
//   corners for good (CULLMODE CCW, `_d3d.dll` 0x10006404), so a face shows
//   from the side −n points to, n worked on the file's own corner order
//   (`library/coplanar-faces.md` § Culling). Twelve of the PROPOINT's 32
//   triangles lie on the corners of another — a thin part's two sides — so
//   drawn from both sides a see-through token laid its alpha twice. The parser
//   reverses every face's corners (lib/formats/model.ts), and the way to this
//   camera is a proper turn throughout — the draw's y = −1 and three's z
//   toward the eye cancel — so the exe's drawn side is three's FRONT.
//
// Also unread, and built one way here until senyaak/pigs-disasm#739 reads them
// (`debrief/token.md` § What is still open): the tokens are unfogged, the
// page's camera draws from its very first frame, and the focal length is the
// unzoomed one whatever zoom the battle left.
//
// The colours are bytes multiplied as bytes: no colour-space conversion on the
// way in or out, which is what the original's fixed-function pipeline does.
//
// One renderer lives as long as the scene; `dispose` frees it.

import * as THREE from 'three'

import { buildModelGeometry } from './modelMesh'
import { lightColour } from './objectLight'
import { tokenRows, turned } from './tokenTurn'
import type { Model, Texture } from '../api'

/** One token on the page: where the draw call stands it, in the exe's world
 * units (x right, y up, z away), and whether it is drawn see-through. */
export interface TokenPlace {
  x: number
  y: number
  z: number
  dim: boolean
}

/** The camera stands 50 up: `AddDisplayWindow`'s third position (0x481BE7),
 * the library's height (`_d3d.dll` 0x10004F8F..0x10004FBB). */
export const EYE_HEIGHT = 50

/** The vertical field of view, degrees: the focal length is the screen's
 * height, so the half-height over it is a half (`_d3d.dll` 0x10006709). */
export const FIELD_OF_VIEW = (2 * Math.atan(0.5) * 180) / Math.PI

/** A dimmed token's alpha (0x480C84..0x480CA0). */
export const DIM_ALPHA = 100 / 255

/** Texels below this alpha are cut (`_d3d.dll` 0x10006556, 0x10006565). */
const ALPHA_REF = 8 / 255

export interface TokenScene {
  /** Draw `places` turned to the page's `angle` (TURN_STEPS a turn); the
   * canvas handed back is the page's size and see-through where no token is. */
  render(places: readonly TokenPlace[], angle: number): HTMLCanvasElement
  dispose(): void
}

/** The texture as the original samples it: bilinear both ways, no mip levels
 * (`objects/prop-texturing.md`), and its bytes taken as they are. */
function textureMap(texture: Texture): THREE.DataTexture {
  const map = new THREE.DataTexture(texture.rgba, texture.width, texture.height, THREE.RGBAFormat)
  map.name = texture.name
  // TIM rows are top-down; the UV build assumes the data is not flipped again.
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.generateMipmaps = false
  map.needsUpdate = true
  return map
}

/** The two looks a group is drawn with: solid and see-through. */
interface Looks {
  solid: THREE.MeshBasicMaterial
  dim: THREE.MeshBasicMaterial
}

function looksOf(map: THREE.DataTexture | null): Looks {
  const shared = { map, vertexColors: true, side: THREE.FrontSide, alphaTest: ALPHA_REF }
  return {
    solid: new THREE.MeshBasicMaterial(shared),
    dim: new THREE.MeshBasicMaterial({ ...shared, transparent: true, opacity: DIM_ALPHA })
  }
}

export function createTokenScene(
  model: Model,
  textures: Texture[],
  width: number,
  height: number
): TokenScene {
  const geometry = buildModelGeometry(model, textures)
  const corners = model.positions.length / 3
  const colours = new THREE.BufferAttribute(new Float32Array(corners * 3), 3)
  geometry.setAttribute('color', colours)

  const maps = model.groups.map((group) => {
    const texture = textures[group.texture]
    return texture ? textureMap(texture) : null
  })
  const looks = maps.map(looksOf)
  const materialsOf = (look: keyof Looks): THREE.Material[] => looks.map((one) => one[look])

  const scene = new THREE.Scene()
  // Three looks along −z; the exe's z runs AWAY from the eye, so a token at the
  // exe's z stands at −z here, and the matrix below carries the same flip.
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, width / height, 100, 100000)
  camera.position.set(0, EYE_HEIGHT, 0)

  /** One token's nodes: `place` carries the exe's matrix and position, and the
   * meshes under it the baked half turn. */
  interface Slot {
    place: THREE.Group
    solid: THREE.Mesh
    dim: THREE.Mesh
  }
  const slots: Slot[] = []
  const slotAt = (index: number): Slot => {
    const existing = slots[index]
    if (existing) return existing
    const place = new THREE.Group()
    place.matrixAutoUpdate = false
    const baked = new THREE.Group()
    // The half turn about the model's own vertical (tokenTurn.ts, `halfTurned`).
    baked.rotation.y = Math.PI
    place.add(baked)
    const solid = new THREE.Mesh(geometry, materialsOf('solid'))
    const dim = new THREE.Mesh(geometry, materialsOf('dim'))
    baked.add(solid, dim)
    scene.add(place)
    const slot = { place, solid, dim }
    slots.push(slot)
    return slot
  }

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true })
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 0)
  // Bytes in, bytes out: the vertex colours and the texels multiply as the
  // original's do, with no sRGB curve on either side.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace

  /** Every vertex's colour for this angle — the same for every token, since
   * they all turn by the one angle. */
  const light = (rows: ReturnType<typeof tokenRows>): void => {
    const normals = model.normals
    for (let corner = 0; corner < corners; corner++) {
      const at = corner * 3
      const rgb = lightColour(turned([normals[at], normals[at + 1], normals[at + 2]], rows))
      colours.setXYZ(corner, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255)
    }
    colours.needsUpdate = true
  }

  return {
    render(places, angle) {
      const rows = tokenRows(angle)
      light(rows)
      places.forEach((spot, index) => {
        const slot = slotAt(index)
        // The exe's row-vector matrix, written as three's column form, with
        // the exe's z negated into three's: a proper turn, no mirror.
        slot.place.matrix.set(
          rows[0][0], rows[1][0], rows[2][0], spot.x,
          rows[0][1], rows[1][1], rows[2][1], spot.y,
          -rows[0][2], -rows[1][2], -rows[2][2], -spot.z,
          0, 0, 0, 1
        )
        slot.place.matrixWorldNeedsUpdate = true
        slot.place.visible = true
        slot.solid.visible = !spot.dim
        slot.dim.visible = spot.dim
      })
      for (let index = places.length; index < slots.length; index++) slots[index].place.visible = false
      renderer.render(scene, camera)
      return renderer.domElement
    },
    dispose() {
      geometry.dispose()
      for (const look of looks) {
        look.solid.dispose()
        look.dim.dispose()
      }
      for (const map of maps) if (map) map.dispose()
      renderer.dispose()
    }
  }
}
