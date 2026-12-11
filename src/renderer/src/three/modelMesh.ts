// Turning a parsed model into three's geometry and materials.
//
// Shared by everything drawn from a VTX/NO2/FAC triple — the pig (which
// binds a skeleton on top) and the map's props (which do not). Everything
// stays in the game's own Y-down space; the conversion happens once, at the
// group each caller hangs its meshes off.

import * as THREE from 'three'
import type { Model, Texture } from '../api'
import { BLEND_IN_PLACE } from './drawOrder'

/**
 * **A model's faces are one-sided**, as the original draws them: the library
 * sets CULLMODE to D3DCULL_CCW once at start-up and nothing changes it
 * (`library/coplanar-faces.md` § Culling, `_d3d.dll` 0x10006404), so a face
 * shows only from the side −n points to, n worked on the file's own corners in
 * the file's own order, and is never drawn from behind. A card wound both ways
 * — a tree's leaf card, the TANK's track-end plates — so shows one face from
 * each side, never both. `lib/formats/model.ts` stores every face's corners
 * reversed, and the way to the camera is a proper turn (the battle root's half
 * turn about x, never a mirror), so the side the exe draws is three's FRONT.
 */
const ONE_SIDE = THREE.FrontSide

/**
 * One material per model group, in group order — which is also the order
 * the geometry's draw groups are added in.
 *
 * `lit` is off for the map's props, and the reason is now READ rather than
 * inferred. Play would not have "garbage in the data" as an answer — "в игре
 * не может быть мусора" — and he was right to push: the bytes are not
 * meaningless, they are **x86 machine code**. STW07PWW's NO2 holds 28 entries
 * of which 7 are unit vectors or exact zeros and the other 21 read
 * `5a 59 5b c3` (pop edx, pop ecx, pop ebx, ret), `53 51 52 56`,
 * `b8 ff ff ff`, `e8 d4 1e 00` — fragments of the game's own code, with every
 * fourth dword left zero. The tool that wrote these archives padded them with
 * whatever memory it had.
 *
 * A quad's normal indices are its VERTEX indices, one for one (dumped: quad 0
 * of STW07PWW carries 18,19,16,17 in both fields), so the faces do point
 * straight into that. Which settles it from the other end: the original cannot
 * be lighting a prop off its NO2, because half of what it would read is
 * instruction bytes. The characters are the other way round — 97.5% of every
 * corner `british.mad` hands over is unit length — so the pig keeps its light.
 *
 * A prop's own NO2 does carry real normals where the model was authored with
 * them, and exact ZEROS elsewhere (STW04PPP: eight unit, eight zero), and a
 * zero normal is its own instruction: nothing to light this face by.
 *
 * This is the same rule the ground already follows: the art carries its own
 * light and the engine must not add one.
 */
export function buildTextureMaterials(
  model: Model,
  textures: Texture[],
  { lit = true }: { lit?: boolean } = {}
): THREE.Material[] {
  const fallback = new THREE.MeshStandardMaterial({ color: 0xe8a2a2, side: ONE_SIDE })
  return model.groups.map((group) => {
    const texture = textures[group.texture]
    return texture ? textureMaterial(texture, lit) : fallback
  })
}

/**
 * **The alpha test: a fragment is drawn when its filtered alpha is 8 of 255 or
 * more.** The library turns the test on with ALPHAFUNC GREATEREQUAL and
 * ALPHAREF 8 in its start-up state routine, and nothing writes the three again
 * (`objects/prop-texturing.md` § The states it is drawn under, dll 0x10006547,
 * 0x10006565, 0x10006556). Three discards a fragment whose alpha is UNDER
 * `alphaTest`, which is the same cut.
 */
export const ALPHA_CUT = 8 / 255

/**
 * A model's texture as the library samples it: the art's rows as stored —
 * TIM rows are top-down, and the UV build assumes no second flip at upload —
 * magnified and minified bilinearly, with no mip levels. MAGFILTER and
 * MINFILTER are written once each, both LINEAR, at start-up only, and
 * MIPFILTER never (`objects/prop-texturing.md` § The states it is drawn under,
 * dll 0x10006521, 0x10006535, in dll 0x10006380). Named after its texture,
 * which is what the debug surface reads back. The face alternates go through
 * here too (three/faces.ts).
 */
export function modelMap(
  texture: Pick<Texture, 'rgba' | 'width' | 'height'>,
  name: Texture['name']
): THREE.DataTexture {
  const map = new THREE.DataTexture(texture.rgba, texture.width, texture.height, THREE.RGBAFormat)
  map.name = name
  map.flipY = false
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

/**
 * Whether a texture has see-through texels: one of alpha 0, which is how a
 * TIM's key colour arrives (lib/formats/tim.ts). The library keeps that as the
 * texture's own flag (dll 0x1001350E, `library/notes.md` § Sprite TIM
 * transparency) and draws an object's faces in such a texture after its opaque
 * ones (`objects/prop-texturing.md`, dll 0x1000D730..0x1000D797).
 */
export function hasSeeThrough(rgba: Texture['rgba']): boolean {
  for (let alpha = 3; alpha < rgba.length; alpha += 4) if (rgba[alpha] === 0) return true
  return false
}

/**
 * One face group's material, its map named after its texture.
 *
 * **A see-through texture is BLENDED, in three's OPAQUE pass.** The object
 * arm of the library's flush turns ALPHABLENDENABLE on (dll 0x10004831) and
 * sets no blend factors, so the device's own start-up pair stands, SRCALPHA
 * and INVSRCALPHA (dll 0x100063E6, 0x100063F5) — `BLEND_IN_PLACE`
 * (three/drawOrder.ts). With the filter smoothing the alpha, a leaf's edge
 * fades into what is behind it instead of stopping at a step. Z writes stay
 * on, as the library leaves them (ZWRITEENABLE 1 at dll 0x1000638C,
 * `library/coplanar-faces.md`). Kept in the opaque pass so that every model's
 * faces are down before the water and the effects, which are blended and
 * write no depth and so land over a leaf in front of which they stand; an
 * object's see-through faces come after its own opaque ones, the original's
 * order inside one model (three/drawOrder.ts). An opaque texture blends to
 * itself, so it is not blended at all.
 */
export function textureMaterial(texture: Texture, lit: boolean): THREE.Material {
  const options = {
    map: modelMap(texture, texture.name),
    side: ONE_SIDE,
    alphaTest: ALPHA_CUT,
    ...(hasSeeThrough(texture.rgba) ? BLEND_IN_PLACE : {})
  }
  return lit ? new THREE.MeshStandardMaterial(options) : new THREE.MeshBasicMaterial(options)
}

/** Positions, normals, per-texture UVs and the draw groups. Skinning, where
 * a caller wants it, goes on top of this. */
export function buildModelGeometry(model: Model, textures: Texture[]): THREE.BufferGeometry {
  const cornerCount = model.positions.length / 3
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(model.positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(model.normals, 3))

  // UVs arrive in texture pixels; normalize against the size of the texture
  // each corner's group references.
  //
  // V does NOT flip. It used to, "because TIM rows are top-down" — but the
  // texture is uploaded with `flipY = false`, which already means data row 0
  // is v = 0, so the flip was a second one on top of nothing and every model
  // wore its texture upside down. The ground never did this: `three/terrain`
  // takes v straight out of `tileUvs` and looks right. What gave it away is
  // the map's firs, which are billboards with the whole tree PAINTED on
  // them — flipped, their crown samples the image's bottom row and the
  // trunk climbs into the sky, which is exactly how they looked.
  const uvs = new Float32Array(cornerCount * 2)
  for (const group of model.groups) {
    const texture = textures[group.texture]
    const width = texture ? texture.width : 1
    const height = texture ? texture.height : 1
    for (let corner = group.start; corner < group.start + group.count; corner++) {
      // Half a texel in: a UV byte names the CENTRE of its texel, `(u + X)/256 +
      // 1/512` on the original's 256-texel page (objects/prop-texturing.md § The
      // UV, dll 0x10008282, 0x10008862), and nothing else is done to it.
      uvs[corner * 2] = (model.uvs[corner * 2] + 0.5) / width
      uvs[corner * 2 + 1] = (model.uvs[corner * 2 + 1] + 0.5) / height
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))

  model.groups.forEach((group, index) => geometry.addGroup(group.start, group.count, index))
  return geometry
}

/** Free a geometry and everything its materials uploaded. */
export function disposeMesh(geometry: THREE.BufferGeometry, materials: THREE.Material[]): void {
  geometry.dispose()
  for (const material of materials) {
    ;(material as THREE.MeshStandardMaterial).map?.dispose()
    material.dispose()
  }
}
